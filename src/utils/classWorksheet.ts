import { isTestStudentAccount, type WorkspaceSnapshot, type ReadingBookRecord } from '../types';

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

export function canAccessDemoWorksheet(workspace: WorkspaceSnapshot, book: ReadingBookRecord, studentId: string) {
  return Boolean(book.worksheet_class_id && book.status === 'published' &&
    book.assigned_student_ids.includes(studentId) &&
    getWorksheetRoster(workspace, book.worksheet_class_id).some(s => s.id === studentId));
}
