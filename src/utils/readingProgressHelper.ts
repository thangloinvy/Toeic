export function hasNonEmptyReadingAnswers(answers: unknown): boolean {
  if (answers === null || answers === undefined) return false;
  if (typeof answers === 'string') {
    return answers.trim().length > 0;
  }
  if (typeof answers === 'number' || typeof answers === 'boolean') {
    return true;
  }
  if (Array.isArray(answers)) {
    return answers.some((item) => hasNonEmptyReadingAnswers(item));
  }
  if (typeof answers === 'object') {
    const entries = Object.entries(answers as Record<string, unknown>);
    return entries.some(
      ([k, val]) => !k.startsWith('__') && hasNonEmptyReadingAnswers(val)
    );
  }
  return false;
}

const COMPLETED_READING_STATUSES = new Set([
  'submitted',
  'reviewed',
  'graded',
  'completed',
]);

export function isReadingSubmissionCompleted(sub: {
  status?: string | null;
  answers?: unknown;
}): boolean {
  const statusNorm = String(sub.status ?? '')
    .trim()
    .toLowerCase();
  if (COMPLETED_READING_STATUSES.has(statusNorm)) {
    return true;
  }
  return hasNonEmptyReadingAnswers(sub.answers);
}
