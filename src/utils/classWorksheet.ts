import { isTestStudentAccount, type WorkspaceSnapshot, type ReadingBookRecord, type ReadingActivityRecord } from '../types';

export type WorksheetTarget = { classId: string; studentIds: string[] };

export function getWorksheetRoster(workspace: WorkspaceSnapshot, classId: string) {
  const cls = workspace.classes?.find(c => c.id === classId && !c.is_archived);
  if (!cls) return [];
  const members = new Set((workspace.classMembers ?? [])
    .filter(m => m.class_id === classId).map(m => m.student_id));
  return workspace.students.filter(student => members.has(student.id) && !isTestStudentAccount(student));
}

/** Conversion must be identity-preserving, not reassignment or publication. */
export function canConvertToWorksheet(book: ReadingBookRecord, roster: readonly { id: string }[]): boolean {
  const recipients = new Set(book.assigned_student_ids);
  return !book.worksheet_class_id && roster.length > 0
    && recipients.size === roster.length && recipients.size === book.assigned_student_ids.length
    && roster.every(s => recipients.has(s.id));
}

export function isWorksheetBook(book: Pick<ReadingBookRecord, 'worksheet_class_id' | 'content_kind'>): boolean {
  return Boolean(book.worksheet_class_id) || book.content_kind === 'worksheet';
}

export function canAccessDemoWorksheet(
  workspace: WorkspaceSnapshot,
  book: ReadingBookRecord,
  studentId: string,
  nowMs: number = Date.now()
) {
  if (book.status !== 'published') return false;
  const waves = (workspace.contentDistributions ?? []).filter(
    (d) =>
      d.source_id === book.id &&
      (d.source_kind === 'worksheet' || d.source_kind === 'reading_book')
  );
  // A directly assigned master without distribution history has no legacy class.
  if (!book.worksheet_class_id && !waves.length) return book.assigned_student_ids.includes(studentId);
  for (const wave of waves) {
    if (wave.status !== 'published' || (wave.publish_at && !(Date.parse(wave.publish_at) <= nowMs))) continue;
    if ((wave.excluded_student_ids ?? []).includes(studentId)) continue;
    if ((wave.assigned_student_ids ?? []).includes(studentId)) return true;
    const inTargetClass = (wave.target_class_ids ?? []).some((cid) =>
      getWorksheetRoster(workspace, cid).some((s) => s.id === studentId)
    );
    if (inTargetClass) return true;
  }

  // Legacy single-class fallback
  return Boolean(book.worksheet_class_id &&
    book.assigned_student_ids.includes(studentId) &&
    getWorksheetRoster(workspace, book.worksheet_class_id).some(s => s.id === studentId));
}

/**
 * Some worksheet imports attach the shared article to the first question group.
 * Only lift an unambiguous, independent plain text; never detach interactive blanks,
 * reparse it as Markdown, or change the records used for saving and grading.
 */
export function resolveWorksheetPassage(
  sectionMarkdown: string | null | undefined,
  activities: readonly Pick<ReadingActivityRecord, 'activity_type' | 'payload'>[],
): string | undefined {
  if (sectionMarkdown?.trim()) return undefined;
  let passage: string | undefined;
  for (const { activity_type, payload } of activities) {
    let text: string | undefined;
    if ((activity_type === 'multiple_choice' || activity_type === 'multi_select') && 'passage' in payload) {
      text = payload.passage?.trim();
    } else if (activity_type === 'short_answer' && 'reading_box' in payload && payload.reading_box) {
      const { title, text: body } = payload.reading_box;
      // Keep illustrated reading boxes with their own renderer.
      if (!body?.trim() || body.includes('![')) return undefined;
      text = [title?.trim(), body.trim()].filter(Boolean).join('\n\n');
    }
    if (!text) continue;
    if (/\{\{[^}]+\}\}/.test(text) || (passage && passage !== text)) return undefined;
    passage = text;
  }
  return passage;
}
