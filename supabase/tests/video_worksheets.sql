-- Disposable local/CI only: real class, student session, teacher, and RPC authorization.
begin;
insert into auth.users(id) values
 ('41000000-0000-0000-0000-000000000001'),('41000000-0000-0000-0000-000000000002');
insert into public.students(id,teacher_id,name,pin_code) values
 ('41000000-0000-0000-0000-000000000011','41000000-0000-0000-0000-000000000001','First learner','410011'),
 ('41000000-0000-0000-0000-000000000012','41000000-0000-0000-0000-000000000001','Another class','410012'),
 ('41000000-0000-0000-0000-000000000013','41000000-0000-0000-0000-000000000002','Other teacher','410013'),
 ('41000000-0000-0000-0000-000000000014','41000000-0000-0000-0000-000000000001','Class peer','410014');
insert into public.classes(id,teacher_id,name,primary_track,supported_tracks,is_archived) values
 ('41000000-0000-0000-0000-000000000021','41000000-0000-0000-0000-000000000001','Fixture IELTS','ielts',array['ielts'],false),
 ('41000000-0000-0000-0000-000000000022','41000000-0000-0000-0000-000000000001','Separate class','toeic',array['toeic'],false),
 ('41000000-0000-0000-0000-000000000023','41000000-0000-0000-0000-000000000002','Other teacher class','toeic',array['toeic'],false),
 ('41000000-0000-0000-0000-000000000024','41000000-0000-0000-0000-000000000001','Inactive class','toeic',array['toeic'],true);
insert into public.class_members(class_id,student_id) values
 ('41000000-0000-0000-0000-000000000021','41000000-0000-0000-0000-000000000011'),
 ('41000000-0000-0000-0000-000000000021','41000000-0000-0000-0000-000000000013'),
 ('41000000-0000-0000-0000-000000000021','41000000-0000-0000-0000-000000000014'),
 ('41000000-0000-0000-0000-000000000022','41000000-0000-0000-0000-000000000012'),
 ('41000000-0000-0000-0000-000000000023','41000000-0000-0000-0000-000000000013');
do $setup$ begin perform set_config('vw.first_token', public.issue_or_refresh_student_session('41000000-0000-0000-0000-000000000011')->>'session_token', true); end $setup$;
do $setup$ begin perform set_config('vw.other_class_token', public.issue_or_refresh_student_session('41000000-0000-0000-0000-000000000012')->>'session_token', true); end $setup$;
do $setup$ begin perform set_config('vw.other_teacher_token', public.issue_or_refresh_student_session('41000000-0000-0000-0000-000000000013')->>'session_token', true); end $setup$;
do $setup$ begin perform set_config('vw.peer_token', public.issue_or_refresh_student_session('41000000-0000-0000-0000-000000000014')->>'session_token', true); end $setup$;
do $setup$ begin perform set_config('vw.expected_student_id', '41000000-0000-0000-0000-000000000011', true); end $setup$;
do $setup$ begin perform set_config('vw.class_id', '41000000-0000-0000-0000-000000000021', true); end $setup$;
do $setup$ begin perform set_config('vw.assignment_id', '41000000-0000-0000-0000-000000000031', true); end $setup$;
do $setup$ begin perform set_config('vw.source',
 '# Fixture worksheet' || chr(10) || chr(10) || '| Item | Answer |' || chr(10) || '| --- | --- |' ||
 chr(10) || '| A | _____ |' || chr(10) ||
 repeat('![visual](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXYAAAAASUVORK5CYII=)' || chr(10), 5)
 || repeat('a', 350000), true); end $setup$;

set local role anon;
do $test$
begin
 if has_table_privilege(current_user, 'public.video_response_assignments', 'select')
    or has_table_privilege(current_user, 'public.video_response_submissions', 'insert')
    or has_function_privilege('public.video_worksheet_teacher_list()', 'execute') then
   raise exception 'unexpected anonymous direct/table/teacher access';
 end if;
 begin
   perform public.video_worksheet_student_list(current_setting('vw.expected_student_id')::uuid);
   raise exception 'missing token accepted';
 exception when insufficient_privilege then null; end;
end;
$test$;
reset role;

set local role authenticated;
do $setup$ begin perform set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000001',true); end $setup$;
do $test$
declare
  c uuid := current_setting('vw.class_id')::uuid;
  draft_id uuid := '41000000-0000-0000-0000-000000000032';
  id uuid := current_setting('vw.assignment_id')::uuid;
  instructions text := current_setting('vw.source');
  response jsonb;
begin
 if has_table_privilege(current_user, 'public.video_response_assignments', 'select')
    or has_table_privilege(current_user, 'public.video_response_submissions', 'update') then
   raise exception 'unexpected teacher table privileges';
 end if;
 begin
   perform public.video_worksheet_teacher_save('41000000-0000-0000-0000-000000000023','Reject','Fixture content','',array['Q'],'published',null,id);
   raise exception 'foreign owner class accepted';
 exception when insufficient_privilege then null; end;
 begin
   perform public.video_worksheet_teacher_save('41000000-0000-0000-0000-000000000024','Reject','Fixture content','',array['Q'],'published',null,id);
   raise exception 'inactive class accepted';
 exception when insufficient_privilege then null; end;
 begin
   perform public.video_worksheet_teacher_save(c,E'\n\t','Fixture content','',array['Q'],'published',null,id);
   raise exception 'whitespace title accepted';
 exception when invalid_parameter_value then null; end;
 begin
   perform public.video_worksheet_teacher_save(c,'Reject','![external](https://example.invalid/photo.png)','',array['Q'],'published',null,id);
   raise exception 'external image accepted';
 exception when invalid_parameter_value then null; end;
 begin
   perform public.video_worksheet_teacher_save(c,'Reject','![invalid](data:image/png;base64,AAAAAAAAAAAAAAAA)','',array['Q'],'published',null,id);
   raise exception 'fake MIME accepted';
 exception when invalid_parameter_value then null; end;
 begin
   perform public.video_worksheet_teacher_save(c,'Reject','<img src="ignored">','',array['Q'],'published',null,id);
   raise exception 'raw HTML accepted';
 exception when invalid_parameter_value then null; end;
 begin
   perform public.video_worksheet_teacher_save(c,'Reject','Fixture content','https://youtube.com@example.invalid/x',array['Q'],'published',null,id);
   raise exception 'unapproved link accepted';
 exception when invalid_parameter_value then null; end;
 begin
   perform public.video_worksheet_teacher_save(c,'Reject','Fixture content','',array[E'\n\t'],'published',null,id);
   raise exception 'whitespace prompt accepted';
 exception when invalid_parameter_value then null; end;
 perform public.video_worksheet_teacher_save(c,'Draft title','Draft worksheet','',array['Not yet assigned'],'draft',null,draft_id);
 response := public.video_worksheet_teacher_save(c,'Fixture ESL video',instructions,'',array['First answer','Second answer'],'published',null,id);
 if response->>'id' is distinct from id::text or response->>'instructions' is distinct from instructions
    or response->>'video_url' is not null then raise exception 'published record not preserved'; end if;
 response := public.video_worksheet_teacher_save(c,'Fixture ESL video',instructions,'',array['First answer','Second answer'],'published',null,id);
 if response->>'id' is distinct from id::text or jsonb_array_length(public.video_worksheet_teacher_list()) <> 2
 then raise exception 'teacher retry did not return original'; end if;
 begin
   perform public.video_worksheet_teacher_save(c,'Edited input',instructions,'',array['First answer','Second answer'],'published',null,id);
   raise exception 'conflicting retry accepted';
 exception when unique_violation then null; end;
 begin
   perform public.video_worksheet_teacher_save(c,'Fixture ESL video','Changed','',array['First answer','Second answer'],'published',id,null);
   raise exception 'published worksheet changed';
 exception when invalid_parameter_value then null; end;
 if exists (select 1 from jsonb_array_elements(public.video_worksheet_teacher_list()) r
     where r ? 'instructions' or r ? 'teacher_id' or r ? 'questions') then raise exception 'teacher summary includes large/private fields'; end if;
end;
$test$;
reset role;

set local role anon;
do $setup$ begin perform set_config('vw.expected_student_id','41000000-0000-0000-0000-000000000011',true); end $setup$;
do $setup$ begin perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('vw.first_token'))::text,true); end $setup$;
do $test$
declare
 id uuid := current_setting('vw.assignment_id')::uuid;
 list jsonb := public.video_worksheet_student_list(current_setting('vw.expected_student_id')::uuid);
 item jsonb := public.video_worksheet_student_get(id,current_setting('vw.expected_student_id')::uuid);
 response jsonb;
 replay jsonb;
begin
 if jsonb_array_length(list) <> 1 or list->0->'assignment'->>'id' is distinct from id::text
    or (list->0->'assignment') ? 'instructions' or (list->0->'assignment') ? 'teacher_id'
    or (list->0->'assignment') ? 'questions' or list->0->'submission' is distinct from 'null'::jsonb
 then raise exception 'wrong list scope/shape'; end if;
 if item->'assignment'->>'instructions' is distinct from current_setting('vw.source') or
    public.video_worksheet_student_get('41000000-0000-0000-0000-000000000032',current_setting('vw.expected_student_id')::uuid) is not null
 then raise exception 'detail did not preserve source or exposed draft'; end if;
 begin
   perform public.video_worksheet_student_submit(id,array[E'\n\t','Answer 2'],current_setting('vw.expected_student_id')::uuid);
   raise exception 'whitespace response accepted';
 exception when invalid_parameter_value then null; end;
 response := public.video_worksheet_student_submit(id,array['Student answer 1','Student answer 2'],current_setting('vw.expected_student_id')::uuid);
 replay := public.video_worksheet_student_submit(id,array['Student answer 1','Student answer 2'],current_setting('vw.expected_student_id')::uuid);
 if response->>'id' is null or response is distinct from replay then raise exception 'student retry differs'; end if;
 begin
   perform public.video_worksheet_student_submit(id,array['Modified answer','Student answer 2'],current_setting('vw.expected_student_id')::uuid);
   raise exception 'second different response accepted';
 exception when unique_violation then null; end;
 perform set_config('vw.submission_id',response->>'id',true);
 if exists (select 1 from jsonb_array_elements(public.video_worksheet_student_list(current_setting('vw.expected_student_id')::uuid)) r
     where (r->'submission') ? 'answers' or (r->'submission') ? 'feedback') then raise exception 'summary contains answer data'; end if;
end;
$test$;

do $test$
declare
  id uuid := current_setting('vw.assignment_id')::uuid;
  token_name text;
begin
  begin
    perform public.video_worksheet_student_submit(id,array['Wrong learner','Other answer'],'41000000-0000-0000-0000-000000000014');
    raise exception 'token/expected identity mismatch accepted';
  exception when insufficient_privilege then null; end;
  for token_name in select unnest(array['vw.other_class_token','vw.other_teacher_token']) loop
    perform set_config('vw.expected_student_id',case when token_name='vw.other_class_token'
      then '41000000-0000-0000-0000-000000000012' else '41000000-0000-0000-0000-000000000013' end,true);
    perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting(token_name))::text,true);
    if public.video_worksheet_student_get(id,current_setting('vw.expected_student_id')::uuid) is not null or jsonb_array_length(public.video_worksheet_student_list(current_setting('vw.expected_student_id')::uuid)) <> 0
    then raise exception 'another class/teacher received worksheet'; end if;
    begin
      perform public.video_worksheet_student_submit(id,array['Cross class','Cross teacher'],current_setting('vw.expected_student_id')::uuid);
      raise exception 'out-of-scope learner submission accepted';
    exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('vw.peer_token'))::text,true);
  perform set_config('vw.expected_student_id','41000000-0000-0000-0000-000000000014',true);
  if public.video_worksheet_student_get(id,current_setting('vw.expected_student_id')::uuid)->'submission' is distinct from 'null'::jsonb
  then raise exception 'class peer received another learners answers'; end if;
end;
$test$;
reset role;

set local role authenticated;
do $setup$ begin perform set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000002',true); end $setup$;
do $test$
declare id uuid := current_setting('vw.assignment_id')::uuid;
begin
 if public.video_worksheet_teacher_get(id) is not null
    or jsonb_array_length(public.video_worksheet_teacher_list()) <> 0
    or jsonb_array_length(public.video_worksheet_teacher_submissions(id)) <> 0 then
   raise exception 'another teacher received protected records';
 end if;
 begin
   perform public.video_worksheet_teacher_feedback(current_setting('vw.submission_id')::uuid,'No');
   raise exception 'non-owner feedback accepted';
 exception when insufficient_privilege then null; end;
end;
$test$;

do $setup$ begin perform set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000001',true); end $setup$;
do $test$
declare
  id uuid := current_setting('vw.assignment_id')::uuid;
  c uuid := current_setting('vw.class_id')::uuid;
  note jsonb;
begin
 if public.video_worksheet_teacher_submissions(id)->0->>'student_name' is distinct from 'First learner'
 then raise exception 'owner cannot see actual learner response'; end if;
 begin
   perform public.video_worksheet_teacher_feedback(current_setting('vw.submission_id')::uuid,E'\n\t');
   raise exception 'whitespace feedback accepted';
 exception when invalid_parameter_value then null; end;
 note := public.video_worksheet_teacher_feedback(current_setting('vw.submission_id')::uuid,'Read and reviewed.');
 if note->>'feedback' is distinct from 'Read and reviewed.' or note->>'reviewed_at' is null
 then raise exception 'teacher feedback not acknowledged'; end if;
 perform public.video_worksheet_teacher_save(c,'Updated title',current_setting('vw.source'),
   'https://youtu.be/example',array['First answer','Second answer'],'published',id,null);
end;
$test$;
reset role;

set local role anon;
do $setup$ begin perform set_config('vw.expected_student_id','41000000-0000-0000-0000-000000000011',true); end $setup$;
do $setup$ begin perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('vw.first_token'))::text,true); end $setup$;
do $test$
declare item jsonb := public.video_worksheet_student_get(current_setting('vw.assignment_id')::uuid,current_setting('vw.expected_student_id')::uuid);
begin
 if item->'assignment'->>'video_url' is distinct from 'https://youtu.be/example'
   or item->'submission'->>'feedback' is distinct from 'Read and reviewed.'
 then raise exception 'link change or feedback not visible to assigned learner'; end if;
end;
$test$;
reset role;


-- Update only the published fixture's late-added link. These are all synthetic paths.
set local role authenticated;
do $setup$ begin perform set_config('request.jwt.claim.sub','41000000-0000-0000-0000-000000000001',true); end $setup$;
do $test$
declare
  id uuid := current_setting('vw.assignment_id')::uuid;
  c uuid := current_setting('vw.class_id')::uuid;
  url text;
  fixture text := 'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/%C4%90%E1%BB%81%2Fvideo/Fake-board.mp4';
  result jsonb;
begin
 foreach url in array array[
   'http://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/tag/clip.mp4',
   'https://github.com.example.invalid/thangloinvy/toeic-vocabulary-gif/releases/download/tag/clip.mp4',
   'https://user@github.com/thangloinvy/toeic-vocabulary-gif/releases/download/tag/clip.mp4',
   'https://github.com:444/thangloinvy/toeic-vocabulary-gif/releases/download/tag/clip.mp4',
   'https://github.com/another/toeic-vocabulary-gif/releases/download/tag/clip.mp4',
   'https://github.com/thangloinvy/another-repo/releases/download/tag/clip.mp4',
   'https://github.com/thangloinvy/toeic-vocabulary-gif/blob/main/clip.mp4',
   'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/folder/tag/clip.mp4',
   'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/../clip.mp4',
   'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/%2E%2E%2Ftag/clip.mp4',
   'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/tag/path%2Fclip.mp4',
   'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/tag/weird%00.mp4',
   'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/%ZZ/clip.mp4',
   'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/tag/clip.webm',
   'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/tag/clip.mp4?redirect=other',
   'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/tag/clip.mp4#anchor'
 ] loop
   begin
     perform public.video_worksheet_teacher_save(c,'Updated title',current_setting('vw.source'),
       url,array['First answer','Second answer'],'published',id,null);
     raise exception 'unexpected MP4 link shape accepted';
   exception when invalid_parameter_value then null;
   end;
 end loop;
 result := public.video_worksheet_teacher_save(c,'Updated title',current_setting('vw.source'),
   fixture,array['First answer','Second answer'],'published',id,null);
 if result->>'video_url' is distinct from fixture
    or result->>'instructions' is distinct from current_setting('vw.source')
    or result->'questions' is distinct from '["First answer","Second answer"]'::jsonb
 then raise exception 'valid MP4 URL was not preserved without changing worksheet content'; end if;
end;
$test$;
reset role;

set local role anon;
do $test$
declare item jsonb := public.video_worksheet_student_get(current_setting('vw.assignment_id')::uuid,current_setting('vw.expected_student_id')::uuid);
begin
 if item->'assignment'->>'video_url' is distinct from
     'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/%C4%90%E1%BB%81%2Fvideo/Fake-board.mp4'
     or item->'submission'->>'feedback' is distinct from 'Read and reviewed.'
 then raise exception 'late MP4 update did not propagate without touching feedback'; end if;
end;
$test$;
reset role;

delete from public.class_members where class_id=current_setting('vw.class_id')::uuid
 and student_id='41000000-0000-0000-0000-000000000011';
set local role anon;
do $test$
begin
 if public.video_worksheet_student_get(current_setting('vw.assignment_id')::uuid,current_setting('vw.expected_student_id')::uuid) is not null
    or jsonb_array_length(public.video_worksheet_student_list(current_setting('vw.expected_student_id')::uuid)) <> 0
 then raise exception 'removed learner retained access'; end if;
end;
$test$;
reset role;
select 'PASS | video worksheets: scoped draft/publish/retry, media, answers, ownership and feedback' as result;
rollback;
