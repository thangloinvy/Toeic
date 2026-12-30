import type { ReadingActivityRecord, ReadingSubmissionRecord } from '../../../types';

export function buildReadingGradingIndex(
  bookId: string | undefined,
  submissions: ReadingSubmissionRecord[],
  activities: ReadingActivityRecord[]
) {
  const byStudent = new Map<string, ReadingSubmissionRecord[]>();
  const firstBySection = new Map<string, Map<string, ReadingSubmissionRecord>>();
  const bySection = new Map<string, ReadingActivityRecord[]>();

  if (bookId !== undefined) {
    for (const sub of submissions) {
      if (sub.book_id !== bookId) continue;
      const rows = byStudent.get(sub.student_id) ?? [];
      rows.push(sub);
      byStudent.set(sub.student_id, rows);

      // Keep the first match for the queue, even with duplicate rows in a local snapshot.
      const sections = firstBySection.get(sub.student_id) ?? new Map<string, ReadingSubmissionRecord>();
      if (!sections.has(sub.section_id)) sections.set(sub.section_id, sub);
      firstBySection.set(sub.student_id, sections);
    }
    for (const activity of activities) {
      const rows = bySection.get(activity.section_id) ?? [];
      rows.push(activity);
      bySection.set(activity.section_id, rows);
    }
  }

  return {
    forStudent: (id: string) => byStudent.get(id) ?? [],
    forSection: (id: string) => bySection.get(id) ?? [],
    forQueue: (studentId: string, sectionId: string) => firstBySection.get(studentId)?.get(sectionId),
  };
}

export type ReadingGradingIndex = ReturnType<typeof buildReadingGradingIndex>;
