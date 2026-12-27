create or replace function public.teacher_grading_queue(p_filters jsonb)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog, public as $$
declare
  teacher uuid := auth.uid();
  safe_filters jsonb := case when jsonb_typeof(p_filters) = 'object' then p_filters else '{}'::jsonb end;
  reviewed jsonb := case when jsonb_typeof(safe_filters->'reviewed') = 'array' then safe_filters->'reviewed' else '[]'::jsonb end;
  conflicts jsonb := case when jsonb_typeof(safe_filters->'conflicts') = 'array' then safe_filters->'conflicts' else '[]'::jsonb end;
  track_filter text := coalesce(safe_filters->>'track', 'all');
  class_filter text := coalesce(safe_filters->>'classId', 'all');
  status_filter text := coalesce(safe_filters->>'status', 'needs_action');
  skill_filter text := coalesce(safe_filters->>'skill', 'all');
  show_tests boolean := coalesce((safe_filters->>'showTests')::boolean, false);
  raw_search text := btrim(coalesce(safe_filters->>'search', ''));
  search_query text := replace(replace(replace(teacher_queue.norm_search(raw_search), '\', '\\'), '%', '\%'), '_', '\_');
  sort_mode text := coalesce(nullif(safe_filters->>'sort', ''), 'priority');
  -- Older clients still expect all pending cards. Opt in explicitly.
  compact boolean := coalesce(safe_filters->>'compact', '') = 'true';
  bell_student text := safe_filters->>'bellStudentId';
  page_size constant integer := 15;
  requested_page integer := greatest(1, coalesce(
    case when (safe_filters->>'page') ~ '^\d+$' then (safe_filters->>'page')::integer else 1 end,
    1
  ));
begin
  if teacher is null then raise exception 'Teacher sign-in required' using errcode = '42501'; end if;
  return (
  with pupils as materialized (
    select s.id, s.name, coalesce(s.is_test_student,s.is_demo_account,false) as test,
      coalesce(array_agg(c.id::text order by c.name) filter (where c.id is not null),'{}') as class_ids,
      coalesce(array_agg(c.name order by c.name) filter (where c.id is not null),'{}') as class_names
    from public.students s left join public.class_members m on m.student_id = s.id
    left join public.classes c on c.id = m.class_id and not c.is_archived
    where s.teacher_id = teacher group by s.id
  ),
  raw(skill, source, student_id, track, stamp, state, title, meta) as (
    select 'exam', s.id, s.student_id, coalesce(a.track,'toeic'), s.submitted_at,
      case when s.status = 'needs_redo' then 'waiting_student_redo'
        when s.status = 'reviewed' or s.teacher_reviewed_at is not null or s.teacher_feedback ~ '\S'
          or reviewed ? ('exam:' || s.id) then 'reviewed_completed'
        when conflicts ? a.id::text or exists (
          select from public.submission_answers sa join public.questions q on q.id = sa.question_id
          where sa.submission_id = s.id and q.assignment_id = s.assignment_id
            and q.question_format = 'short_answer' and sa.text_answer ~ '\S'
            and (jsonb_typeof(q.accepted_answers) is distinct from 'array' or q.accepted_answers = '[]'::jsonb)
        ) then 'needs_manual_grading' else 'needs_homework_review' end,
      a.title, jsonb_build_object('examSubmissionId',s.id,'examRawStatus',s.status,'reviewModule','exam',
        'examSummary',jsonb_build_object('id',s.id,'assignment_id',s.assignment_id,'student_id',s.student_id,
          'status',s.status,'score_scale_type',s.score_scale_type,'scaled_score',s.scaled_score,
          'score_correct',s.score_correct,'score_total',s.score_total,'tab_switch_count',coalesce(s.tab_switch_count,0),
          'teacher_reviewed_at',s.teacher_reviewed_at,'teacher_feedback',left(s.teacher_feedback,101),
          'redo_note',left(s.redo_note,101)))
    from public.submissions s
    join pupils p on p.id = s.student_id
    join public.assignments a on a.id = s.assignment_id
    union all
    select 'reading', r.id, r.student_id, 'general', coalesce(r.submitted_at,r.updated_at), audit.state,
      concat(b.title,' · ',sec.title), jsonb_build_object('readingBookId',b.id,'readingBookTitle',b.title,
        'sectionId',sec.id,'firstUngradedActivityId',audit.first_missing,'partial',audit.partial,
        'reviewModule','reading','scoreLabel',concat(coalesce(r.auto_score,0),'/',coalesce(r.auto_total,0),' trắc nghiệm'))
    from public.reading_submissions r
    join pupils p on p.id = r.student_id
    join public.reading_sections sec on sec.id=r.section_id
    join public.reading_books b on b.id=sec.book_id
    cross join lateral teacher_queue.reading_state(r, reviewed ? ('reading:'||r.id)) audit
    union all
    select 'writing', w.id, w.student_id, t.track, coalesce(w.draft2_submitted_at,w.draft1_submitted_at,w.updated_at),
      case when w.workflow_status = 'needs_redo' then 'waiting_student_redo'
        when w.workflow_status = 'submitted_pending' or
          (coalesce(w.draft1_submitted_at,w.draft2_submitted_at) is not null and w.graded_at is null)
          then 'needs_manual_grading' else 'reviewed_completed' end,
      t.title, jsonb_build_object('writingSubmissionId',w.id,'words',coalesce(w.draft2_word_count,w.draft1_word_count),
        'band',case when jsonb_typeof(w.criteria_scores)='object' then w.criteria_scores->'overall_band' else null end,
        'risk',case when jsonb_typeof(w.draft1_telemetry)='object' then w.draft1_telemetry->>'ai_risk_level' else null end)
    from public.writing_submissions w
    join pupils p on p.id = w.student_id
    join public.writing_tasks t on t.id=w.task_id
    where w.workflow_status <> 'not_started' or coalesce(w.draft1_submitted_at,w.draft2_submitted_at) is not null
      or w.draft1_word_count > 0 or w.draft1_text ~ '\S'
    union all
    select 'structure_clinic', s.id, s.student_id, t.track, coalesce(s.submitted_at,s.updated_at),
      case when s.workflow_status='needs_redo' then 'waiting_student_redo'
        when s.workflow_status='submitted_pending' or (s.submitted_at is not null and s.graded_at is null)
          then 'needs_manual_grading' else 'reviewed_completed' end,
      concat(t.target_structure,' (',t.title,')'), jsonb_build_object('clinicSubmissionId',s.id,
        'scoreLabel',concat(case when jsonb_typeof(s.student_sentences)='array' then jsonb_array_length(s.student_sentences) else 0 end,' câu tự viết · Chặng 2-3: ',coalesce(s.guided_score_correct,0),'/',coalesce(s.guided_score_total,0)),
        'sentence',case when jsonb_typeof(s.student_sentences)='array' then left(s.student_sentences->0->>'sentence',105) else null end,
        'paste',case when jsonb_typeof(s.anti_cheat_telemetry)='object' then s.anti_cheat_telemetry->'blocked_paste_count' else null end)
    from public.structure_clinic_submissions s
    join pupils p on p.id = s.student_id
    join public.structure_clinics t on t.id=s.clinic_id
    where s.workflow_status <> 'not_started' or s.submitted_at is not null
      or (jsonb_typeof(s.student_sentences)='array' and s.student_sentences->0 is not null)
    union all
    select 'speaking', s.id, s.student_id, t.track, coalesce(s.latest_submitted_at,s.updated_at),
      case when s.workflow_status='needs_redo' then 'waiting_student_redo'
        when s.workflow_status='submitted_pending' or
          ((s.latest_submitted_at is not null or (jsonb_typeof(s.attempts)='array' and s.attempts->0 is not null)) and s.graded_at is null)
          then 'needs_manual_grading' else 'reviewed_completed' end,
      t.title, jsonb_build_object('speakingSubmissionId',s.id,
        'band',case when jsonb_typeof(s.rubric_scores)='object' then s.rubric_scores->'overall_band' else null end,
        'match',case when jsonb_typeof(s.rubric_scores)='object' then s.rubric_scores->'shadowing_match_pct' else null end,
        'feedback',left(s.teacher_overall_feedback,100))
    from public.speaking_submissions s
    join pupils p on p.id = s.student_id
    join public.speaking_tasks t on t.id=s.task_id
    where s.workflow_status <> 'not_started' or s.latest_submitted_at is not null
      or (jsonb_typeof(s.attempts)='array' and s.attempts->0 is not null)
    union all
    select 'listening_redo', coalesce(s.id,t.id), t.student_id, coalesce(t.track,'toeic'),
      coalesce(s.submitted_at,s.updated_at,t.completed_at,t.created_at),
      case when t.workflow_status <> 'completed' then 'waiting_student_redo'
        when s.teacher_reviewed_at is not null or reviewed ? ('listening_redo:'||coalesce(s.id,t.id))
          or reviewed ? ('listening_redo:'||t.id) then 'reviewed_completed' else 'needs_homework_review' end,
      t.title, jsonb_build_object('taskId',t.id,'reviewModule','listening_redo',
        'scoreLabel',concat(coalesce(s.completed_count,0),'/',coalesce(s.total_count, case when jsonb_typeof(t.items)='array' then jsonb_array_length(t.items) else 0 end),' câu'))
    from public.listening_redo_tasks t
    join pupils p on p.id = t.student_id
    left join public.listening_redo_submissions s
      on s.redo_task_id=t.id and s.student_id=t.student_id
    union all
    select 'error_redo', t.id, t.student_id, coalesce(t.track,'toeic'), coalesce(t.completed_at,t.created_at),
      case when t.workflow_status <> 'completed' then 'waiting_student_redo'
        when t.teacher_reviewed_at is not null or reviewed ? ('error_redo:'||t.id) then 'reviewed_completed'
        else 'needs_homework_review' end,
      t.title, jsonb_build_object('reviewModule','error_redo','scoreLabel',case when t.workflow_status='completed'
        then concat('Làm lại chọn lọc · Đúng ',coalesce(t.score_correct,0),'/',coalesce(nullif(t.score_total,0), case when jsonb_typeof(t.items)='array' then jsonb_array_length(t.items) else 0 end),' câu')
        else concat('Đang chờ HS làm (',case when jsonb_typeof(t.items)='array' then jsonb_array_length(t.items) else 0 end,' câu)') end)
    from public.error_redo_tasks t
    join pupils p on p.id = t.student_id
    union all
    select 'speed_reading', s.id, s.student_id, coalesce(t.track,'general'), s.created_at,
      case when s.teacher_reviewed_at is not null or reviewed ? ('speed_reading:'||s.id) then 'reviewed_completed'
        else 'needs_homework_review' end,
      coalesce(t.title,'Bài Đọc nhanh'),jsonb_build_object('reviewModule','speed_reading',
        'scoreLabel',concat(coalesce(s.wpm_score::text,'—'),' WPM · ',coalesce(s.comprehension_pct,0),'% hiểu'),
        'warningLabel',case when s.is_suspicious_wpm then 'WPM >600 nghi đọc lướt' end)
    from public.speed_reading_attempts s
    join pupils p on p.id = s.student_id
    left join public.speed_reading_tasks t on t.id=s.task_id
    union all
    select 'video_worksheet', v.submission_id, v.student_id, 'general', v.submitted_at,
      case when v.reviewed_at is not null or v.confirmed_at is not null or v.has_feedback
        or reviewed ? ('video_worksheet:' || v.submission_id) then 'reviewed_completed'
        else 'needs_manual_grading' end,
      concat('Video · ', v.title),
      jsonb_build_object(
        'videoAssignmentId', v.assignment_id,
        'scoreLabel', concat(v.answer_count, ' câu trả lời')
      )
    from teacher_queue.video_worksheet_rows(teacher) v
    join pupils p on p.id = v.student_id
  ),
  queue as materialized (
    select r.*, p.name, p.test, p.class_names, p.class_ids, skill || '-' || source as id,
      (class_filter = 'all' or class_filter = any(p.class_ids))
        and (track_filter in ('all','speed_reading') or track in ('general',track_filter)) as in_scope,
      state in ('needs_manual_grading','needs_homework_review') as pending,
      (skill = 'reading' and coalesce((meta->>'partial')::boolean, false)) as is_partial,
      case state when 'needs_manual_grading' then 1 when 'needs_homework_review' then 2
        when 'waiting_student_redo' then 3 else 4 end as priority
    from raw r join pupils p on p.id = r.student_id where state is not null
  ),
  real_pending as (select * from queue where pending and not test),
  issues as (select student_id from public.question_issue_reports where status='open'),
  groups_by_student as (
    select student_id, name, class_names, count(*) as n,
      coalesce(jsonb_agg(id order by priority, stamp desc, id)
        filter (where not compact or student_id::text = bell_student), '[]'::jsonb) as ids
    from real_pending group by student_id, name, class_names
  ),
  totals as (
    select student_id, count(*) as n from (
      select student_id from real_pending union all
      select i.student_id from issues i join pupils p on p.id=i.student_id where not p.test
    ) all_items group by student_id
  ),
  visible as (
    select * from queue where in_scope and (show_tests or not test)
  ),
  student_scope as materialized (
    select v.*, receipt.id as receipt_id, coalesce(receipt.unseen,false) as unseen
    from visible v left join lateral (
      select f.id, f.seen_at is null as unseen
      from public.student_feedback_notifications f
      where f.student_id=v.student_id
        and (f.module_type=v.skill or (v.skill='reading' and f.module_type='extensive_reading'))
        and (f.source_id=v.source::text or (v.skill='reading' and f.section_key=v.meta->>'sectionId')
          or (v.skill='structure_clinic' and f.section_key=v.source::text))
      order by f.sent_at desc, f.id limit 1
    ) receipt on true
    where nullif(safe_filters->>'studentId', '') is null or v.student_id::text = safe_filters->>'studentId'
  ),
  badges as (
    select coalesce(skill,'all') as skill, count(*) as total, count(*) filter (where pending) as pending,
      coalesce(bool_or(priority=1),false) as manual
    from student_scope group by grouping sets ((skill),())
  ),
  scoped as (
    select * from student_scope
    where (skill_filter='all' or skill=skill_filter)
      and (not coalesce((safe_filters->>'unseen')::boolean,false) or unseen)
      and (
        search_query = ''
        or teacher_queue.norm_search(name || ' ' || coalesce(title, '')) like '%' || search_query || '%' escape '\'
      )
  ),
  digest as (
    select student_id, name, test, sum(n) as total, jsonb_object_agg(skill,n) as skills
    from (select student_id, name, test, skill, count(*) as n from scoped
      where pending group by student_id,name,test,skill) d
    group by student_id,name,test
  ),
  filtered as (
    select id, skill, priority, stamp, pending, name from scoped
    where status_filter='all'
      or state=status_filter
      or (status_filter='needs_action' and pending)
      or (status_filter='partially_graded' and pending and is_partial)
  ),
  ordered as (
    select id, skill, priority, stamp, pending, name,
      row_number() over (
        order by
          case when sort_mode = 'oldest' then stamp end asc nulls last,
          case when sort_mode = 'newest' then stamp end desc nulls last,
          case when sort_mode = 'student' then teacher_queue.norm_search(name) end asc nulls last,
          case when sort_mode = 'priority' or sort_mode not in ('oldest','newest','student') then priority end asc,
          case when sort_mode = 'priority' or sort_mode not in ('oldest','newest','student') then stamp end desc nulls last,
          priority asc,
          stamp desc nulls last,
          id asc
      ) as ord
    from filtered
  ),
  page as (
    select * from ordered
    order by ord
    limit page_size offset least(requested_page-1,
      greatest(0,((select count(*) from filtered)-1)/page_size))*page_size
  ),
  candidates as (
    (select id, skill, priority, stamp, pending, name, 0 as ord from filtered where skill='exam' and pending order by priority,stamp desc,id limit 2)
    union all
    (select id, skill, priority, stamp, pending, name, 0 as ord from filtered where skill='reading' and priority=1 order by stamp desc,id limit 2)
  ),
  details as (select id from page union select id from candidates),
  cards as (
    select q.id,
      (case
        when d.id is not null then q.meta
        else q.meta - 'examSummary' - 'feedback' - 'sentence'
      end) || jsonb_build_object(
        'id',q.id,'rawSubmissionId',q.source,'skill',q.skill,'reviewState',q.state,'track',q.track,
        'studentId',q.student_id,'studentName',q.name,'isDemoStudent',q.test,'isTestStudent',q.test,
        'classNames',q.class_names,'classIds',q.class_ids,'submittedAt',q.stamp,'title',q.title
      ) || case
        when d.id is null then '{}'::jsonb
        when q.skill='reading' then jsonb_build_object('readingSubmission',
          (select to_jsonb(r) from public.reading_submissions r where r.id=q.source limit 1))
        when q.skill='error_redo' then jsonb_build_object('errorRedoRecord',
          (select to_jsonb(t) from public.error_redo_tasks t where t.id=q.source limit 1))
        when q.skill='listening_redo' then jsonb_build_object('listeningRedoRecord', jsonb_build_object(
          'task',(select to_jsonb(t) from public.listening_redo_tasks t where t.id=(q.meta->>'taskId')::uuid limit 1),
          'submission',(select to_jsonb(s) from public.listening_redo_submissions s
            where s.id=q.source and s.redo_task_id=(q.meta->>'taskId')::uuid limit 1)))
        else '{}'::jsonb end as item
    from queue q left join details d on q.id=d.id
    where d.id is not null or (q.pending and not q.test and (not compact or q.student_id::text = bell_student))
  )
  select jsonb_build_object(
    'supportsSearch', true,
    'compact', compact,
    'receipts',coalesce((select jsonb_agg(f order by f.sent_at desc,f.id)
      from public.student_feedback_notifications f where f.id in
      (select s.receipt_id from student_scope s join details d using(id))),'[]'::jsonb),
    'followups',coalesce((select jsonb_agg(f order by f.sent_at desc,f.id)
      from public.student_feedback_notifications f join pupils p on p.id=f.student_id
      where f.student_reaction='has_question' and f.teacher_seen_followup_at is null),'[]'::jsonb),
    'items',coalesce((select jsonb_agg(item) from cards),'[]'::jsonb),
    'pageIds',coalesce((select jsonb_agg(id order by ord) from page),'[]'::jsonb),
    'nextIds',coalesce((select jsonb_agg(id order by priority,stamp desc,id) from candidates),'[]'::jsonb),
    'globalPending',(select count(*) from real_pending),
    'globalTotal',(select count(*) from real_pending)+(select count(*) from issues),
    'globalReading',(select count(*) from real_pending where skill='reading'),
    'byStudent',coalesce((select jsonb_object_agg(student_id,n) from totals),'{}'::jsonb),
    'groups',coalesce((select jsonb_agg(jsonb_build_object('studentId',student_id,'studentName',name,
      'classLabel',array_to_string(class_names,', '),'pendingCount',n,'ids',ids) order by n desc,name,student_id)
      from groups_by_student),'[]'::jsonb),
    'hiddenTests',(select count(*) from queue where in_scope and test),
    'outside',(select count(*) from queue where not in_scope and pending and (show_tests or not test)),
    'sampleNames',array(select distinct name from queue where not in_scope and pending
      and (show_tests or not test) order by name limit 3),
    'hasStudent',exists(select from visible where student_id::text = nullif(safe_filters->>'studentId', '')),
    'badges',coalesce((select jsonb_object_agg(skill,jsonb_build_object('total',total,'pending',pending,'hasManual',manual)) from badges),'{}'::jsonb),
    'unseenCount',(select count(*) from student_scope where unseen),
    'digest',coalesce((select jsonb_agg(jsonb_build_object('studentId',student_id,'studentName',name,
      'isTestStudent',test,'skills',skills) order by total desc,name,student_id) from digest),'[]'::jsonb),
    'counts',(select jsonb_build_object('all', count(*),'needs_action', count(*) filter(where pending),
      'needs_manual_grading', count(*) filter(where priority=1),
      'needs_homework_review', count(*) filter(where priority=2),
      'partially_graded', count(*) filter(where pending and is_partial),
      'waiting_student_redo', count(*) filter(where priority=3),
      'reviewed_completed', count(*) filter(where priority=4)) from scoped)
  ));
end;
$$;

revoke all on function public.teacher_grading_queue(jsonb) from public, anon;
grant execute on function public.teacher_grading_queue(jsonb) to authenticated;

notify pgrst, 'reload schema';

-- Matrix needs recipient and completion metadata only, never video answers.
create or replace function public.teacher_video_matrix()
returns jsonb language sql stable security definer set search_path = pg_catalog, public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'class_id', a.class_id, 'title', a.title, 'created_at', a.created_at,
    'progress', coalesce((select jsonb_object_agg(v.student_id,
      v.reviewed_at is not null or nullif(btrim(v.feedback),'') is not null or g.confirmed_at is not null)
      from public.video_response_submissions v
      left join video_worksheet_internal.submission_grades g on g.submission_id=v.id
      join public.students s on s.id=v.student_id and s.teacher_id=a.teacher_id
      where v.assignment_id=a.id), '{}'::jsonb)
  ) order by a.created_at desc, a.id), '[]'::jsonb)
  from public.video_response_assignments a
  join public.classes c on c.id=a.class_id and c.teacher_id=a.teacher_id and not c.is_archived
  where a.teacher_id=auth.uid() and a.status='published';
$$;
revoke all on function public.teacher_video_matrix() from public, anon;
grant execute on function public.teacher_video_matrix() to authenticated;
