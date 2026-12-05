-- =============================================================================
-- Migration 008: Sentence & Structure Clinic (Phòng khám Cấu trúc & Đặt câu)
-- 100% NON-DESTRUCTIVE, IDEMPOTENT & ZERO auth.users QUERIES
-- Safe for existing production tables and student PIN (anon) workflows.
-- =============================================================================

-- 1. Schema & sequence permissions
grant usage on schema public to anon, authenticated, service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;

-- 2. Table: public.structure_clinics
create table if not exists public.structure_clinics (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  target_structure text not null,
  track text not null default 'ielts'
    check (track in ('ielts', 'toeic', 'thptqg', 'communication', 'general')),
  cefr_or_band text not null default 'Band 6.0 - 7.5+',
  status text not null default 'published'
    check (status in ('draft', 'published', 'archived')),
  theory_guide jsonb not null default '{}'::jsonb,
  practice_steps jsonb not null default '{}'::jsonb,
  trap_rules jsonb not null default '{}'::jsonb,
  target_class_ids jsonb not null default '[]'::jsonb,
  assigned_student_ids jsonb not null default '[]'::jsonb,
  teacher_personal_note text,
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ensure columns & default auth.uid() exist if table was partially created
alter table public.structure_clinics
  add column if not exists teacher_id uuid default auth.uid(),
  add column if not exists target_structure text not null default '',
  add column if not exists track text not null default 'ielts',
  add column if not exists cefr_or_band text not null default 'Band 6.0 - 7.5+',
  add column if not exists status text not null default 'published',
  add column if not exists theory_guide jsonb not null default '{}'::jsonb,
  add column if not exists practice_steps jsonb not null default '{}'::jsonb,
  add column if not exists trap_rules jsonb not null default '{}'::jsonb,
  add column if not exists target_class_ids jsonb not null default '[]'::jsonb,
  add column if not exists assigned_student_ids jsonb not null default '[]'::jsonb,
  add column if not exists teacher_personal_note text,
  add column if not exists due_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.structure_clinics
  alter column teacher_id set default auth.uid();

create index if not exists idx_structure_clinics_teacher
  on public.structure_clinics(teacher_id, created_at desc);

-- 3. Table: public.structure_clinic_submissions
create table if not exists public.structure_clinic_submissions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.structure_clinics(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  unique (clinic_id, student_id),
  workflow_status text not null default 'not_started'
    check (workflow_status in ('not_started', 'submitted_pending', 'needs_redo', 'completed')),
  concept_check_passed boolean not null default false,
  guided_answers jsonb not null default '{}'::jsonb,
  guided_score_correct int not null default 0,
  guided_score_total int not null default 0,
  student_sentences jsonb not null default '[]'::jsonb,
  anti_cheat_telemetry jsonb not null default '{}'::jsonb,
  teacher_feedback text,
  sentence_corrections jsonb,
  submitted_at timestamptz,
  graded_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.structure_clinic_submissions
  add column if not exists workflow_status text not null default 'not_started',
  add column if not exists concept_check_passed boolean not null default false,
  add column if not exists guided_answers jsonb not null default '{}'::jsonb,
  add column if not exists guided_score_correct int not null default 0,
  add column if not exists guided_score_total int not null default 0,
  add column if not exists student_sentences jsonb not null default '[]'::jsonb,
  add column if not exists anti_cheat_telemetry jsonb not null default '{}'::jsonb,
  add column if not exists teacher_feedback text,
  add column if not exists sentence_corrections jsonb,
  add column if not exists submitted_at timestamptz,
  add column if not exists graded_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_structure_clinic_subs_student
  on public.structure_clinic_submissions(student_id, updated_at desc);

create index if not exists idx_structure_clinic_subs_clinic
  on public.structure_clinic_submissions(clinic_id, workflow_status);

-- 4. Explicit GRANTs & Strict Teacher RLS Policies
grant select, insert, update, delete
  on table public.structure_clinics, public.structure_clinic_submissions
  to authenticated, service_role;

alter table public.structure_clinics enable row level security;
drop policy if exists structure_clinics_teacher_all on public.structure_clinics;
create policy structure_clinics_teacher_all
  on public.structure_clinics
  for all
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

alter table public.structure_clinic_submissions enable row level security;
drop policy if exists structure_clinic_subs_teacher_all on public.structure_clinic_submissions;
create policy structure_clinic_subs_teacher_all
  on public.structure_clinic_submissions
  for all
  to authenticated
  using (
    exists (
      select 1 from public.students s
      where s.id = structure_clinic_submissions.student_id
        and s.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.students s
      where s.id = structure_clinic_submissions.student_id
        and s.teacher_id = auth.uid()
    )
  );

-- 5. RPC SECURITY DEFINER #1: Get Student Structure Clinics List + Latest Submission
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
      to_jsonb(sc) || jsonb_build_object(
        'submission', (
          select to_jsonb(sub)
          from public.structure_clinic_submissions sub
          where sub.clinic_id = sc.id
            and sub.student_id = v_student.id
          limit 1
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
      or (
        jsonb_array_length(coalesce(sc.assigned_student_ids, '[]'::jsonb)) = 0
        and jsonb_array_length(coalesce(sc.target_class_ids, '[]'::jsonb)) = 0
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

-- 6. RPC SECURITY DEFINER #2: Get Single Clinic Detail for Student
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
  v_clinic record;
  v_sub record;
begin
  select * into v_student
  from public.students
  where upper(trim(pin_code)) = upper(trim(p_pin_code))
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  select * into v_clinic
  from public.structure_clinics
  where id = p_clinic_id
    and teacher_id = v_student.teacher_id
  limit 1;

  if v_clinic is null then
    raise exception 'Không tìm thấy Phiếu Cấu trúc phù hợp.';
  end if;

  select * into v_sub
  from public.structure_clinic_submissions
  where clinic_id = v_clinic.id
    and student_id = v_student.id
  limit 1;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'is_demo_account', coalesce(v_student.is_demo_account, false)
    ),
    'clinic', to_jsonb(v_clinic),
    'submission', case when v_sub is not null then to_jsonb(v_sub) else null end
  );
end;
$$;

-- 7. RPC SECURITY DEFINER #3: Submit Student Structure Clinic Work
create or replace function public.submit_student_structure_clinic(
  p_pin_code text,
  p_clinic_id uuid,
  p_concept_check_passed boolean default true,
  p_guided_answers jsonb default '{}'::jsonb,
  p_guided_score_correct int default 0,
  p_guided_score_total int default 0,
  p_student_sentences jsonb default '[]'::jsonb,
  p_anti_cheat_telemetry jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_clinic record;
  v_sub public.structure_clinic_submissions%rowtype;
begin
  select * into v_student
  from public.students
  where upper(trim(pin_code)) = upper(trim(p_pin_code))
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  select * into v_clinic
  from public.structure_clinics
  where id = p_clinic_id
    and teacher_id = v_student.teacher_id
  limit 1;

  if v_clinic is null then
    raise exception 'Không tìm thấy Phiếu Cấu trúc phù hợp để nộp bài.';
  end if;

  insert into public.structure_clinic_submissions (
    clinic_id,
    student_id,
    workflow_status,
    concept_check_passed,
    guided_answers,
    guided_score_correct,
    guided_score_total,
    student_sentences,
    anti_cheat_telemetry,
    submitted_at,
    updated_at
  )
  values (
    v_clinic.id,
    v_student.id,
    'submitted_pending',
    coalesce(p_concept_check_passed, false),
    coalesce(p_guided_answers, '{}'::jsonb),
    coalesce(p_guided_score_correct, 0),
    coalesce(p_guided_score_total, 0),
    coalesce(p_student_sentences, '[]'::jsonb),
    coalesce(p_anti_cheat_telemetry, '{}'::jsonb),
    now(),
    now()
  )
  on conflict (clinic_id, student_id)
  do update set
    workflow_status = 'submitted_pending',
    concept_check_passed = excluded.concept_check_passed,
    guided_answers = excluded.guided_answers,
    guided_score_correct = excluded.guided_score_correct,
    guided_score_total = excluded.guided_score_total,
    student_sentences = excluded.student_sentences,
    anti_cheat_telemetry = excluded.anti_cheat_telemetry,
    submitted_at = now(),
    updated_at = now()
  returning * into v_sub;

  return to_jsonb(v_sub);
end;
$$;

-- 8. Grant EXECUTE on RPCs to anon (Student PIN), authenticated (Teacher), service_role
grant execute on function public.get_student_structure_clinics(text)
  to anon, authenticated, service_role;
grant execute on function public.get_student_structure_clinic_detail(text, uuid)
  to anon, authenticated, service_role;
grant execute on function public.submit_student_structure_clinic(text, uuid, boolean, jsonb, int, int, jsonb, jsonb)
  to anon, authenticated, service_role;

-- 9. Reload PostgREST schema cache
notify pgrst, 'reload schema';
