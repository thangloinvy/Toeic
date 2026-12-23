import assert from 'node:assert/strict';
import {
  formatExamOutcomeBreakdown,
  partitionExamRedoCandidates,
} from '../examRedoSelector';
import type { AnalyzedAnswerRow } from '../reporting';

console.log('Running examRedoSelector.test.ts...');

const makeRow = (
  id: string,
  overrides: {
    isCorrect: boolean;
    lucky?: boolean;
    slowReading?: boolean;
    slowPart5?: boolean;
    errorId?: string;
  }
): AnalyzedAnswerRow =>
  ({
    question: { id, order_index: 1, part: 5 },
    answer: {
      is_correct: overrides.isCorrect,
      is_lucky_guess: Boolean(overrides.lucky),
    },
    errorItem: overrides.errorId ? { id: overrides.errorId } : undefined,
    isReadingSlow: Boolean(overrides.slowReading),
    isSlowPart5: Boolean(overrides.slowPart5),
  }) as unknown as AnalyzedAnswerRow;

const rows: AnalyzedAnswerRow[] = [
  makeRow('q1', { isCorrect: false, errorId: 'eb1' }),
  makeRow('q2', { isCorrect: false, errorId: 'eb2' }),
  makeRow('q3', { isCorrect: false, errorId: 'eb3' }),
  makeRow('q4', { isCorrect: true, lucky: true, errorId: 'eb4' }), // Đúng nhưng khoanh đại!
  makeRow('q5', { isCorrect: true, slowReading: true }),
  makeRow('q6', { isCorrect: true, slowPart5: true }),
  makeRow('q7', { isCorrect: true }),
];

const res = partitionExamRedoCandidates({ rows });
assert.equal(res.totalWrongCount, 3);
assert.equal(res.totalUncertainCorrectCount, 1);
assert.equal(res.totalSlowCorrectCount, 2);
assert.equal(res.wrongRows.length, 3);
assert.equal(res.uncertainCorrectRows.length, 1);
assert.equal(res.slowCorrectRows.length, 2);
assert.equal(res.alreadyPendingCount, 0);

// Pending items are excluded from unassigned candidates
const withPending = partitionExamRedoCandidates({
  rows,
  pendingErrorBankIds: new Set(['eb1']),
  pendingQuestionIds: new Set(['q4']),
});
assert.equal(withPending.wrongRows.length, 2);
assert.equal(withPending.uncertainCorrectRows.length, 0);
assert.equal(withPending.alreadyPendingCount, 2);

assert.equal(formatExamOutcomeBreakdown(3, 1), '3 sai · 1 đúng chưa chắc');
assert.equal(formatExamOutcomeBreakdown(3, 0), '3 sai');

console.log('ALL examRedoSelector TESTS PASSED!');
