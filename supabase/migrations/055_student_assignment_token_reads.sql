-- Student logins now retain a session token instead of the plaintext PIN.
-- Resolve the session exactly once per call, with the existing rate-limited
-- PIN fallback for older clients. Keep list membership and submission history
-- from 012; make Writing and Speaking details enforce their list scope too.
-- This migration replaces read functions only; it does not rewrite any work.

create or replace function public.get_student_writing_hub(p_pin_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid := public.resolve_authorized_student_id(null, nullif(trim(p_pin_code), ''));
  v_student record;
  v_class_ids text[];
  v_tags jsonb;
  v_tasks jsonb;
begin
  select * into v_student
  from public.students
  where id = v_student_id
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  -- Only the teacher can seed tags (023). Student access is read-only.

  select coalesce(array_agg(cm.class_id::text), array[]::text[])
  into v_class_ids
  from public.class_members cm
  where cm.student_id = v_student.id;

  select coalesce(jsonb_agg(to_jsonb(et) order by et.sort_order asc), '[]'::jsonb)
  into v_tags
  from public.writing_error_tags et
  where et.teacher_id = v_student.teacher_id
    and et.is_active = true;

  select coalesce(
    jsonb_agg(
      to_jsonb(t) || jsonb_build_object(
        'submission', (
          select to_jsonb(ws)
          from public.writing_submissions ws
          where ws.task_id = t.id and ws.student_id = v_student.id
          limit 1
        )
      )
      order by t.due_at asc nulls last, t.created_at desc
    ),
    '[]'::jsonb
  )
  into v_tasks
  from public.writing_tasks t
  where t.teacher_id = v_student.teacher_id
    and t.status = 'published'
    and (
      exists (
        select 1 from jsonb_array_elements_text(coalesce(t.assigned_student_ids, '[]'::jsonb)) sid
        where sid = v_student.id::text
      )
      or exists (
        select 1 from jsonb_array_elements_text(coalesce(t.target_class_ids, '[]'::jsonb)) cid
        where cid = any(v_class_ids)
      )
      or exists (
        select 1 from public.writing_submissions ws
        where ws.task_id = t.id and ws.student_id = v_student.id
      )
    );

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'is_demo_account', coalesce(v_student.is_demo_account, false)
    ),
    'error_tags', v_tags,
    'tasks', v_tasks
  );
end;
$$;

create or replace function public.get_student_writing_task_detail(
  p_pin_code text,
  p_task_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid := public.resolve_authorized_student_id(null, nullif(trim(p_pin_code), ''));
  v_student record;
  v_task record;
  v_sub record;
  v_tags jsonb;
begin
  select * into v_student
  from public.students
  where id = v_student_id
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  select * into v_task
  from public.writing_tasks t
  where t.id = p_task_id
    and t.teacher_id = v_student.teacher_id
    and t.status = 'published'
    and (
      coalesce(t.assigned_student_ids, '[]'::jsonb) @> jsonb_build_array(v_student.id)
      or exists (
        select 1 from public.class_members cm
        where cm.student_id = v_student.id
          and coalesce(t.target_class_ids, '[]'::jsonb) @> jsonb_build_array(cm.class_id)
      )
      or exists (
        select 1 from public.writing_submissions sub
        where sub.task_id = t.id and sub.student_id = v_student.id
      )
    )
  limit 1;

  if v_task is null then
    raise exception 'Không tìm thấy bài Writing hợp lệ.';
  end if;

  -- Only the teacher can seed tags (023). Student access is read-only.

  select coalesce(jsonb_agg(to_jsonb(et) order by et.sort_order asc), '[]'::jsonb)
  into v_tags
  from public.writing_error_tags et
  where et.teacher_id = v_student.teacher_id
    and et.is_active = true;

  select * into v_sub
  from public.writing_submissions
  where task_id = v_task.id
    and student_id = v_student.id
  limit 1;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'is_demo_account', coalesce(v_student.is_demo_account, false)
    ),
    'task', to_jsonb(v_task),
    'error_tags', v_tags,
    'submission', case when v_sub.id is not null then to_jsonb(v_sub) else null end
  );
end;
$$;

create or replace function public.get_student_speaking_hub(p_pin_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid := public.resolve_authorized_student_id(null, nullif(trim(p_pin_code), ''));
  v_student record;
  v_class_ids text[];
  v_tasks jsonb;
begin
  select * into v_student
  from public.students
  where id = v_student_id
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  select coalesce(array_agg(cm.class_id::text), array[]::text[])
  into v_class_ids
  from public.class_members cm
  where cm.student_id = v_student.id;

  select coalesce(
    jsonb_agg(
      to_jsonb(t) || jsonb_build_object(
        'submission', (
          select to_jsonb(ss)
          from public.speaking_submissions ss
          where ss.task_id = t.id and ss.student_id = v_student.id
          limit 1
        )
      )
      order by t.due_at asc nulls last, t.created_at desc
    ),
    '[]'::jsonb
  )
  into v_tasks
  from public.speaking_tasks t
  where t.teacher_id = v_student.teacher_id
    and t.status = 'published'
    and (
      exists (
        select 1 from jsonb_array_elements_text(coalesce(t.assigned_student_ids, '[]'::jsonb)) sid
        where sid = v_student.id::text
      )
      or exists (
        select 1 from jsonb_array_elements_text(coalesce(t.target_class_ids, '[]'::jsonb)) cid
        where cid = any(v_class_ids)
      )
      or exists (
        select 1 from public.speaking_submissions ss
        where ss.task_id = t.id and ss.student_id = v_student.id
      )
    );

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'is_demo_account', coalesce(v_student.is_demo_account, false)
    ),
    'tasks', v_tasks
  );
end;
$$;

create or replace function public.get_student_speaking_task_detail(
  p_pin_code text,
  p_task_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid := public.resolve_authorized_student_id(null, nullif(trim(p_pin_code), ''));
  v_student record;
  v_task record;
  v_sub record;
begin
  select * into v_student
  from public.students
  where id = v_student_id
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  select * into v_task
  from public.speaking_tasks t
  where t.id = p_task_id
    and t.teacher_id = v_student.teacher_id
    and t.status = 'published'
    and (
      coalesce(t.assigned_student_ids, '[]'::jsonb) @> jsonb_build_array(v_student.id)
      or exists (
        select 1 from public.class_members cm
        where cm.student_id = v_student.id
          and coalesce(t.target_class_ids, '[]'::jsonb) @> jsonb_build_array(cm.class_id)
      )
      or exists (
        select 1 from public.speaking_submissions sub
        where sub.task_id = t.id and sub.student_id = v_student.id
      )
    )
  limit 1;

  if v_task is null then
    raise exception 'Không tìm thấy bài Speaking hợp lệ.';
  end if;

  select * into v_sub
  from public.speaking_submissions
  where task_id = v_task.id
    and student_id = v_student.id
  limit 1;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'is_demo_account', coalesce(v_student.is_demo_account, false)
    ),
    'task', to_jsonb(v_task),
    'submission', case when v_sub.id is not null then to_jsonb(v_sub) else null end
  );
end;
$$;

create or replace function public.get_student_structure_clinics(p_pin_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid := public.resolve_authorized_student_id(null, nullif(trim(p_pin_code), ''));
  v_student record;
  v_class_ids text[];
  v_clinics jsonb;
begin
  select * into v_student
  from public.students
  where id = v_student_id
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  if to_regclass('public.class_members') is not null then
    select coalesce(array_agg(cm.class_id::text), array[]::text[])
    into v_class_ids
    from public.class_members cm
    where cm.student_id = v_student.id;
  else
    v_class_ids := array[]::text[];
  end if;

  select coalesce(
    jsonb_agg(
      (
        to_jsonb(sc)
        || jsonb_build_object(
          'teacher_personal_note', case
            when coalesce(sc.student_personal_notes, '{}'::jsonb) ? v_student.id::text
              then nullif(trim(sc.student_personal_notes ->> v_student.id::text), '')
            when jsonb_array_length(coalesce(sc.assigned_student_ids, '[]'::jsonb)) <= 1
                 and jsonb_array_length(coalesce(sc.target_class_ids, '[]'::jsonb)) = 0
              then sc.teacher_personal_note
            else null
          end,
          'student_personal_notes', case
            when coalesce(sc.student_personal_notes, '{}'::jsonb) ? v_student.id::text
              then jsonb_build_object(v_student.id::text, sc.student_personal_notes ->> v_student.id::text)
            else '{}'::jsonb
          end,
          'submission', (
            select to_jsonb(sub)
            from public.structure_clinic_submissions sub
            where sub.clinic_id = sc.id
              and sub.student_id = v_student.id
            limit 1
          )
        )
      )
      order by sc.due_at asc nulls last, sc.created_at desc
    ),
    '[]'::jsonb
  )
  into v_clinics
  from public.structure_clinics sc
  where sc.teacher_id = v_student.teacher_id
    and sc.status = 'published'
    and (
      exists (
        select 1
        from jsonb_array_elements_text(coalesce(sc.assigned_student_ids, '[]'::jsonb)) sid
        where sid = v_student.id::text
      )
      or exists (
        select 1
        from jsonb_array_elements_text(coalesce(sc.target_class_ids, '[]'::jsonb)) cid
        where cid = any(v_class_ids)
      )
    );

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'is_demo_account', coalesce(v_student.is_demo_account, false)
    ),
    'clinics', v_clinics
  );
end;
$$;

create or replace function public.get_student_structure_clinic_detail(
  p_pin_code text,
  p_clinic_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid := public.resolve_authorized_student_id(null, nullif(trim(p_pin_code), ''));
  v_student record;
  v_class_ids text[];
  v_clinic record;
  v_sub record;
  v_personal_note text;
begin
  select * into v_student
  from public.students
  where id = v_student_id
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  if to_regclass('public.class_members') is not null then
    select coalesce(array_agg(cm.class_id::text), array[]::text[])
    into v_class_ids
    from public.class_members cm
    where cm.student_id = v_student.id;
  else
    v_class_ids := array[]::text[];
  end if;

  select * into v_clinic
  from public.structure_clinics sc
  where sc.id = p_clinic_id
    and sc.teacher_id = v_student.teacher_id
    and sc.status = 'published'
    and (
      exists (
        select 1
        from jsonb_array_elements_text(coalesce(sc.assigned_student_ids, '[]'::jsonb)) sid
        where sid = v_student.id::text
      )
      or exists (
        select 1
        from jsonb_array_elements_text(coalesce(sc.target_class_ids, '[]'::jsonb)) cid
        where cid = any(v_class_ids)
      )
      or exists (
        select 1
        from public.structure_clinic_submissions sub
        where sub.clinic_id = sc.id
          and sub.student_id = v_student.id
      )
    )
  limit 1;

  if v_clinic is null then
    raise exception 'Không tìm thấy Phiếu Cấu trúc phù hợp cho học sinh này.';
  end if;

  select * into v_sub
  from public.structure_clinic_submissions
  where clinic_id = v_clinic.id
    and student_id = v_student.id
  limit 1;

  v_personal_note := case
    when coalesce(v_clinic.student_personal_notes, '{}'::jsonb) ? v_student.id::text
      then nullif(trim(v_clinic.student_personal_notes ->> v_student.id::text), '')
    when jsonb_array_length(coalesce(v_clinic.assigned_student_ids, '[]'::jsonb)) <= 1
         and jsonb_array_length(coalesce(v_clinic.target_class_ids, '[]'::jsonb)) = 0
      then v_clinic.teacher_personal_note
    else null
  end;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'is_demo_account', coalesce(v_student.is_demo_account, false)
    ),
    'clinic', to_jsonb(v_clinic) || jsonb_build_object(
      'teacher_personal_note', v_personal_note,
      'student_personal_notes', case
        when coalesce(v_clinic.student_personal_notes, '{}'::jsonb) ? v_student.id::text
          then jsonb_build_object(v_student.id::text, v_clinic.student_personal_notes ->> v_student.id::text)
        else '{}'::jsonb
      end
    ),
    'submission', case when v_sub.id is not null then to_jsonb(v_sub) else null end
  );
end;
$$;

revoke all on function public.get_student_writing_hub(text) from public;
grant execute on function public.get_student_writing_hub(text) to anon, authenticated, service_role;
revoke all on function public.get_student_writing_task_detail(text, uuid) from public;
grant execute on function public.get_student_writing_task_detail(text, uuid) to anon, authenticated, service_role;
revoke all on function public.get_student_speaking_hub(text) from public;
grant execute on function public.get_student_speaking_hub(text) to anon, authenticated, service_role;
revoke all on function public.get_student_speaking_task_detail(text, uuid) from public;
grant execute on function public.get_student_speaking_task_detail(text, uuid) to anon, authenticated, service_role;
revoke all on function public.get_student_structure_clinics(text) from public;
grant execute on function public.get_student_structure_clinics(text) to anon, authenticated, service_role;
revoke all on function public.get_student_structure_clinic_detail(text, uuid) from public;
grant execute on function public.get_student_structure_clinic_detail(text, uuid) to anon, authenticated, service_role;
