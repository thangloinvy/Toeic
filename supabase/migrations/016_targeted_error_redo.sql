-- ============================================================================
-- Migration 016: Giao Làm Lại Câu Yếu Chọn Lọc (Giữ Ngữ Cảnh Chung + Xáo Trộn A-D)
-- Safe, idempotent, zero permission denied for anon PIN students & teachers.
-- KHÔNG dùng biến hoặc CTE v_teacher_id.
-- ============================================================================

grant usage on schema public to anon, authenticated, service_role;

create table if not exists public.error_redo_tasks (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid default auth.uid(),
  student_id uuid not null references public.students(id) on delete cascade,
  title text not null,
  track text not null default 'toeic',
  teacher_note text null,
  due_at timestamptz null,
  shuffle_options boolean not null default true,
  require_evidence boolean not null default false,
  items jsonb not null default '[]'::jsonb,
  student_answers jsonb not null default '{}'::jsonb,
  score_correct int not null default 0,
  score_total int not null default 0,
  workflow_status text not null default 'assigned'
    check (workflow_status in ('assigned', 'in_progress', 'completed')),
  completed_at timestamptz null,
  teacher_reviewed_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.error_redo_tasks
  add column if not exists teacher_id uuid default auth.uid();
alter table public.error_redo_tasks
  add column if not exists track text not null default 'toeic';
alter table public.error_redo_tasks
  add column if not exists teacher_note text null;
alter table public.error_redo_tasks
  add column if not exists due_at timestamptz null;
alter table public.error_redo_tasks
  add column if not exists shuffle_options boolean not null default true;
alter table public.error_redo_tasks
  add column if not exists require_evidence boolean not null default false;
alter table public.error_redo_tasks
  add column if not exists items jsonb not null default '[]'::jsonb;
alter table public.error_redo_tasks
  add column if not exists student_answers jsonb not null default '{}'::jsonb;
alter table public.error_redo_tasks
  add column if not exists score_correct int not null default 0;
alter table public.error_redo_tasks
  add column if not exists score_total int not null default 0;
alter table public.error_redo_tasks
  add column if not exists workflow_status text not null default 'assigned';
alter table public.error_redo_tasks
  add column if not exists completed_at timestamptz null;
alter table public.error_redo_tasks
  add column if not exists teacher_reviewed_at timestamptz null;
alter table public.error_redo_tasks
  add column if not exists created_at timestamptz not null default now();
alter table public.error_redo_tasks
  add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_ert_teacher_created
  on public.error_redo_tasks (teacher_id, created_at desc);

create index if not exists idx_ert_student_status_created
  on public.error_redo_tasks (student_id, workflow_status, created_at desc);

alter table public.error_redo_tasks enable row level security;

grant select, insert, update, delete on public.error_redo_tasks to authenticated;

drop policy if exists "Teacher manages error redo tasks of own students" on public.error_redo_tasks;
create policy "Teacher manages error redo tasks of own students"
  on public.error_redo_tasks for all to authenticated
  using (
    teacher_id = auth.uid()
    or exists (
      select 1 from public.students st
      where st.id = error_redo_tasks.student_id
        and st.teacher_id = auth.uid()
    )
  )
  with check (
    teacher_id = auth.uid()
    or exists (
      select 1 from public.students st
      where st.id = error_redo_tasks.student_id
        and st.teacher_id = auth.uid()
    )
  );

-- RPC 1: Lấy danh sách phiếu làm lại câu yếu của học sinh theo student_id
create or replace function public.get_student_error_redo_tasks(p_student_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tasks jsonb;
begin
  if p_student_id is null then
    return '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', t.id,
      'teacher_id', t.teacher_id,
      'student_id', t.student_id,
      'title', t.title,
      'track', t.track,
      'teacher_note', t.teacher_note,
      'due_at', t.due_at,
      'shuffle_options', t.shuffle_options,
      'require_evidence', t.require_evidence,
      'items', t.items,
      'student_answers', t.student_answers,
      'score_correct', t.score_correct,
      'score_total', t.score_total,
      'workflow_status', t.workflow_status,
      'completed_at', t.completed_at,
      'teacher_reviewed_at', t.teacher_reviewed_at,
      'created_at', t.created_at,
      'updated_at', t.updated_at
    ) order by t.created_at desc
  ), '[]'::jsonb)
  into v_tasks
  from public.error_redo_tasks t
  where t.student_id = p_student_id;

  return v_tasks;
end;
$$;

grant execute on function public.get_student_error_redo_tasks(uuid) to anon, authenticated, service_role;

-- RPC 2: Nộp bài Làm lại câu yếu & cộng điểm làm chủ vào error_bank
create or replace function public.submit_student_error_redo_task(
  p_task_id uuid,
  p_student_id uuid,
  p_answers jsonb,
  p_score_correct int,
  p_score_total int
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.error_redo_tasks;
  v_now timestamptz := now();
  v_ans_rec record;
  v_eb_id uuid;
  v_is_ok boolean;
  v_cur_consec int;
  v_next_consec int;
  v_next_status text;
  v_mastered_ids text[] := '{}';
  v_upgraded_count int := 0;
begin
  select * into v_task
  from public.error_redo_tasks
  where id = p_task_id
    and student_id = p_student_id
  limit 1;

  if v_task is null then
    raise exception 'Không tìm thấy phiếu làm lại câu yếu thuộc tài khoản học sinh này.';
  end if;

  update public.error_redo_tasks
  set
    student_answers = coalesce(p_answers, '{}'::jsonb),
    score_correct = greatest(0, coalesce(p_score_correct, 0)),
    score_total = greatest(0, coalesce(p_score_total, 0)),
    workflow_status = 'completed',
    completed_at = coalesce(completed_at, v_now),
    updated_at = v_now
  where id = p_task_id
  returning * into v_task;

  -- Cập nhật mức độ làm chủ trong public.error_bank cho các câu làm đúng
  for v_ans_rec in
    select key as item_key, value as ans_val
    from jsonb_each(coalesce(p_answers, '{}'::jsonb))
  loop
    v_is_ok := coalesce((v_ans_rec.ans_val->>'is_correct')::boolean, false);
    begin
      v_eb_id := nullif(trim(coalesce(v_ans_rec.ans_val->>'error_bank_id', v_ans_rec.item_key)), '')::uuid;
    exception when others then
      v_eb_id := null;
    end;

    if v_eb_id is null then
      continue;
    end if;

    select coalesce(consecutive_correct_count, 0)
      into v_cur_consec
    from public.error_bank
    where id = v_eb_id
      and student_id = p_student_id;

    if not found then
      continue;
    end if;

    if v_is_ok then
      v_next_consec := v_cur_consec + 1;
      v_next_status := case when v_next_consec >= 2 then 'mastered' else 'reviewing' end;
      update public.error_bank
      set
        consecutive_correct_count = v_next_consec,
        self_practice_correct_count = coalesce(self_practice_correct_count, 0) + 1,
        status = v_next_status,
        updated_at = v_now
      where id = v_eb_id
        and student_id = p_student_id;

      v_upgraded_count := v_upgraded_count + 1;
      if v_next_status = 'mastered' then
        v_mastered_ids := array_append(v_mastered_ids, v_eb_id::text);
      end if;
    else
      update public.error_bank
      set
        consecutive_correct_count = 0,
        status = case when status = 'mastered' then 'reviewing' else status end,
        updated_at = v_now
      where id = v_eb_id
        and student_id = p_student_id;
    end if;
  end loop;

  return jsonb_build_object(
    'task', to_jsonb(v_task),
    'upgraded_count', v_upgraded_count,
    'mastered_error_bank_ids', to_jsonb(v_mastered_ids)
  );
end;
$$;

grant execute on function public.submit_student_error_redo_task(uuid, uuid, jsonb, int, int)
  to anon, authenticated, service_role;

notify pgrst, 'reload schema';
