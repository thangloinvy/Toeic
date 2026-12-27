-- Replace the 085 functions without replaying its data backfill.
create or replace function public.save_student_reading_section(
  p_pin text default null,
  p_book_id uuid default null,
  p_section_id uuid default null,
  p_answers jsonb default '{}'::jsonb,
  p_status text default 'in_progress',
  p_time_spent_seconds int default 0,
  p_reading_duration_seconds int default null,
  p_reading_wpm int default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_auth_student_id uuid;
  v_student record;
  v_section record;
  v_eval jsonb;
  v_auto_score int := 0;
  v_auto_total int := 0;
  v_has_manual boolean := false;
  v_next_grading_status text := 'auto_graded';
  v_reading_duration int := 0;
  v_reading_wpm int := 0;
  v_saved public.reading_submissions;
begin
  if p_book_id is null or p_section_id is null then
    raise exception 'Thiếu book_id hoặc section_id.';
  end if;

  if p_status is null or p_status not in ('in_progress', 'submitted') then
    raise exception 'Trạng thái lưu bài không hợp lệ.';
  end if;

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

  select s.* into v_section
  from public.reading_sections s
  join public.reading_books b on b.id = s.book_id
  where s.id = p_section_id
    and s.book_id = p_book_id
    and b.status = 'published'
    and (b.teacher_id is null or b.teacher_id = v_student.teacher_id)
    and (
      public.is_student_assigned_via_distribution(b.teacher_id, b.id, v_student.id)
      or b.worksheet_class_id is null
      or worksheet_internal.assigned_to_student(b.worksheet_class_id, b.teacher_id, b.assigned_student_ids, v_student.id)
    )
  limit 1 for share of b;

  if v_section is null then
    raise exception 'Không tìm thấy mục bài tập hoặc sách chưa xuất bản.';
  end if;

  if not coalesce(v_section.is_unlocked, true) then
    raise exception 'Mục bài tập này hiện đang khóa bởi giáo viên.';
  end if;

  v_eval := public._compute_reading_section_evaluation(
    p_section_id,
    coalesce(p_answers, '{}'::jsonb)
  );
  v_auto_score := coalesce((v_eval ->> 'auto_score')::int, 0);
  v_auto_total := coalesce((v_eval ->> 'auto_total')::int, 0);
  v_has_manual := coalesce((v_eval ->> 'has_manual')::boolean, false);

  v_next_grading_status := case
    when v_has_manual then 'pending_review'
    else 'auto_graded'
  end;

  v_reading_duration := greatest(0, coalesce(p_reading_duration_seconds, 0));
  if coalesce(v_section.word_count, 0) > 0 and v_reading_duration >= 5 then
    v_reading_wpm := least(
      1200,
      greatest(1, round((v_section.word_count::numeric / v_reading_duration::numeric) * 60)::int)
    );
  else
    v_reading_wpm := least(1200, greatest(0, coalesce(p_reading_wpm, 0)));
  end if;

  insert into public.reading_submissions (
    student_id,
    book_id,
    section_id,
    answers,
    auto_score,
    auto_total,
    status,
    grading_status,
    time_spent_seconds,
    reading_duration_seconds,
    reading_wpm,
    submitted_at,
    updated_at
  )
  values (
    v_student.id,
    p_book_id,
    p_section_id,
    coalesce(p_answers, '{}'::jsonb),
    v_auto_score,
    v_auto_total,
    p_status,
    v_next_grading_status,
    greatest(0, coalesce(p_time_spent_seconds, 0)),
    v_reading_duration,
    v_reading_wpm,
    case when p_status = 'submitted' then now() else null end,
    now()
  )
  on conflict (student_id, section_id)
  do update set
    answers = excluded.answers,
    auto_score = excluded.auto_score,
    auto_total = excluded.auto_total,
    status = case
      when public.reading_submissions.status = 'reviewed'
        and not (
          excluded.status = 'submitted'
          and jsonb_typeof(public.reading_submissions.teacher_item_notes) = 'object'
          and coalesce(public.reading_submissions.teacher_item_notes -> '__meta_workflow' ->> 'redo_required', 'false') = 'true'
        )
        then 'reviewed'
      else excluded.status
    end,
    grading_status = case
      when public.reading_submissions.status = 'reviewed'
        and not (
          excluded.status = 'submitted'
          and jsonb_typeof(public.reading_submissions.teacher_item_notes) = 'object'
          and coalesce(public.reading_submissions.teacher_item_notes -> '__meta_workflow' ->> 'redo_required', 'false') = 'true'
        )
        then public.reading_submissions.grading_status
      when excluded.status = 'submitted' then excluded.grading_status
      else public.reading_submissions.grading_status
    end,
    time_spent_seconds = greatest(
      coalesce(public.reading_submissions.time_spent_seconds, 0),
      excluded.time_spent_seconds
    ),
    reading_duration_seconds = case
      when excluded.reading_duration_seconds > 0 then excluded.reading_duration_seconds
      else coalesce(public.reading_submissions.reading_duration_seconds, 0)
    end,
    reading_wpm = case
      when excluded.reading_duration_seconds > 0 and excluded.reading_wpm > 0 then excluded.reading_wpm
      when excluded.reading_wpm > 0 and coalesce(public.reading_submissions.reading_wpm, 0) = 0 then excluded.reading_wpm
      else coalesce(public.reading_submissions.reading_wpm, 0)
    end,
    submitted_at = case
      when public.reading_submissions.status = 'reviewed'
        and not (
          excluded.status = 'submitted'
          and jsonb_typeof(public.reading_submissions.teacher_item_notes) = 'object'
          and coalesce(public.reading_submissions.teacher_item_notes -> '__meta_workflow' ->> 'redo_required', 'false') = 'true'
        )
        then coalesce(public.reading_submissions.submitted_at, excluded.submitted_at)
      when excluded.status = 'submitted' then clock_timestamp()
      else public.reading_submissions.submitted_at
    end,
    updated_at = clock_timestamp()
  -- Evaluate against the locked row, including a concurrent INSERT that won the race.
  where excluded.status = 'submitted' or (
    reading_submissions.status = 'in_progress'
    and reading_submissions.submitted_at is null
    and reading_submissions.teacher_reviewed_at is null
    and reading_submissions.reviewed_at is null
    and reading_submissions.grading_status is distinct from 'teacher_graded'
    and coalesce(btrim(reading_submissions.teacher_item_notes ->> '__section_reviewed_at'), '') = ''
  )
  returning * into v_saved;
  if not found then
    raise exception 'Bài đã được nộp. Bản nháp này chưa được lưu lên máy chủ.';
  end if;

  return jsonb_build_object(
    'submission', jsonb_build_object(
      'id', v_saved.id,
      'student_id', v_saved.student_id,
      'book_id', v_saved.book_id,
      'section_id', v_saved.section_id,
      'answers', coalesce(v_saved.answers, '{}'::jsonb),
      'auto_score', coalesce(v_saved.auto_score, 0),
      'auto_total', coalesce(v_saved.auto_total, 0),
      'status', v_saved.status,
      'grading_status', coalesce(v_saved.grading_status, 'auto_graded'),
      'manual_evaluations', coalesce(v_saved.manual_evaluations, '{}'::jsonb),
      'time_spent_seconds', coalesce(v_saved.time_spent_seconds, 0),
      'reading_duration_seconds', coalesce(v_saved.reading_duration_seconds, 0),
      'reading_wpm', coalesce(v_saved.reading_wpm, 0),
      'teacher_feedback', v_saved.teacher_feedback,
      'teacher_item_notes', coalesce(v_saved.teacher_item_notes, '{}'::jsonb),
      'submitted_at', v_saved.submitted_at,
      'reviewed_at', v_saved.reviewed_at,
      'teacher_reviewed_at', v_saved.teacher_reviewed_at,
      'updated_at', v_saved.updated_at
    )
  );
end;
$$;

revoke all on function public.save_student_reading_section(text, uuid, uuid, jsonb, text, int, int, int) from public;
grant execute on function public.save_student_reading_section(text, uuid, uuid, jsonb, text, int, int, int) to anon, authenticated, service_role;

-- Compare only acknowledged versions. A draft racing the first submit must not
-- invalidate it. Serialize two first submissions even if there is no row yet.
create or replace function public.submit_reading_section_checked(
  p_book_id uuid, p_section_id uuid, p_answers jsonb,
  p_pin text default null, p_expected_version timestamptz default null,
  p_time_spent_seconds int default 0, p_reading_duration_seconds int default null,
  p_reading_wpm int default null
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, extensions as $$
declare
  pupil uuid := public.resolve_authorized_student_id(null, nullif(trim(coalesce(p_pin,'')), ''));
  current_version timestamptz;
begin
  perform 1 from public.students where id = pupil for update;
  if not found then raise exception 'Không tìm thấy học sinh.'; end if;
  select case when status in ('submitted','reviewed') or submitted_at is not null
    then coalesce(updated_at, submitted_at) end into current_version
    from public.reading_submissions where student_id = pupil and section_id = p_section_id for update;
  if current_version is distinct from p_expected_version then
    raise exception 'Bài đã thay đổi ở phiên khác. Hãy tải lại và kiểm tra trước khi nộp.';
  end if;
  return public.save_student_reading_section(p_pin, p_book_id, p_section_id, p_answers,
    'submitted', p_time_spent_seconds, p_reading_duration_seconds, p_reading_wpm);
end;
$$;
revoke all on function public.submit_reading_section_checked(uuid,uuid,jsonb,text,timestamptz,int,int,int) from public;
grant execute on function public.submit_reading_section_checked(uuid,uuid,jsonb,text,timestamptz,int,int,int) to anon, authenticated, service_role;

-- Distinguish an initial draft from a submission awaiting grading.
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
      case
        when s.status = 'needs_redo' then 'needs_redo'
        when s.status = 'reviewed'
          or s.teacher_reviewed_at is not null
          or coalesce(btrim(s.teacher_feedback), '') <> ''
          then 'reviewed'
        else coalesce(s.status, 'submitted')
      end as status,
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
      case when rb.worksheet_class_id is not null or rb.content_kind = 'worksheet' then 'worksheet' else 'reading' end as kind,
      coalesce(rb.title, 'Sách đọc hiểu') as title,
      sec.title as subtitle,
      case
        when rs.teacher_item_notes is not null
          and jsonb_typeof(rs.teacher_item_notes) = 'object'
          and (rs.teacher_item_notes #>> '{__meta_workflow,redo_required}') = 'true'
          then case when rs.status = 'submitted' then 'submitted_pending' else 'needs_redo' end
        when rs.status = 'reviewed'
          or rs.grading_status = 'teacher_graded'
          or rs.teacher_reviewed_at is not null
          or rs.reviewed_at is not null
          or (
            rs.teacher_item_notes is not null
            and jsonb_typeof(rs.teacher_item_notes) = 'object'
            and coalesce(btrim(rs.teacher_item_notes ->> '__section_reviewed_at'), '') <> ''
          )
          then 'reviewed'
        when rs.status = 'in_progress' and rs.submitted_at is null then 'in_progress'
        when rs.status = 'in_progress' then 'submitted_pending'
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
        or rs.teacher_reviewed_at is not null
        or rs.reviewed_at is not null
        or rs.grading_status = 'teacher_graded'
        or (rs.answers is not null and rs.answers <> '{}'::jsonb)
        or coalesce(rs.time_spent_seconds, 0) > 0
      )

    union all

    select
      'video:' || v.id::text as id,
      'video_worksheet'::text as kind,
      coalesce(va.title, 'Phiếu video') as title,
      case when coalesce(v.display_revision, v.revision, 1) > 1 then 'Lần nộp #' || coalesce(v.display_revision, v.revision, 1)::text else null end as subtitle,
      case
        when v.reviewed_at is not null
          or sg.confirmed_at is not null
          or coalesce(btrim(v.feedback), '') <> ''
          then 'reviewed'
        else 'submitted_pending'
      end as status,
      null::text as score_label,
      null::int as duration_seconds,
      null::int as wpm,
      v.submitted_at as activity_at
    from public.video_response_submissions v
    left join public.video_response_assignments va on va.id = v.assignment_id
    left join video_worksheet_internal.submission_grades sg on sg.submission_id = v.id
    where v.student_id = p_student_id
      and v.submitted_at >= v_since

    union all

    select
      'writing:' || ws.id::text as id,
      'writing'::text as kind,
      coalesce(wt.title, 'Bài viết IELTS Writing') as title,
      null::text as subtitle,
      case
        when ws.workflow_status = 'submitted_pending' and ws.graded_at is not null
          then 'completed'
        else ws.workflow_status
      end as status,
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
      case
        when scs.workflow_status = 'submitted_pending' and scs.graded_at is not null
          then 'completed'
        else scs.workflow_status
      end as status,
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
      case
        when ss.workflow_status = 'submitted_pending' and ss.graded_at is not null
          then 'completed'
        else ss.workflow_status
      end as status,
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
        l.bucket,
        max(l.reviewed_at) as last_ts,
        count(*)::int as total_cnt,
        count(distinct l.card_id)::int as unique_cnt,
        (count(*) filter (where l.is_correct))::int as correct_cnt,
        coalesce(
          to_jsonb(
            (array_agg(distinct vc.word order by vc.word)
              filter (where coalesce(vc.word, '') <> ''))[1:12]
          ),
          '[]'::jsonb
        ) as words_preview
      from (
        select
          card_id,
          is_correct,
          reviewed_at,
          floor(extract(epoch from reviewed_at) / 1800)::bigint as bucket
        from public.vocab_srs_review_logs
        where student_id = p_student_id
          and reviewed_at >= v_since
      ) l
      left join public.vocab_cards vc on vc.id = l.card_id
      group by l.bucket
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

notify pgrst, 'reload schema';
