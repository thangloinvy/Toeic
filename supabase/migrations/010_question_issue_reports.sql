-- ============================================================================
-- Migration 010: Global Question Issue & Feedback System (2-way Student <-> Teacher)
-- Safe, idempotent, zero permission denied for anon PIN students & teachers
-- ============================================================================

grant usage on schema public to anon, authenticated, service_role;

create table if not exists public.question_issue_reports (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid null,
  student_id uuid null references public.students(id) on delete set null,
  student_name text not null default 'Học sinh',
  module_type text not null,
  container_id text null,
  container_title text not null default '',
  item_id text null,
  item_label text not null default '',
  issue_category text not null,
  message text not null,
  context_snapshot jsonb not null default '{}'::jsonb,
  status text not null default 'open',
  teacher_reply text null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz null
);

alter table public.question_issue_reports
  add column if not exists teacher_id uuid null;
alter table public.question_issue_reports
  add column if not exists student_id uuid null references public.students(id) on delete set null;
alter table public.question_issue_reports
  add column if not exists student_name text not null default 'Học sinh';
alter table public.question_issue_reports
  add column if not exists module_type text not null default 'exam';
alter table public.question_issue_reports
  add column if not exists container_id text null;
alter table public.question_issue_reports
  add column if not exists container_title text not null default '';
alter table public.question_issue_reports
  add column if not exists item_id text null;
alter table public.question_issue_reports
  add column if not exists item_label text not null default '';
alter table public.question_issue_reports
  add column if not exists issue_category text not null default 'unclear_or_feedback';
alter table public.question_issue_reports
  add column if not exists message text not null default '';
alter table public.question_issue_reports
  add column if not exists context_snapshot jsonb not null default '{}'::jsonb;
alter table public.question_issue_reports
  add column if not exists status text not null default 'open';
alter table public.question_issue_reports
  add column if not exists teacher_reply text null;
alter table public.question_issue_reports
  add column if not exists created_at timestamptz not null default now();
alter table public.question_issue_reports
  add column if not exists resolved_at timestamptz null;

create index if not exists idx_qir_teacher_status_created
  on public.question_issue_reports (teacher_id, status, created_at desc);

create index if not exists idx_qir_student_created
  on public.question_issue_reports (student_id, created_at desc);

grant select, insert, update, delete on table public.question_issue_reports to authenticated, service_role;

alter table public.question_issue_reports enable row level security;

drop policy if exists qir_teacher_select on public.question_issue_reports;
create policy qir_teacher_select
  on public.question_issue_reports
  for select
  to authenticated
  using (teacher_id = auth.uid() or teacher_id is null);

drop policy if exists qir_teacher_insert on public.question_issue_reports;
create policy qir_teacher_insert
  on public.question_issue_reports
  for insert
  to authenticated
  with check (teacher_id = auth.uid() or teacher_id is null);

drop policy if exists qir_teacher_update on public.question_issue_reports;
create policy qir_teacher_update
  on public.question_issue_reports
  for update
  to authenticated
  using (teacher_id = auth.uid() or teacher_id is null)
  with check (teacher_id = auth.uid() or teacher_id is null);

drop policy if exists qir_teacher_delete on public.question_issue_reports;
create policy qir_teacher_delete
  on public.question_issue_reports
  for delete
  to authenticated
  using (teacher_id = auth.uid() or teacher_id is null);

-- RPC 1: Submit question issue report (usable by anon PIN students & previewing teachers)
create or replace function public.submit_question_issue_report(
  p_student_id uuid default null,
  p_student_name text default null,
  p_module_type text default 'exam',
  p_container_id text default null,
  p_container_title text default '',
  p_item_id text default null,
  p_item_label text default '',
  p_issue_category text default 'unclear_or_feedback',
  p_message text default '',
  p_context_snapshot jsonb default '{}'::jsonb
)
returns public.question_issue_reports
language plpgsql
security definer
set search_path = public
as $$
declare
  v_teacher_id uuid := auth.uid();
  v_student_name text := coalesce(nullif(trim(p_student_name), ''), 'Học sinh');
  v_container_uuid uuid := null;
  v_inserted public.question_issue_reports;
begin
  -- 1) Resolve student name & teacher_id from public.students when student_id provided
  if p_student_id is not null then
    select
      coalesce(v_teacher_id, s.teacher_id),
      coalesce(nullif(trim(p_student_name), ''), s.name, 'Học sinh')
    into v_teacher_id, v_student_name
    from public.students s
    where s.id = p_student_id
    limit 1;
  end if;

  -- 2) Resolve teacher_id from source content table by p_container_id (UUID-safe)
  if v_teacher_id is null and nullif(trim(p_container_id), '') is not null then
    begin
      v_container_uuid := trim(p_container_id)::uuid;
    exception when others then
      v_container_uuid := null;
    end;

    if v_container_uuid is not null then
      if p_module_type in ('exam', 'weakness_drill') then
        select a.teacher_id into v_teacher_id
        from public.assignments a where a.id = v_container_uuid limit 1;
      elsif p_module_type = 'structure_clinic' then
        select sc.teacher_id into v_teacher_id
        from public.structure_clinics sc where sc.id = v_container_uuid limit 1;
      elsif p_module_type = 'extensive_reading' then
        select rb.teacher_id into v_teacher_id
        from public.reading_books rb where rb.id = v_container_uuid limit 1;
      elsif p_module_type = 'speed_reading' then
        select sr.teacher_id into v_teacher_id
        from public.speed_reading_tasks sr where sr.id = v_container_uuid limit 1;
      elsif p_module_type = 'writing' then
        select wt.teacher_id into v_teacher_id
        from public.writing_tasks wt where wt.id = v_container_uuid limit 1;
      elsif p_module_type = 'speaking' then
        select sp.teacher_id into v_teacher_id
        from public.speaking_tasks sp where sp.id = v_container_uuid limit 1;
      elsif p_module_type = 'vocab_srs' then
        select vl.teacher_id into v_teacher_id
        from public.vocab_library vl where vl.id = v_container_uuid limit 1;
      end if;
    end if;
  end if;

  insert into public.question_issue_reports (
    teacher_id,
    student_id,
    student_name,
    module_type,
    container_id,
    container_title,
    item_id,
    item_label,
    issue_category,
    message,
    context_snapshot,
    status
  )
  values (
    v_teacher_id,
    p_student_id,
    v_student_name,
    coalesce(nullif(trim(p_module_type), ''), 'exam'),
    nullif(trim(p_container_id), ''),
    coalesce(p_container_title, ''),
    nullif(trim(p_item_id), ''),
    coalesce(p_item_label, ''),
    coalesce(nullif(trim(p_issue_category), ''), 'unclear_or_feedback'),
    coalesce(trim(p_message), ''),
    coalesce(p_context_snapshot, '{}'::jsonb),
    'open'
  )
  returning * into v_inserted;

  return v_inserted;
end;
$$;

-- RPC 2: Fetch issue reports + teacher replies for a student timeline
create or replace function public.get_student_question_issue_reports(
  p_student_id uuid
)
returns setof public.question_issue_reports
language sql
security definer
set search_path = public
as $$
  select r.*
  from public.question_issue_reports r
  where r.student_id = p_student_id
  order by r.created_at desc
  limit 50;
$$;

grant execute on function public.submit_question_issue_report(
  uuid, text, text, text, text, text, text, text, text, jsonb
) to anon, authenticated, service_role;

grant execute on function public.get_student_question_issue_reports(uuid)
  to anon, authenticated, service_role;
