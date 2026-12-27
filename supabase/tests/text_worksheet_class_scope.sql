-- Disposable local/CI only. Class worksheet scope and non-destructive conversion.
begin;

insert into auth.users(id) values ('48000000-0000-4000-8000-000000000001'), ('48000000-0000-4000-8000-000000000002');
insert into public.students(id,teacher_id,name,pin_code,is_test_student) values
 ('48000000-0000-4000-8000-000000000011','48000000-0000-4000-8000-000000000001','Quân fixture','480011',false),
 ('48000000-0000-4000-8000-000000000012','48000000-0000-4000-8000-000000000001','Demo fixture','480012',false),
 ('48000000-0000-4000-8000-000000000013','48000000-0000-4000-8000-000000000001','Same teacher other class','480013',false),
 ('48000000-0000-4000-8000-000000000014','48000000-0000-4000-8000-000000000001','Other class test','480014',true),
 ('48000000-0000-4000-8000-000000000015','48000000-0000-4000-8000-000000000002','Other teacher fixture','480015',false),
 ('48000000-0000-4000-8000-000000000016','48000000-0000-4000-8000-000000000001','Joined after publication','480016',false);
insert into public.classes(id,teacher_id,name,primary_track,supported_tracks,is_archived) values
 ('48000000-0000-4000-8000-000000000021','48000000-0000-4000-8000-000000000001','Class worksheet','ielts',array['ielts'],false),
 ('48000000-0000-4000-8000-000000000022','48000000-0000-4000-8000-000000000001','Other class','toeic',array['toeic'],false),
 ('48000000-0000-4000-8000-000000000023','48000000-0000-4000-8000-000000000002','Other teacher class','toeic',array['toeic'],false),
 ('48000000-0000-4000-8000-000000000024','48000000-0000-4000-8000-000000000001','Closed class','toeic',array['toeic'],true);
insert into public.class_members(class_id,student_id) values
 ('48000000-0000-4000-8000-000000000021','48000000-0000-4000-8000-000000000011'),('48000000-0000-4000-8000-000000000021','48000000-0000-4000-8000-000000000012'),('48000000-0000-4000-8000-000000000022','48000000-0000-4000-8000-000000000013'),
 ('48000000-0000-4000-8000-000000000022','48000000-0000-4000-8000-000000000014'),('48000000-0000-4000-8000-000000000023','48000000-0000-4000-8000-000000000015'),('48000000-0000-4000-8000-000000000021','48000000-0000-4000-8000-000000000015');
insert into public.reading_books(id,teacher_id,title,status,assigned_student_ids)
 values ('48000000-0000-4000-8000-000000000031','48000000-0000-4000-8000-000000000001','Worksheet to convert','published',jsonb_build_array('48000000-0000-4000-8000-000000000011', '48000000-0000-4000-8000-000000000012')),
        ('48000000-0000-4000-8000-000000000032','48000000-0000-4000-8000-000000000001','Extensive Reading control','published',jsonb_build_array('48000000-0000-4000-8000-000000000013')),
        ('48000000-0000-4000-8000-000000000033',null,'Shared legacy book','published',jsonb_build_array('48000000-0000-4000-8000-000000000011', '48000000-0000-4000-8000-000000000012'));
insert into public.reading_sections(id,book_id,category,title,sort_order) values
 ('48000000-0000-4000-8000-000000000041','48000000-0000-4000-8000-000000000031','pre_reading','A',1),
 ('48000000-0000-4000-8000-000000000042','48000000-0000-4000-8000-000000000031','vocabulary','B',2),
 ('48000000-0000-4000-8000-000000000043','48000000-0000-4000-8000-000000000031','language','C',3),
 ('48000000-0000-4000-8000-000000000044','48000000-0000-4000-8000-000000000031','discussion','D',4),
 ('48000000-0000-4000-8000-000000000045','48000000-0000-4000-8000-000000000031','project','E',5),
 ('48000000-0000-4000-8000-000000000046','48000000-0000-4000-8000-000000000032','vocabulary','Reading control',1);
insert into public.reading_activities(id,section_id,instruction,activity_type,grading_mode,payload,answer_key) values
 ('48000000-0000-4000-8000-000000000061','48000000-0000-4000-8000-000000000041','Write to explain.','short_answer','teacher_review','{"questions":[{"id":"q1","prompt":"Fixture first prompt","sample_answer":"Fixture answer A1"},{"id":"q2","prompt":"Fixture second prompt","sample_answer":"Fixture answer A2"}]}','{"private_synthetic":true}'),
 ('48000000-0000-4000-8000-000000000062','48000000-0000-4000-8000-000000000042','Write a second explanation.','short_answer','teacher_review','{"questions":[{"id":"q3","prompt":"Fixture prompt B","sample_answer":"Fixture answer B"}]}',null);
insert into public.reading_submissions(id,book_id,section_id,student_id,status,answers,teacher_feedback)
 values ('48000000-0000-4000-8000-000000000051','48000000-0000-4000-8000-000000000031','48000000-0000-4000-8000-000000000041','48000000-0000-4000-8000-000000000011','reviewed','{"fixture":"retain this response"}','Retain feedback'),
        ('48000000-0000-4000-8000-000000000052','48000000-0000-4000-8000-000000000031','48000000-0000-4000-8000-000000000041','48000000-0000-4000-8000-000000000013','submitted','{"fixture":"former roster response"}',null);
do $$
declare n text;
begin
  for n in select id::text from public.students where id::text like '48000000-%' loop
    perform set_config('worksheet.token_' || right(n,2), public.issue_or_refresh_student_session(n::uuid)->>'session_token',true);
  end loop;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','48000000-0000-4000-8000-000000000001',true);

do $$
begin
  begin
    update public.reading_books set worksheet_class_id='48000000-0000-4000-8000-000000000023' where id='48000000-0000-4000-8000-000000000031';
    raise exception 'Foreign teacher class was accepted.';
  exception when insufficient_privilege then null; end;
  begin
    update public.reading_books set worksheet_class_id='48000000-0000-4000-8000-000000000024' where id='48000000-0000-4000-8000-000000000031';
    raise exception 'Archived class was accepted.';
  exception when insufficient_privilege then null; end;
  begin
    update public.reading_books set worksheet_class_id='48000000-0000-4000-8000-000000000021',teacher_id='48000000-0000-4000-8000-000000000001' where id='48000000-0000-4000-8000-000000000033';
    raise exception 'An ordinary teacher took over shared Reading.';
  exception when insufficient_privilege then null; end;
  begin
    update public.reading_books set worksheet_class_id='48000000-0000-4000-8000-000000000021',assigned_student_ids='[]'::jsonb where id='48000000-0000-4000-8000-000000000031';
    raise exception 'Empty roster was accepted.';
  exception when invalid_parameter_value then null; end;
  begin
    update public.reading_books set worksheet_class_id='48000000-0000-4000-8000-000000000021',assigned_student_ids='{}'::jsonb where id='48000000-0000-4000-8000-000000000031';
    raise exception 'A non-array roster was accepted.';
  exception when invalid_parameter_value then null; end;
  begin
    update public.reading_books set worksheet_class_id='48000000-0000-4000-8000-000000000021',assigned_student_ids=jsonb_build_array('48000000-0000-4000-8000-000000000011', '48000000-0000-4000-8000-000000000011') where id='48000000-0000-4000-8000-000000000031';
    raise exception 'Duplicate learners were accepted.';
  exception when invalid_parameter_value then null; end;
  begin
    update public.reading_books set worksheet_class_id='48000000-0000-4000-8000-000000000021',assigned_student_ids=jsonb_build_array('48000000-0000-4000-8000-000000000011', '48000000-0000-4000-8000-000000000013') where id='48000000-0000-4000-8000-000000000031';
    raise exception 'Same-teacher outsider was accepted.';
  exception when invalid_parameter_value then null; end;
  begin
    update public.reading_books set worksheet_class_id='48000000-0000-4000-8000-000000000021',assigned_student_ids=jsonb_build_array('48000000-0000-4000-8000-000000000011', '48000000-0000-4000-8000-000000000015') where id='48000000-0000-4000-8000-000000000031';
    raise exception 'A foreign learner with a cross-listed membership was accepted.';
  exception when invalid_parameter_value then null; end;
  if not exists (select 1 from public.reading_books where id='48000000-0000-4000-8000-000000000031' and worksheet_class_id is null
    and assigned_student_ids=jsonb_build_array('48000000-0000-4000-8000-000000000011', '48000000-0000-4000-8000-000000000012') and status='published') then
    raise exception 'Rejected attempts changed original Reading metadata.';
  end if;
  update public.reading_books set worksheet_class_id='48000000-0000-4000-8000-000000000021' where id='48000000-0000-4000-8000-000000000031';
  if not found then raise exception 'Teacher conversion did not update one row.'; end if;

  begin
    update public.reading_books set worksheet_class_id=null where id='48000000-0000-4000-8000-000000000031';
    raise exception 'Published worksheet fell open to ordinary Reading.';
  exception when insufficient_privilege then null; end;
  begin
    update public.reading_books set worksheet_class_id='48000000-0000-4000-8000-000000000022',assigned_student_ids=jsonb_build_array('48000000-0000-4000-8000-000000000013') where id='48000000-0000-4000-8000-000000000031';
    raise exception 'Published worksheet could change classes.';
  exception when insufficient_privilege then null; end;
end
$$;
reset role;

insert into public.class_members(class_id,student_id) values ('48000000-0000-4000-8000-000000000021','48000000-0000-4000-8000-000000000016');
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$
declare n text; list_row jsonb; detail jsonb;
begin
  foreach n in array array['11','12'] loop
    perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('worksheet.token_'||n))::text,true);
    select a.value->'book' into list_row from jsonb_array_elements(public.get_student_reading_books()) a(value)
      where a.value->'book'->>'id'='48000000-0000-4000-8000-000000000031';
    detail := public.get_reading_book_detail(null,'48000000-0000-4000-8000-000000000031');
    if list_row is null
      or list_row->>'worksheet_class_id' is distinct from '48000000-0000-4000-8000-000000000021'
      or list_row->'assigned_student_ids' is distinct from jsonb_build_array('48000000-0000-4000-8000-0000000000'||n)
      or detail->'book'->>'worksheet_class_id' is distinct from '48000000-0000-4000-8000-000000000021'
      or detail->'book'->'assigned_student_ids' is distinct from list_row->'assigned_student_ids'
      or (select jsonb_agg(x->>'title') from jsonb_array_elements(detail->'sections') x) is distinct from '["A","B","C","D","E"]'::jsonb then
      raise exception 'Assigned learner lost class/sections, or API exposed another learner ID.';
    end if;
    if n='11' and (detail#>>'{submissions,0,answers,fixture}' is distinct from 'retain this response'
      or detail#>>'{submissions,0,teacher_feedback}' is distinct from 'Retain feedback') then
      raise exception 'Conversion lost assigned learner history.';
    end if;
    if detail#>>'{activities,0,payload,questions,0,id}' is distinct from 'q1'
      or detail#>>'{activities,0,payload,questions,1,prompt}' is distinct from 'Fixture second prompt'
      or (n='11' and detail#>>'{activities,0,payload,questions,0,sample_answer}' is distinct from 'Fixture answer A1')
      or (n='12' and (detail#>'{activities,0,payload,questions,0,sample_answer}' is not null or detail#>'{activities,0,payload,questions,1,sample_answer}' is not null)) then
      raise exception 'Short answer samples or learner prompts are not correctly scoped to own released review.';
    end if;
    if n='12' then
      perform public.save_student_reading_section(null,'48000000-0000-4000-8000-000000000031','48000000-0000-4000-8000-000000000042','{"fixture":"regular Demo"}','submitted');
      detail := public.get_reading_book_detail(null,'48000000-0000-4000-8000-000000000031');
      if detail#>'{activities,1,payload,questions,0,sample_answer}' is not null then
        raise exception 'Pending manual submission exposed sample before review.';
      end if;
    end if;
  end loop;

  foreach n in array array['13','14','15','16'] loop
    perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('worksheet.token_'||n))::text,true);
    if exists (select 1 from jsonb_array_elements(public.get_student_reading_books()) x where x->'book'->>'id'='48000000-0000-4000-8000-000000000031') then
      raise exception 'Worksheet listed for disallowed learner %. Previous submission or test flag must not override.',n;
    end if;
    begin
      perform public.get_reading_book_detail(null,'48000000-0000-4000-8000-000000000031');
      raise exception 'Outsider opened worksheet.';
    exception when raise_exception then
      if sqlerrm <> 'Không tìm thấy cuốn sách hoặc sách chưa được mở cho bạn.' then raise; end if;
    end;
    begin
      perform public.save_student_reading_section(null,'48000000-0000-4000-8000-000000000031','48000000-0000-4000-8000-000000000041','{"fixture":"unauthorized overwrite"}','submitted');
      raise exception 'Outsider wrote worksheet.';
    exception when raise_exception then
      if sqlerrm <> 'Không tìm thấy mục bài tập hoặc sách chưa xuất bản.' then raise; end if;
    end;
  end loop;

  perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('worksheet.token_13'))::text,true);
  if not exists (select 1 from jsonb_array_elements(public.get_student_reading_books()) x where x->'book'->>'id'='48000000-0000-4000-8000-000000000032')
     or public.get_reading_book_detail(null,'48000000-0000-4000-8000-000000000032')->'book'->>'id' is distinct from '48000000-0000-4000-8000-000000000032' then
    raise exception 'Unrelated Extensive Reading was affected.';
  end if;
  perform public.save_student_reading_section(null,'48000000-0000-4000-8000-000000000032','48000000-0000-4000-8000-000000000046','{"fixture":"Reading control"}','submitted');
end
$$;
reset role;

delete from public.class_members where class_id='48000000-0000-4000-8000-000000000021' and student_id='48000000-0000-4000-8000-000000000012';
set local role anon;
select set_config('request.headers',jsonb_build_object('x-student-token',current_setting('worksheet.token_12'))::text,true);
do $$
begin
  if exists (select 1 from jsonb_array_elements(public.get_student_reading_books()) x where x->'book'->>'id'='48000000-0000-4000-8000-000000000031') then
    raise exception 'Removed member still sees worksheet with a historical receipt.';
  end if;
  begin
    perform public.save_student_reading_section(null,'48000000-0000-4000-8000-000000000031','48000000-0000-4000-8000-000000000042','{"fixture":"removed learner"}','submitted');
    raise exception 'Removed member wrote via a previously opened worksheet.';
  exception when raise_exception then
    if sqlerrm <> 'Không tìm thấy mục bài tập hoặc sách chưa xuất bản.' then raise; end if;
  end;
end
$$;
reset role;

-- A late auto-save must never replace a submitted or a graded answer.
savepoint reading_race;
set local role anon;
select set_config('request.headers',jsonb_build_object('x-student-token',current_setting('worksheet.token_11'))::text,true);
do $$
declare
  book uuid := '48000000-0000-4000-8000-000000000031';
  section uuid := '48000000-0000-4000-8000-000000000042';
  prior timestamptz;
  sid uuid;
begin
  perform public.save_student_reading_section(null, book, section, '{"draft":true}', 'in_progress');
  prior := (public.submit_reading_section_checked(book,section,'{"answer":"final"}') #>> '{submission,updated_at}')::timestamptz;
  if prior is null then raise exception 'Receipt lacks version'; end if;
  foreach sid in array array[section,'48000000-0000-4000-8000-000000000041'::uuid] loop
    begin
      perform public.save_student_reading_section(null,book,sid,'{"answer":"stale"}','in_progress');
      raise exception 'Stale draft accepted';
    exception when raise_exception then
      if sqlerrm not like 'Bài đã được nộp.%' then raise; end if;
    end;
  end loop;
  perform public.submit_reading_section_checked(book,section,'{"answer":"new"}',null,prior);
  begin
    perform public.submit_reading_section_checked(book,section,'{"answer":"old tab"}',null,prior);
    raise exception 'Stale submission accepted';
  exception when raise_exception then
    if sqlerrm not like 'Bài đã thay đổi%' then raise; end if;
  end;
end $$;
reset role;
do $$
begin
  if not exists(select from public.reading_submissions where student_id='48000000-0000-4000-8000-000000000011'
    and section_id='48000000-0000-4000-8000-000000000042' and answers='{"answer":"new"}' and status='submitted')
    then raise exception 'Latest receipt missing'; end if;
end $$;
rollback to reading_race;

update public.classes set is_archived=true where id='48000000-0000-4000-8000-000000000021';
set local role anon;
select set_config('request.headers',jsonb_build_object('x-student-token',current_setting('worksheet.token_11'))::text,true);
do $$
begin
  if exists (select 1 from jsonb_array_elements(public.get_student_reading_books()) x where x->'book'->>'id'='48000000-0000-4000-8000-000000000031') then
    raise exception 'Archived class let a member see a worksheet.';
  end if;
end
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','48000000-0000-4000-8000-000000000001',true);
update public.reading_books set status='draft' where id='48000000-0000-4000-8000-000000000031';
reset role;
do $$
begin
  if not exists (select 1 from public.reading_books where id='48000000-0000-4000-8000-000000000031' and worksheet_class_id='48000000-0000-4000-8000-000000000021' and status='draft' and assigned_student_ids=jsonb_build_array('48000000-0000-4000-8000-000000000011', '48000000-0000-4000-8000-000000000012'))
    or (select count(*) from public.reading_sections where book_id='48000000-0000-4000-8000-000000000031') <> 5
    or not exists (select 1 from public.reading_activities where id='48000000-0000-4000-8000-000000000061' and answer_key='{"private_synthetic":true}'::jsonb)
    or not exists (select 1 from public.reading_submissions where id='48000000-0000-4000-8000-000000000051' and answers='{"fixture":"retain this response"}'::jsonb and teacher_feedback='Retain feedback')
    or not exists (select 1 from public.reading_submissions where id='48000000-0000-4000-8000-000000000052' and status='submitted' and answers='{"fixture":"former roster response"}'::jsonb)
    or not exists (select 1 from public.reading_submissions where book_id='48000000-0000-4000-8000-000000000031' and student_id='48000000-0000-4000-8000-000000000012' and answers='{"fixture":"regular Demo"}'::jsonb) then
    raise exception 'Rollback deleted content, bindings, or past receipts.';
  end if;
end
$$;
select 'PASS | worksheet conversion, member scope, history and safe unpublish' as result;
rollback;
