-- Both exam submission (028) and standalone outcome sync (027) reference these
-- fields. Keep the question snapshot if its source assignment is later deleted.
alter table public.error_bank
  add column if not exists assignment_id uuid references public.assignments(id) on delete set null,
  add column if not exists audio_url text,
  add column if not exists group_id text;

create index if not exists idx_error_bank_assignment_id on public.error_bank(assignment_id)
  where assignment_id is not null;

update public.error_bank e
set assignment_id = coalesce(e.assignment_id, q.assignment_id),
    audio_url = coalesce(e.audio_url, q.audio_url),
    group_id = coalesce(e.group_id, q.group_id)
from public.questions q join public.assignments a on a.id = q.assignment_id
where e.question_id = q.id and e.teacher_id = a.teacher_id
  and (e.assignment_id is null or (e.audio_url is null and q.audio_url is not null)
    or (e.group_id is null and q.group_id is not null));

-- The exam RPC writes enriched outcomes itself. Its function-local setting
-- is restored on return, even when the caller continues the same transaction.
-- Imports and teacher regrading still use the normal answer trigger.
create or replace function public.fn_trg_sync_submission_answer_to_error_bank()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  parent public.submissions%rowtype;
begin
  if tg_op = 'INSERT' and current_setting('toeic.exam_outcomes', true) = 'inline' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.is_correct is not distinct from new.is_correct
     and old.selected_option is not distinct from new.selected_option
     and old.is_lucky_guess is not distinct from new.is_lucky_guess then
    return new;
  end if;
  if not coalesce(new.is_correct, false) or coalesce(new.is_lucky_guess, false) then
    select * into parent from public.submissions where id = new.submission_id;
    if found then
      perform public.sync_student_question_outcomes(parent.student_id, jsonb_build_array(jsonb_build_object(
        'question_id', new.question_id, 'assignment_id', parent.assignment_id,
        'selected_option', new.selected_option, 'is_correct', coalesce(new.is_correct, false),
        'is_lucky_guess', coalesce(new.is_lucky_guess, false)
      )), 2);
    end if;
  end if;
  return new;
end;
$$;

-- Standalone sync uses text[] for error_tags, jsonb for auto_tags, and a
-- non-null confidence even when a teacher regrade has no analysis payload.
create or replace function public.sync_student_question_outcomes(
  p_student_id uuid,
  p_outcomes jsonb,
  p_mastery_threshold integer default 2
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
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
  v_teacher_threshold integer;
  v_threshold integer;
  v_now timestamptz := now();
  v_synced_count integer := 0;
  v_reopened_ids uuid[] := '{}';
  v_err_tags text[];
  v_auto_tags text[];
begin
  if pg_trigger_depth() = 0 then
    v_auth_student_id := public.resolve_authorized_student_id(p_student_id, null);
    if p_student_id is null or v_auth_student_id is null or v_auth_student_id <> p_student_id then
      raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không có quyền đồng bộ kết quả câu hỏi của học sinh khác.';
    end if;
  end if;

  select id, teacher_id, name into v_student
  from public.students
  where id = p_student_id
  for no key update;

  if not found then
    return jsonb_build_object(
      'synced_count', 0,
      'newly_mastered_ids', '[]'::jsonb,
      'reopened_ids', '[]'::jsonb
    );
  end if;

  if v_student.teacher_id is not null then
    select tps.mastery_streak_threshold
    into v_teacher_threshold
    from public.teacher_pedagogy_settings tps
    where tps.teacher_id = v_student.teacher_id
    limit 1;
  end if;

  v_threshold := greatest(1, least(5, coalesce(v_teacher_threshold, p_mastery_threshold, 2)));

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
          v_err_tags, nullif(v_item->>'primary_tag', ''), to_jsonb(v_auto_tags),
          'auto', false, coalesce(nullif(v_item->>'auto_confidence', '')::numeric, 0),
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
          assignment_id = coalesce(v_assignment_id, assignment_id, v_q.assignment_id),
          audio_url = coalesce(v_q.audio_url, audio_url),
          group_id = coalesce(v_q.group_id, group_id),
          selected_option = coalesce(v_selected, selected_option),
          last_selected_option = coalesce(v_selected, last_selected_option),
          last_is_lucky_guess = v_is_lucky,
          wrong_count = coalesce(wrong_count, 0) + 1,
          consecutive_correct_count = 0,
          mastery_threshold = v_threshold,
          unlock_review_at = v_now + interval '24 hours',
          last_review_verified_reason = false,
          mastered_at = null,
          status = case when v_existing.status in ('mastered', 'resolved') then 'relapsed' else coalesce(v_existing.status, 'new') end,
          error_tags = case when coalesce(v_existing.tag_verified, false) then error_tags else (case when array_length(v_err_tags, 1) > 0 then v_err_tags else error_tags end) end,
          primary_tag = case when coalesce(v_existing.tag_verified, false) then primary_tag else coalesce(nullif(v_item->>'primary_tag', ''), primary_tag) end,
          auto_tags = case when array_length(v_auto_tags, 1) > 0 then to_jsonb(v_auto_tags) else auto_tags end,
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

revoke all on function public.sync_student_question_outcomes(uuid, jsonb, integer) from public;
grant execute on function public.sync_student_question_outcomes(uuid, jsonb, integer) to anon, authenticated, service_role;

-- Keep the public signature, server scoring and replay contract of 028.
-- One outcome writer per submission preserves both teacher settings and counts.
create or replace function public.submit_student_exam(
  p_code text,
  p_pin text default null,
  p_started_at timestamptz default now(),
  p_total_seconds integer default 0,
  p_tab_switch_count integer default 0,
  p_time_log_by_part jsonb default '{}'::jsonb,
  p_answers jsonb default '[]'::jsonb,
  p_auto_analysis jsonb default '[]'::jsonb,
  p_tag_attempts jsonb default '[]'::jsonb,
  p_client_attempt_id uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
set "toeic.exam_outcomes" = 'inline'
as $$
declare
  v_assign record;
  v_auth_student_id uuid;
  v_student record;
  v_existing_sub record;
  v_threshold integer;
  v_submission_id uuid;
  v_q record;
  v_sa record;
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
  where lower(code) = lower(trim(coalesce(p_code, '')))
  limit 1;

  if v_assign is null then
    raise exception 'Không tìm thấy bài tập.';
  end if;

  v_auth_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  select s.* into v_student
  from public.students s
  where s.id = v_auth_student_id
    and s.teacher_id = v_assign.teacher_id
    and (
      coalesce(s.is_test_student, false) = true
      or v_assign.student_id = s.id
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
  -- Serialize distinct attempts for this student before looking up existing
  -- errors. Concurrent retries still use the attempt ID path below.
  for no key update of s;

  if v_student is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ hoặc không có quyền nộp bài này.';
  end if;

  if coalesce(v_assign.status, 'published') <> 'published'
     and not coalesce(v_student.is_test_student, false) then
    raise exception 'ASSIGNMENT_NOT_PUBLISHED';
  end if;

  -- Chốt chống nộp trùng (Idempotency Fast-Path)
  if p_client_attempt_id is not null then
    perform pg_advisory_xact_lock(
      hashtextextended(
        v_student.id::text || ':' || v_assign.id::text || ':' || p_client_attempt_id::text,
        0
      )
    );

    select * into v_existing_sub
    from public.submissions s
    where s.student_id = v_student.id
      and s.assignment_id = v_assign.id
      and s.client_attempt_id = p_client_attempt_id
    limit 1;

    if v_existing_sub.id is not null then
      if coalesce(v_assign.show_result_immediately, true) then
        for v_q in
          select * from public.questions where assignment_id = v_assign.id order by order_index asc
        loop
          v_q_format := coalesce(v_q.question_format, 'mcq_single');

          select * into v_sa
          from public.submission_answers sa
          where sa.submission_id = v_existing_sub.id
            and sa.question_id = v_q.id
          limit 1;

          v_selected := v_sa.selected_option;
          v_text_answer := v_sa.text_answer;
          v_multi_selected := v_sa.multi_selected_options;
          v_is_correct := coalesce(v_sa.is_correct, false);
          v_is_lucky := coalesce(v_sa.is_lucky_guess, false);

          v_latest_primary := null;
          v_latest_reason := null;
          v_diagnostic_evidence := null;

          if (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then
            select eb.primary_tag, eb.auto_tag_reason, eb.diagnostic_evidence
            into v_latest_primary, v_latest_reason, v_diagnostic_evidence
            from public.error_bank eb
            where eb.student_id = v_student.id
              and eb.question_id = v_q.id
            limit 1;
          end if;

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
            'primary_tag', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then v_latest_primary else null end,
            'auto_tag_reason', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then v_latest_reason else null end,
            'diagnostic_evidence', case when (not v_is_correct) or (v_selected is null and v_text_answer is null and v_multi_selected is null) or v_is_lucky then v_diagnostic_evidence else null end
          );
        end loop;
      end if;

      return jsonb_build_object(
        'submission_id', v_existing_sub.id,
        'assignment_title', v_assign.title,
        'student_name', v_student.name,
        'score_correct', coalesce(v_existing_sub.score_correct, 0),
        'score_total', coalesce(v_existing_sub.score_total, 0),
        'scaled_score', v_existing_sub.scaled_score,
        'score_scale_type', coalesce(v_existing_sub.score_scale_type, 'toeic_raw'),
        'is_estimated_band', (
          coalesce(v_existing_sub.score_scale_type, 'toeic_raw') = 'ielts_band'
          and coalesce(v_existing_sub.score_total, 0) <> 40
        ),
        'section_breakdown', coalesce(v_existing_sub.section_breakdown, '{}'::jsonb),
        'total_seconds', coalesce(v_existing_sub.total_seconds, 0),
        'show_result_immediately', coalesce(v_assign.show_result_immediately, true),
        'idempotent_replay', true,
        'review_items', v_review_items
      );
    end if;
  end if;

  select coalesce((select mastery_streak_threshold from public.teacher_pedagogy_settings
                   where teacher_id = v_student.teacher_id), 2)
    into v_threshold;

  insert into public.submissions (
    assignment_id, student_id, started_at, submitted_at,
    total_seconds, score_correct, score_total, tab_switch_count,
    time_log_by_part, status, client_attempt_id
  )
  values (
    v_assign.id, v_student.id, coalesce(p_started_at, v_now), v_now,
    greatest(0, coalesce(p_total_seconds, 0)), 0, 0, greatest(0, coalesce(p_tab_switch_count, 0)),
    coalesce(p_time_log_by_part, '{}'::jsonb), 'submitted', p_client_attempt_id
  )
  returning id into v_submission_id;

  for v_q in
    select * from public.questions where assignment_id = v_assign.id order by order_index asc
  loop
    v_score_total := v_score_total + 1;
    v_q_format := coalesce(v_q.question_format, 'mcq_single');

    if coalesce(v_q.skill_section, 'reading') = 'listening' then
      v_listening_count := v_listening_count + 1;
    else
      v_reading_count := v_reading_count + 1;
    end if;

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
            mastery_threshold = v_threshold,
            assignment_id = v_assign.id,
            audio_url = coalesce(v_q.audio_url, audio_url),
            group_id = coalesce(v_q.group_id, group_id),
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
          wrong_count, self_practice_correct_count, mastery_threshold,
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
          1, 0, v_threshold,
          v_now + interval '24 hours', 0, false,
          case when v_is_lucky and v_is_correct then 'Học sinh tự tích Khoanh đại — đã tự gắn nhãn.' else '' end,
          'new', 0, v_now
        );
      end if;
    end if;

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

    -- CHỈ trả khóa đáp án, lời giải & review_items khi show_result_immediately = true
    if coalesce(v_assign.show_result_immediately, true) then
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
    'total_seconds', coalesce(p_total_seconds, 0),
    'show_result_immediately', coalesce(v_assign.show_result_immediately, true),
    'idempotent_replay', false,
    'review_items', v_review_items
  );
end;
$$;

revoke all on function public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb, jsonb, uuid
) from public;
grant execute on function public.submit_student_exam(
  text, text, timestamptz, integer, integer, jsonb, jsonb, jsonb, jsonb, uuid
) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
