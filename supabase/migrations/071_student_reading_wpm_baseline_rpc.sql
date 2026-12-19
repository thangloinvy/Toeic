-- ============================================================================
-- Migration 071: RPC lấy lịch sử tốc độ đọc (WPM) của chính học sinh
--   Gộp từ speed_reading_attempts.wpm_score và reading_submissions.reading_wpm
--   để Máy dẫn nhịp mắt (Guided Pacer) tự động chọn tốc độ khởi đầu phù hợp.
-- Idempotent 100%.
-- ============================================================================

create or replace function public.get_student_reading_wpm_baseline(
  p_pin_code text default null,
  p_student_id uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_speed_wpms jsonb := '[]'::jsonb;
  v_reading_wpms jsonb := '[]'::jsonb;
begin
  v_auth_student_id := public.resolve_authorized_student_id(
    p_student_id,
    nullif(trim(coalesce(p_pin_code, '')), '')
  );

  select coalesce(jsonb_agg(s.wpm_score order by s.created_at desc), '[]'::jsonb)
  into v_speed_wpms
  from (
    select wpm_score, created_at
    from public.speed_reading_attempts
    where student_id = v_auth_student_id
      and wpm_score is not null
      and wpm_score between 40 and 500
    order by created_at desc
    limit 10
  ) s;

  select coalesce(jsonb_agg(r.reading_wpm order by r.activity_at desc), '[]'::jsonb)
  into v_reading_wpms
  from (
    select reading_wpm, coalesce(submitted_at, updated_at) as activity_at
    from public.reading_submissions
    where student_id = v_auth_student_id
      and reading_wpm is not null
      and reading_wpm between 40 and 500
    order by coalesce(submitted_at, updated_at) desc
    limit 10
  ) r;

  return jsonb_build_object(
    'student_id', v_auth_student_id,
    'speed_reading_wpms', v_speed_wpms,
    'extensive_reading_wpms', v_reading_wpms
  );
end;
$$;

revoke all on function public.get_student_reading_wpm_baseline(text, uuid) from public;
grant execute on function public.get_student_reading_wpm_baseline(text, uuid) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
