-- ============================================================================
-- Migration 013: Unified Inbox Teacher Review Tracking & Realtime Sync
-- Safe & 100% Idempotent (ADD COLUMN IF NOT EXISTS / CREATE OR REPLACE / DO $$)
-- ============================================================================

-- 1. Add teacher_reviewed_at (and teacher_feedback on submissions) cleanly
alter table public.submissions
  add column if not exists teacher_reviewed_at timestamptz null,
  add column if not exists teacher_feedback text null;

alter table public.reading_submissions
  add column if not exists teacher_reviewed_at timestamptz null;

alter table public.speed_reading_attempts
  add column if not exists teacher_reviewed_at timestamptz null;

alter table public.listening_redo_submissions
  add column if not exists teacher_reviewed_at timestamptz null;

do $$
begin
  if to_regclass('public.speed_reading_submissions') is not null then
    alter table public.speed_reading_submissions
      add column if not exists teacher_reviewed_at timestamptz null;
  end if;
end $$;

create index if not exists idx_submissions_teacher_reviewed
  on public.submissions(teacher_reviewed_at, submitted_at desc);

create index if not exists idx_reading_submissions_teacher_reviewed
  on public.reading_submissions(teacher_reviewed_at, status, updated_at desc);

create index if not exists idx_sr_attempts_teacher_reviewed
  on public.speed_reading_attempts(teacher_reviewed_at, created_at desc);

create index if not exists idx_lr_subs_teacher_reviewed
  on public.listening_redo_submissions(teacher_reviewed_at, updated_at desc);

-- 2. Smart historical backfill (NEVER hides unreviewed / ungraded student work)
-- Only mark exams as reviewed if the teacher actually wrote teacher_feedback.
update public.submissions
set teacher_reviewed_at = coalesce(submitted_at, now())
where teacher_reviewed_at is null
  and teacher_feedback is not null
  and btrim(teacher_feedback) <> '';

-- Only mark extensive reading submissions as reviewed if status = 'reviewed' AND
-- teacher wrote feedback or structured item notes. Submitted / ungraded rows stay NULL.
update public.reading_submissions
set teacher_reviewed_at = coalesce(reviewed_at, updated_at, now())
where teacher_reviewed_at is null
  and status = 'reviewed'
  and (
    (teacher_feedback is not null and btrim(teacher_feedback) <> '')
    or (teacher_item_notes is not null and teacher_item_notes <> '{}'::jsonb)
  );

-- 3. Explicit Grants for authenticated teachers
grant select, update on
  public.submissions,
  public.reading_submissions,
  public.speed_reading_attempts,
  public.listening_redo_submissions
  to authenticated, service_role;

-- Ensure teacher RLS policies exist safely for direct fallback updates
drop policy if exists "Teacher updates own speed_reading_attempts" on public.speed_reading_attempts;
create policy "Teacher updates own speed_reading_attempts"
  on public.speed_reading_attempts
  for all
  to authenticated
  using (
    exists (
      select 1 from public.students s
      where s.id = speed_reading_attempts.student_id
        and s.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.students s
      where s.id = speed_reading_attempts.student_id
        and s.teacher_id = auth.uid()
    )
  );

-- 4. RPC SECURITY DEFINER: 1-click mark submission reviewed by teacher
create or replace function public.mark_submission_teacher_reviewed(
  p_module text,
  p_submission_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_updated int := 0;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED: Bạn cần đăng nhập tài khoản Giáo viên.'
      using errcode = '42501';
  end if;

  if p_module = 'exam' then
    update public.submissions sub
    set
      teacher_reviewed_at = v_now,
      status = case when sub.status = 'submitted' then 'reviewed' else sub.status end
    from public.students stu
    where sub.id = p_submission_id
      and stu.id = sub.student_id
      and stu.teacher_id = v_uid;
    get diagnostics v_updated = row_count;

  elsif p_module = 'reading' then
    update public.reading_submissions rsub
    set
      teacher_reviewed_at = v_now,
      reviewed_at = coalesce(rsub.reviewed_at, v_now),
      status = case when rsub.status = 'submitted' then 'reviewed' else rsub.status end,
      updated_at = v_now
    from public.students stu
    where rsub.id = p_submission_id
      and stu.id = rsub.student_id
      and stu.teacher_id = v_uid;
    get diagnostics v_updated = row_count;

  elsif p_module = 'speed_reading' then
    update public.speed_reading_attempts sra
    set teacher_reviewed_at = v_now
    from public.students stu
    where sra.id = p_submission_id
      and stu.id = sra.student_id
      and stu.teacher_id = v_uid;
    get diagnostics v_updated = row_count;

  elsif p_module = 'listening_redo' then
    update public.listening_redo_submissions lrs
    set teacher_reviewed_at = v_now
    from public.listening_redo_tasks lrt
    where lrs.redo_task_id = lrt.id
      and (lrs.id = p_submission_id or lrs.redo_task_id = p_submission_id)
      and lrt.teacher_id = v_uid;
    get diagnostics v_updated = row_count;

  else
    raise exception 'INVALID_MODULE: %', p_module using errcode = '22023';
  end if;

  return jsonb_build_object(
    'ok', v_updated > 0,
    'updated_count', v_updated,
    'module', p_module,
    'submission_id', p_submission_id,
    'reviewed_at', v_now
  );
end;
$$;

revoke all on function public.mark_submission_teacher_reviewed(text, uuid) from public;
grant execute on function public.mark_submission_teacher_reviewed(text, uuid)
  to authenticated, service_role;

-- 5. Enable Supabase Realtime publication safely across all 7 submission tables
do $$
declare
  v_tbl text;
  v_tables text[] := array[
    'submissions',
    'reading_submissions',
    'writing_submissions',
    'structure_clinic_submissions',
    'speaking_submissions',
    'speed_reading_attempts',
    'listening_redo_submissions'
  ];
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_tbl in array v_tables loop
      if to_regclass('public.' || v_tbl) is not null then
        begin
          execute format('alter publication supabase_realtime add table public.%I', v_tbl);
        exception
          when duplicate_object or undefined_object or insufficient_privilege then
            null;
        end;
      end if;
    end loop;
  end if;
end $$;
