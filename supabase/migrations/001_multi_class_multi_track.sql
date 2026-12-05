-- ============================================================================
-- Migration 001: Multi-Class, Multi-Track, Classroom Progress & Demo Student
-- 100% NON-DESTRUCTIVE & IDEMPOTENT (No DROP TABLE, No TRUNCATE)
-- ============================================================================

-- 1. Bảng Lớp học (Classes)
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  primary_track text not null default 'toeic'
    check (primary_track in ('toeic', 'ielts', 'thptqg', 'communication', 'general')),
  supported_tracks text[] not null default array['toeic']::text[],
  color text not null default 'indigo',
  is_archived boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_classes_teacher_id on public.classes(teacher_id);

alter table public.classes enable row level security;

drop policy if exists classes_teacher_all on public.classes;
create policy classes_teacher_all on public.classes
  for all
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

-- 2. Bảng Thành viên Lớp học (Class Members)
create table if not exists public.class_members (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique(class_id, student_id)
);

create index if not exists idx_class_members_class_id on public.class_members(class_id);
create index if not exists idx_class_members_student_id on public.class_members(student_id);

alter table public.class_members enable row level security;

drop policy if exists class_members_teacher_all on public.class_members;
create policy class_members_teacher_all on public.class_members
  for all
  using (
    exists (
      select 1 from public.classes c
      where c.id = class_members.class_id
        and c.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.classes c
      where c.id = class_members.class_id
        and c.teacher_id = auth.uid()
    )
  );

-- 3. Mở rộng bảng public.students (Đa mục tiêu + Tài khoản Thử nghiệm)
alter table public.students
  add column if not exists active_tracks text[] not null default array['toeic']::text[],
  add column if not exists track_targets jsonb not null default '{}'::jsonb,
  add column if not exists is_demo_account boolean not null default false;

-- 4. Mở rộng bảng public.assignments (Hệ đào tạo, Loại module, Giao theo lớp/nhiều HS, Hạn nộp)
alter table public.assignments
  add column if not exists track text not null default 'toeic',
  add column if not exists module_type text not null default 'standard_exam',
  add column if not exists target_class_ids jsonb not null default '[]'::jsonb,
  add column if not exists assigned_student_ids jsonb not null default '[]'::jsonb,
  add column if not exists due_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.assignments'::regclass
      and conname = 'assignments_track_check'
  ) then
    alter table public.assignments
      add constraint assignments_track_check
      check (track in ('toeic', 'ielts', 'thptqg', 'communication', 'speed_reading'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.assignments'::regclass
      and conname = 'assignments_module_type_check'
  ) then
    alter table public.assignments
      add constraint assignments_module_type_check
      check (module_type in ('standard_exam', 'speed_reading', 'ielts_writing', 'speaking_hub', 'extensive_reading'));
  end if;
end $$;

-- 5. Mở rộng bảng public.submissions để hỗ trợ trạng thái 'needs_redo' (Cần sửa / Làm lại)
alter table public.submissions
  add column if not exists redo_note text;

do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.submissions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%reviewed%'
  loop
    execute format('alter table public.submissions drop constraint if exists %I', v_con.conname);
  end loop;

  alter table public.submissions
    add constraint submissions_status_check
    check (status in ('submitted', 'reviewed', 'needs_redo'));
end $$;

-- 6. Cập nhật RPC login_student_hub(p_pin): trả lớp, active_tracks, track_targets, bài giao theo lớp/cá nhân & trạng thái 4 bước
create or replace function public.login_student_hub(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student record;
  v_classes jsonb;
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

  -- Danh sách lớp mà học sinh đang tham gia (chỉ lớp của chính giáo viên, chưa lưu trữ)
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'primary_track', c.primary_track,
        'color', c.color
      )
      order by c.name asc
    ),
    '[]'::jsonb
  )
  into v_classes
  from public.class_members cm
  join public.classes c on c.id = cm.class_id
  where cm.student_id = v_student.id
    and coalesce(c.is_archived, false) = false;

  -- Danh sách bài tập được giao trực tiếp (student_id / assigned_student_ids), giao theo lớp (target_class_ids), hoặc giao chung (tất cả rỗng)
  select coalesce(jsonb_agg(row_data order by coalesce(due_at, created_at) asc, created_at desc), '[]'::jsonb)
  into v_assignments
  from (
    select
      a.created_at,
      a.due_at,
      (
        select jsonb_build_object(
          'id', a.id,
          'code', a.code,
          'title', a.title,
          'type', a.type,
          'status', coalesce(a.status, 'published'),
          'track', coalesce(a.track, 'toeic'),
          'module_type', coalesce(a.module_type, 'standard_exam'),
          'due_at', a.due_at,
          'time_limit_minutes', a.time_limit_minutes,
          'show_result_immediately', a.show_result_immediately,
          'created_at', a.created_at,
          'question_count', (
            select count(*)::int from public.questions q where q.assignment_id = a.id
          ),
          'latest_submission', latest_sub.sub_json,
          'progress_status', case
            when latest_sub.sub_status is null then 'not_started'
            when latest_sub.sub_status = 'needs_redo' then 'needs_redo'
            when latest_sub.sub_status = 'reviewed' then 'completed'
            else 'submitted_pending'
          end,
          'redo_note', latest_sub.redo_note
        )
        from (
          select
            s.status as sub_status,
            s.redo_note as redo_note,
            jsonb_build_object(
              'id', s.id,
              'score_correct', s.score_correct,
              'score_total', s.score_total,
              'total_seconds', s.total_seconds,
              'submitted_at', s.submitted_at,
              'status', s.status,
              'redo_note', s.redo_note
            ) as sub_json
          from public.submissions s
          where s.assignment_id = a.id and s.student_id = v_student.id
          order by s.submitted_at desc
          limit 1
        ) latest_sub
        right join (select 1) _anchor on true
      ) as row_data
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
      'target_score', v_student.target_score,
      'active_tracks', to_jsonb(coalesce(v_student.active_tracks, array['toeic']::text[])),
      'track_targets', coalesce(v_student.track_targets, '{}'::jsonb),
      'is_demo_account', coalesce(v_student.is_demo_account, false)
    ),
    'classes', v_classes,
    'assignments', v_assignments,
    'vocab_cards', v_cards,
    'pending_vocab_cards', v_pending_cards,
    'recent_game_sessions', v_game_sessions
  );
end;
$$;

grant execute on function public.login_student_hub(text) to anon, authenticated;

-- 7. Cập nhật start_student_exam: hỗ trợ học sinh được giao qua target_class_ids hoặc assigned_student_ids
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
    raise exception 'Mã PIN 4 số không chính xác hoặc bạn không nằm trong danh sách được giao bài này.';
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
      'track', coalesce(v_assign.track, 'toeic'),
      'module_type', coalesce(v_assign.module_type, 'standard_exam'),
      'due_at', v_assign.due_at,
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

grant execute on function public.start_student_exam(text, text) to anon, authenticated;

-- 8. Cập nhật submit_student_exam: đồng bộ phân quyền lớp/nhiều HS, giữ nguyên 100% auto-tag & error_bank logic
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

    select * into v_existing_err
    from public.error_bank
    where student_id = v_student.id
      and (question_id = v_q.id or source_label = v_q.source_label)
    limit 1;

    if (not v_is_correct) or (v_selected is null) or v_is_lucky then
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

-- 9. RPC Xóa sạch lịch sử làm thử cho tài khoản Học sinh Thử nghiệm (is_demo_account = true)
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

  return jsonb_build_object(
    'deleted_submissions', v_del_subs,
    'deleted_error_bank', v_del_err,
    'deleted_games', v_del_games,
    'deleted_reading', v_del_reading
  );
end;
$$;

grant execute on function public.reset_demo_student_history(uuid) to authenticated;

-- Làm mới PostgREST schema cache
notify pgrst, 'reload schema';
