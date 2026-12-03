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
        'passage_text', v_q.passage_text,
        'question_text', v_q.question_text,
        'options', v_q.options,
        'selected_option', v_selected,
        'correct_option', v_q.correct_option,
        'is_correct', v_is_correct,
        'is_lucky_guess', v_is_lucky,
        'explanation', v_q.explanation,
        'evidence_sentence', v_q.evidence_sentence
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

-- Bật Supabase Realtime cho bảng submissions và vocab_game_sessions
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
end $$;

-- Làm mới PostgREST schema cache ngay sau khi chạy migration
notify pgrst, 'reload schema';

