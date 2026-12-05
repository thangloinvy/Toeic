-- =============================================================================
-- STAGE 5: SPEAKING & SHADOWING HUB (NON-DESTRUCTIVE MIGRATION)
-- Chỉ dùng CREATE TABLE IF NOT EXISTS / CREATE OR REPLACE FUNCTION
-- Không lưu Base64 hay Supabase Storage; chỉ lưu link GitHub Releases & link ngoài.
-- =============================================================================

-- 1. Bảng đề Speaking & Shadowing
create table if not exists public.speaking_tasks (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  track text not null default 'ielts' check (track in ('ielts', 'communication', 'thptqg', 'general')),
  task_mode text not null default 'ielts_part2' check (
    task_mode in ('ielts_part1', 'ielts_part2', 'ielts_part3', 'shadowing_drill', 'comm_roleplay', 'fluency_432')
  ),
  status text not null default 'published' check (status in ('draft', 'published', 'archived')),
  prompts jsonb not null default '{}'::jsonb,
  prep_seconds integer not null default 60,
  speaking_seconds integer not null default 120,
  model_audio_url text check (model_audio_url is null or model_audio_url !~* '^\s*data:'),
  reference_script text,
  external_practice_tool_url text check (external_practice_tool_url is null or external_practice_tool_url !~* '^\s*data:'),
  show_script_before_submit boolean not null default true,
  target_vocab_phrases jsonb not null default '[]'::jsonb,
  target_class_ids jsonb not null default '[]'::jsonb,
  assigned_student_ids jsonb not null default '[]'::jsonb,
  due_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_speaking_tasks_teacher_status
  on public.speaking_tasks(teacher_id, status, created_at desc);

-- 2. Bảng bài nộp Speaking & Chấm gắn mốc giây
create table if not exists public.speaking_submissions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.speaking_tasks(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  unique (task_id, student_id),
  workflow_status text not null default 'submitted_pending' check (
    workflow_status in ('not_started', 'submitted_pending', 'needs_redo', 'completed')
  ),
  attempts jsonb not null default '[]'::jsonb,
  latest_recording_url text check (latest_recording_url is null or latest_recording_url !~* '^\s*data:'),
  latest_submitted_at timestamptz,
  timestamp_notes jsonb not null default '[]'::jsonb,
  rubric_scores jsonb not null default '{}'::jsonb,
  teacher_overall_feedback text not null default '',
  model_answer_upgrade text,
  graded_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_speaking_submissions_task_student
  on public.speaking_submissions(task_id, student_id);

create index if not exists idx_speaking_submissions_student_updated
  on public.speaking_submissions(student_id, updated_at desc);

-- 3. RLS & Grants
alter table public.speaking_tasks enable row level security;
alter table public.speaking_submissions enable row level security;

grant select, insert, update, delete on
  public.speaking_tasks,
  public.speaking_submissions
to authenticated;

drop policy if exists "Teacher manages own speaking_tasks" on public.speaking_tasks;
create policy "Teacher manages own speaking_tasks"
  on public.speaking_tasks for all
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

drop policy if exists "Teacher manages own speaking_submissions" on public.speaking_submissions;
create policy "Teacher manages own speaking_submissions"
  on public.speaking_submissions for all
  to authenticated
  using (
    exists (
      select 1 from public.speaking_tasks t
      where t.id = speaking_submissions.task_id
        and t.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.speaking_tasks t
      where t.id = speaking_submissions.task_id
        and t.teacher_id = auth.uid()
    )
  );

-- 4. RPC SECURITY DEFINER: Lấy danh sách bài Speaking & trạng thái riêng của học sinh (xác thực qua PIN)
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
    'tasks', v_tasks
  );
end;
$$;

grant execute on function public.get_student_speaking_hub(text) to anon, authenticated;

-- 5. RPC SECURITY DEFINER: Giáo viên xem thử Student Speaking Hub (?mode=preview)
create or replace function public.get_teacher_speaking_hub_preview(p_student_id uuid)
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

  return public.get_student_speaking_hub(v_student.pin_code);
end;
$$;

grant execute on function public.get_teacher_speaking_hub_preview(uuid) to authenticated;

-- 6. RPC SECURITY DEFINER: Chi tiết 1 bài Speaking cho Học sinh
create or replace function public.get_student_speaking_task_detail(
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
begin
  select * into v_student
  from public.students
  where upper(trim(pin_code)) = upper(trim(p_pin_code))
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  select * into v_task
  from public.speaking_tasks
  where id = p_task_id
    and teacher_id = v_student.teacher_id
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
    'submission', case when v_sub is not null then to_jsonb(v_sub) else null end
  );
end;
$$;

grant execute on function public.get_student_speaking_task_detail(text, uuid) to anon, authenticated;

-- 7. RPC SECURITY DEFINER: Học sinh tự nộp link ghi âm / kết quả web ngoài (chặn tuyệt đối Base64)
create or replace function public.submit_student_speaking_link(
  p_pin_code text,
  p_task_id uuid,
  p_recording_url text,
  p_source_type text default 'direct_audio_url',
  p_external_score_pct numeric default null,
  p_result_screenshot_url text default null,
  p_student_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_task record;
  v_existing record;
  v_clean_url text;
  v_clean_ss text;
  v_source text;
  v_attempts jsonb;
  v_next_num int;
  v_new_attempt jsonb;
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
  from public.speaking_tasks
  where id = p_task_id
    and teacher_id = v_student.teacher_id
  limit 1;

  if v_task is null then
    raise exception 'Không tìm thấy bài Speaking hợp lệ.';
  end if;

  v_clean_url := trim(coalesce(p_recording_url, ''));
  if v_clean_url = '' then
    raise exception 'Vui lòng dán đường dẫn link ghi âm hoặc kết quả bài nói.';
  end if;

  if v_clean_url ~* '^\s*data:' then
    raise exception 'Không được phép lưu dữ liệu audio/video dạng Base64. Hãy dán đường dẫn URL ngoài (https://...).';
  end if;

  if v_clean_url !~* '^https?://' then
    raise exception 'Link ghi âm phải bắt đầu bằng https:// hoặc http://.';
  end if;

  v_clean_ss := nullif(trim(coalesce(p_result_screenshot_url, '')), '');
  if v_clean_ss is not null then
    if v_clean_ss ~* '^\s*data:' then
      raise exception 'Không được phép lưu ảnh Base64 vào cơ sở dữ liệu.';
    end if;
    if v_clean_ss !~* '^https?://' then
      raise exception 'Link ảnh kết quả phải bắt đầu bằng https:// hoặc http://.';
    end if;
  end if;

  v_source := coalesce(nullif(trim(p_source_type), ''), 'direct_audio_url');
  if v_source not in ('github_release', 'vocaroo', 'google_drive', 'external_shadowing_web', 'direct_audio_url') then
    v_source := 'direct_audio_url';
  end if;

  select * into v_existing
  from public.speaking_submissions
  where task_id = v_task.id
    and student_id = v_student.id
  limit 1;

  v_attempts := coalesce(v_existing.attempts, '[]'::jsonb);
  v_next_num := jsonb_array_length(v_attempts) + 1;

  v_new_attempt := jsonb_build_object(
    'attempt_number', v_next_num,
    'submitted_at', now(),
    'submitted_by', 'student',
    'recording_url', v_clean_url,
    'source_type', v_source,
    'external_score_pct', p_external_score_pct,
    'result_screenshot_url', v_clean_ss,
    'student_note', nullif(trim(coalesce(p_student_note, '')), '')
  );

  v_attempts := v_attempts || jsonb_build_array(v_new_attempt);

  insert into public.speaking_submissions (
    task_id,
    student_id,
    workflow_status,
    attempts,
    latest_recording_url,
    latest_submitted_at,
    updated_at
  ) values (
    v_task.id,
    v_student.id,
    'submitted_pending',
    v_attempts,
    v_clean_url,
    now(),
    now()
  )
  on conflict (task_id, student_id) do update
  set workflow_status = 'submitted_pending',
      attempts = excluded.attempts,
      latest_recording_url = excluded.latest_recording_url,
      latest_submitted_at = excluded.latest_submitted_at,
      updated_at = now()
  returning * into v_sub;

  return to_jsonb(v_sub);
end;
$$;

grant execute on function public.submit_student_speaking_link(
  text, uuid, text, text, numeric, text, text
) to anon, authenticated;

-- 8. Cập nhật RPC reset_demo_student_history: xóa thêm speaking_submissions của tài khoản Demo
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
  v_del_speaking int := 0;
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

  delete from public.speaking_submissions where student_id = p_student_id;
  get diagnostics v_del_speaking = row_count;

  return jsonb_build_object(
    'deleted_submissions', v_del_subs,
    'deleted_error_bank', v_del_err,
    'deleted_games', v_del_games,
    'deleted_reading', v_del_reading,
    'deleted_speed_reading', v_del_speed,
    'deleted_writing', v_del_writing,
    'deleted_speaking', v_del_speaking
  );
end;
$$;

grant execute on function public.reset_demo_student_history(uuid) to authenticated;

-- Làm mới PostgREST schema cache
notify pgrst, 'reload schema';
