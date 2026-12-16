import { dataService } from '../../services/dataService';
import {
  DEMO_ERROR_REDO_KEY,
  demoLoginStudentHub,
  demoSaveVocabGameSession,
  demoStartStudentExam,
  demoSubmitStudentExam,
  loadDemoErrorRedoTasks,
  loadDemoSnapshot,
  resetDemoSnapshot,
  saveDemoErrorRedoTasks,
  saveDemoSnapshot,
} from '../../services/demoStore';
import {
  classTrackService,
  resolveTargetStudentsForAssignment,
} from '../../services/modules/classTrackService';
import type { AssignmentRecord, ErrorRedoTaskRecord, QuestionRecord } from '../../types';
import { buildUnifiedInboxItems, isNeedsTeacherAction } from '../inboxClassifier';
import { auditPendingGradingSummary } from '../pendingGradingAuditor';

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

const g = globalThis as unknown as {
  localStorage: Storage;
  window?: { localStorage: Storage };
};
g.localStorage = createMemoryStorage();
g.window = { localStorage: g.localStorage };

async function runTests() {
  console.log('Testing Test Student Management (Dual-Mode Demo Parity)...');
  resetDemoSnapshot();

  // 1. Create Quick Test Student (1-click, 6-digit PIN, no real class membership)
  const testStu = await dataService.createQuickTestStudent('demo-teacher-01');
  assert.equal(testStu.name, 'Học sinh Kiểm thử');
  assert.ok(/^\d{6}$/.test(testStu.pin_code), `PIN must be 6 digits, got ${testStu.pin_code}`);
  assert.equal(testStu.isTestStudent, true);
  assert.equal(testStu.is_test_student, true);

  const snapAfterCreate = loadDemoSnapshot();
  assert.equal(
    (snapAfterCreate.classMembers ?? []).some((m) => m.student_id === testStu.id),
    false,
    'Quick Test Student must NOT be added to any real class'
  );

  // 2. Bidirectional is_test_student <-> isTestStudent mapping & toggle
  const toggledOff = await classTrackService.updateStudentTracksAndProfile(
    'demo-teacher-01',
    {
      ...testStu,
      isTestStudent: false,
    }
  );
  assert.equal(toggledOff.isTestStudent, false);
  assert.equal(toggledOff.is_test_student, false);
  assert.equal(toggledOff.is_demo_account, false);

  const toggledOn = await dataService.upsertStudent('demo-teacher-01', {
    ...toggledOff,
    is_test_student: true,
    isTestStudent: undefined,
  });
  assert.equal(toggledOn.isTestStudent, true);
  assert.equal(toggledOn.is_test_student, true);

  // 3. Test Student opens & submits both a class-restricted exam (different class) and a draft exam
  const snap = loadDemoSnapshot();
  const nowIso = new Date().toISOString();
  const restrictedExam: AssignmentRecord = {
    ...snap.assignments[0],
    id: 'asg-restricted-test',
    code: 'IELTS-CLS2',
    title: 'Class 2 Only Assignment',
    type: 'mini_test',
    status: 'published',
    student_id: null,
    target_class_ids: ['cls-phuc-ngoc'], // stu-01 is in cls-toeic-600, NOT cls-phuc-ngoc
    assigned_student_ids: [],
    created_at: nowIso,
  };
  const restrictedQ: QuestionRecord = {
    id: 'q-restricted-test',
    assignment_id: restrictedExam.id,
    part: 5,
    order_index: 1,
    source_label: 'Test',
    question_text: 'Select B',
    options: { A: 'A', B: 'B', C: 'C', D: 'D' },
    correct_option: 'B',
    explanation: 'B is correct.',
    target_tags: ['p56_trap_one_word_trick'],
  };
  const draftExam: AssignmentRecord = {
    ...restrictedExam,
    id: 'asg-draft-test',
    code: 'DRAFT-QA',
    title: 'Draft QA Assignment',
    status: 'draft',
  };
  const draftQ: QuestionRecord = {
    ...restrictedQ,
    id: 'q-draft-test',
    assignment_id: draftExam.id,
  };
  saveDemoSnapshot({
    ...snap,
    assignments: [...snap.assignments, restrictedExam, draftExam],
    questions: [...snap.questions, restrictedQ, draftQ],
  });

  // Unassigned real student ('stu-01', PIN '4601') MUST be blocked from cls-phuc-ngoc exam
  let realStudentBlocked = false;
  try {
    demoStartStudentExam('IELTS-CLS2', '4601');
  } catch (err) {
    realStudentBlocked =
      err instanceof Error && err.message.includes('ASSIGNMENT_NOT_ASSIGNED');
  }
  assert.ok(
    realStudentBlocked,
    'Unassigned real student must NOT open an exam restricted to another class'
  );

  // Unassigned Test Student CAN see assignments in Hub & open both IELTS-CLS2 and DRAFT-QA
  const hubPayload = demoLoginStudentHub(testStu.pin_code);
  assert.equal(hubPayload.student.isTestStudent, true);
  assert.ok(
    hubPayload.assignments.some((a) => a.code === 'IELTS-CLS2'),
    'Test Student Hub must list published teacher exams without class membership'
  );

  const startedRestricted = demoStartStudentExam('IELTS-CLS2', testStu.pin_code);
  assert.equal(startedRestricted.student.id, testStu.id);
  assert.equal(startedRestricted.student.isTestStudent, true);

  const startedDraft = demoStartStudentExam('DRAFT-QA', testStu.pin_code);
  assert.equal(startedDraft.student.id, testStu.id);

  // 4. Populate real student & test student data, check class stats isolation & reset isolation
  const realSubmit = demoSubmitStudentExam({
    code: 'HW-460',
    pin: '4601',
    startedAt: nowIso,
    totalSeconds: 45,
    tabSwitchCount: 0,
    timeLogByPart: {},
    answers: [],
  });
  assert.equal(realSubmit.student_name, 'Minh Khôi');

  const testSubmit = demoSubmitStudentExam({
    code: 'IELTS-CLS2',
    pin: testStu.pin_code,
    startedAt: nowIso,
    totalSeconds: 20,
    tabSwitchCount: 0,
    timeLogByPart: {},
    answers: [
      {
        question_id: restrictedQ.id,
        selected_option: 'A', // wrong -> populates error_bank & tag attempts/mastery
        initial_option: 'A',
        is_lucky_guess: false,
        time_spent_seconds: 20,
        answer_change_count: 0,
        audio_replay_count: 0,
      },
    ],
  });
  assert.equal(testSubmit.score_correct, 0);

  // Add game session, reading submission, self-vocab card, and error redo task for testStu
  const midSnap = loadDemoSnapshot();
  midSnap.vocabGameSessions = [
    ...(midSnap.vocabGameSessions ?? []),
    {
      id: 'vgs-test-1',
      student_id: testStu.id,
      game_type: 'match',
      score: 100,
      duration_seconds: 15,
      accuracy: 100,
      missed_words: [],
      played_at: nowIso,
    },
  ];
  midSnap.readingSubmissions = [
    ...(midSnap.readingSubmissions ?? []),
    {
      id: 'rsub-test-1',
      book_id: 'book-1',
      section_id: 'sec-1',
      student_id: testStu.id,
      status: 'submitted',
      answers: {},
      auto_score: 1,
      auto_total: 1,
      time_spent_seconds: 60,
      teacher_feedback: null,
      teacher_item_notes: {},
      submitted_at: nowIso,
      reviewed_at: null,
      updated_at: nowIso,
    },
  ];
  midSnap.vocabCards = [
    ...midSnap.vocabCards,
    {
      id: 'vc-test-self-1',
      student_id: testStu.id,
      word: 'resilient',
      part_of_speech: 'adj',
      common_trap_meaning: '',
      toeic_meaning: 'kiên cường',
      example_sentence: 'She is resilient.',
      source_label: 'Self',
      cohort: 'recent',
      status: 'approved',
      requested_by: 'student',
      created_by_student_id: testStu.id,
      next_review_at: nowIso,
      mastery_level: 1,
      created_at: nowIso,
    },
  ];
  saveDemoSnapshot(midSnap);

  const testErrorRedo: ErrorRedoTaskRecord = {
    id: 'er-test-1',
    student_id: testStu.id,
    title: 'Test Error Redo',
    track: 'toeic',
    shuffle_options: true,
    require_evidence: false,
    items: [],
    student_answers: {},
    score_correct: 0,
    score_total: 0,
    workflow_status: 'assigned',
    created_at: nowIso,
  };
  saveDemoErrorRedoTasks([...loadDemoErrorRedoTasks(), testErrorRedo]);
  assert.ok(g.localStorage.getItem(DEMO_ERROR_REDO_KEY));

  // Verify class stats exclusion & Inbox TEST badge classification before reset
  const inboxItems = buildUnifiedInboxItems({
    workspace: midSnap,
    listeningRedos: [],
    errorRedos: [],
    writingTasks: [],
    writingSubs: [],
    clinics: [],
    clinicSubs: [],
    speakingTasks: [],
    speakingSubs: [],
    speedTasks: [],
    speedAttempts: [],
  });
  const testInboxItem = inboxItems.find((i) => i.studentId === testStu.id);
  assert.ok(testInboxItem, 'Inbox must include Test Student submission for filtering toggle');
  assert.equal(testInboxItem?.isTestStudent, true);
  assert.equal(testInboxItem?.isDemoStudent, true);

  const pendingAudit = auditPendingGradingSummary({
    items: inboxItems.map((item) => ({
      ...item,
      isPendingAction: isNeedsTeacherAction(item.reviewState),
    })),
    students: midSnap.students,
    classes: midSnap.classes,
    classMembers: midSnap.classMembers,
  });
  assert.equal(
    pendingAudit.pendingCountByStudentId.has(testStu.id),
    false,
    'Test Student pending items must NOT inflate real teacher pending badge'
  );

  const realClassTargets = resolveTargetStudentsForAssignment(
    {
      student_id: null,
      target_class_ids: [],
      assigned_student_ids: [],
    },
    midSnap.students,
    midSnap.classMembers ?? [],
    { includeDemoAccounts: false }
  );
  assert.equal(
    realClassTargets.some((s) => s.id === testStu.id),
    false,
    'resolveTargetStudentsForAssignment must exclude Test Student by default'
  );

  // Set a saved student session in localStorage to ensure Reset preserves browser session
  g.localStorage.setItem(
    'toeic_student_session_v1',
    JSON.stringify({
      studentId: testStu.id,
      pin: testStu.pin_code,
      name: testStu.name,
      sessionToken: 'keep-this-token',
    })
  );

  const realSubsBefore = midSnap.submissions.filter((s) => s.student_id === 'stu-01').length;
  const realErrorsBefore = midSnap.errorBank.filter((e) => e.student_id === 'stu-01').length;
  assert.ok(realSubsBefore > 0 && realErrorsBefore > 0);

  // 5. Refuse resetting a Real Student (`stu-01`)
  let forbiddenResetThrew = false;
  try {
    await dataService.resetTestStudentData('stu-01');
  } catch (err) {
    forbiddenResetThrew =
      err instanceof Error && err.message.includes('FORBIDDEN_RESET_REAL_STUDENT');
  }
  assert.ok(
    forbiddenResetThrew,
    'resetTestStudentData must throw FORBIDDEN_RESET_REAL_STUDENT for real students'
  );

  // 6. Reset Test Student -> deletes 100% of Test Student data & preserves Real Student + session
  const resetRes = await dataService.resetTestStudentData(testStu.id);
  assert.ok(resetRes.deleted_submissions >= 1);
  assert.ok(resetRes.deleted_error_bank >= 1);
  assert.ok(resetRes.deleted_games >= 1);
  assert.ok(resetRes.deleted_reading >= 1);
  assert.ok(resetRes.deleted_vocab_cards >= 1);
  assert.ok(resetRes.total_deleted >= 5);

  const snapAfterReset = loadDemoSnapshot();
  assert.equal(
    snapAfterReset.submissions.filter((s) => s.student_id === testStu.id).length,
    0
  );
  assert.equal(
    snapAfterReset.errorBank.filter((e) => e.student_id === testStu.id).length,
    0
  );
  assert.equal(
    (snapAfterReset.studentTagAttempts ?? []).filter((t) => t.student_id === testStu.id).length,
    0
  );
  assert.equal(
    (snapAfterReset.studentTagMastery ?? []).filter((t) => t.student_id === testStu.id).length,
    0
  );
  assert.equal(
    (snapAfterReset.readingSubmissions ?? []).filter((r) => r.student_id === testStu.id).length,
    0
  );
  assert.equal(
    (snapAfterReset.vocabGameSessions ?? []).filter((gRow) => gRow.student_id === testStu.id).length,
    0
  );
  assert.equal(
    snapAfterReset.vocabCards.filter((c) => c.student_id === testStu.id).length,
    0
  );
  assert.equal(
    loadDemoErrorRedoTasks().filter((er) => er.student_id === testStu.id).length,
    0
  );

  // Real student ('stu-01') data is 100% preserved
  assert.equal(
    snapAfterReset.submissions.filter((s) => s.student_id === 'stu-01').length,
    realSubsBefore
  );
  assert.equal(
    snapAfterReset.errorBank.filter((e) => e.student_id === 'stu-01').length,
    realErrorsBefore
  );

  // Test student account + PIN + session remain intact
  const survivingTestStu = snapAfterReset.students.find((s) => s.id === testStu.id);
  assert.ok(survivingTestStu);
  assert.equal(survivingTestStu?.pin_code, testStu.pin_code);
  assert.ok(
    g.localStorage.getItem('toeic_student_session_v1')?.includes('keep-this-token'),
    'student session must remain untouched across test data reset'
  );

  // 7. Demo PIN 5678 auto-unlocks as test account with >= 12 vocab cards & saves Arcade sessions
  const demo5678Hub = demoLoginStudentHub('5678');
  assert.equal(demo5678Hub.student.isTestStudent, true);
  assert.equal(demo5678Hub.student.is_test_student, true);
  assert.ok(
    demo5678Hub.vocab_cards.length >= 12,
    `PIN 5678 must have >= 12 approved vocab cards for all 4 Arcade games, got ${demo5678Hub.vocab_cards.length}`
  );
  const saved5678Session = demoSaveVocabGameSession({
    pin: '5678',
    gameType: 'audition',
    score: 8500,
    durationSeconds: 45,
    accuracy: 92,
    missedWords: [],
  });
  assert.equal(saved5678Session.game_type, 'audition');
  assert.equal(saved5678Session.score, 8500);
  const reloaded5678Hub = demoLoginStudentHub('5678');
  assert.ok(
    reloaded5678Hub.recent_game_sessions.some((s) => s.id === saved5678Session.id),
    'Saved Arcade session for PIN 5678 must appear in subsequent hub reload'
  );

  console.log('✓ Test 1 passed: Quick Test Student creation (6-digit PIN, zero class membership)');
  console.log('✓ Test 2 passed: Bidirectional is_test_student <-> isTestStudent toggle');
  console.log('✓ Test 3 passed: Unassigned Test Student opens restricted & draft exams while real student is scoped');
  console.log('✓ Test 4 passed: Inbox TEST badge & class stats/pending exclusion');
  console.log('✓ Test 5 passed: resetTestStudentData refuses real students');
  console.log('✓ Test 6 passed: resetTestStudentData wipes 100% test data & preserves real students + session');
  console.log('✓ Test 7 passed: Demo PIN 5678 auto-provisions test student + 12 starter vocab cards & saves Arcade sessions');
  console.log('ALL testStudentManagement TESTS PASSED!');
}

void runTests();
