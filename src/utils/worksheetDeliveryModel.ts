import { indexProgress } from './classProgressMatrix';
import {
  isManualReadingGradingMode,
  isTestStudentAccount,
  type ClassMemberRecord,
  type ClassRecord,
  type ReadingActivityRecord,
  type ReadingBookRecord,
  type ReadingSectionRecord,
  type ReadingTeacherItemNotesMap,
  type StudentRecord,
  type WorkspaceSnapshot,
} from '../types';
import {
  isReadingDraftReviewOnly,
  isReadingSubmissionCompletedByStudent,
  resolveExamProgressStatus,
} from './progressStatusHelpers';
import { getReadingWorkflowMeta } from './readingFeedbackCodec';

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
  isRedelivery?: boolean;
}): string {
  const { studentCount, classCount, publishAtIso, singleStudentName, isRedelivery } = params;
  const isScheduled =
    Boolean(publishAtIso) && new Date(publishAtIso as string).getTime() > Date.now() + 60_000;
  const timeLabel = isScheduled
    ? new Date(publishAtIso as string).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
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

  const verb = isScheduled ? 'Hẹn giao cho' : isRedelivery ? 'Giao lại cho' : 'Giao cho';
  return isScheduled && timeLabel
    ? `${verb} ${targetText} · ${timeLabel}`
    : `${verb} ${targetText}`;
}

export function formatQuickDuePreset(daysFromNow: number, baseNow: Date = new Date()): string {
  const d = new Date(baseNow.getTime());
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(21, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const VI_WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

/**
 * Formats an ISO or `datetime-local` value into crisp Vietnamese 24h display,
 * e.g. "CN, 27/12 · 21:00" (never US "12/27/2026, 09:00 PM").
 */
export function formatVietnameseDateTimeShort(localOrIso: string | null | undefined): string {
  if (!localOrIso) return '';
  const d = new Date(localOrIso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const wd = VI_WEEKDAYS[d.getDay()];
  return `${wd}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function getActiveDuePresetDays(
  dueAtLocal: string | null | undefined,
  baseNow: Date = new Date()
): 1 | 3 | 7 | null {
  if (!dueAtLocal) return null;
  const trimmed = dueAtLocal.trim();
  for (const days of [1, 3, 7] as const) {
    if (trimmed === formatQuickDuePreset(days, baseNow)) return days;
  }
  return null;
}

export interface DeliveryScheduleValidation {
  valid: boolean;
  publishError: string | null;
  dueError: string | null;
  firstError: string | null;
}

/**
 * Strict schedule validator shared across Worksheet and Exam delivery drawers:
 * blocks past publish times, missing scheduled publish time, past due dates,
 * and due dates that are not strictly after the scheduled open time.
 */
export function validateDeliverySchedule(params: {
  scheduleMode: 'now' | 'later';
  publishAtLocal?: string | null;
  dueAtLocal?: string | null;
  nowMs?: number;
}): DeliveryScheduleValidation {
  const { scheduleMode, publishAtLocal, dueAtLocal, nowMs = Date.now() } = params;
  let publishError: string | null = null;
  let dueError: string | null = null;
  let publishTs: number | null = null;

  if (scheduleMode === 'later') {
    if (!publishAtLocal?.trim()) {
      publishError = 'Vui lòng chọn thời điểm mở bài khi hẹn giờ.';
    } else {
      const ts = new Date(publishAtLocal).getTime();
      if (!Number.isFinite(ts)) {
        publishError = 'Thời điểm mở bài không hợp lệ.';
      } else if (ts <= nowMs) {
        publishError = 'Thời điểm hẹn giờ phải ở trong tương lai.';
      } else {
        publishTs = ts;
      }
    }
  }

  if (dueAtLocal?.trim()) {
    const dueTs = new Date(dueAtLocal).getTime();
    if (!Number.isFinite(dueTs)) {
      dueError = 'Hạn nộp không hợp lệ.';
    } else if (dueTs <= nowMs) {
      dueError = 'Hạn nộp phải ở trong tương lai.';
    } else if (publishTs !== null && dueTs <= publishTs) {
      dueError = 'Hạn nộp phải sau thời điểm mở bài.';
    }
  }

  const firstError = publishError || dueError;
  return {
    valid: !firstError,
    publishError,
    dueError,
    firstError,
  };
}

export function formatDeliveryFooterSummary(params: {
  studentCount: number;
  classCount: number;
  dueAtLocal?: string | null;
  publishAtLocal?: string | null;
  scheduleMode?: 'now' | 'later';
}): string {
  const parts: string[] = [];
  if (params.studentCount <= 0) {
    parts.push('Chưa chọn người nhận');
  } else if (params.classCount > 1) {
    parts.push(`${params.classCount} lớp · ${params.studentCount} học sinh`);
  } else {
    parts.push(`${params.studentCount} học sinh`);
  }
  if (params.scheduleMode === 'later' && params.publishAtLocal) {
    const openLabel = formatVietnameseDateTimeShort(params.publishAtLocal);
    if (openLabel) parts.push(`Mở ${openLabel}`);
  }
  if (params.dueAtLocal) {
    const dueLabel = formatVietnameseDateTimeShort(params.dueAtLocal);
    if (dueLabel) parts.push(`Hạn ${dueLabel}`);
  } else {
    parts.push('Không giới hạn hạn nộp');
  }
  return parts.join(' · ');
}

export type DeliveryStudentStatus =
  | 'none'
  | 'scheduled'
  | 'assigned_unstarted'
  | 'opened'
  | 'submitted'
  | 'needs_grading'
  | 'overdue';

export const DELIVERY_STUDENT_STATUS_META: Record<
  Exclude<DeliveryStudentStatus, 'none'>,
  { label: string; shortLabel: string; tone: 'neutral' | 'primary' | 'pending' | 'success' | 'error' }
> = {
  scheduled: { label: 'Đã hẹn giờ', shortLabel: 'Hẹn giờ', tone: 'primary' },
  assigned_unstarted: { label: 'Đã giao · Chưa làm', shortLabel: 'Chưa làm', tone: 'neutral' },
  opened: { label: 'Đã mở · Đang làm', shortLabel: 'Đã mở', tone: 'primary' },
  submitted: { label: 'Đã nộp', shortLabel: 'Đã nộp', tone: 'success' },
  needs_grading: { label: 'Đã nộp · Cần chấm', shortLabel: 'Cần chấm', tone: 'pending' },
  overdue: { label: 'Quá hạn', shortLabel: 'Quá hạn', tone: 'error' },
};

export interface DeliveryTrackingCounts {
  total: number;
  scheduled: number;
  assigned_unstarted: number;
  opened: number;
  submitted: number;
  needs_grading: number;
  overdue: number;
  nearestDueAt: string | null;
  scheduledOpenAt: string | null;
}

function resolveWaveEffectiveStudentIds(
  wave: { target_class_ids?: string[]; assigned_student_ids?: string[]; excluded_student_ids?: string[] },
  classMembers: readonly ClassMemberRecord[],
  realIdSet: ReadonlySet<string>
): string[] {
  const excluded = new Set(wave.excluded_student_ids ?? []);
  const ids = new Set<string>();
  const classSet = new Set(wave.target_class_ids ?? []);
  for (const m of classMembers) {
    if (classSet.has(m.class_id) && realIdSet.has(m.student_id) && !excluded.has(m.student_id)) {
      ids.add(m.student_id);
    }
  }
  for (const sid of wave.assigned_student_ids ?? []) {
    if (realIdSet.has(sid) && !excluded.has(sid)) ids.add(sid);
  }
  return [...ids];
}

function resolveReadingStatusForStudent(
  subs: readonly {
    status: string;
    grading_status?: string;
    section_id: string;
    submitted_at?: string | null;
    reviewed_at?: string | null;
    teacher_reviewed_at?: string | null;
    teacher_feedback?: string | null;
    teacher_item_notes?: ReadingTeacherItemNotesMap | null;
  }[],
  totalSections: number,
  isScheduledFuture: boolean,
  isPastDue: boolean
): Exclude<DeliveryStudentStatus, 'none'> {
  if (subs.length > 0) {
    // Only a complete worksheet can leave the student reminder list.
    const submitted = new Set(
      subs.filter(isReadingSubmissionCompletedByStudent).map(s => s.section_id)
    );
    const waitingForRewrite = subs.some(s =>
      s.status !== 'submitted' && getReadingWorkflowMeta(s.teacher_item_notes)?.redo_required
    );
    if (submitted.size < Math.max(1, totalSections) || waitingForRewrite) return 'opened';
    const needsGrade = subs.some(s =>
      s.status === 'submitted' && (getReadingWorkflowMeta(s.teacher_item_notes)?.redo_required ||
        isReadingDraftReviewOnly(s))
    );
    return needsGrade ? 'needs_grading' : 'submitted';
  }
  if (isScheduledFuture) return 'scheduled';
  if (isPastDue) return 'overdue';
  return 'assigned_unstarted';
}

export function computeWorksheetStudentStatuses(
  workspace: WorkspaceSnapshot,
  book: ReadingBookRecord,
  waves: readonly {
    target_class_ids?: string[];
    assigned_student_ids?: string[];
    excluded_student_ids?: string[];
    publish_at?: string | null;
    due_at?: string | null;
    status: string;
  }[],
  nowMs: number = Date.now()
): Map<string, Exclude<DeliveryStudentStatus, 'none'>> {
  const realIdSet = new Set(
    (workspace.students ?? []).filter((s) => !isTestStudentAccount(s)).map((s) => s.id)
  );
  const members = workspace.classMembers ?? [];
  const sections = new Set((workspace.readingSections ?? [])
    .filter(s => s.book_id === book.id && s.is_unlocked !== false).map(s => s.id));
  const totalSections = sections.size;
  const subsByStudent = new Map<
    string,
    Array<{
      status: string;
      grading_status?: string;
      section_id: string;
      submitted_at?: string | null;
      reviewed_at?: string | null;
      teacher_reviewed_at?: string | null;
      teacher_feedback?: string | null;
      teacher_item_notes?: ReadingTeacherItemNotesMap | null;
    }>
  >();
  for (const sub of workspace.readingSubmissions ?? []) {
    if (sub.book_id !== book.id || !sections.has(sub.section_id) || !realIdSet.has(sub.student_id)) continue;
    const list = subsByStudent.get(sub.student_id) ?? [];
    list.push(sub);
    subsByStudent.set(sub.student_id, list);
  }

  const studentMeta = new Map<string, { scheduledOnly: boolean; pastDue: boolean }>();
  const publishedWaves = waves.filter((w) => w.status === 'published');
  for (const w of publishedWaves) {
    const isFuture = Boolean(w.publish_at && new Date(w.publish_at).getTime() > nowMs);
    const isOverdue = Boolean(!isFuture && w.due_at && new Date(w.due_at).getTime() < nowMs);
    for (const sid of resolveWaveEffectiveStudentIds(w, members, realIdSet)) {
      const prev = studentMeta.get(sid);
      if (!prev) {
        studentMeta.set(sid, { scheduledOnly: isFuture, pastDue: isOverdue });
      } else {
        studentMeta.set(sid, {
          scheduledOnly: prev.scheduledOnly && isFuture,
          pastDue: prev.pastDue || isOverdue,
        });
      }
    }
  }
  // Legacy class rosters are frozen. New direct grants coexist with any scheduled waves.
  const hasDirect = book.worksheet_class_id || !(book.wave_only ?? waves.some(w => w.status !== 'draft'));
  for (const sid of hasDirect ? book.assigned_student_ids ?? [] : []) {
    if (book.worksheet_class_id && !members.some(m => m.class_id === book.worksheet_class_id && m.student_id === sid)) continue;
    if (realIdSet.has(sid) && !studentMeta.get(sid)?.pastDue) {
      studentMeta.set(sid, { scheduledOnly: false, pastDue: false });
    }
  }

  const result = new Map<string, Exclude<DeliveryStudentStatus, 'none'>>();
  for (const [sid, meta] of studentMeta) {
    const subs = subsByStudent.get(sid) ?? [];
    result.set(sid, resolveReadingStatusForStudent(subs, totalSections, meta.scheduledOnly, meta.pastDue));
  }
  for (const [sid, subs] of subsByStudent) {
    if (!result.has(sid) && !book.wave_only && !waves.length && !book.worksheet_class_id && !book.assigned_student_ids?.length) {
      result.set(sid, resolveReadingStatusForStudent(subs, totalSections, false, false));
    }
  }
  return result;
}

export function computeWorksheetTrackingCounts(
  workspace: WorkspaceSnapshot,
  book: ReadingBookRecord,
  waves: readonly {
    target_class_ids?: string[];
    assigned_student_ids?: string[];
    excluded_student_ids?: string[];
    publish_at?: string | null;
    due_at?: string | null;
    status: string;
  }[],
  nowMs: number = Date.now()
): DeliveryTrackingCounts {
  const statusMap = computeWorksheetStudentStatuses(workspace, book, waves, nowMs);
  const counts: DeliveryTrackingCounts = {
    total: statusMap.size,
    scheduled: 0,
    assigned_unstarted: 0,
    opened: 0,
    submitted: 0,
    needs_grading: 0,
    overdue: 0,
    nearestDueAt: null,
    scheduledOpenAt: null,
  };
  for (const st of statusMap.values()) counts[st] += 1;

  const published = waves.filter((w) => w.status === 'published');
  const dueDates = published
    .map((w) => w.due_at)
    .filter((d): d is string => Boolean(d && !Number.isNaN(new Date(d).getTime())))
    .sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
  const upcomingDue = dueDates.find((d) => new Date(d).getTime() >= nowMs);
  counts.nearestDueAt = upcomingDue ?? dueDates[dueDates.length - 1] ?? null;

  const futureOpens = published
    .map((w) => w.publish_at)
    .filter((d): d is string => Boolean(d && new Date(d).getTime() > nowMs))
    .sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
  counts.scheduledOpenAt = futureOpens[0] ?? null;
  return counts;
}

export function computeWaveTrackingCounts(
  workspace: WorkspaceSnapshot,
  wave: {
    source_kind: string;
    source_id: string;
    target_class_ids?: string[];
    assigned_student_ids?: string[];
    excluded_student_ids?: string[];
    publish_at?: string | null;
    due_at?: string | null;
    status: string;
  },
  nowMs: number = Date.now()
): DeliveryTrackingCounts {
  const realIdSet = new Set(
    (workspace.students ?? []).filter((s) => !isTestStudentAccount(s)).map((s) => s.id)
  );
  const recipientIds = resolveWaveEffectiveStudentIds(wave, workspace.classMembers ?? [], realIdSet);
  const isFuture = Boolean(
    wave.status === 'published' && wave.publish_at && new Date(wave.publish_at).getTime() > nowMs
  );
  const isPastDue = Boolean(
    wave.status === 'published' && !isFuture && wave.due_at && new Date(wave.due_at).getTime() < nowMs
  );

  const counts: DeliveryTrackingCounts = {
    total: recipientIds.length,
    scheduled: 0,
    assigned_unstarted: 0,
    opened: 0,
    submitted: 0,
    needs_grading: 0,
    overdue: 0,
    nearestDueAt: wave.due_at ?? null,
    scheduledOpenAt: isFuture ? wave.publish_at ?? null : null,
  };

  if (wave.source_kind === 'assignment') {
    const latest = indexProgress(workspace.submissions ?? [], row => row.assignment_id, row => row.submitted_at);
    for (const sid of recipientIds) {
      const status = resolveExamProgressStatus(latest(wave.source_id, sid));
      if (status === 'submitted_pending') counts.needs_grading++;
      else if (status === 'completed') counts.submitted++;
      else if (status === 'needs_redo') {
        if (isPastDue) counts.overdue++;
        else counts.opened++;
      } else if (isFuture) {
        counts.scheduled += 1;
      } else if (isPastDue) {
        counts.overdue += 1;
      } else {
        counts.assigned_unstarted += 1;
      }
    }
    return counts;
  }

  const sections = new Set((workspace.readingSections ?? [])
    .filter(s => s.book_id === wave.source_id && s.is_unlocked !== false).map(s => s.id));
  const totalSections = sections.size;
  const byStudent = new Map<string, NonNullable<WorkspaceSnapshot['readingSubmissions']>>();
  for (const sub of workspace.readingSubmissions ?? []) {
    if (!sections.has(sub.section_id)) continue;
    if (!byStudent.has(sub.student_id)) byStudent.set(sub.student_id, []);
    byStudent.get(sub.student_id)!.push(sub);
  }
  for (const sid of recipientIds) {
    const subs = byStudent.get(sid) ?? [];
    const st = resolveReadingStatusForStudent(subs, totalSections, isFuture, isPastDue);
    counts[st] += 1;
  }
  return counts;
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
