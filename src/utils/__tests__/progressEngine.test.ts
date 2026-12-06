import {
  buildMilestoneMarkdownSection,
  buildMilestoneZaloSummary,
  buildStudentProgressSummaryFromWorkspace,
  calculateStudentProgress,
  pickStudentNextActions,
} from '../progressEngine';
import { StudentProgressSummary, WorkspaceSnapshot } from '../../types';

const assert = {
  ok(cond: unknown, msg = 'Assertion failed') {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string) {
    if (actual !== expected) {
      throw new Error(msg ?? `Expected ${String(expected)}, got ${String(actual)}`);
    }
  },
};

function makeBaseSummary(
  overrides: Partial<StudentProgressSummary> = {}
): StudentProgressSummary {
  return {
    student_profile: {
      id: 'stu-test',
      name: 'Huy',
      baseline_listening: 300,
      baseline_reading: 160,
      current_listening: 300,
      current_reading: 160,
      target_score: 600,
      buffer_target_score: 650,
      target_listening: 395,
      target_reading: 255,
      completed_sessions: 1,
      total_sessions: 30,
      vocab_goal_count: 200,
      ...(overrides.student_profile ?? {}),
    },
    checkpoints: overrides.checkpoints ?? [],
    cbt_metrics: {
      parts: {},
      part5_avg_seconds: null,
      part5_question_count: 0,
      part7_avg_seconds: null,
      total_answered_questions: 0,
      total_submissions: 0,
      global_lucky_guess_rate: 0,
      recent_lucky_guess_rate: 0,
      last_submission_at: null,
      submissions_last_14_days: 1,
      ...(overrides.cbt_metrics ?? {}),
    },
    error_bank_summary: {
      total_errors: 0,
      mastered_count: 0,
      active_count: 0,
      verified_count: 0,
      repeat_error_count: 0,
      ...(overrides.error_bank_summary ?? {}),
    },
    vocab_habit_summary: {
      approved_total: 0,
      mastered_vocab_count: 0,
      overdue_srs_count: 0,
      gravity_recent_accuracy: null,
      gravity_games_count: 0,
      ...(overrides.vocab_habit_summary ?? {}),
    },
    reading_habit_summary: {
      total_assigned_sections: 0,
      completed_sections_count: 0,
      ...(overrides.reading_habit_summary ?? {}),
    },
  };
}

function assertNoNaNDeep(obj: unknown, path = 'root'): void {
  if (typeof obj === 'number') {
    assert.ok(Number.isFinite(obj), `Expected finite number at ${path}, got ${obj}`);
    return;
  }
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => assertNoNaNDeep(v, `${path}[${i}]`));
    return;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      assertNoNaNDeep(v, `${path}.${k}`);
    }
  }
}

console.log('Running progressEngine.test.ts...');

// ============================================================================
// Test 1 – Dữ liệu hiện tại của Huy (sau Buổi 1)
// Baseline 460, target 600, buffer 650, Part 5 TB 43s/câu, Gravity 42%, 0 mastered, 0 reading
// ============================================================================
{
  const s1Summary = makeBaseSummary({
    student_profile: {
      id: 'stu-huy',
      name: 'Huy',
      baseline_listening: 300,
      baseline_reading: 160,
      current_listening: 300,
      current_reading: 160,
      target_score: 600,
      buffer_target_score: 650,
      target_listening: 395,
      target_reading: 255,
      completed_sessions: 1,
      total_sessions: 30,
      vocab_goal_count: 200,
    },
    cbt_metrics: {
      parts: {
        '5': {
          part: 5,
          answered: 15,
          raw_correct: 9,
          real_correct_credits: 9,
          lucky_guess_count: 0,
          raw_accuracy: 60,
          real_accuracy: 60,
          avg_seconds: 43,
        },
        '7': {
          part: 7,
          answered: 10,
          raw_correct: 2,
          real_correct_credits: 2,
          lucky_guess_count: 0,
          raw_accuracy: 20,
          real_accuracy: 20,
          avg_seconds: 70,
        },
      },
      part5_avg_seconds: 43,
      part5_question_count: 15,
      part7_avg_seconds: 70,
      total_answered_questions: 25,
      total_submissions: 1,
      global_lucky_guess_rate: 10,
      recent_lucky_guess_rate: 10,
      last_submission_at: new Date().toISOString(),
      submissions_last_14_days: 1,
    },
    error_bank_summary: {
      total_errors: 14,
      mastered_count: 0,
      active_count: 14,
      verified_count: 14,
      repeat_error_count: 2,
    },
    vocab_habit_summary: {
      approved_total: 20,
      mastered_vocab_count: 4,
      overdue_srs_count: 0,
      gravity_recent_accuracy: 42,
      gravity_games_count: 1,
    },
    reading_habit_summary: {
      total_assigned_sections: 14,
      completed_sections_count: 0,
    },
  });

  const res = calculateStudentProgress(s1Summary);
  assertNoNaNDeep(res);
  assert.equal(res.pillars.scorePillar.score, 0, 'Test 1: scorePillar must be 0');
  assert.equal(res.pillars.cbtSkillsPillar.part5SpeedScore, 0, 'Test 1: part5Speed must be 0 at 43s');
  assert.equal(res.currentMilestone.id, 'M0', 'Test 1: Huy starts at M0');
  assert.equal(res.nextMilestone?.id, 'M1', 'Test 1: Next milestone is M1');
  assert.ok(res.totalPercent >= 0 && res.totalPercent <= 6, `Test 1: totalPercent ${res.totalPercent} should be ~1-5%`);

  const p5Flag = res.redFlags.find((f) => f.id === 'flag_slow_part5');
  assert.ok(p5Flag, 'Test 1: flag_slow_part5 should trigger at 43s');
  assert.equal(p5Flag?.severity, 'warning', 'Test 1: flag_slow_part5 should be warning at session 1');
  assert.ok(res.nextGateChecklist.length > 0, 'Test 1: M1 gate checklist should be populated');
  assert.ok(pickStudentNextActions(res).length > 0, 'Test 1: student next actions populated');
  console.log('✓ Test 1 passed:', { totalPercent: res.totalPercent, flags: res.redFlags.map((f) => f.severity) });
}

// ============================================================================
// Test 2 – Ghi nhận điểm Mốc 1 (510đ) + cải thiện tốc độ & Error Bank
// Mini-test 510đ (320/190), P5 TB 30s, mastered 5/20, Gravity 80%, 3/14 Ellis Island
// ============================================================================
{
  const s2Summary = makeBaseSummary({
    student_profile: {
      id: 'stu-huy',
      name: 'Huy',
      baseline_listening: 300,
      baseline_reading: 160,
      current_listening: 320,
      current_reading: 190,
      target_score: 600,
      buffer_target_score: 650,
      target_listening: 395,
      target_reading: 255,
      completed_sessions: 6,
      total_sessions: 30,
      vocab_goal_count: 200,
    },
    checkpoints: [
      {
        id: 'cp-m1',
        student_id: 'stu-huy',
        checkpoint_type: 'mini_test',
        session_number: 6,
        title: 'Mini-test Hết Tuần 2',
        listening_score: 320,
        reading_score: 190,
        total_score: 510,
        lucky_guess_rate: 10,
        is_official_full_test: false,
        note: 'Đạt Mốc 1',
        recorded_at: new Date().toISOString(),
      },
    ],
    cbt_metrics: {
      parts: {
        '2': {
          part: 2,
          answered: 25,
          raw_correct: 17,
          real_correct_credits: 17,
          lucky_guess_count: 0,
          raw_accuracy: 68,
          real_accuracy: 68,
          avg_seconds: 12,
        },
        '5': {
          part: 5,
          answered: 30,
          raw_correct: 21,
          real_correct_credits: 21,
          lucky_guess_count: 0,
          raw_accuracy: 70,
          real_accuracy: 70,
          avg_seconds: 30,
        },
        '7': {
          part: 7,
          answered: 20,
          raw_correct: 8,
          real_correct_credits: 8,
          lucky_guess_count: 0,
          raw_accuracy: 40,
          real_accuracy: 40,
          avg_seconds: 55,
        },
      },
      part5_avg_seconds: 30,
      part5_question_count: 30,
      part7_avg_seconds: 55,
      total_answered_questions: 75,
      total_submissions: 4,
      global_lucky_guess_rate: 10,
      recent_lucky_guess_rate: 8,
      last_submission_at: new Date().toISOString(),
      submissions_last_14_days: 4,
    },
    error_bank_summary: {
      total_errors: 20,
      mastered_count: 5,
      active_count: 15,
      verified_count: 18,
      repeat_error_count: 3,
    },
    vocab_habit_summary: {
      approved_total: 60,
      mastered_vocab_count: 30,
      overdue_srs_count: 2,
      gravity_recent_accuracy: 80,
      gravity_games_count: 3,
    },
    reading_habit_summary: {
      total_assigned_sections: 14,
      completed_sections_count: 3,
    },
  });

  const res = calculateStudentProgress(s2Summary);
  assertNoNaNDeep(res);
  assert.ok(res.totalPercent >= 20 && res.totalPercent < 45, `Test 2: expected 20 <= ${res.totalPercent} < 45`);
  assert.equal(res.currentMilestone.id, 'M1', 'Test 2: should advance to M1');
  assert.equal(res.nextMilestone?.id, 'M2', 'Test 2: next milestone should be M2');
  assert.equal(res.isMilestoneHeld, false, 'Test 2: no blocking flag holds milestone');
  console.log('✓ Test 2 passed:', { totalPercent: res.totalPercent, currentMilestone: res.currentMilestone.id });
}

// ============================================================================
// Test 3 – Kích hoạt Cờ đỏ giữ mốc (recent_lucky_guess_rate = 25%)
// ============================================================================
{
  const s3Summary = makeBaseSummary({
    student_profile: {
      id: 'stu-huy',
      name: 'Huy',
      baseline_listening: 300,
      baseline_reading: 160,
      current_listening: 330,
      current_reading: 200,
      target_score: 600,
      buffer_target_score: 650,
      target_listening: 395,
      target_reading: 255,
      completed_sessions: 7,
      total_sessions: 30,
      vocab_goal_count: 200,
    },
    checkpoints: [
      {
        id: 'cp-m1b',
        student_id: 'stu-huy',
        checkpoint_type: 'mini_test',
        session_number: 7,
        title: 'Mini-test Buổi 7',
        listening_score: 330,
        reading_score: 200,
        total_score: 530,
        lucky_guess_rate: 12,
        is_official_full_test: false,
        note: null,
        recorded_at: new Date().toISOString(),
      },
    ],
    cbt_metrics: {
      parts: {
        '5': {
          part: 5,
          answered: 20,
          raw_correct: 14,
          real_correct_credits: 12,
          lucky_guess_count: 5,
          raw_accuracy: 70,
          real_accuracy: 60,
          avg_seconds: 28,
        },
      },
      part5_avg_seconds: 28,
      part5_question_count: 20,
      part7_avg_seconds: null,
      total_answered_questions: 20,
      total_submissions: 2,
      global_lucky_guess_rate: 25,
      recent_lucky_guess_rate: 25,
      last_submission_at: new Date().toISOString(),
      submissions_last_14_days: 2,
    },
    error_bank_summary: {
      total_errors: 15,
      mastered_count: 5,
      active_count: 10,
      verified_count: 15,
      repeat_error_count: 1,
    },
  });

  const res = calculateStudentProgress(s3Summary);
  assertNoNaNDeep(res);
  const luckyFlag = res.redFlags.find((f) => f.id === 'flag_high_lucky_guess');
  assert.ok(luckyFlag, 'Test 3: flag_high_lucky_guess must appear');
  assert.equal(luckyFlag?.severity, 'blocking', 'Test 3: flag_high_lucky_guess must be blocking');
  assert.equal(res.isMilestoneHeld, true, 'Test 3: isMilestoneHeld must be true');
  assert.equal(res.currentMilestone.id, 'M0', 'Test 3: milestone held down from M1 to M0');
  console.log('✓ Test 3 passed:', { totalPercent: res.totalPercent, isMilestoneHeld: res.isMilestoneHeld });
}

// ============================================================================
// Test 4 – Chặn trần 100% chưa đủ 2 Full Test & Mở khóa 100% với 2 Full Test ≥ 645đ
// ============================================================================
{
  const highMetrics = {
    cbt_metrics: {
      parts: {
        '2': { part: 2 as const, answered: 50, raw_correct: 42, real_correct_credits: 42, lucky_guess_count: 0, raw_accuracy: 84, real_accuracy: 84, avg_seconds: 10 },
        '5': { part: 5 as const, answered: 60, raw_correct: 50, real_correct_credits: 50, lucky_guess_count: 0, raw_accuracy: 83, real_accuracy: 83, avg_seconds: 23 },
        '7': { part: 7 as const, answered: 60, raw_correct: 40, real_correct_credits: 40, lucky_guess_count: 0, raw_accuracy: 67, real_accuracy: 67, avg_seconds: 48 },
      },
      part5_avg_seconds: 23,
      part5_question_count: 60,
      part7_avg_seconds: 48,
      total_answered_questions: 170,
      total_submissions: 12,
      global_lucky_guess_rate: 5,
      recent_lucky_guess_rate: 4,
      last_submission_at: new Date().toISOString(),
      submissions_last_14_days: 5,
    },
    error_bank_summary: {
      total_errors: 30,
      mastered_count: 30,
      active_count: 0,
      verified_count: 30,
      repeat_error_count: 0,
    },
    vocab_habit_summary: {
      approved_total: 220,
      mastered_vocab_count: 205,
      overdue_srs_count: 0,
      gravity_recent_accuracy: 92,
      gravity_games_count: 8,
    },
    reading_habit_summary: {
      total_assigned_sections: 14,
      completed_sections_count: 14,
    },
  };

  // 4A: Mới có 1 bài Full Test 650đ -> bị kẹp trần 94%
  const oneFullTest = calculateStudentProgress(
    makeBaseSummary({
      ...highMetrics,
      student_profile: {
        id: 'stu-huy',
        name: 'Huy',
        baseline_listening: 300,
        baseline_reading: 160,
        current_listening: 395,
        current_reading: 255,
        target_score: 600,
        buffer_target_score: 650,
        target_listening: 395,
        target_reading: 255,
        completed_sessions: 28,
        total_sessions: 30,
        vocab_goal_count: 200,
      },
      checkpoints: [
        {
          id: 'ft-1',
          student_id: 'stu-huy',
          checkpoint_type: 'full_test',
          session_number: 28,
          title: 'Full Test Lần 1',
          listening_score: 395,
          reading_score: 255,
          total_score: 650,
          lucky_guess_rate: 4,
          is_official_full_test: true,
          note: null,
          recorded_at: '2026-12-01T10:00:00.000Z',
        },
      ],
    })
  );

  assert.equal(oneFullTest.totalPercent, 94, 'Test 4A: 1 Full Test >= 645 must cap totalPercent at 94');
  assert.equal(oneFullTest.antiPrematureCapActive, true, 'Test 4A: antiPrematureCapActive must be true');
  assert.ok(
    oneFullTest.antiPrematureCapMessage?.includes('645'),
    'Test 4A: antiPrematureCapMessage must mention 645 threshold'
  );
  assert.equal(oneFullTest.currentMilestone.id, 'M4', 'Test 4A: stays at M4 until 2nd Full Test');

  // 4B: Thêm bài Full Test thứ 2 đạt 650đ (lệch 0 <= 20đ, không cờ đỏ) -> mở khóa 100% · M5
  const twoFullTests = calculateStudentProgress(
    makeBaseSummary({
      ...highMetrics,
      student_profile: {
        id: 'stu-huy',
        name: 'Huy',
        baseline_listening: 300,
        baseline_reading: 160,
        current_listening: 395,
        current_reading: 255,
        target_score: 600,
        buffer_target_score: 650,
        target_listening: 395,
        target_reading: 255,
        completed_sessions: 30,
        total_sessions: 30,
        vocab_goal_count: 200,
      },
      checkpoints: [
        {
          id: 'ft-2',
          student_id: 'stu-huy',
          checkpoint_type: 'full_test',
          session_number: 30,
          title: 'Full Test Lần 2',
          listening_score: 395,
          reading_score: 255,
          total_score: 650,
          lucky_guess_rate: 4,
          is_official_full_test: true,
          note: null,
          recorded_at: '2026-12-05T10:00:00.000Z',
        },
        {
          id: 'ft-1',
          student_id: 'stu-huy',
          checkpoint_type: 'full_test',
          session_number: 28,
          title: 'Full Test Lần 1',
          listening_score: 390,
          reading_score: 255,
          total_score: 645,
          lucky_guess_rate: 5,
          is_official_full_test: true,
          note: null,
          recorded_at: '2026-12-01T10:00:00.000Z',
        },
      ],
    })
  );

  assert.equal(twoFullTests.totalPercent, 100, 'Test 4B: 2 consecutive Full Tests >= 645 unlock 100%');
  assert.equal(twoFullTests.antiPrematureCapActive, false);
  assert.equal(twoFullTests.currentMilestone.id, 'M5', 'Test 4B: reaches M5');
  assert.ok(buildMilestoneMarkdownSection(twoFullTests).includes('100.0%'));
  assert.ok(buildMilestoneZaloSummary(twoFullTests).includes('100.0%'));
  console.log('✓ Test 4 passed:', {
    cappedAt: oneFullTest.totalPercent,
    unlockedAt: twoFullTests.totalPercent,
  });
}

// ============================================================================
// Test 5 – Học sinh mới hoàn toàn (0 bài nộp, 0 lỗi, 0 từ vựng, current 0/0)
// ============================================================================
{
  const emptyWorkspace: WorkspaceSnapshot = {
    students: [
      {
        id: 'stu-empty',
        name: 'Học sinh Mới',
        pin_code: '9999',
        current_listening: 0,
        current_reading: 0,
        target_score: 600,
        created_at: new Date().toISOString(),
      },
    ],
    checkpoints: [],
    studentScoreCheckpoints: [],
    folders: [],
    assignments: [],
    questions: [],
    submissions: [],
    submissionAnswers: [],
    errorBank: [],
    vocabCards: [],
    vocabLibrary: [],
    vocabGameSessions: [],
    readingBooks: [],
    readingSections: [],
    readingActivities: [],
    readingSubmissions: [],
  };

  const summary = buildStudentProgressSummaryFromWorkspace(emptyWorkspace, 'stu-empty');
  assert.ok(summary, 'Test 5: summary should not be null');
  const res = calculateStudentProgress(summary!);
  assertNoNaNDeep(res);
  assert.equal(res.totalPercent, 0, 'Test 5: brand-new student must have clean 0%');
  assert.equal(res.currentMilestone.id, 'M0');
  assert.equal(res.isMilestoneHeld, false);
  console.log('✓ Test 5 passed:', { totalPercent: res.totalPercent, currentMilestone: res.currentMilestone.id });
}

console.log('ALL progressEngine TESTS PASSED!');
