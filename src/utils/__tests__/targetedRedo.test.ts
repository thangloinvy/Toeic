import {
  buildPart6ClozeSegments,
  groupTargetedRedoItems,
  resolveQuestionSharedContext,
  type ContextResolvableQuestion,
} from '../passageContextResolver';
import {
  canShuffleQuestion,
  gradeShuffledSelection,
  shuffleQuestionOptions,
  stripOldOptionPrefix,
} from '../optionShuffler';
import type {
  AssignmentRecord,
  TargetedRedoItemPayload,
} from '../../types';
import { formatErrorRedoCreateError } from '../../services/modules/errorRedoService';

const assert = {
  ok(cond: unknown, msg = 'Assertion failed') {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string) {
    if (actual !== expected) {
      throw new Error(
        msg ?? `Expected ${String(expected)}, got ${String(actual)}`
      );
    }
  },
};

function makeQuestion(
  overrides: Partial<ContextResolvableQuestion>
): ContextResolvableQuestion {
  return {
    id: overrides.id ?? 'q-1',
    assignment_id: overrides.assignment_id ?? 'assign-1',
    order_index: overrides.order_index ?? 1,
    part: overrides.part ?? 7,
    passage_text: overrides.passage_text ?? null,
    passage_html: overrides.passage_html ?? null,
    question_text: overrides.question_text ?? '147. Sample question?',
    options: overrides.options ?? {
      A: '(A) Option A',
      B: '(B) Option B',
      C: '(C) Option C',
      D: '(D) Option D',
    },
    correct_option: overrides.correct_option ?? 'B',
    explanation: overrides.explanation ?? 'Explanation text',
    evidence_sentence: overrides.evidence_sentence ?? null,
    audio_url: overrides.audio_url ?? null,
    image_url: overrides.image_url ?? null,
    group_id: overrides.group_id ?? null,
    passage_id: overrides.passage_id ?? null,
    audio_script: overrides.audio_script ?? null,
    question_format: overrides.question_format ?? 'mcq_single',
    source_label: overrides.source_label ?? '',
    ...overrides,
  };
}

function buildPayload(
  q: ContextResolvableQuestion,
  ebId: string,
  allAssignments: AssignmentRecord[],
  allQuestions: ContextResolvableQuestion[],
  selectedIds: string[]
): TargetedRedoItemPayload {
  const ctx = resolveQuestionSharedContext(
    q,
    allAssignments,
    allQuestions,
    new Set(selectedIds)
  );
  const shuf = canShuffleQuestion({
    part: q.part,
    questionFormat: q.question_format,
    questionText: q.question_text,
    options: q.options,
  });
  return {
    error_bank_id: ebId,
    question_id: q.id,
    assignment_id: q.assignment_id ?? null,
    part: q.part,
    question_format: q.question_format,
    source_label: q.source_label ?? '',
    question_number: ctx.question_number,
    passage_group_key: ctx.passage_group_key,
    group_range_label: ctx.group_range_label,
    sibling_total_count: ctx.sibling_total_count,
    has_shared_context: ctx.has_shared_context,
    passage_text: ctx.passage_text,
    passage_html: ctx.passage_html,
    image_url: ctx.image_url,
    audio_url: ctx.audio_url,
    audio_script: ctx.audio_script,
    non_target_blanks: ctx.non_target_blanks,
    question_text: q.question_text,
    options: q.options,
    correct_option: q.correct_option,
    original_wrong_option: 'A',
    explanation: q.explanation ?? '',
    evidence_sentence: q.evidence_sentence ?? null,
    can_shuffle: shuf.canShuffle,
    shuffle_lock_reason: shuf.reason,
  };
}

// =========================================================================
// TEST 1: Part 7 Q147-149 Shared Passage Inheritance & Sibling Filtering
// =========================================================================
{
  const assignment: AssignmentRecord = {
    id: 'assign-p7',
    title: 'Part 7 Office Memo',
    code: 'P7-TEST',
    track: 'toeic',
    type: 'mini_test',
    time_limit_minutes: 10,
    show_result_immediately: true,
    student_id: 'stu-1',
    assigned_student_ids: ['stu-1'],
    created_at: '2026-12-06T00:00:00Z',
  };

  const passage =
    'To: All Staff\nSubject: Conference Room Renovation\nPlease note that Room 4B will be closed on Friday for painting.';

  const q147 = makeQuestion({
    id: 'q-147',
    assignment_id: 'assign-p7',
    order_index: 1,
    part: 7,
    group_id: 'grp-147-149',
    passage_text: passage,
    question_text: '147. What is the purpose of the memo?',
    source_label: '2022-T1-Q147',
  });
  const q148 = makeQuestion({
    id: 'q-148',
    assignment_id: 'assign-p7',
    order_index: 2,
    part: 7,
    group_id: 'grp-147-149',
    passage_text: null,
    question_text: '148. Which room will be closed?',
    source_label: '2022-T1-Q148',
  });
  const q149 = makeQuestion({
    id: 'q-149',
    assignment_id: 'assign-p7',
    order_index: 3,
    part: 7,
    group_id: 'grp-147-149',
    passage_text: null,
    question_text: '149. When will painting take place?',
    options: {
      A: '(A) Monday',
      B: '(B) Wednesday',
      C: '(C) Friday',
      D: '(D) Saturday',
    },
    correct_option: 'C',
    source_label: '2022-T1-Q149',
  });

  // Select ONLY Q149
  const singleItem = buildPayload(
    q149,
    'eb-149',
    [assignment],
    [q147, q148, q149],
    [q149.id]
  );

  assert.equal(
    singleItem.passage_text,
    passage,
    'Q149 must inherit shared passage_text from anchor Q147'
  );
  assert.ok(
    singleItem.passage_group_key.length > 0,
    'passage_group_key must be resolved'
  );
  assert.equal(singleItem.sibling_total_count, 3);

  const groupsOnly149 = groupTargetedRedoItems([singleItem]);
  assert.equal(groupsOnly149.length, 1);
  assert.equal(
    groupsOnly149[0].items.length,
    1,
    'Selecting only Q149 must emit strictly 1 question and hide Q147-148'
  );
  assert.equal(groupsOnly149[0].items[0].question_id, 'q-149');

  // Select Q147 + Q149: must group under 1 context group with 2 items
  const item147 = buildPayload(
    q147,
    'eb-147',
    [assignment],
    [q147, q148, q149],
    [q147.id, q149.id]
  );
  const item149 = buildPayload(
    q149,
    'eb-149',
    [assignment],
    [q147, q148, q149],
    [q147.id, q149.id]
  );

  const pairedGroups = groupTargetedRedoItems([item147, item149]);
  assert.equal(
    pairedGroups.length,
    1,
    'Q147 and Q149 from the same passage must merge into 1 split-screen group'
  );
  assert.equal(pairedGroups[0].items.length, 2);
}

// =========================================================================
// TEST 2: Part 6 Cloze Non-Target Blanks Resolution
// =========================================================================
{
  const part6Passage =
    'Thank you for sending your [131] regarding the workshop. Our team [132] the updated schedule next week. Please note that [133] seats are limited.';

  const q131 = makeQuestion({
    id: 'q-131',
    assignment_id: 'assign-p6',
    order_index: 1,
    part: 6,
    group_id: 'grp-p6-1',
    passage_text: part6Passage,
    question_text: '131. Question 131',
    options: {
      A: '(A) inquiry',
      B: '(B) inquired',
      C: '(C) inquiring',
      D: '(D) inquiries',
    },
    correct_option: 'A',
  });
  const q132 = makeQuestion({
    id: 'q-132',
    assignment_id: 'assign-p6',
    order_index: 2,
    part: 6,
    group_id: 'grp-p6-1',
    passage_text: null,
    question_text: '132. Question 132',
    options: {
      A: '(A) review',
      B: '(B) will review',
      C: '(C) reviewing',
      D: '(D) reviewed',
    },
    correct_option: 'B',
  });
  const q133 = makeQuestion({
    id: 'q-133',
    assignment_id: 'assign-p6',
    order_index: 3,
    part: 6,
    group_id: 'grp-p6-1',
    passage_text: null,
    question_text: '133. Select the best option:',
    options: {
      A: '(A) available',
      B: '(B) availability',
      C: '(C) availably',
      D: '(D) avail',
    },
    correct_option: 'A',
  });

  const ctx133 = resolveQuestionSharedContext(
    q133,
    [],
    [q131, q132, q133],
    [q133.id]
  );

  assert.equal(
    ctx133.non_target_blanks.length,
    2,
    'Unselected blanks 131 and 132 must be auto-populated into non_target_blanks'
  );
  assert.equal(ctx133.non_target_blanks[0].filled_text, 'inquiry');
  assert.equal(ctx133.non_target_blanks[1].filled_text, 'will review');

  const segments = buildPart6ClozeSegments(
    ctx133.passage_text!,
    [133],
    ctx133.non_target_blanks
  );
  const filledSegs = segments.filter((s) => s.type === 'filled_blank');
  const targetSegs = segments.filter((s) => s.type === 'target_blank');

  assert.equal(filledSegs.length, 2, 'Should render 2 muted filled blanks');
  assert.equal(targetSegs.length, 1, 'Should render 1 active target blank');
  assert.equal(targetSegs[0].questionNumber, 133);
}

// =========================================================================
// TEST 3: Option Shuffler (Prefix Stripping, Safety Locks & Reverse Grading)
// =========================================================================
{
  assert.equal(stripOldOptionPrefix('(A) On Friday'), 'On Friday');
  assert.equal(stripOldOptionPrefix('[B] In Room 206'), 'In Room 206');
  assert.equal(stripOldOptionPrefix('C. By email'), 'By email');
  assert.equal(stripOldOptionPrefix('D - Tomorrow morning'), 'Tomorrow morning');
  assert.equal(
    stripOldOptionPrefix('A construction firm'),
    'A construction firm'
  );
  assert.equal(
    stripOldOptionPrefix('(A) A construction firm'),
    'A construction firm'
  );

  const options = {
    A: '(A) Submit the expense report.',
    B: '[B] Schedule a team meeting.',
    C: 'C. Hire an external consultant.',
    D: 'D - Upgrade the accounting software.',
  };

  let sawDifferentLetter = false;
  for (let i = 0; i < 8; i += 1) {
    const shuffled = shuffleQuestionOptions({
      questionId: `q-shuffle-${i}`,
      part: 5,
      questionText: 'What is the supervisor advising staff to do?',
      options,
      correctOption: 'C',
      previousWrongOption: 'A',
      enableShuffle: true,
      seed: `seed-run-${i}`,
    });

    assert.equal(shuffled.wasShuffled, true);
    assert.equal(shuffled.entries.length, 4);

    shuffled.entries.forEach((entry) => {
      assert.ok(
        !/^\([A-D]\)|^\[[A-D]\]|^[A-D]\.\s/.test(entry.cleanText),
        `Option prefix was not stripped: ${entry.cleanText}`
      );
    });

    const newCorrectDisplay = shuffled.originalToDisplay['C'];
    assert.ok(Boolean(newCorrectDisplay), 'Correct display letter must exist');
    if (newCorrectDisplay && newCorrectDisplay !== 'C') {
      sawDifferentLetter = true;
    }

    const correctGrade = gradeShuffledSelection(
      newCorrectDisplay!,
      shuffled.displayToOriginal,
      'C'
    );
    assert.equal(correctGrade.isCorrect, true);
    assert.equal(correctGrade.selectedOriginalKey, 'C');

    const wrongDisplay = shuffled.entries.find(
      (e) => e.originalKey !== 'C'
    )!.displayLetter;
    const wrongGrade = gradeShuffledSelection(
      wrongDisplay,
      shuffled.displayToOriginal,
      'C'
    );
    assert.equal(wrongGrade.isCorrect, false);
  }
  assert.ok(
    sawDifferentLetter,
    'Shuffler should relocate correct_option off original slot C'
  );

  // Safety lock checks
  assert.equal(
    canShuffleQuestion({
      part: 2,
      questionText: 'Part 2 audio question',
      options: { A: 'Yes', B: 'No', C: 'At 5 PM' },
    }).canShuffle,
    false
  );
  assert.equal(
    canShuffleQuestion({
      part: 7,
      questionFormat: 'tfng_ynng',
      questionText: 'The store opens on Sunday.',
      options: { A: 'True', B: 'False', C: 'Not Given' },
    }).canShuffle,
    false
  );
  assert.equal(
    canShuffleQuestion({
      part: 5,
      questionText: 'Choose one:',
      options: {
        A: 'Option 1',
        B: 'Option 2',
        C: 'Option 3',
        D: 'All of the above',
      },
    }).canShuffle,
    false
  );
  assert.equal(
    canShuffleQuestion({
      part: 7,
      questionText: 'Where should the sentence best fit?',
      options: { A: '[1]', B: '[2]', C: '[3]', D: '[4]' },
    }).canShuffle,
    false
  );
}

// =========================================================================
// TEST 5: errorRedoService.createTask Error Classification (Never Mask RLS/Column Drift)
// =========================================================================
{
  const missingRel = formatErrorRedoCreateError(
    'relation "public.error_redo_tasks" does not exist'
  );
  assert.ok(
    missingRel.includes('Bảng error_redo_tasks chưa sẵn sàng') && missingRel.includes('054'),
    `Missing table message mismatch: ${missingRel}`
  );

  const missingPgrstTable = formatErrorRedoCreateError(
    "Could not find the table 'public.error_redo_tasks' in the schema cache"
  );
  assert.ok(
    missingPgrstTable.includes('Bảng error_redo_tasks chưa sẵn sàng') &&
      missingPgrstTable.includes('054'),
    `PostgREST missing table message mismatch: ${missingPgrstTable}`
  );

  const missingCol = formatErrorRedoCreateError(
    "Could not find the 'score_correct' column of 'error_redo_tasks' in the schema cache"
  );
  assert.ok(
    missingCol.includes('Cấu trúc bảng error_redo_tasks') &&
      missingCol.includes('054') &&
      missingCol.includes('score_correct'),
    `Missing column message must surface raw score_correct detail: ${missingCol}`
  );

  const rlsErr = formatErrorRedoCreateError(
    'new row violates row-level security policy for table "error_redo_tasks"'
  );
  assert.ok(
    rlsErr.startsWith('Không thể giao bài làm lại câu yếu:') &&
      rlsErr.includes('row-level security policy') &&
      !rlsErr.includes('Bảng error_redo_tasks chưa sẵn sàng'),
    `RLS error must NOT be masked as missing table: ${rlsErr}`
  );

  const fkErr = formatErrorRedoCreateError(
    'insert or update on table "error_redo_tasks" violates foreign key constraint "error_redo_tasks_student_id_fkey"'
  );
  assert.ok(
    fkErr.startsWith('Không thể giao bài làm lại câu yếu:') &&
      fkErr.includes('foreign key constraint') &&
      !fkErr.includes('Bảng error_redo_tasks chưa sẵn sàng'),
    `FK error must preserve raw details: ${fkErr}`
  );
}

console.log('✅ All targetedRedo tests passed (Part 7 context, Part 6 cloze, optionShuffler, error formatting)!');
