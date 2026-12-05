-- ============================================================================
-- Migration 003: IELTS (5 Question Groups + Band 9.0) & THPT QG 40-Q (Scale 10)
-- 100% NON-DESTRUCTIVE & BACKWARD-COMPATIBLE WITH EXISTING TOEIC DATA
-- ============================================================================

-- 1. Mở rộng bảng public.questions (bảo toàn 100% dữ liệu TOEIC cũ)
alter table public.questions
  alter column correct_option type text;

do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.questions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%correct_option%'
  loop
    execute format('alter table public.questions drop constraint if exists %I', v_con.conname);
  end loop;
end $$;

alter table public.questions
  add column if not exists question_format text not null default 'mcq_single';

do $$
begin
  alter table public.questions drop constraint if exists questions_question_format_check;
  alter table public.questions add constraint questions_question_format_check
    check (
      question_format in (
        'mcq_single',
        'mcq_multi',
        'tfng_ynng',
        'gap_fill',
        'matching',
        'short_answer',
        'thpt_leaflet_cloze',
        'thpt_arrangement',
        'thpt_clause_cloze',
        'thpt_reading_comp'
      )
    );
end $$;

alter table public.questions
  add column if not exists accepted_answers jsonb not null default '[]'::jsonb;

alter table public.questions
  add column if not exists word_limit_rule text;

alter table public.questions
  add column if not exists shared_options_pool jsonb;

alter table public.questions
  add column if not exists skill_section text;

do $$
begin
  alter table public.questions drop constraint if exists questions_skill_section_check;
  alter table public.questions add constraint questions_skill_section_check
    check (skill_section is null or skill_section in ('listening', 'reading', 'mixed'));
end $$;

-- 2. Mở rộng bảng public.submission_answers (hỗ trợ text_answer, multi_selected_options & TFNG/Matching keys)
alter table public.submission_answers
  alter column selected_option type text,
  alter column initial_option type text;

do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.submission_answers'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%selected_option%'
        or pg_get_constraintdef(oid) ilike '%initial_option%'
      )
  loop
    execute format('alter table public.submission_answers drop constraint if exists %I', v_con.conname);
  end loop;
end $$;

alter table public.submission_answers
  add column if not exists text_answer text;

alter table public.submission_answers
  add column if not exists multi_selected_options jsonb;

-- 3. Đảm bảo error_bank lưu được selected/correct_option dài hơn 1 ký tự (IELTS TFNG, gap_fill, matching)
alter table public.error_bank
  alter column correct_option type text,
  alter column selected_option type text;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'error_bank' and column_name = 'last_selected_option'
  ) then
    alter table public.error_bank alter column last_selected_option type text;
  end if;
end $$;

-- 4. Mở rộng bảng public.submissions
alter table public.submissions
  add column if not exists scaled_score numeric(4,2);

alter table public.submissions
  add column if not exists score_scale_type text not null default 'toeic_raw';

do $$
begin
  alter table public.submissions drop constraint if exists submissions_score_scale_type_check;
  alter table public.submissions add constraint submissions_score_scale_type_check
    check (score_scale_type in ('toeic_raw', 'ielts_band', 'scale_10'));
end $$;

alter table public.submissions
  add column if not exists section_breakdown jsonb not null default '{}'::jsonb;

-- 5. Helper: Chuẩn hóa & bung biến thể đáp án IELTS ((the) library, colour/color)
create or replace function public.expand_ielts_variants(p_raw text)
returns text[]
language plpgsql
immutable
as $$
declare
  v_clean text;
  v_parts text[];
  v_part text;
  v_norm text;
  v_opt_removed text;
  v_opt_kept text;
  v_res text[] := '{}'::text[];
begin
  if p_raw is null then
    return v_res;
  end if;

  v_clean := trim(p_raw);
  if v_clean = '' then
    return v_res;
  end if;

  v_parts := regexp_split_to_array(v_clean, '\s*/\s*');
  foreach v_part in array v_parts
  loop
    v_norm := lower(regexp_replace(trim(v_part), '\s+', ' ', 'g'));
    if v_norm = '' then
      continue;
    end if;

    if v_norm ~ '\([^)]+\)' then
      v_opt_removed := lower(regexp_replace(regexp_replace(v_norm, '\([^)]+\)', '', 'g'), '\s+', ' ', 'g'));
      v_opt_removed := trim(v_opt_removed);
      v_opt_kept := lower(regexp_replace(regexp_replace(v_norm, '[()]', '', 'g'), '\s+', ' ', 'g'));
      v_opt_kept := trim(v_opt_kept);

      if v_opt_removed <> '' and not (v_opt_removed = any(v_res)) then
        v_res := array_append(v_res, v_opt_removed);
      end if;
      if v_opt_kept <> '' and not (v_opt_kept = any(v_res)) then
        v_res := array_append(v_res, v_opt_kept);
      end if;
    else
      if not (v_norm = any(v_res)) then
        v_res := array_append(v_res, v_norm);
      end if;
    end if;
  end loop;

  return v_res;
end;
$$;

-- 6. Helper: Chấm tự động gap_fill / short_answer phía Server
create or replace function public.grade_text_answer(
  p_student_text text,
  p_accepted_answers jsonb,
  p_fallback_correct text default null
)
returns boolean
language plpgsql
immutable
as $$
declare
  v_stu text;
  v_item text;
  v_variant text;
  v_variants text[];
begin
  if p_student_text is null then
    return false;
  end if;

  v_stu := lower(regexp_replace(trim(p_student_text), '\s+', ' ', 'g'));
  -- Bỏ dấu chấm/phẩy thừa ở cuối câu trả lời
  v_stu := regexp_replace(v_stu, '[.,;!?]+$', '');
  if v_stu = '' then
    return false;
  end if;

  if p_accepted_answers is not null and jsonb_typeof(p_accepted_answers) = 'array' then
    for v_item in
      select jsonb_array_elements_text(p_accepted_answers)
    loop
      v_variants := public.expand_ielts_variants(v_item);
      foreach v_variant in array v_variants
      loop
        if v_stu = regexp_replace(v_variant, '[.,;!?]+$', '') then
          return true;
        end if;
      end loop;
    end loop;
  end if;

  if p_fallback_correct is not null and trim(p_fallback_correct) <> '' then
    v_variants := public.expand_ielts_variants(p_fallback_correct);
    foreach v_variant in array v_variants
    loop
      if v_stu = regexp_replace(v_variant, '[.,;!?]+$', '') then
        return true;
      end if;
    end loop;
  end if;

  return false;
end;
$$;

-- 7. Helper: Quy đổi điểm IELTS Reading / Listening 40 câu sang Band 0.0 - 9.0
create or replace function public.compute_ielts_band(
  p_correct int,
  p_total int,
  p_skill_section text default 'reading'
)
returns numeric(4,2)
language plpgsql
immutable
as $$
declare
  v_eq int;
begin
  if coalesce(p_total, 0) <= 0 or coalesce(p_correct, 0) <= 0 then
    return 0.0;
  end if;

  if p_total = 40 then
    v_eq := p_correct;
  else
    v_eq := round((p_correct::numeric / p_total::numeric) * 40.0)::int;
  end if;

  if lower(coalesce(p_skill_section, 'reading')) = 'listening' then
    return case
      when v_eq >= 39 then 9.0
      when v_eq >= 37 then 8.5
      when v_eq >= 35 then 8.0
      when v_eq >= 32 then 7.5
      when v_eq >= 30 then 7.0
      when v_eq >= 26 then 6.5
      when v_eq >= 23 then 6.0
      when v_eq >= 18 then 5.5
      when v_eq >= 16 then 5.0
      when v_eq >= 13 then 4.5
      when v_eq >= 11 then 4.0
      when v_eq >= 8 then 3.5
      when v_eq >= 6 then 3.0
      when v_eq >= 4 then 2.5
      when v_eq >= 2 then 2.0
      when v_eq >= 1 then 1.0
      else 0.0
    end;
  end if;

  -- Academic Reading scale (default)
  return case
    when v_eq >= 39 then 9.0
    when v_eq >= 37 then 8.5
    when v_eq >= 35 then 8.0
    when v_eq >= 33 then 7.5
    when v_eq >= 30 then 7.0
    when v_eq >= 27 then 6.5
    when v_eq >= 23 then 6.0
    when v_eq >= 19 then 5.5
    when v_eq >= 15 then 5.0
    when v_eq >= 13 then 4.5
    when v_eq >= 10 then 4.0
    when v_eq >= 8 then 3.5
    when v_eq >= 6 then 3.0
    when v_eq >= 4 then 2.5
    when v_eq >= 2 then 2.0
    when v_eq >= 1 then 1.0
    else 0.0
  end;
end;
$$;

-- 8. Cập nhật start_student_exam: trả thêm track và metadata dạng câu hỏi mới (không lộ đáp án)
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
      'chunk_highlights', coalesce(q.chunk_highlights, '[]'::jsonb),
      'question_format', coalesce(q.question_format, 'mcq_single'),
      'word_limit_rule', q.word_limit_rule,
      'shared_options_pool', q.shared_options_pool,
      'skill_section', q.skill_section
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

-- 9. Cập nhật start_teacher_preview: trả đầy đủ cột mới cho Giáo viên xem thử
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
      'accepted_answers', coalesce(q.accepted_answers, '[]'::jsonb),
      'explanation', q.explanation,
      'evidence_sentence', q.evidence_sentence,
      'chunk_highlights', coalesce(q.chunk_highlights, '[]'::jsonb),
      'question_format', coalesce(q.question_format, 'mcq_single'),
      'word_limit_rule', q.word_limit_rule,
      'shared_options_pool', q.shared_options_pool,
      'skill_section', q.skill_section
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
      'track', coalesce(v_assign.track, 'toeic'),
      'module_type', coalesce(v_assign.module_type, 'standard_exam'),
      'due_at', v_assign.due_at,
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

grant execute on function public.start_teacher_preview(text) to authenticated;

-- 10. Cập nhật submit_student_exam: Chấm 10 dạng câu hỏi + Quy đổi Band IELTS 9.0 / Thang 10 THPT QG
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
    v_q_format := coalesce(v_q.question_format, 'mcq_single');

    if v_q.skill_section = 'listening' then
      v_listening_count := v_listening_count + 1;
    else
      v_reading_count := v_reading_count + 1;
    end if;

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

    -- Chấm tự động theo từng dạng câu hỏi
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

    -- Thống kê breakdown theo question_format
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

    select * into v_existing_err
    from public.error_bank
    where student_id = v_student.id
      and (question_id = v_q.id or source_label = v_q.source_label)
    limit 1;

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
          when v_selected is null then 'beh_rushed_or_blank'
          when v_q_format = 'tfng_ynng' then 'ielts_false_vs_ng'
          when v_q_format in ('gap_fill', 'short_answer') then 'ielts_gap_spelling_plural'
          when v_q_format = 'matching' then 'ielts_matching_paraphrase'
          when v_q_format = 'thpt_arrangement' then 'thpt_arrangement_flow'
          when v_q_format = 'thpt_clause_cloze' then 'thpt_clause_participle'
          when v_q_format = 'thpt_leaflet_cloze' then 'thpt_collocation_phrasal'
          when v_q_format = 'thpt_reading_comp' then 'thpt_paraphrase_underline'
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
        v_sub_skill := format('Kỹ năng (%s)', v_q_format);
        v_confidence := 0.65;
        v_reason := 'Gắn nhãn tự động mặc định theo dạng câu hỏi & hành vi làm bài (chờ GV kiểm tra)';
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
          v_q.question_text, v_q.passage_text, v_q.options, coalesce(v_q.correct_option, ''), v_selected,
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
        'primary_tag', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then v_primary_tag else null end,
        'auto_tag_reason', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then v_reason else null end,
        'diagnostic_evidence', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then v_diagnostic_evidence else null end
      );
    end if;
  end loop;

  -- Quy đổi điểm theo hệ bài (IELTS Band / THPT QG Thang 10 / TOEIC Raw)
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
  text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb
) to anon, authenticated;

-- Làm mới PostgREST schema cache
notify pgrst, 'reload schema';
