import type { AnalyzedAnswerRow } from './reporting';

export interface ExamRedoCandidates {
  wrongRows: AnalyzedAnswerRow[];
  uncertainCorrectRows: AnalyzedAnswerRow[];
  slowCorrectRows: AnalyzedAnswerRow[];
  totalWrongCount: number;
  totalUncertainCorrectCount: number;
  totalSlowCorrectCount: number;
  alreadyPendingCount: number;
}

export function partitionExamRedoCandidates(params: {
  rows: readonly AnalyzedAnswerRow[];
  pendingErrorBankIds?: ReadonlySet<string>;
  pendingQuestionIds?: ReadonlySet<string>;
}): ExamRedoCandidates {
  const {
    rows,
    pendingErrorBankIds = new Set<string>(),
    pendingQuestionIds = new Set<string>(),
  } = params;

  const wrongRows: AnalyzedAnswerRow[] = [];
  const uncertainCorrectRows: AnalyzedAnswerRow[] = [];
  const slowCorrectRows: AnalyzedAnswerRow[] = [];

  let totalWrongCount = 0;
  let totalUncertainCorrectCount = 0;
  let totalSlowCorrectCount = 0;
  let alreadyPendingCount = 0;

  for (const row of rows) {
    const qId = row.question.id;
    const ebId = row.errorItem?.id;
    const isPending =
      (Boolean(ebId) && pendingErrorBankIds.has(ebId!)) ||
      pendingQuestionIds.has(qId);

    if (!row.answer.is_correct) {
      totalWrongCount += 1;
      if (isPending) alreadyPendingCount += 1;
      else wrongRows.push(row);
      continue;
    }

    if (row.answer.is_lucky_guess) {
      totalUncertainCorrectCount += 1;
      if (isPending) alreadyPendingCount += 1;
      else uncertainCorrectRows.push(row);
      continue;
    }

    if (row.isReadingSlow || row.isSlowPart5) {
      totalSlowCorrectCount += 1;
      if (isPending) alreadyPendingCount += 1;
      else slowCorrectRows.push(row);
    }
  }

  return {
    wrongRows,
    uncertainCorrectRows,
    slowCorrectRows,
    totalWrongCount,
    totalUncertainCorrectCount,
    totalSlowCorrectCount,
    alreadyPendingCount,
  };
}

export function formatExamOutcomeBreakdown(
  wrongCount: number,
  uncertainCorrectCount: number
): string {
  const parts = [`${wrongCount} sai`];
  if (uncertainCorrectCount > 0) {
    parts.push(`${uncertainCorrectCount} đúng chưa chắc`);
  }
  return parts.join(' · ');
}
