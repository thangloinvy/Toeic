-- ============================================================================
-- Migration 012: Strict Student/Class Assignment Isolation & Real Goal Metrics
-- Fixes:
--   1) Eliminates cross-student/cross-class leakage when assigned arrays are empty
--   2) Adds per-student notes (student_personal_notes) on structure_clinics
--   3) Adds baseline_scores & current_scores on students and purges fake 300+160
-- Safe, idempotent, zero permission denied
-- ============================================================================

grant usage on schema public to anon, authenticated, service_role;

-- 1) Schema Columns
alter table public.structure_clinics
  add column if not exists student_personal_notes jsonb not null default '{}'::jsonb;

alter table public.students
  add column if not exists baseline_scores jsonb not null default '{}'::jsonb;

alter table public.students
  add column if not exists current_scores jsonb not null default '{}'::jsonb;

-- Allow 0 on current_listening / current_reading for students without baseline tests yet
do $$
declare
  v_con record;
begin
  for v_con in
    select conname, pg_get_constraintdef(oid) as condef
    from pg_constraint
    where conrelid = 'public.students'::regclass
      and contype = 'c'
  loop
    if lower(coalesce(v_con.condef, '')) like '%current_listening%'
       or lower(coalesce(v_con.condef, '')) like '%current_reading%' then
      execute format('alter table public.students drop constraint if exists %I', v_con.conname);
    end if;
  end loop;

  alter table public.students
    alter column current_listening set default 0;
  alter table public.students
    alter column current_reading set default 0;

  alter table public.students
    add constraint students_current_listening_range_check
    check (current_listening between 0 and 495);

  alter table public.students
    add constraint students_current_reading_range_check
    check (current_reading between 0 and 495);
end $$;

-- 2) Clean already-leaked structure_clinics & legacy demo defaults on real students
do $$
begin
  -- Any published clinic with NO explicit student and NO explicit class becomes Draft
  update public.structure_clinics
  set status = 'draft',
      updated_at = now()
  where status = 'published'
    and jsonb_array_length(coalesce(assigned_student_ids, '[]'::jsonb)) = 0
    and jsonb_array_length(coalesce(target_class_ids, '[]'::jsonb)) = 0;

  -- Remove legacy 300+160 fake defaults on real students who have NO score_checkpoints
  if to_regclass('public.score_checkpoints') is not null then
    update public.students s
    set current_listening = 0,
        current_reading = 0
    where coalesce(s.is_demo_account, false) = false
      and s.current_listening = 300
      and s.current_reading = 160
      and not exists (
        select 1
        from public.score_checkpoints cp
        where cp.student_id = s.id
      );

    -- Backfill baseline_scores & current_scores ONLY for students who actually have checkpoints
    with cp_bounds as (
      select
        cp.student_id,
        (array_agg(cp.listening + cp.reading order by cp.recorded_at asc, cp.created_at asc))[1] as first_total,
        (array_agg(cp.listening + cp.reading order by cp.recorded_at desc, cp.created_at desc))[1] as latest_total
      from public.score_checkpoints cp
      group by cp.student_id
    )
    update public.students s
    set
      baseline_scores = case
        when (coalesce(s.baseline_scores, '{}'::jsonb) -> 'toeic') is null
          then coalesce(s.baseline_scores, '{}'::jsonb) || jsonb_build_object('toeic', cb.first_total)
        else s.baseline_scores
      end,
      current_scores = case
        when (coalesce(s.current_scores, '{}'::jsonb) -> 'toeic') is null
          then coalesce(s.current_scores, '{}'::jsonb) || jsonb_build_object('toeic', cb.latest_total)
        else s.current_scores
      end
    from cp_bounds cb
    where s.id = cb.student_id;
  end if;
end $$;

-- 3) STRICT RPC: get_student_structure_clinics (ZERO empty-array broadcast + isolated personal note)
create or replace function public.get_student_structure_clinics(p_pin_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_class_ids text[];
  v_clinics jsonb;
begin
  select * into v_student
  from public.students
  where upper(trim(pin_code)) = upper(trim(p_pin_code))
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

-- Preview wrapper for teachers viewing StudentHub (?mode=preview)
create or replace function public.get_teacher_structure_clinics_preview(p_student_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  select * into v_student
  from public.students
  where id = p_student_id
    and teacher_id = auth.uid()
  limit 1;

  if v_student is null then
    raise exception 'Không tìm thấy học sinh thuộc quyền quản lý của bạn.';
  end if;

  return public.get_student_structure_clinics(v_student.pin_code);
end;
$$;

-- 4) STRICT RPC: get_student_structure_clinic_detail
create or replace function public.get_student_structure_clinic_detail(
  p_pin_code text,
  p_clinic_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_class_ids text[];
  v_clinic record;
  v_sub record;
  v_personal_note text;
begin
  select * into v_student
  from public.students
  where upper(trim(pin_code)) = upper(trim(p_pin_code))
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
    'submission', case when v_sub is not null then to_jsonb(v_sub) else null end
  );
end;
$$;

-- 5) STRICT RPC: get_student_writing_hub (ZERO empty-array broadcast)
create or replace function public.get_student_writing_hub(p_pin_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_class_ids text[];
  v_tags jsonb;
  v_tasks jsonb;
begin
  select * into v_student
  from public.students
  where upper(trim(pin_code)) = upper(trim(p_pin_code))
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  perform public.seed_default_writing_error_tags(v_student.teacher_id);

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

-- 6) STRICT RPC: get_student_speed_reading_hub (ZERO empty-array broadcast)
create or replace function public.get_student_speed_reading_hub(p_pin_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_class_ids text[];
  v_assigned_tasks jsonb;
  v_self_practice_tasks jsonb;
  v_attempts jsonb;
begin
  select * into v_student
  from public.students
  where upper(trim(pin_code)) = upper(trim(p_pin_code))
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  select coalesce(array_agg(cm.class_id::text), array[]::text[])
  into v_class_ids
  from public.class_members cm
  where cm.student_id = v_student.id;

  select coalesce(
    jsonb_agg(to_jsonb(t) order by t.due_at asc nulls last, t.created_at desc),
    '[]'::jsonb
  )
  into v_assigned_tasks
  from public.speed_reading_tasks t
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
        select 1 from public.speed_reading_attempts sra
        where sra.task_id = t.id and sra.student_id = v_student.id
      )
    );

  select coalesce(
    jsonb_agg(to_jsonb(t) order by t.created_at desc),
    '[]'::jsonb
  )
  into v_self_practice_tasks
  from public.speed_reading_tasks t
  where t.teacher_id = v_student.teacher_id
    and t.status = 'published'
    and t.allow_self_practice = true
    and (
      exists (
        select 1 from jsonb_array_elements_text(coalesce(t.assigned_student_ids, '[]'::jsonb)) sid
        where sid = v_student.id::text
      )
      or exists (
        select 1 from jsonb_array_elements_text(coalesce(t.target_class_ids, '[]'::jsonb)) cid
        where cid = any(v_class_ids)
      )
      or (
        jsonb_array_length(coalesce(t.assigned_student_ids, '[]'::jsonb)) = 0
        and jsonb_array_length(coalesce(t.target_class_ids, '[]'::jsonb)) = 0
        and coalesce(t.track, 'general') = any(coalesce(v_student.active_tracks, array['toeic']::text[]))
      )
    );

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'task_id', a.task_id,
        'student_id', a.student_id,
        'attempt_context', a.attempt_context,
        'pacer_max_wpm', a.pacer_max_wpm,
        'reading_seconds', a.reading_seconds,
        'wpm_score', a.wpm_score,
        'is_suspicious_wpm', a.is_suspicious_wpm,
        'comprehension_correct', a.comprehension_correct,
        'comprehension_total', a.comprehension_total,
        'comprehension_pct', a.comprehension_pct,
        'scan_correct', a.scan_correct,
        'scan_total', a.scan_total,
        'scan_avg_seconds', a.scan_avg_seconds,
        'tab_switch_count', a.tab_switch_count,
        'created_at', a.created_at,
        'task_title', t.title
      )
      order by a.created_at asc
    ),
    '[]'::jsonb
  )
  into v_attempts
  from public.speed_reading_attempts a
  left join public.speed_reading_tasks t on t.id = a.task_id
  where a.student_id = v_student.id;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'is_demo_account', coalesce(v_student.is_demo_account, false)
    ),
    'assigned_tasks', v_assigned_tasks,
    'self_practice_tasks', v_self_practice_tasks,
    'attempts', v_attempts
  );
end;
$$;

-- 7) STRICT RPC: get_student_speaking_hub (ZERO empty-array broadcast)
create or replace function public.get_student_speaking_hub(p_pin_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_class_ids text[];
  v_tasks jsonb;
begin
  select * into v_student
  from public.students
  where upper(trim(pin_code)) = upper(trim(p_pin_code))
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

-- 8) STRICT RPC: get_student_reading_books (ZERO empty-array broadcast)
create or replace function public.get_student_reading_books(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_result jsonb;
begin
  if p_pin is null or trim(p_pin) = '' then
    raise exception 'Vui lòng nhập mã PIN học sinh.';
  end if;

  select * into v_student
  from public.students
  where trim(upper(pin_code)) = trim(upper(p_pin))
  order by created_at asc
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không chính xác.';
  end if;

  select coalesce(jsonb_agg(book_item order by created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      b.created_at,
      jsonb_build_object(
        'book', jsonb_build_object(
          'id', b.id,
          'title', b.title,
          'level', b.level,
          'description', b.description,
          'cover_url', b.cover_url,
          'status', b.status,
          'show_answers_after_submit', coalesce(b.show_answers_after_submit, true),
          'assigned_student_ids', coalesce(b.assigned_student_ids, '[]'::jsonb),
          'created_at', b.created_at
        ),
        'total_sections', (
          select count(*)::int from public.reading_sections rs where rs.book_id = b.id
        ),
        'completed_sections', (
          select count(*)::int
          from public.reading_submissions rsub
          where rsub.book_id = b.id
            and rsub.student_id = v_student.id
            and rsub.status in ('submitted', 'reviewed')
        ),
        'reviewed_sections', (
          select count(*)::int
          from public.reading_submissions rsub
          where rsub.book_id = b.id
            and rsub.student_id = v_student.id
            and rsub.status = 'reviewed'
        ),
        'in_progress_sections', (
          select count(*)::int
          from public.reading_submissions rsub
          where rsub.book_id = b.id
            and rsub.student_id = v_student.id
            and rsub.status = 'in_progress'
        ),
        'section_progress', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'section_id', rsub.section_id,
              'status', rsub.status,
              'auto_score', coalesce(rsub.auto_score, 0),
              'auto_total', coalesce(rsub.auto_total, 0),
              'time_spent_seconds', coalesce(rsub.time_spent_seconds, 0),
              'submitted_at', rsub.submitted_at,
              'reviewed_at', rsub.reviewed_at
            )
          )
          from public.reading_submissions rsub
          where rsub.book_id = b.id and rsub.student_id = v_student.id
        ), '[]'::jsonb)
      ) as book_item
    from public.reading_books b
    where b.status = 'published'
      and (b.teacher_id is null or b.teacher_id = v_student.teacher_id)
      and (
        coalesce(b.assigned_student_ids, '[]'::jsonb) ? (v_student.id::text)
        or exists (
          select 1 from public.reading_submissions rsub
          where rsub.book_id = b.id and rsub.student_id = v_student.id
        )
      )
  ) sub_books;

  return v_result;
end;
$$;

-- 9) STRICT RPC: login_student_hub + include baseline_scores & current_scores
create or replace function public.login_student_hub(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_classes jsonb;
  v_assignments jsonb;
  v_cards jsonb;
  v_pending_cards jsonb;
  v_game_sessions jsonb;
begin
  if p_pin is null or trim(p_pin) = '' then
    raise exception 'Vui lòng nhập mã PIN học sinh.';
  end if;

  select * into v_student
  from public.students
  where trim(upper(pin_code)) = trim(upper(p_pin))
  order by created_at asc
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN không chính xác. Vui lòng kiểm tra lại.';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'primary_track', c.primary_track,
        'color', c.color
      )
      order by c.name asc
    ),
    '[]'::jsonb
  )
  into v_classes
  from public.class_members cm
  join public.classes c on c.id = cm.class_id
  where cm.student_id = v_student.id
    and coalesce(c.is_archived, false) = false;

  -- Strictly scoped to student_id, assigned_student_ids, target_class_ids, or existing submission
  select coalesce(jsonb_agg(row_data order by coalesce(due_at, created_at) asc, created_at desc), '[]'::jsonb)
  into v_assignments
  from (
    select
      a.created_at,
      a.due_at,
      (
        select jsonb_build_object(
          'id', a.id,
          'code', a.code,
          'title', a.title,
          'type', a.type,
          'status', coalesce(a.status, 'published'),
          'track', coalesce(a.track, 'toeic'),
          'module_type', coalesce(a.module_type, 'standard_exam'),
          'due_at', a.due_at,
          'time_limit_minutes', a.time_limit_minutes,
          'show_result_immediately', a.show_result_immediately,
          'created_at', a.created_at,
          'question_count', (
            select count(*)::int from public.questions q where q.assignment_id = a.id
          ),
          'latest_submission', latest_sub.sub_json,
          'progress_status', case
            when latest_sub.sub_status is null then 'not_started'
            when latest_sub.sub_status = 'needs_redo' then 'needs_redo'
            when latest_sub.sub_status = 'reviewed' then 'completed'
            else 'submitted_pending'
          end,
          'redo_note', latest_sub.redo_note
        )
        from (
          select
            s.status as sub_status,
            s.redo_note as redo_note,
            jsonb_build_object(
              'id', s.id,
              'score_correct', s.score_correct,
              'score_total', s.score_total,
              'total_seconds', s.total_seconds,
              'submitted_at', s.submitted_at,
              'status', s.status,
              'redo_note', s.redo_note
            ) as sub_json
          from public.submissions s
          where s.assignment_id = a.id and s.student_id = v_student.id
          order by s.submitted_at desc
          limit 1
        ) latest_sub
        right join (select 1) _anchor on true
      ) as row_data
    from public.assignments a
    where coalesce(a.status, 'published') = 'published'
      and a.teacher_id = v_student.teacher_id
      and (
        a.student_id = v_student.id
        or coalesce(a.assigned_student_ids, '[]'::jsonb) ? v_student.id::text
        or exists (
          select 1 from public.class_members cm
          where cm.student_id = v_student.id
            and coalesce(a.target_class_ids, '[]'::jsonb) ? cm.class_id::text
        )
        or exists (
          select 1 from public.submissions s2
          where s2.assignment_id = a.id and s2.student_id = v_student.id
        )
      )
  ) sub_assign;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'student_id', c.student_id,
      'library_id', c.library_id,
      'word', c.word,
      'part_of_speech', coalesce(c.part_of_speech, ''),
      'common_trap_meaning', c.common_trap_meaning,
      'toeic_meaning', c.toeic_meaning,
      'example_sentence', c.example_sentence,
      'media_url', c.media_url,
      'media_type', c.media_type,
      'source_label', c.source_label,
      'cohort', c.cohort,
      'status', coalesce(c.status, 'approved'),
      'requested_by', coalesce(c.requested_by, 'teacher'),
      'student_note', c.student_note,
      'next_review_at', c.next_review_at,
      'mastery_level', c.mastery_level,
      'created_at', c.created_at
    ) order by c.next_review_at asc
  ), '[]'::jsonb)
  into v_cards
  from public.vocab_cards c
  where c.student_id = v_student.id
    and coalesce(c.status, 'approved') = 'approved';

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'student_id', c.student_id,
      'library_id', c.library_id,
      'word', c.word,
      'part_of_speech', coalesce(c.part_of_speech, ''),
      'common_trap_meaning', c.common_trap_meaning,
      'toeic_meaning', c.toeic_meaning,
      'example_sentence', c.example_sentence,
      'media_url', c.media_url,
      'media_type', c.media_type,
      'source_label', c.source_label,
      'cohort', c.cohort,
      'status', c.status,
      'requested_by', coalesce(c.requested_by, 'student'),
      'student_note', c.student_note,
      'next_review_at', c.next_review_at,
      'mastery_level', c.mastery_level,
      'created_at', c.created_at
    ) order by c.created_at desc
  ), '[]'::jsonb)
  into v_pending_cards
  from public.vocab_cards c
  where c.student_id = v_student.id
    and c.status = 'pending';

  select coalesce(jsonb_agg(row_game order by played_at desc), '[]'::jsonb)
  into v_game_sessions
  from (
    select
      g.played_at,
      jsonb_build_object(
        'id', g.id,
        'student_id', g.student_id,
        'game_type', g.game_type,
        'score', g.score,
        'duration_seconds', g.duration_seconds,
        'accuracy', g.accuracy,
        'missed_words', coalesce(g.missed_words, '[]'::jsonb),
        'played_at', g.played_at
      ) as row_game
    from public.vocab_game_sessions g
    where g.student_id = v_student.id
    order by g.played_at desc
    limit 10
  ) sub_games;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'current_listening', v_student.current_listening,
      'current_reading', v_student.current_reading,
      'target_score', v_student.target_score,
      'active_tracks', to_jsonb(coalesce(v_student.active_tracks, array['toeic']::text[])),
      'track_targets', coalesce(v_student.track_targets, '{}'::jsonb),
      'baseline_scores', coalesce(v_student.baseline_scores, '{}'::jsonb),
      'current_scores', coalesce(v_student.current_scores, '{}'::jsonb),
      'is_demo_account', coalesce(v_student.is_demo_account, false)
    ),
    'classes', v_classes,
    'assignments', v_assignments,
    'vocab_cards', v_cards,
    'pending_vocab_cards', v_pending_cards,
    'recent_game_sessions', v_game_sessions
  );
end;
$$;

-- 10) STRICT RPC: start_student_exam (ZERO empty-array broadcast unless already submitted)
create or replace function public.start_student_exam(p_code text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assign record;
  v_student record;
  v_questions jsonb;
begin
  select * into v_assign
  from public.assignments
  where lower(code) = lower(trim(p_code))
  limit 1;

  if v_assign is null then
    raise exception 'Không tìm thấy mã bài tập "%".', p_code;
  end if;

  if coalesce(v_assign.status, 'published') <> 'published' then
    raise exception 'ASSIGNMENT_NOT_PUBLISHED';
  end if;

  select s.* into v_student
  from public.students s
  where s.teacher_id = v_assign.teacher_id
    and trim(upper(s.pin_code)) = trim(upper(p_pin))
    and (
      v_assign.student_id = s.id
      or coalesce(v_assign.assigned_student_ids, '[]'::jsonb) ? s.id::text
      or exists (
        select 1 from public.class_members cm
        where cm.student_id = s.id
          and coalesce(v_assign.target_class_ids, '[]'::jsonb) ? cm.class_id::text
      )
      or exists (
        select 1 from public.submissions s2
        where s2.assignment_id = v_assign.id and s2.student_id = s.id
      )
    )
  order by s.created_at asc
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN 4 số không chính xác hoặc bạn không nằm trong danh sách được giao bài này.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', q.id,
      'assignment_id', q.assignment_id,
      'order_index', q.order_index,
      'part', q.part,
      'group_id', q.group_id,
      'source_label', q.source_label,
      'passage_text', q.passage_text,
      'audio_url', q.audio_url,
      'question_text', q.question_text,
      'options', q.options,
      'chunk_highlights', coalesce(q.chunk_highlights, '[]'::jsonb)
    ) order by q.order_index asc
  ), '[]'::jsonb)
  into v_questions
  from public.questions q
  where q.assignment_id = v_assign.id;

  return jsonb_build_object(
    'assignment', jsonb_build_object(
      'id', v_assign.id,
      'code', v_assign.code,
      'title', v_assign.title,
      'type', v_assign.type,
      'status', coalesce(v_assign.status, 'published'),
      'track', coalesce(v_assign.track, 'toeic'),
      'module_type', coalesce(v_assign.module_type, 'standard_exam'),
      'due_at', v_assign.due_at,
      'time_limit_minutes', v_assign.time_limit_minutes,
      'show_result_immediately', v_assign.show_result_immediately,
      'max_audio_replays', v_assign.max_audio_replays,
      'pre_read_seconds', v_assign.pre_read_seconds
    ),
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name
    ),
    'questions', v_questions
  );
end;
$$;

grant execute on function public.get_student_structure_clinics(text) to anon, authenticated, service_role;
grant execute on function public.get_teacher_structure_clinics_preview(uuid) to authenticated, service_role;
grant execute on function public.get_student_structure_clinic_detail(text, uuid) to anon, authenticated, service_role;
grant execute on function public.get_student_writing_hub(text) to anon, authenticated, service_role;
grant execute on function public.get_student_speed_reading_hub(text) to anon, authenticated, service_role;
grant execute on function public.get_student_speaking_hub(text) to anon, authenticated, service_role;
grant execute on function public.get_student_reading_books(text) to anon, authenticated, service_role;
grant execute on function public.login_student_hub(text) to anon, authenticated, service_role;
grant execute on function public.start_student_exam(text, text) to anon, authenticated, service_role;
