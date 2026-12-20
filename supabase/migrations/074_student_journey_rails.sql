-- 074_student_journey_rails.sql
-- Track-aware Competency Rail Map & Teacher Decision Support (1 table, strict RLS, idempotent 100%).

CREATE TABLE IF NOT EXISTS public.student_journey_rails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  track text NOT NULL CHECK (track IN ('toeic', 'ielts', 'thptqg', 'communication')),
  rail_key text NOT NULL,
  current_gate integer NOT NULL DEFAULT 1 CHECK (current_gate >= 1 AND current_gate <= 5),
  micro_goals boolean[] NOT NULL DEFAULT ARRAY[false, false, false],
  gate_check_1_passed_at timestamptz,
  gate_check_2_passed_at timestamptz,
  gate_check_2_failed_at timestamptz,
  pinned_weekly_goal text,
  pinned_action_type text CHECK (
    pinned_action_type IS NULL OR pinned_action_type IN (
      'exam',
      'error_redo',
      'reading',
      'writing',
      'speaking',
      'speed_reading',
      'srs',
      'assignments',
      'insights'
    )
  ),
  pinned_action_id text,
  pinned_action_label text,
  pinned_updated_at timestamptz,
  dismissed_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  teacher_note text,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_student_journey_rails UNIQUE (student_id, track, rail_key)
);

CREATE INDEX IF NOT EXISTS idx_student_journey_rails_student_track
  ON public.student_journey_rails (student_id, track);

CREATE OR REPLACE FUNCTION public.trg_fn_student_journey_rails_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_student_journey_rails_updated_at ON public.student_journey_rails;
CREATE TRIGGER trg_student_journey_rails_updated_at
BEFORE UPDATE ON public.student_journey_rails
FOR EACH ROW
EXECUTE FUNCTION public.trg_fn_student_journey_rails_updated_at();

ALTER TABLE public.student_journey_rails ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.student_journey_rails FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.student_journey_rails TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.student_journey_rails TO authenticated;
GRANT ALL ON public.student_journey_rails TO service_role;

DROP POLICY IF EXISTS journey_rails_student_read ON public.student_journey_rails;
CREATE POLICY journey_rails_student_read
  ON public.student_journey_rails
  FOR SELECT
  TO anon, authenticated
  USING (student_id = (select public.current_student_id()));

DROP POLICY IF EXISTS journey_rails_teacher_all ON public.student_journey_rails;
CREATE POLICY journey_rails_teacher_all
  ON public.student_journey_rails
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.students s
      WHERE s.id = student_journey_rails.student_id
        AND s.teacher_id = (select auth.uid())
    )
    AND (select public.is_approved_teacher(auth.uid()))
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.students s
      WHERE s.id = student_journey_rails.student_id
        AND s.teacher_id = (select auth.uid())
    )
    AND (select public.is_approved_teacher(auth.uid()))
  );

NOTIFY pgrst, 'reload schema';
