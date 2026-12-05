-- ============================================================================
-- Migration 004: IELTS Writing Studio (Anti-Paste, AI Telemetry, 7 Error Tags, Diff)
-- 100% NON-DESTRUCTIVE & IDEMPOTENT
-- ============================================================================

-- 1. Bảng 7 Mã màu chấm lỗi Writing (writing_error_tags)
create table if not exists public.writing_error_tags (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  label text not null,
  description text not null default '',
  color_hex text not null default '#2563EB',
  sort_order int not null default 0,
  is_active boolean not null default true,
  unique (teacher_id, code)
);

create index if not exists idx_writing_error_tags_teacher
  on public.writing_error_tags(teacher_id, sort_order);

alter table public.writing_error_tags enable row level security;

drop policy if exists writing_error_tags_teacher_all on public.writing_error_tags;
create policy writing_error_tags_teacher_all on public.writing_error_tags
  for all
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

-- 2. Bảng Kho nhận xét mẫu 1-click (writing_comment_bank)
create table if not exists public.writing_comment_bank (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  tag_code text not null,
  short_title text not null,
  comment_text text not null,
  suggested_pattern text,
  usage_count int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_writing_comment_bank_teacher
  on public.writing_comment_bank(teacher_id, tag_code, usage_count desc);

alter table public.writing_comment_bank enable row level security;

drop policy if exists writing_comment_bank_teacher_all on public.writing_comment_bank;
create policy writing_comment_bank_teacher_all on public.writing_comment_bank
  for all
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

-- 3. Bảng Đề bài Writing (writing_tasks)
create table if not exists public.writing_tasks (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  track text not null default 'ielts'
    check (track in ('ielts', 'thptqg', 'communication', 'general')),
  task_type text not null default 'ielts_task2'
    check (task_type in ('ielts_task1', 'ielts_task2', 'paragraph', 'general_essay')),
  status text not null default 'published'
    check (status in ('draft', 'published', 'archived')),
  prompt_text text not null,
  chart_image_url text,
  rubric_notes text,
  min_words int not null default 250,
  time_limit_minutes int,
  required_items jsonb not null default '[]'::jsonb,
  strict_no_paste boolean not null default true,
  rewrite_policy text not null default 'teacher_decides'
    check (rewrite_policy in ('full_essay', 'flagged_only', 'teacher_decides')),
  allow_prefill_draft1_on_rewrite boolean not null default true,
  target_class_ids jsonb not null default '[]'::jsonb,
  assigned_student_ids jsonb not null default '[]'::jsonb,
  due_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_writing_tasks_teacher
  on public.writing_tasks(teacher_id, created_at desc);

alter table public.writing_tasks enable row level security;

drop policy if exists writing_tasks_teacher_all on public.writing_tasks;
create policy writing_tasks_teacher_all on public.writing_tasks
  for all
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

-- 4. Bảng Bài nộp & Chấm 7 Mã màu + Bản viết lại (writing_submissions)
create table if not exists public.writing_submissions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.writing_tasks(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  unique (task_id, student_id),
  workflow_status text not null default 'not_started'
    check (workflow_status in ('not_started', 'submitted_pending', 'needs_redo', 'completed')),
  draft1_text text not null default '',
  draft1_word_count int not null default 0,
  draft1_submitted_at timestamptz,
  used_required_items jsonb not null default '[]'::jsonb,
  draft1_telemetry jsonb not null default '{}'::jsonb,
  annotations jsonb not null default '[]'::jsonb,
  criteria_scores jsonb not null default '{}'::jsonb,
  error_summary_counts jsonb not null default '{}'::jsonb,
  teacher_overall_feedback text not null default '',
  sample_upgrade_text text,
  assigned_rewrite_mode text not null default 'none'
    check (assigned_rewrite_mode in ('none', 'full_essay', 'flagged_only')),
  graded_at timestamptz,
  draft2_text text,
  draft2_word_count int,
  flagged_sentence_fixes jsonb,
  draft2_telemetry jsonb,
  draft2_submitted_at timestamptz,
  teacher_final_comment text,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_writing_submissions_student
  on public.writing_submissions(student_id, updated_at desc);

create index if not exists idx_writing_submissions_task
  on public.writing_submissions(task_id, workflow_status);

alter table public.writing_submissions enable row level security;

drop policy if exists writing_submissions_teacher_all on public.writing_submissions;
create policy writing_submissions_teacher_all on public.writing_submissions
  for all
  using (
    exists (
      select 1 from public.students s
      where s.id = writing_submissions.student_id
        and s.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.students s
      where s.id = writing_submissions.student_id
        and s.teacher_id = auth.uid()
    )
  );

-- 5. Helper: Khởi tạo sẵn 7 mã màu IELTS mặc định cho Giáo viên
create or replace function public.seed_default_writing_error_tags(p_teacher_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_teacher_id is null then
    return;
  end if;

  insert into public.writing_error_tags (teacher_id, code, label, description, color_hex, sort_order, is_active)
  values
    (p_teacher_id, 'TR',  'Đáp ứng đề',     'Task Response / Achievement: trả lời đủ vế, đúng trọng tâm, phát triển ý rõ.', '#2563EB', 1, true),
    (p_teacher_id, 'COH', 'Mạch lạc / Từ nối', 'Coherence & Cohesion: liên kết câu, chia đoạn logic, sử dụng từ nối tự nhiên.', '#7C3AED', 2, true),
    (p_teacher_id, 'VOC', 'Từ vựng',        'Lexical Resource: chọn từ chính xác ngữ cảnh, tránh lặp từ, nâng cấp học thuật.', '#EA580C', 3, true),
    (p_teacher_id, 'COL', 'Kết hợp từ',     'Collocation: dùng đúng cặp từ tự nhiên (VD: make a decision, pose a threat).', '#D97706', 4, true),
    (p_teacher_id, 'GRM', 'Ngữ pháp',       'Grammar: thì động từ, hòa hợp chủ vị, mạo từ, giới từ, câu bị động.', '#DC2626', 5, true),
    (p_teacher_id, 'SEN', 'Cấu trúc câu',   'Sentence Structure: lỗi run-on, fragment, đảo ngữ, mệnh đề quan hệ phức.', '#DB2777', 6, true),
    (p_teacher_id, 'SP',  'Chính tả',       'Spelling & Punctuation: lỗi đánh máy chính tả và dấu câu.', '#475569', 7, true)
  on conflict (teacher_id, code) do nothing;
end;
$$;

grant execute on function public.seed_default_writing_error_tags(uuid) to authenticated;

-- 6. RPC SECURITY DEFINER: Lấy danh sách bài Writing & Trạng thái của riêng Học sinh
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
      or (
        jsonb_array_length(coalesce(t.assigned_student_ids, '[]'::jsonb)) = 0
        and jsonb_array_length(coalesce(t.target_class_ids, '[]'::jsonb)) = 0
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

grant execute on function public.get_student_writing_hub(text) to anon, authenticated;

-- 7. RPC SECURITY DEFINER: Giáo viên xem thử Student Writing Hub (không cần PIN)
create or replace function public.get_teacher_writing_hub_preview(p_student_id uuid)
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

  return public.get_student_writing_hub(v_student.pin_code);
end;
$$;

grant execute on function public.get_teacher_writing_hub_preview(uuid) to authenticated;

-- 8. RPC SECURITY DEFINER: Chi tiết 1 bài Writing cho Học sinh
create or replace function public.get_student_writing_task_detail(
  p_pin_code text,
  p_task_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_task record;
  v_sub record;
  v_tags jsonb;
begin
  select * into v_student
  from public.students
  where upper(trim(pin_code)) = upper(trim(p_pin_code))
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  select * into v_task
  from public.writing_tasks
  where id = p_task_id
    and teacher_id = v_student.teacher_id
  limit 1;

  if v_task is null then
    raise exception 'Không tìm thấy bài Writing hợp lệ.';
  end if;

  perform public.seed_default_writing_error_tags(v_student.teacher_id);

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
    'submission', case when v_sub is not null then to_jsonb(v_sub) else null end
  );
end;
$$;

grant execute on function public.get_student_writing_task_detail(text, uuid) to anon, authenticated;

-- 9. RPC SECURITY DEFINER: Nộp Bản 1 (Draft 1) kèm AI Telemetry
create or replace function public.submit_student_writing_draft1(
  p_pin_code text,
  p_task_id uuid,
  p_draft1_text text,
  p_draft1_word_count int,
  p_used_required_items jsonb default '[]'::jsonb,
  p_telemetry jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_task record;
  v_sub record;
begin
  select * into v_student
  from public.students
  where upper(trim(pin_code)) = upper(trim(p_pin_code))
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  select * into v_task
  from public.writing_tasks
  where id = p_task_id
    and teacher_id = v_student.teacher_id
    and status = 'published'
  limit 1;

  if v_task is null then
    raise exception 'Không tìm thấy bài Writing đang mở.';
  end if;

  insert into public.writing_submissions (
    task_id,
    student_id,
    workflow_status,
    draft1_text,
    draft1_word_count,
    draft1_submitted_at,
    used_required_items,
    draft1_telemetry,
    updated_at
  ) values (
    v_task.id,
    v_student.id,
    'submitted_pending',
    coalesce(p_draft1_text, ''),
    greatest(0, coalesce(p_draft1_word_count, 0)),
    now(),
    coalesce(p_used_required_items, '[]'::jsonb),
    coalesce(p_telemetry, '{}'::jsonb),
    now()
  )
  on conflict (task_id, student_id) do update
  set workflow_status = 'submitted_pending',
      draft1_text = excluded.draft1_text,
      draft1_word_count = excluded.draft1_word_count,
      draft1_submitted_at = now(),
      used_required_items = excluded.used_required_items,
      draft1_telemetry = excluded.draft1_telemetry,
      updated_at = now()
  returning * into v_sub;

  return to_jsonb(v_sub);
end;
$$;

grant execute on function public.submit_student_writing_draft1(
  text, uuid, text, int, jsonb, jsonb
) to anon, authenticated;

-- 10. RPC SECURITY DEFINER: Học sinh nộp Bản viết lại (Draft 2 / Sửa lỗi gắn cờ)
create or replace function public.submit_student_writing_rewrite(
  p_pin_code text,
  p_task_id uuid,
  p_draft2_text text,
  p_draft2_word_count int,
  p_flagged_sentence_fixes jsonb default null,
  p_telemetry jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_task record;
  v_sub record;
begin
  select * into v_student
  from public.students
  where upper(trim(pin_code)) = upper(trim(p_pin_code))
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  select * into v_task
  from public.writing_tasks
  where id = p_task_id
    and teacher_id = v_student.teacher_id
  limit 1;

  if v_task is null then
    raise exception 'Không tìm thấy bài Writing hợp lệ.';
  end if;

  update public.writing_submissions
  set workflow_status = 'submitted_pending',
      draft2_text = coalesce(p_draft2_text, ''),
      draft2_word_count = greatest(0, coalesce(p_draft2_word_count, 0)),
      flagged_sentence_fixes = p_flagged_sentence_fixes,
      draft2_telemetry = coalesce(p_telemetry, '{}'::jsonb),
      draft2_submitted_at = now(),
      updated_at = now()
  where task_id = v_task.id
    and student_id = v_student.id
  returning * into v_sub;

  if v_sub is null then
    raise exception 'Không tìm thấy bản nộp đầu (Draft 1) để viết lại.';
  end if;

  return to_jsonb(v_sub);
end;
$$;

grant execute on function public.submit_student_writing_rewrite(
  text, uuid, text, int, jsonb, jsonb
) to anon, authenticated;

-- 11. Cập nhật RPC reset_demo_student_history: xóa thêm writing_submissions của tài khoản Demo
create or replace function public.reset_demo_student_history(p_student_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_del_subs int := 0;
  v_del_err int := 0;
  v_del_games int := 0;
  v_del_reading int := 0;
  v_del_speed int := 0;
  v_del_writing int := 0;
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

  if coalesce(v_student.is_demo_account, false) = false then
    raise exception 'Chỉ được phép xóa sạch lịch sử đối với Tài khoản Học sinh Thử nghiệm (is_demo_account = true).';
  end if;

  delete from public.submissions where student_id = p_student_id;
  get diagnostics v_del_subs = row_count;

  delete from public.error_bank where student_id = p_student_id;
  get diagnostics v_del_err = row_count;

  delete from public.vocab_game_sessions where student_id = p_student_id;
  get diagnostics v_del_games = row_count;

  delete from public.reading_submissions where student_id = p_student_id;
  get diagnostics v_del_reading = row_count;

  delete from public.speed_reading_attempts where student_id = p_student_id;
  get diagnostics v_del_speed = row_count;

  delete from public.writing_submissions where student_id = p_student_id;
  get diagnostics v_del_writing = row_count;

  return jsonb_build_object(
    'deleted_submissions', v_del_subs,
    'deleted_error_bank', v_del_err,
    'deleted_games', v_del_games,
    'deleted_reading', v_del_reading,
    'deleted_speed_reading', v_del_speed,
    'deleted_writing', v_del_writing
  );
end;
$$;

grant execute on function public.reset_demo_student_history(uuid) to authenticated;

-- Làm mới PostgREST schema cache
notify pgrst, 'reload schema';
