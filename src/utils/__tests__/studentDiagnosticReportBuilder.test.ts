import type {
  AssignmentRecord,
  ErrorBankRecord,
  QuestionRecord,
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingSubmissionRecord,
  StudentFeedbackNotificationRecord,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
} from '../../types';
import {
  buildStudentFiveLayerDiagnosticReport,
  stripUnrequestedCoachingText,
} from '../studentDiagnosticReportBuilder';

const assert: {
  ok: (cond: unknown, msg?: string) => void;
  equal: <T>(actual: T, expected: T, msg?: string) => void;
} = {
  ok(cond: unknown, msg = 'Assertion failed') {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string) {
    if (actual !== expected) {
      throw new Error(msg ?? `Expected ${String(expected)}, got ${String(actual)}`);
    }
  },
};

console.log('Running studentDiagnosticReportBuilder.test.ts...');

// ============================================================================
// TEST 1: Anti-coaching guard strips advice/recommendations cleanly
// ============================================================================
{
  const noisy = [
    '# BÁO CÁO',
    '- Điểm: 8/10',
    '- Khuyến nghị: Em nên làm thêm Part 5 mỗi ngày.',
    '- Đề xuất lộ trình: Tập trung vào ngữ pháp.',
    '- Mẹo làm bài: Gạch chân danh từ chính.',
    '- Cách khắc phục: Ôn lại thì quá khứ.',
    '- Lộ trình gợi ý: Tuần 1 làm 20 câu.',
    '- Nhãn gốc: Mẹo nhìn 1 từ trước–sau (bỏ qua khung S–V–O)',
  ].join('\n');

  const cleaned = stripUnrequestedCoachingText(noisy);
  assert.ok(!/khuyến nghị/i.test(cleaned), 'Must strip Khuyến nghị');
  assert.ok(!/đề xuất/i.test(cleaned), 'Must strip Đề xuất');
  assert.ok(!/mẹo làm bài/i.test(cleaned), 'Must strip Mẹo làm bài');
  assert.ok(!/cách khắc phục/i.test(cleaned), 'Must strip Cách khắc phục');
  assert.ok(!/lộ trình gợi ý/i.test(cleaned), 'Must strip Lộ trình gợi ý');
  assert.ok(
    cleaned.includes('Mẹo nhìn 1 từ trước–sau (bỏ qua khung S–V–O)'),
    'Must preserve legitimate error taxonomy label'
  );
  console.log('✓ Test 1 passed: stripUnrequestedCoachingText');
}

// ============================================================================
// TEST 2: Full 5-layer report + strict isolation + scope & detail toggles
// ============================================================================
{
  const targetStu: StudentRecord = {
    id: 'stu-huy',
    name: 'Huy',
    pin_code: '1234',
    target_score: 650,
    current_listening: 320,
    current_reading: 260,
    created_at: '2026-10-01T00:00:00.000Z',
  };
  const otherStu: StudentRecord = {
    id: 'stu-other',
    name: 'Other Student',
    pin_code: '9999',
    target_score: 500,
    current_listening: 200,
    current_reading: 200,
    created_at: '2026-10-01T00:00:00.000Z',
  };
  const demoStu: StudentRecord = {
    id: 'stu-demo',
    name: 'Demo',
    pin_code: '0000',
    target_score: 600,
    current_listening: 300,
    current_reading: 300,
    is_demo_account: true,
    created_at: '2026-10-01T00:00:00.000Z',
  };

  const assignments: AssignmentRecord[] = [
    {
      id: 'asg-1',
      code: 'A1',
      title: 'Mini Test 1',
      type: 'mini_test',
      status: 'published',
      student_id: targetStu.id,
      time_limit_minutes: 15,
      show_result_immediately: true,
      created_at: '2026-11-01T08:00:00.000Z',
    },
    {
      id: 'asg-2',
      code: 'A2',
      title: 'Mini Test 2',
      type: 'mini_test',
      status: 'published',
      student_id: targetStu.id,
      time_limit_minutes: 15,
      show_result_immediately: true,
      created_at: '2026-11-02T08:00:00.000Z',
    },
    {
      id: 'asg-other',
      code: 'AO',
      title: 'Other Student Assignment',
      type: 'mini_test',
      status: 'published',
      student_id: otherStu.id,
      time_limit_minutes: 15,
      show_result_immediately: true,
      created_at: '2026-11-03T08:00:00.000Z',
    },
  ];

  const questions: QuestionRecord[] = [
    {
      id: 'q-p2',
      assignment_id: 'asg-1',
      order_index: 1,
      part: 2,
      source_label: 'ETS T1 Q7',
      question_text: 'Where is the meeting room?',
      options: { A: 'Room 202', B: 'Tomorrow morning', C: 'Yes, I met him', D: '' },
      correct_option: 'A',
      explanation: '',
    },
    {
      id: 'q-p5',
      assignment_id: 'asg-1',
      order_index: 2,
      part: 5,
      source_label: 'ETS T1 Q101',
      question_text: 'Please review the _____ carefully.',
      options: { A: 'inform', B: 'information', C: 'informative', D: 'informatively' },
      correct_option: 'B',
      explanation: '',
    },
    {
      id: 'q-p7',
      assignment_id: 'asg-1',
      order_index: 3,
      part: 7,
      source_label: 'ETS T1 Q150',
      question_text: 'What is NOT mentioned?',
      options: { A: 'A', B: 'B', C: 'C', D: 'D' },
      correct_option: 'C',
      explanation: '',
    },
  ];

  const submissions: SubmissionRecord[] = [
    {
      id: 'sub-h1',
      assignment_id: 'asg-1',
      student_id: targetStu.id,
      started_at: '2026-11-01T09:00:00.000Z',
      submitted_at: '2026-11-01T09:10:00.000Z',
      total_seconds: 120,
      score_correct: 1,
      score_total: 3,
      tab_switch_count: 0,
      time_log_by_part: {},
      status: 'submitted',
    },
    {
      id: 'sub-other',
      assignment_id: 'asg-other',
      student_id: otherStu.id,
      started_at: '2026-11-03T09:00:00.000Z',
      submitted_at: '2026-11-03T09:10:00.000Z',
      total_seconds: 999,
      score_correct: 0,
      score_total: 5,
      tab_switch_count: 0,
      time_log_by_part: {},
      status: 'submitted',
    },
  ];

  const submissionAnswers: SubmissionAnswerRecord[] = [
    {
      id: 'sa-1',
      submission_id: 'sub-h1',
      question_id: 'q-p2',
      selected_option: 'B',
      initial_option: 'B',
      is_correct: false,
      is_lucky_guess: false,
      time_spent_seconds: 10,
      answer_change_count: 0,
      audio_replay_count: 1,
    },
    {
      id: 'sa-2',
      submission_id: 'sub-h1',
      question_id: 'q-p5',
      selected_option: 'C',
      initial_option: 'C',
      is_correct: false,
      is_lucky_guess: false,
      time_spent_seconds: 26,
      answer_change_count: 0,
      audio_replay_count: 0,
    },
    {
      id: 'sa-3',
      submission_id: 'sub-h1',
      question_id: 'q-p7',
      selected_option: 'C',
      initial_option: 'C',
      is_correct: true,
      is_lucky_guess: false,
      time_spent_seconds: 40,
      answer_change_count: 0,
      audio_replay_count: 0,
    },
  ];

  const errorBank: ErrorBankRecord[] = [
    {
      id: 'eb-h1',
      student_id: targetStu.id,
      question_id: 'q-p2',
      source_label: 'ETS T1 Q7',
      part: 2,
      question_text: 'Where is the meeting room?',
      options: { A: 'Room 202', B: 'Tomorrow morning', C: 'Yes, I met him', D: '' },
      correct_option: 'A',
      selected_option: 'B',
      explanation: '',
      error_tags: ['p2_wh_misheard'],
      primary_tag: 'p2_wh_misheard',
      wrong_count: 2,
      teacher_note: 'Khuyến nghị: Nghe lại câu hỏi Where.',
      status: 'new',
      consecutive_correct_count: 0,
      visual_chunks: [],
      created_at: '2026-11-01T09:10:00.000Z',
    },
    {
      id: 'eb-h2',
      student_id: targetStu.id,
      question_id: 'q-p5',
      source_label: 'ETS T1 Q101',
      part: 5,
      question_text: 'Please review the _____ carefully.',
      options: { A: 'inform', B: 'information', C: 'informative', D: 'informatively' },
      correct_option: 'B',
      selected_option: 'C',
      explanation: '',
      error_tags: ['p56_word_form'],
      primary_tag: 'p56_word_form',
      wrong_count: 1,
      teacher_note: 'Đề xuất: Làm thêm bài từ loại.',
      status: 'resolved',
      consecutive_correct_count: 1,
      visual_chunks: [],
      created_at: '2026-11-01T09:10:00.000Z',
    },
    {
      id: 'eb-h3',
      student_id: targetStu.id,
      question_id: 'q-p7',
      source_label: 'ETS T1 Q150',
      part: 7,
      question_text: 'What is NOT mentioned?',
      options: { A: 'A', B: 'B', C: 'C', D: 'D' },
      correct_option: 'C',
      selected_option: 'A',
      explanation: '',
      error_tags: ['p7_not_true_question'],
      primary_tag: 'p7_not_true_question',
      wrong_count: 1,
      teacher_note: '',
      status: 'mastered',
      consecutive_correct_count: 2,
      visual_chunks: [],
      created_at: '2026-10-20T09:10:00.000Z',
    },
    {
      id: 'eb-other',
      student_id: otherStu.id,
      question_id: 'q-other',
      source_label: 'LEAKED_OTHER_STUDENT',
      part: 6,
      question_text: 'Leaked content from other student',
      options: { A: 'A', B: 'B', C: 'C', D: 'D' },
      correct_option: 'A',
      selected_option: 'D',
      explanation: '',
      error_tags: ['p6_sentence_insert'],
      primary_tag: 'p6_sentence_insert',
      wrong_count: 5,
      teacher_note: 'Should never appear for Huy',
      status: 'new',
      consecutive_correct_count: 0,
      visual_chunks: [],
      created_at: '2026-11-03T09:10:00.000Z',
    },
    {
      id: 'eb-demo',
      student_id: demoStu.id,
      question_id: 'q-demo',
      source_label: 'LEAKED_DEMO_STUDENT',
      part: 1,
      question_text: 'Leaked content from demo',
      options: { A: 'A', B: 'B', C: 'C', D: 'D' },
      correct_option: 'A',
      selected_option: 'D',
      explanation: '',
      error_tags: ['p1_wrong_action_gesture'],
      primary_tag: 'p1_wrong_action_gesture',
      wrong_count: 4,
      teacher_note: '',
      status: 'new',
      consecutive_correct_count: 0,
      visual_chunks: [],
      created_at: '2026-11-03T09:10:00.000Z',
    },
  ];

  const feedbackNotifications: StudentFeedbackNotificationRecord[] = [
    {
      id: 'fn-1',
      student_id: targetStu.id,
      module_type: 'reading',
      source_id: 'rs-1',
      title: 'Nhận xét chương 1',
      summary_preview: 'Chưa dùng đúng thì quá khứ.',
      requires_redo: false,
      sent_at: '2026-11-01T12:00:00.000Z',
      seen_at: '2026-11-01T13:00:00.000Z',
      acknowledged_at: '2026-11-01T13:05:00.000Z',
      student_reaction: 'understood',
    },
    {
      id: 'fn-other',
      student_id: otherStu.id,
      module_type: 'writing',
      source_id: 'ws-other',
      title: 'LEAKED_RECEIPT_OTHER',
      summary_preview: 'Leaked',
      requires_redo: false,
      sent_at: '2026-11-01T12:00:00.000Z',
    },
  ];

  const readingBooks: ReadingBookRecord[] = [
    {
      id: 'bk-1',
      title: 'Ellis Island',
      level: 'B1',
      description: 'Test book',
      cover_url: null,
      status: 'published',
      assigned_student_ids: [targetStu.id],
      created_at: '2026-10-15T00:00:00.000Z',
    },
  ];
  const readingSections: ReadingSectionRecord[] = [
    {
      id: 'sec-1',
      book_id: 'bk-1',
      category: 'chapter_check',
      title: 'Chapter 1',
      sort_order: 1,
      is_unlocked: true,
    },
    {
      id: 'sec-2',
      book_id: 'bk-1',
      category: 'chapter_check',
      title: 'Chapter 2',
      sort_order: 2,
      is_unlocked: true,
    },
  ];
  const readingSubmissions: ReadingSubmissionRecord[] = [
    {
      id: 'rsub-1',
      student_id: targetStu.id,
      book_id: 'bk-1',
      section_id: 'sec-1',
      answers: {},
      status: 'reviewed',
      auto_score: 4,
      auto_total: 5,
      time_spent_seconds: 90,
      teacher_feedback: null,
      teacher_item_notes: {},
      submitted_at: '2026-11-01T10:00:00.000Z',
      reviewed_at: '2026-11-02T00:00:00.000Z',
      updated_at: '2026-11-02T00:00:00.000Z',
    },
  ];

  const res = buildStudentFiveLayerDiagnosticReport(
    targetStu,
    {
      allStudents: [targetStu, otherStu, demoStu],
      errorBank,
      assignments,
      questions,
      submissions,
      submissionAnswers,
      feedbackNotifications,
      readingBooks,
      readingSections,
      readingSubmissions,
    },
    { includeQuestionDetails: true, scope: 'all_pending' }
  );

  // Kiểm tra 5 lớp có đủ dữ liệu
  assert.equal(res.reportPayload.meta.filteredErrorCount, 2); // eb-h1 & eb-h2 (bỏ eb-h3 mastered và other/demo)
  assert.equal(res.reportPayload.layer1Distribution.bySkill.length, 2);
  assert.equal(res.reportPayload.layer2Mechanisms.questionDetails.length, 2);
  assert.equal(res.reportPayload.layer3MasteryAndRecurrence.totalTracked, 3);
  assert.equal(res.reportPayload.layer3MasteryAndRecurrence.pendingCount, 2);
  assert.equal(res.reportPayload.layer3MasteryAndRecurrence.masteredCount, 1);
  assert.equal(res.reportPayload.layer3MasteryAndRecurrence.resolvedCount, 1);
  assert.equal(res.reportPayload.layer3MasteryAndRecurrence.recurrentCount, 1);
  assert.equal(res.reportPayload.layer4PaceAndTrend.assignedCount, 2);
  assert.equal(res.reportPayload.layer4PaceAndTrend.completedAssignedCount, 1);
  assert.equal(res.reportPayload.layer4PaceAndTrend.completionRatePct, 50);
  assert.equal(res.reportPayload.layer5ReceiptsAndReading.feedbackReceipts?.totalSent, 1);
  assert.equal(
    res.reportPayload.layer5ReceiptsAndReading.extensiveReading?.books[0].completedSectionsCount,
    1
  );

  // Cô lập dữ liệu: không rò rỉ học sinh khác / demo
  assert.ok(!res.formattedText.includes('LEAKED_OTHER_STUDENT'));
  assert.ok(!res.formattedText.includes('LEAKED_DEMO_STUDENT'));
  assert.ok(!res.formattedText.includes('LEAKED_RECEIPT_OTHER'));

  // Chốt chặn không thêm thắt lời khuyên / đề xuất
  assert.ok(!/khuyến nghị|đề xuất|nên tập trung|cách khắc phục|mẹo làm bài|lộ trình gợi ý/i.test(res.formattedText));

  // Phạm vi unmastered_only loại bỏ eb-h2 (resolved) và chỉ giữ eb-h1 (new)
  const unmastered = buildStudentFiveLayerDiagnosticReport(
    targetStu,
    { allStudents: [targetStu, otherStu, demoStu], errorBank, assignments, questions, submissions, submissionAnswers },
    { includeQuestionDetails: false, scope: 'unmastered_only' }
  );
  assert.equal(unmastered.reportPayload.meta.filteredErrorCount, 1);
  assert.equal(unmastered.reportPayload.layer2Mechanisms.questionDetails.length, 0);

  // Kiểm tra không bịa số khi thiếu dữ liệu thời gian/đọc sách
  assert.equal(unmastered.reportPayload.layer5ReceiptsAndReading.extensiveReading, null);
  console.log('✓ Test 2 passed: 5 layers, student isolation, toggles & anti-coaching verified');
}

console.log('ALL studentDiagnosticReportBuilder TESTS PASSED!');
