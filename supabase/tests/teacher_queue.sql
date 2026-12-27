-- Only run on the disposable local Supabase stack. Roll back all fixtures.
begin;
insert into auth.users(id) values ('10000000-0000-0000-0000-000000000001'), ('10000000-0000-0000-0000-000000000002');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);

do $$
declare
  owner_id uuid := auth.uid();
  learner uuid := gen_random_uuid();
  demo uuid := gen_random_uuid();
  task uuid;
  sub uuid;
  question uuid;
  book uuid;
  section uuid;
  classroom uuid;
begin
  insert into public.students(id,teacher_id,name,pin_code,is_test_student) values
    (learner,owner_id,'Lan','781431',false),(demo,owner_id,'Test','781432',true);
  insert into public.classes(name,teacher_id) values ('A',owner_id) returning id into classroom;
  insert into public.class_members(class_id,student_id) values (classroom,learner);
  insert into public.assignments(teacher_id,title,code,type) values (owner_id,'Exam','QUEUE38','mini_test') returning id into task;
  insert into public.questions(assignment_id,part,question_text,options,correct_option,question_format)
    values (task,5,'Explain','{}','A','short_answer') returning id into question;
  insert into public.submissions(assignment_id,student_id) values (task,learner) returning id into sub;
  insert into public.submission_answers(submission_id,question_id,text_answer,is_correct) values (sub,question,'Free answer',true);
  insert into public.submissions(assignment_id,student_id) values (task,demo);
  insert into public.reading_books(title,teacher_id) values ('Book',owner_id) returning id into book;
  insert into public.reading_sections(book_id,category,title) values (book,'chapter_check','One') returning id into section;
  insert into public.reading_submissions(student_id,book_id,section_id,answers,status,teacher_item_notes)
    values (learner,book,section,'{"a":{"text":"Hello world"},"b":{"responses":{"1":"More words"}}}',
      'reviewed','{"__graded_ex__a":true}');
  insert into public.student_feedback_notifications(teacher_id,student_id,module_type,source_id,section_key,title)
    values (owner_id,learner,'extensive_reading','legacy',section::text,'Feedback');
  insert into public.writing_tasks(teacher_id,title,prompt_text) values (owner_id,'Write','Test') returning id into task;
  insert into public.writing_submissions(task_id,student_id,workflow_status) values (task,learner,'submitted_pending');
  insert into public.speaking_tasks(teacher_id,title) values (owner_id,'Speak') returning id into task;
  insert into public.speaking_submissions(task_id,student_id,workflow_status) values (task,learner,'submitted_pending');
  insert into public.structure_clinics(teacher_id,title,target_structure) values (owner_id,'Clinic','Past') returning id into task;
  insert into public.structure_clinic_submissions(clinic_id,student_id,workflow_status) values (task,learner,'submitted_pending');
  insert into public.listening_redo_tasks(teacher_id,student_id,title,workflow_status)
    values (owner_id,learner,'Listen','completed') returning id into task;
  insert into public.listening_redo_submissions(redo_task_id,student_id) values (task,learner);
  insert into public.error_redo_tasks(teacher_id,student_id,title) values (owner_id,learner,'Redo');
  insert into public.speed_reading_tasks(teacher_id,title,passage_text) values (owner_id,'Speed','Text') returning id into task;
  insert into public.speed_reading_attempts(task_id,student_id,created_at)
    select task,learner,now() from generate_series(1,17);
  insert into public.question_issue_reports(teacher_id,student_id,module_type,issue_category,message)
    values (owner_id,learner,'exam','other','Open');
end $$;

set local role authenticated;
do $$
declare
  result jsonb := public.teacher_grading_queue('{}');
  learner text := result #>> '{groups,0,studentId}';
  reading jsonb;
  second jsonb;
  exam_id text;
  test_assignment uuid;
  part public.reading_submissions;
  audit record;
begin
  if not (result @> '{"globalPending":23,"globalTotal":24,"globalReading":1,"hiddenTests":1,
    "counts":{"all":24,"needs_action":23,"needs_manual_grading":5,"needs_homework_review":18,
      "waiting_student_redo":1,"reviewed_completed":0},"unseenCount":1,
    "badges":{"speed_reading":{"pending":17},"exam":{"hasManual":true}},"groups":[{"pendingCount":23,"classLabel":"A"}]}')
    or result->'byStudent'->>learner is distinct from '24' then
    raise exception 'Incorrect totals %',result - 'items' - 'groups';
  end if;
  select item into reading from jsonb_array_elements(result->'items') item where item->>'skill'='reading';
  if (reading @> '{"partial":true,"firstUngradedActivityId":"b"}') is not true
    or not reading ? 'readingSubmission' then raise exception 'Missing reading audit %',reading; end if;
  second := public.teacher_grading_queue('{"page":99}');
  if jsonb_array_length(result->'pageIds') <> 15 or jsonb_array_length(second->'pageIds') <> 8
    or exists (select from jsonb_array_elements_text(second->'pageIds') id where result->'pageIds' ? id)
    then raise exception 'Page overlap or lost submissions'; end if;
  if not (public.teacher_grading_queue('{"skill":"reading","unseen":true}') @> '{"counts":{"all":1},"globalPending":23}')
    or not (public.teacher_grading_queue('{"classId":"other"}') @> '{"outside":23,"counts":{"all":0}}')
    or not (public.teacher_grading_queue('{"showTests":true,"skill":"exam"}') @> '{"counts":{"all":2},"globalPending":23}')
    or not (public.teacher_grading_queue(jsonb_build_object('studentId',learner,'track','ielts','skill','exam'))
       @> '{"counts":{"all":0},"hasStudent":true}')
    then raise exception 'Queue filters or badges are incorrect'; end if;
  select item->>'rawSubmissionId' into exam_id from jsonb_array_elements(result->'items') item where item->>'skill'='exam';
  if not (public.teacher_grading_queue(jsonb_build_object('reviewed',jsonb_build_array('exam:'||exam_id)))
    @> '{"globalPending":22,"counts":{"reviewed_completed":1}}') then raise exception 'Local review lost'; end if;
  select assignment_id into test_assignment from public.submissions where id=exam_id::uuid;
  if not (public.teacher_grading_queue(jsonb_build_object('conflicts',jsonb_build_array(test_assignment),
      'showTests',true,'skill','exam')) @> '{"counts":{"needs_manual_grading":2}}')
    then raise exception 'Listening key flags lost'; end if;
  if jsonb_array_length(result->'receipts') <> 1 or jsonb_array_length(second->'receipts') <> 1
    then raise exception 'Missing receipt for reading or advance candidate'; end if;

  -- Reuse an in-memory row to exercise older reading answer formats and redo states.
  select * into part from public.reading_submissions where student_id=learner::uuid;
  part.teacher_item_notes := '{"__meta_workflow":{"redo_required":true}}';
  select * into audit from teacher_queue.reading_state(part,false);
  if audit.state is distinct from 'waiting_student_redo' then raise exception 'Redo pending'; end if;
  part.status := 'submitted';
  part.teacher_item_notes := '{"__meta_workflow":{"redo_required":true},"__graded_ex__a":true,"__graded_ex__b":"true"}';
  select * into audit from teacher_queue.reading_state(part,false);
  if audit.state is distinct from 'needs_manual_grading' then raise exception 'Resubmitted redo'; end if;
  part.grading_status := 'auto_graded';
  part.teacher_item_notes := '{"__q__a__1":{"comment":"Checked"}}';
  part.manual_evaluations := '{"b":{"verdict":"pass"}}';
  select * into audit from teacher_queue.reading_state(part,false);
  if audit.state is distinct from 'reviewed_completed' then raise exception 'Per-question grading'; end if;
  part.status := 'in_progress';
  part.answers := '{"a":{"checked":false},"__meta":{"text":"Do not grade"}}';
  select * into audit from teacher_queue.reading_state(part,false);
  if audit.state is not null then raise exception 'Empty draft included'; end if;
  part.answers := '{"a":{"checked":true}}';
  part.submitted_at := null;
  select * into audit from teacher_queue.reading_state(part,false);
  if audit.state is not null then raise exception 'Never-submitted auto-only draft included'; end if;
  part.submitted_at := now();
  select * into audit from teacher_queue.reading_state(part,false);
  if audit.state is distinct from 'needs_homework_review' then raise exception 'Auto activity'; end if;
  select * into audit from teacher_queue.reading_state(part,true);
  if audit.state is distinct from 'reviewed_completed' then raise exception 'Section review'; end if;

  -- Legacy / non-object JSONB payloads on reading_submissions and malformed page filter must not fail
  part.teacher_item_notes := 'null'::jsonb;
  part.manual_evaluations := '"legacy"'::jsonb;
  part.status := 'submitted';
  select * into audit from teacher_queue.reading_state(part,false);
  if audit.state is distinct from 'needs_homework_review' then raise exception 'Legacy scalar notes resilience failed'; end if;

  perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
  if not (public.teacher_grading_queue('{"page":"bad"}'::jsonb) @> '{"globalTotal":24}') then
    raise exception 'Invalid page filter resilience failed';
  end if;

  if public.teacher_grading_queue('{"compact":true}')->'pageIds' is distinct from
       public.teacher_grading_queue('{}')->'pageIds'
    or jsonb_array_length(public.teacher_grading_queue('{"compact":true}')->'items') > 19
    or jsonb_path_exists(public.teacher_grading_queue('{"compact":true}'), '$.groups[*].ids[0]') then
    raise exception 'Compact inbox returned unrelated bell cards or changed page order';
  end if;
  if jsonb_typeof(public.teacher_video_matrix()) is distinct from 'array' then
    raise exception 'Invalid video matrix';
  end if;
  if not (result @> '{"supportsSearch":true,"counts":{"partially_graded":1}}') then
    raise exception 'Missing partially_graded count or supportsSearch flag %', result->'counts';
  end if;
  if not (public.teacher_grading_queue('{"status":"partially_graded"}') @> '{"counts":{"partially_graded":1},"globalPending":23}')
    or jsonb_array_length(public.teacher_grading_queue('{"status":"partially_graded"}')->'pageIds') <> 1 then
    raise exception 'partially_graded filter failed';
  end if;
  if jsonb_array_length(public.teacher_grading_queue('{"search":"speed"}')->'pageIds') <> 15
    or (public.teacher_grading_queue('{"search":"speed"}')->'counts'->>'all')::int <> 17 then
    raise exception 'Cross-page search failed';
  end if;
  if jsonb_array_length(public.teacher_grading_queue('{"search":"  LÀN  ","skill":"reading"}')->'pageIds') <> 1 then
    raise exception 'Accent-insensitive student search failed';
  end if;
  if jsonb_array_length(public.teacher_grading_queue('{"sort":"oldest"}')->'pageIds') <> 15
    or jsonb_array_length(public.teacher_grading_queue('{"sort":"newest"}')->'pageIds') <> 15
    or jsonb_array_length(public.teacher_grading_queue('{"sort":"student"}')->'pageIds') <> 15 then
    raise exception 'Queue sort modes failed';
  end if;

  perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
  if not (public.teacher_grading_queue('{"showTests":true}') @> '{"globalTotal":0,"items":[],"groups":[]}')
    then raise exception 'Teacher isolation failed'; end if;

  perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
  if not (public.get_teacher_student_momentum_alerts(3) @> '{"ok":true}') then
    raise exception 'Momentum alerts RPC failed';
  end if;
end $$;
rollback;
