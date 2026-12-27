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
  submitted_at?: string | null;
}): boolean {
  const statusNorm = String(sub.status ?? '')
    .trim()
    .toLowerCase();
  if (COMPLETED_READING_STATUSES.has(statusNorm)) {
    return true;
  }
  if (statusNorm === 'in_progress') return Boolean(sub.submitted_at);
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

/**
 * Normalizes a book's `assigned_student_ids`: trims non-empty strings,
 * removes duplicates while preserving order, and optionally filters out
 * orphaned/deleted student IDs not present in `validStudentIds`.
 */
export function sanitizeAssignedStudentIds(
  ids: readonly string[] | null | undefined,
  validStudentIds?: ReadonlySet<string>
): string[] {
  if (!ids || ids.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim();
    if (!clean || seen.has(clean)) continue;
    if (validStudentIds && !validStudentIds.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

/**
 * Returns the next assigned student list after toggling `studentId`.
 */
export function toggleAssignedStudentId(
  currentIds: readonly string[] | null | undefined,
  studentId: string,
  validStudentIds?: ReadonlySet<string>
): string[] {
  const sanitized = sanitizeAssignedStudentIds(currentIds, validStudentIds);
  const cleanTarget = studentId.trim();
  if (!cleanTarget) return sanitized;
  if (sanitized.includes(cleanTarget)) {
    return sanitized.filter((id) => id !== cleanTarget);
  }
  if (validStudentIds && !validStudentIds.has(cleanTarget)) {
    return sanitized;
  }
  return [...sanitized, cleanTarget];
}

/**
 * Order-insensitive comparison of two assigned-student lists.
 */
export function sameAssignedStudentIds(
  a: readonly string[] | null | undefined,
  b: readonly string[] | null | undefined
): boolean {
  const setA = new Set(sanitizeAssignedStudentIds(a));
  const setB = new Set(sanitizeAssignedStudentIds(b));
  if (setA.size !== setB.size) return false;
  for (const id of setA) {
    if (!setB.has(id)) return false;
  }
  return true;
}
