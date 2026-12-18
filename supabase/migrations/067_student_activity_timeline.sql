-- ============================================================================
-- 067: Chi tiết hoạt động học tập của học sinh (đã làm bài gì, ôn từ vựng gì)
--   * Thêm cột student_visit_logs.detail để ghi ngữ cảnh (tên sách, phiếu...)
--   * Nâng cấp record_student_visit(..., p_detail text default null) (drop overload cũ)
--   * Bổ sung đếm số bài/từ trong get_teacher_student_visit_summary
--   * Bổ sung detail trong get_teacher_student_visit_heatmap
--   * Thêm RPC get_teacher_student_activity_detail(p_student_id, p_days)
-- Idempotent 100%.
-- ============================================================================

alter table public.student_visit_logs
  add column if not exists detail text;

-- Drop mọi overload cũ của record_student_visit trước khi đổi chữ ký (tránh PGRST203)
do $$
declare
  v_sig text;
begin
  for v_sig in
    select p.oid::regprocedure::text
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'record_student_visit'
  loop
    execute format('drop function if exists %s;', v_sig);
  end loop;
end $$;

create or replace function public.record_student_visit(
  p_tab text default null,
  p_device text default null,
  p_detail text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_student_id uuid;
  v_teacher uuid;
  v_tab text;
  v_device text;
  v_detail text;
  v_last timestamptz;
  v_last_same timestamptz;
  v_start boolean;
begin
  v_student_id := public.current_student_id();
  if v_student_id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_session');
  end if;

  v_tab := left(nullif(trim(coalesce(p_tab, '')), ''), 40);
  v_device := case
    when lower(coalesce(p_device, '')) in ('mobile', 'tablet', 'desktop') then lower(p_device)
    else null
  end;
  v_detail := left(nullif(trim(coalesce(p_detail, '')), ''), 120);

  select max(visited_at) into v_last
  from public.student_visit_logs
  where student_id = v_student_id;

  select max(visited_at) into v_last_same
  from public.student_visit_logs
  where student_id = v_student_id
    and tab is not distinct from v_tab
    and detail is not distinct from v_detail;

  if v_last_same is not null and v_last_same > now() - interval '10 minutes' then
    return jsonb_build_object('ok', true, 'logged', false);
  end if;

  v_start := v_last is null or v_last < now() - interval '30 minutes';

  select teacher_id into v_teacher
  from public.students
  where id = v_student_id;

  insert into public.student_visit_logs (student_id, teacher_id, is_visit_start, tab, detail, device)
  values (v_student_id, v_teacher, v_start, v_tab, v_detail, v_device);

  -- Giữ nhật ký gọn: chỉ lưu 180 ngày gần nhất cho học sinh này
  delete from public.student_visit_logs
  where student_id = v_student_id
    and visited_at < now() - interval '180 days';

  return jsonb_build_object('ok', true, 'logged', true, 'visit_start', v_start);
end;
$$;

revoke all on function public.record_student_visit(text, text, text) from public;
grant execute on function public.record_student_visit(text, text, text) to anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Cập nhật tóm tắt truy cập kèm số lượng bài làm & lượt ôn từ vựng
-- ----------------------------------------------------------------------------
create or replace function public.get_teacher_student_visit_summary(
  p_days int default 14
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, video_worksheet_internal
as $$
declare
  v_teacher uuid := auth.uid();
  v_days int := greatest(1, least(coalesce(p_days, 14), 60));
  v_since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 14), 60)));
  v_floor timestamptz := now() - interval '60 days';
  v_result jsonb;
begin
  if v_teacher is null then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  with real_students as (
    select
      s.id,
      s.name,
      coalesce(array_agg(c.name order by c.name) filter (where c.id is not null), '{}') as class_names,
      coalesce(array_agg(c.id::text order by c.name) filter (where c.id is not null), '{}') as class_ids
    from public.students s
    left join public.class_members cm on cm.student_id = s.id
    left join public.classes c on c.id = cm.class_id and not c.is_archived
    where s.teacher_id = v_teacher
      and coalesce(s.is_test_student, s.is_demo_account, false) = false
    group by s.id
  ),
  assignment_events as (
    select student_id, submitted_at as ts from public.submissions where student_id in (select id from real_students)
    union all
    select student_id, coalesce(submitted_at, updated_at) from public.reading_submissions
      where student_id in (select id from real_students)
        and (status in ('submitted', 'reviewed') or (answers is not null and answers <> '{}'::jsonb) or coalesce(time_spent_seconds, 0) > 0)
    union all
    select v.student_id, v.submitted_at from public.video_response_submissions v where v.student_id in (select id from real_students)
    union all
    select student_id, coalesce(submitted_at, updated_at) from public.listening_redo_submissions where student_id in (select id from real_students)
    union all
    select student_id, coalesce(completed_at, updated_at) from public.error_redo_tasks where workflow_status <> 'not_started' and student_id in (select id from real_students)
    union all
    select student_id, coalesce(submitted_at, updated_at) from public.structure_clinic_submissions where workflow_status <> 'not_started' and student_id in (select id from real_students)
    union all
    select student_id, coalesce(draft2_submitted_at, draft1_submitted_at, updated_at) from public.writing_submissions where workflow_status <> 'not_started' and student_id in (select id from real_students)
    union all
    select student_id, coalesce(latest_submitted_at, updated_at) from public.speaking_submissions where workflow_status <> 'not_started' and student_id in (select id from real_students)
    union all
    select student_id, created_at from public.speed_reading_attempts where student_id in (select id from real_students)
  ),
  study_events as (
    select student_id, ts from assignment_events
    union all
    select student_id, reviewed_at as ts from public.vocab_srs_review_logs where student_id in (select id from real_students)
    union all
    select student_id, played_at as ts from public.vocab_game_sessions where student_id in (select id from real_students)
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'student_id', rs.id,
        'student_name', rs.name,
        'class_names', rs.class_names,
        'class_ids', rs.class_ids,
        'last_visit_at', vv.last_visit_at,
        'visit_days', coalesce(vv.visit_days, 0),
        'visit_count', coalesce(vv.visit_count, 0),
        'last_device', vv.last_device,
        'top_tab', vv.top_tab,
        'last_study_at', ss.last_study_at,
        'study_days', coalesce(ss.study_days, 0),
        'assignments_count', coalesce(ac.cnt, 0),
        'vocab_reviews_count', coalesce(vr.cnt, 0),
        'vocab_games_count', coalesce(vg.cnt, 0)
      )
      order by vv.last_visit_at asc nulls first, rs.name asc
    ),
    '[]'::jsonb
  )
  into v_result
  from real_students rs
  left join lateral (
    select
      max(v.visited_at) as last_visit_at,
      count(distinct v.visit_date) filter (where v.visited_at >= v_since)::int as visit_days,
      (count(*) filter (where v.is_visit_start and v.visited_at >= v_since))::int as visit_count,
      (array_agg(v.device order by v.visited_at desc) filter (where v.device is not null))[1] as last_device,
      mode() within group (order by v.tab) filter (where v.tab is not null and v.visited_at >= v_since) as top_tab
    from public.student_visit_logs v
    where v.student_id = rs.id and v.visited_at >= v_floor
  ) vv on true
  left join lateral (
    select
      max(se.ts) as last_study_at,
      count(distinct (se.ts at time zone 'Asia/Ho_Chi_Minh')::date) filter (where se.ts >= v_since)::int as study_days
    from study_events se
    where se.student_id = rs.id and se.ts >= v_floor
  ) ss on true
  left join lateral (
    select count(*)::int as cnt
    from assignment_events ae
    where ae.student_id = rs.id and ae.ts >= v_since
  ) ac on true
  left join lateral (
    select count(*)::int as cnt
    from public.vocab_srs_review_logs l
    where l.student_id = rs.id and l.reviewed_at >= v_since
  ) vr on true
  left join lateral (
    select count(*)::int as cnt
    from public.vocab_game_sessions g
    where g.student_id = rs.id and g.played_at >= v_since
  ) vg on true;

  return jsonb_build_object(
    'ok', true,
    'generated_at', now(),
    'days', v_days,
    'students', v_result
  );
end;
$$;

revoke all on function public.get_teacher_student_visit_summary(int) from public, anon;
grant execute on function public.get_teacher_student_visit_summary(int) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Bổ sung trường detail trong heatmap recent
-- ----------------------------------------------------------------------------
create or replace function public.get_teacher_student_visit_heatmap(
  p_student_id uuid default null,
  p_days int default 28
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_teacher uuid := auth.uid();
  v_since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 28), 90)));
  v_cells jsonb;
  v_recent jsonb;
begin
  if v_teacher is null then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  if p_student_id is not null and not exists (
    select 1 from public.students s where s.id = p_student_id and s.teacher_id = v_teacher
  ) then
    raise exception 'FORBIDDEN: Học sinh không thuộc giáo viên này.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('dow', dow, 'hour', hr, 'count', n) order by dow, hr), '[]'::jsonb)
  into v_cells
  from (
    select
      extract(dow from l.visited_at at time zone 'Asia/Ho_Chi_Minh')::int as dow,
      extract(hour from l.visited_at at time zone 'Asia/Ho_Chi_Minh')::int as hr,
      count(*)::int as n
    from public.student_visit_logs l
    join public.students s on s.id = l.student_id
    where s.teacher_id = v_teacher
      and l.is_visit_start
      and l.visited_at >= v_since
      and (p_student_id is null or l.student_id = p_student_id)
      and (p_student_id is not null or coalesce(s.is_test_student, s.is_demo_account, false) = false)
    group by 1, 2
  ) cells;

  select coalesce(jsonb_agg(row_obj order by visited_at desc), '[]'::jsonb)
  into v_recent
  from (
    select
      l.visited_at,
      jsonb_build_object(
        'visited_at', l.visited_at,
        'student_id', l.student_id,
        'student_name', s.name,
        'tab', l.tab,
        'detail', l.detail,
        'device', l.device,
        'is_visit_start', l.is_visit_start
      ) as row_obj
    from public.student_visit_logs l
    join public.students s on s.id = l.student_id
    where s.teacher_id = v_teacher
      and l.visited_at >= v_since
      and (p_student_id is null or l.student_id = p_student_id)
      and (p_student_id is not null or coalesce(s.is_test_student, s.is_demo_account, false) = false)
    order by l.visited_at desc
    limit 30
  ) recent;

  return jsonb_build_object(
    'ok', true,
    'generated_at', now(),
    'cells', v_cells,
    'recent', v_recent
  );
end;
$$;

revoke all on function public.get_teacher_student_visit_heatmap(uuid, int) from public, anon;
grant execute on function public.get_teacher_student_visit_heatmap(uuid, int) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- RPC mới: Lấy chi tiết bài tập đã làm, từ vựng đã ôn/chơi & dòng thời gian
-- ----------------------------------------------------------------------------
create or replace function public.get_teacher_student_activity_detail(
  p_student_id uuid,
  p_days int default 30
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, video_worksheet_internal
as $$
declare
  v_teacher uuid := auth.uid();
  v_days int := greatest(1, least(coalesce(p_days, 30), 90));
  v_since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 90)));
  v_student_name text;
  v_assignments jsonb := '[]'::jsonb;
  v_vocab_words jsonb := '[]'::jsonb;
  v_vocab_games jsonb := '[]'::jsonb;
  v_timeline jsonb := '[]'::jsonb;
  v_review_count int := 0;
  v_correct_count int := 0;
  v_unique_words_count int := 0;
  v_game_count int := 0;
begin
  if v_teacher is null then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  select s.name into v_student_name
  from public.students s
  where s.id = p_student_id
    and s.teacher_id = v_teacher;

  if v_student_name is null then
    raise exception 'FORBIDDEN: Học sinh không thuộc giáo viên này.';
  end if;

  -- 1. Bài tập đã làm / đang làm trong khoảng thời gian
  with all_assignments as (
    select
      'exam:' || s.id::text as id,
      'exam'::text as kind,
      coalesce(a.title, 'Đề thi TOEIC') as title,
      nullif(a.code, '') as subtitle,
      coalesce(s.status, 'submitted') as status,
      case
        when s.scaled_score is not null and s.scaled_score > 0
          then s.score_correct::text || '/' || s.score_total::text || ' (' || s.scaled_score::text || ' đ)'
        when s.score_total > 0
          then s.score_correct::text || '/' || s.score_total::text
        else null
      end as score_label,
      s.total_seconds::int as duration_seconds,
      null::int as wpm,
      s.submitted_at as activity_at
    from public.submissions s
    left join public.assignments a on a.id = s.assignment_id
    where s.student_id = p_student_id
      and s.submitted_at >= v_since

    union all

    select
      'reading:' || rs.id::text as id,
      case when rb.worksheet_class_id is not null then 'worksheet' else 'reading' end as kind,
      coalesce(rb.title, 'Sách đọc hiểu') as title,
      sec.title as subtitle,
      case
        when rs.teacher_item_notes is not null
          and jsonb_typeof(rs.teacher_item_notes) = 'object'
          and (rs.teacher_item_notes #>> '{__meta_workflow,redo_required}') = 'true'
          then 'needs_redo'
        when rs.grading_status = 'pending_review' then 'submitted_pending'
        else coalesce(rs.status, 'in_progress')
      end as status,
      case
        when coalesce(rs.auto_total, 0) > 0
          then coalesce(rs.auto_score, 0)::text || '/' || rs.auto_total::text || ' câu tự động'
        else null
      end as score_label,
      rs.time_spent_seconds::int as duration_seconds,
      case when rs.reading_wpm > 0 then rs.reading_wpm else null end as wpm,
      coalesce(rs.submitted_at, rs.updated_at) as activity_at
    from public.reading_submissions rs
    left join public.reading_books rb on rb.id = rs.book_id
    left join public.reading_sections sec on sec.id = rs.section_id
    where rs.student_id = p_student_id
      and coalesce(rs.submitted_at, rs.updated_at) >= v_since
      and (
        rs.status in ('submitted', 'reviewed')
        or (rs.answers is not null and rs.answers <> '{}'::jsonb)
        or coalesce(rs.time_spent_seconds, 0) > 0
      )

    union all

    select
      'video:' || v.id::text as id,
      'video_worksheet'::text as kind,
      coalesce(va.title, 'Phiếu video') as title,
      case when coalesce(v.display_revision, v.revision, 1) > 1 then 'Lần nộp #' || coalesce(v.display_revision, v.revision, 1)::text else null end as subtitle,
      case when v.reviewed_at is not null then 'reviewed' else 'submitted_pending' end as status,
      null::text as score_label,
      null::int as duration_seconds,
      null::int as wpm,
      v.submitted_at as activity_at
    from public.video_response_submissions v
    left join public.video_response_assignments va on va.id = v.assignment_id
    where v.student_id = p_student_id
      and v.submitted_at >= v_since

    union all

    select
      'writing:' || ws.id::text as id,
      'writing'::text as kind,
      coalesce(wt.title, 'Bài viết IELTS Writing') as title,
      null::text as subtitle,
      ws.workflow_status as status,
      case
        when coalesce(ws.draft2_word_count, ws.draft1_word_count, 0) > 0
          then coalesce(ws.draft2_word_count, ws.draft1_word_count)::text || ' từ'
        else null
      end as score_label,
      null::int as duration_seconds,
      null::int as wpm,
      coalesce(ws.draft2_submitted_at, ws.draft1_submitted_at, ws.updated_at) as activity_at
    from public.writing_submissions ws
    left join public.writing_tasks wt on wt.id = ws.task_id
    where ws.student_id = p_student_id
      and ws.workflow_status <> 'not_started'
      and coalesce(ws.draft2_submitted_at, ws.draft1_submitted_at, ws.updated_at) >= v_since

    union all

    select
      'clinic:' || scs.id::text as id,
      'structure_clinic'::text as kind,
      coalesce(sc.title, 'Phòng khám Cấu trúc') as title,
      sc.target_structure as subtitle,
      scs.workflow_status as status,
      case
        when scs.guided_score_total > 0
          then scs.guided_score_correct::text || '/' || scs.guided_score_total::text || ' câu dẫn'
        else null
      end as score_label,
      null::int as duration_seconds,
      null::int as wpm,
      coalesce(scs.submitted_at, scs.updated_at) as activity_at
    from public.structure_clinic_submissions scs
    left join public.structure_clinics sc on sc.id = scs.clinic_id
    where scs.student_id = p_student_id
      and scs.workflow_status <> 'not_started'
      and coalesce(scs.submitted_at, scs.updated_at) >= v_since

    union all

    select
      'speaking:' || ss.id::text as id,
      'speaking'::text as kind,
      coalesce(sp.title, 'Bài luyện nói Speaking') as title,
      null::text as subtitle,
      ss.workflow_status as status,
      case
        when jsonb_typeof(ss.attempts) = 'array' and jsonb_array_length(ss.attempts) > 0
          then jsonb_array_length(ss.attempts)::text || ' bản thu'
        else null
      end as score_label,
      null::int as duration_seconds,
      null::int as wpm,
      coalesce(ss.latest_submitted_at, ss.updated_at) as activity_at
    from public.speaking_submissions ss
    left join public.speaking_tasks sp on sp.id = ss.task_id
    where ss.student_id = p_student_id
      and ss.workflow_status <> 'not_started'
      and coalesce(ss.latest_submitted_at, ss.updated_at) >= v_since

    union all

    select
      'speed:' || sra.id::text as id,
      'speed_reading'::text as kind,
      coalesce(srt.title, 'Bài Đọc nhanh') as title,
      null::text as subtitle,
      'completed'::text as status,
      case
        when sra.comprehension_total > 0
          then sra.comprehension_correct::text || '/' || sra.comprehension_total::text || ' (' || sra.comprehension_pct::text || '%)'
        else null
      end as score_label,
      sra.reading_seconds as duration_seconds,
      sra.wpm_score as wpm,
      sra.created_at as activity_at
    from public.speed_reading_attempts sra
    left join public.speed_reading_tasks srt on srt.id = sra.task_id
    where sra.student_id = p_student_id
      and sra.created_at >= v_since

    union all

    select
      'listening_redo:' || lrs.id::text as id,
      'listening_redo'::text as kind,
      coalesce(lrt.title, 'Luyện nghe 2 bước') as title,
      null::text as subtitle,
      coalesce(lrt.workflow_status, 'in_progress') as status,
      case
        when lrs.total_count > 0
          then lrs.completed_count::text || '/' || lrs.total_count::text || ' câu'
        else null
      end as score_label,
      null::int as duration_seconds,
      null::int as wpm,
      coalesce(lrs.submitted_at, lrs.updated_at) as activity_at
    from public.listening_redo_submissions lrs
    left join public.listening_redo_tasks lrt on lrt.id = lrs.redo_task_id
    where lrs.student_id = p_student_id
      and coalesce(lrs.submitted_at, lrs.updated_at) >= v_since

    union all

    select
      'error_redo:' || er.id::text as id,
      'error_redo'::text as kind,
      coalesce(er.title, 'Làm lại câu yếu') as title,
      null::text as subtitle,
      er.workflow_status as status,
      case
        when er.score_total > 0
          then er.score_correct::text || '/' || er.score_total::text
        else null
      end as score_label,
      null::int as duration_seconds,
      null::int as wpm,
      coalesce(er.completed_at, er.updated_at) as activity_at
    from public.error_redo_tasks er
    where er.student_id = p_student_id
      and er.workflow_status <> 'not_started'
      and coalesce(er.completed_at, er.updated_at) >= v_since
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'kind', a.kind,
        'title', a.title,
        'subtitle', a.subtitle,
        'status', a.status,
        'score_label', a.score_label,
        'duration_seconds', a.duration_seconds,
        'wpm', a.wpm,
        'activity_at', a.activity_at
      )
      order by a.activity_at desc
    ),
    '[]'::jsonb
  )
  into v_assignments
  from (
    select * from all_assignments order by activity_at desc limit 60
  ) a;

  -- 2. Từ vựng SRS đã ôn (tổng hợp từng từ trong khoảng p_days)
  select
    count(*)::int,
    (count(*) filter (where l.is_correct))::int,
    count(distinct l.card_id)::int
  into v_review_count, v_correct_count, v_unique_words_count
  from public.vocab_srs_review_logs l
  where l.student_id = p_student_id
    and l.reviewed_at >= v_since;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'card_id', w.card_id,
        'word', w.word,
        'part_of_speech', w.part_of_speech,
        'toeic_meaning', w.toeic_meaning,
        'source_label', w.source_label,
        'review_count', w.review_count,
        'correct_count', w.correct_count,
        'wrong_count', w.wrong_count,
        'mastery_after', w.mastery_after,
        'last_reviewed_at', w.last_reviewed_at,
        'directions', w.directions
      )
      order by w.last_reviewed_at desc
    ),
    '[]'::jsonb
  )
  into v_vocab_words
  from (
    select
      l.card_id,
      coalesce(vc.word, '(Thẻ đã xóa)') as word,
      nullif(vc.part_of_speech, '') as part_of_speech,
      coalesce(vc.toeic_meaning, '') as toeic_meaning,
      nullif(vc.source_label, '') as source_label,
      count(*)::int as review_count,
      (count(*) filter (where l.is_correct))::int as correct_count,
      (count(*) filter (where not l.is_correct))::int as wrong_count,
      (array_agg(l.mastery_after order by l.reviewed_at desc))[1]::int as mastery_after,
      max(l.reviewed_at) as last_reviewed_at,
      coalesce(array_agg(distinct l.direction) filter (where l.direction is not null), '{}') as directions
    from public.vocab_srs_review_logs l
    left join public.vocab_cards vc on vc.id = l.card_id
    where l.student_id = p_student_id
      and l.reviewed_at >= v_since
    group by l.card_id, vc.word, vc.part_of_speech, vc.toeic_meaning, vc.source_label
    order by max(l.reviewed_at) desc
    limit 80
  ) w;

  -- 3. Lịch sử chơi Game từ vựng
  select count(*)::int
  into v_game_count
  from public.vocab_game_sessions g
  where g.student_id = p_student_id
    and g.played_at >= v_since;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', g.id,
        'game_type', g.game_type,
        'score', g.score,
        'accuracy', g.accuracy,
        'duration_seconds', g.duration_seconds,
        'played_at', g.played_at,
        'missed_words', case when jsonb_typeof(g.missed_words) = 'array' then g.missed_words else '[]'::jsonb end,
        'song_title', case when jsonb_typeof(g.audition_summary) = 'object' then coalesce(nullif(g.audition_summary->>'track_title', ''), nullif(g.audition_summary->>'songTitle', '')) else null end
      )
      order by g.played_at desc
    ),
    '[]'::jsonb
  )
  into v_vocab_games
  from (
    select *
    from public.vocab_game_sessions
    where student_id = p_student_id
      and played_at >= v_since
    order by played_at desc
    limit 25
  ) g;

  -- 4. Dòng thời gian tổng hợp (Vào web + Làm bài + Ôn từ vựng theo phiên 30 phút + Game)
  with raw_timeline as (
    select
      'visit:' || v.id::text as id,
      'visit'::text as kind,
      coalesce(v.tab, 'assignments') as category,
      v.visited_at as ts,
      case when v.is_visit_start then 'Mở web học' else 'Chuyển mục' end as title,
      v.detail as detail,
      null::text as status,
      v.device as device,
      '[]'::jsonb as words
    from public.student_visit_logs v
    where v.student_id = p_student_id
      and v.visited_at >= v_since

    union all

    select
      item->>'id' as id,
      'assignment'::text as kind,
      item->>'kind' as category,
      (item->>'activity_at')::timestamptz as ts,
      item->>'title' as title,
      concat_ws(' · ', nullif(item->>'subtitle', ''), nullif(item->>'score_label', ''),
        case when nullif(item->>'wpm', '') is not null then (item->>'wpm') || ' WPM' else null end) as detail,
      item->>'status' as status,
      null::text as device,
      '[]'::jsonb as words
    from jsonb_array_elements(v_assignments) item

    union all

    select
      'srs-burst:' || burst.bucket::text as id,
      'vocab_srs'::text as kind,
      'srs'::text as category,
      burst.last_ts as ts,
      'Ôn ' || burst.total_cnt::text || ' lượt Flashcard (' || burst.unique_cnt::text || ' từ)' as title,
      'Nhớ đúng ' || burst.correct_cnt::text || '/' || burst.total_cnt::text || ' lượt' as detail,
      null::text as status,
      null::text as device,
      burst.words_preview as words
    from (
      select
        floor(extract(epoch from l.reviewed_at) / 1800)::bigint as bucket,
        max(l.reviewed_at) as last_ts,
        count(*)::int as total_cnt,
        count(distinct l.card_id)::int as unique_cnt,
        (count(*) filter (where l.is_correct))::int as correct_cnt,
        (
          select coalesce(jsonb_agg(ww.word order by ww.word), '[]'::jsonb)
          from (
            select distinct coalesce(vc2.word, '') as word
            from public.vocab_srs_review_logs l2
            left join public.vocab_cards vc2 on vc2.id = l2.card_id
            where l2.student_id = p_student_id
              and l2.reviewed_at >= v_since
              and floor(extract(epoch from l2.reviewed_at) / 1800)::bigint = floor(extract(epoch from l.reviewed_at) / 1800)::bigint
              and coalesce(vc2.word, '') <> ''
            order by coalesce(vc2.word, '')
            limit 12
          ) ww
        ) as words_preview
      from public.vocab_srs_review_logs l
      where l.student_id = p_student_id
        and l.reviewed_at >= v_since
      group by floor(extract(epoch from l.reviewed_at) / 1800)::bigint
    ) burst

    union all

    select
      'game:' || (gm->>'id') as id,
      'vocab_game'::text as kind,
      gm->>'game_type' as category,
      (gm->>'played_at')::timestamptz as ts,
      coalesce(nullif(gm->>'song_title', ''), 'Hoàn thành lượt chơi') as title,
      concat_ws(' · ',
        (gm->>'score') || ' điểm',
        case when gm->'accuracy' is not null and gm->>'accuracy' <> 'null'
          then round((gm->>'accuracy')::numeric)::text || '% đúng'
          else null
        end
      ) as detail,
      null::text as status,
      null::text as device,
      coalesce(gm->'missed_words', '[]'::jsonb) as words
    from jsonb_array_elements(v_vocab_games) gm
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', rt.id,
        'kind', rt.kind,
        'category', rt.category,
        'ts', rt.ts,
        'title', rt.title,
        'detail', nullif(rt.detail, ''),
        'status', rt.status,
        'device', rt.device,
        'words', rt.words
      )
      order by rt.ts desc
    ),
    '[]'::jsonb
  )
  into v_timeline
  from (
    select * from raw_timeline order by ts desc limit 80
  ) rt;

  return jsonb_build_object(
    'ok', true,
    'generated_at', now(),
    'days', v_days,
    'student', jsonb_build_object('id', p_student_id, 'name', v_student_name),
    'vocab', jsonb_build_object(
      'review_count', v_review_count,
      'correct_count', v_correct_count,
      'unique_words_count', v_unique_words_count,
      'game_count', v_game_count,
      'words', v_vocab_words,
      'games', v_vocab_games
    ),
    'assignments', v_assignments,
    'timeline', v_timeline
  );
end;
$$;

revoke all on function public.get_teacher_student_activity_detail(uuid, int) from public, anon;
grant execute on function public.get_teacher_student_activity_detail(uuid, int) to authenticated, service_role;

NOTIFY pgrst, 'reload schema';
