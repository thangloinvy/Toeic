import {
  isTestStudentAccount,
  type AssignmentRecord,
  type ClassMemberRecord,
  type ClassRecord,
  type QuestionRecord,
  type StudentRecord,
  type SubmissionRecord,
} from '../types';
import {
  isPastDateWarning,
  resolveEffectiveDeliveryRecipients,
  validateDeliverySchedule,
} from './worksheetDeliveryModel';

export type DeliveryModePresetId = 'practice' | 'homework' | 'exam';
export type AnswerRevealPolicy = 'after_submit' | 'after_due' | 'manual';

export interface DeliveryModePreset {
  id: DeliveryModePresetId;
  emoji: string;
  label: string;
  description: string;
  maxAttempts: number;
  allowPause: boolean;
  answerRevealPolicy: AnswerRevealPolicy;
  showResultImmediately: boolean;
  requireDueDate: boolean;
  defaultDueDays: number | null;
  allowLateSubmit: boolean;
  autoCloseAtDue: boolean;
}

export const DELIVERY_MODE_PRESETS: Record<DeliveryModePresetId, DeliveryModePreset> = {
  practice: {
    id: 'practice',
    emoji: '📖',
    label: 'Luyện tập',
    description: 'Làm lại nhiều lần, xem giải thích ngay sau nộp.',
    maxAttempts: 0, // 0 = unlimited
    allowPause: true,
    answerRevealPolicy: 'after_submit',
    showResultImmediately: true,
    requireDueDate: false,
    defaultDueDays: null,
    allowLateSubmit: true,
    autoCloseAtDue: false,
  },
  homework: {
    id: 'homework',
    emoji: '📝',
    label: 'Bài tập về nhà',
    description: 'Có hạn nộp, cho phép sửa lại theo yêu cầu giáo viên.',
    maxAttempts: 2,
    allowPause: true,
    answerRevealPolicy: 'after_submit',
    showResultImmediately: true,
    requireDueDate: true,
    defaultDueDays: 3,
    allowLateSubmit: true,
    autoCloseAtDue: false,
  },
  exam: {
    id: 'exam',
    emoji: '⏱️',
    label: 'Kiểm tra',
    description: 'Giới hạn thời gian, 1 lượt làm, ẩn đáp án sau khi nộp.',
    maxAttempts: 1,
    allowPause: false,
    answerRevealPolicy: 'manual',
    showResultImmediately: false,
    requireDueDate: true,
    defaultDueDays: 1,
    allowLateSubmit: false,
    autoCloseAtDue: true,
  },
};

export interface AssignmentPreflightItem {
  id: string;
  severity: 'ok' | 'warning' | 'blocker';
  label: string;
  questionIndex?: number;
}

export interface AssignmentPreflightResult {
  items: AssignmentPreflightItem[];
  blockers: AssignmentPreflightItem[];
  warnings: AssignmentPreflightItem[];
  canDeliver: boolean;
}

export function isListeningQuestionRequiringAudio(q: QuestionRecord): boolean {
  if (q.part >= 1 && q.part <= 4) return true;
  if (q.skill_section === 'listening') return true;
  return false;
}

export function questionHasAnswerKey(q: QuestionRecord): boolean {
  if (Array.isArray(q.accepted_answers) && q.accepted_answers.some((a) => String(a ?? '').trim())) {
    return true;
  }
  return Boolean(String(q.correct_option ?? '').trim());
}

/**
 * Strict pre-flight gate before delivering an exam/assignment:
 * - BLOCKERS prevent confirming delivery and point directly to the offending question:
 *   1. Missing required answer key
 *   2. Listening question (Part 1–4 / skill_section='listening') missing audio URL
 *   3. Zero recipients selected
 *   4. Past due date
 * - WARNINGS inform without blocking:
 *   1. Students who already received the assignment
 *   2. Students who already completed the assignment
 *   3. Missing explanations
 */
export function buildAssignmentPreflightCheck(params: {
  assignment: AssignmentRecord;
  questions: readonly QuestionRecord[];
  recipientIds: readonly string[];
  scheduleMode?: 'now' | 'later';
  publishAtLocal?: string | null;
  dueAtLocal?: string | null;
  alreadyAssignedIds?: ReadonlySet<string>;
  completedStudentIds?: ReadonlySet<string>;
  nowMs?: number;
}): AssignmentPreflightResult {
  const {
    questions,
    recipientIds,
    scheduleMode = 'now',
    publishAtLocal,
    dueAtLocal,
    alreadyAssignedIds = new Set(),
    completedStudentIds = new Set(),
    nowMs = Date.now(),
  } = params;

  const items: AssignmentPreflightItem[] = [];

  if (questions.length === 0) {
    items.push({
      id: 'no-questions',
      severity: 'blocker',
      label: 'Đề chưa có câu hỏi nào.',
    });
  } else {
    items.push({
      id: 'questions-ok',
      severity: 'ok',
      label: `${questions.length} câu hỏi sẵn sàng`,
    });
  }

  let firstMissingKeyIdx = -1;
  let missingKeyCount = 0;
  let firstMissingAudioIdx = -1;
  let missingAudioCount = 0;
  let missingExplanationCount = 0;

  // Allow shared-audio Part 3/4 groups where only one question in the group carries audio_url
  const groupsWithAudio = new Set<string>();
  for (const q of questions) {
    if (q.group_id && q.audio_url?.trim()) {
      groupsWithAudio.add(q.group_id);
    }
  }

  questions.forEach((q, idx) => {
    if (!questionHasAnswerKey(q)) {
      missingKeyCount += 1;
      if (firstMissingKeyIdx === -1) firstMissingKeyIdx = idx;
    }
    const hasOwnOrGroupAudio =
      Boolean(q.audio_url?.trim()) ||
      Boolean(q.group_id && groupsWithAudio.has(q.group_id));
    if (isListeningQuestionRequiringAudio(q) && !hasOwnOrGroupAudio) {
      missingAudioCount += 1;
      if (firstMissingAudioIdx === -1) firstMissingAudioIdx = idx;
    }
    if (!q.explanation?.trim()) {
      missingExplanationCount += 1;
    }
  });

  if (missingKeyCount > 0) {
    items.push({
      id: 'missing-answer-key',
      severity: 'blocker',
      label: `${missingKeyCount} câu thiếu đáp án bắt buộc`,
      questionIndex: firstMissingKeyIdx,
    });
  }

  if (missingAudioCount > 0) {
    items.push({
      id: 'missing-listening-audio',
      severity: 'blocker',
      label: `${missingAudioCount} câu Listening thiếu file audio`,
      questionIndex: firstMissingAudioIdx,
    });
  }

  if (recipientIds.length === 0) {
    items.push({
      id: 'no-recipients',
      severity: 'blocker',
      label: 'Chưa chọn học viên nhận đề',
    });
  } else {
    items.push({
      id: 'recipients-ok',
      severity: 'ok',
      label: `${recipientIds.length} học sinh sẽ nhận đề`,
    });
  }

  const scheduleCheck = validateDeliverySchedule({
    scheduleMode,
    publishAtLocal,
    dueAtLocal,
    nowMs,
  });
  if (scheduleCheck.publishError) {
    items.push({
      id: 'invalid-publish-date',
      severity: 'blocker',
      label: scheduleCheck.publishError,
    });
  }
  if (scheduleCheck.dueError) {
    items.push({
      id: 'past-due-date',
      severity: 'blocker',
      label: dueAtLocal && isPastDateWarning(dueAtLocal, nowMs)
        ? 'Hạn nộp đang ở trong quá khứ — vui lòng chỉnh lại ngày giờ'
        : scheduleCheck.dueError,
    });
  }

  const alreadyCount = recipientIds.filter((id) => alreadyAssignedIds.has(id)).length;
  if (alreadyCount > 0) {
    items.push({
      id: 'already-assigned',
      severity: 'warning',
      label: `${alreadyCount} học sinh đã nhận đề trước đó`,
    });
  }

  const completedCount = recipientIds.filter((id) => completedStudentIds.has(id)).length;
  if (completedCount > 0) {
    items.push({
      id: 'already-completed',
      severity: 'warning',
      label: `${completedCount} học sinh đã hoàn thành đề này`,
    });
  }

  if (missingExplanationCount > 0 && questions.length > 0) {
    items.push({
      id: 'missing-explanation',
      severity: 'warning',
      label: `${missingExplanationCount} câu chưa có lời giải chi tiết`,
    });
  }

  const blockers = items.filter((i) => i.severity === 'blocker');
  const warnings = items.filter((i) => i.severity === 'warning');
  return {
    items,
    blockers,
    warnings,
    canDeliver: blockers.length === 0,
  };
}

export function getExistingRecipientSets(
  assignment: AssignmentRecord,
  submissions: readonly SubmissionRecord[],
  classMembers: readonly ClassMemberRecord[],
  students: readonly StudentRecord[]
): {
  alreadyAssignedIds: Set<string>;
  completedStudentIds: Set<string>;
} {
  const realIds = new Set(students.filter((s) => !isTestStudentAccount(s)).map((s) => s.id));
  const alreadyAssignedIds = new Set<string>();

  if (assignment.student_id && realIds.has(assignment.student_id)) {
    alreadyAssignedIds.add(assignment.student_id);
  }
  for (const sid of assignment.assigned_student_ids ?? []) {
    if (realIds.has(sid)) alreadyAssignedIds.add(sid);
  }
  for (const m of classMembers) {
    if ((assignment.target_class_ids ?? []).includes(m.class_id) && realIds.has(m.student_id)) {
      alreadyAssignedIds.add(m.student_id);
    }
  }

  const completedStudentIds = new Set<string>();
  for (const sub of submissions) {
    if (sub.assignment_id === assignment.id && realIds.has(sub.student_id)) {
      completedStudentIds.add(sub.student_id);
    }
  }

  return { alreadyAssignedIds, completedStudentIds };
}

export function computeClassSelectedCount(
  classId: string,
  selectedClassIds: readonly string[],
  selectedStudentIds: readonly string[],
  excludedStudentIds: readonly string[],
  classes: readonly ClassRecord[],
  classMembers: readonly ClassMemberRecord[],
  students: readonly StudentRecord[]
): { selected: number; total: number } {
  const eff = resolveEffectiveDeliveryRecipients({
    selectedClassIds: [classId],
    selectedStudentIds: [],
    excludedStudentIds: [],
    classes,
    classMembers,
    students,
  });
  const members = eff.perClassMembers.get(classId) ?? [];
  const total = members.length;
  const classChecked = selectedClassIds.includes(classId);
  const excludedSet = new Set(excludedStudentIds);
  const pickedSet = new Set(selectedStudentIds);
  const selected = members.filter((m) =>
    classChecked ? !excludedSet.has(m.id) : pickedSet.has(m.id)
  ).length;
  return { selected, total };
}

export interface StoredClassDeliveryPreset {
  mode: DeliveryModePresetId;
  allowLateSubmit: boolean;
  autoCloseAtDue: boolean;
  maxAttempts: number;
  allowPause: boolean;
  answerRevealPolicy: AnswerRevealPolicy;
  timeLimitMinutes: number;
}

const PRESET_KEY_PREFIX = 'fc:last-exam-delivery:';

export function saveClassDeliveryPreset(
  classId: string,
  preset: StoredClassDeliveryPreset
): void {
  if (typeof window === 'undefined' || !classId) return;
  try {
    window.localStorage.setItem(`${PRESET_KEY_PREFIX}${classId}`, JSON.stringify(preset));
  } catch {
    // ignore storage errors
  }
}

export function loadClassDeliveryPreset(
  classId: string
): StoredClassDeliveryPreset | null {
  if (typeof window === 'undefined' || !classId) return null;
  try {
    const raw = window.localStorage.getItem(`${PRESET_KEY_PREFIX}${classId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredClassDeliveryPreset>;
    if (!parsed || !parsed.mode || !(parsed.mode in DELIVERY_MODE_PRESETS)) return null;
    return parsed as StoredClassDeliveryPreset;
  } catch {
    return null;
  }
}
