-- Keep direct grants separate from scheduled, per-student distribution rules.
-- Previously the client overwrote recipient arrays with a cache of active waves.
create schema if not exists delivery_internal;
revoke all on schema delivery_internal from public, anon, authenticated;

alter table public.assignments add column wave_only boolean not null default false;
alter table public.reading_books add column wave_only boolean not null default false;
alter table public.content_distributions add column exam_rules jsonb;
alter table public.content_distributions add constraint valid_exam_rules check (
  exam_rules is null or (source_kind = 'assignment' and
    jsonb_typeof(exam_rules) = 'object' and
    exam_rules ?& array['timeLimitMinutes','maxAttempts','allowLateSubmit','autoCloseAtDue','allowPause','answerRevealPolicy'] and
    (exam_rules->>'timeLimitMinutes')::int between 1 and 240 and
    (exam_rules->>'maxAttempts')::int between 0 and 20 and
    jsonb_typeof(exam_rules->'timeLimitMinutes') = 'number' and
    jsonb_typeof(exam_rules->'maxAttempts') = 'number' and
    jsonb_typeof(exam_rules->'allowPause') = 'boolean' and
    jsonb_typeof(exam_rules->'allowLateSubmit') = 'boolean' and
    jsonb_typeof(exam_rules->'autoCloseAtDue') = 'boolean' and
    (exam_rules->>'answerRevealPolicy' in ('manual','after_submit')
      or (exam_rules->>'answerRevealPolicy' = 'after_due' and due_at is not null))
  ) is true
);
-- Retain the identifier on attempts even if a teacher removes the wave.
alter table public.submissions add column distribution_id uuid;
create index submissions_wave_attempts on public.submissions(student_id, distribution_id, submitted_at desc)
  where distribution_id is not null;

update public.assignments a set wave_only = true
where exists (select from public.content_distributions d where d.teacher_id=a.teacher_id
  and d.source_kind='assignment' and d.source_id=a.id and d.status <> 'draft');
update public.reading_books b set wave_only = true
where b.worksheet_class_id is null and exists (select from public.content_distributions d where d.teacher_id=b.teacher_id
  and d.source_kind in ('worksheet','reading_book') and d.source_id=b.id and d.status <> 'draft');

-- Recover first publications scheduled by the old client while their source was still a draft.
update public.assignments a set status='published'
where a.wave_only and a.status='draft' and exists (select from public.content_distributions d
  where d.teacher_id=a.teacher_id and d.source_id=a.id and d.source_kind='assignment'
    and d.status='published' and d.publish_at is not null and d.publish_at > d.created_at);
update public.reading_books b set status='published'
where b.wave_only and b.status='draft' and exists (select from public.content_distributions d
  where d.teacher_id=b.teacher_id and d.source_id=b.id and d.source_kind in ('worksheet','reading_book')
    and d.status='published' and d.publish_at is not null and d.publish_at > d.created_at);

create function delivery_internal.publish_source() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  if tg_op='UPDATE' and old.status='published' and old.source_id=new.source_id
     and old.source_kind=new.source_kind then return new; end if;
  if new.source_kind = 'assignment' then
    update public.assignments set status='published',
      wave_only = wave_only or (student_id is null
        and coalesce(assigned_student_ids,'[]')='[]' and coalesce(target_class_ids,'[]')='[]')
    where id=new.source_id and teacher_id=new.teacher_id;
  elsif new.source_kind in ('worksheet','reading_book') then
    update public.reading_books set status='published',
      wave_only = wave_only or (worksheet_class_id is null and coalesce(assigned_student_ids,'[]')='[]')
    where id=new.source_id and teacher_id=new.teacher_id;
  else
    return new;
  end if;
  if not found then raise exception 'Không tìm thấy bài gốc để giao.'; end if;
  return new;
end;
$$;
create trigger publish_distribution_source after insert or update on public.content_distributions
  for each row when (new.status='published') execute function delivery_internal.publish_source();

-- Overlapping waves share progress. Prefer the earliest due date, then the newest wave.
create function delivery_internal.wave(owner_id uuid, source uuid, pupil uuid, kind text)
returns public.content_distributions language sql stable set search_path = pg_catalog as $$
  select d.* from public.content_distributions d
  where d.teacher_id=owner_id and d.source_id=source
    and case when kind='assignment' then d.source_kind='assignment' else d.source_kind in ('reading_book','worksheet') end
    and d.status='published' and (d.publish_at is null or d.publish_at <= now())
    and not (pupil = any(d.excluded_student_ids))
    and (pupil = any(d.assigned_student_ids) or exists (
      select from public.class_members cm join public.classes c on c.id=cm.class_id
      where cm.student_id=pupil and cm.class_id=any(d.target_class_ids)
        and c.teacher_id=owner_id and not c.is_archived))
  order by d.due_at, d.created_at desc, d.id limit 1
$$;

create function delivery_internal.reveal(rules jsonb, due timestamptz, fallback boolean)
returns boolean language sql stable as $$
  select case rules->>'answerRevealPolicy'
    when 'after_submit' then true when 'after_due' then coalesce(now() >= due,false)
    when 'manual' then false else fallback end
$$;

create function delivery_internal.closes(w public.content_distributions)
returns timestamptz language sql immutable as $$
  select case when (w.exam_rules->>'autoCloseAtDue')::boolean
    or not (w.exam_rules->>'allowLateSubmit')::boolean then w.due_at end
$$;

create function delivery_internal.attempt_block(w public.content_distributions, pupil uuid)
returns text language plpgsql set search_path = pg_catalog as $$
declare
  max_attempts int := (w.exam_rules->>'maxAttempts')::int;
  attempts int;
  latest text;
begin
  if now() >= delivery_internal.closes(w) then return 'Đề đã hết hạn nộp.'; end if;
  if max_attempts > 0 then
    select count(*), (array_agg(s.status order by s.submitted_at desc, s.id))[1] into attempts, latest
      from public.submissions s where s.student_id=pupil and s.distribution_id=w.id;
    if attempts >= max_attempts and latest is distinct from 'needs_redo' then
      return 'Em đã dùng hết số lượt làm đề này.';
    end if;
  end if;
  return null;
end;
$$;

-- Save an immutable copy of the reviewed answers with their feedback before
-- replacing a submission. Remediation evidence alone does not change the grade.
create table delivery_internal.reading_revisions (
  submission_id uuid not null references public.reading_submissions(id) on delete cascade,
  archived_at timestamptz not null default clock_timestamp(),
  previous_row jsonb not null
);
create index reading_revisions_submission on delivery_internal.reading_revisions(submission_id);
create function delivery_internal.graded_answers(answers jsonb) returns jsonb
language sql immutable set search_path = pg_catalog as $$
  select case when jsonb_typeof(answers)='object' then
    coalesce((select jsonb_object_agg(key,value) from jsonb_each(answers)
      where not starts_with(key,'__ms_remediation__')), '{}') else answers end
$$;
create function delivery_internal.revise_reading() returns trigger
language plpgsql set search_path = pg_catalog as $$
declare
  retained_ids text[];
  redo boolean := coalesce(old.teacher_item_notes #>> '{__meta_workflow,redo_required}'='true',false);
begin
  if (old.status='reviewed' and redo) or
     delivery_internal.graded_answers(old.answers) is distinct from delivery_internal.graded_answers(new.answers) then
    insert into delivery_internal.reading_revisions(submission_id,previous_row) values(old.id,to_jsonb(old));
    new.status := 'submitted';
    if redo then new.grading_status := 'pending_review'; end if;
    new.submitted_at := clock_timestamp();
    new.teacher_reviewed_at := null;
    new.reviewed_at := null;
    new.teacher_feedback := null;
    -- An activity can have multiple question notes. Never reuse its grade if
    -- any of its responses changed. Keep marks on independent activities.
    select array_agg(key) into retained_ids
    from jsonb_each(case when jsonb_typeof(new.answers)='object' then new.answers else '{}' end)
    where not starts_with(key,'__') and old.answers->key = value;
    select coalesce(jsonb_object_agg(key,value),'{}') into new.manual_evaluations
    from jsonb_each(case when jsonb_typeof(old.manual_evaluations)='object' then old.manual_evaluations else '{}' end)
    where key=any(retained_ids);
    select coalesce(jsonb_object_agg(key,value),'{}') into new.teacher_item_notes
    from jsonb_each(case when jsonb_typeof(old.teacher_item_notes)='object' then old.teacher_item_notes else '{}' end)
    where (redo and key='__meta_workflow') or exists (
      select from unnest(retained_ids) id where key=id or key='__graded_ex__'||id or starts_with(key,'__q__'||id||'__')
    );
  elsif old.status='reviewed' or old.grading_status='teacher_graded' then
    new.status := old.status;
    new.grading_status := old.grading_status;
    new.submitted_at := old.submitted_at;
  end if;
  return new;
end;
$$;
create trigger revise_submitted_reading before update of answers on public.reading_submissions
  for each row when (old.status in ('submitted','reviewed') and new.status='submitted')
  execute function delivery_internal.revise_reading();

create or replace function public.login_student_hub(p_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_clean_pin text;
  v_tok_student_id uuid;
  v_token_matches boolean := false;
  v_rl jsonb;
  v_student record;
  v_sess jsonb;
  v_classes jsonb;
  v_assignments jsonb;
  v_cards jsonb;
  v_pending_cards jsonb;
  v_game_sessions jsonb;
  v_mastery_threshold integer;
begin
  v_clean_pin := nullif(trim(coalesce(p_pin, '')), '');
  v_tok_student_id := public.current_student_id();

  if v_clean_pin is null and v_tok_student_id is null then
    raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN học sinh.';
  end if;

  if v_tok_student_id is not null then
    select exists (
      select 1
      from public.students s
      where s.id = v_tok_student_id
        and (v_clean_pin is null or trim(upper(s.pin_code)) = trim(upper(v_clean_pin)))
    )
    into v_token_matches;
  end if;

  if v_token_matches then
    select * into v_student
    from public.students
    where id = v_tok_student_id
    limit 1;
  else
    if v_clean_pin is null then
      raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN học sinh.';
    end if;

    v_rl := public.check_and_record_pin_attempt('hub', 'check');
    if coalesce((v_rl ->> 'blocked')::boolean, false) then
      raise exception '%', v_rl ->> 'message';
    end if;

    select * into v_student
    from public.students
    where trim(upper(pin_code)) = trim(upper(v_clean_pin))
    order by created_at asc
    limit 1;

    if v_student is null then
      v_rl := public.check_and_record_pin_attempt('hub', 'failure');
      if coalesce((v_rl ->> 'blocked')::boolean, false) then
        return jsonb_build_object(
          'ok', false,
          'error_code', 'PIN_RATE_LIMITED',
          'retry_after_seconds', coalesce((v_rl ->> 'retry_after_seconds')::integer, 180),
          'error_message', v_rl ->> 'message'
        );
      end if;

      return jsonb_build_object(
        'ok', false,
        'error_code', 'INVALID_STUDENT_PIN',
        'remaining_attempts', (v_rl ->> 'remaining_attempts')::integer,
        'error_message', 'INVALID_STUDENT_PIN: Mã PIN không chính xác. Vui lòng kiểm tra lại.'
      );
    end if;

    perform public.check_and_record_pin_attempt('hub', 'success');
  end if;

  v_sess := public.issue_or_refresh_student_session(v_student.id);

  select tps.mastery_streak_threshold
  into v_mastery_threshold
  from public.teacher_pedagogy_settings tps
  where tps.teacher_id = v_student.teacher_id
  limit 1;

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

  select coalesce(jsonb_agg(row_data order by coalesce(due_at, created_at) asc, created_at desc), '[]'::jsonb)
  into v_assignments
  from (
    select
      a.created_at,
      case when d.id is null then a.due_at else d.due_at end as due_at,
      (
        select jsonb_build_object(
          'id', a.id,
          'code', a.code,
          'title', a.title,
          'type', a.type,
          'status', coalesce(a.status, 'published'),
          'track', coalesce(a.track, 'toeic'),
          'module_type', coalesce(a.module_type, 'standard_exam'),
          'due_at', case when d.id is null then a.due_at else d.due_at end,
          'time_limit_minutes', coalesce((d.exam_rules->>'timeLimitMinutes')::int,a.time_limit_minutes),
          'show_result_immediately', delivery_internal.reveal(d.exam_rules,d.due_at,a.show_result_immediately),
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
    left join lateral delivery_internal.wave(a.teacher_id,a.id,v_student.id,'assignment') d on true
    where coalesce(a.status, 'published') = 'published'
      and a.teacher_id = v_student.teacher_id
      and (
        coalesce(v_student.is_test_student, false) = true
        or d.id is not null
        or a.student_id = v_student.id
        or (not a.wave_only and (
          coalesce(a.assigned_student_ids, '[]'::jsonb) ? v_student.id::text
          or exists (
            select 1 from public.class_members cm
            where cm.student_id = v_student.id
              and coalesce(a.target_class_ids, '[]'::jsonb) ? cm.class_id::text
          )
          or exists (
            select 1 from public.submissions s2
            where s2.assignment_id = a.id and s2.student_id = v_student.id and s2.distribution_id is null
          )
        ))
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
      'en_to_vi_correct', coalesce(c.en_to_vi_correct, 0),
      'en_to_vi_wrong', coalesce(c.en_to_vi_wrong, 0),
      'vi_to_en_correct', coalesce(c.vi_to_en_correct, 0),
      'vi_to_en_wrong', coalesce(c.vi_to_en_wrong, 0),
      'last_review_direction', c.last_review_direction,
      'last_reviewed_at', c.last_reviewed_at,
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
      'en_to_vi_correct', coalesce(c.en_to_vi_correct, 0),
      'en_to_vi_wrong', coalesce(c.en_to_vi_wrong, 0),
      'vi_to_en_correct', coalesce(c.vi_to_en_correct, 0),
      'vi_to_en_wrong', coalesce(c.vi_to_en_wrong, 0),
      'last_review_direction', c.last_review_direction,
      'last_reviewed_at', c.last_reviewed_at,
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
      'teacher_id', v_student.teacher_id,
      'current_listening', v_student.current_listening,
      'current_reading', v_student.current_reading,
      'target_score', v_student.target_score,
      'active_tracks', to_jsonb(coalesce(v_student.active_tracks, array['toeic']::text[])),
      'track_targets', coalesce(v_student.track_targets, '{}'::jsonb),
      'baseline_scores', coalesce(v_student.baseline_scores, '{}'::jsonb),
      'current_scores', coalesce(v_student.current_scores, '{}'::jsonb),
      'vocab_study_direction', coalesce(v_student.vocab_study_direction, 'en_to_vi'),
      'is_demo_account', coalesce(v_student.is_demo_account, false),
      'is_test_student', coalesce(v_student.is_test_student, false)
    ),
    'pedagogy_settings', jsonb_build_object(
      'mastery_streak_threshold', greatest(1, least(5, coalesce(v_mastery_threshold, 2)))
    ),
    'session_token', v_sess->>'session_token',
    'session_expires_at', v_sess->>'session_expires_at',
    'classes', v_classes,
    'assignments', v_assignments,
    'vocab_cards', v_cards,
    'pending_vocab_cards', v_pending_cards,
    'recent_game_sessions', v_game_sessions
  );
end;
$$;

-- Reading an already accepted attempt never starts or records another one.
create function delivery_internal.exam_result(
  v_assign public.assignments, v_student public.students, v_existing_sub public.submissions
) returns jsonb language plpgsql stable set search_path = pg_catalog as $$
declare
  v_q record;
  v_sa record;
  v_selected text;
  v_text_answer text;
  v_multi_selected jsonb;
  v_q_format text;
  v_is_correct boolean;
  v_is_lucky boolean;
  v_latest_primary text;
  v_latest_reason text;
  v_diagnostic_evidence jsonb;
  v_review_items jsonb := '[]';
begin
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
end;
$$;

create or replace function public.start_student_exam(
  p_code text,
  p_pin text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_assign public.assignments;
  v_wave public.content_distributions;
  v_block text;
  v_assign_json jsonb;
  v_last public.submissions;
  v_previous_result jsonb;
  v_tok_student_id uuid;
  v_clean_pin text;
  v_scope text;
  v_rl jsonb;
  v_token_matches boolean := false;
  v_pin_student record;
  v_student public.students;
  v_sess jsonb;
  v_questions jsonb;
begin
  select * into v_assign
  from public.assignments
  where lower(code) = lower(trim(coalesce(p_code, '')))
  limit 1;

  if v_assign is null then
    raise exception 'Không tìm thấy mã bài tập "%".', p_code;
  end if;

  v_tok_student_id := public.current_student_id();
  v_clean_pin := nullif(trim(coalesce(p_pin, '')), '');
  v_scope := 'exam:' || lower(trim(coalesce(p_code, v_assign.code)));

  if v_tok_student_id is not null then
    select exists (
      select 1
      from public.students s
      where s.id = v_tok_student_id
        and s.teacher_id = v_assign.teacher_id
        and (v_clean_pin is null or trim(upper(s.pin_code)) = trim(upper(v_clean_pin)))
    )
    into v_token_matches;
  end if;

  if v_token_matches then
    select s.* into v_pin_student
    from public.students s
    where s.id = v_tok_student_id
      and s.teacher_id = v_assign.teacher_id
    limit 1;
  elsif v_clean_pin is not null then
    v_rl := public.check_and_record_pin_attempt(v_scope, 'check');
    if coalesce((v_rl ->> 'blocked')::boolean, false) then
      raise exception '%', v_rl ->> 'message';
    end if;

    select s.* into v_pin_student
    from public.students s
    where s.teacher_id = v_assign.teacher_id
      and trim(upper(s.pin_code)) = trim(upper(v_clean_pin))
    order by s.created_at asc
    limit 1;

    if v_pin_student is null then
      v_rl := public.check_and_record_pin_attempt(v_scope, 'failure');
      if coalesce((v_rl ->> 'blocked')::boolean, false) then
        return jsonb_build_object(
          'ok', false,
          'error_code', 'PIN_RATE_LIMITED',
          'retry_after_seconds', coalesce((v_rl ->> 'retry_after_seconds')::integer, 180),
          'error_message', v_rl ->> 'message'
        );
      end if;

      return jsonb_build_object(
        'ok', false,
        'error_code', 'INVALID_STUDENT_PIN',
        'remaining_attempts', (v_rl ->> 'remaining_attempts')::integer,
        'error_message', 'INVALID_STUDENT_PIN: Mã PIN 4 số không chính xác.'
      );
    end if;

    perform public.check_and_record_pin_attempt(v_scope, 'success');
  elsif v_tok_student_id is not null then
    raise exception 'INVALID_STUDENT_PIN: Phiên học sinh không hợp lệ cho bài tập này.';
  else
    raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN 4 số.';
  end if;

  -- Chỉ Học sinh Test (is_test_student = true) cùng teacher_id được mở đề nháp/chưa xuất bản
  if coalesce(v_assign.status, 'published') <> 'published'
     and not coalesce(v_pin_student.is_test_student, false) then
    raise exception 'ASSIGNMENT_NOT_PUBLISHED';
  end if;

  -- Học sinh Test (is_test_student = true) thuộc cùng teacher_id được mở thẳng mọi đề không cần gán lớp/giao đích danh
  v_wave := delivery_internal.wave(v_assign.teacher_id, v_assign.id, v_pin_student.id, 'assignment');
  if v_wave.id is not null then
    v_assign.due_at := v_wave.due_at;
    v_assign.time_limit_minutes := coalesce((v_wave.exam_rules->>'timeLimitMinutes')::int,v_assign.time_limit_minutes);
    v_assign.show_result_immediately := delivery_internal.reveal(v_wave.exam_rules,v_wave.due_at,v_assign.show_result_immediately);
  end if;
  select s.* into v_student
  from public.students s
  where s.id = v_pin_student.id
    and (
      coalesce(s.is_test_student, false) = true
      or v_wave.id is not null
      or v_assign.student_id = s.id
      or (not v_assign.wave_only and (
        coalesce(v_assign.assigned_student_ids, '[]'::jsonb) ? s.id::text
        or exists (
          select from public.class_members cm
          where cm.student_id = s.id and coalesce(v_assign.target_class_ids, '[]'::jsonb) ? cm.class_id::text
        )
        or (
          v_assign.student_id is null
          and jsonb_array_length(coalesce(v_assign.target_class_ids, '[]'::jsonb)) = 0
          and jsonb_array_length(coalesce(v_assign.assigned_student_ids, '[]'::jsonb)) = 0
        )
      ))
    )
  limit 1;

  if v_student is null then
    raise exception 'ASSIGNMENT_NOT_ASSIGNED: Mã PIN hợp lệ nhưng bạn không nằm trong danh sách được giao bài này.';
  end if;

  if not coalesce(v_student.is_test_student,false) then
    v_block := delivery_internal.attempt_block(v_wave, v_student.id);
    if v_wave.exam_rules is not null then
      select * into v_last from public.submissions
      where student_id=v_student.id and assignment_id=v_assign.id and distribution_id=v_wave.id
      order by submitted_at desc, id limit 1;
      if found and (v_block is not null or v_assign.show_result_immediately) then
        v_previous_result := delivery_internal.exam_result(v_assign, v_student, v_last);
      end if;
    end if;
    if v_block is not null and v_previous_result is null then raise exception '%',v_block; end if;
  end if;
  v_sess := public.issue_or_refresh_student_session(v_student.id);
  v_assign_json := to_jsonb(v_assign);

  select coalesce(jsonb_agg(
    (
      to_jsonb(q)
      - 'correct_option'
      - 'accepted_answers'
      - 'explanation'
      - 'evidence_sentence'
      - 'audio_script'
    )
    order by q.order_index asc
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
      'track', coalesce(v_assign_json->>'track', 'toeic'),
      'module_type', coalesce(v_assign_json->>'module_type', 'standard_exam'),
      'due_at', v_assign_json->'due_at',
      'closes_at', delivery_internal.closes(v_wave),
      'allow_pause', coalesce((v_wave.exam_rules->>'allowPause')::boolean,true),
      'time_limit_minutes', v_assign.time_limit_minutes,
      'show_result_immediately', coalesce(v_assign.show_result_immediately, true),
      'max_audio_replays', v_assign.max_audio_replays,
      'pre_read_seconds', v_assign.pre_read_seconds,
      'listening_mask_mode', coalesce(v_assign_json->>'listening_mask_mode', 'exam_standard'),
      'allow_student_toggle_mask', coalesce((v_assign_json->>'allow_student_toggle_mask')::boolean, true)
    ),
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'teacher_id', v_student.teacher_id,
      'is_test_student', coalesce(v_student.is_test_student, false)
    ),
    'session_token', v_sess->>'session_token',
    'session_expires_at', v_sess->>'session_expires_at',
    'questions', case when v_block is null then v_questions else '[]'::jsonb end,
    'previous_result', v_previous_result,
    'attempt_block', v_block
  );
end;
$$;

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
as $$
declare
  v_assign public.assignments;
  v_wave public.content_distributions;
  v_block text;
  v_auth_student_id uuid;
  v_student public.students;
  v_existing_sub public.submissions;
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
  v_relapsed_errors uuid[] := '{}';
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

  v_wave := delivery_internal.wave(v_assign.teacher_id, v_assign.id, v_auth_student_id, 'assignment');
  if v_wave.id is not null then
    v_assign.due_at := v_wave.due_at;
    v_assign.time_limit_minutes := coalesce((v_wave.exam_rules->>'timeLimitMinutes')::int,v_assign.time_limit_minutes);
    v_assign.show_result_immediately := delivery_internal.reveal(v_wave.exam_rules,v_wave.due_at,v_assign.show_result_immediately);
  end if;
  select s.* into v_student
  from public.students s
  where s.id = v_auth_student_id
    and s.teacher_id = v_assign.teacher_id
    and (
      coalesce(s.is_test_student, false) = true
      or v_wave.id is not null
      or v_assign.student_id = s.id
      or (not v_assign.wave_only and (
        coalesce(v_assign.assigned_student_ids, '[]'::jsonb) ? s.id::text
        or exists (
          select from public.class_members cm
          where cm.student_id = s.id and coalesce(v_assign.target_class_ids, '[]'::jsonb) ? cm.class_id::text
        )
        or (
          v_assign.student_id is null
          and jsonb_array_length(coalesce(v_assign.target_class_ids, '[]'::jsonb)) = 0
          and jsonb_array_length(coalesce(v_assign.assigned_student_ids, '[]'::jsonb)) = 0
        )
      ))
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
      return delivery_internal.exam_result(v_assign, v_student, v_existing_sub);
    end if;
  end if;

  if not coalesce(v_student.is_test_student,false) then
    v_block := delivery_internal.attempt_block(v_wave, v_student.id);
    if v_block is not null then raise exception '%',v_block; end if;
  end if;
  insert into public.submissions (
    distribution_id,
    assignment_id, student_id, started_at, submitted_at,
    total_seconds, score_correct, score_total, tab_switch_count,
    time_log_by_part, status, client_attempt_id
  )
  values (
    v_wave.id, v_assign.id, v_student.id, coalesce(p_started_at, v_now), v_now,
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

      -- The AFTER INSERT trigger has already recorded this outcome. Enrich that
      -- same row, never insert or count it again. A missing row aborts the exam
      -- rather than silently losing the student's review item.
      select id, error_tags, status into strict v_existing_err
      from public.error_bank
      where student_id = v_student.id
        and question_id = v_q.id
      order by created_at desc, id desc
      limit 1;

      if v_existing_err.status = 'relapsed' then
        v_relapsed_errors := array_append(v_relapsed_errors, v_existing_err.id);
      end if;
      v_merged_tags := coalesce(v_existing_err.error_tags, '{}'::text[]);
      foreach v_beh_tag in array v_auto_tags_arr
      loop
        if v_beh_tag like 'beh_%' and not (v_beh_tag = any(v_merged_tags)) then
          v_merged_tags := array_append(v_merged_tags, v_beh_tag);
        end if;
      end loop;

      update public.error_bank
      set audio_script = coalesce(v_q.audio_script, audio_script),
          selected_option = v_selected,
          last_selected_option = v_selected,
          last_time_spent_seconds = v_time_spent,
          error_tags = case when coalesce(tag_verified, false) then v_merged_tags else v_auto_tags_arr end,
          primary_tag = case when coalesce(tag_verified, false) then primary_tag else v_primary_tag end,
          auto_tags = v_auto_tags_json,
          auto_confidence = v_confidence,
          auto_tag_reason = v_reason,
          diagnostic_evidence = coalesce(v_diagnostic_evidence, diagnostic_evidence),
          sub_skill = case when coalesce(tag_verified, false) then sub_skill else v_sub_skill end
      where id = v_existing_err.id and student_id = v_student.id;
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

  -- A tag can remain mastered after a miss on a previously seen question.
  -- Keep only this attempt's reopened items available for review, without
  -- changing the skill or any other question that shares the tag.
  if cardinality(v_relapsed_errors) > 0 then
    update public.error_bank
    set status = 'relapsed', mastered_at = null, updated_at = v_now
    where student_id = v_student.id and id = any(v_relapsed_errors) and status = 'mastered';
  end if;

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

create or replace function public.get_student_reading_books(
  p_pin text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_student record;
  v_result jsonb;
begin
  v_auth_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  select * into v_student
  from public.students
  where id = v_auth_student_id
  limit 1;

  if v_student is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không tìm thấy hồ sơ học sinh.';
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
          'author', b.author,
          'level', b.level,
          'description', b.description,
          'cover_url', b.cover_url,
          'story_scene_url', b.story_scene_url,
          'story_scene_layers', b.story_scene_layers,
          'status', b.status,
          'content_kind', b.content_kind,
          'show_answers_after_submit', coalesce(b.show_answers_after_submit, true),
          'worksheet_class_id', b.worksheet_class_id,
          'assigned_student_ids', jsonb_build_array(v_student.id),
          'created_at', b.created_at
        ),
        'due_at', d.due_at,
        'total_sections', progress.total,
        'completed_sections', progress.completed,
        'reviewed_sections', progress.reviewed,
        'in_progress_sections', progress.in_progress,
        'redo_sections', progress.redo,
        'redo_sections_count', progress.redo,
        'redo_section_titles', coalesce(progress.redo_titles,'[]'::jsonb),
        'next_section_title', progress.next_title,
        'latest_teacher_note', progress.last_note,
        'section_progress', coalesce(progress.sections,'[]'::jsonb)
      ) as book_item
    from public.reading_books b
    left join lateral delivery_internal.wave(b.teacher_id,b.id,v_student.id,'reading') d on true
    cross join lateral (
      select count(*) as total,
        count(*) filter (where r.status in ('submitted','reviewed')) as completed,
        count(*) filter (where r.status='reviewed') as reviewed,
        count(*) filter (where r.status='in_progress') as in_progress,
        count(*) filter (where redo_pending) as redo,
        jsonb_agg(rs.title order by rs.sort_order,rs.id) filter (where redo_pending) as redo_titles,
        (array_agg(rs.title order by redo_pending desc, (r.status='in_progress') desc nulls last,rs.sort_order,rs.id)
          filter (where r.id is null or r.status='in_progress' or redo_pending))[1] as next_title,
        (array_agg(trim(r.teacher_feedback) order by coalesce(r.reviewed_at,r.updated_at) desc)
          filter (where nullif(trim(r.teacher_feedback),'') is not null))[1] as last_note,
        jsonb_agg(jsonb_build_object(
          'section_id', r.section_id, 'status', r.status, 'grading_status', r.grading_status,
          'auto_score', coalesce(r.auto_score,0), 'auto_total', coalesce(r.auto_total,0),
          'time_spent_seconds', coalesce(r.time_spent_seconds,0),
          'reading_duration_seconds', r.reading_duration_seconds, 'reading_wpm', r.reading_wpm,
          'submitted_at', r.submitted_at, 'reviewed_at', r.reviewed_at
        ) order by rs.sort_order,rs.id) filter (where r.id is not null) as sections
      from public.reading_sections rs
      left join public.reading_submissions r on r.section_id=rs.id and r.student_id=v_student.id
      cross join lateral (select coalesce(r.status='reviewed' and
        r.teacher_item_notes #>> '{__meta_workflow,redo_required}'='true',false) as redo_pending) workflow
      where rs.book_id=b.id and (rs.is_unlocked is not false
        or (b.worksheet_class_id is null and b.content_kind is distinct from 'worksheet'))
    ) progress
    where b.status='published' and (b.teacher_id is null or b.teacher_id=v_student.teacher_id)
      and (d.id is not null
      or (not b.wave_only and (
        (b.worksheet_class_id is not null and
          worksheet_internal.assigned_to_student(b.worksheet_class_id,b.teacher_id,b.assigned_student_ids,v_student.id))
        or (b.worksheet_class_id is null and (
          coalesce(b.assigned_student_ids,'[]'::jsonb) ? v_student.id::text
          or (b.content_kind is distinct from 'worksheet' and (
            coalesce(v_student.is_test_student,false)
            or exists (select from public.reading_submissions prior where prior.book_id=b.id and prior.student_id=v_student.id)
          ))
        ))
      ))
      )
  ) sub_books;

  return v_result;
end;
$$;

create or replace function public.get_reading_book_detail(
  p_pin text default null,
  p_book_id uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_student record;
  v_book record;
  v_sections jsonb;
  v_activities jsonb;
  v_submissions jsonb;
begin
  if p_book_id is null then
    raise exception 'Thiếu book_id.';
  end if;

  v_auth_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  select * into v_student
  from public.students
  where id = v_auth_student_id
  limit 1;

  if v_student is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không tìm thấy hồ sơ học sinh.';
  end if;

  select * into v_book
  from public.reading_books b
  where b.id = p_book_id
    and b.status = 'published'
    and (b.teacher_id is null or b.teacher_id = v_student.teacher_id)
    and (
      public.is_student_assigned_via_distribution(b.teacher_id, b.id, v_student.id)
      or (not b.wave_only and (
        (b.worksheet_class_id is not null and
          worksheet_internal.assigned_to_student(b.worksheet_class_id,b.teacher_id,b.assigned_student_ids,v_student.id))
        or (b.worksheet_class_id is null and (
          coalesce(b.assigned_student_ids,'[]'::jsonb) ? v_student.id::text
          or (b.content_kind is distinct from 'worksheet' and (
            coalesce(v_student.is_test_student,false)
            or exists (select from public.reading_submissions prior where prior.book_id=b.id and prior.student_id=v_student.id)
            or coalesce(b.assigned_student_ids,'[]'::jsonb)='[]'::jsonb
          ))
        ))
      ))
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
      'is_unlocked', s.is_unlocked,
      'content_markdown', s.content_markdown,
      'word_count', coalesce(s.word_count, 0),
      'audio_url', s.audio_url,
      'audio_start_sec', s.audio_start_sec,
      'audio_end_sec', s.audio_end_sec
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
      'payload', case
        when (v_book.worksheet_class_id is not null or v_book.content_kind = 'worksheet')
          and a.activity_type = 'short_answer'
          and jsonb_typeof(a.payload -> 'questions') = 'array'
          and not (
            coalesce(v_book.show_answers_after_submit, true)
            and exists (
              select 1 from public.reading_submissions rsub
              where rsub.student_id = v_student.id
                and rsub.section_id = a.section_id
                and (
                  rsub.status = 'reviewed' or
                  (rsub.status = 'submitted' and rsub.grading_status = 'teacher_graded')
                )
            )
          )
        then jsonb_set(a.payload, '{questions}', (
          select coalesce(jsonb_agg(
            case when jsonb_typeof(q.item) = 'object' then q.item - 'sample_answer' else q.item end
            order by q.ord
          ), '[]'::jsonb)
          from jsonb_array_elements(a.payload -> 'questions') with ordinality as q(item, ord)
        ))
        when a.activity_type = 'multi_select'
          and jsonb_typeof(a.payload -> 'items') = 'array'
          and not (
            coalesce(v_book.show_answers_after_submit, true)
            and exists (
              select 1 from public.reading_submissions rsub
              where rsub.student_id = v_student.id
                and rsub.section_id = a.section_id
                and rsub.status in ('submitted', 'reviewed')
            )
          )
        then jsonb_set(
          coalesce(a.payload, '{}'::jsonb),
          '{items}',
          coalesce((
            select jsonb_agg(elem - 'correction' - 'evidence' - 'keywords')
            from jsonb_array_elements(a.payload -> 'items') as elem
          ), '[]'::jsonb)
        )
        else a.payload
      end,
      'allow_student_reference', coalesce(a.allow_student_reference, false),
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
      end,
      'item_explanations', case
        when coalesce(v_book.show_answers_after_submit, true)
          and exists (
            select 1 from public.reading_submissions rsub
            where rsub.student_id = v_student.id
              and rsub.section_id = a.section_id
              and rsub.status in ('submitted', 'reviewed')
          )
        then coalesce(a.item_explanations, '{}'::jsonb)
        else '{}'::jsonb
      end,
      'possible_answers', case
        when exists (
          select 1 from public.reading_submissions rsub
          where rsub.student_id = v_student.id
            and rsub.section_id = a.section_id
            and rsub.status in ('submitted', 'reviewed')
            and (
              a.grading_mode = 'auto'
              or coalesce(a.allow_student_reference, false) = true
              or rsub.status = 'reviewed'
              or coalesce(rsub.grading_status, 'auto_graded') = 'teacher_graded'
            )
        )
        then a.possible_answers
        else null
      end,
      'teacher_reference', case
        when exists (
          select 1 from public.reading_submissions rsub
          where rsub.student_id = v_student.id
            and rsub.section_id = a.section_id
            and rsub.status in ('submitted', 'reviewed')
            and (
              a.grading_mode = 'auto'
              or coalesce(a.allow_student_reference, false) = true
              or rsub.status = 'reviewed'
              or coalesce(rsub.grading_status, 'auto_graded') = 'teacher_graded'
            )
        )
        then a.teacher_reference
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
      'grading_status', coalesce(sub.grading_status, 'auto_graded'),
      'manual_evaluations', coalesce(sub.manual_evaluations, '{}'::jsonb),
      'time_spent_seconds', coalesce(sub.time_spent_seconds, 0),
      'reading_duration_seconds', coalesce(sub.reading_duration_seconds, 0),
      'reading_wpm', coalesce(sub.reading_wpm, 0),
      'teacher_feedback', sub.teacher_feedback,
      'teacher_item_notes', coalesce(sub.teacher_item_notes, '{}'::jsonb),
      'submitted_at', sub.submitted_at,
      'reviewed_at', sub.reviewed_at,
      'teacher_reviewed_at', sub.teacher_reviewed_at,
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
      'author', v_book.author,
      'level', v_book.level,
      'description', v_book.description,
      'cover_url', v_book.cover_url,
      'story_scene_url', v_book.story_scene_url,
      'story_scene_layers', v_book.story_scene_layers,
      'audio_url', v_book.audio_url,
      'status', v_book.status,
      'content_kind', v_book.content_kind,
      'show_answers_after_submit', coalesce(v_book.show_answers_after_submit, true),
      'worksheet_class_id', v_book.worksheet_class_id,
      'assigned_student_ids', jsonb_build_array(v_student.id),
      'created_at', v_book.created_at
    ),
    'sections', v_sections,
    'activities', v_activities,
    'submissions', v_submissions
  );
end;
$$;

create or replace function public.save_student_reading_section(
  p_pin text default null,
  p_book_id uuid default null,
  p_section_id uuid default null,
  p_answers jsonb default '{}'::jsonb,
  p_status text default 'in_progress',
  p_time_spent_seconds int default 0,
  p_reading_duration_seconds int default null,
  p_reading_wpm int default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_student record;
  v_section record;
  v_eval jsonb;
  v_auto_score int := 0;
  v_auto_total int := 0;
  v_has_manual boolean := false;
  v_next_grading_status text := 'auto_graded';
  v_reading_duration int := 0;
  v_reading_wpm int := 0;
  v_saved public.reading_submissions;
begin
  if p_book_id is null or p_section_id is null then
    raise exception 'Thiếu book_id hoặc section_id.';
  end if;

  if p_status is null or p_status not in ('in_progress', 'submitted') then
    raise exception 'Trạng thái lưu bài không hợp lệ.';
  end if;

  v_auth_student_id := public.resolve_authorized_student_id(
    null,
    nullif(trim(coalesce(p_pin, '')), '')
  );

  select * into v_student
  from public.students
  where id = v_auth_student_id
  limit 1;

  if v_student is null then
    raise exception 'UNAUTHORIZED_STUDENT_ACCESS: Không tìm thấy hồ sơ học sinh.';
  end if;

  select s.* into v_section
  from public.reading_sections s
  join public.reading_books b on b.id = s.book_id
  where s.id = p_section_id
    and s.book_id = p_book_id
    and b.status = 'published'
    and (b.teacher_id is null or b.teacher_id = v_student.teacher_id)
    and (
      public.is_student_assigned_via_distribution(b.teacher_id, b.id, v_student.id)
      or (not b.wave_only and (
        (b.worksheet_class_id is not null and
          worksheet_internal.assigned_to_student(b.worksheet_class_id,b.teacher_id,b.assigned_student_ids,v_student.id))
        or (b.worksheet_class_id is null and (
          coalesce(b.assigned_student_ids,'[]'::jsonb) ? v_student.id::text
          or (b.content_kind is distinct from 'worksheet' and (
            coalesce(v_student.is_test_student,false)
            or exists (select from public.reading_submissions prior where prior.book_id=b.id and prior.student_id=v_student.id)
            or coalesce(b.assigned_student_ids,'[]'::jsonb)='[]'::jsonb
          ))
        ))
      ))
    )
  limit 1 for share of b;

  if v_section is null then
    raise exception 'Không tìm thấy mục bài tập hoặc sách chưa xuất bản.';
  end if;

  if not coalesce(v_section.is_unlocked, true) then
    raise exception 'Mục bài tập này hiện đang khóa bởi giáo viên.';
  end if;

  v_eval := public._compute_reading_section_evaluation(
    p_section_id,
    coalesce(p_answers, '{}'::jsonb)
  );
  v_auto_score := coalesce((v_eval ->> 'auto_score')::int, 0);
  v_auto_total := coalesce((v_eval ->> 'auto_total')::int, 0);
  v_has_manual := coalesce((v_eval ->> 'has_manual')::boolean, false);

  v_next_grading_status := case
    when v_has_manual then 'pending_review'
    else 'auto_graded'
  end;

  v_reading_duration := greatest(0, coalesce(p_reading_duration_seconds, 0));
  if coalesce(v_section.word_count, 0) > 0 and v_reading_duration >= 5 then
    v_reading_wpm := least(
      1200,
      greatest(1, round((v_section.word_count::numeric / v_reading_duration::numeric) * 60)::int)
    );
  else
    v_reading_wpm := least(1200, greatest(0, coalesce(p_reading_wpm, 0)));
  end if;

  insert into public.reading_submissions (
    student_id,
    book_id,
    section_id,
    answers,
    auto_score,
    auto_total,
    status,
    grading_status,
    time_spent_seconds,
    reading_duration_seconds,
    reading_wpm,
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
    v_next_grading_status,
    greatest(0, coalesce(p_time_spent_seconds, 0)),
    v_reading_duration,
    v_reading_wpm,
    case when p_status = 'submitted' then now() else null end,
    now()
  )
  on conflict (student_id, section_id)
  do update set
    answers = excluded.answers,
    auto_score = excluded.auto_score,
    auto_total = excluded.auto_total,
    status = excluded.status,
    grading_status = case when excluded.status='submitted' then excluded.grading_status
      else public.reading_submissions.grading_status end,
    time_spent_seconds = greatest(
      coalesce(public.reading_submissions.time_spent_seconds, 0),
      excluded.time_spent_seconds
    ),
    reading_duration_seconds = case
      when excluded.reading_duration_seconds > 0 then excluded.reading_duration_seconds
      else coalesce(public.reading_submissions.reading_duration_seconds, 0)
    end,
    reading_wpm = case
      when excluded.reading_duration_seconds > 0 and excluded.reading_wpm > 0 then excluded.reading_wpm
      when excluded.reading_wpm > 0 and coalesce(public.reading_submissions.reading_wpm, 0) = 0 then excluded.reading_wpm
      else coalesce(public.reading_submissions.reading_wpm, 0)
    end,
    submitted_at = case when excluded.status='submitted' then clock_timestamp()
      else public.reading_submissions.submitted_at end,
    updated_at = clock_timestamp()
  -- Evaluate against the locked row, including a concurrent INSERT that won the race.
  where excluded.status = 'submitted' or (
    reading_submissions.status = 'in_progress'
    and reading_submissions.submitted_at is null
    and reading_submissions.teacher_reviewed_at is null
    and reading_submissions.reviewed_at is null
    and reading_submissions.grading_status is distinct from 'teacher_graded'
    and coalesce(btrim(reading_submissions.teacher_item_notes ->> '__section_reviewed_at'), '') = ''
  )
  returning * into v_saved;
  if not found then
    raise exception 'Bài đã được nộp. Bản nháp này chưa được lưu lên máy chủ.';
  end if;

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
      'grading_status', coalesce(v_saved.grading_status, 'auto_graded'),
      'manual_evaluations', coalesce(v_saved.manual_evaluations, '{}'::jsonb),
      'time_spent_seconds', coalesce(v_saved.time_spent_seconds, 0),
      'reading_duration_seconds', coalesce(v_saved.reading_duration_seconds, 0),
      'reading_wpm', coalesce(v_saved.reading_wpm, 0),
      'teacher_feedback', v_saved.teacher_feedback,
      'teacher_item_notes', coalesce(v_saved.teacher_item_notes, '{}'::jsonb),
      'submitted_at', v_saved.submitted_at,
      'reviewed_at', v_saved.reviewed_at,
      'teacher_reviewed_at', v_saved.teacher_reviewed_at,
      'updated_at', v_saved.updated_at
    )
  );
end;
$$;

create or replace function public.teacher_grading_queue(p_filters jsonb)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog, public as $$
declare
  teacher uuid := auth.uid();
  safe_filters jsonb := case when jsonb_typeof(p_filters) = 'object' then p_filters else '{}'::jsonb end;
  reviewed jsonb := case when jsonb_typeof(safe_filters->'reviewed') = 'array' then safe_filters->'reviewed' else '[]'::jsonb end;
  conflicts jsonb := case when jsonb_typeof(safe_filters->'conflicts') = 'array' then safe_filters->'conflicts' else '[]'::jsonb end;
  track_filter text := coalesce(safe_filters->>'track', 'all');
  class_filter text := coalesce(safe_filters->>'classId', 'all');
  status_filter text := coalesce(safe_filters->>'status', 'needs_action');
  skill_filter text := coalesce(safe_filters->>'skill', 'all');
  show_tests boolean := coalesce((safe_filters->>'showTests')::boolean, false);
  raw_search text := btrim(coalesce(safe_filters->>'search', ''));
  search_query text := replace(replace(replace(teacher_queue.norm_search(raw_search), '\', '\\'), '%', '\%'), '_', '\_');
  sort_mode text := coalesce(nullif(safe_filters->>'sort', ''), 'priority');
  -- Older clients still expect all pending cards. Opt in explicitly.
  compact boolean := coalesce(safe_filters->>'compact', '') = 'true';
  bell_student text := safe_filters->>'bellStudentId';
  page_size constant integer := 15;
  requested_page integer := greatest(1, coalesce(
    case when (safe_filters->>'page') ~ '^\d+$' then (safe_filters->>'page')::integer else 1 end,
    1
  ));
begin
  if teacher is null then raise exception 'Teacher sign-in required' using errcode = '42501'; end if;
  return (
  with pupils as materialized (
    select s.id, s.name, coalesce(s.is_test_student,s.is_demo_account,false) as test,
      coalesce(array_agg(c.id::text order by c.name) filter (where c.id is not null),'{}') as class_ids,
      coalesce(array_agg(c.name order by c.name) filter (where c.id is not null),'{}') as class_names
    from public.students s left join public.class_members m on m.student_id = s.id
    left join public.classes c on c.id = m.class_id and not c.is_archived
    where s.teacher_id = teacher group by s.id
  ),
  raw(skill, source, student_id, track, stamp, state, title, meta) as (
    select 'exam', s.id, s.student_id, coalesce(a.track,'toeic'), s.submitted_at,
      case when s.status = 'needs_redo' then 'waiting_student_redo'
        when s.status = 'reviewed' or s.teacher_reviewed_at is not null or s.teacher_feedback ~ '\S'
          or reviewed ? ('exam:' || s.id) then 'reviewed_completed'
        when conflicts ? a.id::text or exists (
          select from public.submission_answers sa join public.questions q on q.id = sa.question_id
          where sa.submission_id = s.id and q.assignment_id = s.assignment_id
            and q.question_format = 'short_answer' and sa.text_answer ~ '\S'
            and (jsonb_typeof(q.accepted_answers) is distinct from 'array' or q.accepted_answers = '[]'::jsonb)
        ) then 'needs_manual_grading' else 'needs_homework_review' end,
      a.title, jsonb_build_object('examSubmissionId',s.id,'examRawStatus',s.status,'reviewModule','exam',
        'examSummary',jsonb_build_object('id',s.id,'assignment_id',s.assignment_id,'student_id',s.student_id,
          'status',s.status,'score_scale_type',s.score_scale_type,'scaled_score',s.scaled_score,
          'score_correct',s.score_correct,'score_total',s.score_total,'tab_switch_count',coalesce(s.tab_switch_count,0),
          'teacher_reviewed_at',s.teacher_reviewed_at,'teacher_feedback',left(s.teacher_feedback,101),
          'redo_note',left(s.redo_note,101)))
    from public.submissions s
    join pupils p on p.id = s.student_id
    join public.assignments a on a.id = s.assignment_id
    union all
    select 'reading', r.id, r.student_id, 'general', coalesce(r.submitted_at,r.updated_at), audit.state,
      concat(b.title,' · ',sec.title), jsonb_build_object('readingBookId',b.id,'readingBookTitle',b.title,
        'sectionId',sec.id,'firstUngradedActivityId',audit.first_missing,'partial',audit.partial,
        'reviewModule','reading','scoreLabel',concat(coalesce(r.auto_score,0),'/',coalesce(r.auto_total,0),' trắc nghiệm'))
    from public.reading_submissions r
    join pupils p on p.id = r.student_id
    join public.reading_sections sec on sec.id=r.section_id
    join public.reading_books b on b.id=sec.book_id
    cross join lateral teacher_queue.reading_state(r,
      reviewed ? ('reading:'||r.id) and (r.submitted_at is null or
        coalesce((safe_filters->'reviewedAt'->>('reading:'||r.id))::timestamptz >= r.submitted_at,false))) audit
    union all
    select 'writing', w.id, w.student_id, t.track, coalesce(w.draft2_submitted_at,w.draft1_submitted_at,w.updated_at),
      case when w.workflow_status = 'needs_redo' then 'waiting_student_redo'
        when w.workflow_status = 'submitted_pending' or
          (coalesce(w.draft1_submitted_at,w.draft2_submitted_at) is not null and w.graded_at is null)
          then 'needs_manual_grading' else 'reviewed_completed' end,
      t.title, jsonb_build_object('writingSubmissionId',w.id,'words',coalesce(w.draft2_word_count,w.draft1_word_count),
        'band',case when jsonb_typeof(w.criteria_scores)='object' then w.criteria_scores->'overall_band' else null end,
        'risk',case when jsonb_typeof(w.draft1_telemetry)='object' then w.draft1_telemetry->>'ai_risk_level' else null end)
    from public.writing_submissions w
    join pupils p on p.id = w.student_id
    join public.writing_tasks t on t.id=w.task_id
    where w.workflow_status <> 'not_started' or coalesce(w.draft1_submitted_at,w.draft2_submitted_at) is not null
      or w.draft1_word_count > 0 or w.draft1_text ~ '\S'
    union all
    select 'structure_clinic', s.id, s.student_id, t.track, coalesce(s.submitted_at,s.updated_at),
      case when s.workflow_status='needs_redo' then 'waiting_student_redo'
        when s.workflow_status='submitted_pending' or (s.submitted_at is not null and s.graded_at is null)
          then 'needs_manual_grading' else 'reviewed_completed' end,
      concat(t.target_structure,' (',t.title,')'), jsonb_build_object('clinicSubmissionId',s.id,
        'scoreLabel',concat(case when jsonb_typeof(s.student_sentences)='array' then jsonb_array_length(s.student_sentences) else 0 end,' câu tự viết · Chặng 2-3: ',coalesce(s.guided_score_correct,0),'/',coalesce(s.guided_score_total,0)),
        'sentence',case when jsonb_typeof(s.student_sentences)='array' then left(s.student_sentences->0->>'sentence',105) else null end,
        'paste',case when jsonb_typeof(s.anti_cheat_telemetry)='object' then s.anti_cheat_telemetry->'blocked_paste_count' else null end)
    from public.structure_clinic_submissions s
    join pupils p on p.id = s.student_id
    join public.structure_clinics t on t.id=s.clinic_id
    where s.workflow_status <> 'not_started' or s.submitted_at is not null
      or (jsonb_typeof(s.student_sentences)='array' and s.student_sentences->0 is not null)
    union all
    select 'speaking', s.id, s.student_id, t.track, coalesce(s.latest_submitted_at,s.updated_at),
      case when s.workflow_status='needs_redo' then 'waiting_student_redo'
        when s.workflow_status='submitted_pending' or
          ((s.latest_submitted_at is not null or (jsonb_typeof(s.attempts)='array' and s.attempts->0 is not null)) and s.graded_at is null)
          then 'needs_manual_grading' else 'reviewed_completed' end,
      t.title, jsonb_build_object('speakingSubmissionId',s.id,
        'band',case when jsonb_typeof(s.rubric_scores)='object' then s.rubric_scores->'overall_band' else null end,
        'match',case when jsonb_typeof(s.rubric_scores)='object' then s.rubric_scores->'shadowing_match_pct' else null end,
        'feedback',left(s.teacher_overall_feedback,100))
    from public.speaking_submissions s
    join pupils p on p.id = s.student_id
    join public.speaking_tasks t on t.id=s.task_id
    where s.workflow_status <> 'not_started' or s.latest_submitted_at is not null
      or (jsonb_typeof(s.attempts)='array' and s.attempts->0 is not null)
    union all
    select 'listening_redo', coalesce(s.id,t.id), t.student_id, coalesce(t.track,'toeic'),
      coalesce(s.submitted_at,s.updated_at,t.completed_at,t.created_at),
      case when t.workflow_status <> 'completed' then 'waiting_student_redo'
        when s.teacher_reviewed_at is not null or reviewed ? ('listening_redo:'||coalesce(s.id,t.id))
          or reviewed ? ('listening_redo:'||t.id) then 'reviewed_completed' else 'needs_homework_review' end,
      t.title, jsonb_build_object('taskId',t.id,'reviewModule','listening_redo',
        'scoreLabel',concat(coalesce(s.completed_count,0),'/',coalesce(s.total_count, case when jsonb_typeof(t.items)='array' then jsonb_array_length(t.items) else 0 end),' câu'))
    from public.listening_redo_tasks t
    join pupils p on p.id = t.student_id
    left join public.listening_redo_submissions s
      on s.redo_task_id=t.id and s.student_id=t.student_id
    union all
    select 'error_redo', t.id, t.student_id, coalesce(t.track,'toeic'), coalesce(t.completed_at,t.created_at),
      case when t.workflow_status <> 'completed' then 'waiting_student_redo'
        when t.teacher_reviewed_at is not null or reviewed ? ('error_redo:'||t.id) then 'reviewed_completed'
        else 'needs_homework_review' end,
      t.title, jsonb_build_object('reviewModule','error_redo','scoreLabel',case when t.workflow_status='completed'
        then concat('Làm lại chọn lọc · Đúng ',coalesce(t.score_correct,0),'/',coalesce(nullif(t.score_total,0), case when jsonb_typeof(t.items)='array' then jsonb_array_length(t.items) else 0 end),' câu')
        else concat('Đang chờ HS làm (',case when jsonb_typeof(t.items)='array' then jsonb_array_length(t.items) else 0 end,' câu)') end)
    from public.error_redo_tasks t
    join pupils p on p.id = t.student_id
    union all
    select 'speed_reading', s.id, s.student_id, coalesce(t.track,'general'), s.created_at,
      case when s.teacher_reviewed_at is not null or reviewed ? ('speed_reading:'||s.id) then 'reviewed_completed'
        else 'needs_homework_review' end,
      coalesce(t.title,'Bài Đọc nhanh'),jsonb_build_object('reviewModule','speed_reading',
        'scoreLabel',concat(coalesce(s.wpm_score::text,'—'),' WPM · ',coalesce(s.comprehension_pct,0),'% hiểu'),
        'warningLabel',case when s.is_suspicious_wpm then 'WPM >600 nghi đọc lướt' end)
    from public.speed_reading_attempts s
    join pupils p on p.id = s.student_id
    left join public.speed_reading_tasks t on t.id=s.task_id
    union all
    select 'video_worksheet', v.submission_id, v.student_id, 'general', v.submitted_at,
      case when v.reviewed_at is not null or v.confirmed_at is not null or v.has_feedback
        or reviewed ? ('video_worksheet:' || v.submission_id) then 'reviewed_completed'
        else 'needs_manual_grading' end,
      concat('Video · ', v.title),
      jsonb_build_object(
        'videoAssignmentId', v.assignment_id,
        'scoreLabel', concat(v.answer_count, ' câu trả lời')
      )
    from teacher_queue.video_worksheet_rows(teacher) v
    join pupils p on p.id = v.student_id
  ),
  queue as materialized (
    select r.*, p.name, p.test, p.class_names, p.class_ids, skill || '-' || source as id,
      (class_filter = 'all' or class_filter = any(p.class_ids))
        and (track_filter in ('all','speed_reading') or track in ('general',track_filter)) as in_scope,
      state in ('needs_manual_grading','needs_homework_review') as pending,
      (skill = 'reading' and coalesce((meta->>'partial')::boolean, false)) as is_partial,
      case state when 'needs_manual_grading' then 1 when 'needs_homework_review' then 2
        when 'waiting_student_redo' then 3 else 4 end as priority
    from raw r join pupils p on p.id = r.student_id where state is not null
  ),
  real_pending as (select * from queue where pending and not test),
  issues as (select student_id from public.question_issue_reports where status='open'),
  groups_by_student as (
    select student_id, name, class_names, count(*) as n,
      coalesce(jsonb_agg(id order by priority, stamp desc, id)
        filter (where not compact or student_id::text = bell_student), '[]'::jsonb) as ids
    from real_pending group by student_id, name, class_names
  ),
  totals as (
    select student_id, count(*) as n from (
      select student_id from real_pending union all
      select i.student_id from issues i join pupils p on p.id=i.student_id where not p.test
    ) all_items group by student_id
  ),
  visible as (
    select * from queue where in_scope and (show_tests or not test)
  ),
  student_scope as materialized (
    select v.*, receipt.id as receipt_id, coalesce(receipt.unseen,false) as unseen
    from visible v left join lateral (
      select f.id, f.seen_at is null as unseen
      from public.student_feedback_notifications f
      where f.student_id=v.student_id
        and (f.module_type=v.skill or (v.skill='reading' and f.module_type='extensive_reading'))
        and (f.source_id=v.source::text or (v.skill='reading' and f.section_key=v.meta->>'sectionId')
          or (v.skill='structure_clinic' and f.section_key=v.source::text))
      order by f.sent_at desc, f.id limit 1
    ) receipt on true
    where (nullif(safe_filters->>'studentId', '') is null or v.student_id::text = safe_filters->>'studentId')
      and (nullif(safe_filters->>'bookId','') is null or
        (v.skill='reading' and v.meta->>'readingBookId'=safe_filters->>'bookId'))
  ),
  badges as (
    select coalesce(skill,'all') as skill, count(*) as total, count(*) filter (where pending) as pending,
      coalesce(bool_or(priority=1),false) as manual
    from student_scope group by grouping sets ((skill),())
  ),
  scoped as (
    select * from student_scope
    where (skill_filter='all' or skill=skill_filter)
      and (not coalesce((safe_filters->>'unseen')::boolean,false) or unseen)
      and (
        search_query = ''
        or teacher_queue.norm_search(name || ' ' || coalesce(title, '')) like '%' || search_query || '%' escape '\'
      )
  ),
  digest as (
    select student_id, name, test, sum(n) as total, jsonb_object_agg(skill,n) as skills
    from (select student_id, name, test, skill, count(*) as n from scoped
      where pending group by student_id,name,test,skill) d
    group by student_id,name,test
  ),
  filtered as (
    select id, skill, priority, stamp, pending, name from scoped
    where status_filter='all'
      or state=status_filter
      or (status_filter='needs_action' and pending)
      or (status_filter='partially_graded' and pending and is_partial)
  ),
  ordered as (
    select id, skill, priority, stamp, pending, name,
      row_number() over (
        order by
          case when sort_mode = 'oldest' then stamp end asc nulls last,
          case when sort_mode = 'newest' then stamp end desc nulls last,
          case when sort_mode = 'student' then teacher_queue.norm_search(name) end asc nulls last,
          case when sort_mode = 'priority' or sort_mode not in ('oldest','newest','student') then priority end asc,
          case when sort_mode = 'priority' or sort_mode not in ('oldest','newest','student') then stamp end desc nulls last,
          priority asc,
          stamp desc nulls last,
          id asc
      ) as ord
    from filtered
  ),
  page as (
    select * from ordered
    order by ord
    limit page_size offset least(requested_page-1,
      greatest(0,((select count(*) from filtered)-1)/page_size))*page_size
  ),
  candidates as (
    (select id, skill, priority, stamp, pending, name, 0 as ord from filtered where skill='exam' and pending order by priority,stamp desc,id limit 2)
    union all
    (select id, skill, priority, stamp, pending, name, 0 as ord from filtered where skill='reading' and priority=1 order by stamp desc,id limit 2)
  ),
  details as (select id from page union select id from candidates),
  cards as (
    select q.id,
      (case
        when d.id is not null then q.meta
        else q.meta - 'examSummary' - 'feedback' - 'sentence'
      end) || jsonb_build_object(
        'id',q.id,'rawSubmissionId',q.source,'skill',q.skill,'reviewState',q.state,'track',q.track,
        'studentId',q.student_id,'studentName',q.name,'isDemoStudent',q.test,'isTestStudent',q.test,
        'classNames',q.class_names,'classIds',q.class_ids,'submittedAt',q.stamp,'title',q.title
      ) || case
        when d.id is null then '{}'::jsonb
        when q.skill='reading' then jsonb_build_object('readingSubmission',
          (select to_jsonb(r) from public.reading_submissions r where r.id=q.source limit 1))
        when q.skill='error_redo' then jsonb_build_object('errorRedoRecord',
          (select to_jsonb(t) from public.error_redo_tasks t where t.id=q.source limit 1))
        when q.skill='listening_redo' then jsonb_build_object('listeningRedoRecord', jsonb_build_object(
          'task',(select to_jsonb(t) from public.listening_redo_tasks t where t.id=(q.meta->>'taskId')::uuid limit 1),
          'submission',(select to_jsonb(s) from public.listening_redo_submissions s
            where s.id=q.source and s.redo_task_id=(q.meta->>'taskId')::uuid limit 1)))
        else '{}'::jsonb end as item
    from queue q left join details d on q.id=d.id
    where d.id is not null or (q.pending and not q.test and (not compact or q.student_id::text = bell_student))
  )
  select jsonb_build_object(
    'supportsSearch', true,
    'compact', compact,
    'receipts',coalesce((select jsonb_agg(f order by f.sent_at desc,f.id)
      from public.student_feedback_notifications f where f.id in
      (select s.receipt_id from student_scope s join details d using(id))),'[]'::jsonb),
    'followups',coalesce((select jsonb_agg(f order by f.sent_at desc,f.id)
      from public.student_feedback_notifications f join pupils p on p.id=f.student_id
      where f.student_reaction='has_question' and f.teacher_seen_followup_at is null),'[]'::jsonb),
    'items',coalesce((select jsonb_agg(item) from cards),'[]'::jsonb),
    'pageIds',coalesce((select jsonb_agg(id order by ord) from page),'[]'::jsonb),
    'nextIds',coalesce((select jsonb_agg(id order by priority,stamp desc,id) from candidates),'[]'::jsonb),
    'globalPending',(select count(*) from real_pending),
    'globalTotal',(select count(*) from real_pending)+(select count(*) from issues),
    'globalReading',(select count(*) from real_pending where skill='reading'),
    'byStudent',coalesce((select jsonb_object_agg(student_id,n) from totals),'{}'::jsonb),
    'groups',coalesce((select jsonb_agg(jsonb_build_object('studentId',student_id,'studentName',name,
      'classLabel',array_to_string(class_names,', '),'pendingCount',n,'ids',ids) order by n desc,name,student_id)
      from groups_by_student),'[]'::jsonb),
    'hiddenTests',(select count(*) from queue where in_scope and test),
    'outside',(select count(*) from queue where not in_scope and pending and (show_tests or not test)),
    'sampleNames',array(select distinct name from queue where not in_scope and pending
      and (show_tests or not test) order by name limit 3),
    'hasStudent',exists(select from visible where student_id::text = nullif(safe_filters->>'studentId', '')),
    'badges',coalesce((select jsonb_object_agg(skill,jsonb_build_object('total',total,'pending',pending,'hasManual',manual)) from badges),'{}'::jsonb),
    'unseenCount',(select count(*) from student_scope where unseen),
    'digest',coalesce((select jsonb_agg(jsonb_build_object('studentId',student_id,'studentName',name,
      'isTestStudent',test,'skills',skills) order by total desc,name,student_id) from digest),'[]'::jsonb),
    'counts',(select jsonb_build_object('all', count(*),'needs_action', count(*) filter(where pending),
      'needs_manual_grading', count(*) filter(where priority=1),
      'needs_homework_review', count(*) filter(where priority=2),
      'partially_graded', count(*) filter(where pending and is_partial),
      'waiting_student_redo', count(*) filter(where priority=3),
      'reviewed_completed', count(*) filter(where priority=4)) from scoped)
  ));
end;
$$;

notify pgrst, 'reload schema';
