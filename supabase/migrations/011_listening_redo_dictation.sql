-- ============================================================================
-- Migration 011: Listening Redo 2-Step Remediation (Dictation + Clean Retry)
-- Safe, idempotent, zero permission denied for anon PIN students & teachers
-- ============================================================================

grant usage on schema public to anon, authenticated, service_role;

-- 1) Listening Redo Tasks
create table if not exists public.listening_redo_tasks (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid default auth.uid(),
  student_id uuid not null references public.students(id) on delete cascade,
  source_submission_id uuid null,
  source_assignment_id uuid null,
  title text not null,
  track text not null default 'toeic',
  teacher_note text null,
  max_hint_ratio numeric not null default 0.25,
  items jsonb not null default '[]'::jsonb,
  workflow_status text not null default 'assigned' check (workflow_status in ('assigned', 'in_progress', 'completed')),
  due_at timestamptz null,
  created_at timestamptz not null default now(),
  completed_at timestamptz null
);

alter table public.listening_redo_tasks
  add column if not exists teacher_id uuid default auth.uid();
alter table public.listening_redo_tasks
  add column if not exists student_id uuid references public.students(id) on delete cascade;
alter table public.listening_redo_tasks
  add column if not exists source_submission_id uuid null;
alter table public.listening_redo_tasks
  add column if not exists source_assignment_id uuid null;
alter table public.listening_redo_tasks
  add column if not exists title text not null default '';
alter table public.listening_redo_tasks
  add column if not exists track text not null default 'toeic';
alter table public.listening_redo_tasks
  add column if not exists teacher_note text null;
alter table public.listening_redo_tasks
  add column if not exists max_hint_ratio numeric not null default 0.25;
alter table public.listening_redo_tasks
  add column if not exists items jsonb not null default '[]'::jsonb;
alter table public.listening_redo_tasks
  add column if not exists workflow_status text not null default 'assigned';
alter table public.listening_redo_tasks
  add column if not exists due_at timestamptz null;
alter table public.listening_redo_tasks
  add column if not exists created_at timestamptz not null default now();
alter table public.listening_redo_tasks
  add column if not exists completed_at timestamptz null;

create index if not exists idx_lrt_teacher_created
  on public.listening_redo_tasks (teacher_id, created_at desc);

create index if not exists idx_lrt_student_status_created
  on public.listening_redo_tasks (student_id, workflow_status, created_at desc);

-- 2) Listening Redo Submissions
create table if not exists public.listening_redo_submissions (
  id uuid primary key default gen_random_uuid(),
  redo_task_id uuid not null unique references public.listening_redo_tasks(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  item_progress jsonb not null default '{}'::jsonb,
  completed_count int not null default 0,
  total_count int not null default 0,
  updated_at timestamptz not null default now(),
  submitted_at timestamptz null
);

alter table public.listening_redo_submissions
  add column if not exists redo_task_id uuid references public.listening_redo_tasks(id) on delete cascade;
alter table public.listening_redo_submissions
  add column if not exists student_id uuid references public.students(id) on delete cascade;
alter table public.listening_redo_submissions
  add column if not exists item_progress jsonb not null default '{}'::jsonb;
alter table public.listening_redo_submissions
  add column if not exists completed_count int not null default 0;
alter table public.listening_redo_submissions
  add column if not exists total_count int not null default 0;
alter table public.listening_redo_submissions
  add column if not exists updated_at timestamptz not null default now();
alter table public.listening_redo_submissions
  add column if not exists submitted_at timestamptz null;

create index if not exists idx_lrs_student_updated
  on public.listening_redo_submissions (student_id, updated_at desc);

-- 3) Permissions & RLS
grant select, insert, update, delete
  on table public.listening_redo_tasks, public.listening_redo_submissions
  to authenticated, service_role;

alter table public.listening_redo_tasks enable row level security;
alter table public.listening_redo_submissions enable row level security;

drop policy if exists lrt_teacher_select on public.listening_redo_tasks;
create policy lrt_teacher_select
  on public.listening_redo_tasks
  for select
  to authenticated
  using (teacher_id = auth.uid());

drop policy if exists lrt_teacher_insert on public.listening_redo_tasks;
create policy lrt_teacher_insert
  on public.listening_redo_tasks
  for insert
  to authenticated
  with check (teacher_id = auth.uid());

drop policy if exists lrt_teacher_update on public.listening_redo_tasks;
create policy lrt_teacher_update
  on public.listening_redo_tasks
  for update
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

drop policy if exists lrt_teacher_delete on public.listening_redo_tasks;
create policy lrt_teacher_delete
  on public.listening_redo_tasks
  for delete
  to authenticated
  using (teacher_id = auth.uid());

drop policy if exists lrs_teacher_select on public.listening_redo_submissions;
create policy lrs_teacher_select
  on public.listening_redo_submissions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.listening_redo_tasks t
      where t.id = redo_task_id
        and t.teacher_id = auth.uid()
    )
  );

drop policy if exists lrs_teacher_insert on public.listening_redo_submissions;
create policy lrs_teacher_insert
  on public.listening_redo_submissions
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.listening_redo_tasks t
      where t.id = redo_task_id
        and t.teacher_id = auth.uid()
    )
  );

drop policy if exists lrs_teacher_update on public.listening_redo_submissions;
create policy lrs_teacher_update
  on public.listening_redo_submissions
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.listening_redo_tasks t
      where t.id = redo_task_id
        and t.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.listening_redo_tasks t
      where t.id = redo_task_id
        and t.teacher_id = auth.uid()
    )
  );

drop policy if exists lrs_teacher_delete on public.listening_redo_submissions;
create policy lrs_teacher_delete
  on public.listening_redo_submissions
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.listening_redo_tasks t
      where t.id = redo_task_id
        and t.teacher_id = auth.uid()
    )
  );

-- 4) RPC 1: Get student listening redos (with submission if exists)
create or replace function public.get_student_listening_redos(p_student_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb := '[]'::jsonb;
begin
  if p_student_id is null then
    return '[]'::jsonb;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'task', to_jsonb(t),
        'submission', case when s.id is not null then to_jsonb(s) else null end
      )
      order by
        case when t.workflow_status = 'completed' then 1 else 0 end asc,
        t.created_at desc
    ),
    '[]'::jsonb
  )
  into v_result
  from public.listening_redo_tasks t
  left join public.listening_redo_submissions s
    on s.redo_task_id = t.id
  where t.student_id = p_student_id;

  return v_result;
end;
$$;

-- 5) RPC 2: Get single listening redo detail for student
create or replace function public.get_student_listening_redo_detail(
  p_redo_task_id uuid,
  p_student_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.listening_redo_tasks;
  v_sub public.listening_redo_submissions;
begin
  if p_redo_task_id is null or p_student_id is null then
    return null;
  end if;

  select *
  into v_task
  from public.listening_redo_tasks t
  where t.id = p_redo_task_id
    and t.student_id = p_student_id
  limit 1;

  if v_task.id is null then
    return null;
  end if;

  select *
  into v_sub
  from public.listening_redo_submissions s
  where s.redo_task_id = v_task.id
  limit 1;

  return jsonb_build_object(
    'task', to_jsonb(v_task),
    'submission', case when v_sub.id is not null then to_jsonb(v_sub) else null end
  );
end;
$$;

-- 6) RPC 3: Save student progress per question immediately & credit isolated error_bank
create or replace function public.save_student_listening_redo_item(
  p_redo_task_id uuid,
  p_student_id uuid,
  p_question_id text,
  p_item_progress jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.listening_redo_tasks;
  v_sub public.listening_redo_submissions;
  v_existing_progress jsonb := '{}'::jsonb;
  v_merged_progress jsonb := '{}'::jsonb;
  v_was_step2_passed boolean := false;
  v_is_now_complete boolean := false;
  v_total_count int := 0;
  v_completed_count int := 0;
  v_next_status text := 'in_progress';
  v_question_uuid uuid := null;
begin
  if p_redo_task_id is null or p_student_id is null or coalesce(trim(p_question_id), '') = '' then
    raise exception 'Thiếu thông tin redo_task_id, student_id hoặc question_id.';
  end if;

  select *
  into v_task
  from public.listening_redo_tasks t
  where t.id = p_redo_task_id
    and t.student_id = p_student_id
  limit 1;

  if v_task.id is null then
    raise exception 'Không tìm thấy phiếu Làm lại Listening phù hợp cho học sinh này.';
  end if;

  select *
  into v_sub
  from public.listening_redo_submissions s
  where s.redo_task_id = v_task.id
  limit 1;

  if v_sub.id is not null then
    v_existing_progress := coalesce(v_sub.item_progress, '{}'::jsonb);
    v_was_step2_passed := coalesce((v_existing_progress -> p_question_id ->> 'step2_passed')::boolean, false);
  end if;

  v_merged_progress := v_existing_progress || jsonb_build_object(p_question_id, coalesce(p_item_progress, '{}'::jsonb));

  v_total_count := case
    when jsonb_typeof(v_task.items) = 'array' then jsonb_array_length(v_task.items)
    else 0
  end;

  select count(*)::int
  into v_completed_count
  from jsonb_array_elements(coalesce(v_task.items, '[]'::jsonb)) as item
  where coalesce((v_merged_progress -> (item ->> 'question_id') ->> 'step1_passed')::boolean, false) is true
    and coalesce((v_merged_progress -> (item ->> 'question_id') ->> 'step2_passed')::boolean, false) is true;

  if v_total_count > 0 and v_completed_count >= v_total_count then
    v_next_status := 'completed';
  else
    v_next_status := 'in_progress';
  end if;

  insert into public.listening_redo_submissions (
    redo_task_id,
    student_id,
    item_progress,
    completed_count,
    total_count,
    updated_at,
    submitted_at
  )
  values (
    v_task.id,
    p_student_id,
    v_merged_progress,
    v_completed_count,
    v_total_count,
    now(),
    case when v_next_status = 'completed' then now() else null end
  )
  on conflict (redo_task_id) do update
    set item_progress = excluded.item_progress,
        completed_count = excluded.completed_count,
        total_count = excluded.total_count,
        updated_at = now(),
        submitted_at = coalesce(public.listening_redo_submissions.submitted_at, excluded.submitted_at)
  returning * into v_sub;

  update public.listening_redo_tasks
  set workflow_status = v_next_status,
      completed_at = case
        when v_next_status = 'completed' then coalesce(completed_at, now())
        else null
      end
  where id = v_task.id
  returning * into v_task;

  v_is_now_complete :=
    coalesce((p_item_progress ->> 'step1_passed')::boolean, false) is true
    and coalesce((p_item_progress ->> 'step2_passed')::boolean, false) is true;

  -- First time this student passes both Step 1 & Step 2 on this question: credit error_bank strictly per (student_id, question_id)
  if v_is_now_complete and not v_was_step2_passed then
    if p_question_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_question_uuid := p_question_id::uuid;
      update public.error_bank
      set self_practice_correct_count = coalesce(self_practice_correct_count, 0) + 1,
          consecutive_correct_count = coalesce(consecutive_correct_count, 0) + 1,
          status = case
            when coalesce(consecutive_correct_count, 0) + 1 >= 2 then 'mastered'
            else 'reviewing'
          end,
          updated_at = now()
      where student_id = p_student_id
        and question_id = v_question_uuid;
    end if;
  end if;

  return jsonb_build_object(
    'task', to_jsonb(v_task),
    'submission', to_jsonb(v_sub)
  );
end;
$$;

grant execute on function public.get_student_listening_redos(uuid) to anon, authenticated, service_role;
grant execute on function public.get_student_listening_redo_detail(uuid, uuid) to anon, authenticated, service_role;
grant execute on function public.save_student_listening_redo_item(uuid, uuid, text, jsonb) to anon, authenticated, service_role;
