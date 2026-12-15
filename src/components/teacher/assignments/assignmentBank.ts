import { type AssignmentRecord, type AssignmentStatus, type ClassMemberRecord, type ClassRecord, type StudentRecord } from '../../../types';
import { normalizeVietnameseText } from '../../../services/audioUrlService';

export const statusLabels = {
  all: 'Tất cả',
  published: 'Đang giao',
  draft: 'Bản nháp',
  archived: 'Lưu trữ',
} as const;

export type StatusFilter = 'all' | AssignmentStatus;

export function audienceLabel(
  assignment: Pick<AssignmentRecord, 'target_class_ids' | 'student_id' | 'assigned_student_ids'>,
  classes: readonly ClassRecord[],
  students: readonly StudentRecord[],
  members: readonly ClassMemberRecord[] = [],
) {
  const names = (assignment.target_class_ids ?? []).map(id =>
    classes.find(c => c.id === id)?.name ?? 'Lớp không còn trong danh sách'
  );
  const individual = new Set(assignment.assigned_student_ids);
  if (assignment.student_id) individual.add(assignment.student_id);
  // Some saved class assignments also include a snapshot of their roster.
  if (names.length && individual.size) {
    for (const m of members) {
      if (assignment.target_class_ids?.includes(m.class_id)) individual.delete(m.student_id);
    }
  }
  for (const id of individual) {
    names.push(students.find(s => s.id === id)?.name ?? 'Học sinh không còn trong danh sách');
  }
  return names.join(', ') || 'Tất cả học sinh';
}

export function matchesClass(a: AssignmentRecord, classId: string, memberIds: Set<string> | null) {
  if (!memberIds) return true;
  if (a.target_class_ids?.includes(classId) ||
    (a.student_id && memberIds.has(a.student_id)) ||
    a.assigned_student_ids?.some(id => memberIds.has(id))) return true;
  return !a.student_id && !a.target_class_ids?.length && !a.assigned_student_ids?.length;
}

export function filterBank(
  rows: readonly AssignmentRecord[],
  folder: string,
  subtree: Set<string> | null,
  query: string,
  status: StatusFilter,
  audiences: ReadonlyMap<string, string>,
) {
  const normalized = normalizeVietnameseText(query);
  const counts = { all: 0, published: 0, draft: 0, archived: 0 };
  const without = { folder: 0, query: 0, status: 0 };
  const results = rows.filter(a => {
    const state = a.status ?? 'published';
    const matchesFolder = folder === 'unassigned' ? !a.folder_id
      : !subtree || Boolean(a.folder_id && subtree.has(a.folder_id));
    const matchesQuery = !normalized || normalizeVietnameseText(
      [a.title, a.code, audiences.get(a.id)].join(' ')
    ).includes(normalized);
    const matchesStatus = status === 'all' || state === status;
    if (matchesQuery && matchesStatus) without.folder++;
    if (matchesFolder && matchesStatus) without.query++;
    if (matchesFolder && matchesQuery) {
      without.status++;
      counts.all++;
      counts[state]++;
      return matchesStatus;
    }
    return false;
  });
  return { results, counts, without };
}
