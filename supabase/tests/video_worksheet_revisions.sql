-- Disposable local/CI regression for the same-assignment, immutable-source rollout.
begin;
insert into auth.users(id) values ('43000000-0000-0000-0000-000000000001'),('43000000-0000-0000-0000-000000000002');
insert into public.classes(id,teacher_id,name,primary_track,supported_tracks,is_archived) values
 ('43000000-0000-0000-0000-000000000021','43000000-0000-0000-0000-000000000001','Source revisions','ielts',array['ielts'],false),
 ('43000000-0000-0000-0000-000000000022','43000000-0000-0000-0000-000000000001','Other class','ielts',array['ielts'],false);
insert into public.students(id,teacher_id,name,pin_code)
 select ('43000000-0000-0000-0000-00000000001'||i)::uuid,
   '43000000-0000-0000-0000-000000000001','Learner '||i,'43001'||i from generate_series(1,5) i;
insert into public.class_members(class_id,student_id)
 select case when right(id::text,1)='5' then '43000000-0000-0000-0000-000000000022'::uuid
   else '43000000-0000-0000-0000-000000000021'::uuid end,id
 from public.students where name like 'Learner %' and id::text like '43000000-%';
do $setup$
declare i integer;
begin
  for i in 1..5 loop perform set_config('vwrev.token'||i,
    public.issue_or_refresh_student_session(('43000000-0000-0000-0000-00000000001'||i)::uuid)->>'session_token',true);
  end loop;
  perform set_config('vwrev.id','43000000-0000-0000-0000-000000000031',true);
end;
$setup$;

set local role authenticated;
select set_config('request.jwt.claim.sub','43000000-0000-0000-0000-000000000001',true);
do $test$
begin
  perform public.video_worksheet_teacher_save('43000000-0000-0000-0000-000000000021','Ambiguous fixture',
    E'# Unrelated literal\n\nVisible item [[answer]]','',array['Different stored label'],'published',null,'43000000-0000-0000-0000-000000000032');
  if public.video_worksheet_teacher_get_revision('43000000-0000-0000-0000-000000000032')->'editable_source' is distinct from 'null'::jsonb
  then raise exception 'ambiguous prior labels became editable'; end if;
  perform public.video_worksheet_teacher_save('43000000-0000-0000-0000-000000000021','Table fixture',
    E'# Table example\n\n| Group | Action |\n| --- | --- |\n| Example | [[answer]] |','',
    array['Action · Example'],'published',null,'43000000-0000-0000-0000-000000000033');
  if public.video_worksheet_teacher_get_revision('43000000-0000-0000-0000-000000000033')->>'editable_source' not like '%[[answer:1]]%'
     or public.video_worksheet_teacher_get_revision('43000000-0000-0000-0000-000000000033')->>'editable_source' is null
  then raise exception 'authored table could not be enumerated'; end if;
  perform public.video_worksheet_teacher_save('43000000-0000-0000-0000-000000000021','Revision fixture',
    E'# Original heading\n\nRead the original note.\n\n1. First item [[answer]]\n2. Second item [[answer]]','',
    array['First item','Second item'],'published',null,current_setting('vwrev.id')::uuid);
end;
$test$;
do $legacy_guidance$
declare
  id uuid:='43000000-0000-0000-0000-000000000034';
  key uuid:='43000000-0000-0000-0000-000000000044';
  body text;
  confirmation jsonb;
begin
  perform public.video_worksheet_teacher_save('43000000-0000-0000-0000-000000000021','Previously accepted fenced fixture',
    E'# Worksheet\n\n```text\nOriginal prompt [[answer]]\n```','',array['Original prompt'],'published',null,id);
  body:=public.video_worksheet_teacher_get_revision(id)->>'editable_source';
  if body is null or strpos(body,'[[answer:1]]')=0 then raise exception 'fixture must have a legacy numbered body'; end if;
  confirmation:=public.video_worksheet_teacher_save_revision(id,1,key,body,'First guidance');
  if confirmation->>'revision' is distinct from '2' or confirmation->>'teacher_guidance' is distinct from 'First guidance'
    or confirmation is distinct from public.video_worksheet_teacher_save_revision(id,1,key,body,'First guidance')
  then raise exception 'exact guidance save should accept legacy numbered body and be idempotent'; end if;
  begin
    perform public.video_worksheet_teacher_save_revision(id,2,gen_random_uuid(),replace(body,'Original prompt','New prompt'),'Other guidance');
    raise exception 'changed legacy fenced body accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.video_worksheet_teacher_save_revision(id,2,gen_random_uuid(),'Arbitrary copied body','Other guidance');
    raise exception 'arbitrary body accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.video_worksheet_teacher_save_revision(id,1,gen_random_uuid(),body,'Stale request');
    raise exception 'stale compare-and-set accepted';
  exception when serialization_failure then null; end;
  confirmation:=public.video_worksheet_teacher_save_revision(id,2,gen_random_uuid(),body,'Second guidance');
  if confirmation->>'revision' is distinct from '3' or confirmation->'assignment'->>'instructions' is distinct from body then
    raise exception 'latest guidance update did not retain original body'; end if;
end
$legacy_guidance$;
reset role;

-- Layout flexibility must not reinterpret columns or group previously separate rows.
do $layout$
declare
  before text := E'| Name | Note |\n| --- | --- |\n| Alpha | [[answer:1]] |\n| Beta | [[answer:2]] |';
  after text := E'New explanatory context.\n\n| Changed name | Revised note |\n| --- | --- |\n| Corrected Alpha | **Explain**. [[answer:1]] |\n| Revised Beta | [[answer:2]] |\n\nExtra closing note.';
  invalid text;
begin
  if video_worksheet_internal.revision_flexible_shape_error(before,after) is not null
  then raise exception 'harmless heading, table label and prompt changes blocked'; end if;
  foreach invalid in array array[
    replace(before,'| Alpha | [[answer:1]] |','| [[answer:1]] | Alpha |'),
    replace(before,'| Alpha | [[answer:1]] |','| New | unmarked |\n| Alpha | [[answer:1]] |'),
    replace(before,'| Alpha | [[answer:1]] |','| Alpha | [hidden](https://example.com/[[answer:1]]) |')
  ] loop
    if video_worksheet_internal.revision_flexible_shape_error(before,invalid) is null
    then raise exception 'moved or hidden binding was accepted'; end if;
  end loop;
  if video_worksheet_internal.revision_flexible_shape_error(
      E'## Phase A\nFirst instruction.\nPrompt [[answer:1]]\nSecond instruction.',
      E'# Renamed phase\nFirst instruction.\n\nPrompt, rewritten! [[answer:1]]\nSecond instruction.'
    ) is not null then raise exception 'rewriting one bound prose host or adding blank lines was blocked'; end if;
  if video_worksheet_internal.revision_flexible_shape_error(
      E'## Phase A\nFirst instruction.\nPrompt [[answer:1]]\nSecond instruction.',
      E'## Phase A\nFirst instruction.\nPrompt\nSecond instruction. [[answer:1]]'
    ) is null then raise exception 'moving a prose marker to its neighbor was accepted'; end if;
end
$layout$;

set local role anon;
do $test$
declare id uuid:=current_setting('vwrev.id')::uuid;
  old_id uuid:='43000000-0000-0000-0000-000000000011';
  preexisting uuid:='43000000-0000-0000-0000-000000000012';
begin
  if has_schema_privilege('video_worksheet_internal','USAGE') or
     has_function_privilege('public.video_worksheet_teacher_get_revision(uuid)','execute') then raise exception 'public revision access'; end if;
  perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('vwrev.token1'))::text,true);
  if public.video_worksheet_student_open_revision(id,old_id)->'assignment'->>'revision' is distinct from '1'
  then raise exception 'initial version not 1'; end if;
  perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('vwrev.token2'))::text,true);
  perform set_config('vwrev.receipt1',public.video_worksheet_student_submit(id,array['Existing answer 1','Existing answer 2'],preexisting)->>'id',true);
end;
$test$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','43000000-0000-0000-0000-000000000001',true);
do $test$
declare
  id uuid:=current_setting('vwrev.id')::uuid;
  base text:=public.video_worksheet_teacher_get_revision(id)->>'editable_source';
  edited text:=replace(base,E'# Original heading\n\nRead the original note.',E'## Updated heading\n\nRead the **updated** note.')||E'\n\nNew supporting sentence.';
  key uuid:='43000000-0000-0000-0000-000000000041';
  result jsonb;
  invalid text;
begin
  if base is null or strpos(base,'1. First item [[answer:1]]')=0 then raise exception 'no exact baseline template'; end if;
  foreach invalid in array array[
    replace(base,'[[answer:2]]',''),replace(base,'[[answer:2]]','[[answer:1]]'),
    replace(replace(base,'[[answer:1]]','[[answer:9]]'),'[[answer:2]]','[[answer:1]]'),
    replace(base,'1. First item [[answer:1]]','1. First item `[[answer:1]]`'),
    replace(base,'First item [[answer:1]]','First item[[answer:1]]'),
    replace(base,'First item [[answer:1]]','First item [[answer:1]]!'),
    replace(base,'1. First item [[answer:1]]','1. ** ** [[answer:1]]'),
    replace(base,'1. First item [[answer:1]]','| broken table [[answer:1]] |'),
    base||chr(10)||'Duplicate [[answer:1]]'
  ] loop
    begin
      perform public.video_worksheet_teacher_save_revision(id,1,key,invalid,'');
      raise exception 'accepted invalid slot/structure';
    exception when invalid_parameter_value then null; end;
  end loop;
  result:=public.video_worksheet_teacher_save_revision(id,1,key,edited,'**Revised guidance.**');
  if result->>'revision' is distinct from '2' or result->'assignment'->>'id' is distinct from id::text or
    result->'assignment'->'questions' is distinct from '["First item","Second item"]'::jsonb or
    result is distinct from public.video_worksheet_teacher_save_revision(id,1,key,edited,'**Revised guidance.**')
  then raise exception 'revision or exact retry not preserved'; end if;
  begin
    perform public.video_worksheet_teacher_save_revision(id,1,key,edited,'Different');
    raise exception 'changed replay accepted';
  exception when unique_violation then null; end;
  begin
    perform public.video_worksheet_teacher_save_revision(id,1,gen_random_uuid(),edited,'');
    raise exception 'stale save accepted';
  exception when serialization_failure then null; end;
  if public.video_worksheet_teacher_get(id)->>'instructions' not like '%Read the original note.%'
  then raise exception 'legacy source overwritten'; end if;
  perform set_config('vwrev.v2',edited,true);
end;
$test$;

select set_config('request.jwt.claim.sub','43000000-0000-0000-0000-000000000002',true);
do $test$
begin
  if public.video_worksheet_teacher_get_revision(current_setting('vwrev.id')::uuid) is not null then raise exception 'cross-owner get'; end if;
  begin
    perform public.video_worksheet_teacher_save_revision(current_setting('vwrev.id')::uuid,2,gen_random_uuid(),'No','');
    raise exception 'cross-owner save';
  exception when insufficient_privilege then null; end;
end;
$test$;
reset role;

set local role anon;
do $test$
declare
  id uuid:=current_setting('vwrev.id')::uuid;
  first uuid:='43000000-0000-0000-0000-000000000011';
  preexisting uuid:='43000000-0000-0000-0000-000000000012';
  modern uuid:='43000000-0000-0000-0000-000000000013';
  unstamped uuid:='43000000-0000-0000-0000-000000000014';
  other_class uuid:='43000000-0000-0000-0000-000000000015';
  item jsonb;
  display jsonb;
  receipt jsonb;
begin
  perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('vwrev.token1'))::text,true);
  if public.video_worksheet_student_open_revision(id,first)->'assignment'->>'revision' is distinct from '1'
  then raise exception 'opened learner changed pinned revision'; end if;
  display:=public.video_worksheet_student_current_markdown(id,first,1);
  if display->>'revision' is distinct from '2' or
     display->'content'->>'instructions' is distinct from current_setting('vwrev.v2') or
     display->'content'->>'teacher_guidance' is distinct from '**Revised guidance.**' or display ? 'submission'
  then raise exception 'previously opened learner did not get current display'; end if;
  if public.video_worksheet_student_current_markdown(id,first,2)->'content' is distinct from 'null'::jsonb
  then raise exception 'unchanged revision retransmitted worksheet'; end if;
  begin
    perform public.video_worksheet_student_current_markdown(id,preexisting,1);
    raise exception 'foreign learner identity accepted for refresh';
  exception when insufficient_privilege then null; end;
  perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('vwrev.token2'))::text,true);
  if public.video_worksheet_student_open_revision(id,preexisting)->'submission'->>'id' is distinct from current_setting('vwrev.receipt1')
  then raise exception 'existing receipt was not preserved'; end if;
  if public.video_worksheet_student_current_markdown(id,preexisting,1)->'content'->>'instructions'
     is distinct from current_setting('vwrev.v2')
  then raise exception 'submitted learner did not get current display'; end if;
  perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('vwrev.token4'))::text,true);
  if public.video_worksheet_student_open_revision(id,unstamped,1)->'assignment'->>'revision' is distinct from '1'
  then raise exception 'unstamped browser draft not using v1'; end if;
  perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('vwrev.token5'))::text,true);
  begin
    perform public.video_worksheet_student_open_revision(id,other_class,1);
    raise exception 'cross-class read';
  exception when insufficient_privilege then null; end;
  begin
    perform public.video_worksheet_student_current_markdown(id,other_class,1);
    raise exception 'cross-class current display';
  exception when insufficient_privilege then null; end;
  perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('vwrev.token3'))::text,true);
  if public.video_worksheet_student_current_markdown(id,modern,null)->>'revision' is distinct from '2'
  then raise exception 'new learner did not get current display'; end if;
  begin
    perform public.video_worksheet_student_open_revision(id,modern,2);
    raise exception 'refresh must not bind a previously unopened learner';
  exception when invalid_parameter_value then null; end;
  item:=public.video_worksheet_student_open_revision(id,modern);
  if item->'assignment'->>'instructions' is distinct from current_setting('vwrev.v2') or
    item->'assignment'->>'numbered_revision' is distinct from 'true' then raise exception 'clean learner did not see latest'; end if;
  begin
    perform public.video_worksheet_student_submit(id,array['Wrong pin','Wrong pin'],modern);
    raise exception 'old client permitted to reinterpret v2 pin as v1';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.video_worksheet_student_submit_revision(id,array['Wrong pin','Wrong pin'],modern,1);
    raise exception 'wrong revision accepted';
  exception when invalid_parameter_value then null; end;
  receipt:=public.video_worksheet_student_submit_revision(id,array['First response','Second response'],modern,2);
  if receipt->>'revision' is distinct from '2' or receipt is distinct from
    public.video_worksheet_student_submit_revision(id,array['First response','Second response'],modern,2)
  then raise exception 'pinned write/retry failed'; end if;
  begin
    perform public.video_worksheet_student_get(id,modern);
    raise exception 'old client cross-version receipt';
  exception when invalid_parameter_value then null; end;
  perform set_config('vwrev.receipt2',receipt->>'id',true);
end;
$test$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','43000000-0000-0000-0000-000000000001',true);
do $test$
declare id uuid:=current_setting('vwrev.id')::uuid;
begin
  perform public.video_worksheet_teacher_save_revision(id,2,gen_random_uuid(),
    replace(current_setting('vwrev.v2'),'updated','newest'),'');
  if public.video_worksheet_teacher_submission_revision(id,current_setting('vwrev.receipt1')::uuid)->>'revision' is distinct from '1' or
    public.video_worksheet_teacher_submission_revision(id,current_setting('vwrev.receipt2')::uuid)->'assignment'->>'instructions' is distinct from current_setting('vwrev.v2')
  then raise exception 'teacher review did not match submitted worksheet version'; end if;
end;
$test$;
reset role;
set local role anon;
do $test$
declare id uuid:=current_setting('vwrev.id')::uuid;
  modern uuid:='43000000-0000-0000-0000-000000000013';
  v jsonb;
  display jsonb;
begin
  perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('vwrev.token3'))::text,true);
  display:=public.video_worksheet_student_current_markdown(id,modern,2);
  if display->>'revision' is distinct from '3' or display->'content'->>'instructions'
     is distinct from replace(current_setting('vwrev.v2'),'updated','newest')
  then raise exception 'submitted learner did not get new revision after save'; end if;
  v:=public.video_worksheet_student_open_revision(id,modern)->'submission';
  if v->>'id' is distinct from current_setting('vwrev.receipt2') or v->>'revision' is distinct from '2' or
     v->'answers' is distinct from '["First response","Second response"]'::jsonb
  then raise exception 'refresh changed stored responses or receipt revision'; end if;
end;
$test$;
reset role;
set local role authenticated;
do $visibility$
declare
  id uuid:=current_setting('vwrev.id')::uuid;
  body text:=public.video_worksheet_teacher_get_revision(id)->>'editable_source';
  key uuid:=gen_random_uuid();
  saved jsonb;
  mask integer[];
begin
  foreach mask slice 1 in array array[array[0,0],array[0,1],array[-1,0],array[4,1],array[null,0]] loop
    begin
      perform public.video_worksheet_teacher_save_revision_with_visibility(id,3,gen_random_uuid(),body,'',mask);
      raise exception 'bad visibility mask accepted';
    exception when invalid_parameter_value then null; end;
  end loop;
  saved:=public.video_worksheet_teacher_save_revision_with_visibility(id,3,key,body,'',array[0]);
  if saved->'hidden_answer_indexes' is distinct from '[0]'::jsonb or saved->'assignment'->'hidden_answer_indexes' is distinct from '[0]'::jsonb then
    raise exception 'teacher save did not expose hidden overlay'; end if;
  perform public.video_worksheet_teacher_save_revision(id,4,gen_random_uuid(),body,'Older UI retained mask');
  if public.video_worksheet_teacher_get_revision(id)->'hidden_answer_indexes' is distinct from '[0]'::jsonb or
     saved is distinct from public.video_worksheet_teacher_save_revision_with_visibility(id,3,key,body,'',array[0])
  then raise exception 'older teacher save erased mask or latest revision broke retry'; end if;
  begin
    perform public.video_worksheet_teacher_save_revision_with_visibility(id,3,key,body,'',array[1]);
    raise exception 'conflicting teacher key accepted';
  exception when unique_violation then null; end;
end;
$visibility$;
reset role;
set local role anon;
do $visibility$
declare
  id uuid:=current_setting('vwrev.id')::uuid;
  learner uuid:='43000000-0000-0000-0000-000000000011';
  fresh uuid:='43000000-0000-0000-0000-000000000014';
  receipt jsonb;
begin
  perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('vwrev.token1'))::text,true);
  if public.video_worksheet_student_current_markdown(id,learner,3)->'content'->'hidden_answer_indexes' is distinct from '[0]'::jsonb
    or public.video_worksheet_student_open_revision(id,learner)->'assignment'->'hidden_answer_indexes' is distinct from '[]'::jsonb
  then raise exception 'mask display vs pinned state incorrect'; end if;
  begin
    perform public.video_worksheet_student_submit_display_revision(id,array['','Visible'],learner,1,4);
    raise exception 'stale student display accepted';
  exception when serialization_failure then null; end;
  begin
    perform public.video_worksheet_student_submit_display_revision(id,array['Draft',''],learner,1,5);
    raise exception 'visible blank accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.video_worksheet_student_submit_revision(id,array['','Visible'],learner,1);
    raise exception 'cached legacy endpoint permitted blank';
  exception when invalid_parameter_value then null; end;
  receipt:=public.video_worksheet_student_submit_display_revision(id,array['','Visible'],learner,1,5);
  if receipt->>'revision' is distinct from '1' or receipt->>'display_revision' is distinct from '5'
    or receipt->'hidden_answer_indexes' is distinct from '[0]'::jsonb or receipt->'answers' is distinct from '["","Visible"]'::jsonb
  then raise exception 'modern receipt failed mask or immutable slot snapshot'; end if;
  perform set_config('vwrev.mask_receipt',receipt::text,true);
  perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('vwrev.token4'))::text,true);
  receipt:=public.video_worksheet_student_open_revision(id,fresh);
  begin
    perform public.video_worksheet_student_submit_display_revision(id,array['Do not transmit local draft','Visible'],fresh,
      (receipt->'assignment'->>'revision')::integer,5);
    raise exception 'explicit hidden nonempty response accepted';
  exception when invalid_parameter_value then null; end;
  receipt:=public.video_worksheet_student_submit_display_revision(id,array['','Visible'],fresh,(receipt->'assignment'->>'revision')::integer,5);
  if receipt->'answers' is distinct from '["","Visible"]'::jsonb
  then raise exception 'hidden draft bytes reached server receipt'; end if;
end;
$visibility$;
reset role;
set local role authenticated;
do $visibility$
declare id uuid:=current_setting('vwrev.id')::uuid;
begin
  perform public.video_worksheet_teacher_save_revision_with_visibility(id,5,gen_random_uuid(),
    public.video_worksheet_teacher_get_revision(id)->>'editable_source','',array[]::integer[]);
  if not exists(select 1 from jsonb_array_elements(public.video_worksheet_teacher_submissions(id)) row
    where row->>'display_revision'='5' and row->'hidden_answer_indexes'='[0]'::jsonb)
  then raise exception 'teacher grading does not retain historical receipt mask'; end if;
end;
$visibility$;
reset role;
set local role anon;
do $visibility$
declare id uuid:=current_setting('vwrev.id')::uuid;
  learner uuid:='43000000-0000-0000-0000-000000000011';
begin
  perform set_config('request.headers',jsonb_build_object('x-student-token',current_setting('vwrev.token1'))::text,true);
  if public.video_worksheet_student_submit_display_revision(id,array['','Visible'],learner,1,5)
     is distinct from current_setting('vwrev.mask_receipt')::jsonb
  then raise exception 'unhide broke exact retry for old masked receipt'; end if;
end;
$visibility$;
reset role;
select 'PASS | immutable v1, current display across pins and receipts, stable slots, scoped reads and exact review' as result;
rollback;
