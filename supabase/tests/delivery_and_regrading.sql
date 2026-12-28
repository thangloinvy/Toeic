-- Transactional fixtures for distribution, replay, regrading and book-scoped pagination.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  pupil uuid := gen_random_uuid();
  omitted uuid := gen_random_uuid();
  cohort uuid := gen_random_uuid();
  exam uuid := gen_random_uuid();
  sheet uuid := gen_random_uuid();
  section uuid := gen_random_uuid();
  activity uuid := gen_random_uuid();
  attempt uuid := gen_random_uuid();
  sub uuid;
  result jsonb;
  original jsonb := jsonb_build_object(activity, '{"responses":{"q1":"First"}}'::jsonb);
  revision jsonb := jsonb_build_object(activity, '{"responses":{"q1":"Changed"}}'::jsonb);
  rules jsonb := '{"timeLimitMinutes":7,"maxAttempts":1,"allowPause":false,
    "answerRevealPolicy":"after_due","allowLateSubmit":false,"autoCloseAtDue":true}';
begin
  insert into auth.users(id) values(owner_id);
  insert into public.students(id,teacher_id,name,pin_code,is_test_student) values
    (pupil,owner_id,'Learner','088001',false),(omitted,owner_id,'Other','088002',false);
  insert into public.classes(id,teacher_id,name,primary_track,supported_tracks,is_archived)
    values(cohort,owner_id,'Demo','toeic',array['toeic'],false);
  insert into public.class_members(class_id,student_id) values(cohort,pupil),(cohort,omitted);
  insert into public.assignments(id,teacher_id,title,code,type,status)
    values(exam,owner_id,'Exam','EXAM88','mini_test','draft');
  insert into public.questions(assignment_id,order_index,part,question_text,options,correct_option)
    values(exam,1,5,'Question','{"A":"Yes","B":"No"}','A');
  insert into public.reading_books(id,teacher_id,content_kind,title,status)
    values(sheet,owner_id,'worksheet','Essay','draft');
  insert into public.reading_sections(id,book_id,category,title,sort_order,is_unlocked)
    values(section,sheet,'discussion','Open',1,true),(gen_random_uuid(),sheet,'discussion','Locked',2,false);
  insert into public.reading_activities(id,section_id,instruction,activity_type,grading_mode,payload)
    values(activity,section,'Answer','short_answer','teacher_review','{"questions":[{"id":"q1","prompt":"Why?"}]}');
  insert into public.content_distributions(teacher_id,source_kind,source_id,target_class_ids,
    excluded_student_ids,publish_at,due_at,status,exam_rules) values
    (owner_id,'assignment',exam,array[cohort],array[omitted],now()+interval '1 hour',now()+interval '1 day','published',rules),
    (owner_id,'worksheet',sheet,array[cohort],array[omitted],now()+interval '1 hour',now()+interval '1 day','published',null);
  if public.login_student_hub('088001')->'assignments' is distinct from '[]'::jsonb
    or public.get_student_reading_books('088001') <> '[]' then raise exception 'Early access'; end if;
  update public.content_distributions set publish_at=now()-interval '1 hour' where teacher_id=owner_id;
  if public.login_student_hub('088002')->'assignments' is distinct from '[]'::jsonb
    or public.get_student_reading_books('088002') <> '[]' then raise exception 'Excluded learner listed'; end if;
  begin
    perform public.start_student_exam('EXAM88','088002');
    raise exception 'Excluded learner started';
  exception when others then if sqlerrm not like 'ASSIGNMENT_NOT_ASSIGNED%' then raise; end if; end;
  begin
    perform public.submit_student_exam('EXAM88','088002');
    raise exception 'Excluded learner submitted';
  exception when others then if sqlerrm not like 'UNAUTHORIZED_STUDENT_ACCESS%' then raise; end if; end;

  result := public.login_student_hub('088001')#>'{assignments,0}';
  if (result->>'due_at')::timestamptz is distinct from now()+interval '1 day'
    or (result @> '{"time_limit_minutes":7,"show_result_immediately":false}') is not true
    then raise exception 'Hub ignored rules %',result; end if;
  result := public.start_student_exam('EXAM88','088001')->'assignment';
  if (result @> '{"allow_pause":false,"time_limit_minutes":7,"show_result_immediately":false}') is not true
    or result->>'closes_at' is null then raise exception 'Start ignored rules %',result; end if;
  result := public.submit_student_exam('EXAM88','088001',p_client_attempt_id=>attempt);
  if (result @> '{"show_result_immediately":false,"review_items":[]}') is not true then raise exception 'Early reveal %',result; end if;
  begin
    perform public.submit_student_exam('EXAM88','088001',p_client_attempt_id=>gen_random_uuid());
    raise exception 'Attempt limit ignored';
  exception when others then if sqlerrm not like '%hết số lượt%' then raise; end if; end;
  update public.content_distributions set due_at=now()-interval '1 minute' where source_id=exam;
  result := public.start_student_exam('EXAM88','088001');
  if result->>'attempt_block' is null or result->'questions' <> '[]'
    or result#>>'{previous_result,show_result_immediately}' is distinct from 'true'
    or jsonb_array_length(result#>'{previous_result,review_items}') <> 1
    or (select count(*) from public.submissions where assignment_id=exam) <> 1 then
    raise exception 'Review must be available without a new attempt %',result;
  end if;
  result := public.submit_student_exam('EXAM88','088001',p_client_attempt_id=>attempt);
  if (result @> '{"idempotent_replay":true,"show_result_immediately":true}') is not true then raise exception 'Replay or reveal failed %',result; end if;
  begin
    perform public.submit_student_exam('EXAM88','088001');
    raise exception 'Late submission accepted';
  exception when others then if sqlerrm not like '%hết hạn%' then raise; end if; end;

  original := original || '{"unchanged":{"text":"Keep"}}';
  revision := revision || '{"unchanged":{"text":"Keep"}}';
  result := public.submit_reading_section_checked(sheet,section,original,'088001')->'submission';
  sub := (result->>'id')::uuid;
  update public.reading_submissions set status='reviewed',grading_status='teacher_graded',
    teacher_feedback='First only', manual_evaluations=jsonb_build_object(activity,'{"score":8}'::jsonb,'unchanged','{"score":9}'::jsonb),
    teacher_item_notes=jsonb_build_object(activity,'Old','__q__unchanged__1','Keep','__graded_ex__'||activity,'true'), reviewed_at=now(),
    teacher_reviewed_at=now() where id=sub returning to_jsonb(reading_submissions) into result;
  result := public.submit_reading_section_checked(sheet,section,original || '{"__ms_remediation__1":"evidence"}',
    '088001',(result->>'updated_at')::timestamptz)->'submission';
  if result->>'status' is distinct from 'reviewed' then raise exception 'Evidence lost grade'; end if;
  result := public.submit_reading_section_checked(sheet,section,revision,'088001',
    (result->>'updated_at')::timestamptz)->'submission';
  if (result @> '{"status":"submitted","grading_status":"pending_review","manual_evaluations":{}}') is not true
    or result->'manual_evaluations' is distinct from '{"unchanged":{"score":9}}'::jsonb
    or result->'teacher_item_notes' is distinct from '{"__q__unchanged__1":"Keep"}'::jsonb or result->>'teacher_feedback' is not null
    or result->>'reviewed_at' is not null or result->>'teacher_reviewed_at' is not null
    or not exists(select from delivery_internal.reading_revisions where submission_id=sub
      and previous_row->'manual_evaluations'->(activity::text)->>'score'='8') then raise exception 'Stale grade %',result; end if;
  update public.reading_submissions set teacher_item_notes='{"__meta_workflow":{"redo_required":true}}' where id=sub;
  result := public.get_student_reading_books('088001')->0;
  if (result @> '{"total_sections":1,"completed_sections":1,"redo_sections":0,
    "section_progress":[{"grading_status":"pending_review"}]}') is not true or result->>'due_at' is null
    then raise exception 'Invalid progress %',result; end if;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  result := public.teacher_grading_queue(jsonb_build_object('bookId',sheet,'compact',true));
  if (result @> '{"counts":{"all":1,"needs_manual_grading":1}}') is not true or jsonb_array_length(result->'pageIds')<>1
    then raise exception 'Book filter %',result->'counts'; end if;
  delete from public.content_distributions where teacher_id=owner_id;
  if public.login_student_hub('088001')->'assignments' <> '[]' or public.get_student_reading_books('088001') <> '[]'
    then raise exception 'Stale distribution after deletion'; end if;
end;
$$;
rollback;
