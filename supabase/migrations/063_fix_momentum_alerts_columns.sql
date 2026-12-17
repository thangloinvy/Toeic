-- 063: get_teacher_student_momentum_alerts referenced non-existent columns
-- (vocab_srs_review_logs.created_at -> reviewed_at, student_tag_mastery.mastery_state -> status).
-- Also keeps the text[] active_tracks fix from 062.

create or replace function public.get_teacher_student_momentum_alerts(
  p_inactive_days int default 3
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, video_worksheet_internal
as $$
declare
  v_teacher uuid := auth.uid();
  v_inactive_threshold int := greatest(1, least(coalesce(p_inactive_days, 3), 30));
  v_now timestamptz := now();
  v_7d timestamptz := v_now - interval '7 days';
  v_30d timestamptz := v_now - interval '30 days';
  v_today_vn date := (v_now at time zone 'Asia/Ho_Chi_Minh')::date;
  v_result jsonb;
begin
  if v_teacher is null then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  with real_students as (
    select
      s.id,
      s.name,
      s.pin_code,
      to_jsonb(coalesce(s.active_tracks, array['toeic']::text[])) as active_tracks,
      coalesce(array_agg(c.name order by c.name) filter (where c.id is not null), '{}') as class_names,
      coalesce(array_agg(c.id::text order by c.name) filter (where c.id is not null), '{}') as class_ids
    from public.students s
    left join public.class_members cm on cm.student_id = s.id
    left join public.classes c on c.id = cm.class_id and not c.is_archived
    where s.teacher_id = v_teacher
      and coalesce(s.is_test_student, s.is_demo_account, false) = false
    group by s.id
  ),
  activity_events as (
    select student_id, submitted_at as ts, 'exam' as mod from public.submissions where student_id in (select id from real_students)
    union all
    select student_id, coalesce(submitted_at, updated_at), 'reading' from public.reading_submissions where student_id in (select id from real_students)
    union all
    select v.student_id, v.submitted_at, 'video_worksheet' from public.video_response_submissions v where v.student_id in (select id from real_students)
    union all
    select student_id, reviewed_at, 'vocab_srs' from public.vocab_srs_review_logs where student_id in (select id from real_students)
    union all
    select student_id, played_at, 'vocab_game' from public.vocab_game_sessions where student_id in (select id from real_students)
    union all
    select student_id, coalesce(submitted_at, updated_at), 'listening_redo' from public.listening_redo_submissions where student_id in (select id from real_students)
    union all
    select student_id, coalesce(completed_at, updated_at), 'error_redo' from public.error_redo_tasks where workflow_status = 'completed' and student_id in (select id from real_students)
    union all
    select student_id, coalesce(submitted_at, updated_at), 'structure_clinic' from public.structure_clinic_submissions where workflow_status <> 'not_started' and student_id in (select id from real_students)
    union all
    select student_id, coalesce(draft2_submitted_at, draft1_submitted_at, updated_at), 'writing' from public.writing_submissions where workflow_status <> 'not_started' and student_id in (select id from real_students)
    union all
    select student_id, coalesce(latest_submitted_at, updated_at), 'speaking' from public.speaking_submissions where workflow_status <> 'not_started' and student_id in (select id from real_students)
    union all
    select student_id, created_at, 'speed_reading' from public.speed_reading_attempts where student_id in (select id from real_students)
    union all
    select student_id, updated_at, 'daily_session' from public.student_daily_sessions where (completed_today_total > 0 or is_all_clear) and student_id in (select id from real_students)
  ),
  per_student_activity as (
    select
      rs.id as student_id,
      max(ae.ts) as last_active_at,
      count(*) filter (where ae.mod = 'exam' and ae.ts >= v_7d)::int as exams_7d,
      count(*) filter (where ae.mod = 'reading' and ae.ts >= v_7d)::int as reading_7d,
      count(*) filter (where ae.mod = 'video_worksheet' and ae.ts >= v_7d)::int as video_7d,
      count(*) filter (where ae.mod in ('vocab_srs', 'vocab_game') and ae.ts >= v_7d)::int as vocab_7d,
      count(*) filter (where ae.mod = 'writing' and ae.ts >= v_7d)::int as writing_7d,
      count(*) filter (where ae.mod = 'structure_clinic' and ae.ts >= v_7d)::int as clinic_7d,
      count(*) filter (where ae.mod = 'speaking' and ae.ts >= v_7d)::int as speaking_7d,
      count(*) filter (where ae.mod in ('listening_redo', 'error_redo', 'speed_reading') and ae.ts >= v_7d)::int as drills_7d,
      count(*) filter (where ae.mod = 'exam' and ae.ts >= v_30d)::int as exams_30d,
      count(*) filter (where ae.mod = 'reading' and ae.ts >= v_30d)::int as reading_30d,
      count(*) filter (where ae.mod = 'video_worksheet' and ae.ts >= v_30d)::int as video_30d,
      count(*) filter (where ae.mod in ('vocab_srs', 'vocab_game') and ae.ts >= v_30d)::int as vocab_30d,
      count(*) filter (where ae.mod = 'writing' and ae.ts >= v_30d)::int as writing_30d,
      count(*) filter (where ae.mod = 'structure_clinic' and ae.ts >= v_30d)::int as clinic_30d,
      count(*) filter (where ae.mod = 'speaking' and ae.ts >= v_30d)::int as speaking_30d,
      count(*) filter (where ae.mod in ('listening_redo', 'error_redo', 'speed_reading') and ae.ts >= v_30d)::int as drills_30d
    from real_students rs
    left join activity_events ae on ae.student_id = rs.id
    group by rs.id
  )
  select coalesce(jsonb_agg(row_obj order by inactive_days desc, due_srs_cards_count desc, student_name asc), '[]'::jsonb)
  into v_result
  from (
    select
      rs.name as student_name,
      coalesce(
        case
          when psa.last_active_at is null then 999
          else greatest(0, (v_today_vn - (psa.last_active_at at time zone 'Asia/Ho_Chi_Minh')::date))
        end,
        999
      ) as inactive_days,
      (
        select count(*)::int
        from public.vocab_cards vc
        where vc.student_id = rs.id
          and coalesce(vc.status, 'approved') = 'approved'
          and vc.next_review_at <= v_now
      ) as due_srs_cards_count,
      jsonb_build_object(
        'student_id', rs.id,
        'student_name', rs.name,
        'class_names', rs.class_names,
        'class_ids', rs.class_ids,
        'active_tracks', rs.active_tracks,
        'last_active_at', psa.last_active_at,
        'inactive_days', coalesce(
          case
            when psa.last_active_at is null then 999
            else greatest(0, (v_today_vn - (psa.last_active_at at time zone 'Asia/Ho_Chi_Minh')::date))
          end,
          999
        ),
        'inactive_threshold_days', v_inactive_threshold,
        'current_streak_days', public.compute_student_daily_streak(rs.id),
        'active_days_last_14d', (
          select count(distinct date_key)::int
          from public.student_daily_sessions sds
          where sds.student_id = rs.id
            and sds.date_key >= to_char(v_today_vn - 13, 'YYYY-MM-DD')
            and (sds.completed_today_total > 0 or sds.is_all_clear)
        ),
        'due_srs_cards_count', (
          select count(*)::int
          from public.vocab_cards vc
          where vc.student_id = rs.id
            and coalesce(vc.status, 'approved') = 'approved'
            and vc.next_review_at <= v_now
        ),
        'overdue_srs_3d_count', (
          select count(*)::int
          from public.vocab_cards vc
          where vc.student_id = rs.id
            and coalesce(vc.status, 'approved') = 'approved'
            and vc.next_review_at <= (v_now - interval '3 days')
        ),
        'relapsed_tags_count', (
          select count(*)::int
          from public.student_tag_mastery stm
          where stm.student_id = rs.id
            and stm.status = 'relapsed'
        ),
        'pending_redo_count', (
          (select count(*)::int from public.submissions s where s.student_id = rs.id and s.status = 'needs_redo') +
          (select count(*)::int from public.writing_submissions w where w.student_id = rs.id and w.workflow_status = 'needs_redo') +
          (select count(*)::int from public.speaking_submissions sp where sp.student_id = rs.id and sp.workflow_status = 'needs_redo') +
          (select count(*)::int from public.error_redo_tasks er where er.student_id = rs.id and er.workflow_status <> 'completed') +
          (select count(*)::int from public.listening_redo_tasks lr where lr.student_id = rs.id and lr.workflow_status <> 'completed')
        ),
        'weekly_8module_counts', jsonb_build_object(
          'exams', psa.exams_7d,
          'reading', psa.reading_7d,
          'video_worksheets', psa.video_7d,
          'vocab', psa.vocab_7d,
          'writing', psa.writing_7d,
          'structure_clinic', psa.clinic_7d,
          'speaking', psa.speaking_7d,
          'drills', psa.drills_7d
        ),
        'monthly_8module_counts', jsonb_build_object(
          'exams', psa.exams_30d,
          'reading', psa.reading_30d,
          'video_worksheets', psa.video_30d,
          'vocab', psa.vocab_30d,
          'writing', psa.writing_30d,
          'structure_clinic', psa.clinic_30d,
          'speaking', psa.speaking_30d,
          'drills', psa.drills_30d
        )
      ) as row_obj
    from real_students rs
    join per_student_activity psa on psa.student_id = rs.id
  ) ranked;

  return jsonb_build_object(
    'ok', true,
    'generated_at', v_now,
    'inactive_threshold_days', v_inactive_threshold,
    'students', v_result
  );
end;
$$;

revoke all on function public.get_teacher_student_momentum_alerts(int) from public, anon;
grant execute on function public.get_teacher_student_momentum_alerts(int) to authenticated, service_role;

NOTIFY pgrst, 'reload schema';
