import assert from 'node:assert/strict';
import type {
  MultiSelectPayload,
  ReadingActivityRecord,
  ReadingStudentActivityAnswer,
} from '../../types/reading';
import {
  attachReadingReviewStatuses,
  buildReadingNavigation,
  computeReadingReviewBreakdown,
  nextNeedsFix,
} from '../../components/reading/readingQuestionNavModel';
import { evaluateMultiSelectRemediationItem } from '../multiSelectRemediationEngine';
import { resolveReflectionMatrix } from '../readingReflectionMatrix';

const SAMPLE_PASSAGE =
  'In steerage, Rosalia met two sisters, Angelina and Carolina. Angelina and her family lived in the next village to Rosalia, and they soon became good friends. Carolina was older and often angry with Rosalia. One afternoon, Rosalia was excited about seeing America soon and drew a group of people playing soccer.';

const MS_ACTIVITY: ReadingActivityRecord = {
  id: 'ra-ms-matrix',
  section_id: 'rs-ms',
  sort_order: 1,
  title: 'Chapter Check',
  instruction: 'Check the correct sentences.',
  activity_type: 'multi_select',
  grading_mode: 'auto',
  payload: {
    max_select: 2,
    require_missed_evidence: true,
    passage: SAMPLE_PASSAGE,
    items: [
      {
        id: '1',
        text: 'Rosalia was soon friends with Carolina.',
        correction: 'Rosalia became friends with Angelina, not Carolina.',
        evidence:
          'Angelina and her family lived in the next village to Rosalia, and they soon became good friends. Carolina was older and often angry with Rosalia.',
        keywords: ['Angelina', 'angry'],
      },
      {
        id: '4',
        text: 'Rosalia was excited about seeing America.',
        evidence:
          'One afternoon, Rosalia was excited about seeing America soon and drew a group of people playing soccer.',
      },
    ],
  } satisfies MultiSelectPayload,
  answer_key: ['4'],
};

function testResolveReflectionMatrixAllFourCells(): void {
  const completed = resolveReflectionMatrix(true, true);
  assert.equal(completed.code, 'completed');
  assert.equal(completed.headline, 'Hoàn thành');
  assert.equal(completed.tone, 'success');
  assert.equal(completed.answerBadge, 'Đáp án: Đúng');
  assert.equal(completed.evidenceBadge, 'Bằng chứng: Đúng');

  const findEvidence = resolveReflectionMatrix(true, false);
  assert.equal(findEvidence.code, 'find_evidence');
  assert.equal(findEvidence.headline, 'Tìm lại bằng chứng');
  assert.equal(findEvidence.tone, 'pending');
  assert.equal(findEvidence.answerBadge, 'Đáp án: Đúng');
  assert.equal(findEvidence.evidenceBadge, 'Bằng chứng: Sai');

  const reviewReasoning = resolveReflectionMatrix(false, true);
  assert.equal(reviewReasoning.code, 'review_reasoning');
  assert.equal(reviewReasoning.headline, 'Xem lại cách suy luận');
  assert.equal(reviewReasoning.tone, 'pending');
  assert.equal(reviewReasoning.answerBadge, 'Đáp án: Sai');
  assert.equal(reviewReasoning.evidenceBadge, 'Bằng chứng: Đúng');

  const retryBoth = resolveReflectionMatrix(false, false);
  assert.equal(retryBoth.code, 'retry_both');
  assert.equal(retryBoth.headline, 'Thử lại cả hai bước');
  assert.equal(retryBoth.tone, 'error');
  assert.equal(retryBoth.answerBadge, 'Đáp án: Sai');
  assert.equal(retryBoth.evidenceBadge, 'Bằng chứng: Sai');
}

function testMultiSelectRemediationMatrixWiring(): void {
  const payload = MS_ACTIVITY.payload as MultiSelectPayload;
  const wrongExtraItem = payload.items[0];
  const wrongExtraTask = {
    kind: 'wrong_extra' as const,
    itemId: wrongExtraItem.id,
    itemIndex: 0,
    text: wrongExtraItem.text,
    correction: wrongExtraItem.correction,
    evidence: wrongExtraItem.evidence,
    keywords: wrongExtraItem.keywords,
  };
  const validEvidence =
    'Angelina and her family lived in the next village to Rosalia, and they soon became good friends. Carolina was older and often angry with Rosalia.';
  const validCorrection =
    'Rosalia soon became good friends with Angelina, and Carolina was often angry with her.';
  const badEvidence = 'Completely unrelated text that does not appear anywhere.';
  const badCorrection = 'Rosalia ate pizza on the ship every single evening.';

  const resCompleted = evaluateMultiSelectRemediationItem(
    wrongExtraTask,
    { correctionText: validCorrection, evidenceText: validEvidence },
    SAMPLE_PASSAGE
  );
  assert.equal(resCompleted.matrix.code, 'completed');
  assert.equal(resCompleted.passed, true);
  assert.ok(resCompleted.feedback.startsWith('Hoàn thành'));

  const resFindEv = evaluateMultiSelectRemediationItem(
    wrongExtraTask,
    { correctionText: validCorrection, evidenceText: badEvidence },
    SAMPLE_PASSAGE
  );
  assert.equal(resFindEv.matrix.code, 'find_evidence');
  assert.equal(resFindEv.passed, false);
  assert.ok(resFindEv.feedback.startsWith('Tìm lại bằng chứng'));

  const resReviewReason = evaluateMultiSelectRemediationItem(
    wrongExtraTask,
    { correctionText: badCorrection, evidenceText: validEvidence },
    SAMPLE_PASSAGE
  );
  assert.equal(resReviewReason.matrix.code, 'review_reasoning');
  assert.equal(resReviewReason.passed, false);
  assert.ok(resReviewReason.feedback.startsWith('Xem lại cách suy luận'));

  const resRetryBoth = evaluateMultiSelectRemediationItem(
    wrongExtraTask,
    { correctionText: badCorrection, evidenceText: badEvidence },
    SAMPLE_PASSAGE
  );
  assert.equal(resRetryBoth.matrix.code, 'retry_both');
  assert.equal(resRetryBoth.passed, false);
  assert.ok(resRetryBoth.feedback.startsWith('Thử lại cả hai bước'));
}

function testReviewStatusesBreakdownAndNextNeedsFix(): void {
  const tfAct: ReadingActivityRecord = {
    id: 'act-tf',
    section_id: 'sec-1',
    sort_order: 1,
    title: 'True or False',
    instruction: 'Choose True or False.',
    activity_type: 'true_false',
    grading_mode: 'auto',
    payload: {
      items: [
        { id: 'q1', text: 'Statement 1' },
        { id: 'q2', text: 'Statement 2' },
        { id: 'q3', text: 'Statement 3' },
      ],
    },
    answer_key: { q1: true, q2: false, q3: true },
  };
  const saAct: ReadingActivityRecord = {
    id: 'act-sa',
    section_id: 'sec-1',
    sort_order: 2,
    title: 'Short Answer',
    instruction: 'Write your answer.',
    activity_type: 'short_answer',
    grading_mode: 'manual',
    payload: {
      questions: [{ id: 's1', prompt: 'Why?' }],
    },
    answer_key: null,
  };

  const answers: Record<string, ReadingStudentActivityAnswer> = {
    'act-tf': { q1: true, q2: true, q3: true },
    'act-sa': { responses: { s1: 'Because she missed home.' } },
  };

  // Pure auto activity
  const pureGroups = buildReadingNavigation([tfAct], answers);
  const pureWithStatus = attachReadingReviewStatuses(pureGroups, [tfAct], answers, {
    showAnswers: true,
    submissionStatus: 'submitted',
    submissionGradingStatus: 'auto_graded',
  });
  const pureRows = pureWithStatus.flatMap((g) => g.rows);
  const pureBreakdown = computeReadingReviewBreakdown(pureRows);
  assert.deepEqual(pureBreakdown, {
    correct: 2,
    needsFix: 1,
    pending: 0,
    autoTotal: 3,
    total: 3,
  });
  assert.equal(nextNeedsFix(pureRows, pureRows[0])?.itemId, 'q2');
  assert.equal(nextNeedsFix(pureRows, pureRows[1])?.itemId, 'q2');

  // Mixed auto + manual pending
  const mixedGroups = buildReadingNavigation([tfAct, saAct], answers);
  const mixedPending = attachReadingReviewStatuses(mixedGroups, [tfAct, saAct], answers, {
    showAnswers: true,
    submissionStatus: 'submitted',
    submissionGradingStatus: 'pending_review',
  });
  const mixedPendingRows = mixedPending.flatMap((g) => g.rows);
  assert.deepEqual(computeReadingReviewBreakdown(mixedPendingRows), {
    correct: 2,
    needsFix: 1,
    pending: 1,
    autoTotal: 3,
    total: 4,
  });

  // Teacher graded manual item as needs_revision
  const mixedGraded = attachReadingReviewStatuses(mixedGroups, [tfAct, saAct], answers, {
    showAnswers: true,
    submissionStatus: 'reviewed',
    submissionGradingStatus: 'teacher_graded',
    manualEvaluations: {
      'act-sa': { verdict: 'needs_revision' },
    },
  });
  const mixedGradedRows = mixedGraded.flatMap((g) => g.rows);
  assert.deepEqual(computeReadingReviewBreakdown(mixedGradedRows), {
    correct: 2,
    needsFix: 2,
    pending: 0,
    autoTotal: 4,
    total: 4,
  });

  // showAnswers: false hides auto verdicts
  const hiddenAnswers = attachReadingReviewStatuses(pureGroups, [tfAct], answers, {
    showAnswers: false,
    submissionStatus: 'submitted',
    submissionGradingStatus: 'auto_graded',
  });
  const hiddenRows = hiddenAnswers.flatMap((g) => g.rows);
  assert.equal(hiddenRows.every((r) => r.reviewStatus === 'neutral'), true);
  assert.deepEqual(computeReadingReviewBreakdown(hiddenRows), {
    correct: 0,
    needsFix: 0,
    pending: 0,
    autoTotal: 0,
    total: 3,
  });
}

testResolveReflectionMatrixAllFourCells();
testMultiSelectRemediationMatrixWiring();
testReviewStatusesBreakdownAndNextNeedsFix();
console.log('readingReflectionMatrix.test.ts passed');
