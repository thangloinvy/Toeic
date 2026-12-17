-- ============================================================================
-- 065: Nạp lại (backfill) lịch sử truy cập CŨ cho học sinh vào student_visit_logs.
-- Trước migration 064 web chưa ghi lượt vào, nên dữ liệu cũ được SUY RA từ:
--   * public.student_sessions  : thời điểm đăng nhập (created_at) & lần cuối thấy (last_seen_at)
--   * các hoạt động học đã lưu : nộp bài, ôn từ, bài đọc, nghe, viết, nói, đọc nhanh...
-- Mỗi học sinh gộp mọi sự kiện trong 30 phút thành 1 lượt vào (90 ngày gần nhất).
-- Gắn tab = 'legacy_login' | 'legacy_activity' để phân biệt với lượt vào thật.
-- Idempotent: chạy lại không tạo trùng (bỏ qua nếu đã có lượt vào trong ±30 phút).
-- ============================================================================

with study_events as (
  select student_id, submitted_at as ts from public.submissions
  union all
  select student_id, coalesce(submitted_at, updated_at) from public.reading_submissions
  union all
  select student_id, submitted_at from public.video_response_submissions
  union all
  select student_id, reviewed_at from public.vocab_srs_review_logs
  union all
  select student_id, played_at from public.vocab_game_sessions
  union all
  select student_id, coalesce(submitted_at, updated_at) from public.listening_redo_submissions
  union all
  select student_id, coalesce(completed_at, updated_at) from public.error_redo_tasks where workflow_status = 'completed'
  union all
  select student_id, coalesce(submitted_at, updated_at) from public.structure_clinic_submissions where workflow_status <> 'not_started'
  union all
  select student_id, coalesce(draft2_submitted_at, draft1_submitted_at, updated_at) from public.writing_submissions where workflow_status <> 'not_started'
  union all
  select student_id, coalesce(latest_submitted_at, updated_at) from public.speaking_submissions where workflow_status <> 'not_started'
  union all
  select student_id, created_at from public.speed_reading_attempts
),
all_events as (
  select student_id, created_at as ts, 'legacy_login'::text as src from public.student_sessions
  union all
  select student_id, last_seen_at, 'legacy_login' from public.student_sessions
  union all
  select student_id, ts, 'legacy_activity' from study_events
),
bucketed as (
  select
    student_id,
    floor(extract(epoch from ts) / 1800)::bigint as bucket,
    min(ts) as ts,
    (array_agg(src order by (src = 'legacy_login') desc))[1] as src
  from all_events
  where student_id is not null
    and ts is not null
    and ts >= now() - interval '90 days'
    and ts <= now()
  group by student_id, floor(extract(epoch from ts) / 1800)::bigint
)
insert into public.student_visit_logs (student_id, teacher_id, visited_at, visit_date, is_visit_start, tab, device)
select
  b.student_id,
  s.teacher_id,
  b.ts,
  (b.ts at time zone 'Asia/Ho_Chi_Minh')::date,
  true,
  b.src,
  null
from bucketed b
join public.students s on s.id = b.student_id
where not exists (
  select 1
  from public.student_visit_logs l
  where l.student_id = b.student_id
    and l.visited_at between b.ts - interval '30 minutes' and b.ts + interval '30 minutes'
);

NOTIFY pgrst, 'reload schema';
