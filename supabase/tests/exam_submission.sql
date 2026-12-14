-- Disposable local Supabase only. Exercise the same RPC and role as the exam portal.
begin;

insert into auth.users(id) values ('39000000-0000-0000-0000-000000000001');
insert into public.teacher_pedagogy_settings(teacher_id, mastery_streak_threshold)
  values ('39000000-0000-0000-0000-000000000001', 4);
insert into public.students(id,teacher_id,name,pin_code,is_test_student)
  values ('39000000-0000-0000-0000-000000000002','39000000-0000-0000-0000-000000000001','Test exam','390012',true);
insert into public.assignments(id,teacher_id,title,code,type,status,show_result_immediately)
  values ('39000000-0000-0000-0000-000000000003','39000000-0000-0000-0000-000000000001',
    'Exam integrity','EXAM39','mini_test','published',true);
insert into public.questions(id, assignment_id, order_index, part, question_text, options, correct_option,
  question_format, accepted_answers, target_tags, audio_url, group_id)
select ('39000000-0000-0000-0000-00000000001'||n)::uuid,'39000000-0000-0000-0000-000000000003',
  n, case when n=1 then 2 else 5 end, 'Fixture '||n, '{"A":"First","B":"Second"}'::jsonb, 'A',
  case n when 5 then 'short_answer' when 6 then 'mcq_multi' else 'mcq_single' end,
  case n when 5 then '["meeting"]'::jsonb when 6 then '["A","B"]'::jsonb else '[]'::jsonb end,
  array['fixture_skill'],case when n=1 then 'fixture.mp3' end, case when n=1 then 'group-one' end
from generate_series(1,6) n;

set local role anon;
do $$
declare
  answers jsonb := '[
    {"question_id":"39000000-0000-0000-0000-000000000011","selected_option":"B","time_spent_seconds":12},
    {"question_id":"39000000-0000-0000-0000-000000000012","selected_option":"A","is_lucky_guess":true},
    {"question_id":"39000000-0000-0000-0000-000000000013","selected_option":"A"},
    {"question_id":"39000000-0000-0000-0000-000000000015","text_answer":"meeting"},
    {"question_id":"39000000-0000-0000-0000-000000000016","multi_selected_options":["B","A"]}
  ]';
  attempt uuid := gen_random_uuid();
  result jsonb;
  replay jsonb;
begin
  result := public.submit_student_exam('EXAM39','390012', p_answers=>answers, p_client_attempt_id=>attempt);
  if (result @> '{"score_correct":4,"score_total":6,"idempotent_replay":false}') is not true
      or jsonb_array_length(result->'review_items') is distinct from 6 then
    raise exception 'Unexpected score or review count %',result - 'review_items';
  end if;
  replay := public.submit_student_exam('EXAM39','390012', p_answers=>answers, p_client_attempt_id=>attempt);
  if (replay @> '{"score_correct":4,"score_total":6,"idempotent_replay":true}') is not true
      or replay->>'submission_id' is distinct from result->>'submission_id' then
    raise exception 'Retry did not return original result';
  end if;
end $$;
reset role;

do $$
declare
  student constant uuid := '39000000-0000-0000-0000-000000000002';
begin
  if (select count(*) from public.submissions where student_id=student) <> 1
     or (select count(*) from public.submission_answers sa join public.submissions s
           on s.id=sa.submission_id where s.student_id=student) <> 6
     or (select count(*) from public.student_tag_attempts where student_id=student) <> 6 then
    raise exception 'Missing or duplicated submission, answers or tag attempts';
  end if;
  if (select count(*) from public.error_bank where student_id=student) <> 3
     or exists (select from public.error_bank where student_id=student and
       (wrong_count<>1 or mastery_threshold<>4 or assignment_id is distinct from '39000000-0000-0000-0000-000000000003'::uuid
        or unlock_review_at is distinct from now()+interval '24 hours')) then
    raise exception 'Expected exactly one error per wrong, lucky or unanswered question, with teacher settings';
  end if;
  if not exists (select from public.error_bank where student_id=student
        and question_id='39000000-0000-0000-0000-000000000011' and audio_url='fixture.mp3'
        and group_id='group-one' and last_time_spent_seconds=12 and last_selected_option='B'
        and auto_confidence=0.65 and primary_tag='p2_indirect_response')
    or not exists (select from public.error_bank where student_id=student
        and question_id='39000000-0000-0000-0000-000000000012' and last_is_lucky_guess and auto_tags ? 'beh_lucky_guess')
    or not exists (select from public.error_bank where student_id=student
        and question_id='39000000-0000-0000-0000-000000000014' and last_selected_option is null) then
    raise exception 'Wrong, lucky or omitted answer lost its metadata';
  end if;
end $$;

-- A new attempt must count once, preserve teacher feedback and reopen a
-- mastered error. The initial submission and retries both respect hidden keys.
update public.assignments set show_result_immediately=false where code='EXAM39';
-- The skill stays mastered on a repeat question, but this particular miss
-- still has to return to the review queue after tag mastery is recomputed.
update public.questions set target_tags=array['teacher_tag']
where id='39000000-0000-0000-0000-000000000011';
insert into public.student_tag_mastery(teacher_id, student_id, tag_id, status, mastered_at)
  values ('39000000-0000-0000-0000-000000000001','39000000-0000-0000-0000-000000000002',
          'teacher_tag','mastered',now()-interval '1 day');
update public.error_bank set status='mastered', mastered_at=now(), teacher_note='Keep this note',
  tag_verified=true, primary_tag='teacher_tag', error_tags=array['teacher_tag']
where question_id='39000000-0000-0000-0000-000000000011';
set local role anon;
do $$
declare
  attempt uuid := gen_random_uuid();
  result jsonb;
  replay jsonb;
begin
  result := public.submit_student_exam('EXAM39','390012',
    p_answers=>'[
      {"question_id":"39000000-0000-0000-0000-000000000011","selected_option":"C"},
      {"question_id":"39000000-0000-0000-0000-000000000012","selected_option":"A"},
      {"question_id":"39000000-0000-0000-0000-000000000013","selected_option":"A"},
      {"question_id":"39000000-0000-0000-0000-000000000014","selected_option":"A"},
      {"question_id":"39000000-0000-0000-0000-000000000015","text_answer":"meeting"},
      {"question_id":"39000000-0000-0000-0000-000000000016","multi_selected_options":["A","B"]}
    ]', p_auto_analysis=>'[{"question_id":"39000000-0000-0000-0000-000000000011",
       "error_tags":["auto_tag"],"primary_tag":"auto_tag","auto_confidence":0.80}]',
    p_client_attempt_id=>attempt);
  replay := public.submit_student_exam('EXAM39','390012',p_client_attempt_id=>attempt);
  if (result @> '{"score_correct":5,"idempotent_replay":false,"show_result_immediately":false}') is not true
    or (replay @> '{"score_correct":5,"idempotent_replay":true,"show_result_immediately":false}') is not true
    or result->'review_items' is distinct from '[]'::jsonb
    or replay->'review_items' is distinct from '[]'::jsonb then
    raise exception 'New exam attempt or hidden result replay incorrect';
  end if;
end $$;
reset role;

do $$
declare
  student constant uuid := '39000000-0000-0000-0000-000000000002';
  sub uuid;
begin
  if (select count(*) from public.submissions where student_id=student) <> 2
     or (select count(*) from public.student_tag_attempts where student_id=student) <> 12
     or (select count(*) from public.error_bank where student_id=student) <> 3
     or (select sum(wrong_count) from public.error_bank where student_id=student) <> 4
     or not exists (select from public.student_tag_mastery where student_id=student
       and tag_id='teacher_tag' and status='mastered')
     or not exists (select from public.error_bank where student_id=student
       and question_id='39000000-0000-0000-0000-000000000011' and wrong_count=2 and status='relapsed'
       and mastered_at is null and last_selected_option='C' and teacher_note='Keep this note'
       and primary_tag='teacher_tag' and error_tags=array['teacher_tag'] and auto_tags ? 'auto_tag'
       and auto_confidence=0.80) then
    raise exception 'New attempt corrupted history or replaced teacher tags';
  end if;

  -- Regrading and imports still reach the standalone trigger after the RPC returns.
  select id into strict sub from public.submissions where student_id=student and score_correct=5;
  update public.submission_answers set is_correct=false
    where submission_id=sub and question_id='39000000-0000-0000-0000-000000000013';
  update public.submission_answers set is_correct=false
    where submission_id=sub and question_id='39000000-0000-0000-0000-000000000013';
  -- Changing an already counted answer is not a new attempt.
  update public.submission_answers set selected_option='B'
    where submission_id=sub and question_id='39000000-0000-0000-0000-000000000013';
  update public.submission_answers set selected_option='A',is_correct=true,is_lucky_guess=true
    where submission_id=sub and question_id='39000000-0000-0000-0000-000000000013';
  if not exists (select from public.error_bank where student_id=student
    and question_id='39000000-0000-0000-0000-000000000013' and wrong_count=1
    and auto_confidence=0 and auto_tags='[]' and mastery_threshold=4
    and last_is_lucky_guess and last_selected_option='A') then
    raise exception 'Regrade failed or same submission answer counted twice';
  end if;
  insert into public.submissions(assignment_id,student_id)
    values ('39000000-0000-0000-0000-000000000003',student) returning id into sub;
  insert into public.submission_answers(submission_id,question_id,selected_option,is_correct,is_lucky_guess)
    values (sub,'39000000-0000-0000-0000-000000000013','A',true,true);
  if not exists (select from public.error_bank where student_id=student
    and question_id='39000000-0000-0000-0000-000000000013' and wrong_count=2 and last_is_lucky_guess) then
    raise exception 'Standalone import did not sync';
  end if;
end $$;
-- Older clients have no attempt ID. They must use the same counter as RPC
-- retries and imports, even when an answer previously given is now blank.
set local role anon;
select public.submit_student_exam('EXAM39','390012', p_answers=>'[]') ->> 'score_correct';
reset role;
do $$
begin
  if not exists (select from public.error_bank
    where student_id='39000000-0000-0000-0000-000000000002'
      and question_id='39000000-0000-0000-0000-000000000011'
      and wrong_count=3 and last_selected_option is null and teacher_note='Keep this note')
    or (select count(*) from public.error_bank
        where student_id='39000000-0000-0000-0000-000000000002') <> 6 then
    raise exception 'Submission without attempt ID lost or duplicated an omitted answer';
  end if;
end $$;
rollback;
