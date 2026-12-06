-- ============================================================================
-- Migration 009: Isolate error_bank strictly per (student_id, question_id)
-- Safe, idempotent, zero permission denied, preserves real student history
-- ============================================================================

-- 0) Schema usage & base permissions
grant usage on schema public to anon, authenticated, service_role;

-- 1) Ensure required columns on public.error_bank exist
alter table public.error_bank
  add column if not exists student_id uuid references public.students(id) on delete cascade;
alter table public.error_bank
  add column if not exists audio_script text;
alter table public.error_bank
  add column if not exists diagnostic_evidence jsonb;

-- 2) Drop ANY legacy UNIQUE constraint or UNIQUE index on public.error_bank
--    that locks only on (question_id) or (teacher_id, question_id) WITHOUT student_id
do $$
declare
  v_rec record;
  v_def text;
begin
  -- Drop legacy unique constraints lacking student_id
  for v_rec in
    select c.conname, pg_get_constraintdef(c.oid) as condef
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'error_bank'
      and c.contype = 'u'
  loop
    v_def := lower(coalesce(v_rec.condef, ''));
    if v_def like '%question_id%' and v_def not like '%student_id%' then
      execute format('alter table public.error_bank drop constraint if exists %I cascade', v_rec.conname);
    elsif v_def like '%source_label%' and v_def not like '%student_id%' then
      execute format('alter table public.error_bank drop constraint if exists %I cascade', v_rec.conname);
    end if;
  end loop;

  -- Drop standalone legacy unique indexes lacking student_id
  for v_rec in
    select i.indexname, i.indexdef
    from pg_indexes i
    where i.schemaname = 'public'
      and i.tablename = 'error_bank'
      and lower(i.indexdef) like 'create unique index%'
  loop
    v_def := lower(coalesce(v_rec.indexdef, ''));
    if v_def like '%pkey%' then
      continue;
    end if;
    if (v_def like '%question_id%' or v_def like '%source_label%')
       and v_def not like '%student_id%' then
      execute format('drop index if exists public.%I cascade', v_rec.indexname);
    end if;
  end loop;
end $$;

-- 3) Reclaim legacy NULL student_id rows & backfill missing student error_bank rows
--    from real submissions JOIN submission_answers, then purge orphan NULL rows
do $$
declare
  v_orphan record;
  v_match record;
begin
  -- 3a) Try assigning orphan student_id IS NULL rows to the student who actually missed that question_id
  for v_orphan in
    select eb.id, eb.question_id
    from public.error_bank eb
    where eb.student_id is null
      and eb.question_id is not null
  loop
    select s.student_id, sa.selected_option, sa.time_spent_seconds, sa.is_lucky_guess, s.submitted_at
    into v_match
    from public.submission_answers sa
    join public.submissions s on s.id = sa.submission_id
    where sa.question_id = v_orphan.question_id
      and s.student_id is not null
      and (sa.is_correct = false or sa.is_lucky_guess = true)
      and not exists (
        select 1
        from public.error_bank eb2
        where eb2.student_id = s.student_id
          and eb2.question_id = sa.question_id
      )
    order by s.submitted_at desc
    limit 1;

    if v_match.student_id is not null then
      update public.error_bank
      set student_id = v_match.student_id,
          selected_option = coalesce(selected_option, v_match.selected_option),
          last_selected_option = coalesce(last_selected_option, v_match.selected_option),
          last_time_spent_seconds = coalesce(last_time_spent_seconds, v_match.time_spent_seconds, 0),
          last_is_lucky_guess = coalesce(last_is_lucky_guess, v_match.is_lucky_guess, false),
          updated_at = coalesce(updated_at, v_match.submitted_at, now())
      where id = v_orphan.id;
    end if;
  end loop;

  -- 3b) Delete remaining orphan rows where student_id is still NULL so they never leak
  delete from public.error_bank
  where student_id is null;

  -- 3c) Backfill any missing (student_id, question_id) pairs from real wrong/lucky submission history
  insert into public.error_bank (
    teacher_id,
    student_id,
    question_id,
    source_label,
    part,
    question_text,
    passage_text,
    audio_script,
    options,
    correct_option,
    selected_option,
    explanation,
    evidence_sentence,
    error_tags,
    primary_tag,
    auto_tags,
    tag_source,
    tag_verified,
    auto_confidence,
    auto_tag_reason,
    sub_skill,
    last_selected_option,
    last_time_spent_seconds,
    last_is_lucky_guess,
    wrong_count,
    self_practice_correct_count,
    teacher_note,
    status,
    consecutive_correct_count,
    created_at,
    updated_at
  )
  select
    latest.teacher_id,
    latest.student_id,
    latest.question_id,
    latest.source_label,
    latest.part,
    latest.question_text,
    latest.passage_text,
    latest.audio_script,
    latest.options,
    latest.correct_option,
    latest.selected_option,
    latest.explanation,
    latest.evidence_sentence,
    array[latest.default_tag]::text[],
    latest.default_tag,
    jsonb_build_array(latest.default_tag),
    'auto',
    false,
    0.65,
    'Khôi phục đồng bộ từ lịch sử bài làm của học sinh',
    format('Kỹ năng Part %s', latest.part),
    latest.selected_option,
    latest.time_spent_seconds,
    latest.is_lucky_guess,
    latest.miss_count,
    0,
    '',
    'new',
    0,
    latest.first_at,
    latest.last_at
  from (
    select distinct on (s.student_id, sa.question_id)
      coalesce(a.teacher_id, st.teacher_id) as teacher_id,
      s.student_id,
      sa.question_id,
      q.source_label,
      q.part,
      q.question_text,
      q.passage_text,
      q.audio_script,
      q.options,
      coalesce(q.correct_option, '') as correct_option,
      coalesce(nullif(sa.selected_option, ''), left(coalesce(sa.text_answer, ''), 200)) as selected_option,
      q.explanation,
      q.evidence_sentence,
      greatest(0, coalesce(sa.time_spent_seconds, 0)) as time_spent_seconds,
      coalesce(sa.is_lucky_guess, false) as is_lucky_guess,
      case
        when q.part = 1 then 'lc_p1_passive_being'
        when q.part = 2 then 'lc_p2_missed_indirect'
        when q.part in (3, 4) then 'lc_p34_missed_opening_8s'
        when q.part = 7 then 'rc_p7_guessing'
        else 'rc_vocab_context'
      end as default_tag,
      count(*) over (partition by s.student_id, sa.question_id)::int as miss_count,
      min(s.submitted_at) over (partition by s.student_id, sa.question_id) as first_at,
      max(s.submitted_at) over (partition by s.student_id, sa.question_id) as last_at
    from public.submission_answers sa
    join public.submissions s on s.id = sa.submission_id
    join public.students st on st.id = s.student_id
    join public.questions q on q.id = sa.question_id
    join public.assignments a on a.id = s.assignment_id
    where s.student_id is not null
      and (sa.is_correct = false or sa.is_lucky_guess = true)
    order by s.student_id, sa.question_id, s.submitted_at desc
  ) latest
  where latest.teacher_id is not null
    and not exists (
      select 1
      from public.error_bank eb
      where eb.student_id = latest.student_id
        and eb.question_id = latest.question_id
    );

  -- 3d) Deduplicate any existing duplicate (student_id, question_id) keeping verified / newest row
  with ranked as (
    select
      id,
      row_number() over (
        partition by student_id, question_id
        order by coalesce(tag_verified, false) desc,
                 updated_at desc nulls last,
                 created_at desc,
                 id desc
      ) as rn
    from public.error_bank
    where question_id is not null
  )
  delete from public.error_bank eb
  using ranked r
  where eb.id = r.id
    and r.rn > 1;
end $$;

-- 4) Enforce NOT NULL on student_id + UNIQUE (student_id, question_id) + speed indexes
alter table public.error_bank
  alter column student_id set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'error_bank'
      and c.conname = 'error_bank_student_question_unique'
  ) then
    alter table public.error_bank
      add constraint error_bank_student_question_unique
      unique (student_id, question_id);
  end if;
end $$;

create index if not exists idx_error_bank_student_status
  on public.error_bank(student_id, status);
create index if not exists idx_error_bank_teacher_student
  on public.error_bank(teacher_id, student_id);

-- 5) Harden submit_student_exam: strict per-student ON CONFLICT (student_id, question_id)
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
  v_latest_tags jsonb;
  v_latest_reason text;
  v_latest_primary text;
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

    -- STRICT PER-STUDENT ISOLATION: ONLY lookup by (v_student.id, v_q.id)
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

      select * into v_existing_err
      from public.error_bank
      where student_id = v_student.id
        and question_id = v_q.id
      limit 1;

      if v_existing_err is not null and coalesce(v_existing_err.tag_verified, false) = true then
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
            status = case when status = 'mastered' then 'reviewing' else status end,
            error_tags = v_merged_tags,
            auto_tags = v_auto_tags_json,
            auto_tag_reason = v_reason,
            diagnostic_evidence = coalesce(v_diagnostic_evidence, diagnostic_evidence),
            updated_at = now()
        where id = v_existing_err.id
          and student_id = v_student.id;
      else
        insert into public.error_bank (
          teacher_id, student_id, question_id, source_label, part,
          question_text, passage_text, audio_script, options, correct_option, selected_option,
          explanation, evidence_sentence, error_tags,
          primary_tag, auto_tags, tag_source, tag_verified,
          auto_confidence, auto_tag_reason, diagnostic_evidence, sub_skill,
          last_selected_option, last_time_spent_seconds, last_is_lucky_guess,
          wrong_count, self_practice_correct_count,
          teacher_note, status, consecutive_correct_count, updated_at
        ) values (
          v_assign.teacher_id, v_student.id, v_q.id, v_q.source_label, v_q.part,
          v_q.question_text, v_q.passage_text, v_q.audio_script, v_q.options, coalesce(v_q.correct_option, ''), v_selected,
          v_q.explanation, v_q.evidence_sentence, v_auto_tags_arr,
          v_primary_tag, v_auto_tags_json, 'auto', false,
          v_confidence, v_reason, v_diagnostic_evidence, v_sub_skill,
          v_selected, v_time_spent, v_is_lucky,
          1, 0,
          case when v_is_lucky and v_is_correct then 'Học sinh tự tích Khoanh đại — đã tự gắn nhãn.' else '' end,
          'new', 0, now()
        )
        on conflict (student_id, question_id) do update
        set consecutive_correct_count = 0,
            wrong_count = coalesce(public.error_bank.wrong_count, 1) + 1,
            audio_script = coalesce(excluded.audio_script, public.error_bank.audio_script),
            selected_option = excluded.selected_option,
            last_selected_option = excluded.last_selected_option,
            last_time_spent_seconds = excluded.last_time_spent_seconds,
            last_is_lucky_guess = excluded.last_is_lucky_guess,
            status = case when public.error_bank.status = 'mastered' then 'reviewing' else public.error_bank.status end,
            error_tags = case when coalesce(public.error_bank.tag_verified, false) then public.error_bank.error_tags else excluded.error_tags end,
            auto_tags = excluded.auto_tags,
            primary_tag = case when coalesce(public.error_bank.tag_verified, false) then public.error_bank.primary_tag else excluded.primary_tag end,
            auto_confidence = excluded.auto_confidence,
            auto_tag_reason = excluded.auto_tag_reason,
            diagnostic_evidence = coalesce(excluded.diagnostic_evidence, public.error_bank.diagnostic_evidence),
            sub_skill = case when coalesce(public.error_bank.tag_verified, false) then public.error_bank.sub_skill else excluded.sub_skill end,
            updated_at = now();
      end if;
    else
      -- Student answered correctly without lucky-guess: update ONLY this student's own error_bank row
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
      where student_id = v_student.id
        and question_id = v_q.id
        and status in ('new', 'reviewing');
    end if;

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

-- 6) Harden get_student_weakness_profile: strict eb.student_id = v_student.id + class/track scope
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

  -- STRICT: only error_bank rows belonging to v_student.id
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

  -- Pending assignments scoped strictly to this student / student's classes / open class-free assignments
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

-- 7) Harden record_self_practice_attempt: updates consecutive_correct_count & mastery per student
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
    consecutive_correct_count = case
      when coalesce(p_is_correct, false) then coalesce(consecutive_correct_count, 0) + 1
      else 0
    end,
    status = case
      when coalesce(p_is_correct, false) and coalesce(consecutive_correct_count, 0) + 1 >= 2 then 'mastered'
      when coalesce(p_is_correct, false) and status = 'new' then 'reviewing'
      when not coalesce(p_is_correct, false) and status = 'mastered' then 'reviewing'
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
    'consecutive_correct_count', v_updated.consecutive_correct_count,
    'updated_at', v_updated.updated_at
  );
end;
$$;

-- 8) Re-verify login_student_hub, get_teacher_student_hub_preview, verify_or_edit_error_tags,
--    delete_single_submission, and reset_assignment_data with strict search_path + isolation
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
    order by coalesce(is_demo_account, false) asc, created_at asc
    limit 1;
  end if;

  if v_student is null then
    raise exception 'Không tìm thấy hồ sơ học sinh.';
  end if;

  return public.login_student_hub(v_student.pin_code);
end;
$$;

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

create or replace function public.delete_single_submission(p_submission_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub record;
  v_q_ids uuid[];
begin
  if auth.uid() is null then
    raise exception 'Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  select s.id, s.student_id, s.assignment_id into v_sub
  from public.submissions s
  join public.assignments a on a.id = s.assignment_id
  where s.id = p_submission_id and a.teacher_id = auth.uid()
  limit 1;

  if v_sub is null then
    raise exception 'Không tìm thấy bài nộp hoặc bạn không có quyền xóa.';
  end if;

  select coalesce(array_agg(distinct sa.question_id), '{}'::uuid[])
  into v_q_ids
  from public.submission_answers sa
  where sa.submission_id = p_submission_id;

  delete from public.submission_answers where submission_id = p_submission_id;
  delete from public.submissions where id = p_submission_id;

  -- Clean up error_bank rows of ONLY this student if no other failed/lucky submission remains for those questions
  if v_sub.student_id is not null and coalesce(array_length(v_q_ids, 1), 0) > 0 then
    delete from public.error_bank eb
    where eb.student_id = v_sub.student_id
      and eb.question_id = any(v_q_ids)
      and not exists (
        select 1
        from public.submission_answers sa2
        join public.submissions s2 on s2.id = sa2.submission_id
        where s2.student_id = v_sub.student_id
          and sa2.question_id = eb.question_id
          and (sa2.is_correct = false or sa2.is_lucky_guess = true)
      );
  end if;

  return true;
end;
$$;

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
  where teacher_id = auth.uid()
    and question_id in (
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

-- 9) Complete table & RPC grants (no permission denied)
grant select, insert, update, delete on table public.error_bank to authenticated, service_role;
grant select, insert, update, delete on table public.submissions, public.submission_answers to authenticated, service_role;

grant execute on function public.login_student_hub(text) to anon, authenticated, service_role;
grant execute on function public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb
) to anon, authenticated, service_role;
grant execute on function public.get_student_weakness_profile(text) to anon, authenticated, service_role;
grant execute on function public.record_self_practice_attempt(text, uuid, boolean) to anon, authenticated, service_role;

grant execute on function public.get_teacher_student_hub_preview(uuid) to authenticated, service_role;
grant execute on function public.verify_or_edit_error_tags(
  uuid[], text[], text, text, text, boolean
) to authenticated, service_role;
grant execute on function public.delete_single_submission(uuid) to authenticated, service_role;
grant execute on function public.reset_assignment_data(uuid) to authenticated, service_role;

-- 10) Reload PostgREST schema cache
notify pgrst, 'reload schema';
