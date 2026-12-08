-- ============================================================================
-- Migration 018: Hệ thống Thông báo Nhận xét & Xác nhận Đã xem (Read Receipts 2 Chiều)
-- Safe, idempotent, zero permission denied for anon PIN students & authenticated teachers.
-- KHÔNG dùng biến hoặc CTE v_teacher_id.
-- ============================================================================

grant usage on schema public to anon, authenticated, service_role;

create table if not exists public.student_feedback_notifications (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid default auth.uid(),
  student_id uuid not null references public.students(id) on delete cascade,
  module_type text not null
    check (module_type in ('reading', 'extensive_reading', 'exam', 'writing', 'structure_clinic', 'speaking', 'issue_report', 'error_redo')),
  source_id text not null,
  container_id text null,
  section_key text null,
  title text not null,
  summary_preview text not null default '',
  requires_redo boolean not null default false,
  sent_at timestamptz not null default now(),
  seen_at timestamptz null,
  acknowledged_at timestamptz null,
  student_reaction text null
    check (student_reaction is null or student_reaction in ('understood', 'has_question')),
  student_followup_note text null,
  teacher_seen_followup_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, module_type, source_id)
);

alter table public.student_feedback_notifications
  add column if not exists teacher_id uuid default auth.uid();
alter table public.student_feedback_notifications
  add column if not exists container_id text null;
alter table public.student_feedback_notifications
  add column if not exists section_key text null;
alter table public.student_feedback_notifications
  add column if not exists summary_preview text not null default '';
alter table public.student_feedback_notifications
  add column if not exists requires_redo boolean not null default false;
alter table public.student_feedback_notifications
  add column if not exists sent_at timestamptz not null default now();
alter table public.student_feedback_notifications
  add column if not exists seen_at timestamptz null;
alter table public.student_feedback_notifications
  add column if not exists acknowledged_at timestamptz null;
alter table public.student_feedback_notifications
  add column if not exists student_reaction text null;
alter table public.student_feedback_notifications
  add column if not exists student_followup_note text null;
alter table public.student_feedback_notifications
  add column if not exists teacher_seen_followup_at timestamptz null;
alter table public.student_feedback_notifications
  add column if not exists created_at timestamptz not null default now();
alter table public.student_feedback_notifications
  add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_sfn_student_sent
  on public.student_feedback_notifications(student_id, sent_at desc);

create index if not exists idx_sfn_unseen
  on public.student_feedback_notifications(student_id, seen_at)
  where seen_at is null;

create index if not exists idx_sfn_followup
  on public.student_feedback_notifications(student_reaction, teacher_seen_followup_at)
  where student_reaction = 'has_question';

alter table public.student_feedback_notifications enable row level security;

drop policy if exists sfn_teacher_all on public.student_feedback_notifications;
create policy sfn_teacher_all
  on public.student_feedback_notifications
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists sfn_anon_select on public.student_feedback_notifications;
create policy sfn_anon_select
  on public.student_feedback_notifications
  for select
  to anon
  using (true);

grant select, insert, update, delete on public.student_feedback_notifications to authenticated;
grant select on public.student_feedback_notifications to anon;

-- ----------------------------------------------------------------------------
-- RPC 1: upsert_student_feedback_notification (resets seen/reaction when re-graded)
-- ----------------------------------------------------------------------------
create or replace function public.upsert_student_feedback_notification(
  p_student_id uuid,
  p_module_type text,
  p_source_id text,
  p_title text,
  p_summary_preview text default '',
  p_container_id text default null,
  p_section_key text default null,
  p_requires_redo boolean default false
)
returns public.student_feedback_notifications
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.student_feedback_notifications;
begin
  if p_student_id is null or coalesce(trim(p_module_type), '') = '' or coalesce(trim(p_source_id), '') = '' then
    raise exception 'Missing required notification keys';
  end if;

  insert into public.student_feedback_notifications (
    teacher_id,
    student_id,
    module_type,
    source_id,
    container_id,
    section_key,
    title,
    summary_preview,
    requires_redo,
    sent_at,
    seen_at,
    acknowledged_at,
    student_reaction,
    student_followup_note,
    teacher_seen_followup_at,
    updated_at
  )
  values (
    auth.uid(),
    p_student_id,
    trim(p_module_type),
    trim(p_source_id),
    nullif(trim(coalesce(p_container_id, '')), ''),
    nullif(trim(coalesce(p_section_key, '')), ''),
    coalesce(nullif(trim(p_title), ''), 'Nhận xét bài tập'),
    coalesce(trim(p_summary_preview), ''),
    coalesce(p_requires_redo, false),
    now(),
    null,
    null,
    null,
    null,
    null,
    now()
  )
  on conflict (student_id, module_type, source_id)
  do update set
    teacher_id = coalesce(auth.uid(), public.student_feedback_notifications.teacher_id),
    container_id = coalesce(nullif(trim(coalesce(excluded.container_id, '')), ''), public.student_feedback_notifications.container_id),
    section_key = coalesce(nullif(trim(coalesce(excluded.section_key, '')), ''), public.student_feedback_notifications.section_key),
    title = excluded.title,
    summary_preview = excluded.summary_preview,
    requires_redo = excluded.requires_redo,
    sent_at = now(),
    seen_at = null,
    acknowledged_at = null,
    student_reaction = null,
    student_followup_note = null,
    teacher_seen_followup_at = null,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.upsert_student_feedback_notification(uuid, text, text, text, text, text, text, boolean)
  to authenticated, anon, service_role;

-- ----------------------------------------------------------------------------
-- RPC 2: get_student_feedback_notifications
-- ----------------------------------------------------------------------------
create or replace function public.get_student_feedback_notifications(
  p_student_id uuid
)
returns setof public.student_feedback_notifications
language sql
security definer
set search_path = public
as $$
  select *
  from public.student_feedback_notifications
  where student_id = p_student_id
  order by sent_at desc;
$$;

grant execute on function public.get_student_feedback_notifications(uuid)
  to authenticated, anon, service_role;

-- ----------------------------------------------------------------------------
-- RPC 3: mark_student_feedback_seen
-- ----------------------------------------------------------------------------
create or replace function public.mark_student_feedback_seen(
  p_student_id uuid,
  p_module_type text,
  p_source_id text
)
returns public.student_feedback_notifications
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.student_feedback_notifications;
begin
  update public.student_feedback_notifications
  set
    seen_at = coalesce(seen_at, now()),
    updated_at = now()
  where student_id = p_student_id
    and module_type = trim(p_module_type)
    and source_id = trim(p_source_id)
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.mark_student_feedback_seen(uuid, text, text)
  to authenticated, anon, service_role;

-- ----------------------------------------------------------------------------
-- RPC 4: acknowledge_student_feedback
-- ----------------------------------------------------------------------------
create or replace function public.acknowledge_student_feedback(
  p_student_id uuid,
  p_module_type text,
  p_source_id text,
  p_reaction text,
  p_followup_note text default null
)
returns public.student_feedback_notifications
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.student_feedback_notifications;
  v_clean_reaction text;
begin
  v_clean_reaction := case
    when lower(trim(coalesce(p_reaction, ''))) = 'has_question' then 'has_question'
    else 'understood'
  end;

  update public.student_feedback_notifications
  set
    seen_at = coalesce(seen_at, now()),
    acknowledged_at = now(),
    student_reaction = v_clean_reaction,
    student_followup_note = case
      when v_clean_reaction = 'has_question' then nullif(trim(coalesce(p_followup_note, '')), '')
      else student_followup_note
    end,
    teacher_seen_followup_at = case
      when v_clean_reaction = 'has_question' then null
      else teacher_seen_followup_at
    end,
    updated_at = now()
  where student_id = p_student_id
    and module_type = trim(p_module_type)
    and source_id = trim(p_source_id)
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.acknowledge_student_feedback(uuid, text, text, text, text)
  to authenticated, anon, service_role;

-- Enable realtime publication safely
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'student_feedback_notifications'
    ) then
      execute 'alter publication supabase_realtime add table public.student_feedback_notifications';
    end if;
  end if;
exception when others then
  null;
end $$;

notify pgrst, 'reload schema';
