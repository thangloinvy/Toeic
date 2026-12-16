-- Disposable local database only. All synthetic records roll back.
begin;
do $$
declare
  teacher uuid := gen_random_uuid();
  other_teacher uuid := gen_random_uuid();
  learner uuid := gen_random_uuid();
  peer uuid := gen_random_uuid();
  classroom uuid := gen_random_uuid();
  item record;
begin
  insert into auth.users(id) values (teacher), (other_teacher);
  insert into public.students(id, teacher_id, name, pin_code)
    values (learner, teacher, 'Token learner', '055001'), (peer, teacher, 'Classmate', '055002');
  insert into public.classes(id, teacher_id, name) values (classroom, teacher, 'Token class');
  insert into public.class_members(class_id, student_id) values (classroom, learner);
  perform set_config('test.learner', learner::text, true);
  for item in
    select gen_random_uuid() as id, * from (values
      ('direct', teacher, 'published', jsonb_build_array(learner), '[]'::jsonb),
      ('class', teacher, 'published', '[]'::jsonb, jsonb_build_array(classroom)),
      ('peer', teacher, 'published', jsonb_build_array(peer), '[]'::jsonb),
      ('draft', teacher, 'draft', jsonb_build_array(learner), '[]'::jsonb),
      ('foreign', other_teacher, 'published', jsonb_build_array(learner), '[]'::jsonb),
      ('empty', teacher, 'published', '[]'::jsonb, '[]'::jsonb)
    ) as cases(label, owner_id, state, students, classes)
  loop
    perform set_config('test.' || item.label, item.id::text, true);
    insert into public.writing_tasks(id, teacher_id, title, prompt_text, status, assigned_student_ids, target_class_ids)
      values (item.id, item.owner_id, item.label, 'Prompt', item.state, item.students, item.classes);
    insert into public.speaking_tasks(id, teacher_id, title, status, assigned_student_ids, target_class_ids)
      values (item.id, item.owner_id, item.label, item.state, item.students, item.classes);
    insert into public.structure_clinics(id, teacher_id, title, target_structure, status, assigned_student_ids, target_class_ids, student_personal_notes)
      values (item.id, item.owner_id, item.label, 'Past', item.state, item.students, item.classes,
        jsonb_build_object(learner::text, 'mine', peer::text, 'private peer note'));
  end loop;
  insert into public.writing_submissions(task_id, student_id, workflow_status)
    values (current_setting('test.direct')::uuid, learner, 'submitted_pending');
  insert into public.speaking_submissions(task_id, student_id, workflow_status)
    values (current_setting('test.direct')::uuid, learner, 'submitted_pending');
  insert into public.structure_clinic_submissions(clinic_id, student_id, workflow_status)
    values (current_setting('test.direct')::uuid, learner, 'submitted_pending');
end $$;

set local role anon;
do $$
declare
  learner text := current_setting('test.learner');
  token text;
  rpc record;
  payload jsonb;
  label text;
  identifier uuid;
begin
  perform set_config('request.headers', '{}', true);
  token := public.login_student_hub('055001') ->> 'session_token';
  if nullif(token, '') is null then raise exception 'No session issued'; end if;
  for rpc in select * from (values
    ('get_student_writing_hub', 'get_student_writing_task_detail', 'task'),
    ('get_student_speaking_hub', 'get_student_speaking_task_detail', 'task'),
    ('get_student_structure_clinics', 'get_student_structure_clinic_detail', 'clinic')
  ) as routes(hub, detail, kind)
  loop
    perform set_config('request.headers', '{}', true);
    begin
      execute format('select public.%I($1)', rpc.hub) using ''::text;
      raise exception 'Missing credentials accepted: %', rpc.hub;
    exception when raise_exception then
      if sqlerrm not like 'UNAUTHORIZED_STUDENT_ACCESS:%' then raise; end if;
    end;
    execute format('select public.%I($1)', rpc.hub) into payload using '055001'::text;
    if payload #>> '{student,id}' is distinct from learner then raise exception 'Legacy PIN failed: %', rpc.hub; end if;

    perform set_config('request.headers', jsonb_build_object('x-student-token', token)::text, true);
    execute format('select public.%I($1)', rpc.hub) into payload using ''::text;
    if payload #>> '{student,id}' is distinct from learner
       or jsonb_array_length(payload -> (rpc.kind || 's')) is distinct from 2
       or payload::text like '%private peer note%' then
      raise exception 'Unexpected list: %', rpc.hub;
    end if;
    foreach label in array array['direct', 'class', 'peer', 'draft', 'foreign', 'empty'] loop
      identifier := current_setting('test.' || label)::uuid;
      if label in ('direct','class') then
        if not (payload -> (rpc.kind || 's') @> jsonb_build_array(jsonb_build_object('id', identifier))) then
          raise exception 'Assigned item absent: % %', rpc.hub, label;
        end if;
        declare
          opened jsonb;
        begin
          execute format('select public.%I($1, $2)', rpc.detail) into opened using ''::text, identifier;
          if opened #>> '{student,id}' is distinct from learner
             or opened -> rpc.kind ->> 'id' is distinct from identifier::text
             or opened::text like '%private peer note%'
             or (label = 'direct' and opened #>> '{submission,student_id}' is distinct from learner)
             or (label = 'class' and opened -> 'submission' is distinct from 'null'::jsonb) then
            raise exception 'Unexpected detail: % %', rpc.detail, label;
          end if;
        end;
      else
        begin
          execute format('select public.%I($1, $2)', rpc.detail) using ''::text, identifier;
          raise exception 'Unassigned detail visible: % %', rpc.detail, label;
        exception when raise_exception then
          if sqlerrm not like 'Không tìm thấy%' then raise; end if;
        end;
      end if;
    end loop;
  end loop;
end $$;
rollback;
