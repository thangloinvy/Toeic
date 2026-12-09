-- ============================================================================
-- TOEIC 1-1 CBT Coach — Supabase PostgreSQL Schema, RLS Policies & Student RPCs
-- Chạy toàn bộ file này trong Supabase SQL Editor để khởi tạo CSDL.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Bảng học sinh
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  pin_code varchar(8) not null,
  current_listening integer not null default 300 check (current_listening between 5 and 495),
  current_reading integer not null default 160 check (current_reading between 5 and 495),
  target_score integer not null default 600 check (target_score between 10 and 990),
  created_at timestamptz not null default now()
);

-- 2. Bảng mốc điểm tiến độ (tùy chọn bổ sung cho Biểu đồ tiến độ dài hạn)
create table if not exists public.score_checkpoints (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  label text not null,
  listening integer not null check (listening between 5 and 495),
  reading integer not null check (reading between 5 and 495),
  recorded_at date not null default current_date,
  note text,
  created_at timestamptz not null default now()
);

-- 2b. Bảng Thư mục quản lý bài tập (hỗ trợ thư mục con 2 cấp)
create table if not exists public.assignment_folders (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  parent_id uuid references public.assignment_folders(id) on delete cascade,
  color text not null default 'blue',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- 3. Bảng bài tập / đề thi gửi link
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid references public.students(id) on delete set null,
  folder_id uuid references public.assignment_folders(id) on delete set null,
  code text not null unique,
  title text not null,
  type text not null check (type in ('micro_homework', 'mini_test', 'full_test', 'weakness_drill')),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  time_limit_minutes integer not null default 15 check (time_limit_minutes > 0),
  show_result_immediately boolean not null default true,
  max_audio_replays integer,
  pre_read_seconds integer,
  created_at timestamptz not null default now()
);

alter table public.assignments add column if not exists max_audio_replays integer;
alter table public.assignments add column if not exists folder_id uuid references public.assignment_folders(id) on delete set null;
alter table public.assignments add column if not exists pre_read_seconds integer;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'assignments' and column_name = 'status'
  ) then
    alter table public.assignments
      add column status text not null default 'published'
      check (status in ('draft', 'published', 'archived'));
    alter table public.assignments alter column status set default 'draft';
  end if;
end $$;

-- 4. Bảng câu hỏi thuộc bài tập
create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  order_index integer not null default 1,
  part integer not null check (part between 1 and 7),
  group_id text,
  source_label text not null default 'ETS',
  passage_text text,
  audio_url text,
  question_text text not null,
  options jsonb not null, -- { "A": "...", "B": "...", "C": "...", "D": "..." }
  correct_option varchar(1) not null check (correct_option in ('A', 'B', 'C', 'D')),
  explanation text not null default '',
  evidence_sentence text,
  chunk_highlights jsonb not null default '[]'::jsonb
);

alter table public.questions add column if not exists group_id text;
alter table public.questions add column if not exists chunk_highlights jsonb not null default '[]'::jsonb;

-- 5. Bảng bài nộp của học sinh
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  started_at timestamptz not null default now(),
  submitted_at timestamptz not null default now(),
  total_seconds integer not null default 0,
  score_correct integer not null default 0,
  score_total integer not null default 0,
  tab_switch_count integer not null default 0,
  time_log_by_part jsonb not null default '{}'::jsonb, -- {"part5": 180, "part6": 90, ...}
  status text not null default 'submitted' check (status in ('submitted', 'reviewed'))
);

-- 6. Bảng chi tiết từng câu trả lời & telemetry hành vi
create table if not exists public.submission_answers (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  selected_option varchar(1),
  initial_option varchar(1),
  is_correct boolean not null default false,
  is_lucky_guess boolean not null default false,
  time_spent_seconds integer not null default 0,
  answer_change_count integer not null default 0,
  audio_replay_count integer not null default 0
);

-- 7. Bảng Kho Câu yếu (Error Bank)
create table if not exists public.error_bank (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  question_id uuid references public.questions(id) on delete set null,
  source_label text not null,
  part integer not null check (part between 1 and 7),
  question_text text not null default '',
  passage_text text,
  options jsonb not null default '{"A":"","B":"","C":"","D":""}'::jsonb,
  correct_option varchar(1) not null default 'A',
  selected_option varchar(1),
  explanation text not null default '',
  evidence_sentence text,
  error_tags text[] not null default '{}',
  teacher_note text not null default '',
  status text not null default 'new' check (status in ('new', 'reviewing', 'mastered')),
  consecutive_correct_count integer not null default 0,
  visual_chunks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- 8. Bảng Flashcard Từ đa nghĩa & Collocations (SRS)
create table if not exists public.vocab_cards (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  word text not null,
  part_of_speech text not null default '',
  common_trap_meaning text not null,
  toeic_meaning text not null,
  example_sentence text not null,
  media_url text,
  media_type text check (media_type in ('image', 'gif', 'video')),
  source_label text not null default 'ETS',
  cohort text not null default 'recent' check (cohort in ('recent', 'older')),
  next_review_at timestamptz not null default now(),
  mastery_level integer not null default 1 check (mastery_level between 0 and 5),
  created_at timestamptz not null default now()
);

alter table public.vocab_cards add column if not exists part_of_speech text not null default '';
alter table public.vocab_cards add column if not exists media_url text;
alter table public.vocab_cards add column if not exists media_type text check (media_type in ('image', 'gif', 'video'));

do $$
begin
  alter table public.vocab_cards drop constraint if exists vocab_cards_mastery_level_check;
  alter table public.vocab_cards add constraint vocab_cards_mastery_level_check check (mastery_level between 0 and 5);
exception when others then
  null;
end $$;

-- Indexes
create index if not exists idx_assignments_code on public.assignments(code);
create index if not exists idx_questions_assignment on public.questions(assignment_id, order_index);
create index if not exists idx_submissions_assignment on public.submissions(assignment_id, submitted_at desc);
create index if not exists idx_error_bank_student on public.error_bank(student_id, status);
create index if not exists idx_vocab_cards_student on public.vocab_cards(student_id, next_review_at);

-- ============================================================================
-- Row Level Security (RLS)
-- Giáo viên (authenticated) sở hữu dữ liệu qua teacher_id = auth.uid().
-- Học sinh (anon) KHÔNG đọc trực tiếp các bảng đáp án mà đi qua RPC bên dưới.
-- ============================================================================

alter table public.students enable row level security;
alter table public.score_checkpoints enable row level security;
alter table public.assignment_folders enable row level security;
alter table public.assignments enable row level security;
alter table public.questions enable row level security;
alter table public.submissions enable row level security;
alter table public.submission_answers enable row level security;
alter table public.error_bank enable row level security;
alter table public.vocab_cards enable row level security;

-- Cấp quyền thao tác bảng cho role authenticated (RLS vẫn lọc chặt theo teacher_id = auth.uid())
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on
  public.students,
  public.score_checkpoints,
  public.assignment_folders,
  public.assignments,
  public.questions,
  public.submissions,
  public.submission_answers,
  public.error_bank,
  public.vocab_cards
to authenticated;

drop policy if exists "Teacher manages own students" on public.students;
create policy "Teacher manages own students"
  on public.students for all
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

drop policy if exists "Teacher manages own checkpoints" on public.score_checkpoints;
create policy "Teacher manages own checkpoints"
  on public.score_checkpoints for all
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

drop policy if exists "Teacher manages own assignments" on public.assignments;
create policy "Teacher manages own assignments"
  on public.assignments for all
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

drop policy if exists "Teacher manages own assignment folders" on public.assignment_folders;
create policy "Teacher manages own assignment folders"
  on public.assignment_folders for all
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

drop policy if exists "Teacher manages questions of own assignments" on public.questions;
create policy "Teacher manages questions of own assignments"
  on public.questions for all
  to authenticated
  using (
    exists (
      select 1 from public.assignments a
      where a.id = questions.assignment_id and a.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.assignments a
      where a.id = questions.assignment_id and a.teacher_id = auth.uid()
    )
  );

drop policy if exists "Teacher views and updates submissions of own assignments" on public.submissions;
create policy "Teacher views and updates submissions of own assignments"
  on public.submissions for all
  to authenticated
  using (
    exists (
      select 1 from public.assignments a
      where a.id = submissions.assignment_id and a.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.assignments a
      where a.id = submissions.assignment_id and a.teacher_id = auth.uid()
    )
  );

drop policy if exists "Teacher views submission answers of own assignments" on public.submission_answers;
create policy "Teacher views submission answers of own assignments"
  on public.submission_answers for all
  to authenticated
  using (
    exists (
      select 1 from public.submissions s
      join public.assignments a on a.id = s.assignment_id
      where s.id = submission_answers.submission_id and a.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.submissions s
      join public.assignments a on a.id = s.assignment_id
      where s.id = submission_answers.submission_id and a.teacher_id = auth.uid()
    )
  );

drop policy if exists "Teacher manages own error_bank" on public.error_bank;
create policy "Teacher manages own error_bank"
  on public.error_bank for all
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

drop policy if exists "Teacher manages own vocab_cards" on public.vocab_cards;
create policy "Teacher manages own vocab_cards"
  on public.vocab_cards for all
  to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

-- ============================================================================
-- Student Portal Secure RPCs (anon-accessible without exposing answers/PINs)
-- ============================================================================

-- 1) Lấy thông tin hiển thị ban đầu của đề theo code
create or replace function public.get_assignment_public_info(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assign record;
  v_q_count int;
begin
  select a.id, a.code, a.title, a.type, coalesce(a.status, 'published') as status,
         a.time_limit_minutes, a.show_result_immediately,
         s.name as student_name
  into v_assign
  from public.assignments a
  left join public.students s on s.id = a.student_id
  where lower(a.code) = lower(trim(p_code))
  limit 1;

  if v_assign is null then
    return null;
  end if;

  select count(*) into v_q_count from public.questions where assignment_id = v_assign.id;

  return jsonb_build_object(
    'id', v_assign.id,
    'code', v_assign.code,
    'title', v_assign.title,
    'type', v_assign.type,
    'status', v_assign.status,
    'time_limit_minutes', v_assign.time_limit_minutes,
    'show_result_immediately', v_assign.show_result_immediately,
    'student_name', v_assign.student_name,
    'question_count', v_q_count
  );
end;
$$;

-- 2) Xác thực PIN 4 số của học sinh và trả về danh sách câu hỏi (ẩn đáp án đúng)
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

  if v_assign.student_id is not null then
    select * into v_student
    from public.students
    where id = v_assign.student_id and pin_code = trim(p_pin)
    limit 1;
  else
    select * into v_student
    from public.students
    where teacher_id = v_assign.teacher_id and pin_code = trim(p_pin)
    limit 1;
  end if;

  if v_student is null then
    raise exception 'Mã PIN 4 số không chính xác.';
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

-- 3) Nộp bài thi: chấm điểm trên server, lưu telemetry & tự động đồng bộ error_bank
-- 12.0 Bổ sung cột audio_script cho bảng questions và diagnostic_evidence cho bảng error_bank
alter table public.questions
  add column if not exists audio_script text;

alter table public.error_bank
  add column if not exists diagnostic_evidence jsonb default null;

create or replace function public.submit_student_exam(
  p_code text,
  p_pin text,
  p_started_at timestamptz,
  p_total_seconds integer,
  p_tab_switch_count integer,
  p_time_log_by_part jsonb,
  p_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assign record;
  v_student record;
  v_submission_id uuid;
  v_q record;
  v_ans jsonb;
  v_selected text;
  v_initial text;
  v_is_correct boolean;
  v_is_lucky boolean;
  v_time_spent int;
  v_changes int;
  v_replays int;
  v_score_correct int := 0;
  v_score_total int := 0;
  v_existing_err record;
  v_review_items jsonb := '[]'::jsonb;
begin
  select * into v_assign
  from public.assignments
  where lower(code) = lower(trim(p_code))
  limit 1;

  if v_assign is null then
    raise exception 'Không tìm thấy bài tập.';
  end if;

  if v_assign.student_id is not null then
    select * into v_student
    from public.students
    where id = v_assign.student_id and pin_code = trim(p_pin)
    limit 1;
  else
    select * into v_student
    from public.students
    where teacher_id = v_assign.teacher_id and pin_code = trim(p_pin)
    limit 1;
  end if;

  if v_student is null then
    raise exception 'Mã PIN không hợp lệ.';
  end if;

  insert into public.submissions (
    assignment_id, student_id, started_at, submitted_at,
    total_seconds, score_correct, score_total, tab_switch_count,
    time_log_by_part, status
  )
  values (
    v_assign.id, v_student.id, coalesce(p_started_at, now()), now(),
    greatest(0, p_total_seconds), 0, 0, greatest(0, p_tab_switch_count),
    coalesce(p_time_log_by_part, '{}'::jsonb), 'submitted'
  )
  returning id into v_submission_id;

  for v_q in
    select * from public.questions where assignment_id = v_assign.id order by order_index asc
  loop
    v_score_total := v_score_total + 1;

    select elem into v_ans
    from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) elem
    where (elem->>'question_id')::uuid = v_q.id
    limit 1;

    v_selected := nullif(trim(coalesce(v_ans->>'selected_option', '')), '');
    v_initial := nullif(trim(coalesce(v_ans->>'initial_option', '')), '');
    v_is_lucky := coalesce((v_ans->>'is_lucky_guess')::boolean, false);
    v_time_spent := greatest(0, coalesce((v_ans->>'time_spent_seconds')::int, 0));
    v_changes := greatest(0, coalesce((v_ans->>'answer_change_count')::int, 0));
    v_replays := greatest(0, coalesce((v_ans->>'audio_replay_count')::int, 0));

    v_is_correct := (v_selected is not null and v_selected = v_q.correct_option);
    if v_is_correct then
      v_score_correct := v_score_correct + 1;
    end if;

    insert into public.submission_answers (
      submission_id, question_id, selected_option, initial_option,
      is_correct, is_lucky_guess, time_spent_seconds,
      answer_change_count, audio_replay_count
    ) values (
      v_submission_id, v_q.id, v_selected, v_initial,
      v_is_correct, v_is_lucky, v_time_spent,
      v_changes, v_replays
    );

    -- Tự động đồng bộ vào error_bank nếu làm sai hoặc tích khoanh đại
    select * into v_existing_err
    from public.error_bank
    where student_id = v_student.id and source_label = v_q.source_label
    limit 1;

    if (not v_is_correct) or v_is_lucky then
      if v_existing_err is null then
        insert into public.error_bank (
          teacher_id, student_id, question_id, source_label, part,
          question_text, passage_text, options, correct_option, selected_option,
          explanation, evidence_sentence, error_tags, teacher_note,
          status, consecutive_correct_count
        ) values (
          v_assign.teacher_id, v_student.id, v_q.id, v_q.source_label, v_q.part,
          v_q.question_text, v_q.passage_text, v_q.options, v_q.correct_option, v_selected,
          v_q.explanation, v_q.evidence_sentence, '{}',
          case when v_is_lucky and v_is_correct then 'Học sinh tự tích Khoanh đại — chờ giáo viên gắn nhãn.' else '' end,
          'new', 0
        );
      else
        update public.error_bank
        set consecutive_correct_count = 0,
            selected_option = v_selected,
            status = case when status = 'mastered' then 'reviewing' else status end
        where id = v_existing_err.id;
      end if;
    elsif v_existing_err is not null then
      -- Đúng chắc chắn (không khoanh đại): tăng chuỗi liên tiếp
      update public.error_bank
      set consecutive_correct_count = consecutive_correct_count + 1,
          status = case
            when consecutive_correct_count + 1 >= 2 then 'mastered'
            else 'reviewing'
          end
      where id = v_existing_err.id;
    end if;

    if v_assign.show_result_immediately then
      v_review_items := v_review_items || jsonb_build_object(
        'question_id', v_q.id,
        'order_index', v_q.order_index,
        'part', v_q.part,
        'group_id', v_q.group_id,
        'source_label', v_q.source_label,
        'audio_url', v_q.audio_url,
        'audio_script', v_q.audio_script,
        'passage_text', v_q.passage_text,
        'question_text', v_q.question_text,
        'options', v_q.options,
        'selected_option', v_selected,
        'correct_option', v_q.correct_option,
        'is_correct', v_is_correct,
        'is_lucky_guess', v_is_lucky,
        'explanation', v_q.explanation,
        'evidence_sentence', v_q.evidence_sentence,
        'primary_tag', case when (not v_is_correct) or (v_selected is null) or v_is_lucky then v_primary_tag else null end,
        'auto_tag_reason', case when (not v_is_correct) or (v_selected is null) or v_is_lucky then v_reason else null end,
        'diagnostic_evidence', case when (not v_is_correct) or (v_selected is null) or v_is_lucky then v_diagnostic_evidence else null end
      );
    end if;
  end loop;

  update public.submissions
  set score_correct = v_score_correct,
      score_total = v_score_total
  where id = v_submission_id;

  return jsonb_build_object(
    'submission_id', v_submission_id,
    'assignment_title', v_assign.title,
    'student_name', v_student.name,
    'score_correct', v_score_correct,
    'score_total', v_score_total,
    'total_seconds', p_total_seconds,
    'show_result_immediately', v_assign.show_result_immediately,
    'review_items', v_review_items
  );
end;
$$;

grant execute on function public.get_assignment_public_info(text) to anon, authenticated;
grant execute on function public.start_student_exam(text, text) to anon, authenticated;
grant execute on function public.submit_student_exam(text, text, timestamptz, integer, integer, jsonb, jsonb) to anon, authenticated;

-- 4) Chế độ Kiểm tra thử cho Giáo viên (bỏ qua PIN, trả kèm đáp án đúng & giải thích)
create or replace function public.start_teacher_preview(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assign record;
  v_questions jsonb;
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập tài khoản Giáo viên để kiểm tra thử.';
  end if;

  select * into v_assign
  from public.assignments
  where lower(code) = lower(trim(p_code))
    and teacher_id = auth.uid()
  limit 1;

  if v_assign is null then
    raise exception 'Không tìm thấy bài tập "%" thuộc tài khoản giáo viên.', p_code;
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
      'correct_option', q.correct_option,
      'explanation', q.explanation,
      'evidence_sentence', q.evidence_sentence,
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
      'status', coalesce(v_assign.status, 'draft'),
      'time_limit_minutes', v_assign.time_limit_minutes,
      'show_result_immediately', v_assign.show_result_immediately,
      'max_audio_replays', v_assign.max_audio_replays,
      'pre_read_seconds', v_assign.pre_read_seconds
    ),
    'student', jsonb_build_object(
      'id', 'preview-teacher',
      'name', 'Giáo viên (Kiểm tra thử)'
    ),
    'questions', v_questions
  );
end;
$$;

-- 5) Dọn sạch toàn bộ dữ liệu làm bài thử nghiệm của 1 bài tập (1 transaction)
create or replace function public.reset_assignment_data(p_assignment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assign record;
  v_deleted_errors int := 0;
  v_deleted_subs int := 0;
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  select id, teacher_id into v_assign
  from public.assignments
  where id = p_assignment_id and teacher_id = auth.uid()
  limit 1;

  if v_assign is null then
    raise exception 'Không tìm thấy bài tập hoặc bạn không có quyền thao tác.';
  end if;

  delete from public.error_bank
  where question_id in (
    select id from public.questions where assignment_id = p_assignment_id
  );
  get diagnostics v_deleted_errors = row_count;

  delete from public.submission_answers
  where submission_id in (
    select id from public.submissions where assignment_id = p_assignment_id
  );

  delete from public.submissions
  where assignment_id = p_assignment_id;
  get diagnostics v_deleted_subs = row_count;

  return jsonb_build_object(
    'deleted_submissions', v_deleted_subs,
    'deleted_error_bank', v_deleted_errors
  );
end;
$$;

-- 6) Xóa lẻ 1 bài nộp (lượt làm nháp/thử nghiệm)
create or replace function public.delete_single_submission(p_submission_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub record;
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  select s.id into v_sub
  from public.submissions s
  join public.assignments a on a.id = s.assignment_id
  where s.id = p_submission_id and a.teacher_id = auth.uid()
  limit 1;

  if v_sub is null then
    raise exception 'Không tìm thấy bài nộp hoặc bạn không có quyền xóa.';
  end if;

  delete from public.submission_answers where submission_id = p_submission_id;
  delete from public.submissions where id = p_submission_id;

  return true;
end;
$$;

grant execute on function public.start_teacher_preview(text) to authenticated;
grant execute on function public.reset_assignment_data(uuid) to authenticated;
grant execute on function public.delete_single_submission(uuid) to authenticated;

-- 7) Cổng Học Từ Vựng SRS cho Học sinh (đăng nhập bằng PIN 4 số)
create or replace function public.get_student_vocab_deck(p_pin text, p_student_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_cards jsonb;
begin
  if p_student_id is not null then
    select * into v_student
    from public.students
    where id = p_student_id and pin_code = trim(p_pin)
    limit 1;
  else
    select * into v_student
    from public.students
    where pin_code = trim(p_pin)
    order by created_at asc
    limit 1;
  end if;

  if v_student is null then
    raise exception 'Mã PIN 4 số không chính xác.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'student_id', c.student_id,
      'word', c.word,
      'part_of_speech', coalesce(c.part_of_speech, ''),
      'common_trap_meaning', c.common_trap_meaning,
      'toeic_meaning', c.toeic_meaning,
      'example_sentence', c.example_sentence,
      'media_url', c.media_url,
      'media_type', c.media_type,
      'source_label', c.source_label,
      'cohort', c.cohort,
      'next_review_at', c.next_review_at,
      'mastery_level', c.mastery_level,
      'created_at', c.created_at
    ) order by c.next_review_at asc
  ), '[]'::jsonb)
  into v_cards
  from public.vocab_cards c
  where c.student_id = v_student.id;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name
    ),
    'cards', v_cards
  );
end;
$$;

create or replace function public.grade_student_vocab_card(
  p_card_id uuid,
  p_pin text,
  p_mastery_level integer,
  p_next_review_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_card record;
begin
  select c.* into v_card
  from public.vocab_cards c
  join public.students s on s.id = c.student_id
  where c.id = p_card_id and s.pin_code = trim(p_pin)
  limit 1;

  if v_card is null then
    raise exception 'Không tìm thấy thẻ từ hoặc mã PIN không hợp lệ.';
  end if;

  update public.vocab_cards
  set mastery_level = greatest(0, least(5, p_mastery_level)),
      next_review_at = p_next_review_at
  where id = p_card_id
  returning * into v_card;

  return to_jsonb(v_card);
end;
$$;

grant execute on function public.get_student_vocab_deck(text, uuid) to anon, authenticated;
grant execute on function public.grade_student_vocab_card(uuid, text, integer, timestamptz) to anon, authenticated;

-- 8) Chế độ Xem thử SRS cho Giáo viên (bỏ qua PIN)
create or replace function public.get_teacher_vocab_preview(p_student_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_cards jsonb;
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  if p_student_id is not null then
    select * into v_student
    from public.students
    where id = p_student_id and teacher_id = auth.uid()
    limit 1;
  else
    select * into v_student
    from public.students
    where teacher_id = auth.uid()
    order by created_at asc
    limit 1;
  end if;

  if v_student is null then
    raise exception 'Không tìm thấy hồ sơ học sinh.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'student_id', c.student_id,
      'word', c.word,
      'part_of_speech', coalesce(c.part_of_speech, ''),
      'common_trap_meaning', c.common_trap_meaning,
      'toeic_meaning', c.toeic_meaning,
      'example_sentence', c.example_sentence,
      'media_url', c.media_url,
      'media_type', c.media_type,
      'source_label', c.source_label,
      'cohort', c.cohort,
      'next_review_at', c.next_review_at,
      'mastery_level', c.mastery_level,
      'created_at', c.created_at
    ) order by c.next_review_at asc
  ), '[]'::jsonb)
  into v_cards
  from public.vocab_cards c
  where c.student_id = v_student.id;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name
    ),
    'cards', v_cards
  );
end;
$$;

grant execute on function public.get_teacher_vocab_preview(uuid) to authenticated;

-- 9) Bảng lịch sử chơi game từ vựng (Vocab Arcade) & Cổng tự học Học sinh (/student)
create table if not exists public.vocab_game_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  game_type text not null check (game_type in ('word_search', 'match', 'gravity')),
  score int not null default 0,
  duration_seconds int not null default 0,
  accuracy numeric(5,2),
  missed_words jsonb default '[]'::jsonb,
  played_at timestamptz not null default now()
);

create index if not exists idx_vocab_game_sessions_student_played
  on public.vocab_game_sessions(student_id, played_at desc);

alter table public.vocab_game_sessions enable row level security;

grant select, insert, update, delete on public.vocab_game_sessions to authenticated;

drop policy if exists "Teacher views and manages vocab game sessions of own students" on public.vocab_game_sessions;
create policy "Teacher views and manages vocab game sessions of own students"
  on public.vocab_game_sessions for all
  to authenticated
  using (
    exists (
      select 1 from public.students s
      where s.id = vocab_game_sessions.student_id and s.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.students s
      where s.id = vocab_game_sessions.student_id and s.teacher_id = auth.uid()
    )
  );

create or replace function public.login_student_hub(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_assignments jsonb;
  v_cards jsonb;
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

  select coalesce(jsonb_agg(row_data order by created_at desc), '[]'::jsonb)
  into v_assignments
  from (
    select
      a.created_at,
      jsonb_build_object(
        'id', a.id,
        'code', a.code,
        'title', a.title,
        'type', a.type,
        'status', coalesce(a.status, 'published'),
        'time_limit_minutes', a.time_limit_minutes,
        'show_result_immediately', a.show_result_immediately,
        'created_at', a.created_at,
        'question_count', (
          select count(*)::int from public.questions q where q.assignment_id = a.id
        ),
        'latest_submission', (
          select jsonb_build_object(
            'id', s.id,
            'score_correct', s.score_correct,
            'score_total', s.score_total,
            'total_seconds', s.total_seconds,
            'submitted_at', s.submitted_at,
            'status', s.status
          )
          from public.submissions s
          where s.assignment_id = a.id and s.student_id = v_student.id
          order by s.submitted_at desc
          limit 1
        )
      ) as row_data
    from public.assignments a
    where coalesce(a.status, 'published') = 'published'
      and (
        a.student_id = v_student.id
        or (a.student_id is null and a.teacher_id = v_student.teacher_id)
      )
  ) sub_assign;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'student_id', c.student_id,
      'word', c.word,
      'part_of_speech', coalesce(c.part_of_speech, ''),
      'common_trap_meaning', c.common_trap_meaning,
      'toeic_meaning', c.toeic_meaning,
      'example_sentence', c.example_sentence,
      'media_url', c.media_url,
      'media_type', c.media_type,
      'source_label', c.source_label,
      'cohort', c.cohort,
      'next_review_at', c.next_review_at,
      'mastery_level', c.mastery_level,
      'created_at', c.created_at
    ) order by c.next_review_at asc
  ), '[]'::jsonb)
  into v_cards
  from public.vocab_cards c
  where c.student_id = v_student.id;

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
      'target_score', v_student.target_score
    ),
    'assignments', v_assignments,
    'vocab_cards', v_cards,
    'recent_game_sessions', v_game_sessions
  );
end;
$$;

create or replace function public.save_vocab_game_session(
  p_pin text,
  p_game_type text,
  p_score int,
  p_duration_seconds int,
  p_accuracy numeric default null,
  p_missed_words jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_session public.vocab_game_sessions;
begin
  if p_pin is null or trim(p_pin) = '' then
    raise exception 'Mã PIN không hợp lệ.';
  end if;

  if p_game_type not in ('word_search', 'match', 'gravity') then
    raise exception 'Loại trò chơi không hợp lệ.';
  end if;

  select * into v_student
  from public.students
  where trim(upper(pin_code)) = trim(upper(p_pin))
  order by created_at asc
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không chính xác.';
  end if;

  insert into public.vocab_game_sessions (
    student_id,
    game_type,
    score,
    duration_seconds,
    accuracy,
    missed_words
  )
  values (
    v_student.id,
    p_game_type,
    greatest(0, coalesce(p_score, 0)),
    greatest(0, coalesce(p_duration_seconds, 0)),
    p_accuracy,
    coalesce(p_missed_words, '[]'::jsonb)
  )
  returning * into v_session;

  return jsonb_build_object(
    'id', v_session.id,
    'student_id', v_session.student_id,
    'game_type', v_session.game_type,
    'score', v_session.score,
    'duration_seconds', v_session.duration_seconds,
    'accuracy', v_session.accuracy,
    'missed_words', coalesce(v_session.missed_words, '[]'::jsonb),
    'played_at', v_session.played_at
  );
end;
$$;

create or replace function public.get_teacher_student_hub_preview(p_student_id uuid default null)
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

  if p_student_id is not null then
    select * into v_student
    from public.students
    where id = p_student_id and teacher_id = auth.uid()
    limit 1;
  else
    select * into v_student
    from public.students
    where teacher_id = auth.uid()
    order by created_at asc
    limit 1;
  end if;

  if v_student is null then
    raise exception 'Không tìm thấy hồ sơ học sinh.';
  end if;

  return public.login_student_hub(v_student.pin_code);
end;
$$;

grant execute on function public.login_student_hub(text) to anon, authenticated;
grant execute on function public.save_vocab_game_session(text, text, int, int, numeric, jsonb) to anon, authenticated;
grant execute on function public.get_teacher_student_hub_preview(uuid) to authenticated;

-- ============================================================================
-- 10) PHÂN HỆ EXTENSIVE READING (ĐỌC MỞ RỘNG — ELLIS ISLAND & TỦ SÁCH ĐỌC HIỂU)
-- ============================================================================

create table if not exists public.reading_books (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  level text,
  description text,
  cover_url text,
  status text not null default 'draft' check (status in ('draft', 'published')),
  show_answers_after_submit boolean not null default true,
  assigned_student_ids jsonb default '[]'::jsonb,
  created_at timestamptz default now()
);

create table if not exists public.reading_sections (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.reading_books(id) on delete cascade,
  category text not null check (
    category in ('pre_reading', 'chapter_check', 'vocabulary', 'language', 'discussion', 'project')
  ),
  title text not null,
  sort_order int not null default 0,
  is_unlocked boolean not null default true
);

create index if not exists idx_reading_sections_book_sort
  on public.reading_sections(book_id, sort_order asc);

create table if not exists public.reading_activities (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.reading_sections(id) on delete cascade,
  sort_order int not null default 0,
  title text,
  instruction text not null,
  activity_type text not null check (
    activity_type in (
      'multi_select',
      'true_false',
      'fill_word_bank',
      'ordering',
      'matching',
      'inline_choice',
      'text_highlight',
      'short_answer',
      'writing_project'
    )
  ),
  grading_mode text not null default 'auto' check (
    grading_mode in ('auto', 'teacher_review', 'opinion_only')
  ),
  payload jsonb not null,
  answer_key jsonb
);

create index if not exists idx_reading_activities_section_sort
  on public.reading_activities(section_id, sort_order asc);

create table if not exists public.reading_submissions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  book_id uuid not null references public.reading_books(id) on delete cascade,
  section_id uuid not null references public.reading_sections(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  auto_score int default 0,
  auto_total int default 0,
  status text not null default 'in_progress' check (
    status in ('in_progress', 'submitted', 'reviewed')
  ),
  time_spent_seconds int default 0,
  teacher_feedback text,
  teacher_item_notes jsonb default '{}'::jsonb,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  updated_at timestamptz default now(),
  unique (student_id, section_id)
);

create index if not exists idx_reading_submissions_book_student
  on public.reading_submissions(book_id, student_id);

alter table public.reading_books enable row level security;
alter table public.reading_sections enable row level security;
alter table public.reading_activities enable row level security;
alter table public.reading_submissions enable row level security;

grant select, insert, update, delete on
  public.reading_books,
  public.reading_sections,
  public.reading_activities,
  public.reading_submissions
to authenticated;

drop policy if exists "Teacher manages own reading books" on public.reading_books;
create policy "Teacher manages own reading books"
  on public.reading_books for all
  to authenticated
  using (teacher_id is null or teacher_id = auth.uid())
  with check (teacher_id is null or teacher_id = auth.uid());

drop policy if exists "Teacher manages sections of own reading books" on public.reading_sections;
create policy "Teacher manages sections of own reading books"
  on public.reading_sections for all
  to authenticated
  using (
    exists (
      select 1 from public.reading_books b
      where b.id = reading_sections.book_id
        and (b.teacher_id is null or b.teacher_id = auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.reading_books b
      where b.id = reading_sections.book_id
        and (b.teacher_id is null or b.teacher_id = auth.uid())
    )
  );

drop policy if exists "Teacher manages activities of own reading books" on public.reading_activities;
create policy "Teacher manages activities of own reading books"
  on public.reading_activities for all
  to authenticated
  using (
    exists (
      select 1 from public.reading_sections s
      join public.reading_books b on b.id = s.book_id
      where s.id = reading_activities.section_id
        and (b.teacher_id is null or b.teacher_id = auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.reading_sections s
      join public.reading_books b on b.id = s.book_id
      where s.id = reading_activities.section_id
        and (b.teacher_id is null or b.teacher_id = auth.uid())
    )
  );

drop policy if exists "Teacher manages reading submissions of own students" on public.reading_submissions;
create policy "Teacher manages reading submissions of own students"
  on public.reading_submissions for all
  to authenticated
  using (
    exists (
      select 1 from public.students st
      where st.id = reading_submissions.student_id
        and st.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.students st
      where st.id = reading_submissions.student_id
        and st.teacher_id = auth.uid()
    )
  );

-- RPC 1: Danh sách sách Extensive Reading đã xuất bản kèm tiến độ từng section cho Học sinh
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
        jsonb_array_length(coalesce(b.assigned_student_ids, '[]'::jsonb)) = 0
        or coalesce(b.assigned_student_ids, '[]'::jsonb) ? (v_student.id::text)
      )
  ) sub_books;

  return v_result;
end;
$$;

-- RPC 2: Chi tiết cuốn sách (ẩn answer_key khi học sinh chưa nộp section đó)
create or replace function public.get_reading_book_detail(p_pin text, p_book_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_book record;
  v_sections jsonb;
  v_activities jsonb;
  v_submissions jsonb;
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

  select * into v_book
  from public.reading_books b
  where b.id = p_book_id
    and b.status = 'published'
    and (b.teacher_id is null or b.teacher_id = v_student.teacher_id)
    and (
      jsonb_array_length(coalesce(b.assigned_student_ids, '[]'::jsonb)) = 0
      or coalesce(b.assigned_student_ids, '[]'::jsonb) ? (v_student.id::text)
    )
  limit 1;

  if v_book is null then
    raise exception 'Không tìm thấy cuốn sách hoặc sách chưa được mở cho bạn.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', s.id,
      'book_id', s.book_id,
      'category', s.category,
      'title', s.title,
      'sort_order', s.sort_order,
      'is_unlocked', s.is_unlocked
    ) order by s.sort_order asc
  ), '[]'::jsonb)
  into v_sections
  from public.reading_sections s
  where s.book_id = v_book.id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', a.id,
      'section_id', a.section_id,
      'sort_order', a.sort_order,
      'title', a.title,
      'instruction', a.instruction,
      'activity_type', a.activity_type,
      'grading_mode', a.grading_mode,
      'payload', a.payload,
      'has_answer_key', (a.answer_key is not null),
      'answer_key', case
        when coalesce(v_book.show_answers_after_submit, true)
          and exists (
            select 1 from public.reading_submissions rsub
            where rsub.student_id = v_student.id
              and rsub.section_id = a.section_id
              and rsub.status in ('submitted', 'reviewed')
          )
        then a.answer_key
        else null
      end
    ) order by s.sort_order asc, a.sort_order asc
  ), '[]'::jsonb)
  into v_activities
  from public.reading_activities a
  join public.reading_sections s on s.id = a.section_id
  where s.book_id = v_book.id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', sub.id,
      'student_id', sub.student_id,
      'book_id', sub.book_id,
      'section_id', sub.section_id,
      'answers', coalesce(sub.answers, '{}'::jsonb),
      'auto_score', coalesce(sub.auto_score, 0),
      'auto_total', coalesce(sub.auto_total, 0),
      'status', sub.status,
      'time_spent_seconds', coalesce(sub.time_spent_seconds, 0),
      'teacher_feedback', sub.teacher_feedback,
      'teacher_item_notes', coalesce(sub.teacher_item_notes, '{}'::jsonb),
      'submitted_at', sub.submitted_at,
      'reviewed_at', sub.reviewed_at,
      'updated_at', sub.updated_at
    )
  ), '[]'::jsonb)
  into v_submissions
  from public.reading_submissions sub
  where sub.book_id = v_book.id and sub.student_id = v_student.id;

  return jsonb_build_object(
    'book', jsonb_build_object(
      'id', v_book.id,
      'title', v_book.title,
      'level', v_book.level,
      'description', v_book.description,
      'cover_url', v_book.cover_url,
      'status', v_book.status,
      'show_answers_after_submit', coalesce(v_book.show_answers_after_submit, true),
      'assigned_student_ids', coalesce(v_book.assigned_student_ids, '[]'::jsonb),
      'created_at', v_book.created_at
    ),
    'sections', v_sections,
    'activities', v_activities,
    'submissions', v_submissions
  );
end;
$$;

-- RPC 3: Lưu nháp hoặc Nộp từng Section đọc hiểu + Tự động chấm điểm các bài auto có answer_key
create or replace function public.save_student_reading_section(
  p_pin text,
  p_book_id uuid,
  p_section_id uuid,
  p_answers jsonb,
  p_status text,
  p_time_spent_seconds int default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_section record;
  v_act record;
  v_student_ans jsonb;
  v_auto_score int := 0;
  v_auto_total int := 0;
  v_hits int;
  v_misses int;
  v_idx int;
  v_len int;
  v_kv record;
  v_saved public.reading_submissions;
begin
  if p_pin is null or trim(p_pin) = '' then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  if p_status not in ('in_progress', 'submitted') then
    raise exception 'Trạng thái lưu bài không hợp lệ.';
  end if;

  select * into v_student
  from public.students
  where trim(upper(pin_code)) = trim(upper(p_pin))
  order by created_at asc
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không chính xác.';
  end if;

  select s.* into v_section
  from public.reading_sections s
  join public.reading_books b on b.id = s.book_id
  where s.id = p_section_id
    and s.book_id = p_book_id
    and b.status = 'published'
  limit 1;

  if v_section is null then
    raise exception 'Không tìm thấy mục bài tập hoặc sách chưa xuất bản.';
  end if;

  if not coalesce(v_section.is_unlocked, true) then
    raise exception 'Mục bài tập này hiện đang khóa bởi giáo viên.';
  end if;

  -- Tự động tính điểm cho các bài tập auto đã có answer_key
  for v_act in
    select id, activity_type, grading_mode, answer_key
    from public.reading_activities
    where section_id = p_section_id
      and grading_mode = 'auto'
      and answer_key is not null
  loop
    v_student_ans := coalesce(p_answers -> (v_act.id::text), 'null'::jsonb);

    if v_act.activity_type in ('multi_select', 'text_highlight')
       and jsonb_typeof(v_act.answer_key) = 'array' then
      v_len := jsonb_array_length(v_act.answer_key);
      v_auto_total := v_auto_total + v_len;

      if jsonb_typeof(v_student_ans) = 'array' then
        select count(*)::int into v_hits
        from (select distinct value as val from jsonb_array_elements_text(v_student_ans)) sa
        where exists (
          select 1 from jsonb_array_elements_text(v_act.answer_key) ak where ak.value = sa.val
        );

        select count(*)::int into v_misses
        from (select distinct value as val from jsonb_array_elements_text(v_student_ans)) sa
        where not exists (
          select 1 from jsonb_array_elements_text(v_act.answer_key) ak where ak.value = sa.val
        );

        v_auto_score := v_auto_score + greatest(0, v_hits - v_misses);
      end if;

    elsif v_act.activity_type = 'ordering'
          and jsonb_typeof(v_act.answer_key) = 'array' then
      v_len := jsonb_array_length(v_act.answer_key);
      v_auto_total := v_auto_total + v_len;

      if jsonb_typeof(v_student_ans) = 'array' then
        for v_idx in 0 .. (v_len - 1) loop
          if coalesce(v_student_ans ->> v_idx, '') = coalesce(v_act.answer_key ->> v_idx, '__none__') then
            v_auto_score := v_auto_score + 1;
          end if;
        end loop;
      end if;

    elsif v_act.activity_type = 'true_false'
          and jsonb_typeof(v_act.answer_key) = 'object' then
      for v_kv in select key, value from jsonb_each(v_act.answer_key) loop
        v_auto_total := v_auto_total + 1;
        if jsonb_typeof(v_student_ans) = 'object' and (v_student_ans -> v_kv.key) = v_kv.value then
          v_auto_score := v_auto_score + 1;
        end if;
      end loop;

    elsif v_act.activity_type in ('fill_word_bank', 'matching', 'inline_choice')
          and jsonb_typeof(v_act.answer_key) = 'object' then
      for v_kv in select key, value from jsonb_each_text(v_act.answer_key) loop
        v_auto_total := v_auto_total + 1;
        if jsonb_typeof(v_student_ans) = 'object'
           and lower(trim(coalesce(v_student_ans ->> v_kv.key, ''))) = lower(trim(coalesce(v_kv.value, '__none__'))) then
          v_auto_score := v_auto_score + 1;
        end if;
      end loop;
    end if;
  end loop;

  insert into public.reading_submissions (
    student_id,
    book_id,
    section_id,
    answers,
    auto_score,
    auto_total,
    status,
    time_spent_seconds,
    submitted_at,
    updated_at
  )
  values (
    v_student.id,
    p_book_id,
    p_section_id,
    coalesce(p_answers, '{}'::jsonb),
    v_auto_score,
    v_auto_total,
    p_status,
    greatest(0, coalesce(p_time_spent_seconds, 0)),
    case when p_status = 'submitted' then now() else null end,
    now()
  )
  on conflict (student_id, section_id)
  do update set
    answers = excluded.answers,
    auto_score = excluded.auto_score,
    auto_total = excluded.auto_total,
    status = case
      when public.reading_submissions.status = 'reviewed' and excluded.status = 'in_progress'
        then 'in_progress'
      else excluded.status
    end,
    time_spent_seconds = greatest(
      coalesce(public.reading_submissions.time_spent_seconds, 0),
      excluded.time_spent_seconds
    ),
    submitted_at = case
      when excluded.status = 'submitted' then now()
      else public.reading_submissions.submitted_at
    end,
    updated_at = now()
  returning * into v_saved;

  return jsonb_build_object(
    'submission', jsonb_build_object(
      'id', v_saved.id,
      'student_id', v_saved.student_id,
      'book_id', v_saved.book_id,
      'section_id', v_saved.section_id,
      'answers', coalesce(v_saved.answers, '{}'::jsonb),
      'auto_score', coalesce(v_saved.auto_score, 0),
      'auto_total', coalesce(v_saved.auto_total, 0),
      'status', v_saved.status,
      'time_spent_seconds', coalesce(v_saved.time_spent_seconds, 0),
      'teacher_feedback', v_saved.teacher_feedback,
      'teacher_item_notes', coalesce(v_saved.teacher_item_notes, '{}'::jsonb),
      'submitted_at', v_saved.submitted_at,
      'reviewed_at', v_saved.reviewed_at,
      'updated_at', v_saved.updated_at
    )
  );
end;
$$;

-- RPC phụ trợ: Học sinh tự lưu từ mới tô đen từ bài đọc vào bộ vocab_cards bằng mã PIN
create or replace function public.add_student_vocab_by_pin(
  p_pin text,
  p_word text,
  p_toeic_meaning text,
  p_common_trap_meaning text default '',
  p_part_of_speech text default '',
  p_example_sentence text default '',
  p_source_label text default 'Extensive Reading'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_existing record;
  v_saved public.vocab_cards;
begin
  select * into v_student
  from public.students
  where trim(upper(pin_code)) = trim(upper(p_pin))
  order by created_at asc
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không hợp lệ.';
  end if;

  select * into v_existing
  from public.vocab_cards
  where student_id = v_student.id
    and lower(trim(word)) = lower(trim(p_word))
  limit 1;

  if v_existing is not null then
    update public.vocab_cards
    set toeic_meaning = trim(p_toeic_meaning),
        common_trap_meaning = coalesce(nullif(trim(p_common_trap_meaning), ''), common_trap_meaning),
        part_of_speech = coalesce(nullif(trim(p_part_of_speech), ''), part_of_speech),
        example_sentence = coalesce(nullif(trim(p_example_sentence), ''), example_sentence),
        source_label = coalesce(nullif(trim(p_source_label), ''), source_label)
    where id = v_existing.id
    returning * into v_saved;
  else
    insert into public.vocab_cards (
      teacher_id,
      student_id,
      word,
      part_of_speech,
      common_trap_meaning,
      toeic_meaning,
      example_sentence,
      source_label,
      cohort,
      next_review_at,
      mastery_level
    )
    values (
      v_student.teacher_id,
      v_student.id,
      trim(p_word),
      nullif(trim(p_part_of_speech), ''),
      coalesce(trim(p_common_trap_meaning), ''),
      trim(p_toeic_meaning),
      coalesce(trim(p_example_sentence), ''),
      coalesce(nullif(trim(p_source_label), ''), 'Extensive Reading'),
      'recent',
      current_date,
      0
    )
    returning * into v_saved;
  end if;

  return to_jsonb(v_saved);
end;
$$;

grant execute on function public.get_student_reading_books(text) to anon, authenticated;
grant execute on function public.get_reading_book_detail(text, uuid) to anon, authenticated;
grant execute on function public.save_student_reading_section(text, uuid, uuid, jsonb, text, int) to anon, authenticated;
grant execute on function public.add_student_vocab_by_pin(text, text, text, text, text, text, text) to anon, authenticated;

-- ============================================================================
-- 11) KHO TỪ VỰNG DÙNG CHUNG (vocab_library) & LUỒNG GIÁO VIÊN DUYỆT TỪ ĐỀ XUẤT
-- ============================================================================

create table if not exists public.vocab_library (
  id uuid primary key default gen_random_uuid(),
  word text not null,
  word_normalized text generated always as (lower(trim(word))) stored unique,
  part_of_speech text,
  toeic_meaning text not null,
  common_trap_meaning text,
  example_sentence text,
  media_url text,
  media_type text check (media_type in ('image', 'gif', 'video')),
  tags jsonb default '[]'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_vocab_library_word_norm
  on public.vocab_library(word_normalized);

alter table public.vocab_cards
  add column if not exists library_id uuid references public.vocab_library(id) on delete set null;

alter table public.vocab_cards
  add column if not exists status text not null default 'approved'
  check (status in ('pending', 'approved', 'rejected'));

alter table public.vocab_cards
  add column if not exists requested_by text not null default 'teacher'
  check (requested_by in ('teacher', 'student'));

alter table public.vocab_cards
  add column if not exists student_note text;

create index if not exists idx_vocab_cards_status
  on public.vocab_cards(student_id, status);

alter table public.vocab_library enable row level security;

grant select, insert, update, delete on public.vocab_library to authenticated;

drop policy if exists "Authenticated teachers manage shared vocab library" on public.vocab_library;
create policy "Authenticated teachers manage shared vocab library"
  on public.vocab_library for all
  to authenticated
  using (true)
  with check (true);

-- Migration an toàn: Sao chép toàn bộ từ đã có trong vocab_cards vào vocab_library (chống trùng lặp)
insert into public.vocab_library (
  word,
  part_of_speech,
  toeic_meaning,
  common_trap_meaning,
  example_sentence,
  media_url,
  media_type,
  tags
)
select distinct on (lower(trim(c.word)))
  trim(c.word),
  nullif(trim(coalesce(c.part_of_speech, '')), ''),
  coalesce(nullif(trim(c.toeic_meaning), ''), 'Chưa cập nhật nghĩa'),
  nullif(trim(coalesce(c.common_trap_meaning, '')), ''),
  nullif(trim(coalesce(c.example_sentence, '')), ''),
  c.media_url,
  c.media_type,
  case
    when coalesce(trim(c.source_label), '') <> '' then jsonb_build_array(trim(c.source_label))
    else '[]'::jsonb
  end
from public.vocab_cards c
where trim(coalesce(c.word, '')) <> ''
  and coalesce(c.status, 'approved') = 'approved'
order by lower(trim(c.word)), c.created_at desc
on conflict (word_normalized) do nothing;

-- Gắn library_id và đảm bảo toàn bộ thẻ cũ giữ nguyên status = 'approved'
update public.vocab_cards vc
set library_id = vl.id,
    status = coalesce(vc.status, 'approved'),
    requested_by = coalesce(vc.requested_by, 'teacher')
from public.vocab_library vl
where vc.library_id is null
  and lower(trim(vc.word)) = vl.word_normalized;

-- RPC Đề xuất thêm từ của Học sinh (CHỈ tạo bản ghi pending, tự động tra cứu Kho chung)
create or replace function public.student_add_vocab_card(
  p_pin text,
  p_word text,
  p_example_sentence text default '',
  p_student_note text default '',
  p_source_label text default 'Học sinh đề xuất'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_clean_word text;
  v_norm text;
  v_existing record;
  v_lib record;
  v_saved public.vocab_cards;
begin
  if p_pin is null or trim(p_pin) = '' then
    raise exception 'Vui lòng nhập mã PIN học sinh.';
  end if;

  v_clean_word := trim(coalesce(p_word, ''));
  v_norm := lower(v_clean_word);
  if v_clean_word = '' then
    raise exception 'Vui lòng chọn từ hoặc cụm từ hợp lệ.';
  end if;

  select * into v_student
  from public.students
  where trim(upper(pin_code)) = trim(upper(p_pin))
  order by created_at asc
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN học sinh không chính xác.';
  end if;

  select * into v_existing
  from public.vocab_cards
  where student_id = v_student.id
    and lower(trim(word)) = v_norm
  limit 1;

  if v_existing is not null then
    if coalesce(v_existing.status, 'approved') = 'approved' then
      return jsonb_build_object(
        'outcome', 'already_approved',
        'matched_library', (v_existing.library_id is not null),
        'message', 'Từ này đã có trong bộ từ vựng của em',
        'card', to_jsonb(v_existing)
      );
    elsif v_existing.status = 'pending' then
      return jsonb_build_object(
        'outcome', 'already_pending',
        'matched_library', (v_existing.library_id is not null),
        'message', 'Từ này em đã gửi đề xuất, đang chờ giáo viên duyệt',
        'card', to_jsonb(v_existing)
      );
    end if;
  end if;

  -- Tự động tra cứu trong Kho Từ vựng dùng chung (vocab_library)
  select * into v_lib
  from public.vocab_library
  where word_normalized = v_norm
  limit 1;

  if v_existing is not null and v_existing.status = 'rejected' then
    update public.vocab_cards
    set status = 'pending',
        requested_by = 'student',
        library_id = v_lib.id,
        part_of_speech = coalesce(v_lib.part_of_speech, part_of_speech, ''),
        toeic_meaning = coalesce(v_lib.toeic_meaning, toeic_meaning, ''),
        common_trap_meaning = coalesce(v_lib.common_trap_meaning, common_trap_meaning, ''),
        media_url = coalesce(v_lib.media_url, media_url),
        media_type = coalesce(v_lib.media_type, media_type),
        example_sentence = coalesce(
          nullif(trim(coalesce(p_example_sentence, '')), ''),
          coalesce(v_lib.example_sentence, example_sentence, '')
        ),
        student_note = nullif(trim(coalesce(p_student_note, '')), ''),
        source_label = coalesce(nullif(trim(coalesce(p_source_label, '')), ''), 'Học sinh đề xuất')
    where id = v_existing.id
    returning * into v_saved;
  else
    insert into public.vocab_cards (
      teacher_id,
      student_id,
      library_id,
      word,
      part_of_speech,
      common_trap_meaning,
      toeic_meaning,
      example_sentence,
      media_url,
      media_type,
      source_label,
      cohort,
      status,
      requested_by,
      student_note,
      next_review_at,
      mastery_level
    )
    values (
      v_student.teacher_id,
      v_student.id,
      v_lib.id,
      coalesce(v_lib.word, v_clean_word),
      coalesce(v_lib.part_of_speech, ''),
      coalesce(v_lib.common_trap_meaning, ''),
      coalesce(v_lib.toeic_meaning, ''),
      coalesce(
        nullif(trim(coalesce(p_example_sentence, '')), ''),
        coalesce(v_lib.example_sentence, '')
      ),
      v_lib.media_url,
      v_lib.media_type,
      coalesce(nullif(trim(coalesce(p_source_label, '')), ''), 'Học sinh đề xuất'),
      'recent',
      'pending',
      'student',
      nullif(trim(coalesce(p_student_note, '')), ''),
      now(),
      0
    )
    returning * into v_saved;
  end if;

  return jsonb_build_object(
    'outcome', 'created_pending',
    'matched_library', (v_lib is not null),
    'message', format('Đã gửi đề xuất từ "%s" — Từ sẽ xuất hiện trong bộ học sau khi giáo viên duyệt.', v_clean_word),
    'card', to_jsonb(v_saved)
  );
end;
$$;

-- Giữ tương thích ngược cho add_student_vocab_by_pin nhưng chuyển toàn bộ sang luồng pending an toàn
create or replace function public.add_student_vocab_by_pin(
  p_pin text,
  p_word text,
  p_toeic_meaning text,
  p_common_trap_meaning text default '',
  p_part_of_speech text default '',
  p_example_sentence text default '',
  p_source_label text default 'Extensive Reading'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_res jsonb;
begin
  v_res := public.student_add_vocab_card(
    p_pin,
    p_word,
    p_example_sentence,
    p_toeic_meaning,
    p_source_label
  );
  return v_res -> 'card';
end;
$$;

-- Cập nhật get_student_vocab_deck & start_student_vocab_session: CHỈ nạp status = 'approved' vào SRS
create or replace function public.get_student_vocab_deck(p_pin text, p_student_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_cards jsonb;
  v_pending_cards jsonb;
begin
  if p_student_id is not null then
    select * into v_student
    from public.students
    where id = p_student_id and trim(upper(pin_code)) = trim(upper(p_pin))
    limit 1;
  else
    select * into v_student
    from public.students
    where trim(upper(pin_code)) = trim(upper(p_pin))
    order by created_at asc
    limit 1;
  end if;

  if v_student is null then
    raise exception 'Mã PIN 4 số không chính xác.';
  end if;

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

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name
    ),
    'cards', v_cards,
    'pending_cards', v_pending_cards
  );
end;
$$;

create or replace function public.start_student_vocab_session(p_pin text, p_student_id uuid default null)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select public.get_student_vocab_deck(p_pin, p_student_id);
$$;

-- Cập nhật login_student_hub: CHỈ nạp status = 'approved' vào vocab_cards (Flashcard SRS & Games) + trả riêng pending_vocab_cards
create or replace function public.login_student_hub(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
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

  select coalesce(jsonb_agg(row_data order by created_at desc), '[]'::jsonb)
  into v_assignments
  from (
    select
      a.created_at,
      jsonb_build_object(
        'id', a.id,
        'code', a.code,
        'title', a.title,
        'type', a.type,
        'status', coalesce(a.status, 'published'),
        'time_limit_minutes', a.time_limit_minutes,
        'show_result_immediately', a.show_result_immediately,
        'created_at', a.created_at,
        'question_count', (
          select count(*)::int from public.questions q where q.assignment_id = a.id
        ),
        'latest_submission', (
          select jsonb_build_object(
            'id', s.id,
            'score_correct', s.score_correct,
            'score_total', s.score_total,
            'total_seconds', s.total_seconds,
            'submitted_at', s.submitted_at,
            'status', s.status
          )
          from public.submissions s
          where s.assignment_id = a.id and s.student_id = v_student.id
          order by s.submitted_at desc
          limit 1
        )
      ) as row_data
    from public.assignments a
    where coalesce(a.status, 'published') = 'published'
      and (
        a.student_id = v_student.id
        or (a.student_id is null and a.teacher_id = v_student.teacher_id)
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
      'target_score', v_student.target_score
    ),
    'assignments', v_assignments,
    'vocab_cards', v_cards,
    'pending_vocab_cards', v_pending_cards,
    'recent_game_sessions', v_game_sessions
  );
end;
$$;

grant execute on function public.student_add_vocab_card(text, text, text, text, text) to anon, authenticated;
grant execute on function public.start_student_vocab_session(text, uuid) to anon, authenticated;

-- Bật Supabase Realtime cho bảng submissions, vocab_game_sessions, reading_submissions và vocab_cards
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'submissions'
  ) then
    alter publication supabase_realtime add table public.submissions;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'vocab_game_sessions'
  ) then
    alter publication supabase_realtime add table public.vocab_game_sessions;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'reading_submissions'
  ) then
    alter publication supabase_realtime add table public.reading_submissions;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'vocab_cards'
  ) then
    alter publication supabase_realtime add table public.vocab_cards;
  end if;
end $$;

-- ============================================================================
-- 12) HỆ THỐNG TỰ ĐỘNG GẮN NHÃN LỖI (AUTO-TAGGING) & CHẨN ĐOÁN ĐIỂM YẾU (v1.8+)
-- ============================================================================

alter table public.error_bank
  add column if not exists primary_tag text,
  add column if not exists auto_tags jsonb not null default '[]'::jsonb,
  add column if not exists tag_source text not null default 'auto',
  add column if not exists tag_verified boolean not null default false,
  add column if not exists auto_confidence numeric(3,2) not null default 0.00,
  add column if not exists auto_tag_reason text,
  add column if not exists sub_skill text,
  add column if not exists last_selected_option text,
  add column if not exists last_time_spent_seconds int default 0,
  add column if not exists last_is_lucky_guess boolean default false,
  add column if not exists wrong_count int not null default 1,
  add column if not exists self_practice_correct_count int not null default 0,
  add column if not exists verified_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'error_bank_tag_source_check'
  ) then
    alter table public.error_bank
      add constraint error_bank_tag_source_check
      check (tag_source in ('auto', 'teacher', 'hybrid'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'error_bank_auto_confidence_check'
  ) then
    alter table public.error_bank
      add constraint error_bank_auto_confidence_check
      check (auto_confidence >= 0 and auto_confidence <= 1);
  end if;
end $$;

create index if not exists idx_error_bank_student_status
  on public.error_bank (student_id, status);
create index if not exists idx_error_bank_student_verified
  on public.error_bank (student_id, tag_verified);

-- Migration dữ liệu cũ an toàn: bảo toàn 100% nhãn giáo viên đã gắn trước đây
update public.error_bank
set
  tag_source = 'teacher',
  tag_verified = true,
  verified_at = coalesce(verified_at, created_at),
  primary_tag = coalesce(primary_tag, error_tags[1]),
  updated_at = coalesce(updated_at, created_at)
where coalesce(array_length(error_tags, 1), 0) > 0
  and tag_verified = false
  and tag_source = 'auto'
  and verified_at is null;

-- Xóa chữ ký 7 tham số cũ để tránh lỗi quá tải hàm (overload ambiguity) trên PostgREST
drop function if exists public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb
);

-- Nâng cấp submit_student_exam: hỗ trợ p_auto_analysis + SQL fallback + bảo toàn tag_verified
-- 12.0 Bổ sung cột audio_script cho bảng questions và diagnostic_evidence cho bảng error_bank
alter table public.questions
  add column if not exists audio_script text;

alter table public.error_bank
  add column if not exists diagnostic_evidence jsonb default null;

create or replace function public.submit_student_exam(
  p_code text,
  p_pin text,
  p_started_at timestamptz,
  p_total_seconds integer,
  p_tab_switch_count integer,
  p_time_log_by_part jsonb,
  p_answers jsonb,
  p_auto_analysis jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assign record;
  v_student record;
  v_submission_id uuid;
  v_q record;
  v_ans jsonb;
  v_ana jsonb;
  v_selected text;
  v_initial text;
  v_is_correct boolean;
  v_is_lucky boolean;
  v_time_spent int;
  v_changes int;
  v_replays int;
  v_score_correct int := 0;
  v_score_total int := 0;
  v_existing_err record;
  v_review_items jsonb := '[]'::jsonb;
  v_auto_tags_json jsonb;
  v_auto_tags_arr text[];
  v_primary_tag text;
  v_sub_skill text;
  v_confidence numeric(3,2);
  v_reason text;
  v_diagnostic_evidence jsonb;
  v_merged_tags text[];
  v_beh_tag text;
begin
  select * into v_assign
  from public.assignments
  where lower(code) = lower(trim(p_code))
  limit 1;

  if v_assign is null then
    raise exception 'Không tìm thấy bài tập.';
  end if;

  if v_assign.student_id is not null then
    select * into v_student
    from public.students
    where id = v_assign.student_id and trim(upper(pin_code)) = trim(upper(p_pin))
    limit 1;
  else
    select * into v_student
    from public.students
    where teacher_id = v_assign.teacher_id and trim(upper(pin_code)) = trim(upper(p_pin))
    limit 1;
  end if;

  if v_student is null then
    raise exception 'Mã PIN không hợp lệ.';
  end if;

  insert into public.submissions (
    assignment_id, student_id, started_at, submitted_at,
    total_seconds, score_correct, score_total, tab_switch_count,
    time_log_by_part, status
  )
  values (
    v_assign.id, v_student.id, coalesce(p_started_at, now()), now(),
    greatest(0, p_total_seconds), 0, 0, greatest(0, p_tab_switch_count),
    coalesce(p_time_log_by_part, '{}'::jsonb), 'submitted'
  )
  returning id into v_submission_id;

  for v_q in
    select * from public.questions where assignment_id = v_assign.id order by order_index asc
  loop
    v_score_total := v_score_total + 1;

    select elem into v_ans
    from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) elem
    where (elem->>'question_id')::uuid = v_q.id
    limit 1;

    v_selected := nullif(trim(coalesce(v_ans->>'selected_option', '')), '');
    v_initial := nullif(trim(coalesce(v_ans->>'initial_option', '')), '');
    v_is_lucky := coalesce((v_ans->>'is_lucky_guess')::boolean, false);
    v_time_spent := greatest(0, coalesce((v_ans->>'time_spent_seconds')::int, 0));
    v_changes := greatest(0, coalesce((v_ans->>'answer_change_count')::int, 0));
    v_replays := greatest(0, coalesce((v_ans->>'audio_replay_count')::int, 0));

    v_is_correct := (v_selected is not null and v_selected = v_q.correct_option);
    if v_is_correct then
      v_score_correct := v_score_correct + 1;
    end if;

    insert into public.submission_answers (
      submission_id, question_id, selected_option, initial_option,
      is_correct, is_lucky_guess, time_spent_seconds,
      answer_change_count, audio_replay_count
    ) values (
      v_submission_id, v_q.id, v_selected, v_initial,
      v_is_correct, v_is_lucky, v_time_spent,
      v_changes, v_replays
    );

    -- Tra cứu bản ghi error_bank hiện có của học sinh cho câu này
    select * into v_existing_err
    from public.error_bank
    where student_id = v_student.id
      and (question_id = v_q.id or source_label = v_q.source_label)
    limit 1;

    if (not v_is_correct) or (v_selected is null) or v_is_lucky then
      -- Lấy phân tích tự động từ client nếu có
      select elem into v_ana
      from jsonb_array_elements(coalesce(p_auto_analysis, '[]'::jsonb)) elem
      where (elem->>'question_id')::uuid = v_q.id
      limit 1;

      if v_ana is not null and jsonb_typeof(v_ana->'error_tags') = 'array' and jsonb_array_length(v_ana->'error_tags') > 0 then
        v_auto_tags_json := v_ana->'error_tags';
        v_primary_tag := nullif(trim(coalesce(v_ana->>'primary_tag', '')), '');
        v_sub_skill := nullif(trim(coalesce(v_ana->>'sub_skill', '')), '');
        v_confidence := greatest(0.00, least(1.00, coalesce((v_ana->>'auto_confidence')::numeric(3,2), 0.70)));
        v_reason := nullif(trim(coalesce(v_ana->>'auto_tag_reason', '')), '');
        v_diagnostic_evidence := case
          when v_ana ? 'diagnostic_evidence' and jsonb_typeof(v_ana->'diagnostic_evidence') = 'object'
            then v_ana->'diagnostic_evidence'
          else null
        end;
      else
        -- SQL Fallback Auto-Tagging (luôn có nhãn kể cả khi client không gửi p_auto_analysis)
        v_primary_tag := case
          when v_selected is null then 'beh_rushed_or_blank'
          when v_q.part = 1 then 'lc_p1_passive_being'
          when v_q.part = 2 then 'lc_p2_missed_indirect'
          when v_q.part in (3, 4) then 'lc_p34_missed_opening_8s'
          when v_q.part = 7 then 'rc_p7_guessing'
          else 'rc_vocab_context'
        end;
        v_auto_tags_json := jsonb_build_array(v_primary_tag);
        if v_is_lucky and v_primary_tag <> 'beh_lucky_guess' then
          v_auto_tags_json := v_auto_tags_json || jsonb_build_array('beh_lucky_guess');
        end if;
        if v_initial is not null and v_initial = v_q.correct_option and v_selected is distinct from v_q.correct_option then
          v_auto_tags_json := v_auto_tags_json || jsonb_build_array('beh_changed_right_wrong');
        end if;
        v_sub_skill := format('Kỹ năng Part %s', v_q.part);
        v_confidence := 0.60;
        v_reason := 'Gắn nhãn tự động mặc định theo Part & hành vi làm bài (chờ GV kiểm tra)';
        v_diagnostic_evidence := null;
      end if;

      select coalesce(array_agg(distinct x), '{}'::text[]) into v_auto_tags_arr
      from jsonb_array_elements_text(v_auto_tags_json) x;

      if v_primary_tag is null and coalesce(array_length(v_auto_tags_arr, 1), 0) > 0 then
        v_primary_tag := v_auto_tags_arr[1];
      end if;

      if v_existing_err is null then
        insert into public.error_bank (
          teacher_id, student_id, question_id, source_label, part,
          question_text, passage_text, options, correct_option, selected_option,
          explanation, evidence_sentence, error_tags,
          primary_tag, auto_tags, tag_source, tag_verified,
          auto_confidence, auto_tag_reason, diagnostic_evidence, sub_skill,
          last_selected_option, last_time_spent_seconds, last_is_lucky_guess,
          wrong_count, self_practice_correct_count,
          teacher_note, status, consecutive_correct_count, updated_at
        ) values (
          v_assign.teacher_id, v_student.id, v_q.id, v_q.source_label, v_q.part,
          v_q.question_text, v_q.passage_text, v_q.options, v_q.correct_option, v_selected,
          v_q.explanation, v_q.evidence_sentence, v_auto_tags_arr,
          v_primary_tag, v_auto_tags_json, 'auto', false,
          v_confidence, v_reason, v_diagnostic_evidence, v_sub_skill,
          v_selected, v_time_spent, v_is_lucky,
          1, 0,
          case when v_is_lucky and v_is_correct then 'Học sinh tự tích Khoanh đại — đã tự gắn nhãn.' else '' end,
          'new', 0, now()
        );
      else
        if coalesce(v_existing_err.tag_verified, false) = true then
          -- BẢO TOÀN 100% NHÃN GIÁO VIÊN ĐÃ DUYỆT; chỉ hợp nhất thêm nhãn hành vi mới nếu phát sinh
          v_merged_tags := coalesce(v_existing_err.error_tags, '{}'::text[]);
          foreach v_beh_tag in array v_auto_tags_arr
          loop
            if v_beh_tag like 'beh_%' and not (v_beh_tag = any(v_merged_tags)) then
              v_merged_tags := array_append(v_merged_tags, v_beh_tag);
            end if;
          end loop;

          update public.error_bank
          set consecutive_correct_count = 0,
              wrong_count = coalesce(wrong_count, 1) + 1,
              selected_option = v_selected,
              last_selected_option = v_selected,
              last_time_spent_seconds = v_time_spent,
              last_is_lucky_guess = v_is_lucky,
              status = case when status = 'mastered' then 'reviewing' else status end,
              error_tags = v_merged_tags,
              auto_tags = v_auto_tags_json,
              auto_tag_reason = v_reason,
              diagnostic_evidence = coalesce(v_diagnostic_evidence, diagnostic_evidence),
              updated_at = now()
          where id = v_existing_err.id;
        else
          update public.error_bank
          set consecutive_correct_count = 0,
              wrong_count = coalesce(wrong_count, 1) + 1,
              selected_option = v_selected,
              last_selected_option = v_selected,
              last_time_spent_seconds = v_time_spent,
              last_is_lucky_guess = v_is_lucky,
              status = case when status = 'mastered' then 'reviewing' else status end,
              error_tags = v_auto_tags_arr,
              auto_tags = v_auto_tags_json,
              primary_tag = v_primary_tag,
              auto_confidence = v_confidence,
              auto_tag_reason = v_reason,
              diagnostic_evidence = coalesce(v_diagnostic_evidence, diagnostic_evidence),
              sub_skill = v_sub_skill,
              updated_at = now()
          where id = v_existing_err.id;
        end if;
      end if;
    elsif v_existing_err is not null and v_existing_err.status in ('new', 'reviewing') then
      -- Đúng chắc chắn (không khoanh đại): tăng chuỗi liên tiếp; >= 2 -> mastered
      update public.error_bank
      set consecutive_correct_count = consecutive_correct_count + 1,
          last_selected_option = v_selected,
          last_time_spent_seconds = v_time_spent,
          last_is_lucky_guess = false,
          status = case
            when consecutive_correct_count + 1 >= 2 then 'mastered'
            else 'reviewing'
          end,
          updated_at = now()
      where id = v_existing_err.id;
    end if;

    if v_assign.show_result_immediately then
      v_review_items := v_review_items || jsonb_build_object(
        'question_id', v_q.id,
        'order_index', v_q.order_index,
        'part', v_q.part,
        'group_id', v_q.group_id,
        'source_label', v_q.source_label,
        'audio_url', v_q.audio_url,
        'audio_script', v_q.audio_script,
        'passage_text', v_q.passage_text,
        'question_text', v_q.question_text,
        'options', v_q.options,
        'selected_option', v_selected,
        'correct_option', v_q.correct_option,
        'is_correct', v_is_correct,
        'is_lucky_guess', v_is_lucky,
        'explanation', v_q.explanation,
        'evidence_sentence', v_q.evidence_sentence,
        'primary_tag', case when (not v_is_correct) or (v_selected is null) or v_is_lucky then v_primary_tag else null end,
        'auto_tag_reason', case when (not v_is_correct) or (v_selected is null) or v_is_lucky then v_reason else null end,
        'diagnostic_evidence', case when (not v_is_correct) or (v_selected is null) or v_is_lucky then v_diagnostic_evidence else null end
      );
    end if;
  end loop;

  update public.submissions
  set score_correct = v_score_correct,
      score_total = v_score_total
  where id = v_submission_id;

  return jsonb_build_object(
    'submission_id', v_submission_id,
    'assignment_title', v_assign.title,
    'student_name', v_student.name,
    'score_correct', v_score_correct,
    'score_total', v_score_total,
    'total_seconds', p_total_seconds,
    'show_result_immediately', v_assign.show_result_immediately,
    'review_items', v_review_items
  );
end;
$$;

grant execute on function public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb
) to anon, authenticated;

-- RPC 12.1: Lấy hồ sơ điểm yếu & đề xuất cho Cổng Học sinh (/student)
create or replace function public.get_student_weakness_profile(
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_error_items jsonb;
  v_part_stats jsonb;
  v_recent_time_logs jsonb;
  v_due_vocab int := 0;
  v_approved_vocab int := 0;
  v_top_missed jsonb := '[]'::jsonb;
  v_pending_assignments jsonb := '[]'::jsonb;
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

  -- 1. Toàn bộ error_bank chưa mastered (JOIN questions, loại trừ câu từ bài draft)
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', eb.id,
        'student_id', eb.student_id,
        'question_id', eb.question_id,
        'source_label', coalesce(q.source_label, eb.source_label),
        'part', coalesce(q.part, eb.part),
        'group_id', q.group_id,
        'audio_url', q.audio_url,
        'audio_script', q.audio_script,
        'passage_text', coalesce(q.passage_text, eb.passage_text),
        'question_text', coalesce(nullif(q.question_text, ''), eb.question_text),
        'options', coalesce(q.options, eb.options),
        'correct_option', coalesce(q.correct_option, eb.correct_option),
        'selected_option', eb.selected_option,
        'explanation', coalesce(nullif(q.explanation, ''), eb.explanation),
        'evidence_sentence', coalesce(q.evidence_sentence, eb.evidence_sentence),
        'error_tags', to_jsonb(coalesce(eb.error_tags, '{}'::text[])),
        'primary_tag', eb.primary_tag,
        'auto_tags', coalesce(eb.auto_tags, '[]'::jsonb),
        'tag_source', coalesce(eb.tag_source, 'auto'),
        'tag_verified', coalesce(eb.tag_verified, false),
        'auto_confidence', coalesce(eb.auto_confidence, 0),
        'auto_tag_reason', eb.auto_tag_reason,
        'diagnostic_evidence', eb.diagnostic_evidence,
        'sub_skill', eb.sub_skill,
        'last_selected_option', eb.last_selected_option,
        'last_time_spent_seconds', coalesce(eb.last_time_spent_seconds, 0),
        'last_is_lucky_guess', coalesce(eb.last_is_lucky_guess, false),
        'wrong_count', coalesce(eb.wrong_count, 1),
        'self_practice_correct_count', coalesce(eb.self_practice_correct_count, 0),
        'teacher_note', eb.teacher_note,
        'status', eb.status,
        'consecutive_correct_count', eb.consecutive_correct_count,
        'visual_chunks', coalesce(eb.visual_chunks, '[]'::jsonb),
        'created_at', eb.created_at,
        'updated_at', coalesce(eb.updated_at, eb.created_at)
      )
      order by eb.updated_at desc, eb.created_at desc
    ),
    '[]'::jsonb
  ) into v_error_items
  from public.error_bank eb
  left join public.questions q on q.id = eb.question_id
  left join public.assignments a on a.id = q.assignment_id
  where eb.student_id = v_student.id
    and eb.status in ('new', 'reviewing')
    and (a.id is null or coalesce(a.status, 'published') = 'published');

  -- 2. Thống kê theo Part 1..7 từ submissions + submission_answers
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'part', ps.part,
        'total_answered', ps.total_answered,
        'correct_count', ps.correct_count,
        'lucky_guess_count', ps.lucky_guess_count,
        'lucky_guess_correct_count', ps.lucky_guess_correct_count,
        'avg_time_seconds', ps.avg_time_seconds,
        'total_time_seconds', ps.total_time_seconds
      )
      order by ps.part asc
    ),
    '[]'::jsonb
  ) into v_part_stats
  from (
    select
      q.part,
      count(*)::int as total_answered,
      count(*) filter (where sa.is_correct)::int as correct_count,
      count(*) filter (where sa.is_lucky_guess)::int as lucky_guess_count,
      count(*) filter (where sa.is_lucky_guess and sa.is_correct)::int as lucky_guess_correct_count,
      coalesce(round(avg(greatest(0, sa.time_spent_seconds))), 0)::int as avg_time_seconds,
      coalesce(sum(greatest(0, sa.time_spent_seconds)), 0)::int as total_time_seconds
    from public.submission_answers sa
    join public.submissions s on s.id = sa.submission_id
    join public.questions q on q.id = sa.question_id
    where s.student_id = v_student.id
    group by q.part
  ) ps;

  -- 3. 5 time_log_by_part gần nhất
  select coalesce(jsonb_agg(t.time_log_by_part), '[]'::jsonb)
  into v_recent_time_logs
  from (
    select time_log_by_part
    from public.submissions
    where student_id = v_student.id
    order by submitted_at desc
    limit 5
  ) t;

  -- 4. Tóm tắt từ vựng approved & Top 10 từ hay sai trong game
  select
    count(*) filter (where next_review_at <= now())::int,
    count(*)::int
  into v_due_vocab, v_approved_vocab
  from public.vocab_cards
  where student_id = v_student.id
    and coalesce(status, 'approved') = 'approved';

  select coalesce(jsonb_agg(mw.word), '[]'::jsonb)
  into v_top_missed
  from (
    select trim(w) as word, count(*) as cnt
    from public.vocab_game_sessions vgs,
         lateral jsonb_array_elements_text(coalesce(vgs.missed_words, '[]'::jsonb)) w
    where vgs.student_id = v_student.id
      and trim(w) <> ''
    group by trim(w)
    order by cnt desc, trim(w) asc
    limit 10
  ) mw;

  -- 5. Bài tập published chưa nộp của học sinh
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'code', a.code,
        'title', a.title,
        'type', a.type,
        'time_limit_minutes', a.time_limit_minutes,
        'question_count', (select count(*)::int from public.questions q where q.assignment_id = a.id),
        'parts', coalesce((
          select jsonb_agg(distinct q.part order by q.part)
          from public.questions q
          where q.assignment_id = a.id
        ), '[]'::jsonb)
      )
      order by a.created_at desc
    ),
    '[]'::jsonb
  ) into v_pending_assignments
  from public.assignments a
  where coalesce(a.status, 'published') = 'published'
    and (a.student_id = v_student.id or (a.student_id is null and a.teacher_id = v_student.teacher_id))
    and not exists (
      select 1 from public.submissions s
      where s.assignment_id = a.id and s.student_id = v_student.id
    );

  return jsonb_build_object(
    'student', jsonb_build_object('id', v_student.id, 'name', v_student.name),
    'error_items', v_error_items,
    'part_stats', v_part_stats,
    'recent_time_logs', v_recent_time_logs,
    'vocab_summary', jsonb_build_object(
      'due_count', coalesce(v_due_vocab, 0),
      'approved_total', coalesce(v_approved_vocab, 0),
      'top_missed_words', v_top_missed
    ),
    'pending_assignments', v_pending_assignments
  );
end;
$$;

grant execute on function public.get_student_weakness_profile(text) to anon, authenticated;

-- RPC 12.2: Ghi nhận 1 lượt tự luyện câu yếu của Học sinh (cô lập khỏi submissions chính thức)
create or replace function public.record_self_practice_attempt(
  p_pin text,
  p_error_bank_id uuid,
  p_is_correct boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_updated public.error_bank;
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

  update public.error_bank
  set
    self_practice_correct_count = case
      when coalesce(p_is_correct, false) then coalesce(self_practice_correct_count, 0) + 1
      else coalesce(self_practice_correct_count, 0)
    end,
    status = case
      when coalesce(p_is_correct, false) and status = 'new' then 'reviewing'
      else status
    end,
    updated_at = now()
  where id = p_error_bank_id
    and student_id = v_student.id
  returning * into v_updated;

  if v_updated.id is null then
    raise exception 'Không tìm thấy câu yếu thuộc tài khoản của em.';
  end if;

  return jsonb_build_object(
    'id', v_updated.id,
    'status', v_updated.status,
    'self_practice_correct_count', v_updated.self_practice_correct_count,
    'updated_at', v_updated.updated_at
  );
end;
$$;

grant execute on function public.record_self_practice_attempt(text, uuid, boolean) to anon, authenticated;

-- RPC 12.3: Giáo viên xác nhận nhanh / sửa nhãn / duyệt hàng loạt error_bank
create or replace function public.verify_or_edit_error_tags(
  p_ids uuid[],
  p_error_tags text[] default null,
  p_primary_tag text default null,
  p_sub_skill text default null,
  p_teacher_note text default null,
  p_mark_as_teacher_edit boolean default false
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int := 0;
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 then
    return 0;
  end if;

  if p_mark_as_teacher_edit or p_error_tags is not null then
    update public.error_bank
    set
      error_tags = coalesce(p_error_tags, error_tags),
      primary_tag = coalesce(nullif(trim(coalesce(p_primary_tag, '')), ''), p_error_tags[1], primary_tag),
      sub_skill = coalesce(nullif(trim(coalesce(p_sub_skill, '')), ''), sub_skill),
      teacher_note = coalesce(p_teacher_note, teacher_note),
      tag_source = 'teacher',
      tag_verified = true,
      verified_at = now(),
      updated_at = now()
    where id = any(p_ids)
      and teacher_id = auth.uid();
  else
    update public.error_bank
    set
      tag_verified = true,
      verified_at = now(),
      updated_at = now()
    where id = any(p_ids)
      and teacher_id = auth.uid();
  end if;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

grant execute on function public.verify_or_edit_error_tags(
  uuid[], text[], text, text, text, boolean
) to authenticated;

-- ============================================================================
-- Migration 016: Hệ thống Theo dõi Tiến trình 0% -> 100% (5 Cột mốc, 4 Trọng số & 3 Cờ đỏ)
-- ============================================================================
alter table public.students
  add column if not exists baseline_listening int not null default 300,
  add column if not exists baseline_reading int not null default 160,
  add column if not exists buffer_target_score int,
  add column if not exists target_listening int not null default 395,
  add column if not exists target_reading int not null default 255,
  add column if not exists completed_sessions int not null default 0,
  add column if not exists total_sessions int not null default 30,
  add column if not exists vocab_goal_count int not null default 200;

update public.students
set buffer_target_score = coalesce(target_score, 600) + 50
where buffer_target_score is null;

create table if not exists public.student_score_checkpoints (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  checkpoint_type text not null check (checkpoint_type in ('baseline', 'mini_test', 'half_test', 'full_test', 'teacher_eval')),
  session_number int,
  title text not null,
  listening_score int not null check (listening_score >= 5 and listening_score <= 495),
  reading_score int not null check (reading_score >= 5 and reading_score <= 495),
  total_score int generated always as (listening_score + reading_score) stored,
  lucky_guess_rate numeric(5,2),
  is_official_full_test boolean not null default false,
  note text,
  recorded_at timestamptz not null default now()
);

create index if not exists idx_score_checkpoints_student_date
  on public.student_score_checkpoints (student_id, recorded_at desc);

alter table public.student_score_checkpoints enable row level security;

grant select, insert, update, delete on public.student_score_checkpoints to authenticated;

drop policy if exists "Teacher manages score checkpoints of own students" on public.student_score_checkpoints;
create policy "Teacher manages score checkpoints of own students"
  on public.student_score_checkpoints for all to authenticated
  using (
    exists (
      select 1 from public.students st
      where st.id = student_score_checkpoints.student_id
        and st.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.students st
      where st.id = student_score_checkpoints.student_id
        and st.teacher_id = auth.uid()
    )
  );

create or replace function public.get_student_progress_summary(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_checkpoints jsonb;
  v_parts jsonb;
  v_part5_avg_seconds numeric;
  v_part5_count int := 0;
  v_part7_avg_seconds numeric;
  v_total_answered int := 0;
  v_total_submissions int := 0;
  v_global_lucky_rate numeric := 0;
  v_recent_lucky_rate numeric := 0;
  v_last_submission_at timestamptz;
  v_submissions_14d int := 0;
  v_err_total int := 0;
  v_err_mastered int := 0;
  v_err_active int := 0;
  v_err_verified int := 0;
  v_err_repeat int := 0;
  v_vocab_approved int := 0;
  v_vocab_mastered int := 0;
  v_vocab_overdue int := 0;
  v_gravity_recent_acc numeric;
  v_gravity_games_count int := 0;
  v_reading_total_sections int := 0;
  v_reading_completed_sections int := 0;
begin
  if p_pin is null or length(trim(p_pin)) = 0 then
    raise exception 'Thiếu mã PIN học sinh.';
  end if;

  select * into v_student
  from public.students
  where trim(upper(pin_code)) = trim(upper(p_pin))
  order by created_at asc
  limit 1;

  if v_student is null then
    raise exception 'Không tìm thấy học sinh với mã PIN này.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', cp.id,
      'student_id', cp.student_id,
      'checkpoint_type', cp.checkpoint_type,
      'session_number', cp.session_number,
      'title', cp.title,
      'listening_score', cp.listening_score,
      'reading_score', cp.reading_score,
      'total_score', cp.total_score,
      'lucky_guess_rate', cp.lucky_guess_rate,
      'is_official_full_test', cp.is_official_full_test,
      'note', cp.note,
      'recorded_at', cp.recorded_at
    ) order by cp.recorded_at desc
  ), '[]'::jsonb)
  into v_checkpoints
  from public.student_score_checkpoints cp
  where cp.student_id = v_student.id;

  with part_stats as (
    select
      q.part,
      count(*)::int as answered,
      count(*) filter (where sa.is_correct)::int as raw_correct,
      coalesce(sum(
        case
          when sa.is_correct and coalesce(sa.is_lucky_guess, false) then 0.5
          when sa.is_correct then 1.0
          else 0.0
        end
      ), 0)::numeric as real_correct_credits,
      count(*) filter (where coalesce(sa.is_lucky_guess, false))::int as lucky_guess_count,
      avg(sa.time_spent_seconds) filter (where sa.time_spent_seconds is not null and sa.time_spent_seconds >= 0)::numeric as avg_seconds
    from public.submission_answers sa
    join public.submissions sub on sub.id = sa.submission_id
    join public.questions q on q.id = sa.question_id
    where sub.student_id = v_student.id
      and q.part between 1 and 7
    group by q.part
  )
  select coalesce(jsonb_object_agg(
    ps.part::text,
    jsonb_build_object(
      'part', ps.part,
      'answered', ps.answered,
      'raw_correct', ps.raw_correct,
      'real_correct_credits', round(ps.real_correct_credits, 2),
      'lucky_guess_count', ps.lucky_guess_count,
      'raw_accuracy', coalesce(round((ps.raw_correct * 100.0 / nullif(ps.answered, 0))::numeric, 2), 0),
      'real_accuracy', coalesce(round((ps.real_correct_credits * 100.0 / nullif(ps.answered, 0))::numeric, 2), 0),
      'avg_seconds', case when ps.avg_seconds is null then null else round(ps.avg_seconds, 2) end
    )
  ), '{}'::jsonb)
  into v_parts
  from part_stats ps;

  select
    count(*) filter (where q.part = 5)::int,
    round(avg(sa.time_spent_seconds) filter (where q.part = 5 and sa.time_spent_seconds is not null and sa.time_spent_seconds >= 0)::numeric, 2),
    round(avg(sa.time_spent_seconds) filter (where q.part = 7 and sa.time_spent_seconds is not null and sa.time_spent_seconds >= 0)::numeric, 2),
    count(*)::int,
    coalesce(round((count(*) filter (where coalesce(sa.is_lucky_guess, false)) * 100.0 / nullif(count(*), 0))::numeric, 2), 0)
  into
    v_part5_count,
    v_part5_avg_seconds,
    v_part7_avg_seconds,
    v_total_answered,
    v_global_lucky_rate
  from public.submission_answers sa
  join public.submissions sub on sub.id = sa.submission_id
  join public.questions q on q.id = sa.question_id
  where sub.student_id = v_student.id;

  select
    count(*)::int,
    max(submitted_at),
    count(*) filter (where submitted_at >= now() - interval '14 days')::int
  into v_total_submissions, v_last_submission_at, v_submissions_14d
  from public.submissions
  where student_id = v_student.id;

  with recent_subs as (
    select id
    from public.submissions
    where student_id = v_student.id
    order by submitted_at desc
    limit 3
  )
  select coalesce(round((count(*) filter (where coalesce(sa.is_lucky_guess, false)) * 100.0 / nullif(count(*), 0))::numeric, 2), 0)
  into v_recent_lucky_rate
  from public.submission_answers sa
  join recent_subs rs on rs.id = sa.submission_id;

  select
    count(*)::int,
    count(*) filter (where status = 'mastered')::int,
    count(*) filter (where status in ('new', 'reviewing'))::int,
    count(*) filter (where coalesce(tag_verified, false) = true)::int,
    count(*) filter (where coalesce(wrong_count, 1) >= 2)::int
  into v_err_total, v_err_mastered, v_err_active, v_err_verified, v_err_repeat
  from public.error_bank
  where student_id = v_student.id;

  select
    count(*) filter (where coalesce(status, 'approved') = 'approved')::int,
    count(*) filter (where coalesce(status, 'approved') = 'approved' and mastery_level >= 2)::int,
    count(*) filter (where coalesce(status, 'approved') = 'approved' and next_review_at <= now())::int
  into v_vocab_approved, v_vocab_mastered, v_vocab_overdue
  from public.vocab_cards
  where student_id = v_student.id;

  select count(*)::int
  into v_gravity_games_count
  from public.vocab_game_sessions
  where student_id = v_student.id
    and game_type = 'gravity';

  with recent_gravity as (
    select accuracy
    from public.vocab_game_sessions
    where student_id = v_student.id
      and game_type = 'gravity'
      and accuracy is not null
    order by played_at desc
    limit 3
  )
  select case when count(*) > 0 then round(avg(accuracy)::numeric, 2) else null end
  into v_gravity_recent_acc
  from recent_gravity;

  with assigned_books as (
    select b.id
    from public.reading_books b
    where b.status = 'published'
      and (b.teacher_id is null or b.teacher_id = v_student.teacher_id)
      and (
        jsonb_array_length(coalesce(b.assigned_student_ids, '[]'::jsonb)) = 0
        or coalesce(b.assigned_student_ids, '[]'::jsonb) ? (v_student.id::text)
      )
  )
  select
    count(rs.id)::int,
    count(distinct rsub.section_id) filter (where rsub.status in ('submitted', 'reviewed'))::int
  into v_reading_total_sections, v_reading_completed_sections
  from public.reading_sections rs
  join assigned_books ab on ab.id = rs.book_id
  left join public.reading_submissions rsub
    on rsub.section_id = rs.id
   and rsub.student_id = v_student.id;

  return jsonb_build_object(
    'student_profile', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'baseline_listening', coalesce(v_student.baseline_listening, 300),
      'baseline_reading', coalesce(v_student.baseline_reading, 160),
      'current_listening', coalesce(v_student.current_listening, 300),
      'current_reading', coalesce(v_student.current_reading, 160),
      'target_score', coalesce(v_student.target_score, 600),
      'buffer_target_score', coalesce(v_student.buffer_target_score, coalesce(v_student.target_score, 600) + 50),
      'target_listening', coalesce(v_student.target_listening, 395),
      'target_reading', coalesce(v_student.target_reading, 255),
      'completed_sessions', coalesce(v_student.completed_sessions, 0),
      'total_sessions', greatest(1, coalesce(v_student.total_sessions, 30)),
      'vocab_goal_count', greatest(50, coalesce(v_student.vocab_goal_count, 200))
    ),
    'checkpoints', v_checkpoints,
    'cbt_metrics', jsonb_build_object(
      'parts', v_parts,
      'part5_avg_seconds', v_part5_avg_seconds,
      'part5_question_count', v_part5_count,
      'part7_avg_seconds', v_part7_avg_seconds,
      'total_answered_questions', v_total_answered,
      'total_submissions', v_total_submissions,
      'global_lucky_guess_rate', coalesce(v_global_lucky_rate, 0),
      'recent_lucky_guess_rate', coalesce(v_recent_lucky_rate, 0),
      'last_submission_at', v_last_submission_at,
      'submissions_last_14_days', v_submissions_14d
    ),
    'error_bank_summary', jsonb_build_object(
      'total_errors', v_err_total,
      'mastered_count', v_err_mastered,
      'active_count', v_err_active,
      'verified_count', v_err_verified,
      'repeat_error_count', v_err_repeat
    ),
    'vocab_habit_summary', jsonb_build_object(
      'approved_total', v_vocab_approved,
      'mastered_vocab_count', v_vocab_mastered,
      'overdue_srs_count', v_vocab_overdue,
      'gravity_recent_accuracy', v_gravity_recent_acc,
      'gravity_games_count', v_gravity_games_count
    ),
    'reading_habit_summary', jsonb_build_object(
      'total_assigned_sections', v_reading_total_sections,
      'completed_sections_count', v_reading_completed_sections
    )
  );
end;
$$;

grant execute on function public.get_student_progress_summary(text) to anon, authenticated;

-- Làm mới PostgREST schema cache ngay sau khi chạy migration
notify pgrst, 'reload schema';


-- =============================================================================
-- =============================================================================
-- Migration: 3-Tier Transfer-Verified Mastery for Error Bank & Pillar 3
-- 100% IDEMPOTENT & BACKWARD-COMPATIBLE (Safe to re-run multiple times)
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Mở rộng bảng questions: lưu target_tags cho mọi câu hỏi (cả đúng lẫn sai)
-- -----------------------------------------------------------------------------
alter table public.questions
  add column if not exists target_tags text[] not null default '{}';

-- -----------------------------------------------------------------------------
-- 2. Mở rộng bảng error_bank: hỗ trợ 5 trạng thái & khóa giãn cách 24h (Tầng 1)
-- -----------------------------------------------------------------------------
do $$
declare
  v_con record;
begin
  if to_regclass('public.error_bank') is not null then
    for v_con in
      select c.conname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public'
        and t.relname = 'error_bank'
        and c.contype = 'c'
        and pg_get_constraintdef(c.oid) ilike '%status%'
    loop
      execute format('alter table public.error_bank drop constraint if exists %I', v_con.conname);
    end loop;

    alter table public.error_bank
      add constraint error_bank_status_check
      check (status in ('new', 'reviewing', 'resolved', 'mastered', 'relapsed'));

    alter table public.error_bank
      add column if not exists unlock_review_at timestamptz,
      add column if not exists resolved_at timestamptz,
      add column if not exists review_pass_count integer not null default 0,
      add column if not exists last_review_verified_reason boolean not null default false,
      add column if not exists mastery_threshold integer not null default 2,
      add column if not exists mastered_at timestamptz;

    -- Tương thích ngược: giữ nguyên dữ liệu đã chốt mastered trước đây
    update public.error_bank
    set resolved_at = coalesce(mastered_at, updated_at, created_at),
        mastered_at = coalesce(mastered_at, updated_at, created_at)
    where status = 'mastered'
      and (resolved_at is null or mastered_at is null);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Bảng nhật ký lượt làm theo Nhãn kỹ năng (student_tag_attempts)
-- -----------------------------------------------------------------------------
create table if not exists public.student_tag_attempts (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  tag_id text not null,
  question_id uuid references public.questions(id) on delete set null,
  assignment_id uuid references public.assignments(id) on delete set null,
  submission_id uuid references public.submissions(id) on delete cascade,
  part integer check (part is null or part between 1 and 7),
  is_correct boolean not null default false,
  is_unseen boolean not null default false,
  is_interleaved boolean not null default false,
  is_lucky_guess boolean not null default false,
  time_spent_seconds integer not null default 0,
  audio_replay_count integer not null default 0,
  meets_cbt_threshold boolean not null default false,
  attempt_date date not null default ((now() at time zone 'Asia/Ho_Chi_Minh')::date),
  attempted_at timestamptz not null default now()
);

create index if not exists idx_student_tag_attempts_lookup
  on public.student_tag_attempts (student_id, tag_id, attempted_at desc);

create index if not exists idx_student_tag_attempts_question
  on public.student_tag_attempts (student_id, question_id);

-- -----------------------------------------------------------------------------
-- 4. Bảng tổng hợp Làm chủ Chuyển giao theo Nhãn (student_tag_mastery)
-- -----------------------------------------------------------------------------
create table if not exists public.student_tag_mastery (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  tag_id text not null,
  status text not null default 'weak'
    check (status in ('weak', 'resolved_only', 'in_transfer', 'mastered', 'relapsed')),
  total_old_errors integer not null default 0,
  resolved_old_errors integer not null default 0,
  transfer_valid_passes integer not null default 0,
  transfer_distinct_days integer not null default 0,
  recent_unseen_accuracy numeric(5,2),
  mastered_at timestamptz,
  relapsed_at timestamptz,
  relapse_count integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint uq_student_tag_mastery_student_tag unique (student_id, tag_id)
);

create index if not exists idx_student_tag_mastery_status
  on public.student_tag_mastery (student_id, status);

-- -----------------------------------------------------------------------------
-- 5. RLS, Grants & Realtime cho 2 bảng mới
-- -----------------------------------------------------------------------------
alter table public.student_tag_attempts enable row level security;
alter table public.student_tag_mastery enable row level security;

grant select, insert, update, delete on public.student_tag_attempts to anon, authenticated, service_role;
grant select, insert, update, delete on public.student_tag_mastery to anon, authenticated, service_role;

drop policy if exists "student_pin_select_student_tag_attempts" on public.student_tag_attempts;
create policy "student_pin_select_student_tag_attempts"
  on public.student_tag_attempts for select to anon, authenticated using (true);

drop policy if exists "student_pin_insert_student_tag_attempts" on public.student_tag_attempts;
create policy "student_pin_insert_student_tag_attempts"
  on public.student_tag_attempts for insert to anon, authenticated with check (true);

drop policy if exists "student_pin_select_student_tag_mastery" on public.student_tag_mastery;
create policy "student_pin_select_student_tag_mastery"
  on public.student_tag_mastery for select to anon, authenticated using (true);

drop policy if exists "student_pin_upsert_student_tag_mastery" on public.student_tag_mastery;
create policy "student_pin_upsert_student_tag_mastery"
  on public.student_tag_mastery for all to anon, authenticated using (true) with check (true);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.student_tag_attempts;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.student_tag_mastery;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Hàm recompute_student_tag_mastery: Thuật toán chuyển giao 3 tầng chuẩn SQL
-- -----------------------------------------------------------------------------
create or replace function public.recompute_student_tag_mastery(
  p_student_id uuid,
  p_tag_id text
)
returns public.student_tag_mastery
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_prev public.student_tag_mastery;
  v_total_old int := 0;
  v_resolved_old int := 0;
  v_valid_passes int := 0;
  v_distinct_days int := 0;
  v_has_interleaved boolean := false;
  v_recent_acc numeric(5,2) := null;
  v_last3_has_wrong boolean := false;
  v_relapse_triggered boolean := false;
  v_next_status text := 'weak';
  v_mastered_at timestamptz := null;
  v_relapsed_at timestamptz := null;
  v_relapse_count int := 0;
  v_since_ts timestamptz := null;
  v_post_mastered_same_sub_wrongs int := 0;
  v_last4_total int := 0;
  v_last4_after_mastered int := 0;
  v_result public.student_tag_mastery;
begin
  if p_student_id is null or nullif(trim(coalesce(p_tag_id, '')), '') is null then
    return null;
  end if;

  select id, teacher_id into v_student
  from public.students
  where id = p_student_id
  limit 1;

  if not found then
    return null;
  end if;

  select * into v_prev
  from public.student_tag_mastery
  where student_id = p_student_id
    and tag_id = p_tag_id
  limit 1;

  -- Đếm câu cũ trên error_bank gắn nhãn này
  select
    count(*)::int,
    count(*) filter (where eb.status in ('resolved', 'mastered'))::int
  into v_total_old, v_resolved_old
  from public.error_bank eb
  where eb.student_id = p_student_id
    and (
      eb.primary_tag = p_tag_id
      or p_tag_id = any(coalesce(eb.error_tags, '{}'::text[]))
    );

  -- Độ chính xác 4 câu MỚI (unseen) gần nhất
  with last4 as (
    select a.is_correct, a.attempted_at
    from public.student_tag_attempts a
    where a.student_id = p_student_id
      and a.tag_id = p_tag_id
      and a.is_unseen = true
    order by a.attempted_at desc
    limit 4
  )
  select
    count(*)::int,
    case when count(*) > 0
      then round((count(*) filter (where is_correct) * 100.0 / count(*))::numeric, 2)
      else null
    end,
    count(*) filter (
      where v_prev.mastered_at is not null and attempted_at > v_prev.mastered_at
    )::int
  into v_last4_total, v_recent_acc, v_last4_after_mastered
  from last4;

  -- Kiểm tra 3 câu MỚI gần nhất có câu sai không
  with last3 as (
    select a.is_correct
    from public.student_tag_attempts a
    where a.student_id = p_student_id
      and a.tag_id = p_tag_id
      and a.is_unseen = true
    order by a.attempted_at desc
    limit 3
  )
  select exists(select 1 from last3 where is_correct = false)
  into v_last3_has_wrong;

  v_mastered_at := v_prev.mastered_at;
  v_relapsed_at := v_prev.relapsed_at;
  v_relapse_count := coalesce(v_prev.relapse_count, 0);

  -- Nếu đang trong trạng thái relapsed, chỉ tính lượt chuyển giao sau thời điểm relapsed_at
  if v_prev.status = 'relapsed' and v_prev.relapsed_at is not null then
    v_since_ts := v_prev.relapsed_at;
  end if;

  -- Chống cày Blocked Drill 1 ngày:
  -- + Mọi lượt interleaved đạt chuẩn CBT đều tính là lượt pass hợp lệ
  -- + Các lượt không interleaved (blocked drill) chỉ tính TỐI ĐA 1 lượt/ngày/nhãn
  with qualifying as (
    select a.*
    from public.student_tag_attempts a
    where a.student_id = p_student_id
      and a.tag_id = p_tag_id
      and a.is_unseen = true
      and a.is_correct = true
      and a.is_lucky_guess = false
      and a.meets_cbt_threshold = true
      and (v_since_ts is null or a.attempted_at > v_since_ts)
  ),
  interleaved_passes as (
    select count(*)::int as cnt
    from qualifying
    where is_interleaved = true
  ),
  blocked_capped_passes as (
    select count(distinct attempt_date)::int as cnt
    from qualifying
    where is_interleaved = false
  ),
  days_agg as (
    select
      count(distinct attempt_date)::int as distinct_days,
      bool_or(is_interleaved) as any_interleaved
    from qualifying
  )
  select
    coalesce((select cnt from interleaved_passes), 0) + coalesce((select cnt from blocked_capped_passes), 0),
    coalesce((select distinct_days from days_agg), 0),
    coalesce((select any_interleaved from days_agg), false)
  into v_valid_passes, v_distinct_days, v_has_interleaved;

  -- Kiểm tra luật Tái phát (Tầng 3) nếu từng đạt Mastered trước đó
  if v_prev.status = 'mastered' or (
    v_prev.mastered_at is not null
    and (v_prev.relapsed_at is null or v_prev.mastered_at >= v_prev.relapsed_at)
  ) then
    select coalesce(max(cnt), 0)::int
    into v_post_mastered_same_sub_wrongs
    from (
      select count(*)::int as cnt
      from public.student_tag_attempts a
      where a.student_id = p_student_id
        and a.tag_id = p_tag_id
        and a.is_unseen = true
        and a.is_correct = false
        and v_prev.mastered_at is not null
        and a.attempted_at > v_prev.mastered_at
        and a.submission_id is not null
      group by a.submission_id
    ) sub_wrongs;

    if v_post_mastered_same_sub_wrongs >= 2
       or (v_last4_total >= 4 and v_last4_after_mastered >= 1 and coalesce(v_recent_acc, 100) < 70) then
      v_relapse_triggered := true;
    end if;
  end if;

  if v_relapse_triggered then
    v_next_status := 'relapsed';
    v_relapsed_at := now();
    v_relapse_count := v_relapse_count + 1;
  elsif v_prev.status = 'relapsed' then
    -- Đang tái phát: cần đạt lại >= 2 lượt pass câu mới hợp lệ ở >= 2 ngày khác nhau sau lúc tái phát
    if v_valid_passes >= 2 and v_distinct_days >= 2 and not v_last3_has_wrong then
      v_next_status := 'mastered';
      v_mastered_at := now();
    else
      v_next_status := 'relapsed';
    end if;
  elsif (v_valid_passes >= 3 or (v_valid_passes >= 2 and v_has_interleaved))
        and v_distinct_days >= 2
        and not v_last3_has_wrong then
    v_next_status := 'mastered';
    v_mastered_at := coalesce(v_prev.mastered_at, now());
  elsif v_prev.status = 'mastered' and not v_relapse_triggered then
    -- Bảo toàn tương thích ngược nếu đã từng chốt mastered mà chưa tái phát
    v_next_status := 'mastered';
    v_mastered_at := coalesce(v_prev.mastered_at, now());
  elsif v_valid_passes > 0 then
    v_next_status := 'in_transfer';
  elsif v_total_old > 0 and v_resolved_old >= v_total_old then
    v_next_status := 'resolved_only';
  else
    v_next_status := 'weak';
  end if;

  insert into public.student_tag_mastery (
    teacher_id, student_id, tag_id, status,
    total_old_errors, resolved_old_errors,
    transfer_valid_passes, transfer_distinct_days,
    recent_unseen_accuracy, mastered_at, relapsed_at, relapse_count, updated_at
  ) values (
    v_student.teacher_id, p_student_id, p_tag_id, v_next_status,
    v_total_old, v_resolved_old,
    v_valid_passes, v_distinct_days,
    v_recent_acc, v_mastered_at, v_relapsed_at, v_relapse_count, now()
  )
  on conflict (student_id, tag_id) do update
  set
    teacher_id = excluded.teacher_id,
    status = excluded.status,
    total_old_errors = excluded.total_old_errors,
    resolved_old_errors = excluded.resolved_old_errors,
    transfer_valid_passes = excluded.transfer_valid_passes,
    transfer_distinct_days = excluded.transfer_distinct_days,
    recent_unseen_accuracy = excluded.recent_unseen_accuracy,
    mastered_at = excluded.mastered_at,
    relapsed_at = excluded.relapsed_at,
    relapse_count = excluded.relapse_count,
    updated_at = now()
  returning * into v_result;

  -- Đồng bộ trạng thái trên bảng error_bank cho các câu có primary_tag = p_tag_id
  if v_next_status = 'mastered' then
    update public.error_bank
    set status = 'mastered',
        mastered_at = coalesce(mastered_at, v_mastered_at, now()),
        updated_at = now()
    where student_id = p_student_id
      and primary_tag = p_tag_id
      and status in ('resolved', 'relapsed');
  elsif v_next_status = 'relapsed' then
    update public.error_bank
    set status = 'relapsed',
        mastered_at = null,
        updated_at = now()
    where student_id = p_student_id
      and primary_tag = p_tag_id
      and status = 'mastered';
  end if;

  return v_result;
end;
$$;

grant execute on function public.recompute_student_tag_mastery(uuid, text) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. Cập nhật sync_student_question_outcomes (gắn khóa 24h khi sai/khoanh đại)
-- -----------------------------------------------------------------------------
create or replace function public.sync_student_question_outcomes(
  p_student_id uuid,
  p_outcomes jsonb,
  p_mastery_threshold integer default 2
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_student record;
  v_q record;
  v_existing record;
  v_q_id uuid;
  v_eb_id uuid;
  v_assignment_id uuid;
  v_is_correct boolean;
  v_is_lucky boolean;
  v_selected text;
  v_part integer;
  v_threshold integer;
  v_now timestamptz := now();
  v_synced_count integer := 0;
  v_reopened_ids uuid[] := '{}';
  v_err_tags text[];
  v_auto_tags text[];
begin
  select id, teacher_id, name into v_student
  from public.students
  where id = p_student_id
  limit 1;

  if not found then
    return jsonb_build_object(
      'synced_count', 0,
      'newly_mastered_ids', '[]'::jsonb,
      'reopened_ids', '[]'::jsonb
    );
  end if;

  v_threshold := greatest(1, least(5, coalesce(p_mastery_threshold, 2)));

  for v_item in
    select value from jsonb_array_elements(coalesce(p_outcomes, '[]'::jsonb))
  loop
    v_q_id := nullif(trim(coalesce(v_item->>'question_id', '')), '')::uuid;
    v_eb_id := nullif(trim(coalesce(v_item->>'error_bank_id', '')), '')::uuid;
    v_assignment_id := nullif(trim(coalesce(v_item->>'assignment_id', '')), '')::uuid;
    v_is_correct := coalesce((v_item->>'is_correct')::boolean, false);
    v_is_lucky := coalesce((v_item->>'is_lucky_guess')::boolean, false);
    v_selected := nullif(trim(coalesce(v_item->>'selected_option', '')), '');

    select * into v_existing
    from public.error_bank eb
    where eb.student_id = p_student_id
      and (
        (v_eb_id is not null and eb.id = v_eb_id)
        or (v_q_id is not null and eb.question_id = v_q_id)
      )
    order by eb.created_at desc
    limit 1;

    if (not v_is_correct) or v_is_lucky then
      select * into v_q from public.questions q where q.id = v_q_id limit 1;
      v_part := coalesce(nullif(v_item->>'part', '')::integer, v_q.part, v_existing.part, 5);

      select coalesce(array_agg(elem::text), '{}'::text[]) into v_err_tags
      from jsonb_array_elements_text(coalesce(v_item->'error_tags', '[]'::jsonb)) as elem;

      select coalesce(array_agg(elem::text), v_err_tags) into v_auto_tags
      from jsonb_array_elements_text(coalesce(v_item->'auto_tags', v_item->'error_tags', '[]'::jsonb)) as elem;

      if v_existing.id is null then
        insert into public.error_bank (
          teacher_id, student_id, question_id, assignment_id, source_label, part,
          question_text, passage_text, audio_script, audio_url, group_id,
          options, correct_option, selected_option, last_selected_option, last_is_lucky_guess,
          explanation, evidence_sentence, error_tags, primary_tag, auto_tags,
          tag_source, tag_verified, auto_confidence, auto_tag_reason, diagnostic_evidence, sub_skill,
          wrong_count, self_practice_correct_count, consecutive_correct_count,
          mastery_threshold, unlock_review_at, mastered_at, teacher_note, status, updated_at
        )
        values (
          v_student.teacher_id, p_student_id, v_q_id, coalesce(v_assignment_id, v_q.assignment_id),
          coalesce(nullif(v_item->>'source_label', ''), v_q.source_label, 'Bài tập'),
          v_part, coalesce(nullif(v_item->>'question_text', ''), v_q.question_text, ''),
          coalesce(v_item->>'passage_text', v_q.passage_text),
          coalesce(v_item->>'audio_script', v_q.audio_script),
          coalesce(v_item->>'audio_url', v_q.audio_url),
          coalesce(nullif(v_item->>'group_id', '')::text, v_q.group_id),
          coalesce(v_item->'options', v_q.options, '{}'::jsonb),
          coalesce(nullif(v_item->>'correct_option', ''), v_q.correct_option, 'A'),
          v_selected, v_selected, v_is_lucky,
          coalesce(v_item->>'explanation', v_q.explanation, ''),
          coalesce(v_item->>'evidence_sentence', v_q.evidence_sentence),
          v_err_tags, nullif(v_item->>'primary_tag', ''), v_auto_tags,
          'auto', false, nullif(v_item->>'auto_confidence', '')::numeric,
          v_item->>'auto_tag_reason', v_item->'diagnostic_evidence', v_item->>'sub_skill',
          1, 0, 0, v_threshold, v_now + interval '24 hours', null,
          case when v_is_lucky and v_is_correct then 'Học sinh tự tích Khoanh đại — đã tự động đưa vào Kho câu yếu.' else '' end,
          'new', v_now
        );
      else
        if v_existing.status = 'mastered' then
          v_reopened_ids := array_append(v_reopened_ids, v_existing.id);
        end if;

        update public.error_bank
        set
          assignment_id = coalesce(v_assignment_id, assignment_id),
          selected_option = coalesce(v_selected, selected_option),
          last_selected_option = coalesce(v_selected, last_selected_option),
          last_is_lucky_guess = v_is_lucky,
          wrong_count = coalesce(wrong_count, 0) + 1,
          consecutive_correct_count = 0,
          unlock_review_at = v_now + interval '24 hours',
          last_review_verified_reason = false,
          mastered_at = null,
          status = case when v_existing.status in ('mastered', 'resolved') then 'relapsed' else coalesce(v_existing.status, 'new') end,
          error_tags = case when coalesce(v_existing.tag_verified, false) then error_tags else (case when array_length(v_err_tags, 1) > 0 then v_err_tags else error_tags end) end,
          primary_tag = case when coalesce(v_existing.tag_verified, false) then primary_tag else coalesce(nullif(v_item->>'primary_tag', ''), primary_tag) end,
          auto_tags = case when array_length(v_auto_tags, 1) > 0 then v_auto_tags else auto_tags end,
          updated_at = v_now
        where id = v_existing.id;
      end if;
      v_synced_count := v_synced_count + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'synced_count', v_synced_count,
    'newly_mastered_ids', '[]'::jsonb,
    'reopened_ids', to_jsonb(v_reopened_ids)
  );
end;
$$;

grant execute on function public.sync_student_question_outcomes(uuid, jsonb, integer) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 8. RPC Mới (Tầng 1): record_error_review_attempt — BẮT BUỘC kiểm tra khóa 24h tại server
-- -----------------------------------------------------------------------------
create or replace function public.record_error_review_attempt(
  p_pin text,
  p_error_bank_id uuid,
  p_is_correct boolean,
  p_verified_reason boolean default false,
  p_is_lucky_guess boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_err public.error_bank;
  v_updated public.error_bank;
  v_now timestamptz := now();
  v_tag text;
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

  select * into v_err
  from public.error_bank
  where id = p_error_bank_id
    and student_id = v_student.id
  limit 1;

  if v_err.id is null then
    raise exception 'Không tìm thấy câu yếu thuộc tài khoản của em.';
  end if;

  -- RÀO CHẮN SERVER: Nếu chưa qua khóa 24 giờ thì từ chối nâng trạng thái
  if v_err.unlock_review_at is not null and v_now < v_err.unlock_review_at then
    return jsonb_build_object(
      'id', v_err.id,
      'locked', true,
      'unlock_review_at', v_err.unlock_review_at,
      'status', v_err.status,
      'resolved_at', v_err.resolved_at,
      'review_pass_count', coalesce(v_err.review_pass_count, 0),
      'last_review_verified_reason', coalesce(v_err.last_review_verified_reason, false),
      'message', 'Câu này đang trong thời gian giãn cách 24 giờ để tránh học vẹt.'
    );
  end if;

  if coalesce(p_is_correct, false)
     and coalesce(p_verified_reason, false)
     and not coalesce(p_is_lucky_guess, false) then
    -- Tầng 1: CHỈ nâng lên resolved (TUYỆT ĐỐI không tự lên mastered từ câu cũ)
    update public.error_bank
    set
      status = case when status = 'mastered' then 'mastered' else 'resolved' end,
      resolved_at = coalesce(resolved_at, v_now),
      review_pass_count = coalesce(review_pass_count, 0) + 1,
      self_practice_correct_count = coalesce(self_practice_correct_count, 0) + 1,
      consecutive_correct_count = coalesce(consecutive_correct_count, 0) + 1,
      last_review_verified_reason = true,
      last_is_lucky_guess = false,
      updated_at = v_now
    where id = v_err.id
    returning * into v_updated;
  else
    -- Làm sai lại hoặc khoanh đại / chưa xác nhận lý do -> giữ reviewing và khóa lại 24h nếu sai
    update public.error_bank
    set
      status = case when coalesce(p_is_correct, false) then status else 'reviewing' end,
      wrong_count = case when coalesce(p_is_correct, false) then coalesce(wrong_count, 1) else coalesce(wrong_count, 1) + 1 end,
      consecutive_correct_count = case when coalesce(p_is_correct, false) then coalesce(consecutive_correct_count, 0) else 0 end,
      last_review_verified_reason = false,
      unlock_review_at = case when coalesce(p_is_correct, false) then unlock_review_at else v_now + interval '24 hours' end,
      updated_at = v_now
    where id = v_err.id
    returning * into v_updated;
  end if;

  -- Cập nhật thống kê nhãn kỹ năng liên quan
  if v_updated.primary_tag is not null then
    perform public.recompute_student_tag_mastery(v_student.id, v_updated.primary_tag);
  end if;
  if v_updated.error_tags is not null then
    foreach v_tag in array v_updated.error_tags
    loop
      if v_tag <> coalesce(v_updated.primary_tag, '') and v_tag not like 'beh_%' then
        perform public.recompute_student_tag_mastery(v_student.id, v_tag);
      end if;
    end loop;
  end if;

  return jsonb_build_object(
    'id', v_updated.id,
    'locked', false,
    'unlock_review_at', v_updated.unlock_review_at,
    'status', v_updated.status,
    'resolved_at', v_updated.resolved_at,
    'review_pass_count', coalesce(v_updated.review_pass_count, 0),
    'last_review_verified_reason', coalesce(v_updated.last_review_verified_reason, false),
    'consecutive_correct_count', coalesce(v_updated.consecutive_correct_count, 0),
    'updated_at', v_updated.updated_at
  );
end;
$$;

grant execute on function public.record_error_review_attempt(text, uuid, boolean, boolean, boolean) to anon, authenticated, service_role;

-- Nút "Mở khóa sớm (GV)" dành riêng cho giáo viên chữa bài trực tiếp trên lớp
create or replace function public.unlock_error_review_early(
  p_error_bank_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated public.error_bank;
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  update public.error_bank
  set unlock_review_at = now(),
      updated_at = now()
  where id = p_error_bank_id
    and teacher_id = auth.uid()
  returning * into v_updated;

  if v_updated.id is null then
    raise exception 'Không tìm thấy câu yếu thuộc quyền quản lý của giáo viên.';
  end if;

  return jsonb_build_object(
    'id', v_updated.id,
    'unlock_review_at', v_updated.unlock_review_at,
    'status', v_updated.status
  );
end;
$$;

grant execute on function public.unlock_error_review_early(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 9. Cập nhật submit_student_exam: khóa 24h câu sai + lưu tag_attempts & Transfer Mastery
-- -----------------------------------------------------------------------------
drop function if exists public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb
);
drop function if exists public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb
);
drop function if exists public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb, jsonb
);

create or replace function public.submit_student_exam(
  p_code text,
  p_pin text,
  p_started_at timestamptz,
  p_total_seconds integer,
  p_tab_switch_count integer,
  p_time_log_by_part jsonb,
  p_answers jsonb,
  p_auto_analysis jsonb default '[]'::jsonb,
  p_tag_attempts jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assign record;
  v_student record;
  v_submission_id uuid;
  v_q record;
  v_ans jsonb;
  v_ana jsonb;
  v_tag_item jsonb;
  v_selected text;
  v_initial text;
  v_text_answer text;
  v_multi_selected jsonb;
  v_q_format text;
  v_is_correct boolean;
  v_is_lucky boolean;
  v_time_spent int;
  v_changes int;
  v_replays int;
  v_score_correct int := 0;
  v_score_total int := 0;
  v_existing_err record;
  v_review_items jsonb := '[]'::jsonb;
  v_auto_tags_json jsonb;
  v_auto_tags_arr text[];
  v_primary_tag text;
  v_sub_skill text;
  v_confidence numeric(3,2);
  v_reason text;
  v_diagnostic_evidence jsonb;
  v_merged_tags text[];
  v_beh_tag text;
  v_track text;
  v_scale_type text := 'toeic_raw';
  v_scaled_score numeric(4,2) := null;
  v_is_estimated_band boolean := false;
  v_primary_skill_section text := 'reading';
  v_listening_count int := 0;
  v_reading_count int := 0;
  v_breakdown jsonb := '{}'::jsonb;
  v_bk_cur jsonb;
  v_bk_correct int;
  v_bk_total int;
  v_stu_multi text[];
  v_exp_multi text[];
  v_latest_tags jsonb;
  v_latest_reason text;
  v_latest_primary text;
  v_now timestamptz := now();
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_seen_before boolean;
  v_q_tag_list text[];
  v_tag text;
  v_touched_tags text[] := '{}';
  v_is_interleaved boolean;
  v_meets_cbt boolean;
begin
  select * into v_assign
  from public.assignments
  where lower(code) = lower(trim(p_code))
  limit 1;

  if v_assign is null then
    raise exception 'Không tìm thấy bài tập.';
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
      or (
        v_assign.student_id is null
        and jsonb_array_length(coalesce(v_assign.target_class_ids, '[]'::jsonb)) = 0
        and jsonb_array_length(coalesce(v_assign.assigned_student_ids, '[]'::jsonb)) = 0
      )
    )
  order by s.created_at asc
  limit 1;

  if v_student is null then
    raise exception 'Mã PIN không hợp lệ hoặc bạn không có quyền nộp bài này.';
  end if;

  insert into public.submissions (
    assignment_id, student_id, started_at, submitted_at,
    total_seconds, score_correct, score_total, tab_switch_count,
    time_log_by_part, status
  )
  values (
    v_assign.id, v_student.id, coalesce(p_started_at, v_now), v_now,
    greatest(0, p_total_seconds), 0, 0, greatest(0, p_tab_switch_count),
    coalesce(p_time_log_by_part, '{}'::jsonb), 'submitted'
  )
  returning id into v_submission_id;

  for v_q in
    select * from public.questions where assignment_id = v_assign.id order by order_index asc
  loop
    v_score_total := v_score_total + 1;
    v_q_format := coalesce(v_q.question_format, 'mcq_single');

    if v_q.skill_section = 'listening' then
      v_listening_count := v_listening_count + 1;
    else
      v_reading_count := v_reading_count + 1;
    end if;

    -- Kiểm tra xem câu hỏi này học sinh đã từng gặp TRƯỚC lần nộp này chưa
    select (
      exists (
        select 1 from public.submission_answers sa
        join public.submissions sub on sub.id = sa.submission_id
        where sub.student_id = v_student.id
          and sub.id <> v_submission_id
          and sa.question_id = v_q.id
      )
      or exists (
        select 1 from public.error_bank eb
        where eb.student_id = v_student.id
          and eb.question_id = v_q.id
      )
    ) into v_seen_before;

    select elem into v_ans
    from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) elem
    where (elem->>'question_id')::uuid = v_q.id
    limit 1;

    v_selected := nullif(trim(coalesce(v_ans->>'selected_option', '')), '');
    v_initial := nullif(trim(coalesce(v_ans->>'initial_option', '')), '');
    v_text_answer := nullif(trim(coalesce(v_ans->>'text_answer', '')), '');
    v_multi_selected := case
      when v_ans ? 'multi_selected_options' and jsonb_typeof(v_ans->'multi_selected_options') = 'array'
        then v_ans->'multi_selected_options'
      else null
    end;

    v_is_lucky := coalesce((v_ans->>'is_lucky_guess')::boolean, false);
    v_time_spent := greatest(0, coalesce((v_ans->>'time_spent_seconds')::int, 0));
    v_changes := greatest(0, coalesce((v_ans->>'answer_change_count')::int, 0));
    v_replays := greatest(0, coalesce((v_ans->>'audio_replay_count')::int, 0));

    if v_q_format in ('gap_fill', 'short_answer') then
      v_is_correct := public.grade_text_answer(
        coalesce(v_text_answer, v_selected),
        v_q.accepted_answers,
        v_q.correct_option
      );
      if v_selected is null and v_text_answer is not null then
        v_selected := left(v_text_answer, 200);
      end if;
    elsif v_q_format = 'mcq_multi' then
      select coalesce(array_agg(distinct upper(trim(x)) order by upper(trim(x))), '{}'::text[])
      into v_stu_multi
      from jsonb_array_elements_text(coalesce(v_multi_selected, '[]'::jsonb)) x
      where trim(x) <> '';

      if jsonb_typeof(coalesce(v_q.accepted_answers, '[]'::jsonb)) = 'array'
         and jsonb_array_length(coalesce(v_q.accepted_answers, '[]'::jsonb)) > 0 then
        select coalesce(array_agg(distinct upper(trim(x)) order by upper(trim(x))), '{}'::text[])
        into v_exp_multi
        from jsonb_array_elements_text(v_q.accepted_answers) x
        where trim(x) <> '';
      else
        select coalesce(array_agg(distinct upper(trim(x)) order by upper(trim(x))), '{}'::text[])
        into v_exp_multi
        from unnest(regexp_split_to_array(coalesce(v_q.correct_option, ''), '[,;\s]+')) x
        where trim(x) <> '';
      end if;

      v_is_correct := (coalesce(array_length(v_exp_multi, 1), 0) > 0 and v_stu_multi = v_exp_multi);
      if v_selected is null and coalesce(array_length(v_stu_multi, 1), 0) > 0 then
        v_selected := array_to_string(v_stu_multi, ',');
      end if;
    else
      v_is_correct := (
        v_selected is not null
        and lower(trim(v_selected)) = lower(trim(coalesce(v_q.correct_option, '')))
      );
    end if;

    if v_is_correct then
      v_score_correct := v_score_correct + 1;
    end if;

    v_bk_cur := coalesce(v_breakdown->v_q_format, '{"correct":0,"total":0}'::jsonb);
    v_bk_correct := coalesce((v_bk_cur->>'correct')::int, 0) + case when v_is_correct then 1 else 0 end;
    v_bk_total := coalesce((v_bk_cur->>'total')::int, 0) + 1;
    v_breakdown := jsonb_set(
      v_breakdown,
      array[v_q_format],
      jsonb_build_object('correct', v_bk_correct, 'total', v_bk_total)
    );

    insert into public.submission_answers (
      submission_id, question_id, selected_option, initial_option,
      text_answer, multi_selected_options,
      is_correct, is_lucky_guess, time_spent_seconds,
      answer_change_count, audio_replay_count
    ) values (
      v_submission_id, v_q.id, v_selected, v_initial,
      v_text_answer, v_multi_selected,
      v_is_correct, v_is_lucky, v_time_spent,
      v_changes, v_replays
    );

    -- Ghi Error Bank cho câu sai / bỏ trống / khoanh đại kèm khóa 24h
    v_primary_tag := null;
    v_reason := null;
    v_diagnostic_evidence := null;

    if (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then
      select elem into v_ana
      from jsonb_array_elements(coalesce(p_auto_analysis, '[]'::jsonb)) elem
      where (elem->>'question_id')::uuid = v_q.id
      limit 1;

      if v_ana is not null and jsonb_typeof(v_ana->'error_tags') = 'array' and jsonb_array_length(v_ana->'error_tags') > 0 then
        v_auto_tags_json := v_ana->'error_tags';
        v_primary_tag := nullif(trim(coalesce(v_ana->>'primary_tag', '')), '');
        v_sub_skill := nullif(trim(coalesce(v_ana->>'sub_skill', '')), '');
        v_confidence := greatest(0.00, least(1.00, coalesce((v_ana->>'auto_confidence')::numeric(3,2), 0.70)));
        v_reason := nullif(trim(coalesce(v_ana->>'auto_tag_reason', '')), '');
        v_diagnostic_evidence := case
          when v_ana ? 'diagnostic_evidence' and jsonb_typeof(v_ana->'diagnostic_evidence') = 'object'
            then v_ana->'diagnostic_evidence'
          else null
        end;
      else
        v_primary_tag := case
          when v_q.part = 1 then 'p1_passive_being_confusion'
          when v_q.part = 2 then 'p2_indirect_response'
          when v_q.part in (3, 4) then 'p34_missed_opening'
          when v_q.part = 7 then 'p7_scanning_miss'
          else 'p56_vocab_context'
        end;
        v_auto_tags_json := jsonb_build_array(v_primary_tag);
        if v_is_lucky and v_primary_tag <> 'beh_lucky_guess' then
          v_auto_tags_json := v_auto_tags_json || jsonb_build_array('beh_lucky_guess');
        end if;
        v_sub_skill := format('Kỹ năng Part %s', v_q.part);
        v_confidence := 0.65;
        v_reason := 'Gắn nhãn tự động mặc định theo dạng câu hỏi & hành vi làm bài (chờ GV kiểm tra)';
        v_diagnostic_evidence := null;
      end if;

      select coalesce(array_agg(distinct x), '{}'::text[]) into v_auto_tags_arr
      from jsonb_array_elements_text(v_auto_tags_json) x;

      if v_primary_tag is null and coalesce(array_length(v_auto_tags_arr, 1), 0) > 0 then
        v_primary_tag := v_auto_tags_arr[1];
      end if;

      select * into v_existing_err
      from public.error_bank
      where student_id = v_student.id
        and question_id = v_q.id
      order by created_at desc
      limit 1;

      if v_existing_err.id is not null then
        v_merged_tags := coalesce(v_existing_err.error_tags, '{}'::text[]);
        foreach v_beh_tag in array v_auto_tags_arr
        loop
          if v_beh_tag like 'beh_%' and not (v_beh_tag = any(v_merged_tags)) then
            v_merged_tags := array_append(v_merged_tags, v_beh_tag);
          end if;
        end loop;

        update public.error_bank
        set consecutive_correct_count = 0,
            wrong_count = coalesce(wrong_count, 1) + 1,
            audio_script = coalesce(v_q.audio_script, audio_script),
            selected_option = v_selected,
            last_selected_option = v_selected,
            last_time_spent_seconds = v_time_spent,
            last_is_lucky_guess = v_is_lucky,
            unlock_review_at = v_now + interval '24 hours',
            last_review_verified_reason = false,
            mastered_at = null,
            status = case when status in ('mastered', 'resolved') then 'relapsed' else coalesce(status, 'new') end,
            error_tags = case when coalesce(tag_verified, false) then v_merged_tags else v_auto_tags_arr end,
            primary_tag = case when coalesce(tag_verified, false) then primary_tag else v_primary_tag end,
            auto_tags = v_auto_tags_json,
            auto_tag_reason = v_reason,
            diagnostic_evidence = coalesce(v_diagnostic_evidence, diagnostic_evidence),
            sub_skill = case when coalesce(tag_verified, false) then sub_skill else v_sub_skill end,
            updated_at = v_now
        where id = v_existing_err.id
          and student_id = v_student.id;
      else
        insert into public.error_bank (
          teacher_id, student_id, question_id, assignment_id, source_label, part,
          question_text, passage_text, audio_script, audio_url, group_id,
          options, correct_option, selected_option,
          explanation, evidence_sentence, error_tags,
          primary_tag, auto_tags, tag_source, tag_verified,
          auto_confidence, auto_tag_reason, diagnostic_evidence, sub_skill,
          last_selected_option, last_time_spent_seconds, last_is_lucky_guess,
          wrong_count, self_practice_correct_count,
          unlock_review_at, review_pass_count, last_review_verified_reason,
          teacher_note, status, consecutive_correct_count, updated_at
        ) values (
          v_assign.teacher_id, v_student.id, v_q.id, v_assign.id, v_q.source_label, v_q.part,
          v_q.question_text, v_q.passage_text, v_q.audio_script, v_q.audio_url, v_q.group_id,
          v_q.options, coalesce(v_q.correct_option, ''), v_selected,
          v_q.explanation, v_q.evidence_sentence, v_auto_tags_arr,
          v_primary_tag, v_auto_tags_json, 'auto', false,
          v_confidence, v_reason, v_diagnostic_evidence, v_sub_skill,
          v_selected, v_time_spent, v_is_lucky,
          1, 0,
          v_now + interval '24 hours', 0, false,
          case when v_is_lucky and v_is_correct then 'Học sinh tự tích Khoanh đại — đã tự gắn nhãn.' else '' end,
          'new', 0, v_now
        );
      end if;
    end if;

    -- Lưu bằng chứng Chuyển giao theo Nhãn (cho MỌI câu hỏi: cả ĐÚNG lẫn SAI)
    v_meets_cbt := (
      v_is_correct
      and not v_is_lucky
      and (
        (v_q.part <= 4 and v_replays <= 1)
        or (v_q.part = 5 and (v_time_spent = 0 or v_time_spent <= 30))
        or (v_q.part = 6 and (v_time_spent = 0 or v_time_spent <= 35))
        or (v_q.part >= 7 and (v_time_spent = 0 or v_time_spent <= 85))
      )
    );

    -- Đọc target_tags từ payload p_tag_attempts trước, nếu không có thì fallback questions.target_tags
    select elem into v_tag_item
    from jsonb_array_elements(coalesce(p_tag_attempts, '[]'::jsonb)) elem
    where (elem->>'question_id')::uuid = v_q.id
    limit 1;

    if v_tag_item is not null and jsonb_typeof(v_tag_item->'target_tags') = 'array' then
      select coalesce(array_agg(distinct t), '{}'::text[]) into v_q_tag_list
      from jsonb_array_elements_text(v_tag_item->'target_tags') t
      where trim(t) <> '' and t not like 'beh_%';
      v_is_interleaved := coalesce((v_tag_item->>'is_interleaved')::boolean, false);
    else
      select coalesce(array_agg(distinct t), '{}'::text[]) into v_q_tag_list
      from unnest(coalesce(v_q.target_tags, '{}'::text[])) t
      where trim(t) <> '' and t not like 'beh_%';
      v_is_interleaved := (v_assign.type in ('mini_test', 'full_test'));
    end if;

    foreach v_tag in array v_q_tag_list
    loop
      insert into public.student_tag_attempts (
        teacher_id, student_id, tag_id, question_id, assignment_id, submission_id,
        part, is_correct, is_unseen, is_interleaved, is_lucky_guess,
        time_spent_seconds, audio_replay_count, meets_cbt_threshold,
        attempt_date, attempted_at
      ) values (
        v_assign.teacher_id, v_student.id, v_tag, v_q.id, v_assign.id, v_submission_id,
        v_q.part, v_is_correct, not coalesce(v_seen_before, false), v_is_interleaved, v_is_lucky,
        v_time_spent, v_replays, v_meets_cbt,
        v_today, v_now
      );
      if not (v_tag = any(v_touched_tags)) then
        v_touched_tags := array_append(v_touched_tags, v_tag);
      end if;
    end loop;

    if v_assign.show_result_immediately then
      select eb.primary_tag, eb.auto_tag_reason, eb.diagnostic_evidence
      into v_latest_primary, v_latest_reason, v_diagnostic_evidence
      from public.error_bank eb
      where eb.student_id = v_student.id
        and eb.question_id = v_q.id
      limit 1;

      v_review_items := v_review_items || jsonb_build_object(
        'question_id', v_q.id,
        'order_index', v_q.order_index,
        'part', v_q.part,
        'group_id', v_q.group_id,
        'source_label', v_q.source_label,
        'audio_url', v_q.audio_url,
        'audio_script', v_q.audio_script,
        'passage_text', v_q.passage_text,
        'question_text', v_q.question_text,
        'options', v_q.options,
        'selected_option', v_selected,
        'text_answer', v_text_answer,
        'multi_selected_options', v_multi_selected,
        'correct_option', v_q.correct_option,
        'accepted_answers', coalesce(v_q.accepted_answers, '[]'::jsonb),
        'question_format', v_q_format,
        'word_limit_rule', v_q.word_limit_rule,
        'shared_options_pool', v_q.shared_options_pool,
        'is_correct', v_is_correct,
        'is_lucky_guess', v_is_lucky,
        'explanation', v_q.explanation,
        'evidence_sentence', v_q.evidence_sentence,
        'primary_tag', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then coalesce(v_latest_primary, v_primary_tag) else null end,
        'auto_tag_reason', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then coalesce(v_latest_reason, v_reason) else null end,
        'diagnostic_evidence', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then v_diagnostic_evidence else null end
      );
    end if;
  end loop;

  -- Đồng bộ làm chủ 3 tầng cho toàn bộ nhãn kỹ năng vừa đụng tới
  foreach v_tag in array v_touched_tags
  loop
    perform public.recompute_student_tag_mastery(v_student.id, v_tag);
  end loop;

  v_track := coalesce(v_assign.track, 'toeic');
  v_primary_skill_section := case when v_listening_count > v_reading_count then 'listening' else 'reading' end;

  if v_track = 'ielts' then
    v_scale_type := 'ielts_band';
    v_scaled_score := public.compute_ielts_band(v_score_correct, v_score_total, v_primary_skill_section);
    v_is_estimated_band := (v_score_total <> 40);
  elsif v_track = 'thptqg' then
    v_scale_type := 'scale_10';
    v_scaled_score := case
      when v_score_total > 0 then round((v_score_correct::numeric / v_score_total::numeric) * 10.0, 2)
      else 0.0
    end;
  else
    v_scale_type := 'toeic_raw';
    v_scaled_score := null;
  end if;

  update public.submissions
  set score_correct = v_score_correct,
      score_total = v_score_total,
      scaled_score = v_scaled_score,
      score_scale_type = v_scale_type,
      section_breakdown = v_breakdown
  where id = v_submission_id;

  return jsonb_build_object(
    'submission_id', v_submission_id,
    'assignment_title', v_assign.title,
    'student_name', v_student.name,
    'score_correct', v_score_correct,
    'score_total', v_score_total,
    'scaled_score', v_scaled_score,
    'score_scale_type', v_scale_type,
    'is_estimated_band', v_is_estimated_band,
    'section_breakdown', v_breakdown,
    'total_seconds', p_total_seconds,
    'show_result_immediately', v_assign.show_result_immediately,
    'review_items', v_review_items
  );
end;
$$;

grant execute on function public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb, jsonb
) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 10. Cập nhật get_student_weakness_profile: trả kèm trường khóa 24h & trạng thái mới
-- -----------------------------------------------------------------------------
create or replace function public.get_student_weakness_profile(
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_error_items jsonb;
  v_part_stats jsonb;
  v_recent_time_logs jsonb;
  v_due_vocab int := 0;
  v_approved_vocab int := 0;
  v_top_missed jsonb := '[]'::jsonb;
  v_pending_assignments jsonb := '[]'::jsonb;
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

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', eb.id,
        'student_id', eb.student_id,
        'question_id', eb.question_id,
        'assignment_id', q.assignment_id,
        'track', coalesce(a.track, 'toeic'),
        'source_label', coalesce(q.source_label, eb.source_label),
        'part', coalesce(q.part, eb.part),
        'group_id', q.group_id,
        'audio_url', q.audio_url,
        'audio_script', coalesce(q.audio_script, eb.audio_script),
        'passage_text', coalesce(q.passage_text, eb.passage_text),
        'question_text', coalesce(nullif(q.question_text, ''), eb.question_text),
        'options', coalesce(q.options, eb.options),
        'correct_option', coalesce(q.correct_option, eb.correct_option),
        'selected_option', eb.selected_option,
        'explanation', coalesce(nullif(q.explanation, ''), eb.explanation),
        'evidence_sentence', coalesce(q.evidence_sentence, eb.evidence_sentence),
        'error_tags', to_jsonb(coalesce(eb.error_tags, '{}'::text[])),
        'primary_tag', eb.primary_tag,
        'auto_tags', coalesce(eb.auto_tags, '[]'::jsonb),
        'tag_source', coalesce(eb.tag_source, 'auto'),
        'tag_verified', coalesce(eb.tag_verified, false),
        'auto_confidence', coalesce(eb.auto_confidence, 0),
        'auto_tag_reason', eb.auto_tag_reason,
        'diagnostic_evidence', eb.diagnostic_evidence,
        'sub_skill', eb.sub_skill,
        'last_selected_option', eb.last_selected_option,
        'last_time_spent_seconds', coalesce(eb.last_time_spent_seconds, 0),
        'last_is_lucky_guess', coalesce(eb.last_is_lucky_guess, false),
        'wrong_count', coalesce(eb.wrong_count, 1),
        'self_practice_correct_count', coalesce(eb.self_practice_correct_count, 0),
        'teacher_note', eb.teacher_note,
        'status', eb.status,
        'consecutive_correct_count', eb.consecutive_correct_count,
        'unlock_review_at', eb.unlock_review_at,
        'resolved_at', eb.resolved_at,
        'review_pass_count', coalesce(eb.review_pass_count, 0),
        'last_review_verified_reason', coalesce(eb.last_review_verified_reason, false),
        'mastered_at', eb.mastered_at,
        'visual_chunks', coalesce(eb.visual_chunks, '[]'::jsonb),
        'created_at', eb.created_at,
        'updated_at', coalesce(eb.updated_at, eb.created_at)
      )
      order by
        case when eb.status = 'relapsed' then 0 else 1 end asc,
        eb.updated_at desc,
        eb.created_at desc
    ),
    '[]'::jsonb
  ) into v_error_items
  from public.error_bank eb
  left join public.questions q on q.id = eb.question_id
  left join public.assignments a on a.id = q.assignment_id
  where eb.student_id = v_student.id
    and eb.status in ('new', 'reviewing', 'resolved', 'relapsed')
    and (a.id is null or coalesce(a.status, 'published') = 'published');

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'part', ps.part,
        'total_answered', ps.total_answered,
        'correct_count', ps.correct_count,
        'lucky_guess_count', ps.lucky_guess_count,
        'lucky_guess_correct_count', ps.lucky_guess_correct_count,
        'avg_time_seconds', ps.avg_time_seconds,
        'total_time_seconds', ps.total_time_seconds
      )
      order by ps.part asc
    ),
    '[]'::jsonb
  ) into v_part_stats
  from (
    select
      q.part,
      count(*)::int as total_answered,
      count(*) filter (where sa.is_correct)::int as correct_count,
      count(*) filter (where sa.is_lucky_guess)::int as lucky_guess_count,
      count(*) filter (where sa.is_lucky_guess and sa.is_correct)::int as lucky_guess_correct_count,
      coalesce(round(avg(greatest(0, sa.time_spent_seconds))), 0)::int as avg_time_seconds,
      coalesce(sum(greatest(0, sa.time_spent_seconds)), 0)::int as total_time_seconds
    from public.submission_answers sa
    join public.submissions s on s.id = sa.submission_id
    join public.questions q on q.id = sa.question_id
    where s.student_id = v_student.id
    group by q.part
  ) ps;

  select coalesce(jsonb_agg(t.time_log_by_part), '[]'::jsonb)
  into v_recent_time_logs
  from (
    select time_log_by_part
    from public.submissions
    where student_id = v_student.id
    order by submitted_at desc
    limit 5
  ) t;

  select
    count(*) filter (where next_review_at <= now())::int,
    count(*)::int
  into v_due_vocab, v_approved_vocab
  from public.vocab_cards
  where student_id = v_student.id
    and coalesce(status, 'approved') = 'approved';

  select coalesce(jsonb_agg(mw.word), '[]'::jsonb)
  into v_top_missed
  from (
    select trim(w) as word, count(*) as cnt
    from public.vocab_game_sessions vgs,
         lateral jsonb_array_elements_text(coalesce(vgs.missed_words, '[]'::jsonb)) w
    where vgs.student_id = v_student.id
      and trim(w) <> ''
    group by trim(w)
    order by cnt desc, trim(w) asc
    limit 10
  ) mw;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'code', a.code,
        'title', a.title,
        'type', a.type,
        'time_limit_minutes', a.time_limit_minutes,
        'question_count', (select count(*)::int from public.questions q where q.assignment_id = a.id),
        'parts', coalesce((
          select jsonb_agg(distinct q.part order by q.part)
          from public.questions q
          where q.assignment_id = a.id
        ), '[]'::jsonb)
      )
      order by a.created_at desc
    ),
    '[]'::jsonb
  ) into v_pending_assignments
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
      or (
        a.student_id is null
        and jsonb_array_length(coalesce(a.target_class_ids, '[]'::jsonb)) = 0
        and jsonb_array_length(coalesce(a.assigned_student_ids, '[]'::jsonb)) = 0
      )
    )
    and not exists (
      select 1 from public.submissions s
      where s.assignment_id = a.id and s.student_id = v_student.id
    );

  return jsonb_build_object(
    'student', jsonb_build_object('id', v_student.id, 'name', v_student.name),
    'error_items', v_error_items,
    'part_stats', v_part_stats,
    'recent_time_logs', v_recent_time_logs,
    'vocab_summary', jsonb_build_object(
      'due_count', coalesce(v_due_vocab, 0),
      'approved_total', coalesce(v_approved_vocab, 0),
      'top_missed_words', v_top_missed
    ),
    'pending_assignments', v_pending_assignments
  );
end;
$$;

grant execute on function public.get_student_weakness_profile(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 11. Cập nhật get_student_progress_summary: Trụ cột 3 tách 5% Resolved + 15% Transfer Mastered
-- -----------------------------------------------------------------------------
create or replace function public.get_student_progress_summary(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_checkpoints jsonb;
  v_parts jsonb;
  v_part5_avg_seconds numeric;
  v_part5_count int := 0;
  v_part7_avg_seconds numeric;
  v_total_answered int := 0;
  v_total_submissions int := 0;
  v_global_lucky_rate numeric := 0;
  v_recent_lucky_rate numeric := 0;
  v_last_submission_at timestamptz;
  v_submissions_14d int := 0;
  v_err_total int := 0;
  v_err_resolved int := 0;
  v_err_mastered int := 0;
  v_err_relapsed int := 0;
  v_err_active int := 0;
  v_err_verified int := 0;
  v_err_repeat int := 0;
  v_total_tracked_tags int := 0;
  v_transfer_mastered_tags int := 0;
  v_relapsed_tags int := 0;
  v_tag_mastery_list jsonb := '[]'::jsonb;
  v_vocab_approved int := 0;
  v_vocab_mastered int := 0;
  v_vocab_overdue int := 0;
  v_gravity_recent_acc numeric;
  v_gravity_games_count int := 0;
  v_reading_total_sections int := 0;
  v_reading_completed_sections int := 0;
begin
  if p_pin is null or length(trim(p_pin)) = 0 then
    raise exception 'Thiếu mã PIN học sinh.';
  end if;

  select * into v_student
  from public.students
  where trim(upper(pin_code)) = trim(upper(p_pin))
  order by created_at asc
  limit 1;

  if v_student is null then
    raise exception 'Không tìm thấy học sinh với mã PIN này.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', cp.id,
      'student_id', cp.student_id,
      'checkpoint_type', cp.checkpoint_type,
      'session_number', cp.session_number,
      'title', cp.title,
      'listening_score', cp.listening_score,
      'reading_score', cp.reading_score,
      'total_score', cp.total_score,
      'lucky_guess_rate', cp.lucky_guess_rate,
      'is_official_full_test', cp.is_official_full_test,
      'note', cp.note,
      'recorded_at', cp.recorded_at
    ) order by cp.recorded_at desc
  ), '[]'::jsonb)
  into v_checkpoints
  from public.student_score_checkpoints cp
  where cp.student_id = v_student.id;

  with part_stats as (
    select
      q.part,
      count(*)::int as answered,
      count(*) filter (where sa.is_correct)::int as raw_correct,
      coalesce(sum(
        case
          when sa.is_correct and coalesce(sa.is_lucky_guess, false) then 0.5
          when sa.is_correct then 1.0
          else 0.0
        end
      ), 0)::numeric as real_correct_credits,
      count(*) filter (where coalesce(sa.is_lucky_guess, false))::int as lucky_guess_count,
      avg(sa.time_spent_seconds) filter (where sa.time_spent_seconds is not null and sa.time_spent_seconds >= 0)::numeric as avg_seconds
    from public.submission_answers sa
    join public.submissions sub on sub.id = sa.submission_id
    join public.questions q on q.id = sa.question_id
    where sub.student_id = v_student.id
      and q.part between 1 and 7
    group by q.part
  )
  select coalesce(jsonb_object_agg(
    ps.part::text,
    jsonb_build_object(
      'part', ps.part,
      'answered', ps.answered,
      'raw_correct', ps.raw_correct,
      'real_correct_credits', round(ps.real_correct_credits, 2),
      'lucky_guess_count', ps.lucky_guess_count,
      'raw_accuracy', coalesce(round((ps.raw_correct * 100.0 / nullif(ps.answered, 0))::numeric, 2), 0),
      'real_accuracy', coalesce(round((ps.real_correct_credits * 100.0 / nullif(ps.answered, 0))::numeric, 2), 0),
      'avg_seconds', case when ps.avg_seconds is null then null else round(ps.avg_seconds, 2) end
    )
  ), '{}'::jsonb)
  into v_parts
  from part_stats ps;

  select
    count(*) filter (where q.part = 5)::int,
    round(avg(sa.time_spent_seconds) filter (where q.part = 5 and sa.time_spent_seconds is not null and sa.time_spent_seconds >= 0)::numeric, 2),
    round(avg(sa.time_spent_seconds) filter (where q.part = 7 and sa.time_spent_seconds is not null and sa.time_spent_seconds >= 0)::numeric, 2),
    count(*)::int,
    coalesce(round((count(*) filter (where coalesce(sa.is_lucky_guess, false)) * 100.0 / nullif(count(*), 0))::numeric, 2), 0)
  into
    v_part5_count, v_part5_avg_seconds, v_part7_avg_seconds, v_total_answered, v_global_lucky_rate
  from public.submission_answers sa
  join public.submissions sub on sub.id = sa.submission_id
  join public.questions q on q.id = sa.question_id
  where sub.student_id = v_student.id;

  select count(*)::int, max(submitted_at), count(*) filter (where submitted_at >= now() - interval '14 days')::int
  into v_total_submissions, v_last_submission_at, v_submissions_14d
  from public.submissions
  where student_id = v_student.id;

  with recent_subs as (
    select id from public.submissions
    where student_id = v_student.id
    order by submitted_at desc limit 3
  )
  select coalesce(round((count(*) filter (where coalesce(sa.is_lucky_guess, false)) * 100.0 / nullif(count(*), 0))::numeric, 2), 0)
  into v_recent_lucky_rate
  from public.submission_answers sa
  join recent_subs rs on rs.id = sa.submission_id;

  select
    count(*)::int,
    count(*) filter (where status in ('resolved', 'mastered'))::int,
    count(*) filter (where status = 'mastered')::int,
    count(*) filter (where status = 'relapsed')::int,
    count(*) filter (where status in ('new', 'reviewing', 'relapsed'))::int,
    count(*) filter (where coalesce(tag_verified, false) = true)::int,
    count(*) filter (where coalesce(wrong_count, 1) >= 2)::int
  into v_err_total, v_err_resolved, v_err_mastered, v_err_relapsed, v_err_active, v_err_verified, v_err_repeat
  from public.error_bank
  where student_id = v_student.id;

  select
    count(*)::int,
    count(*) filter (where status = 'mastered')::int,
    count(*) filter (where status = 'relapsed')::int,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', stm.id,
          'student_id', stm.student_id,
          'tag_id', stm.tag_id,
          'status', stm.status,
          'total_old_errors', stm.total_old_errors,
          'resolved_old_errors', stm.resolved_old_errors,
          'transfer_valid_passes', stm.transfer_valid_passes,
          'transfer_distinct_days', stm.transfer_distinct_days,
          'recent_unseen_accuracy', stm.recent_unseen_accuracy,
          'mastered_at', stm.mastered_at,
          'relapsed_at', stm.relapsed_at,
          'relapse_count', stm.relapse_count,
          'updated_at', stm.updated_at
        )
        order by
          case stm.status
            when 'relapsed' then 0
            when 'weak' then 1
            when 'resolved_only' then 2
            when 'in_transfer' then 3
            else 4
          end asc,
          stm.updated_at desc
      ),
      '[]'::jsonb
    )
  into v_total_tracked_tags, v_transfer_mastered_tags, v_relapsed_tags, v_tag_mastery_list
  from public.student_tag_mastery stm
  where stm.student_id = v_student.id;

  select
    count(*) filter (where coalesce(status, 'approved') = 'approved')::int,
    count(*) filter (where coalesce(status, 'approved') = 'approved' and mastery_level >= 2)::int,
    count(*) filter (where coalesce(status, 'approved') = 'approved' and next_review_at <= now())::int
  into v_vocab_approved, v_vocab_mastered, v_vocab_overdue
  from public.vocab_cards
  where student_id = v_student.id;

  select count(*)::int into v_gravity_games_count
  from public.vocab_game_sessions
  where student_id = v_student.id and game_type = 'gravity';

  with recent_gravity as (
    select accuracy from public.vocab_game_sessions
    where student_id = v_student.id and game_type = 'gravity' and accuracy is not null
    order by played_at desc limit 3
  )
  select case when count(*) > 0 then round(avg(accuracy)::numeric, 2) else null end
  into v_gravity_recent_acc
  from recent_gravity;

  with assigned_books as (
    select b.id from public.reading_books b
    where b.status = 'published'
      and (b.teacher_id is null or b.teacher_id = v_student.teacher_id)
      and (
        jsonb_array_length(coalesce(b.assigned_student_ids, '[]'::jsonb)) = 0
        or coalesce(b.assigned_student_ids, '[]'::jsonb) ? (v_student.id::text)
      )
  )
  select
    count(rs.id)::int,
    count(distinct rsub.section_id) filter (where rsub.status in ('submitted', 'reviewed'))::int
  into v_reading_total_sections, v_reading_completed_sections
  from public.reading_sections rs
  join assigned_books ab on ab.id = rs.book_id
  left join public.reading_submissions rsub
    on rsub.section_id = rs.id and rsub.student_id = v_student.id;

  return jsonb_build_object(
    'student_profile', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'baseline_listening', coalesce(v_student.baseline_listening, 300),
      'baseline_reading', coalesce(v_student.baseline_reading, 160),
      'current_listening', coalesce(v_student.current_listening, 300),
      'current_reading', coalesce(v_student.current_reading, 160),
      'target_score', coalesce(v_student.target_score, 600),
      'buffer_target_score', coalesce(v_student.buffer_target_score, coalesce(v_student.target_score, 600) + 50),
      'target_listening', coalesce(v_student.target_listening, 395),
      'target_reading', coalesce(v_student.target_reading, 255),
      'completed_sessions', coalesce(v_student.completed_sessions, 0),
      'total_sessions', greatest(1, coalesce(v_student.total_sessions, 30)),
      'vocab_goal_count', greatest(50, coalesce(v_student.vocab_goal_count, 200))
    ),
    'checkpoints', v_checkpoints,
    'cbt_metrics', jsonb_build_object(
      'parts', v_parts,
      'part5_avg_seconds', v_part5_avg_seconds,
      'part5_question_count', v_part5_count,
      'part7_avg_seconds', v_part7_avg_seconds,
      'total_answered_questions', v_total_answered,
      'total_submissions', v_total_submissions,
      'global_lucky_guess_rate', coalesce(v_global_lucky_rate, 0),
      'recent_lucky_guess_rate', coalesce(v_recent_lucky_rate, 0),
      'last_submission_at', v_last_submission_at,
      'submissions_last_14_days', v_submissions_14d
    ),
    'error_bank_summary', jsonb_build_object(
      'total_errors', v_err_total,
      'resolved_count', v_err_resolved,
      'mastered_count', v_err_mastered,
      'relapsed_count', v_err_relapsed,
      'active_count', v_err_active,
      'verified_count', v_err_verified,
      'repeat_error_count', v_err_repeat,
      'total_tracked_tags', v_total_tracked_tags,
      'transfer_mastered_tags_count', v_transfer_mastered_tags,
      'relapsed_tags_count', v_relapsed_tags,
      'tag_mastery_list', v_tag_mastery_list
    ),
    'vocab_habit_summary', jsonb_build_object(
      'approved_total', v_vocab_approved,
      'mastered_vocab_count', v_vocab_mastered,
      'overdue_srs_count', v_vocab_overdue,
      'gravity_recent_accuracy', v_gravity_recent_acc,
      'gravity_games_count', v_gravity_games_count
    ),
    'reading_habit_summary', jsonb_build_object(
      'total_assigned_sections', v_reading_total_sections,
      'completed_sections_count', v_reading_completed_sections
    )
  );
end;
$$;

grant execute on function public.get_student_progress_summary(text) to anon, authenticated;

-- Làm mới PostgREST schema cache ngay sau khi chạy migration
notify pgrst, 'reload schema';
