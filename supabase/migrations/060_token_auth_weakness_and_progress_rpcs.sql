-- ============================================================================
-- Migration 060: Hỗ trợ xác thực x-student-token cho 2 RPC:
--   1) public.get_student_weakness_profile(p_pin text)
--   2) public.get_student_progress_summary(p_pin text)
-- Giữ nguyên chữ ký 1 tham số (p_pin text) để tương thích 100% client hiện tại
-- và không tạo overload PostgREST. Khi đăng nhập bằng session token (p_pin rỗng),
-- sử dụng public.resolve_authorized_student_id(...) với fallback p_pin cũ.
-- ============================================================================

create or replace function public.get_student_weakness_profile(
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_student record;
  v_error_items jsonb;
  v_part_stats jsonb;
  v_recent_time_logs jsonb;
  v_due_vocab int := 0;
  v_approved_vocab int := 0;
  v_top_missed jsonb := '[]'::jsonb;
  v_pending_assignments jsonb := '[]'::jsonb;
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

revoke all on function public.get_student_weakness_profile(text) from public;
grant execute on function public.get_student_weakness_profile(text) to anon, authenticated, service_role;

create or replace function public.get_student_progress_summary(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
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

revoke all on function public.get_student_progress_summary(text) from public;
grant execute on function public.get_student_progress_summary(text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
