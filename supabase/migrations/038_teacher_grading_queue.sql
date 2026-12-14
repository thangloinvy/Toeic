-- Keep helper functions outside the PostgREST schema.
create schema if not exists teacher_queue;
grant usage on schema teacher_queue to authenticated;

-- Notes written by older clients may contain a JSON-encoded object.
create or replace function teacher_queue.note(value jsonb)
returns jsonb language sql immutable strict set search_path = pg_catalog as $$
  select case when jsonb_typeof(value) = 'string'
    and (value #>> '{}') is json object then (value #>> '{}')::jsonb else value end
$$;

-- Match the exercise-level rules in pendingGradingAuditor, including legacy
-- answers without matching activity metadata. An overall review does not
-- complete a partially marked set of open exercises.
create or replace function teacher_queue.reading_state(r public.reading_submissions, locally_reviewed boolean)
returns table(state text, first_missing text, partial boolean)
language sql stable security invoker set search_path = pg_catalog, public as $$
  with recursive
  answers as (
    select key, value from jsonb_each(case when jsonb_typeof(r.answers) = 'object'
      then r.answers else '{}' end) where left(key, 2) <> '__'
  ),
  leaves(id, value, object_field) as (
    select key, value, false from answers
    union all
    select l.id, child.val, child.field
    from leaves l
    cross join lateral (
      select v as val, false as field
      from jsonb_array_elements(case when jsonb_typeof(l.value) = 'array' then l.value else '[]' end) v
      union all
      select value, true from jsonb_each(case when jsonb_typeof(l.value) = 'object'
        then l.value else '{}' end)
      where key <> 'checked' or value = 'true'
    ) child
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
    from jsonb_each(case when jsonb_typeof(r.teacher_item_notes) = 'object'
      then r.teacher_item_notes else '{}' end)
  ),
  parts as (
    select a.key, act.sort_order,
      coalesce(act.grading_mode in ('manual','teacher_review')
      or lower(act.activity_type) in ('writing','writing_project','short_answer','think_ahead',
        'research','open','open_ended','summary','reflection','discussion')
      or (e.typed and (coalesce(lower(act.activity_type),'') not in ('multi_select','multiple_choice',
        'true_false','fill_word_bank','ordering','matching','inline_choice','text_highlight')
        or (jsonb_typeof(a.value) = 'object' and a.value ?| array['responses','text']))), false) as is_open,
      coalesce((jsonb_typeof(r.teacher_item_notes -> a.key) = 'string' and r.teacher_item_notes ->> a.key ~ '\S')
        or r.teacher_item_notes ->> ('__graded_ex__' || a.key) = 'true'
        or r.manual_evaluations -> a.key ->> 'verdict' <> ''
        or exists (
          select 1 from notes n where starts_with(n.key, '__q__' || a.key || '__')
          and ((jsonb_typeof(val) = 'string' and val #>> '{}' <> '')
            or val ->> 'comment' ~ '\S' or val ->> 'corrected_sentence' ~ '\S'
            or val -> 'redo_required' = 'true'
            or exists (select from jsonb_array_elements_text(case when jsonb_typeof(val->'error_chips') = 'array'
               then val->'error_chips' else '[]' end) chip where chip ~ '\S'))
        ), false) as graded
    from answers a join evidence e on e.id = a.key and e.answered
    left join public.reading_activities act on act.section_id = r.section_id and act.id::text = a.key
  ),
  audit as (
    select count(*) as answered, count(*) filter (where is_open) as open_count,
      count(*) filter (where is_open and graded) as marked,
      (array_agg(key order by sort_order, key) filter (where is_open and not graded))[1] as missing,
      (array_agg(key order by sort_order, key) filter (where is_open))[1] as first_open,
      coalesce(teacher_queue.note(r.teacher_item_notes->'__meta_workflow')->'redo_required' = 'true',false) as redo
    from parts
  )
  select case
    when r.status = 'in_progress' and answered = 0 then null
    when r.status = 'reviewed' and redo then 'waiting_student_redo'
    when missing is not null or (r.status = 'submitted' and
      (r.grading_status = 'pending_review' or (redo and open_count > 0))) then 'needs_manual_grading'
    when open_count = 0 and answered > 0 and r.status <> 'reviewed'
      and r.grading_status is distinct from 'teacher_graded' and r.teacher_reviewed_at is null
      and not locally_reviewed and coalesce(r.teacher_item_notes->>'__section_reviewed_at','') = ''
      and coalesce(r.teacher_feedback,'') !~ '\S' then 'needs_homework_review'
    else 'reviewed_completed' end,
    coalesce(missing, case when redo then first_open end),
    missing is not null and (marked > 0 or r.status = 'reviewed' or coalesce(r.teacher_feedback,'') ~ '\S')
  from audit
$$;

revoke all on function teacher_queue.note(jsonb), teacher_queue.reading_state(public.reading_submissions, boolean) from public, anon;
grant execute on function teacher_queue.note(jsonb), teacher_queue.reading_state(public.reading_submissions, boolean) to authenticated;

create index if not exists queue_open_answers on public.submission_answers (submission_id, question_id)
  where text_answer ~ '\S';
create index if not exists queue_feedback_latest on public.student_feedback_notifications
  (student_id, module_type, sent_at desc, id);

-- Both the global bell and the filtered inbox come from one MVCC snapshot.
-- RLS stays in effect. Client hints only affect the caller's displayed queue.
create or replace function public.teacher_grading_queue(p_filters jsonb)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog, public as $$
declare
  teacher uuid := auth.uid();
  reviewed jsonb := coalesce(p_filters->'reviewed', '[]');
  conflicts jsonb := coalesce(p_filters->'conflicts', '[]');
  track_filter text := coalesce(p_filters->>'track', 'all');
  class_filter text := coalesce(p_filters->>'classId', 'all');
  status_filter text := coalesce(p_filters->>'status', 'needs_action');
  skill_filter text := coalesce(p_filters->>'skill', 'all');
  show_tests boolean := coalesce((p_filters->>'showTests')::boolean,false);
  page_size constant integer := 15;
  requested_page integer := greatest(1,(p_filters->>'page')::integer);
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
            and (jsonb_typeof(q.accepted_answers) is distinct from 'array' or q.accepted_answers = '[]')
        ) then 'needs_manual_grading' else 'needs_homework_review' end,
      a.title, jsonb_build_object('examSubmissionId',s.id,'examRawStatus',s.status,'reviewModule','exam',
        'examSummary',jsonb_build_object('id',s.id,'assignment_id',s.assignment_id,'student_id',s.student_id,
          'status',s.status,'score_scale_type',s.score_scale_type,'scaled_score',s.scaled_score,
          'score_correct',s.score_correct,'score_total',s.score_total,'tab_switch_count',s.tab_switch_count,
          'teacher_reviewed_at',s.teacher_reviewed_at,'teacher_feedback',left(s.teacher_feedback,101),
          'redo_note',left(s.redo_note,101)))
    from public.submissions s join public.assignments a on a.id = s.assignment_id
    union all
    select 'reading', r.id, r.student_id, 'general', coalesce(r.submitted_at,r.updated_at), audit.state,
      concat(b.title,' · ',sec.title), jsonb_build_object('readingBookId',b.id,'readingBookTitle',b.title,
        'sectionId',sec.id,'firstUngradedActivityId',audit.first_missing,'partial',audit.partial,
        'reviewModule','reading','scoreLabel',concat(r.auto_score,'/',r.auto_total,' trắc nghiệm'))
    from public.reading_submissions r join public.reading_sections sec on sec.id=r.section_id
    join public.reading_books b on b.id=sec.book_id
    cross join lateral teacher_queue.reading_state(r, reviewed ? ('reading:'||r.id)) audit
    union all
    select 'writing', w.id, w.student_id, t.track, coalesce(w.draft2_submitted_at,w.draft1_submitted_at,w.updated_at),
      case when w.workflow_status = 'needs_redo' then 'waiting_student_redo'
        when w.workflow_status = 'submitted_pending' or
          (coalesce(w.draft1_submitted_at,w.draft2_submitted_at) is not null and w.graded_at is null)
          then 'needs_manual_grading' else 'reviewed_completed' end,
      t.title, jsonb_build_object('writingSubmissionId',w.id,'words',coalesce(w.draft2_word_count,w.draft1_word_count),
        'band',w.criteria_scores->'overall_band','risk',w.draft1_telemetry->>'ai_risk_level')
    from public.writing_submissions w join public.writing_tasks t on t.id=w.task_id
    where w.workflow_status <> 'not_started' or coalesce(w.draft1_submitted_at,w.draft2_submitted_at) is not null
      or w.draft1_word_count > 0 or w.draft1_text ~ '\S'
    union all
    select 'structure_clinic', s.id, s.student_id, t.track, coalesce(s.submitted_at,s.updated_at),
      case when s.workflow_status='needs_redo' then 'waiting_student_redo'
        when s.workflow_status='submitted_pending' or (s.submitted_at is not null and s.graded_at is null)
          then 'needs_manual_grading' else 'reviewed_completed' end,
      concat(t.target_structure,' (',t.title,')'), jsonb_build_object('clinicSubmissionId',s.id,
        'scoreLabel',concat(case when jsonb_typeof(s.student_sentences)='array' then jsonb_array_length(s.student_sentences) else 0 end,' câu tự viết · Chặng 2-3: ',s.guided_score_correct,'/',s.guided_score_total),
        'sentence',left(s.student_sentences->0->>'sentence',105),'paste',s.anti_cheat_telemetry->'blocked_paste_count')
    from public.structure_clinic_submissions s join public.structure_clinics t on t.id=s.clinic_id
    where s.workflow_status <> 'not_started' or s.submitted_at is not null or s.student_sentences->0 is not null
    union all
    select 'speaking', s.id, s.student_id, t.track, coalesce(s.latest_submitted_at,s.updated_at),
      case when s.workflow_status='needs_redo' then 'waiting_student_redo'
        when s.workflow_status='submitted_pending' or
          ((s.latest_submitted_at is not null or s.attempts->0 is not null) and s.graded_at is null)
          then 'needs_manual_grading' else 'reviewed_completed' end,
      t.title, jsonb_build_object('speakingSubmissionId',s.id,'band',s.rubric_scores->'overall_band',
        'match',s.rubric_scores->'shadowing_match_pct','feedback',left(s.teacher_overall_feedback,100))
    from public.speaking_submissions s join public.speaking_tasks t on t.id=s.task_id
    where s.workflow_status <> 'not_started' or s.latest_submitted_at is not null or s.attempts->0 is not null
    union all
    select 'listening_redo', coalesce(s.id,t.id), t.student_id, coalesce(t.track,'toeic'),
      coalesce(s.submitted_at,s.updated_at,t.completed_at,t.created_at),
      case when t.workflow_status <> 'completed' then 'waiting_student_redo'
        when s.teacher_reviewed_at is not null or reviewed ? ('listening_redo:'||s.id)
          or reviewed ? ('listening_redo:'||t.id) then 'reviewed_completed' else 'needs_homework_review' end,
      t.title, jsonb_build_object('taskId',t.id,'reviewModule','listening_redo',
        'scoreLabel',concat(coalesce(s.completed_count,0),'/',coalesce(s.total_count,jsonb_array_length(t.items)),' câu'))
    from public.listening_redo_tasks t left join public.listening_redo_submissions s
      on s.redo_task_id=t.id and s.student_id=t.student_id
    union all
    select 'error_redo', t.id, t.student_id, coalesce(t.track,'toeic'), coalesce(t.completed_at,t.created_at),
      case when t.workflow_status <> 'completed' then 'waiting_student_redo'
        when t.teacher_reviewed_at is not null or reviewed ? ('error_redo:'||t.id) then 'reviewed_completed'
        else 'needs_homework_review' end,
      t.title, jsonb_build_object('reviewModule','error_redo','scoreLabel',case when t.workflow_status='completed'
        then concat('Làm lại chọn lọc · Đúng ',coalesce(t.score_correct,0),'/',coalesce(nullif(t.score_total,0),jsonb_array_length(t.items)),' câu')
        else concat('Đang chờ HS làm (',jsonb_array_length(t.items),' câu)') end)
    from public.error_redo_tasks t
    union all
    select 'speed_reading', s.id, s.student_id, coalesce(t.track,'general'), s.created_at,
      case when s.teacher_reviewed_at is not null or reviewed ? ('speed_reading:'||s.id) then 'reviewed_completed'
        else 'needs_homework_review' end,
      coalesce(t.title,'Bài Đọc nhanh'),jsonb_build_object('reviewModule','speed_reading',
        'scoreLabel',concat(coalesce(s.wpm_score::text,'—'),' WPM · ',s.comprehension_pct,'% hiểu'),
        'warningLabel',case when s.is_suspicious_wpm then 'WPM >600 nghi đọc lướt' end)
    from public.speed_reading_attempts s left join public.speed_reading_tasks t on t.id=s.task_id
  ),
  queue as materialized (
    select r.*, p.name, p.test, p.class_names, p.class_ids, skill || '-' || source as id,
      (class_filter = 'all' or class_filter = any(p.class_ids))
        and (track_filter in ('all','speed_reading') or track in ('general',track_filter)) as in_scope,
      state in ('needs_manual_grading','needs_homework_review') as pending,
      case state when 'needs_manual_grading' then 1 when 'needs_homework_review' then 2
        when 'waiting_student_redo' then 3 else 4 end as priority
    from raw r join pupils p on p.id = r.student_id where state is not null
  ),
  real_pending as (select * from queue where pending and not test),
  issues as (select student_id from public.question_issue_reports where status='open'),
  groups_by_student as (
    select student_id, name, class_names, count(*) as n,
      jsonb_agg(id order by priority, stamp desc, id) as ids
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
    where p_filters->>'studentId' is null or v.student_id::text=p_filters->>'studentId'
  ),
  badges as (
    select coalesce(skill,'all') as skill, count(*) as total, count(*) filter (where pending) as pending,
      coalesce(bool_or(priority=1),false) as manual
    from student_scope group by grouping sets ((skill),())
  ),
  scoped as (
    select * from student_scope where (skill_filter='all' or skill=skill_filter)
      and (not coalesce((p_filters->>'unseen')::boolean,false) or unseen)
  ),
  digest as (
    select student_id, name, test, sum(n) as total, jsonb_object_agg(skill,n) as skills
    from (select student_id, name, test, skill, count(*) as n from scoped
      where pending group by student_id,name,test,skill) d
    group by student_id,name,test
  ),
  filtered as (
    select id, skill, priority, stamp, pending from scoped
    where status_filter='all' or state=status_filter or (status_filter='needs_action' and pending)
  ),
  page as (
    select * from filtered order by priority, stamp desc, id
    limit page_size offset least(requested_page-1,
      greatest(0,((select count(*) from filtered)-1)/page_size))*page_size
  ),
  -- Two candidates per grading flow keep "save and next" working across page boundaries.
  candidates as (
    (select * from filtered where skill='exam' and pending order by priority,stamp desc,id limit 2)
    union all
    (select * from filtered where skill='reading' and priority=1 order by stamp desc,id limit 2)
  ),
  details as (select id from page union select id from candidates),
  cards as (
    select q.id, q.meta || jsonb_build_object(
      'id',q.id,'rawSubmissionId',q.source,'skill',q.skill,'reviewState',q.state,'track',q.track,
      'studentId',q.student_id,'studentName',q.name,'isDemoStudent',q.test,'isTestStudent',q.test,
      'classNames',q.class_names,'classIds',q.class_ids,'submittedAt',q.stamp,'title',q.title
    ) || case
      when d.id is null then '{}'::jsonb
      when q.skill='reading' then jsonb_build_object('readingSubmission',
        (select to_jsonb(r) from public.reading_submissions r where r.id=q.source))
      when q.skill='error_redo' then jsonb_build_object('errorRedoRecord',
        (select to_jsonb(t) from public.error_redo_tasks t where t.id=q.source))
      when q.skill='listening_redo' then jsonb_build_object('listeningRedoRecord', jsonb_build_object(
        'task',(select to_jsonb(t) from public.listening_redo_tasks t where t.id=(q.meta->>'taskId')::uuid),
        'submission',(select to_jsonb(s) from public.listening_redo_submissions s
          where s.id=q.source and s.redo_task_id=(q.meta->>'taskId')::uuid)))
      else '{}'::jsonb end as item
    from queue q left join details d on q.id=d.id
    where d.id is not null or (q.pending and not q.test)
  )
  select jsonb_build_object(
    'receipts',coalesce((select jsonb_agg(f order by f.sent_at desc,f.id)
      from public.student_feedback_notifications f where f.id in
      (select s.receipt_id from student_scope s join details d using(id))),'[]'),
    'followups',coalesce((select jsonb_agg(f order by f.sent_at desc,f.id)
      from public.student_feedback_notifications f join pupils p on p.id=f.student_id
      where f.student_reaction='has_question' and f.teacher_seen_followup_at is null),'[]'),
    'items',coalesce((select jsonb_agg(item) from cards),'[]'),
    'pageIds',coalesce((select jsonb_agg(id order by priority,stamp desc,id) from page),'[]'),
    'nextIds',coalesce((select jsonb_agg(id order by priority,stamp desc,id) from candidates),'[]'),
    'globalPending',(select count(*) from real_pending),
    'globalTotal',(select count(*) from real_pending)+(select count(*) from issues),
    'globalReading',(select count(*) from real_pending where skill='reading'),
    'byStudent',coalesce((select jsonb_object_agg(student_id,n) from totals),'{}'),
    'groups',coalesce((select jsonb_agg(jsonb_build_object('studentId',student_id,'studentName',name,
      'classLabel',array_to_string(class_names,', '),'pendingCount',n,'ids',ids) order by n desc,name,student_id)
      from groups_by_student),'[]'),
    'hiddenTests',(select count(*) from queue where in_scope and test),
    'outside',(select count(*) from queue where not in_scope and pending and (show_tests or not test)),
    'sampleNames',array(select distinct name from queue where not in_scope and pending
      and (show_tests or not test) order by name limit 3),
    'hasStudent',exists(select from visible where student_id::text=p_filters->>'studentId'),
    'badges',(select jsonb_object_agg(skill,jsonb_build_object('total',total,'pending',pending,'hasManual',manual)) from badges),
    'unseenCount',(select count(*) from student_scope where unseen),
    'digest',coalesce((select jsonb_agg(jsonb_build_object('studentId',student_id,'studentName',name,
      'isTestStudent',test,'skills',skills) order by total desc,name,student_id) from digest),'[]'),
    'counts',(select jsonb_build_object('all', count(*),'needs_action', count(*) filter(where pending),
      'needs_manual_grading', count(*) filter(where priority=1),
      'needs_homework_review', count(*) filter(where priority=2),
      'waiting_student_redo', count(*) filter(where priority=3),
      'reviewed_completed', count(*) filter(where priority=4)) from scoped)
  ));
end;
$$;

revoke all on function public.teacher_grading_queue(jsonb) from public, anon;
grant execute on function public.teacher_grading_queue(jsonb) to authenticated;
notify pgrst, 'reload schema';
