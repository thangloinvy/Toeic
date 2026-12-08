import type {
  ErrorBankRecord,
  StudentTagAttemptRecord,
  StudentTagMasteryRecord,
} from '../../types';

const assert: {
  ok: (cond: unknown, msg?: string) => void;
  equal: <T>(actual: T, expected: T, msg?: string) => void;
  throws: (fn: () => unknown, pattern?: RegExp, msg?: string) => void;
} = {
  ok(cond: unknown, msg = 'Assertion failed') {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string) {
    if (actual !== expected) {
      throw new Error(msg ?? `Expected ${String(expected)}, got ${String(actual)}`);
    }
  },
  throws(fn: () => unknown, pattern?: RegExp, msg?: string) {
    let threw = false;
    try {
      fn();
    } catch (err) {
      threw = true;
      if (pattern) {
        const text = err instanceof Error ? err.message : String(err);
        if (!pattern.test(text)) {
          throw new Error(msg ?? `Error "${text}" did not match ${String(pattern)}`);
        }
      }
    }
    if (!threw) {
      throw new Error(msg ?? 'Expected function to throw');
    }
  },
};
import { classifyQuestionTargetTags } from '../errorAutoTagger';
import {
  buildStudentProgressSummaryFromWorkspace,
  calculateStudentProgress,
} from '../progressEngine';
import { rankStudentWeaknesses } from '../recommendationEngine';
import {
  SPACING_LOCK_MS,
  computeInterleavedMap,
  evaluateCbtThreshold,
  evaluateTagMastery,
  getAttemptDateKey,
  getSpacingLockState,
  recomputeAllStudentTagMastery,
} from '../transferMasteryEngine';
import {
  demoRecordErrorReviewAttempt,
  demoSubmitStudentExam,
  demoUnlockErrorReviewEarly,
  loadDemoSnapshot,
  resetDemoSnapshot,
} from '../../services/demoStore';
import { dataService } from '../../services/dataService';

// Polyfill minimal localStorage & window for Node test runtime
const memStorage = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  get length() {
    return memStorage.size;
  },
  clear() {
    memStorage.clear();
  },
  getItem(key: string) {
    return memStorage.get(key) ?? null;
  },
  key(i: number) {
    return Array.from(memStorage.keys())[i] ?? null;
  },
  removeItem(key: string) {
    memStorage.delete(key);
  },
  setItem(key: string, value: string) {
    memStorage.set(key, String(value));
  },
};

if (typeof (globalThis as unknown as { window?: unknown }).window === 'undefined') {
  (globalThis as unknown as { window: unknown }).window = globalThis;
}

console.log('Running transferMastery.test.ts...');

// ============================================================================
// TEST 1: Khóa giãn cách ≥ 24h chặn làm lại câu yếu cũ quá sớm
// ============================================================================
{
  resetDemoSnapshot();
  const snap = loadDemoSnapshot();
  const student = snap.students[0];
  const assign = snap.assignments.find((a) => (a.status ?? 'published') === 'published')!;
  const questions = snap.questions
    .filter((q) => q.assignment_id === assign.id)
    .sort((a, b) => a.order_index - b.order_index);
  assert.ok(questions.length > 0, 'Demo snapshot must have questions');

  const wrongQ =
    questions.find(
      (q) =>
        !snap.errorBank.some(
          (eb) => eb.student_id === student.id && eb.question_id === q.id
        )
    ) ?? questions[0];
  const wrongOpt = wrongQ.correct_option === 'A' ? 'B' : 'A';
  const t0 = '2026-11-01T08:00:00.000Z';

  demoSubmitStudentExam({
    code: assign.code,
    pin: student.pin_code,
    startedAt: t0,
    totalSeconds: 120,
    tabSwitchCount: 0,
    timeLogByPart: {},
    answers: questions.map((q) => ({
      question_id: q.id,
      selected_option: q.id === wrongQ.id ? wrongOpt : q.correct_option,
      initial_option: q.id === wrongQ.id ? wrongOpt : q.correct_option,
      is_lucky_guess: false,
      time_spent_seconds: 15,
      answer_change_count: 0,
      audio_replay_count: 0,
    })),
    nowIsoOverride: t0,
  });

  const snapAfter = loadDemoSnapshot();
  const errItem = snapAfter.errorBank.find(
    (e) => e.student_id === student.id && e.question_id === wrongQ.id
  )!;
  assert.ok(errItem, 'Error bank entry should be created');
  assert.equal(errItem.status, 'new');
  const lockAt2h = getSpacingLockState(
    errItem,
    new Date('2026-11-01T10:00:00.000Z').getTime()
  );
  assert.equal(lockAt2h.locked, true, 'Should be locked within 24 hours');

  assert.throws(
    () =>
      demoRecordErrorReviewAttempt(student.pin_code, errItem.id, true, true, {
        nowIsoOverride: '2026-11-01T10:00:00.000Z',
      }),
    /24 giờ/,
    'Attempting old review before 24h must throw spacing lock error'
  );

  // Giáo viên mở khóa sớm
  const unlocked = demoUnlockErrorReviewEarly(errItem.id)!;
  assert.ok(unlocked);
  const lockAfterEarly = getSpacingLockState(unlocked);
  assert.equal(lockAfterEarly.locked, false, 'Teacher early unlock clears 24h lock');
  console.log('✓ Test 1 passed: 24h spacing lock & early teacher unlock');
}

// ============================================================================
// TEST 2: Sau 24h sửa câu cũ + xác nhận quy tắc -> resolved (max 5%, 3B = 0%)
// ============================================================================
{
  resetDemoSnapshot();
  const snap = loadDemoSnapshot();
  const student = snap.students[0];
  const assign = snap.assignments.find((a) => (a.status ?? 'published') === 'published')!;
  const questions = snap.questions
    .filter((q) => q.assignment_id === assign.id)
    .sort((a, b) => a.order_index - b.order_index);
  const t0 = '2026-11-01T08:00:00.000Z';
  const wrongQ =
    questions.find(
      (q) =>
        !snap.errorBank.some(
          (eb) => eb.student_id === student.id && eb.question_id === q.id
        )
    ) ?? questions[0];

  demoSubmitStudentExam({
    code: assign.code,
    pin: student.pin_code,
    startedAt: t0,
    totalSeconds: 120,
    tabSwitchCount: 0,
    timeLogByPart: {},
    answers: questions.map((q) => ({
      question_id: q.id,
      selected_option:
        q.id === wrongQ.id ? (q.correct_option === 'A' ? 'B' : 'A') : q.correct_option,
      initial_option: q.correct_option,
      is_lucky_guess: false,
      time_spent_seconds: 15,
      answer_change_count: 0,
      audio_replay_count: 0,
    })),
    nowIsoOverride: t0,
  });

  const snapAfterErr = loadDemoSnapshot();
  const errItem = snapAfterErr.errorBank.find(
    (e) => e.student_id === student.id && e.question_id === wrongQ.id
  )!;
  const after25h = new Date(new Date(t0).getTime() + SPACING_LOCK_MS + 3600_000).toISOString();

  const res = demoRecordErrorReviewAttempt(student.pin_code, errItem.id, true, true, {
    nowIsoOverride: after25h,
  });
  assert.equal(res.status, 'resolved', 'Old question review must cap at resolved, NEVER mastered');

  // Kiểm tra Pillar 3: 10 câu cũ resolved + 0 câu mới pass => 3A <= 5%, 3B === 0%
  const syntheticSummary = {
    student_profile: {
      id: 'stu-t2',
      name: 'Test',
      baseline_listening: 300,
      baseline_reading: 160,
      current_listening: 300,
      current_reading: 160,
      target_score: 600,
      buffer_target_score: 650,
      target_listening: 395,
      target_reading: 255,
      completed_sessions: 4,
      total_sessions: 30,
      vocab_goal_count: 200,
    },
    checkpoints: [],
    cbt_metrics: {
      parts: {},
      part5_avg_seconds: 25,
      part5_question_count: 10,
      part7_avg_seconds: 50,
      total_answered_questions: 20,
      total_submissions: 1,
      global_lucky_guess_rate: 5,
      recent_lucky_guess_rate: 5,
      last_submission_at: after25h,
      submissions_last_14_days: 1,
    },
    error_bank_summary: {
      total_errors: 15,
      mastered_count: 0,
      resolved_count: 15,
      relapsed_count: 0,
      active_count: 0,
      verified_count: 15,
      repeat_error_count: 0,
      total_tracked_tags: 6,
      transfer_mastered_tags_count: 0,
      relapsed_tags_count: 0,
    },
    vocab_habit_summary: {
      approved_total: 10,
      mastered_vocab_count: 0,
      overdue_srs_count: 0,
      gravity_recent_accuracy: null,
      gravity_games_count: 0,
    },
    reading_habit_summary: {
      total_assigned_sections: 0,
      completed_sections_count: 0,
    },
  };
  const prog = calculateStudentProgress(syntheticSummary);
  assert.equal(prog.pillars.errorBankPillar.resolvedSubScore, 5);
  assert.equal(prog.pillars.errorBankPillar.transferMasteredSubScore, 0);
  assert.equal(prog.pillars.errorBankPillar.score, 5);
  console.log('✓ Test 2 passed: Post-24h old review -> resolved (max 5%, 3B = 0%)');
}

// ============================================================================
// TEST 3 & TEST 4: Blocked Drill 1 ngày bị chặn; Ngày 2 Interleaved -> Mastered 3B
// ============================================================================
{
  const stuId = 'stu-xfer';
  const tag = 'p56_word_form' as const;
  const day1 = '2026-11-02T09:00:00.000Z';
  const day1Key = getAttemptDateKey(day1);

  const errItem: ErrorBankRecord = {
    id: 'eb-wf-1',
    student_id: stuId,
    question_id: 'q-old-1',
    source_label: 'ETS Q101',
    part: 5,
    question_text: 'Please review the _____ carefully.',
    options: { A: 'inform', B: 'information', C: 'informative', D: 'informatively' },
    correct_option: 'B',
    selected_option: 'C',
    explanation: 'Cần danh từ sau mạo từ the.',
    error_tags: [tag],
    primary_tag: tag,
    tag_verified: true,
    wrong_count: 1,
    teacher_note: '',
    status: 'resolved',
    consecutive_correct_count: 1,
    resolved_at: day1,
    visual_chunks: [],
    created_at: '2026-11-01T08:00:00.000Z',
  };

  // Kiểm tra auto-classifier nhận diện Part 5 Word Form ngay cả khi làm đúng
  const classified = classifyQuestionTargetTags({
    id: 'q-new-cls',
    part: 5,
    question_text: 'Ms. Kim submitted a very _____ report yesterday.',
    options: { A: 'inform', B: 'information', C: 'informative', D: 'informatively' },
    correct_option: 'C',
    explanation: 'Cần tính từ trước danh từ report.',
  });
  assert.ok(classified.includes('p56_word_form'));

  // Kiểm tra anti-interleaving map cho Blocked Drill (6 câu cùng 1 kỹ năng, 1 Part)
  const blockedMap = computeInterleavedMap(
    Array.from({ length: 6 }, (_, i) => ({
      question_id: `q-blk-${i}`,
      part: 5,
      target_tags: [tag],
    }))
  );
  assert.equal(blockedMap.get('q-blk-0'), false, 'Same-tag drill must not be marked interleaved');

  // Ngày 1: Làm đúng 6 câu MỚI cùng 1 kỹ năng trong 1 buổi (Blocked Drill)
  const day1Attempts: StudentTagAttemptRecord[] = Array.from({ length: 6 }, (_, i) => ({
    id: `ta-d1-${i}`,
    student_id: stuId,
    tag_id: tag,
    question_id: `q-blk-${i}`,
    assignment_id: 'asg-blk',
    submission_id: 'sub-d1',
    is_correct: true,
    is_lucky_guess: false,
    time_spent_seconds: 18,
    audio_replay_count: 0,
    is_unseen: true,
    is_interleaved: false,
    cbt_passed: true,
    attempt_date: day1Key,
    created_at: day1,
  }));

  const afterDay1 = evaluateTagMastery(stuId, tag, day1Attempts, [errItem], null, day1);
  assert.equal(afterDay1.unseen_distinct_days, 1);
  assert.equal(
    afterDay1.status,
    'in_transfer',
    'Blocked cramming on Day 1 must stay in_transfer, NOT mastered'
  );

  // Ngày 2: Làm đúng câu MỚI xen kẽ đa kỹ năng (Interleaved + <= 30s)
  const day2 = '2026-11-03T10:00:00.000Z';
  const day2Key = getAttemptDateKey(day2);
  const cbtOk = evaluateCbtThreshold({
    part: 5,
    is_correct: true,
    is_lucky_guess: false,
    time_spent_seconds: 22,
  });
  assert.equal(cbtOk.passed, true);

  const interMap = computeInterleavedMap([
    { question_id: 'q-d2-1', part: 5, target_tags: [tag] },
    { question_id: 'q-d2-2', part: 7, target_tags: ['p7_scanning_miss'] },
  ]);
  assert.equal(interMap.get('q-d2-1'), true);

  const day2Attempts: StudentTagAttemptRecord[] = [
    ...day1Attempts,
    {
      id: 'ta-d2-1',
      student_id: stuId,
      tag_id: tag,
      question_id: 'q-d2-1',
      assignment_id: 'asg-mix',
      submission_id: 'sub-d2',
      is_correct: true,
      is_lucky_guess: false,
      time_spent_seconds: 22,
      audio_replay_count: 0,
      is_unseen: true,
      is_interleaved: true,
      cbt_passed: true,
      attempt_date: day2Key,
      created_at: day2,
    },
  ];

  const recomputedDay2 = recomputeAllStudentTagMastery(
    stuId,
    day2Attempts,
    [errItem],
    [afterDay1],
    day2
  );
  const tagMastered = recomputedDay2.tagMasteries.find((m) => m.tag_id === tag)!;
  assert.equal(tagMastered.status, 'mastered', 'Day 2 interleaved unseen passes must promote tag to mastered');
  assert.equal(
    recomputedDay2.updatedErrorBank[0].status,
    'mastered',
    'Resolved old error rows for mastered tag must sync to mastered'
  );

  // Kiểm tra Pillar 3B > 0
  const baseWs = loadDemoSnapshot();
  const baseStu = baseWs.students[0];
  const summaryWithXfer = buildStudentProgressSummaryFromWorkspace(
    {
      ...baseWs,
      errorBank: [{ ...errItem, student_id: baseStu.id, status: 'resolved' }],
      studentTagAttempts: day2Attempts.map((a) => ({ ...a, student_id: baseStu.id })),
      studentTagMastery: [],
    },
    baseStu.id
  )!;
  const progXfer = calculateStudentProgress(summaryWithXfer);
  assert.ok(progXfer.pillars.errorBankPillar.transferMasteredSubScore > 0);
  console.log('✓ Test 3 & Test 4 passed: Anti-cramming Day 1 cap + Day 2 Interleaved Transfer Mastery');
}

// ============================================================================
// TEST 5: Tái phát (Relapse) & Xếp hạng Ưu tiên #1 + Cờ đỏ
// ============================================================================
{
  const stuId = 'stu-rel';
  const relapsedTag = 'p56_conj_prep' as const;
  const weakOtherTag = 'p7_scanning_miss' as const;
  const masteredAt = '2026-11-03T10:00:00.000Z';

  const masteredMastery: StudentTagMasteryRecord = {
    id: 'tm-rel-1',
    student_id: stuId,
    tag_id: relapsedTag,
    status: 'mastered',
    unseen_correct_count: 3,
    unseen_wrong_count: 0,
    unseen_distinct_days: 2,
    interleaved_pass_count: 1,
    recent_unseen_accuracy: 100,
    mastered_at: masteredAt,
    relapsed_at: null,
    last_attempted_at: masteredAt,
  };

  const masteredOldErr: ErrorBankRecord = {
    id: 'eb-rel-1',
    student_id: stuId,
    question_id: 'q-rel-old',
    source_label: 'ETS Q110',
    part: 5,
    question_text: '_____ the heavy rain, the event continued.',
    options: { A: 'Although', B: 'Despite', C: 'Because', D: 'Unless' },
    correct_option: 'B',
    selected_option: 'A',
    explanation: 'Despite + N phrase.',
    error_tags: [relapsedTag],
    primary_tag: relapsedTag,
    wrong_count: 1,
    teacher_note: '',
    status: 'mastered',
    mastered_at: masteredAt,
    consecutive_correct_count: 2,
    visual_chunks: [],
    created_at: '2026-11-01T08:00:00.000Z',
  };

  const otherActiveErr: ErrorBankRecord = {
    id: 'eb-other-1',
    student_id: stuId,
    question_id: 'q-other-1',
    source_label: 'ETS Q160',
    part: 7,
    question_text: 'When will the office reopen?',
    options: { A: 'Monday', B: 'Tuesday', C: 'Wednesday', D: 'Thursday' },
    correct_option: 'A',
    selected_option: 'C',
    explanation: 'Read line 3.',
    error_tags: [weakOtherTag],
    primary_tag: weakOtherTag,
    wrong_count: 3,
    teacher_note: '',
    status: 'new',
    consecutive_correct_count: 0,
    visual_chunks: [],
    created_at: '2026-11-02T08:00:00.000Z',
  };

  const day4 = '2026-11-05T14:00:00.000Z';
  const attemptsWithRelapse: StudentTagAttemptRecord[] = [
    {
      id: 'ta-w1',
      student_id: stuId,
      tag_id: relapsedTag,
      question_id: 'q-u-1',
      assignment_id: 'asg-u',
      submission_id: 'sub-rel',
      is_correct: false,
      is_lucky_guess: false,
      time_spent_seconds: 25,
      audio_replay_count: 0,
      is_unseen: true,
      is_interleaved: true,
      cbt_passed: false,
      attempt_date: getAttemptDateKey(day4),
      created_at: day4,
    },
    {
      id: 'ta-w2',
      student_id: stuId,
      tag_id: relapsedTag,
      question_id: 'q-u-2',
      assignment_id: 'asg-u',
      submission_id: 'sub-rel',
      is_correct: false,
      is_lucky_guess: false,
      time_spent_seconds: 28,
      audio_replay_count: 0,
      is_unseen: true,
      is_interleaved: true,
      cbt_passed: false,
      attempt_date: getAttemptDateKey(day4),
      created_at: day4,
    },
  ];

  const recomputedRel = recomputeAllStudentTagMastery(
    stuId,
    attemptsWithRelapse,
    [masteredOldErr, otherActiveErr],
    [masteredMastery],
    day4
  );

  const relTag = recomputedRel.tagMasteries.find((m) => m.tag_id === relapsedTag)!;
  assert.equal(relTag.status, 'relapsed', '>= 2 unseen wrongs in 1 submission triggers relapse');
  const syncedOldErr = recomputedRel.updatedErrorBank.find((e) => e.id === 'eb-rel-1')!;
  assert.equal(syncedOldErr.status, 'relapsed');

  const ranked = rankStudentWeaknesses(
    recomputedRel.updatedErrorBank,
    5,
    recomputedRel.tagMasteries
  );
  assert.equal(ranked[0].tag, relapsedTag, 'Relapsed skill MUST rank Priority #1');
  assert.equal(ranked[0].isRelapsed, true);

  const baseWs = loadDemoSnapshot();
  const baseStu = baseWs.students[0];
  const relSummary = buildStudentProgressSummaryFromWorkspace(
    {
      ...baseWs,
      errorBank: recomputedRel.updatedErrorBank.map((e) => ({ ...e, student_id: baseStu.id })),
      studentTagAttempts: attemptsWithRelapse.map((a) => ({ ...a, student_id: baseStu.id })),
      studentTagMastery: recomputedRel.tagMasteries.map((m) => ({ ...m, student_id: baseStu.id })),
    },
    baseStu.id
  )!;
  const relProg = calculateStudentProgress(relSummary);
  assert.ok(
    relProg.redFlags.some((f) => f.id === 'flag_relapsed_skills'),
    'Relapsed skill must emit flag_relapsed_skills'
  );
  console.log('✓ Test 5 passed: Relapse downgrade, Priority #1 & red flag');
}

// ============================================================================
// TEST 6: Demo Sandbox Error Review Persistence
// ============================================================================
(async () => {
  resetDemoSnapshot();
  const snapBefore = loadDemoSnapshot();
  const eb =
    snapBefore.errorBank.find((e) =>
      snapBefore.students.some((s) => s.id === e.student_id)
    ) ?? snapBefore.errorBank[0];
  assert.ok(eb);
  const stu = snapBefore.students.find((s) => s.id === eb.student_id)!;
  assert.ok(stu);

  const after26h = new Date(
    new Date(eb.created_at).getTime() + SPACING_LOCK_MS + 7200_000
  ).toISOString();

  const demoRes = demoRecordErrorReviewAttempt(stu.pin_code, eb.id, true, true, {
    nowIsoOverride: after26h,
    selectedOption: eb.correct_option,
  });
  assert.equal(demoRes.status, 'resolved');

  const snapAfterDemo = loadDemoSnapshot();
  assert.equal(
    snapAfterDemo.errorBank.find((e) => e.id === eb.id)?.status,
    'resolved',
    'Demo Sandbox must persist error review result to storage'
  );

  resetDemoSnapshot();
  await dataService.unlockErrorReviewEarly(eb.id);
  const svcRes = await dataService.recordErrorReviewAttempt(stu.pin_code, eb.id, true, true, {
    selectedOption: eb.correct_option,
  });
  assert.equal(svcRes.status, 'resolved');

  const snapAfterSvc = loadDemoSnapshot();
  assert.equal(
    snapAfterSvc.errorBank.find((e) => e.id === eb.id)?.status,
    'resolved',
    'dataService Demo fallback must persist error review result to storage'
  );
  console.log('✓ Test 6 passed: Demo Sandbox Error Review Persistence');
  console.log('ALL transferMastery TESTS PASSED!');
})();
