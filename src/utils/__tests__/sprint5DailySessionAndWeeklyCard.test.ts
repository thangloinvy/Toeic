import type {
  ErrorBankRecord,
  ListeningRedoWithSubmission,
  QuestionRecord,
  SpeedReadingAttemptRecord,
  SpeedReadingTaskRecord,
  StudentRecord,
  StudentStructureClinicItem,
  SubmissionAnswerRecord,
  SubmissionRecord,
  VocabCardRecord,
} from '../../types';
import {
  buildDailyGuidedSessionPlan,
  DAILY_STAGE1_MAX_VOCAB,
  DAILY_STAGE2_MAX_ERRORS,
  DAILY_STAGE3_MAX_LISTENING_ITEMS,
  loadDailySessionProgress,
  markDailySessionFinished,
  recordDailySessionItemDone,
} from '../dailySessionPlanner';
import { getAttemptDateKey } from '../transferMasteryEngine';
import { buildWeeklyShareCard } from '../weeklyShareCardBuilder';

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

function setupMockStorage(): Map<string, string> {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
  (globalThis as unknown as { localStorage: Storage }).localStorage = mockStorage;
  if (typeof (globalThis as unknown as { window?: unknown }).window === 'undefined') {
    (globalThis as unknown as { window: { localStorage: Storage } }).window = {
      localStorage: mockStorage,
    };
  } else {
    ((globalThis as unknown as { window: { localStorage: Storage } }).window).localStorage =
      mockStorage;
  }
  return store;
}

console.log('Running sprint5DailySessionAndWeeklyCard.test.ts...');
setupMockStorage();

const NOW_ISO = '2026-12-08T10:00:00.000Z';
const NOW_MS = new Date(NOW_ISO).getTime();

function makeCard(idx: number, overrides: Partial<VocabCardRecord> = {}): VocabCardRecord {
  return {
    id: `vc-${idx}`,
    student_id: 'stu-1',
    word: `word${idx}`,
    common_trap_meaning: '',
    toeic_meaning: `nghĩa ${idx}`,
    example_sentence: `Example with word${idx}.`,
    source_label: 'Test',
    cohort: 'recent',
    status: 'approved',
    next_review_at: '2026-12-07T08:00:00.000Z',
    mastery_level: 1,
    en_to_vi_correct: 1,
    en_to_vi_wrong: 0,
    vi_to_en_correct: 0,
    vi_to_en_wrong: idx % 2 === 0 ? 2 : 0,
    created_at: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeErrorItem(
  idx: number,
  overrides: Partial<ErrorBankRecord> = {}
): ErrorBankRecord {
  return {
    id: `eb-${idx}`,
    student_id: 'stu-1',
    source_label: `Part 5 #${idx}`,
    part: 5,
    question_text: `Question ${idx}`,
    options: { A: 'optA', B: 'optB', C: 'optC', D: 'optD' },
    correct_option: 'A',
    explanation: 'Giải thích ngữ pháp',
    error_tags: ['p56_word_form'],
    primary_tag: 'p56_word_form',
    teacher_note: '',
    status: 'reviewing',
    consecutive_correct_count: 0,
    wrong_count: idx,
    visual_chunks: [],
    unlock_review_at: '2026-12-07T08:00:00.000Z',
    created_at: '2026-12-05T08:00:00.000Z',
    ...overrides,
  };
}

// ============================================================================
// TEST 1: Daily Session Planner caps (10 vocab / 5 error / 2 listening) & 24h lock filter
// ============================================================================
{
  const vocabCards = Array.from({ length: 16 }, (_, i) => makeCard(i + 1));
  vocabCards.push(
    makeCard(99, {
      id: 'vc-future',
      next_review_at: '2026-12-12T08:00:00.000Z',
    })
  );

  const errorItems = [
    ...Array.from({ length: 7 }, (_, i) => makeErrorItem(i + 1)),
    // Câu mới sai còn bị khóa 24h — phải bị loại khỏi Chặng 2
    makeErrorItem(90, {
      id: 'eb-locked-24h',
      status: 'new',
      unlock_review_at: '2026-12-09T09:00:00.000Z',
    }),
    // Câu tái phát — phải lên đầu Chặng 2
    makeErrorItem(91, {
      id: 'eb-relapsed',
      status: 'relapsed',
      wrong_count: 1,
      unlock_review_at: '2026-12-07T08:00:00.000Z',
    }),
  ];

  const listeningRedos: ListeningRedoWithSubmission[] = [
    {
      task: {
        id: 'lr-1',
        student_id: 'stu-1',
        title: 'Nghe 2 bước Part 2',
        track: 'toeic',
        max_hint_ratio: 0.25,
        listening_mask_mode: 'exam_standard',
        allow_student_toggle_mask: true,
        workflow_status: 'assigned',
        created_at: '2026-12-07T00:00:00.000Z',
        items: [
          {
            question_id: 'lq-1',
            question_order: 1,
            part: 2,
            part_label: 'Part 2',
            audio_url: 'https://example.com/1.mp3',
            audio_script: 'Where is the meeting? In Room B.',
            target_dictation_sentence: 'In Room B.',
            dictation_role_label_vi: 'Câu chốt',
            question_text: '',
            options: { A: '(A)', B: '(B)', C: '(C)' },
            correct_option: 'B',
            original_wrong_option: 'A',
            is_audio_letter_locked: true,
          },
          {
            question_id: 'lq-2',
            question_order: 2,
            part: 2,
            part_label: 'Part 2',
            audio_url: 'https://example.com/2.mp3',
            audio_script: 'When does it start? At nine.',
            target_dictation_sentence: 'At nine.',
            dictation_role_label_vi: 'Câu chốt',
            question_text: '',
            options: { A: '(A)', B: '(B)', C: '(C)' },
            correct_option: 'A',
            original_wrong_option: 'C',
            is_audio_letter_locked: true,
          },
          {
            question_id: 'lq-3',
            question_order: 3,
            part: 2,
            part_label: 'Part 2',
            audio_url: 'https://example.com/3.mp3',
            audio_script: 'Who called? Mr. Lee.',
            target_dictation_sentence: 'Mr. Lee.',
            dictation_role_label_vi: 'Câu chốt',
            question_text: '',
            options: { A: '(A)', B: '(B)', C: '(C)' },
            correct_option: 'C',
            original_wrong_option: 'A',
            is_audio_letter_locked: true,
          },
        ],
      },
      submission: null,
    },
  ];

  const plan = buildDailyGuidedSessionPlan({
    studentId: 'stu-1',
    vocabCards,
    errorItems,
    listeningRedos,
    nowMs: NOW_MS,
  });

  assert.equal(plan.stage1.items.length, DAILY_STAGE1_MAX_VOCAB, 'Stage 1 capped at 10');
  assert.ok(plan.stage1.activeRecallCount >= 5, 'Should prioritize active VI->EN cards');
  assert.ok(
    plan.stage1.items.every((it) => it.card.id !== 'vc-future'),
    'Future cards must be excluded'
  );

  assert.equal(plan.stage2.payload.mode, 'error_bank', 'Stage 2 uses unlocked error bank');
  if (plan.stage2.payload.mode === 'error_bank') {
    assert.equal(plan.stage2.payload.items.length, DAILY_STAGE2_MAX_ERRORS, 'Stage 2 capped at 5');
    assert.equal(plan.stage2.payload.items[0].id, 'eb-relapsed', 'Relapsed item comes first');
    assert.ok(
      plan.stage2.payload.items.every((eb) => eb.id !== 'eb-locked-24h'),
      'Locked <24h errors must be excluded'
    );
  }
  assert.equal(plan.stage2.lockedUnder24hErrorCount, 1);

  assert.equal(plan.stage3.payload.mode, 'listening_redo');
  if (plan.stage3.payload.mode === 'listening_redo') {
    assert.equal(
      plan.stage3.payload.targetItems.length,
      DAILY_STAGE3_MAX_LISTENING_ITEMS,
      'Stage 3 listening redo capped at 2 items'
    );
  }

  assert.equal(plan.activeStages.length, 3);
  assert.equal(plan.isAllClearToday, false);
  assert.ok(plan.estimatedTotalMinutes >= 10 && plan.estimatedTotalMinutes <= 15);
  console.log('✓ Test 1 passed: stage caps (10 / 5 / 2), 24h spacing lock & priority ordering');
}

// ============================================================================
// TEST 2: Empty-stage skipping & daily completion state persistence
// ============================================================================
{
  setupMockStorage();
  const clinic: StudentStructureClinicItem = {
    id: 'clinic-1',
    title: 'Phiếu cấu trúc Mệnh đề quan hệ',
    target_structure: 'Relative Clauses',
    cefr_or_band: '600+',
    track: 'toeic',
    status: 'published',
    target_class_ids: [],
    assigned_student_ids: ['stu-2'],
    theory_guide: {
      core_meaning_vi: 'Mệnh đề quan hệ',
      formulas: [],
      xray_mistakes: [],
      concept_check_questions: [],
    },
    practice_steps: {
      inline_choices: [],
      chunk_orderings: [],
      error_fixes: [],
      production_prompts: [],
    },
    trap_rules: {
      must_include_any: [],
      forbidden_words_or_phrases: [],
      forbid_double_be_verb: false,
      forbid_passive_infinitive: false,
      min_words: 8,
    },
    created_at: '2026-12-06T00:00:00.000Z',
    updated_at: '2026-12-06T00:00:00.000Z',
    submission: null,
  };

  // Không có câu yếu (hoặc toàn bộ đang bị khóa 24h) + 2 từ vựng + 1 clinic
  const plan = buildDailyGuidedSessionPlan({
    studentId: 'stu-2',
    vocabCards: [
      makeCard(1, { id: 'vc-s2-1', student_id: 'stu-2' }),
      makeCard(2, { id: 'vc-s2-2', student_id: 'stu-2' }),
    ],
    errorItems: [
      makeErrorItem(1, {
        id: 'eb-s2-locked',
        student_id: 'stu-2',
        status: 'new',
        unlock_review_at: '2026-12-09T08:00:00.000Z',
      }),
    ],
    structureClinics: [clinic],
    nowMs: NOW_MS,
  });

  assert.equal(plan.stage1.skipped, false);
  assert.equal(plan.stage2.skipped, true, 'Empty Stage 2 must be skipped automatically');
  assert.equal(plan.stage2.status, 'skipped');
  assert.equal(plan.stage3.skipped, false);
  assert.equal(plan.stage3.payload.mode, 'structure_clinic');
  assert.equal(plan.activeStages.length, 2, 'Only active non-empty stages included');

  // Ghi nhận học sinh hoàn thành xong từng mục & kết thúc phiên
  const dateKey = getAttemptDateKey(NOW_ISO);
  recordDailySessionItemDone('stu-2', dateKey, {
    vocabCardId: 'vc-s2-1',
    vocabDirection: 'vi_media_to_en',
  }, NOW_ISO);
  recordDailySessionItemDone('stu-2', dateKey, {
    vocabCardId: 'vc-s2-2',
    vocabDirection: 'en_to_vi',
  }, NOW_ISO);
  recordDailySessionItemDone('stu-2', dateKey, {
    stage3ItemIds: ['clinic:clinic-1'],
  }, NOW_ISO);
  markDailySessionFinished('stu-2', dateKey, NOW_ISO);

  const afterDonePlan = buildDailyGuidedSessionPlan({
    studentId: 'stu-2',
    vocabCards: [
      makeCard(1, { id: 'vc-s2-1', student_id: 'stu-2' }),
      makeCard(2, { id: 'vc-s2-2', student_id: 'stu-2' }),
    ],
    errorItems: [],
    structureClinics: [clinic],
    persistedProgress: loadDailySessionProgress('stu-2', dateKey),
    nowMs: NOW_MS,
  });

  assert.equal(afterDonePlan.isAllClearToday, true);
  assert.equal(afterDonePlan.hasCompletedSessionToday, true);
  assert.equal(afterDonePlan.stage1.status, 'completed');
  assert.equal(afterDonePlan.stage3.status, 'completed');
  console.log('✓ Test 2 passed: empty-stage skipping & all-clear completion persistence');
}

// ============================================================================
// TEST 3: Speed reading fallback when no listening redo or clinic
// ============================================================================
{
  const srTask: SpeedReadingTaskRecord = {
    id: 'sr-1',
    title: 'Đọc nhanh hợp đồng',
    topic: 'Business',
    cefr_level: 'B1',
    track: 'toeic',
    status: 'published',
    passage_text: 'Sample passage '.repeat(40),
    word_count: 160,
    enabled_modes: {
      guided_pacer: false,
      timed_wpm: true,
      skim_scan: false,
      sequence_order: ['timed_wpm'],
    },
    pacer_config: { initial_wpm: 160, target_wpm: 220, unit_mode: 'chunk' },
    comprehension_questions: [],
    scan_items: [],
    target_class_ids: [],
    assigned_student_ids: ['stu-3'],
    allow_self_practice: false,
    created_at: '2026-12-06T00:00:00.000Z',
  };
  const attemptsDone: SpeedReadingAttemptRecord[] = [];
  const plan = buildDailyGuidedSessionPlan({
    studentId: 'stu-3',
    speedTasks: [srTask],
    speedAttempts: attemptsDone,
    nowMs: NOW_MS,
  });
  assert.equal(plan.stage1.skipped, true);
  assert.equal(plan.stage2.skipped, true);
  assert.equal(plan.stage3.payload.mode, 'speed_reading');
  assert.equal(plan.activeStages.length, 1);

  const emptyPlan = buildDailyGuidedSessionPlan({
    studentId: 'stu-3',
    speedTasks: [srTask],
    speedAttempts: [
      {
        id: 'att-1',
        task_id: 'sr-1',
        student_id: 'stu-3',
        attempt_context: 'homework',
        reading_seconds: 50,
        wpm_score: 192,
        comprehension_correct: 3,
        comprehension_total: 4,
        comprehension_pct: 75,
        scan_correct: 0,
        scan_total: 0,
        scan_avg_seconds: 0,
        is_suspicious_wpm: false,
        tab_switch_count: 0,
        created_at: NOW_ISO,
      },
    ],
    nowMs: NOW_MS,
  });
  assert.equal(emptyPlan.isAllClearToday, true);
  console.log('✓ Test 3 passed: speed reading fallback & empty state');
}

// ============================================================================
// TEST 4: Weekly Share Card (2-week delta comparisons + student isolation)
// ============================================================================
{
  const student: StudentRecord = {
    id: 'stu-weekly-2w',
    name: 'Minh Khôi',
    pin_code: '4601',
    current_listening: 320,
    current_reading: 290,
    target_score: 700,
    created_at: '2026-11-01T00:00:00.000Z',
  };
  const otherStudent: StudentRecord = {
    id: 'stu-other',
    name: 'Học sinh khác',
    pin_code: '9999',
    current_listening: 200,
    current_reading: 200,
    target_score: 500,
    created_at: '2026-11-01T00:00:00.000Z',
  };

  const questions: QuestionRecord[] = [1, 2, 3].map((i) => ({
    id: `q-p5-${i}`,
    assignment_id: 'asg-1',
    order_index: i,
    part: 5,
    source_label: `P5-${i}`,
    question_text: `Q${i}`,
    options: { A: 'a', B: 'b', C: 'c', D: 'd' },
    correct_option: 'A',
    explanation: '',
  }));

  const submissions: SubmissionRecord[] = [
    {
      id: 'sub-prev',
      assignment_id: 'asg-1',
      student_id: student.id,
      started_at: '2026-11-28T09:00:00.000Z',
      submitted_at: '2026-11-28T09:10:00.000Z', // 10 ngày trước -> tuần trước
      total_seconds: 120,
      score_correct: 2,
      score_total: 3,
      tab_switch_count: 0,
      time_log_by_part: {},
      status: 'reviewed',
    },
    {
      id: 'sub-cur-1',
      assignment_id: 'asg-1',
      student_id: student.id,
      started_at: '2026-12-05T09:00:00.000Z',
      submitted_at: '2026-12-05T09:05:00.000Z', // 3 ngày trước -> tuần này
      total_seconds: 60,
      score_correct: 3,
      score_total: 3,
      tab_switch_count: 0,
      time_log_by_part: {},
      status: 'reviewed',
    },
    {
      id: 'sub-other',
      assignment_id: 'asg-1',
      student_id: otherStudent.id,
      started_at: '2026-12-06T09:00:00.000Z',
      submitted_at: '2026-12-06T09:05:00.000Z',
      total_seconds: 50,
      score_correct: 0,
      score_total: 3,
      tab_switch_count: 0,
      time_log_by_part: {},
      status: 'reviewed',
    },
  ];

  const submissionAnswers: SubmissionAnswerRecord[] = [
    // Tuần trước: Part 5 chậm (40s/câu), khoanh đại 1/3 (33.3%)
    { id: 'sa-p1', submission_id: 'sub-prev', question_id: 'q-p5-1', selected_option: 'A', is_correct: true, is_lucky_guess: true, time_spent_seconds: 40, answer_change_count: 0, audio_replay_count: 0 },
    { id: 'sa-p2', submission_id: 'sub-prev', question_id: 'q-p5-2', selected_option: 'A', is_correct: true, is_lucky_guess: false, time_spent_seconds: 40, answer_change_count: 0, audio_replay_count: 0 },
    { id: 'sa-p3', submission_id: 'sub-prev', question_id: 'q-p5-3', selected_option: 'B', is_correct: false, is_lucky_guess: false, time_spent_seconds: 40, answer_change_count: 0, audio_replay_count: 0 },
    // Tuần này: Part 5 nhanh hơn (24s/câu), 0% khoanh đại
    { id: 'sa-c1', submission_id: 'sub-cur-1', question_id: 'q-p5-1', selected_option: 'A', is_correct: true, is_lucky_guess: false, time_spent_seconds: 24, answer_change_count: 0, audio_replay_count: 0 },
    { id: 'sa-c2', submission_id: 'sub-cur-1', question_id: 'q-p5-2', selected_option: 'A', is_correct: true, is_lucky_guess: false, time_spent_seconds: 24, answer_change_count: 0, audio_replay_count: 0 },
    { id: 'sa-c3', submission_id: 'sub-cur-1', question_id: 'q-p5-3', selected_option: 'A', is_correct: true, is_lucky_guess: false, time_spent_seconds: 24, answer_change_count: 0, audio_replay_count: 0 },
    // Dữ liệu HS khác phải bị cô lập
    { id: 'sa-o1', submission_id: 'sub-other', question_id: 'q-p5-1', selected_option: 'D', is_correct: false, is_lucky_guess: true, time_spent_seconds: 99, answer_change_count: 0, audio_replay_count: 0 },
  ];

  const errorBank: ErrorBankRecord[] = [
    makeErrorItem(1, {
      id: 'eb-m-1',
      student_id: student.id,
      status: 'mastered',
      mastered_at: '2026-12-06T12:00:00.000Z',
    }),
    makeErrorItem(2, {
      id: 'eb-r-1',
      student_id: student.id,
      status: 'resolved',
      resolved_at: '2026-12-07T12:00:00.000Z',
    }),
    makeErrorItem(3, {
      id: 'eb-open-1',
      student_id: student.id,
      part: 5,
      primary_tag: 'p56_verb_tense_voice',
      error_tags: ['p56_verb_tense_voice'],
      status: 'reviewing',
    }),
  ];

  const vocabCards: VocabCardRecord[] = [
    makeCard(1, {
      student_id: student.id,
      mastery_level: 2,
      next_review_at: '2026-12-11T08:00:00.000Z',
      last_reviewed_at: '2026-12-07T15:00:00.000Z',
    }),
  ];

  const card = buildWeeklyShareCard(
    student,
    {
      allStudents: [student, otherStudent],
      questions,
      submissions,
      submissionAnswers,
      errorBank,
      vocabCards,
    },
    { nowIso: NOW_ISO }
  );

  assert.equal(card.deltas.hasPriorWeekBaseline, true);
  assert.equal(card.volume.completedTasksCount, 1);
  assert.equal(card.volume.answeredQuestionsCount, 3);
  assert.equal(card.volume.vocabReviewedThisWeekCount, 1);
  assert.equal(card.volume.activeDaysCount, 3); // 05/12, 06/12, 07/12
  assert.equal(card.deltas.part5SpeedGainSeconds, 16);
  assert.ok(
    card.highlights.some((h) => h.includes('33.3%') && h.includes('0%')),
    'Must highlight lucky guess reduction A% -> B%'
  );
  assert.ok(
    card.highlights.some((h) => h.includes('16 giây/câu')),
    'Must highlight Part 5 speed improvement'
  );
  assert.ok(
    card.nextWeekFocus.length >= 1 && card.nextWeekFocus.length <= 2,
    'Next week focus must have 1-2 items'
  );
  assert.ok(
    !card.summaryMessageText.includes('p56_verb_tense_voice'),
    'Must never expose internal tag IDs in parent/student share text'
  );
  console.log('✓ Test 4 passed: Weekly Share Card 2-week comparisons & student isolation');
}

// ============================================================================
// TEST 5: Brand-new week-1 student (0 prior week data, and zero-activity edge case)
// ============================================================================
{
  const newStudent: StudentRecord = {
    id: 'stu-brand-new',
    name: 'Bé Mới',
    pin_code: '1122',
    current_listening: 200,
    current_reading: 200,
    target_score: 550,
    created_at: '2026-12-07T00:00:00.000Z',
  };

  // Case 5a: Tuần đầu tiên có 1 bài nộp nhỏ, 0 bài tuần trước
  const week1Card = buildWeeklyShareCard(
    newStudent,
    {
      errorBank: [],
      submissions: [
        {
          id: 'sub-w1',
          assignment_id: 'asg-w1',
          student_id: newStudent.id,
          started_at: '2026-12-07T09:00:00.000Z',
          submitted_at: '2026-12-07T09:08:00.000Z',
          total_seconds: 120,
          score_correct: 4,
          score_total: 5,
          tab_switch_count: 0,
          time_log_by_part: {},
          status: 'reviewed',
        },
      ],
      submissionAnswers: [],
      vocabCards: [],
    },
    { nowIso: NOW_ISO }
  );

  assert.equal(week1Card.deltas.hasPriorWeekBaseline, false);
  assert.ok(
    !week1Card.summaryMessageText.includes('NaN') &&
      !week1Card.summaryMessageText.includes('undefined'),
    'Week 1 card must never contain NaN/undefined'
  );
  assert.ok(
    week1Card.highlights.some((h) => h.includes('tuần khởi động đầu tiên') && h.includes('80%')),
    'Week 1 card uses safe baseline wording instead of fake delta comparison'
  );

  // Case 5b: Học sinh mới tạo chưa có bất kỳ dữ liệu nào
  const zeroCard = buildWeeklyShareCard(
    newStudent,
    { errorBank: [], submissions: [], submissionAnswers: [], vocabCards: [] },
    { nowIso: NOW_ISO }
  );
  assert.equal(zeroCard.deltas.hasPriorWeekBaseline, false);
  assert.equal(zeroCard.hasAnyCurrentWeekActivity, false);
  assert.ok(zeroCard.highlights.length >= 1);
  assert.ok(zeroCard.nextWeekFocus.length >= 1);
  assert.ok(!zeroCard.summaryMessageText.includes('NaN'));
  console.log('✓ Test 5 passed: Safe fallback for brand-new week-1 & zero-activity students');
}
