import assert from 'node:assert/strict';
import { dataService } from '../../services/dataService';
import {
  demoSubmitStudentExam,
  loadDemoSnapshot,
  resetDemoSnapshot,
  saveDemoSnapshot,
} from '../../services/demoStore';
import type {
  ErrorBankRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
} from '../../types';
import {
  normalizeLocalInterventionsForCloudMigration,
  readErrorInterventions,
  recordErrorInterventions,
} from '../errorInterventionStore';
import {
  buildLessonAgenda,
  LESSON_AGENDA_PRESETS,
} from '../lessonAgendaBuilder';
import {
  buildTwinQuestionPrompt,
  buildTwinVerificationAssignmentPayload,
  parseTwinQuestionsInput,
} from '../twinQuestionGenerator';

function makeMockStorage() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

function installStorage() {
  const storage = makeMockStorage();
  (globalThis as unknown as { localStorage?: Storage }).localStorage =
    storage as unknown as Storage;
  (globalThis as unknown as { window?: { localStorage: Storage } }).window = {
    localStorage: storage as unknown as Storage,
  };
  return storage;
}

function makeErrorItem(
  id: string,
  overrides: Partial<ErrorBankRecord> = {}
): ErrorBankRecord {
  return {
    id,
    student_id: 'stu-1',
    question_id: `q-${id}`,
    assignment_id: 'asg-1',
    source_label: `ETS Q${id}`,
    part: 5,
    question_text: `Sample TOEIC question stem ${id} regarding project schedule.`,
    options: {
      A: 'schedule',
      B: 'scheduled',
      C: 'scheduling',
      D: 'schedules',
    },
    correct_option: 'B',
    selected_option: 'A',
    last_selected_option: 'A',
    explanation: 'Need past participle passive modifier.',
    error_tags: ['p56_word_form'],
    primary_tag: 'p56_word_form',
    teacher_note: '',
    status: 'new',
    consecutive_correct_count: 0,
    visual_chunks: [],
    created_at: '2026-12-08T08:00:00.000Z',
    ...overrides,
  };
}

async function runTests() {
  console.log('Running sprint4LessonAgendaAndTwinGenerator.test.ts...');
  installStorage();

  // Test 1: Priority ordering (relapsed > changed_right_wrong > lucky_guess > repeated unintervened > plain)
  {
    const sub: SubmissionRecord = {
      id: 'sub-1',
      assignment_id: 'asg-1',
      student_id: 'stu-1',
      started_at: '2026-12-08T08:00:00.000Z',
      submitted_at: '2026-12-08T08:15:00.000Z',
      total_seconds: 300,
      score_correct: 1,
      score_total: 5,
      tab_switch_count: 0,
      time_log_by_part: {},
      status: 'submitted',
    };

    const saChanged: SubmissionAnswerRecord = {
      id: 'sa-1',
      submission_id: 'sub-1',
      question_id: 'q-changed',
      selected_option: 'A',
      initial_option: 'B', // changed Right (B) -> Wrong (A)
      is_correct: false,
      is_lucky_guess: false,
      time_spent_seconds: 74,
      answer_change_count: 1,
      audio_replay_count: 0,
    };

    const ePlain = makeErrorItem('plain', {
      status: 'resolved',
      primary_tag: 'p56_conj_prep',
      error_tags: ['p56_conj_prep'],
      question_id: 'q-plain',
    });
    const eRepeat1 = makeErrorItem('rep1', {
      primary_tag: 'p56_vocab_context',
      error_tags: ['p56_vocab_context'],
      wrong_count: 2,
      question_id: 'q-rep1',
    });
    const eRepeat2 = makeErrorItem('rep2', {
      primary_tag: 'p56_vocab_context',
      error_tags: ['p56_vocab_context'],
      wrong_count: 2,
      question_id: 'q-rep2',
    });
    const eLucky = makeErrorItem('lucky', {
      primary_tag: 'p2_indirect_response',
      error_tags: ['p2_indirect_response'],
      part: 2,
      last_is_lucky_guess: true,
      question_id: 'q-lucky',
    });
    const eChanged = makeErrorItem('changed', {
      primary_tag: 'p56_verb_tense_voice',
      error_tags: ['p56_verb_tense_voice'],
      last_time_spent_seconds: 74,
      question_id: 'q-changed',
    });
    const eRelapsed = makeErrorItem('relapsed', {
      primary_tag: 'p56_word_form',
      error_tags: ['p56_word_form'],
      status: 'relapsed',
      wrong_count: 2,
      question_id: 'q-relapsed',
    });
    const eMastered = makeErrorItem('mastered', {
      status: 'mastered',
      question_id: 'q-mastered',
    });

    const result = buildLessonAgenda({
      studentId: 'stu-1',
      errorBank: [
        ePlain,
        eRepeat1,
        eRepeat2,
        eLucky,
        eChanged,
        eRelapsed,
        eMastered,
      ],
      preset: 'standard_30m',
      submissions: [sub],
      submissionAnswers: [saChanged],
      interventionsMap: {},
      taughtMap: {},
    });

    // Mastered must never enter agenda
    assert.equal(
      result.items.some((it) => it.error.id === 'mastered'),
      false
    );
    assert.equal(result.items[0].error.id, 'relapsed');
    assert.match(result.items[0].primaryReasonBadge, /Tái phát lỗi lần 2/);

    assert.equal(result.items[1].error.id, 'changed');
    assert.match(
      result.items[1].primaryReasonBadge,
      /Đổi từ Đúng sang Sai - mất 74s/
    );

    assert.equal(result.items[2].error.id, 'lucky');
    assert.match(result.items[2].primaryReasonBadge, /Đúng ăn may/);

    const repIdx = result.items.findIndex((it) => it.error.id === 'rep1');
    const plainIdx = result.items.findIndex((it) => it.error.id === 'plain');
    assert.ok(repIdx >= 0 && repIdx < plainIdx);
    assert.match(result.items[repIdx].primaryReasonBadge, /Chưa can thiệp/);
    console.log(
      '✓ Test 1 passed: Agenda priority order relapsed > changedRightToWrong > luckyGuess > repeatedUnintervened'
    );
  }

  // Test 2: Skill-tag diversification & preset counts (5 / 10 / 15)
  {
    const errors: ErrorBankRecord[] = [];
    // 8 questions sharing p56_word_form
    for (let i = 1; i <= 8; i += 1) {
      errors.push(
        makeErrorItem(`wf-${i}`, {
          primary_tag: 'p56_word_form',
          error_tags: ['p56_word_form'],
          status: i <= 2 ? 'relapsed' : 'new',
          wrong_count: 3,
        })
      );
    }
    // 5 questions in p56_verb_tense_voice + 5 questions in p2_indirect_response + 4 in p7_scanning_miss
    for (let i = 1; i <= 5; i += 1) {
      errors.push(
        makeErrorItem(`vt-${i}`, {
          primary_tag: 'p56_verb_tense_voice',
          error_tags: ['p56_verb_tense_voice'],
        })
      );
      errors.push(
        makeErrorItem(`p2-${i}`, {
          part: 2,
          primary_tag: 'p2_indirect_response',
          error_tags: ['p2_indirect_response'],
        })
      );
    }
    for (let i = 1; i <= 4; i += 1) {
      errors.push(
        makeErrorItem(`p7-${i}`, {
          part: 7,
          primary_tag: 'p7_scanning_miss',
          error_tags: ['p7_scanning_miss'],
        })
      );
    }

    const shortAgenda = buildLessonAgenda({
      studentId: 'stu-1',
      errorBank: errors,
      preset: 'short_15m',
    });
    assert.equal(shortAgenda.items.length, LESSON_AGENDA_PRESETS.short_15m.maxQuestions);
    assert.ok(shortAgenda.distinctSkillTagCount >= 3);

    const stdAgenda = buildLessonAgenda({
      studentId: 'stu-1',
      errorBank: errors,
      preset: 'standard_30m',
    });
    assert.equal(stdAgenda.items.length, LESSON_AGENDA_PRESETS.standard_30m.maxQuestions);
    const wfCountStd = stdAgenda.items.filter(
      (it) => it.skillTag === 'p56_word_form'
    ).length;
    assert.ok(
      wfCountStd <= LESSON_AGENDA_PRESETS.standard_30m.maxPerSkillTag,
      `Expected <= ${LESSON_AGENDA_PRESETS.standard_30m.maxPerSkillTag} items for p56_word_form, got ${wfCountStd}`
    );

    const deepAgenda = buildLessonAgenda({
      studentId: 'stu-1',
      errorBank: errors,
      preset: 'deep_45m',
    });
    assert.equal(deepAgenda.items.length, LESSON_AGENDA_PRESETS.deep_45m.maxQuestions);
    console.log(
      '✓ Test 2 passed: Skill-tag diversification prevents single-tag monotony across 15/30/45m presets'
    );
  }

  // Test 3: Twin Question Prompt, Parser, Similarity Warning & Day-2 Transfer Mastery Unlock
  {
    installStorage();
    const snap = resetDemoSnapshot();
    const stu = snap.students[0];
    const sourceError = makeErrorItem('orig-wf', {
      student_id: stu.id,
      part: 5,
      source_label: 'ETS 2022 T1 Q105',
      question_text:
        'Ms. Chen requested an ------- review of the quarterly logistics budget before Friday.',
      options: {
        A: 'extent',
        B: 'extensive',
        C: 'extensively',
        D: 'extension',
      },
      correct_option: 'B',
      selected_option: 'C',
      last_selected_option: 'C',
      primary_tag: 'p56_word_form',
      error_tags: ['p56_word_form'],
      status: 'resolved',
      consecutive_correct_count: 2,
    });
    // Seed resolved old error into demo snapshot
    snap.errorBank = [sourceError];
    saveDemoSnapshot(snap);

    const prompt = buildTwinQuestionPrompt({
      sourceErrors: [sourceError],
      skillTag: 'p56_word_form',
      part: 5,
      twinCount: 3,
      studentName: stu.name,
    });
    assert.ok(prompt.includes('ĐÚNG 3 câu hỏi'));
    assert.ok(prompt.includes('p56_word_form'));
    assert.ok(prompt.includes('Ms. Chen requested an ------- review'));

    const aiOutput = `
\`\`\`text
Part: 5
SkillTag: p56_word_form
Source: TWIN | Part 5 | Từ loại 1
Q1. The marketing director prepared a ------- presentation for the upcoming trade expo in Osaka.
(A) persuade
(B) persuasive
(C) persuasively
(D) persuasion
Đáp án: B
Giải thích: Cần tính từ đứng trước danh từ presentation.

Part: 5
Source: TWIN | Part 5 | Từ loại 2
Q2. All laboratory equipment must be calibrated ------- prior to the clinical inspection.
(A) accurate
(B) accuracy
(C) accurately
(D) accuracies
Đáp án: C
Giải thích: Cần trạng từ bổ nghĩa cho động từ bị động calibrated.

Part: 5
Source: TWIN | Part 5 | Từ loại 3
Q3. Ms. Chen requested an ------- review of the quarterly logistics budget before Friday.
(A) extent
(B) extensive
(C) extensively
(D) extension
Đáp án: B
Giải thích: Giống câu gốc để test cảnh báo.
\`\`\`
    `;

    const parsed = parseTwinQuestionsInput(aiOutput, {
      targetSkillTag: 'p56_word_form',
      defaultPart: 5,
      sourceErrors: [sourceError],
    });
    assert.equal(parsed.errors.length, 0);
    assert.equal(parsed.valid.length, 3);
    assert.deepEqual(parsed.valid[0].target_tags, ['p56_word_form']);
    assert.equal(parsed.valid[0].skill_section, 'reading');
    assert.ok(
      parsed.warnings.some((w) => w.includes('trùng lặp từ vựng cao')),
      'Expected similarity warning when AI echoes original stem'
    );

    // Giao Day-1 Twin Verification Quiz (only first 2 genuinely new unseen items)
    const payloadDay1 = buildTwinVerificationAssignmentPayload({
      student: stu,
      targetSkillTag: 'p56_word_form',
      part: 5,
      questions: parsed.valid.slice(0, 2),
      customTitle: 'Twin Day 1 Check',
    });
    assert.equal(payloadDay1.assignment.type, 'mini_test');
    assert.ok(payloadDay1.assignment.code.startsWith('TWIN-'));

    const createdDay1 = await dataService.createAssignmentWithQuestions(
      'teacher-demo',
      payloadDay1.assignment,
      payloadDay1.questions
    );
    demoSubmitStudentExam({
      code: createdDay1.assignment.code,
      pin: stu.pin_code,
      startedAt: '2026-12-08T09:00:00.000Z',
      nowIsoOverride: '2026-12-08T09:02:00.000Z',
      totalSeconds: 30,
      tabSwitchCount: 0,
      timeLogByPart: { part5: 30 },
      answers: createdDay1.questions.map((q) => ({
        question_id: q.id,
        selected_option: q.correct_option,
        initial_option: q.correct_option,
        is_lucky_guess: false,
        time_spent_seconds: 15,
        answer_change_count: 0,
        audio_replay_count: 0,
      })),
    });

    // Day 1 & Day 2 (non-interleaved single-tag Twin checks) move resolved_only -> in_transfer;
    // Day 3 (cross-day confirmation: 3 effective passes across >=2 days) officially unlocks `mastered`!
    const payloadDay2 = buildTwinVerificationAssignmentPayload({
      student: stu,
      targetSkillTag: 'p56_word_form',
      part: 5,
      questions: [parsed.valid[0], parsed.valid[1]],
      customTitle: 'Twin Day 2 Check',
    });
    const createdDay2 = await dataService.createAssignmentWithQuestions(
      'teacher-demo',
      payloadDay2.assignment,
      payloadDay2.questions
    );
    demoSubmitStudentExam({
      code: createdDay2.assignment.code,
      pin: stu.pin_code,
      startedAt: '2026-12-09T09:00:00.000Z',
      nowIsoOverride: '2026-12-09T09:02:00.000Z',
      totalSeconds: 28,
      tabSwitchCount: 0,
      timeLogByPart: { part5: 28 },
      answers: createdDay2.questions.map((q) => ({
        question_id: q.id,
        selected_option: q.correct_option,
        initial_option: q.correct_option,
        is_lucky_guess: false,
        time_spent_seconds: 14,
        answer_change_count: 0,
        audio_replay_count: 0,
      })),
    });

    const midSnap = loadDemoSnapshot();
    const midMastery = midSnap.studentTagMastery?.find(
      (m) => m.student_id === stu.id && m.tag_id === 'p56_word_form'
    );
    assert.equal(midMastery?.status, 'in_transfer');

    // Day 3 check -> reaches 3 effective passes across >= 2 distinct days -> unlocks `mastered`
    const payloadDay3 = buildTwinVerificationAssignmentPayload({
      student: stu,
      targetSkillTag: 'p56_word_form',
      part: 5,
      questions: [parsed.valid[0], parsed.valid[1]],
      customTitle: 'Twin Day 3 Mastery Unlock',
    });
    const createdDay3 = await dataService.createAssignmentWithQuestions(
      'teacher-demo',
      payloadDay3.assignment,
      payloadDay3.questions
    );
    demoSubmitStudentExam({
      code: createdDay3.assignment.code,
      pin: stu.pin_code,
      startedAt: '2026-12-10T09:00:00.000Z',
      nowIsoOverride: '2026-12-10T09:02:00.000Z',
      totalSeconds: 26,
      tabSwitchCount: 0,
      timeLogByPart: { part5: 26 },
      answers: createdDay3.questions.map((q) => ({
        question_id: q.id,
        selected_option: q.correct_option,
        initial_option: q.correct_option,
        is_lucky_guess: false,
        time_spent_seconds: 13,
        answer_change_count: 0,
        audio_replay_count: 0,
      })),
    });

    const finalSnap = loadDemoSnapshot();
    const tagMastery = finalSnap.studentTagMastery?.find(
      (m) => m.student_id === stu.id && m.tag_id === 'p56_word_form'
    );
    assert.ok(tagMastery);
    assert.equal(tagMastery.status, 'mastered');
    const updatedErr = finalSnap.errorBank.find((e) => e.id === sourceError.id);
    assert.equal(updatedErr?.status, 'mastered');
    console.log(
      '✓ Test 3 passed: Twin prompt, parser, similarity warning & Cross-Day Transfer Mastery unlock -> mastered'
    );
  }

  // Test 4: errorInterventionStore supports live_teaching_note & cloud migration payload
  {
    installStorage();
    const stuUuid = '11111111-1111-4111-8111-111111111111';
    const ebUuid = '22222222-2222-4222-8222-222222222222';
    const qUuid = '33333333-3333-4333-8333-333333333333';

    recordErrorInterventions(stuUuid, [ebUuid], [qUuid], {
      kind: 'live_teaching_note',
      title: 'Ca dạy 1:1 · Q105',
      code: 'STANDARD_30M',
      note: 'Đã giải thích bẫy trạng từ -ly vs tính từ',
      assignedAt: '2026-12-08T10:00:00.000Z',
    });

    const map = readErrorInterventions();
    const cloudPayload = normalizeLocalInterventionsForCloudMigration(map);
    assert.ok(cloudPayload.length >= 1);
    assert.equal(cloudPayload[0].intervention_type, 'live_teaching_note');
    assert.equal(
      cloudPayload[0].note,
      'Đã giải thích bẫy trạng từ -ly vs tính từ'
    );
    console.log(
      '✓ Test 4 passed: live_teaching_note persistence & cloud migration serialization'
    );
  }

  console.log('ALL sprint4LessonAgendaAndTwinGenerator TESTS PASSED!');
}

void runTests();
