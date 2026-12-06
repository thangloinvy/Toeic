-- ============================================================================
-- Migration 016: Hệ thống Theo dõi Tiến trình 0% -> 100% (5 Cột mốc, 4 Trọng số & 3 Cờ đỏ)
-- Idempotent & an toàn khi chạy lại nhiều lần. KHÔNG dùng CTE/alias v_teacher_id.
-- ============================================================================

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS baseline_listening INT NOT NULL DEFAULT 300,
  ADD COLUMN IF NOT EXISTS baseline_reading INT NOT NULL DEFAULT 160,
  ADD COLUMN IF NOT EXISTS buffer_target_score INT,
  ADD COLUMN IF NOT EXISTS target_listening INT NOT NULL DEFAULT 395,
  ADD COLUMN IF NOT EXISTS target_reading INT NOT NULL DEFAULT 255,
  ADD COLUMN IF NOT EXISTS completed_sessions INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_sessions INT NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS vocab_goal_count INT NOT NULL DEFAULT 200;

UPDATE public.students
SET buffer_target_score = COALESCE(target_score, 600) + 50
WHERE buffer_target_score IS NULL;

CREATE TABLE IF NOT EXISTS public.student_score_checkpoints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  checkpoint_type TEXT NOT NULL CHECK (checkpoint_type IN ('baseline', 'mini_test', 'half_test', 'full_test', 'teacher_eval')),
  session_number INT,
  title TEXT NOT NULL,
  listening_score INT NOT NULL CHECK (listening_score >= 5 AND listening_score <= 495),
  reading_score INT NOT NULL CHECK (reading_score >= 5 AND reading_score <= 495),
  total_score INT GENERATED ALWAYS AS (listening_score + reading_score) STORED,
  lucky_guess_rate NUMERIC(5,2),
  is_official_full_test BOOLEAN NOT NULL DEFAULT false,
  note TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_score_checkpoints_student_date
  ON public.student_score_checkpoints (student_id, recorded_at DESC);

ALTER TABLE public.student_score_checkpoints ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_score_checkpoints TO authenticated;

DROP POLICY IF EXISTS "Teacher manages score checkpoints of own students" ON public.student_score_checkpoints;
CREATE POLICY "Teacher manages score checkpoints of own students"
  ON public.student_score_checkpoints FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.students st
      WHERE st.id = student_score_checkpoints.student_id
        AND st.teacher_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.students st
      WHERE st.id = student_score_checkpoints.student_id
        AND st.teacher_id = auth.uid()
    )
  );

-- ============================================================================
-- RPC SECURITY DEFINER cho Học sinh: get_student_progress_summary(p_pin TEXT)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_student_progress_summary(p_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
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
BEGIN
  IF p_pin IS NULL OR length(trim(p_pin)) = 0 THEN
    RAISE EXCEPTION 'Thiếu mã PIN học sinh.';
  END IF;

  SELECT * INTO v_student
  FROM public.students
  WHERE trim(upper(pin_code)) = trim(upper(p_pin))
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_student IS NULL THEN
    RAISE EXCEPTION 'Không tìm thấy học sinh với mã PIN này.';
  END IF;

  -- 1. Checkpoints (mới nhất trước)
  SELECT coalesce(jsonb_agg(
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
    ) ORDER BY cp.recorded_at DESC
  ), '[]'::jsonb)
  INTO v_checkpoints
  FROM public.student_score_checkpoints cp
  WHERE cp.student_id = v_student.id;

  -- 2. CBT Metrics theo từng Part 1-7
  WITH part_stats AS (
    SELECT
      q.part,
      count(*)::int AS answered,
      count(*) FILTER (WHERE sa.is_correct)::int AS raw_correct,
      coalesce(sum(
        CASE
          WHEN sa.is_correct AND coalesce(sa.is_lucky_guess, false) THEN 0.5
          WHEN sa.is_correct THEN 1.0
          ELSE 0.0
        END
      ), 0)::numeric AS real_correct_credits,
      count(*) FILTER (WHERE coalesce(sa.is_lucky_guess, false))::int AS lucky_guess_count,
      avg(sa.time_spent_seconds) FILTER (WHERE sa.time_spent_seconds IS NOT NULL AND sa.time_spent_seconds >= 0)::numeric AS avg_seconds
    FROM public.submission_answers sa
    JOIN public.submissions sub ON sub.id = sa.submission_id
    JOIN public.questions q ON q.id = sa.question_id
    WHERE sub.student_id = v_student.id
      AND q.part BETWEEN 1 AND 7
    GROUP BY q.part
  )
  SELECT coalesce(jsonb_object_agg(
    ps.part::text,
    jsonb_build_object(
      'part', ps.part,
      'answered', ps.answered,
      'raw_correct', ps.raw_correct,
      'real_correct_credits', round(ps.real_correct_credits, 2),
      'lucky_guess_count', ps.lucky_guess_count,
      'raw_accuracy', coalesce(round((ps.raw_correct * 100.0 / nullif(ps.answered, 0))::numeric, 2), 0),
      'real_accuracy', coalesce(round((ps.real_correct_credits * 100.0 / nullif(ps.answered, 0))::numeric, 2), 0),
      'avg_seconds', CASE WHEN ps.avg_seconds IS NULL THEN NULL ELSE round(ps.avg_seconds, 2) END
    )
  ), '{}'::jsonb)
  INTO v_parts
  FROM part_stats ps;

  SELECT
    count(*) FILTER (WHERE q.part = 5)::int,
    round(avg(sa.time_spent_seconds) FILTER (WHERE q.part = 5 AND sa.time_spent_seconds IS NOT NULL AND sa.time_spent_seconds >= 0)::numeric, 2),
    round(avg(sa.time_spent_seconds) FILTER (WHERE q.part = 7 AND sa.time_spent_seconds IS NOT NULL AND sa.time_spent_seconds >= 0)::numeric, 2),
    count(*)::int,
    coalesce(round((count(*) FILTER (WHERE coalesce(sa.is_lucky_guess, false)) * 100.0 / nullif(count(*), 0))::numeric, 2), 0)
  INTO
    v_part5_count,
    v_part5_avg_seconds,
    v_part7_avg_seconds,
    v_total_answered,
    v_global_lucky_rate
  FROM public.submission_answers sa
  JOIN public.submissions sub ON sub.id = sa.submission_id
  JOIN public.questions q ON q.id = sa.question_id
  WHERE sub.student_id = v_student.id;

  SELECT
    count(*)::int,
    max(submitted_at),
    count(*) FILTER (WHERE submitted_at >= now() - interval '14 days')::int
  INTO v_total_submissions, v_last_submission_at, v_submissions_14d
  FROM public.submissions
  WHERE student_id = v_student.id;

  WITH recent_subs AS (
    SELECT id
    FROM public.submissions
    WHERE student_id = v_student.id
    ORDER BY submitted_at DESC
    LIMIT 3
  )
  SELECT coalesce(round((count(*) FILTER (WHERE coalesce(sa.is_lucky_guess, false)) * 100.0 / nullif(count(*), 0))::numeric, 2), 0)
  INTO v_recent_lucky_rate
  FROM public.submission_answers sa
  JOIN recent_subs rs ON rs.id = sa.submission_id;

  -- 3. Error Bank Summary
  SELECT
    count(*)::int,
    count(*) FILTER (WHERE status = 'mastered')::int,
    count(*) FILTER (WHERE status IN ('new', 'reviewing'))::int,
    count(*) FILTER (WHERE coalesce(tag_verified, false) = true)::int,
    count(*) FILTER (WHERE coalesce(wrong_count, 1) >= 2)::int
  INTO v_err_total, v_err_mastered, v_err_active, v_err_verified, v_err_repeat
  FROM public.error_bank
  WHERE student_id = v_student.id;

  -- 4. Vocab & Gravity Habit Summary
  SELECT
    count(*) FILTER (WHERE coalesce(status, 'approved') = 'approved')::int,
    count(*) FILTER (WHERE coalesce(status, 'approved') = 'approved' AND mastery_level >= 2)::int,
    count(*) FILTER (WHERE coalesce(status, 'approved') = 'approved' AND next_review_at <= now())::int
  INTO v_vocab_approved, v_vocab_mastered, v_vocab_overdue
  FROM public.vocab_cards
  WHERE student_id = v_student.id;

  SELECT count(*)::int
  INTO v_gravity_games_count
  FROM public.vocab_game_sessions
  WHERE student_id = v_student.id
    AND game_type = 'gravity';

  WITH recent_gravity AS (
    SELECT accuracy
    FROM public.vocab_game_sessions
    WHERE student_id = v_student.id
      AND game_type = 'gravity'
      AND accuracy IS NOT NULL
    ORDER BY played_at DESC
    LIMIT 3
  )
  SELECT CASE WHEN count(*) > 0 THEN round(avg(accuracy)::numeric, 2) ELSE NULL END
  INTO v_gravity_recent_acc
  FROM recent_gravity;

  -- 5. Extensive Reading Habit Summary
  WITH assigned_books AS (
    SELECT b.id
    FROM public.reading_books b
    WHERE b.status = 'published'
      AND (b.teacher_id IS NULL OR b.teacher_id = v_student.teacher_id)
      AND (
        jsonb_array_length(coalesce(b.assigned_student_ids, '[]'::jsonb)) = 0
        OR coalesce(b.assigned_student_ids, '[]'::jsonb) ? (v_student.id::text)
      )
  )
  SELECT
    count(rs.id)::int,
    count(DISTINCT rsub.section_id) FILTER (WHERE rsub.status IN ('submitted', 'reviewed'))::int
  INTO v_reading_total_sections, v_reading_completed_sections
  FROM public.reading_sections rs
  JOIN assigned_books ab ON ab.id = rs.book_id
  LEFT JOIN public.reading_submissions rsub
    ON rsub.section_id = rs.id
   AND rsub.student_id = v_student.id;

  RETURN jsonb_build_object(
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
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_student_progress_summary(TEXT) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
