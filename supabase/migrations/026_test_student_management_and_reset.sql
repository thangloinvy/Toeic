-- =============================================================================
-- Migration 026: Test Student Management (`is_test_student`), Comprehensive
-- Non-Session-Destructive `reset_test_student_data`, & `login_student_hub` Visibility
-- 100% IDEMPOTENT & NON-DESTRUCTIVE
-- =============================================================================

-- 1. Ensure `is_test_student` column exists on `public.students`
alter table public.students
  add column if not exists is_test_student boolean not null default false;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'students'
      and column_name = 'is_demo_account'
  ) then
    update public.students
    set is_test_student = true
    where coalesce(is_demo_account, false) = true
      and is_test_student = false;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. RPC `reset_test_student_data(p_student_id uuid)`
--    - Only authenticated owner of a student with is_test_student = true may run.
--    - Deletes all submissions, answers, error_bank, mastery, skills, redos,
--      notifications, issue reports, checkpoints, games, and test-generated vocab.
--    - PRESERVES `public.students`, `pin_code`, and `public.student_sessions`
--      so the incognito / test browser window stays signed in across resets.
-- -----------------------------------------------------------------------------
create or replace function public.reset_test_student_data(
  p_student_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_student public.students;
  v_cnt integer := 0;
  v_del_sub_ans integer := 0;
  v_del_subs integer := 0;
  v_del_eb integer := 0;
  v_del_tag_att integer := 0;
  v_del_tag_mas integer := 0;
  v_del_read integer := 0;
  v_del_write integer := 0;
  v_del_speak integer := 0;
  v_del_sr integer := 0;
  v_del_sc integer := 0;
  v_del_lr_sub integer := 0;
  v_del_lr_task integer := 0;
  v_del_er_task integer := 0;
  v_del_notifs integer := 0;
  v_del_reports integer := 0;
  v_del_games integer := 0;
  v_del_vocab integer := 0;
  v_del_cp integer := 0;
  v_del_score_cp integer := 0;
  v_has_vocab_creator boolean := false;
begin
  if auth.uid() is null then
    raise exception 'UNAUTHORIZED_TEACHER_ACCESS: Vui lòng đăng nhập tài khoản Giáo viên.';
  end if;

  if p_student_id is null then
    raise exception 'INVALID_STUDENT_ID: Thiếu student_id cần reset.';
  end if;

  select s.*
  into v_student
  from public.students s
  where s.id = p_student_id
    and s.teacher_id = auth.uid()
    and s.is_test_student = true
  limit 1;

  if v_student.id is null then
    raise exception 'FORBIDDEN_RESET_REAL_STUDENT: Chỉ được phép xóa dữ liệu của Tài khoản Học sinh Test (is_test_student = true) thuộc quyền quản lý của bạn.';
  end if;

  if to_regclass('public.submission_answers') is not null and to_regclass('public.submissions') is not null then
    delete from public.submission_answers
    where submission_id in (
      select id from public.submissions where student_id = p_student_id
    );
    get diagnostics v_del_sub_ans = row_count;
  end if;

  if to_regclass('public.submissions') is not null then
    delete from public.submissions where student_id = p_student_id;
    get diagnostics v_del_subs = row_count;
  end if;

  if to_regclass('public.error_bank') is not null then
    delete from public.error_bank where student_id = p_student_id;
    get diagnostics v_del_eb = row_count;
  end if;

  if to_regclass('public.student_tag_attempts') is not null then
    delete from public.student_tag_attempts where student_id = p_student_id;
    get diagnostics v_del_tag_att = row_count;
  end if;

  if to_regclass('public.student_tag_mastery') is not null then
    delete from public.student_tag_mastery where student_id = p_student_id;
    get diagnostics v_del_tag_mas = row_count;
  end if;

  if to_regclass('public.reading_submissions') is not null then
    delete from public.reading_submissions where student_id = p_student_id;
    get diagnostics v_del_read = row_count;
  end if;

  if to_regclass('public.writing_submissions') is not null then
    delete from public.writing_submissions where student_id = p_student_id;
    get diagnostics v_del_write = row_count;
  end if;

  if to_regclass('public.speaking_submissions') is not null then
    delete from public.speaking_submissions where student_id = p_student_id;
    get diagnostics v_del_speak = row_count;
  end if;

  if to_regclass('public.speed_reading_attempts') is not null then
    delete from public.speed_reading_attempts where student_id = p_student_id;
    get diagnostics v_del_sr = row_count;
  end if;

  if to_regclass('public.structure_clinic_submissions') is not null then
    delete from public.structure_clinic_submissions where student_id = p_student_id;
    get diagnostics v_del_sc = row_count;
  end if;

  if to_regclass('public.listening_redo_submissions') is not null then
    delete from public.listening_redo_submissions
    where student_id = p_student_id
       or redo_task_id in (
         select id from public.listening_redo_tasks where student_id = p_student_id
       );
    get diagnostics v_del_lr_sub = row_count;
  end if;

  if to_regclass('public.listening_redo_tasks') is not null then
    delete from public.listening_redo_tasks where student_id = p_student_id;
    get diagnostics v_del_lr_task = row_count;
  end if;

  if to_regclass('public.error_redo_tasks') is not null then
    delete from public.error_redo_tasks where student_id = p_student_id;
    get diagnostics v_del_er_task = row_count;
  end if;

  if to_regclass('public.student_feedback_notifications') is not null then
    delete from public.student_feedback_notifications where student_id = p_student_id;
    get diagnostics v_del_notifs = row_count;
  end if;

  if to_regclass('public.question_issue_reports') is not null then
    delete from public.question_issue_reports where student_id = p_student_id;
    get diagnostics v_del_reports = row_count;
  end if;

  if to_regclass('public.vocab_game_sessions') is not null then
    delete from public.vocab_game_sessions where student_id = p_student_id;
    get diagnostics v_del_games = row_count;
  end if;

  if to_regclass('public.student_score_checkpoints') is not null then
    delete from public.student_score_checkpoints where student_id = p_student_id;
    get diagnostics v_del_cp = row_count;
  end if;

  if to_regclass('public.score_checkpoints') is not null then
    delete from public.score_checkpoints where student_id = p_student_id;
    get diagnostics v_del_score_cp = row_count;
  end if;

  if to_regclass('public.vocab_cards') is not null then
    select exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'vocab_cards'
        and column_name = 'created_by_student_id'
    ) into v_has_vocab_creator;

    if v_has_vocab_creator then
      delete from public.vocab_cards
      where created_by_student_id = p_student_id
         or (
           student_id = p_student_id
           and (
             coalesce(requested_by, 'teacher') = 'student'
             or coalesce(source_label, '') ilike 'Speaking:%'
           )
         );
    else
      delete from public.vocab_cards
      where student_id = p_student_id
        and (
          coalesce(requested_by, 'teacher') = 'student'
          or coalesce(source_label, '') ilike 'Speaking:%'
        );
    end if;
    get diagnostics v_del_vocab = row_count;

    -- Reset SRS progress on remaining teacher-assigned cards for this test student
    update public.vocab_cards
    set
      mastery_level = 1,
      next_review_at = now()
    where student_id = p_student_id;
  end if;

  if to_regclass('public.vocab_library') is not null then
    if exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'vocab_library'
        and column_name = 'created_by_student_id'
    ) then
      delete from public.vocab_library where created_by_student_id = p_student_id;
    end if;
  end if;

  v_cnt :=
    v_del_sub_ans + v_del_subs + v_del_eb + v_del_tag_att + v_del_tag_mas +
    v_del_read + v_del_write + v_del_speak + v_del_sr + v_del_sc +
    v_del_lr_sub + v_del_lr_task + v_del_er_task + v_del_notifs + v_del_reports +
    v_del_games + v_del_vocab + v_del_cp + v_del_score_cp;

  return jsonb_build_object(
    'student_id', p_student_id,
    'total_deleted', v_cnt,
    'deleted_submission_answers', v_del_sub_ans,
    'deleted_submissions', v_del_subs,
    'deleted_error_bank', v_del_eb,
    'deleted_tag_attempts', v_del_tag_att,
    'deleted_tag_mastery', v_del_tag_mas,
    'deleted_reading', v_del_read,
    'deleted_writing', v_del_write,
    'deleted_speaking', v_del_speak,
    'deleted_speed_reading', v_del_sr,
    'deleted_structure_clinic', v_del_sc,
    'deleted_listening_redo_submissions', v_del_lr_sub,
    'deleted_listening_redo_tasks', v_del_lr_task,
    'deleted_error_redo_tasks', v_del_er_task,
    'deleted_feedback_notifications', v_del_notifs,
    'deleted_issue_reports', v_del_reports,
    'deleted_games', v_del_games,
    'deleted_vocab_cards', v_del_vocab,
    'deleted_checkpoints', v_del_cp + v_del_score_cp
  );
end;
$$;

revoke all on function public.reset_test_student_data(uuid) from public, anon;
grant execute on function public.reset_test_student_data(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Update `login_student_hub(p_pin text)` to return `is_test_student` and
--    let a Test Student see teacher assignments even without class membership
-- -----------------------------------------------------------------------------
create or replace function public.login_student_hub(p_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_student record;
  v_sess jsonb;
  v_classes jsonb;
  v_assignments jsonb;
  v_cards jsonb;
  v_pending_cards jsonb;
  v_game_sessions jsonb;
begin
  if p_pin is null or trim(p_pin) = '' then
    raise exception 'INVALID_STUDENT_PIN: Vui lòng nhập mã PIN học sinh.';
  end if;

  select * into v_student
  from public.students
  where trim(upper(pin_code)) = trim(upper(p_pin))
  order by created_at asc
  limit 1;

  if v_student is null then
    raise exception 'INVALID_STUDENT_PIN: Mã PIN không chính xác. Vui lòng kiểm tra lại.';
  end if;

  v_sess := public.issue_or_refresh_student_session(v_student.id);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'primary_track', c.primary_track,
        'color', c.color
      )
      order by c.name asc
    ),
    '[]'::jsonb
  )
  into v_classes
  from public.class_members cm
  join public.classes c on c.id = cm.class_id
  where cm.student_id = v_student.id
    and coalesce(c.is_archived, false) = false;

  select coalesce(jsonb_agg(row_data order by coalesce(due_at, created_at) asc, created_at desc), '[]'::jsonb)
  into v_assignments
  from (
    select
      a.created_at,
      a.due_at,
      (
        select jsonb_build_object(
          'id', a.id,
          'code', a.code,
          'title', a.title,
          'type', a.type,
          'status', coalesce(a.status, 'published'),
          'track', coalesce(a.track, 'toeic'),
          'module_type', coalesce(a.module_type, 'standard_exam'),
          'due_at', a.due_at,
          'time_limit_minutes', a.time_limit_minutes,
          'show_result_immediately', a.show_result_immediately,
          'created_at', a.created_at,
          'question_count', (
            select count(*)::int from public.questions q where q.assignment_id = a.id
          ),
          'latest_submission', latest_sub.sub_json,
          'progress_status', case
            when latest_sub.sub_status is null then 'not_started'
            when latest_sub.sub_status = 'needs_redo' then 'needs_redo'
            when latest_sub.sub_status = 'reviewed' then 'completed'
            else 'submitted_pending'
          end,
          'redo_note', latest_sub.redo_note
        )
        from (
          select
            s.status as sub_status,
            s.redo_note as redo_note,
            jsonb_build_object(
              'id', s.id,
              'score_correct', s.score_correct,
              'score_total', s.score_total,
              'total_seconds', s.total_seconds,
              'submitted_at', s.submitted_at,
              'status', s.status,
              'redo_note', s.redo_note
            ) as sub_json
          from public.submissions s
          where s.assignment_id = a.id and s.student_id = v_student.id
          order by s.submitted_at desc
          limit 1
        ) latest_sub
        right join (select 1) _anchor on true
      ) as row_data
    from public.assignments a
    where coalesce(a.status, 'published') = 'published'
      and a.teacher_id = v_student.teacher_id
      and (
        coalesce(v_student.is_test_student, false) = true
        or a.student_id = v_student.id
        or coalesce(a.assigned_student_ids, '[]'::jsonb) ? v_student.id::text
        or exists (
          select 1 from public.class_members cm
          where cm.student_id = v_student.id
            and coalesce(a.target_class_ids, '[]'::jsonb) ? cm.class_id::text
        )
        or exists (
          select 1 from public.submissions s2
          where s2.assignment_id = a.id and s2.student_id = v_student.id
        )
      )
  ) sub_assign;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'student_id', c.student_id,
      'library_id', c.library_id,
      'word', c.word,
      'part_of_speech', coalesce(c.part_of_speech, ''),
      'common_trap_meaning', c.common_trap_meaning,
      'toeic_meaning', c.toeic_meaning,
      'example_sentence', c.example_sentence,
      'media_url', c.media_url,
      'media_type', c.media_type,
      'source_label', c.source_label,
      'cohort', c.cohort,
      'status', coalesce(c.status, 'approved'),
      'requested_by', coalesce(c.requested_by, 'teacher'),
      'student_note', c.student_note,
      'next_review_at', c.next_review_at,
      'mastery_level', c.mastery_level,
      'created_at', c.created_at
    ) order by c.next_review_at asc
  ), '[]'::jsonb)
  into v_cards
  from public.vocab_cards c
  where c.student_id = v_student.id
    and coalesce(c.status, 'approved') = 'approved';

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'student_id', c.student_id,
      'library_id', c.library_id,
      'word', c.word,
      'part_of_speech', coalesce(c.part_of_speech, ''),
      'common_trap_meaning', c.common_trap_meaning,
      'toeic_meaning', c.toeic_meaning,
      'example_sentence', c.example_sentence,
      'media_url', c.media_url,
      'media_type', c.media_type,
      'source_label', c.source_label,
      'cohort', c.cohort,
      'status', c.status,
      'requested_by', coalesce(c.requested_by, 'student'),
      'student_note', c.student_note,
      'next_review_at', c.next_review_at,
      'mastery_level', c.mastery_level,
      'created_at', c.created_at
    ) order by c.created_at desc
  ), '[]'::jsonb)
  into v_pending_cards
  from public.vocab_cards c
  where c.student_id = v_student.id
    and c.status = 'pending';

  select coalesce(jsonb_agg(row_game order by played_at desc), '[]'::jsonb)
  into v_game_sessions
  from (
    select
      g.played_at,
      jsonb_build_object(
        'id', g.id,
        'student_id', g.student_id,
        'game_type', g.game_type,
        'score', g.score,
        'duration_seconds', g.duration_seconds,
        'accuracy', g.accuracy,
        'missed_words', coalesce(g.missed_words, '[]'::jsonb),
        'played_at', g.played_at
      ) as row_game
    from public.vocab_game_sessions g
    where g.student_id = v_student.id
    order by g.played_at desc
    limit 10
  ) sub_games;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'teacher_id', v_student.teacher_id,
      'current_listening', v_student.current_listening,
      'current_reading', v_student.current_reading,
      'target_score', v_student.target_score,
      'active_tracks', to_jsonb(coalesce(v_student.active_tracks, array['toeic']::text[])),
      'track_targets', coalesce(v_student.track_targets, '{}'::jsonb),
      'baseline_scores', coalesce(v_student.baseline_scores, '{}'::jsonb),
      'current_scores', coalesce(v_student.current_scores, '{}'::jsonb),
      'is_demo_account', coalesce(v_student.is_demo_account, false),
      'is_test_student', coalesce(v_student.is_test_student, false)
    ),
    'session_token', v_sess->>'session_token',
    'session_expires_at', v_sess->>'session_expires_at',
    'classes', v_classes,
    'assignments', v_assignments,
    'vocab_cards', v_cards,
    'pending_vocab_cards', v_pending_cards,
    'recent_game_sessions', v_game_sessions
  );
end;
$$;

revoke all on function public.login_student_hub(text) from public;
grant execute on function public.login_student_hub(text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
