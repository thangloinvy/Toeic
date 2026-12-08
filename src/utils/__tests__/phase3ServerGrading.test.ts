import {
  DEMO_ERROR_REDO_KEY,
  DEMO_SPEED_READING_TASKS,
  demoRecordErrorReviewAttempt,
  demoStartStudentExam,
  demoSubmitSpeedReadingAttempt,
  demoSubmitStudentErrorRedoTask,
  demoSubmitStudentExam,
  gradeSpeedReadingLocally,
  gradeTargetedRedoItemsLocally,
  loadDemoSnapshot,
  saveDemoSnapshot,
} from '../../services/demoStore';
import type {
  AssignmentRecord,
  ErrorBankRecord,
  ErrorRedoTaskRecord,
  QuestionRecord,
  TargetedRedoItemPayload,
  TargetedRedoStudentAnswerEntry,
} from '../../types';

const assert = {
  ok(cond: unknown, msg = 'Assertion failed') {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string) {
    if (actual !== expected) {
      throw new Error(
        msg ?? `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
      );
    }
  },
};

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(idx: number) {
      return Array.from(map.keys())[idx] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, val: string) {
      map.set(key, String(val));
    },
  };
}

function setupMockBrowserStorage() {
  const localStore = createMemoryStorage();
  const sessionStore = createMemoryStorage();
  const g = globalThis as unknown as {
    window?: Record<string, unknown>;
    localStorage?: Storage;
    sessionStorage?: Storage;
  };
  g.localStorage = localStore;
  g.sessionStorage = sessionStore;
  g.window = {
    localStorage: localStore,
    sessionStorage: sessionStore,
    location: { search: '', pathname: '/', hash: '' },
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };
  return { localStore };
}

function makeRedoItem(
  overrides: Partial<TargetedRedoItemPayload>
): TargetedRedoItemPayload {
  return {
    error_bank_id: 'eb-default',
    question_id: 'q-default',
    assignment_id: null,
    part: 5,
    question_format: 'mcq_single',
    source_label: 'Test',
    question_number: 1,
    passage_group_key: 'g1',
    group_range_label: null,
    sibling_total_count: 1,
    has_shared_context: false,
    passage_text: null,
    audio_url: null,
    audio_script: null,
    non_target_blanks: [],
    question_text: 'Question text',
    options: { A: 'optA', B: 'optB', C: 'optC', D: 'optD' },
    correct_option: 'A',
    original_wrong_option: 'A',
    explanation: 'Exp',
    evidence_sentence: null,
    can_shuffle: true,
    shuffle_lock_reason: null,
    ...overrides,
  };
}

function makeErrorBank(overrides: Partial<ErrorBankRecord>): ErrorBankRecord {
  const nowIso = new Date().toISOString();
  return {
    id: 'eb-default',
    student_id: 'stu-01',
    question_id: 'q-default',
    source_label: 'Test',
    part: 5,
    question_text: 'Question text',
    options: { A: 'optA', B: 'optB', C: 'optC', D: 'optD' },
    correct_option: 'A',
    selected_option: 'B',
    explanation: 'Exp',
    error_tags: [],
    wrong_count: 1,
    teacher_note: '',
    status: 'new',
    consecutive_correct_count: 0,
    review_pass_count: 0,
    visual_chunks: [],
    created_at: nowIso,
    updated_at: nowIso,
    ...overrides,
  };
}

function runTest(name: string, fn: () => void) {
  fn();
  console.log(`  ✓ ${name}`);
}

console.log('Testing Phase 3 Server Grading & Test Student Infrastructure...');

runTest('Speed Reading: ignores spoofed client scores and grades comprehension + scan accurately', () => {
  setupMockBrowserStorage();
  const task = DEMO_SPEED_READING_TASKS[0];
  assert.ok(task, 'Expected demo speed reading task');

  // Task sq-1=B, sq-2=A, sq-3=C ; scan-1=1, scan-2=6
  const local = gradeSpeedReadingLocally({
    pinCode: '4601',
    task,
    studentId: 'stu-01',
    attemptContext: 'homework',
    readingSeconds: 60,
    quizAnswers: {
      'sq-1': 'B', // correct
      'sq-2': 'D', // wrong (correct is A)
      'sq-3': 'C', // correct
    },
    scanAnswers: [
      { id: 'scan-1', picked_sentence_index: 1, reaction_sec: 4.5 }, // correct
      { id: 'scan-2', picked_sentence_index: 2, reaction_sec: 7.5 }, // wrong (correct is 6)
    ],
    comprehensionCorrect: 99, // spoofed
    scanCorrect: 99, // spoofed
    tabSwitchCount: 0,
  });

  assert.equal(local.comprehensionCorrect, 2);
  assert.equal(local.comprehensionTotal, 3);
  assert.equal(local.scanCorrect, 1);
  assert.equal(local.scanTotal, 2);
  assert.equal(local.scanAvgSeconds, 6);

  const attempt = demoSubmitSpeedReadingAttempt({
    pinCode: '4601',
    task,
    studentId: 'stu-01',
    attemptContext: 'homework',
    readingSeconds: 60,
    quizAnswers: {
      'sq-1': 'B',
      'sq-2': 'A',
      'sq-3': 'D', // wrong -> 2/3
    },
    scanAnswers: [
      { id: 'scan-1', picked_sentence_index: 1, reaction_sec: 3.0 },
      { id: 'scan-2', picked_sentence_index: 6, reaction_sec: 5.0 },
    ],
    comprehensionCorrect: 3, // spoofed
    scanCorrect: 0, // spoofed
    tabSwitchCount: 1,
  });

  assert.equal(attempt.comprehension_correct, 2);
  assert.equal(attempt.comprehension_total, 3);
  assert.equal(attempt.scan_correct, 2);
  assert.equal(attempt.scan_total, 2);
  assert.equal(attempt.scan_avg_seconds, 4);
  assert.equal(attempt.comprehension_review?.length, 3);
  assert.equal(attempt.scan_review?.length, 2);
});

runTest('Targeted Error Redo: bijective option_mapping grades shuffled choice and rejects spoofed duplicates', () => {
  const { localStore } = setupMockBrowserStorage();

  const items: TargetedRedoItemPayload[] = [
    makeRedoItem({
      error_bank_id: 'eb-p3-1',
      question_id: 'q-p3-1',
      part: 5,
      question_format: 'mcq_single',
      question_text: 'Choose the right form.',
      correct_option: 'C',
      explanation: 'Because C fits.',
    }),
    makeRedoItem({
      error_bank_id: 'eb-p3-2',
      question_id: 'q-p3-2',
      part: 5,
      question_format: 'mcq_single',
      question_text: 'Spoof attempt check.',
      correct_option: 'D',
      explanation: 'Because D fits.',
    }),
    makeRedoItem({
      error_bank_id: 'eb-p3-3',
      question_id: 'q-p3-3',
      part: 7,
      question_format: 'gap_fill',
      question_text: 'Write the keyword.',
      options: { A: '', B: '', C: '', D: '' },
      correct_option: 'DEADLINE',
      accepted_answers: ['deadline', 'due date'],
      explanation: 'Found in email body.',
    }),
  ];

  const answers: Record<string, TargetedRedoStudentAnswerEntry> = {
    'eb-p3-1': {
      error_bank_id: 'eb-p3-1',
      question_id: 'q-p3-1',
      selected_display_letter: 'A',
      selected_original_key: 'A', // client claims A, but bijection maps display A -> C
      option_mapping: { A: 'C', B: 'D', C: 'A', D: 'B' },
      display_to_original: { A: 'C', B: 'D', C: 'A', D: 'B' },
      is_correct: false,
    },
    'eb-p3-2': {
      error_bank_id: 'eb-p3-2',
      question_id: 'q-p3-2',
      selected_display_letter: 'A',
      selected_original_key: null,
      // Spoof attempt: non-bijective mapping { A:'D', B:'D', C:'D', D:'D' }
      option_mapping: { A: 'D', B: 'D', C: 'D', D: 'D' },
      display_to_original: { A: 'D', B: 'D', C: 'D', D: 'D' },
      is_correct: true, // spoofed true
    },
    'eb-p3-3': {
      error_bank_id: 'eb-p3-3',
      question_id: 'q-p3-3',
      selected_display_letter: null,
      selected_original_key: null,
      text_answer: '  Due Date ',
      is_correct: false,
    },
  };

  const graded = gradeTargetedRedoItemsLocally(items, answers);
  assert.equal(graded.scoreCorrect, 2); // eb-p3-1 + eb-p3-3 true; spoofed eb-p3-2 false
  assert.equal(graded.scoreTotal, 3);
  assert.equal(graded.verifiedAnswers['eb-p3-1']?.selected_original_key, 'C');
  assert.equal(graded.verifiedAnswers['eb-p3-1']?.is_correct, true);
  assert.equal(graded.verifiedAnswers['eb-p3-2']?.selected_original_key, null);
  assert.equal(graded.verifiedAnswers['eb-p3-2']?.is_correct, false);
  assert.equal(graded.verifiedAnswers['eb-p3-3']?.is_correct, true);

  // Full demoSubmitStudentErrorRedoTask updating Tier 1 Error Bank
  const snap = loadDemoSnapshot();
  const extraBank: ErrorBankRecord[] = [
    makeErrorBank({
      id: 'eb-p3-1',
      student_id: 'stu-01',
      question_id: 'q-p3-1',
      question_text: 'Choose the right form.',
      correct_option: 'C',
      selected_option: 'A',
      status: 'reviewing',
      consecutive_correct_count: 2, // +1 reaches threshold (3) -> resolved
      review_pass_count: 2,
    }),
    makeErrorBank({
      id: 'eb-p3-2',
      student_id: 'stu-01',
      question_id: 'q-p3-2',
      question_text: 'Spoof attempt check.',
      correct_option: 'D',
      selected_option: 'A',
      status: 'resolved', // getting it wrong should relapse
      consecutive_correct_count: 3,
      review_pass_count: 3,
    }),
  ];
  saveDemoSnapshot({ ...snap, errorBank: [...snap.errorBank, ...extraBank] });

  const nowIso = new Date().toISOString();
  const task: ErrorRedoTaskRecord = {
    id: 'task-p3-1',
    teacher_id: 'teacher-demo',
    student_id: 'stu-01',
    title: 'Phase 3 Redo Test',
    track: 'toeic',
    shuffle_options: true,
    require_evidence: false,
    workflow_status: 'assigned',
    items,
    student_answers: {},
    score_correct: 0,
    score_total: 3,
    created_at: nowIso,
    updated_at: nowIso,
  };
  localStore.setItem(DEMO_ERROR_REDO_KEY, JSON.stringify([task]));

  const res = demoSubmitStudentErrorRedoTask({
    taskId: 'task-p3-1',
    studentId: 'stu-01',
    answers,
  });

  assert.equal(res.task.workflow_status, 'completed');
  assert.equal(res.task.score_correct, 2);
  assert.equal(res.task.score_total, 3);
  assert.equal(res.upgradedCount, 2);
  assert.ok(res.masteredErrorBankIds.includes('eb-p3-1'));

  const updatedSnap = loadDemoSnapshot();
  const eb1 = updatedSnap.errorBank.find((e) => e.id === 'eb-p3-1');
  const eb2 = updatedSnap.errorBank.find((e) => e.id === 'eb-p3-2');
  assert.equal(eb1?.status, 'resolved');
  assert.equal(eb1?.consecutive_correct_count, 3);
  assert.equal(eb2?.status, 'relapsed');
  assert.equal(eb2?.consecutive_correct_count, 0);
});

runTest('Error Bank 3-tier review: server option verification blocks spoofed isCorrect and enforces 24h lock', () => {
  setupMockBrowserStorage();
  const snap = loadDemoSnapshot();
  const pastIso = '2026-12-06T10:00:00.000Z';
  const nowIso = '2026-12-08T10:00:00.000Z';
  const item = makeErrorBank({
    id: 'eb-review-p3',
    student_id: 'stu-01',
    question_id: 'q-review-p3',
    question_text: 'Review server check',
    options: { A: 'one', B: 'two', C: 'three', D: 'four' },
    correct_option: 'B',
    selected_option: 'A',
    status: 'new',
    consecutive_correct_count: 1,
    review_pass_count: 1,
    error_tags: ['prep'],
    unlock_review_at: '2026-12-07T10:00:00.000Z',
    created_at: pastIso,
    updated_at: pastIso,
  });
  saveDemoSnapshot({ ...snap, errorBank: [...snap.errorBank, item] });

  // Spoof isCorrect=true and verifiedReason=true while selecting wrong option 'A'
  const res = demoRecordErrorReviewAttempt(
    '4601',
    'eb-review-p3',
    true, // spoofed
    true, // spoofed verifiedReason
    {
      selectedOption: 'A', // wrong! correct is 'B'
      nowIsoOverride: nowIso,
    }
  );

  assert.equal(res.status, 'reviewing');
  assert.equal(res.consecutive_correct_count, 0);

  const afterSnap = loadDemoSnapshot();
  const savedItem = afterSnap.errorBank.find((e) => e.id === 'eb-review-p3');
  assert.equal(savedItem?.last_review_verified_reason, false);
  assert.equal(savedItem?.self_practice_correct_count ?? 0, 0);

  let lockThrown = false;
  try {
    demoRecordErrorReviewAttempt('4601', 'eb-review-p3', true, true, {
      selectedOption: 'B',
      nowIsoOverride: '2026-12-08T11:00:00.000Z', // 1h later -> locked
    });
  } catch (err) {
    lockThrown = err instanceof Error && err.message.includes('24');
  }
  assert.ok(lockThrown, 'Expected 24h spacing lock error');
});

runTest('Test Student & CBT Exam: test student opens/submits draft and show_result_immediately=false hides review_items', () => {
  setupMockBrowserStorage();
  const snap = loadDemoSnapshot();
  const nowIso = new Date().toISOString();

  const testStudent = {
    ...snap.students[0],
    id: 'stu-test-p3',
    name: 'Test Student P3',
    pin_code: '9999',
    is_demo_account: true,
    is_test_student: true,
    created_at: nowIso,
  };
  const draftAssign: AssignmentRecord = {
    ...snap.assignments[0],
    id: 'assign-draft-p3',
    code: 'DRAFT-P3',
    title: 'Draft No Instant Review',
    type: 'mini_test',
    time_limit_minutes: 15,
    status: 'draft',
    show_result_immediately: false,
    student_id: 'stu-01', // Assigned to another student
    assigned_student_ids: ['stu-01'],
    target_class_ids: [],
    created_at: nowIso,
  };
  const draftQ: QuestionRecord = {
    id: 'q-draft-p3',
    assignment_id: 'assign-draft-p3',
    part: 5,
    order_index: 1,
    source_label: 'Draft P3',
    question_text: 'Test draft question',
    options: { A: 'optA', B: 'optB', C: 'optC', D: 'optD' },
    correct_option: 'D',
    explanation: 'Secret answer explanation.',
    target_tags: [],
  };

  saveDemoSnapshot({
    ...snap,
    students: [...snap.students, testStudent],
    assignments: [...snap.assignments, draftAssign],
    questions: [...snap.questions, draftQ],
  });

  // Real student ('4601') must be blocked from draft assignment
  let realBlocked = false;
  try {
    demoStartStudentExam('DRAFT-P3', '4601');
  } catch (err) {
    realBlocked = err instanceof Error;
  }
  assert.ok(realBlocked, 'Real student must not open draft assignment');

  // Test student ('9999') CAN open draft assignment even though student_id !== stu-test-p3
  const started = demoStartStudentExam('DRAFT-P3', '9999');
  assert.equal(started.student.id, 'stu-test-p3');
  assert.equal(started.student.is_test_student, true);
  assert.equal(started.questions.length, 1);
  // Keys must be stripped from payload questions
  assert.equal(
    (started.questions[0] as unknown as Record<string, unknown>).correct_option,
    undefined
  );

  const submitted = demoSubmitStudentExam({
    code: 'DRAFT-P3',
    pin: '9999',
    startedAt: nowIso,
    totalSeconds: 30,
    tabSwitchCount: 0,
    timeLogByPart: {
      part1: 0,
      part2: 0,
      part3: 0,
      part4: 0,
      part5: 30,
      part6: 0,
      part7_single: 0,
      part7_double: 0,
      part7_triple: 0,
    },
    answers: [
      {
        question_id: 'q-draft-p3',
        selected_option: 'D',
        initial_option: 'D',
        is_lucky_guess: false,
        time_spent_seconds: 30,
        answer_change_count: 0,
        audio_replay_count: 0,
      },
    ],
    autoAnalysis: [],
    tagAttempts: [],
  });

  assert.equal(submitted.score_correct, 1);
  assert.equal(submitted.score_total, 1);
  assert.equal(submitted.show_result_immediately, false);
  assert.equal(submitted.review_items.length, 0);
});

console.log('All Phase 3 server grading & test student tests passed!\n');
