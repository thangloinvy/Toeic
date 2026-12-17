-- Verified by supabase/tests/teacher_queue.sql ('Never-submitted auto-only draft included').
-- 062: Teacher grading queue must not count reading drafts that a student has
-- never submitted (status = 'in_progress', submitted_at IS NULL, never reviewed)
-- and that contain only auto-graded answers (no open/typed answer to grade).
-- Such drafts made the "Đọc mở rộng" sidebar badge show 1 even though there was
-- nothing for the teacher to grade. Also fixes get_teacher_student_momentum_alerts
-- (HTTP 400: "COALESCE types text[] and jsonb cannot be matched").

create or replace function teacher_queue.reading_state(r public.reading_submissions, locally_reviewed boolean)
returns table(state text, first_missing text, partial boolean)
language sql stable security invoker set search_path = pg_catalog, public as $$
  with recursive
  raw_answers as (
    select teacher_queue.note(r.answers) as doc
  ),
  raw_notes as (
    select teacher_queue.note(r.teacher_item_notes) as doc
  ),
  raw_evals as (
    select teacher_queue.note(r.manual_evaluations) as doc
  ),
  safe_notes as (
    select case when jsonb_typeof(doc) = 'object' then doc else '{}'::jsonb end as doc from raw_notes
  ),
  safe_evals as (
    select case when jsonb_typeof(doc) = 'object' then doc else '{}'::jsonb end as doc from raw_evals
  ),
  answers as (
    select key, value
    from raw_answers,
      lateral jsonb_each(case when jsonb_typeof(doc) = 'object' then doc else '{}'::jsonb end)
    where left(key, 2) <> '__'
  ),
  leaves(id, value, object_field, depth) as (
    select key, value, false, 0 from answers
    union all
    select l.id, child.val, child.field, l.depth + 1
    from leaves l
    cross join lateral (
      select v as val, false as field
      from jsonb_array_elements(case when jsonb_typeof(l.value) = 'array' then l.value else '[]'::jsonb end) v
      union all
      select value, true from jsonb_each(case when jsonb_typeof(l.value) = 'object'
        then l.value else '{}'::jsonb end)
      where key <> 'checked' or value = 'true'
    ) child
    where l.depth < 12
  ),
  evidence as (
    select id, bool_or((object_field and jsonb_typeof(value) = 'boolean')
      or (jsonb_typeof(value) = 'string' and value #>> '{}' ~ '\S')) as answered,
      bool_or(jsonb_typeof(value) = 'string' and
        value #>> '{}' ~ '[A-Za-zÀ-ỹ0-9]{2}\S*\s+\S*[A-Za-zÀ-ỹ0-9]{2}') as typed
    from leaves group by id
  ),
  notes as (
    select key, teacher_queue.note(value) as val
    from safe_notes, lateral jsonb_each(doc)
  ),
  parts as (
    select a.key, act.sort_order,
      coalesce(act.grading_mode in ('manual','teacher_review')
      or lower(act.activity_type) in ('writing','writing_project','short_answer','think_ahead',
        'research','open','open_ended','summary','reflection','discussion')
      or (e.typed and (coalesce(lower(act.activity_type),'') not in ('multi_select','multiple_choice',
        'true_false','fill_word_bank','ordering','matching','inline_choice','text_highlight')
        or (jsonb_typeof(a.value) = 'object' and a.value ?| array['responses','text']))), false) as is_open,
      coalesce((jsonb_typeof(sn.doc -> a.key) = 'string' and sn.doc ->> a.key ~ '\S')
        or sn.doc ->> ('__graded_ex__' || a.key) = 'true'
        or coalesce(se.doc -> a.key ->> 'verdict', '') <> ''
        or exists (
          select 1 from notes n where starts_with(n.key, '__q__' || a.key || '__')
          and ((jsonb_typeof(val) = 'string' and val #>> '{}' <> '')
            or val ->> 'comment' ~ '\S' or val ->> 'corrected_sentence' ~ '\S'
            or val -> 'redo_required' = 'true'
            or exists (select from jsonb_array_elements_text(case when jsonb_typeof(val->'error_chips') = 'array'
               then val->'error_chips' else '[]'::jsonb end) chip where chip ~ '\S'))
        ), false) as graded
    from answers a
    join evidence e on e.id = a.key and e.answered
    cross join safe_notes sn
    cross join safe_evals se
    left join public.reading_activities act on act.section_id = r.section_id and act.id::text = a.key
  ),
  audit as (
    select count(*) as answered, count(*) filter (where is_open) as open_count,
      count(*) filter (where is_open and graded) as marked,
      (array_agg(key order by sort_order, key) filter (where is_open and not graded))[1] as missing,
      (array_agg(key order by sort_order, key) filter (where is_open))[1] as first_open,
      coalesce((select teacher_queue.note(doc -> '__meta_workflow')->'redo_required' = 'true' from safe_notes), false) as redo,
      coalesce((select doc ->> '__section_reviewed_at' from safe_notes), '') as section_reviewed_at
    from parts
  )
  select case
    when r.status = 'in_progress' and answered = 0 then null
    -- Draft the student has never submitted, with only auto-graded answers and never
    -- reviewed by the teacher: still the student's turn, nothing to grade.
    when r.status = 'in_progress' and open_count = 0 and r.submitted_at is null and r.teacher_reviewed_at is null
      and not redo and section_reviewed_at = '' and coalesce(r.teacher_feedback,'') !~ '\S' then null
    when r.status = 'reviewed' and redo then 'waiting_student_redo'
    when missing is not null or (r.status = 'submitted' and
      (r.grading_status = 'pending_review' or (redo and open_count > 0))) then 'needs_manual_grading'
    when open_count = 0 and answered > 0 and r.status <> 'reviewed'
      and r.grading_status is distinct from 'teacher_graded' and r.teacher_reviewed_at is null
      and not locally_reviewed and section_reviewed_at = ''
      and coalesce(r.teacher_feedback,'') !~ '\S' then 'needs_homework_review'
    else 'reviewed_completed' end,
    coalesce(missing, case when redo then first_open end),
    missing is not null and (marked > 0 or r.status = 'reviewed' or coalesce(r.teacher_feedback,'') ~ '\S')
  from audit
$$;

revoke all on function teacher_queue.reading_state(public.reading_submissions, boolean) from public, anon;
grant execute on function teacher_queue.reading_state(public.reading_submissions, boolean) to authenticated;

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
    select student_id, created_at, 'vocab_srs' from public.vocab_srs_review_logs where student_id in (select id from real_students)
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
            and stm.mastery_state = 'relapsed'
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
