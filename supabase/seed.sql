-- ============================================================================
-- TOEIC 1-1 CBT Coach — Seed Data Helper cho Supabase
-- Sau khi tạo tài khoản giáo viên trong Supabase Auth và chạy schema.sql,
-- lấy UUID của giáo viên trong Authentication -> Users rồi chạy:
--   select public.seed_toeic_demo('<TEACHER_UUID>');
-- ============================================================================

create or replace function public.seed_toeic_demo(p_teacher_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stu_id uuid;
  v_asg1_id uuid;
  v_q1 uuid;
  v_q2 uuid;
  v_q3 uuid;
  v_q4 uuid;
  v_q5 uuid;
  v_q6 uuid;
  v_sub_id uuid;
begin
  insert into public.students (teacher_id, name, pin_code, current_listening, current_reading, target_score)
  values (p_teacher_id, 'Minh Khôi', '4601', 325, 190, 600)
  returning id into v_stu_id;

  insert into public.score_checkpoints (teacher_id, student_id, label, listening, reading, recorded_at, note)
  values
    (p_teacher_id, v_stu_id, 'Đầu vào (Diagnostic)', 300, 160, '2026-11-10', 'Đầu vào 460 — yếu Part 5 tách cụm và thiếu giờ Part 7.'),
    (p_teacher_id, v_stu_id, 'Checkpoint Tuần 3', 325, 190, '2026-11-28', 'Tổng 515 (+55) — Listening tăng +25, Reading tăng +30.');

  insert into public.assignments (teacher_id, student_id, code, title, type, time_limit_minutes, show_result_immediately)
  values (p_teacher_id, v_stu_id, 'HW-460', 'Micro-Homework #1 — Bẫy Part 2, Part 5 & Part 7', 'micro_homework', 15, true)
  returning id into v_asg1_id;

  insert into public.questions (assignment_id, order_index, part, source_label, audio_url, question_text, options, correct_option, explanation)
  values (
    v_asg1_id, 1, 2, 'ETS 2022 – Test 1 – Q15',
    'tts://Where did you put the revised budget proposal? ... A: We need to propose a new schedule. ... B: On Mister Hendersons desk this morning. ... C: Yes, the budget was approved.',
    '[Listening Part 2] Nghe câu hỏi và 3 phương án phản hồi (A/B/C), chọn đáp án đúng:',
    '{"A":"We need to propose a new schedule.","B":"On Mr. Henderson''s desk this morning.","C":"Yes, the budget was approved.","D":"(Part 2 không có phương án D)"}'::jsonb,
    'B', 'Câu hỏi Wh-question Where loại ngay Yes/No (C) và bẫy lặp từ.'
  ) returning id into v_q1;

  insert into public.questions (assignment_id, order_index, part, source_label, question_text, options, correct_option, explanation)
  values (
    v_asg1_id, 2, 5, 'ETS 2022 – Test 1 – Q107',
    'The marketing director, along with two regional managers, _____ expected to present the quarterly forecast tomorrow morning.',
    '{"A":"are","B":"is","C":"were","D":"be"}'::jsonb,
    'B', 'Gạch cụm nhiễu along with two regional managers -> chủ ngữ số ít The marketing director -> is.'
  ) returning id into v_q2;

  insert into public.questions (assignment_id, order_index, part, source_label, question_text, options, correct_option, explanation)
  values (
    v_asg1_id, 3, 5, 'ETS 2022 – Test 1 – Q114',
    'Ms. Sato is looking forward to _____ the updated architectural blueprints at next week''s board meeting.',
    '{"A":"review","B":"reviewing","C":"reviewed","D":"reviewable"}'::jsonb,
    'B', 'Cụm look forward to + V-ing.'
  ) returning id into v_q3;

  insert into public.questions (assignment_id, order_index, part, source_label, question_text, options, correct_option, explanation)
  values (
    v_asg1_id, 4, 5, 'ETS 2022 – Test 2 – Q118',
    'To _____ the concerns raised by commuters, the transit authority will add three express buses during peak hours.',
    '{"A":"address","B":"deliver","C":"locate","D":"enroll"}'::jsonb,
    'A', 'Từ đa nghĩa TOEIC: address concerns = giải quyết mối lo ngại.'
  ) returning id into v_q4;

  insert into public.questions (assignment_id, order_index, part, source_label, passage_text, question_text, options, correct_option, explanation, evidence_sentence)
  values (
    v_asg1_id, 5, 6, 'ETS 2022 – Test 2 – Q136',
    'Due to rising paper and distribution expenses, our annual print subscription rate will increase by 8 percent starting January 1. [136] _____. However, subscribers who switch to our digital-only edition before December 15 will continue to pay the current rate.',
    'Which sentence best fits blank [136]?',
    '{"A":"Our editorial team won three national journalism awards last year.","B":"This adjustment will allow us to maintain the quality of our publications.","C":"Back issues are available for purchase at local bookstores.","D":"Please cancel your membership immediately if you disagree."}'::jsonb,
    'B', 'This adjustment nối trực tiếp với việc tăng giá 8% ở câu trước.',
    'our annual print subscription rate will increase by 8 percent starting January 1.'
  ) returning id into v_q5;

  insert into public.questions (assignment_id, order_index, part, source_label, passage_text, question_text, options, correct_option, explanation, evidence_sentence)
  values (
    v_asg1_id, 6, 7, 'ETS 2022 – Test 1 – Q158',
    'NOTICE TO ALL OAKRIDGE OFFICE PARK TENANTS: Please display your building access badge on your dashboard when entering the overflow lot.',
    'What are tenants instructed to do while repairs are taking place?',
    '{"A":"Work remotely from October 12 to October 16","B":"Park exclusively on Level B2","C":"Place an identification card inside their windshield","D":"Reserve a shuttle seat online in advance"}'::jsonb,
    'C', 'display your building access badge on your dashboard = place an identification card inside their windshield.',
    'Please display your building access badge on your dashboard when entering the overflow lot.'
  ) returning id into v_q6;

  insert into public.submissions (assignment_id, student_id, total_seconds, score_correct, score_total, tab_switch_count, time_log_by_part, status)
  values (
    v_asg1_id, v_stu_id, 1000, 3, 6, 2,
    '{"part2":75,"part5":900,"part6":540,"part7_single":1620,"part7_double":720,"part7_triple":0}'::jsonb,
    'submitted'
  ) returning id into v_sub_id;

  insert into public.submission_answers (submission_id, question_id, selected_option, initial_option, is_correct, is_lucky_guess, time_spent_seconds, answer_change_count, audio_replay_count)
  values
    (v_sub_id, v_q1, 'C', 'C', false, false, 22, 0, 2),
    (v_sub_id, v_q2, 'A', 'B', false, false, 46, 1, 0),
    (v_sub_id, v_q3, 'B', 'B', true, false, 19, 0, 0),
    (v_sub_id, v_q4, 'A', 'A', true, true, 4, 0, 0),
    (v_sub_id, v_q5, 'B', 'B', true, false, 58, 0, 0),
    (v_sub_id, v_q6, 'D', 'D', false, false, 95, 0, 0);

  return 'Seeded demo student, HW-460 assignment, and sample submission successfully.';
end;
$$;
