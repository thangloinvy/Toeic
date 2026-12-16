-- ============================================================================
-- Migration 052: Mở rộng danh sách action hợp lệ trên public.ai_usage_logs
-- Bổ sung grade_video_worksheet, classify_reading_structure, match_reading_audio_tracks
-- Idempotent 100% | Không đổi cấu trúc cột bảng -> database.generated.ts giữ nguyên.
-- ============================================================================

do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.ai_usage_logs'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%action%'
  loop
    execute format('alter table public.ai_usage_logs drop constraint if exists %I;', v_con.conname);
  end loop;
end $$;

alter table public.ai_usage_logs
  add constraint ai_usage_logs_action_check
  check (
    action in (
      'grade_reading_submission',
      'generate_twin_questions',
      'grade_writing_submission',
      'grade_video_worksheet',
      'generate_student_report',
      'extract_reading_activities',
      'classify_reading_structure',
      'match_reading_audio_tracks'
    )
  );

notify pgrst, 'reload schema';
