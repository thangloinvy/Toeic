import {
  isManualReadingGradingMode,
  isTestStudentAccount,
  type ClassMemberRecord,
  type ClassRecord,
  type ReadingActivityRecord,
  type ReadingBookRecord,
  type ReadingSectionRecord,
  type StudentRecord,
  type WorkspaceSnapshot,
} from '../types';

export interface EffectiveRecipientsResult {
  uniqueStudentIds: string[];
  duplicateCount: number;
  selectedActiveClassesCount: number;
  perClassMembers: Map<string, StudentRecord[]>;
}

/**
 * Computes deduplicated real student recipients across selected classes and
 * individual picks minus explicit per-student exclusions.
 */
export function resolveEffectiveDeliveryRecipients(params: {
  selectedClassIds: readonly string[];
  selectedStudentIds: readonly string[];
  excludedStudentIds: readonly string[];
  classes: readonly ClassRecord[];
  classMembers: readonly ClassMemberRecord[];
  students: readonly StudentRecord[];
}): EffectiveRecipientsResult {
  const realStudents = params.students.filter((s) => !isTestStudentAccount(s));
  const studentById = new Map(realStudents.map((s) => [s.id, s]));
  const excludedSet = new Set(params.excludedStudentIds);

  const perClassMembers = new Map<string, StudentRecord[]>();
  const activeClassIdSet = new Set(
    params.classes.filter((c) => !c.is_archived).map((c) => c.id)
  );
  for (const cls of params.classes) {
    if (cls.is_archived) continue;
    const memberIds = params.classMembers
      .filter((m) => m.class_id === cls.id)
      .map((m) => m.student_id);
    const members = memberIds
      .map((id) => studentById.get(id))
      .filter((s): s is StudentRecord => Boolean(s));
    perClassMembers.set(cls.id, members);
  }

  const seen = new Set<string>();
  let rawCount = 0;
  const uniqueIds: string[] = [];
  let selectedActiveClassesCount = 0;

  for (const cid of params.selectedClassIds) {
    if (!activeClassIdSet.has(cid)) continue;
    selectedActiveClassesCount += 1;
    for (const member of perClassMembers.get(cid) ?? []) {
      if (excludedSet.has(member.id)) continue;
      rawCount += 1;
      if (!seen.has(member.id)) {
        seen.add(member.id);
        uniqueIds.push(member.id);
      }
    }
  }

  for (const sid of params.selectedStudentIds) {
    if (!studentById.has(sid) || excludedSet.has(sid)) continue;
    rawCount += 1;
    if (!seen.has(sid)) {
      seen.add(sid);
      uniqueIds.push(sid);
    }
  }

  return {
    uniqueStudentIds: uniqueIds,
    duplicateCount: Math.max(0, rawCount - uniqueIds.length),
    selectedActiveClassesCount,
    perClassMembers,
  };
}

export function resolveDeliveryButtonLabel(params: {
  studentCount: number;
  classCount: number;
  publishAtIso?: string | null;
  singleStudentName?: string | null;
}): string {
  const { studentCount, classCount, publishAtIso, singleStudentName } = params;
  const isScheduled =
    Boolean(publishAtIso) && new Date(publishAtIso as string).getTime() > Date.now() + 60_000;
  const timeLabel = isScheduled
    ? new Date(publishAtIso as string).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  if (studentCount <= 0) {
    return isScheduled ? 'Chọn người nhận để hẹn giao' : 'Chọn người nhận';
  }

  const targetText =
    studentCount === 1 && singleStudentName
      ? singleStudentName
      : classCount > 1
        ? `${classCount} lớp · ${studentCount} học sinh`
        : `${studentCount} học sinh`;

  return isScheduled && timeLabel
    ? `Hẹn giao cho ${targetText} · ${timeLabel}`
    : `Giao cho ${targetText}`;
}

export function formatQuickDuePreset(daysFromNow: number, baseNow: Date = new Date()): string {
  const d = new Date(baseNow.getTime());
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(21, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function isPastDateWarning(localOrIso: string | null | undefined, nowMs: number = Date.now()): boolean {
  if (!localOrIso) return false;
  const ts = new Date(localOrIso).getTime();
  return Number.isFinite(ts) && ts < nowMs;
}

export interface WorksheetPreflightCheckItem {
  id: string;
  level: 'ok' | 'warning' | 'error';
  label: string;
  targetSectionId?: string;
}

export interface WorksheetPreflightResult {
  items: WorksheetPreflightCheckItem[];
  blockingErrors: number;
  warnings: number;
  sectionCount: number;
  questionCount: number;
  estimatedMinutes: number;
}

export function countActivityQuestions(activity: ReadingActivityRecord): number {
  const p = activity.payload as Record<string, unknown> | null;
  if (!p) return 0;
  if (Array.isArray(p.items)) return p.items.length;
  if (Array.isArray(p.questions)) return p.questions.length;
  if (Array.isArray(p.left_items)) return p.left_items.length;
  if (Array.isArray(p.blank_ids)) return p.blank_ids.length;
  return 1;
}

export function hasAutoAnswerKey(activity: ReadingActivityRecord): boolean {
  if (activity.has_answer_key) return true;
  const key = activity.answer_key;
  if (Array.isArray(key)) return key.length > 0;
  if (key && typeof key === 'object') return Object.keys(key).length > 0;
  return false;
}

/**
 * Automated pre-flight validation before delivering a worksheet.
 * Open-ended / manual teacher-graded activities are NEVER blocked for lacking auto keys.
 */
export function buildWorksheetPreflightCheck(params: {
  book: ReadingBookRecord;
  sections: readonly ReadingSectionRecord[];
  activities: readonly ReadingActivityRecord[];
  recipientCount: number;
}): WorksheetPreflightResult {
  const { sections, activities, recipientCount } = params;
  const items: WorksheetPreflightCheckItem[] = [];
  let questionCount = 0;
  let missingAutoKeyCount = 0;
  let firstMissingKeySectionId: string | undefined;

  for (const act of activities) {
    questionCount += countActivityQuestions(act);
    const isManual =
      isManualReadingGradingMode(act.grading_mode) ||
      act.grading_mode === 'opinion_only' ||
      act.activity_type === 'short_answer' ||
      act.activity_type === 'writing_project';
    if (!isManual && !hasAutoAnswerKey(act)) {
      missingAutoKeyCount += 1;
      if (!firstMissingKeySectionId) firstMissingKeySectionId = act.section_id;
    }
  }

  const estimatedMinutes = Math.max(5, Math.ceil(questionCount * 1.5));

  if (sections.length === 0) {
    items.push({
      id: 'no-sections',
      level: 'error',
      label: 'Phiếu chưa có phần bài tập nào',
    });
  } else {
    items.push({
      id: 'sections-ok',
      level: 'ok',
      label: `${sections.length} phần bài tập`,
    });
  }

  if (questionCount === 0) {
    items.push({
      id: 'no-questions',
      level: 'error',
      label: 'Chưa có câu hỏi nào trong phiếu',
    });
  } else {
    items.push({
      id: 'questions-ok',
      level: 'ok',
      label: `${questionCount} câu hỏi đã nhận diện`,
    });
  }

  if (recipientCount === 0) {
    items.push({
      id: 'no-recipients',
      level: 'error',
      label: 'Chưa chọn học viên nhận bài',
    });
  } else {
    items.push({
      id: 'recipients-ok',
      level: 'ok',
      label: `${recipientCount} học sinh có quyền truy cập`,
    });
  }

  if (missingAutoKeyCount > 0) {
    items.push({
      id: 'missing-auto-key',
      level: 'warning',
      label: `${missingAutoKeyCount} bài tự chấm chưa cài đáp án (vẫn có thể giao)`,
      targetSectionId: firstMissingKeySectionId,
    });
  }

  return {
    items,
    blockingErrors: items.filter((i) => i.level === 'error').length,
    warnings: items.filter((i) => i.level === 'warning').length,
    sectionCount: sections.length,
    questionCount,
    estimatedMinutes,
  };
}

export interface DayWorkloadCell {
  dayLabel: string; // T2..T7
  dateKey: string; // YYYY-MM-DD
  minutes: number;
  count: number;
  overloaded: boolean;
}

/**
 * Lightweight 6-day (Mon–Sat) workload strip showing minutes of work already due
 * for selected classes so teachers spot overloaded days before assigning more.
 */
export function buildWeeklyWorkloadGrid(
  workspace: WorkspaceSnapshot,
  classIds: readonly string[],
  baseDate: Date = new Date()
): DayWorkloadCell[] {
  const labels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const monday = new Date(baseDate.getTime());
  const jsDay = monday.getDay(); // 0=Sun..6=Sat
  const offsetToMon = jsDay === 0 ? -6 : 1 - jsDay;
  monday.setDate(monday.getDate() + offsetToMon);
  monday.setHours(0, 0, 0, 0);

  const cells: DayWorkloadCell[] = labels.map((dayLabel, idx) => {
    const d = new Date(monday.getTime());
    d.setDate(monday.getDate() + idx);
    const pad = (n: number) => String(n).padStart(2, '0');
    return {
      dayLabel,
      dateKey: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      minutes: 0,
      count: 0,
      overloaded: false,
    };
  });
  const byKey = new Map(cells.map((c) => [c.dateKey, c]));
  const classSet = new Set(classIds);

  const addDue = (iso: string | null | undefined, minutes: number) => {
    if (!iso) return;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return;
    const pad = (n: number) => String(n).padStart(2, '0');
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const cell = byKey.get(key);
    if (cell) {
      cell.minutes += minutes;
      cell.count += 1;
      cell.overloaded = cell.minutes >= 45 || cell.count >= 3;
    }
  };

  for (const dist of workspace.contentDistributions ?? []) {
    if (dist.status !== 'published' || !dist.due_at) continue;
    if (classSet.size > 0 && !dist.target_class_ids.some((id) => classSet.has(id))) continue;
    const est = dist.source_kind === 'assignment' ? 20 : 12;
    addDue(dist.due_at, est);
  }

  for (const a of workspace.assignments ?? []) {
    if ((a.status ?? 'published') !== 'published' || !a.due_at) continue;
    if (classSet.size > 0 && !(a.target_class_ids ?? []).some((id) => classSet.has(id))) continue;
    addDue(a.due_at, Math.min(45, Math.max(5, a.time_limit_minutes || 15)));
  }

  return cells;
}

/**
 * Resolves worksheet title cleanly:
 * 1. If teacher typed a manual title (`customTitle`), NEVER overwrite it on re-analyze.
 * 2. Otherwise use parsed heading if valid and not the reading-book fallback.
 * 3. Otherwise derive from first non-empty line, falling back to 'Phiếu bài tập mới'.
 */
export function resolveWorksheetTitle(params: {
  customTitle?: string | null;
  titleTouched?: boolean;
  parsedTitle?: string | null;
  sourceText?: string | null;
  fallback?: string;
}): string {
  const fallback = params.fallback ?? 'Phiếu bài tập mới';
  const custom = params.customTitle?.trim() ?? '';
  if (params.titleTouched && custom) return custom;

  const parsed = params.parsedTitle?.trim() ?? '';
  if (parsed && !/^sách đọc mở rộng mới$/i.test(parsed)) return parsed;

  const firstLine = (params.sourceText ?? '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^#+\s*/, '').replace(/^\*+|\*+$/g, '').trim())
    .find(Boolean);
  if (firstLine && firstLine.length <= 90) return firstLine;
  return custom || fallback;
}
