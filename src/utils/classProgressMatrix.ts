import type { AssignmentTrack, ClassRecord, ClassroomProgressStatus, ContentDistributionRecord } from '../types';
import type { InboxSkillType } from './inboxClassifier';

export function matchesProgressTrack(group: ClassRecord, track: AssignmentTrack | 'all') {
  return track === 'all' || track === 'speed_reading' || group.primary_track === 'general'
    || group.primary_track === track || group.supported_tracks.some(value => value === track);
}

export interface ProgressCell {
  status: ClassroomProgressStatus | 'not_assigned';
  label: string;
  overdue: boolean;
  dueAt?: string | null;
  draft?: boolean;
}

export interface MatrixTaskColumn {
  key: string;
  skill: InboxSkillType;
  title: string;
  dueAt?: string | null;
  createdAt?: string | null;
  getCell: (studentId: string) => ProgressCell;
}

export function indexProgress<T extends { student_id: string }>(
  rows: readonly T[], taskId: (row: T) => string | null | undefined, time?: (row: T) => string
) {
  const tasks = new Map<string, Map<string, T>>();
  for (const row of rows) {
    const id = taskId(row);
    if (!id) continue;
    if (!tasks.has(id)) tasks.set(id, new Map());
    const students = tasks.get(id)!;
    const prev = students.get(row.student_id);
    // First row wins on ties, matching the original stable sort.
    if (!prev || (time && (Number.isFinite(Date.parse(time(row))) && Number.isFinite(Date.parse(time(prev)))
      ? Date.parse(time(row)) > Date.parse(time(prev)) : time(row).localeCompare(time(prev)) > 0))) students.set(row.student_id, row);
  }
  return (task: string, student: string) => tasks.get(task)?.get(student);
}

export function classDistributionIndex(
  waves: readonly ContentDistributionRecord[], classId: string, members: readonly { id: string }[],
  individual: boolean, now: number
) {
  // An empty map means a known source with no active recipients here.
  const sources = new Map<string, Map<string, string | null>>();
  for (const wave of waves) {
    if (wave.source_kind === 'video_worksheet' || wave.status === 'draft') continue;
    const key = (wave.source_kind === 'assignment' ? 'exam:' : 'reading:') + wave.source_id;
    if (!sources.has(key)) sources.set(key, new Map());
    if (wave.status !== 'published' || (wave.publish_at && !(Date.parse(wave.publish_at) <= now))) continue;
    const recipients = sources.get(key)!;
    const whole = wave.target_class_ids?.includes(classId);
    const direct = new Set(wave.assigned_student_ids);
    const excluded = new Set(wave.excluded_student_ids);
    for (const { id } of members) {
      if (excluded.has(id) || !(whole || (individual && direct.has(id)))) continue;
      const prior = recipients.get(id);
      // One submission satisfies overlapping waves. Use the earliest applicable deadline.
      if (!prior || (wave.due_at && Date.parse(wave.due_at) < Date.parse(prior))) {
        recipients.set(id, wave.due_at ?? null);
      }
    }
  }
  return sources;
}

export function studentWork(columns: readonly MatrixTaskColumn[], id: string) {
  const remaining = [];
  let pending = 0;
  let assigned = 0;
  for (const col of columns) {
    const cell = col.getCell(id);
    if (cell.status === 'not_assigned') continue;
    assigned++;
    if (cell.status === 'submitted_pending') pending++;
    if (cell.status !== 'not_started' && cell.status !== 'needs_redo') continue;
    remaining.push({
      key: col.key, title: col.title, skill: col.skill, overdue: cell.overdue,
      reason: cell.status === 'needs_redo' ? 'Cần sửa' : cell.draft ? 'Đang làm dở' : 'Chưa nộp',
      dueAt: cell.dueAt === undefined ? col.dueAt : cell.dueAt,
    });
  }
  remaining.sort((a, b) => (a.dueAt ? Date.parse(a.dueAt) : Infinity) - (b.dueAt ? Date.parse(b.dueAt) : Infinity));
  return { remaining, pending, assigned };
}
