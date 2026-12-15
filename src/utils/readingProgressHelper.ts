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

export interface TrackedReadingStudentsResult<
  TStudent extends { id: string; is_test_student?: boolean | null }
> {
  trackedStudents: TStudent[];
  hasExplicitAssignment: boolean;
  totalAssignedCount: number;
  legacySubmittedOnlyIds: Set<string>;
}

/**
 * Selects which students appear in the teacher's Extensive Reading progress tracker for a book:
 * - When `book.assigned_student_ids` has explicit IDs, returns ONLY those assigned students (subject to active filters).
 * - When `book.assigned_student_ids` is empty, returns ONLY non-test students with existing submissions on this book
 *   (so legacy books retain real-student history while unassigned books stay clean instead of listing everyone).
 */
export function selectTrackedReadingStudents<
  TStudent extends { id: string; is_test_student?: boolean | null }
>(params: {
  students: readonly TStudent[];
  allStudents?: readonly TStudent[];
  book: { id: string; assigned_student_ids?: readonly string[] | null } | null;
  submissions: readonly { book_id: string; student_id: string }[];
}): TrackedReadingStudentsResult<TStudent> {
  const { students, allStudents, book, submissions } = params;
  if (!book) {
    return {
      trackedStudents: [],
      hasExplicitAssignment: false,
      totalAssignedCount: 0,
      legacySubmittedOnlyIds: new Set(),
    };
  }

  const assignedIds = new Set((book.assigned_student_ids ?? []).filter(Boolean));
  const totalAssignedCount = allStudents
    ? allStudents.filter((s) => assignedIds.has(s.id)).length
    : assignedIds.size;

  if (assignedIds.size > 0) {
    return {
      trackedStudents: students.filter((s) => assignedIds.has(s.id)),
      hasExplicitAssignment: true,
      totalAssignedCount,
      legacySubmittedOnlyIds: new Set(),
    };
  }

  const submittedIds = new Set(
    submissions
      .filter((sub) => sub.book_id === book.id)
      .map((sub) => sub.student_id)
  );
  const legacyStudents = students.filter(
    (s) => !s.is_test_student && submittedIds.has(s.id)
  );
  return {
    trackedStudents: legacyStudents,
    hasExplicitAssignment: false,
    totalAssignedCount: 0,
    legacySubmittedOnlyIds: new Set(legacyStudents.map((s) => s.id)),
  };
}
