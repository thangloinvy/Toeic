-- Migration 025: Drop legacy Teacher Preview RPCs after switching QA to real Test Student accounts (`is_test_student = true`).
-- Idempotent: safe to re-run on any database state.

DROP FUNCTION IF EXISTS public.start_teacher_preview(text);
DROP FUNCTION IF EXISTS public.get_teacher_student_hub_preview(uuid);
DROP FUNCTION IF EXISTS public.get_teacher_vocab_preview(uuid);
DROP FUNCTION IF EXISTS public.get_teacher_writing_hub_preview(uuid);
DROP FUNCTION IF EXISTS public.get_teacher_speaking_hub_preview(uuid);
DROP FUNCTION IF EXISTS public.get_teacher_speed_reading_preview(uuid);
DROP FUNCTION IF EXISTS public.get_teacher_structure_clinics_preview(uuid);

-- Safety sweep: drop any remaining overload signatures of the 7 preview RPCs in public schema.
DO $$
DECLARE
  fn_record record;
BEGIN
  FOR fn_record IN
    SELECT
      n.nspname AS schema_name,
      p.proname AS func_name,
      pg_get_function_identity_arguments(p.oid) AS identity_args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND p.proname IN (
        'start_teacher_preview',
        'get_teacher_student_hub_preview',
        'get_teacher_vocab_preview',
        'get_teacher_writing_hub_preview',
        'get_teacher_speaking_hub_preview',
        'get_teacher_speed_reading_preview',
        'get_teacher_structure_clinics_preview'
      )
  LOOP
    EXECUTE format(
      'DROP FUNCTION IF EXISTS %I.%I(%s);',
      fn_record.schema_name,
      fn_record.func_name,
      fn_record.identity_args
    );
  END LOOP;
END
$$;

NOTIFY pgrst, 'reload schema';
