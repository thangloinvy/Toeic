import {
  isManualReadingGradingMode,
  isTestStudentAccount,
  type ClassMemberRecord,
  ClassRecord,
  QuestionIssueReportRecord,
  ReadingActivityRecord,
  ReadingSubmissionRecord,
  ReadingTeacherItemNotesMap,
  StudentRecord,
} from '../types';
import {
  getActivityGeneralNote,
  getReadingWorkflowMeta,
  hasAnyQuestionFeedbackInActivity,
  isSubmissionRedoPendingForStudent,
  isSubmissionRedoResubmitted,
} from './readingFeedbackCodec';

export const READING_EX_GRADED_PREFIX = '__graded_ex__';
export const READING_SECTION_REVIEWED_KEY = '__section_reviewed_at';
export const HOMEWORK_REVIEWED_FALLBACK_NOTE = '[✓ GV đã kiểm tra]';

export const OPEN_ENDED_READING_TYPES = new Set<string>([
  'writing',
  'writing_project',
  'short_answer',
  'think_ahead',
  'research',
  'open',
  'open_ended',
  'summary',
  'reflection',
  'discussion',
]);

export const EXPLICIT_AUTO_READING_TYPES = new Set<string>([
  'multi_select',
  'multiple_choice',
  'true_false',
  'fill_word_bank',
  'ordering',
  'matching',
  'inline_choice',
  'text_highlight',
]);

export function makeExplicitGradedActivityKey(activityId: string): string {
  return `${READING_EX_GRADED_PREFIX}${activityId}`;
}

export function isActivityExplicitlyGraded(
  notes: ReadingTeacherItemNotesMap | null | undefined,
  activityId: string
): boolean {
  if (!notes) return false;
  const val = notes[makeExplicitGradedActivityKey(activityId)];
  return val === true || val === 'true';
}

export function setActivityExplicitlyGraded(
  notes: ReadingTeacherItemNotesMap | null | undefined,
  activityId: string,
  graded: boolean
): ReadingTeacherItemNotesMap {
  const next: ReadingTeacherItemNotesMap = { ...(notes ?? {}) };
  const key = makeExplicitGradedActivityKey(activityId);
  if (graded) {
    next[key] = true;
  } else {
    delete next[key];
  }
  return next;
}

function collectNonEmptyLeafStrings(raw: unknown, out: string[] = []): string[] {
  if (raw == null) return out;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed) out.push(trimmed);
    return out;
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      collectNonEmptyLeafStrings(item, out);
    }
    return out;
  }
  if (typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    for (const [k, v] of Object.entries(rec)) {
      if (k === 'checked') continue;
      collectNonEmptyLeafStrings(v, out);
    }
  }
  return out;
}

export function hasStudentAnsweredActivity(rawAnswer: unknown): boolean {
  if (rawAnswer == null) return false;
  if (typeof rawAnswer === 'string') return rawAnswer.trim().length > 0;
  if (typeof rawAnswer === 'boolean') return false;
  if (Array.isArray(rawAnswer)) {
    return rawAnswer.some((x) => hasStudentAnsweredActivity(x));
  }
  if (typeof rawAnswer === 'object') {
    const rec = rawAnswer as Record<string, unknown>;
    for (const [k, v] of Object.entries(rec)) {
      if (k === 'checked') {
        if (v === true) return true;
        continue;
      }
      if (typeof v === 'boolean') return true;
      if (hasStudentAnsweredActivity(v)) return true;
    }
  }
  return false;
}

/**
 * Layer 2 heuristic: detects typed open-ended text (>= 2 real words) so that even if
 * book metadata is missing or mis-typed, student free-text responses are NEVER dropped.
 */
export function hasTypedOpenEndedText(rawAnswer: unknown): boolean {
  const strings = collectNonEmptyLeafStrings(rawAnswer);
  for (const text of strings) {
    const clean = text.trim();
    if (!clean) continue;
    if (/^(?:[A-Da-d]|true|false|\d+)$/i.test(clean)) continue;
    const words = clean.split(/\s+/).filter((w) => /[A-Za-zÀ-ỹ0-9]{2,}/.test(w));
    if (words.length >= 2) {
      return true;
    }
  }
  return false;
}

export interface ReadingPartAuditItem {
  activityId: string;
  title: string;
  answered: boolean;
  isOpenEnded: boolean;
  isGraded: boolean;
}

export type ReadingPendingAuditState =
  | 'not_submitted'
  | 'waiting_student_redo'
  | 'ungraded_open'
  | 'partially_graded'
  | 'unreviewed_section'
  | 'fully_graded';

export interface ReadingPendingAuditResult {
  isPending: boolean;
  state: ReadingPendingAuditState;
  answeredCount: number;
  answeredOpenCount: number;
  gradedOpenCount: number;
  ungradedOpenCount: number;
  ungradedPartTitles: string[];
  ungradedActivityIds: string[];
  parts: ReadingPartAuditItem[];
}

/**
 * Audits EVERY Exercise/Activity independently for a Reading submission.
 * Never trusts top-level `sub.status === 'reviewed'` blindly when an answered open-ended
 * Exercise still lacks teacher comments, per-question feedback, or explicit completion mark.
 */
export function auditReadingSubmissionPendingParts(
  sub: Pick<
    ReadingSubmissionRecord,
    | 'answers'
    | 'status'
    | 'grading_status'
    | 'manual_evaluations'
    | 'teacher_feedback'
    | 'teacher_item_notes'
    | 'reviewed_at'
    | 'teacher_reviewed_at'
    | 'submitted_at'
  >,
  sectionActivities: readonly ReadingActivityRecord[] = [],
  localReviewedAt?: string | null
): ReadingPendingAuditResult {
  const answers = (sub.answers ?? {}) as Record<string, unknown>;
  const notes = (sub.teacher_item_notes ?? {}) as ReadingTeacherItemNotesMap;

  const sortedActs = sectionActivities.toSorted(
    (a, b) => a.sort_order - b.sort_order
  );
  const actById = new Map(sortedActs.map((a) => [a.id, a]));

  const orderedActivityIds: string[] = [];
  for (const act of sortedActs) {
    orderedActivityIds.push(act.id);
  }
  for (const ansKey of Object.keys(answers)) {
    if (ansKey.startsWith('__')) continue;
    if (!actById.has(ansKey)) {
      orderedActivityIds.push(ansKey);
    }
  }

  const parts: ReadingPartAuditItem[] = [];
  orderedActivityIds.forEach((actId, idx) => {
    const act = actById.get(actId);
    const ans = answers[actId];
    const answered = hasStudentAnsweredActivity(ans);

    const rawType = String(act?.activity_type ?? '').toLowerCase();
    const layer1Open =
      OPEN_ENDED_READING_TYPES.has(rawType) ||
      isManualReadingGradingMode(act?.grading_mode);

    const canCheckLayer2 =
      !act ||
      !EXPLICIT_AUTO_READING_TYPES.has(rawType) ||
      (typeof ans === 'object' &&
        ans !== null &&
        !Array.isArray(ans) &&
        ('responses' in ans || 'text' in ans));
    const layer2Open = canCheckLayer2 && hasTypedOpenEndedText(ans);

    const isOpenEnded = layer1Open || layer2Open;
    const manualEval = sub.manual_evaluations?.[actId];
    const isGraded =
      Boolean(getActivityGeneralNote(notes, actId).trim()) ||
      hasAnyQuestionFeedbackInActivity(notes, actId) ||
      isActivityExplicitlyGraded(notes, actId) ||
      Boolean(manualEval?.verdict);

    const fallbackTitle = `Exercise ${idx + 1}`;
    const title = act?.title?.trim() || fallbackTitle;

    parts.push({
      activityId: actId,
      title,
      answered,
      isOpenEnded,
      isGraded,
    });
  });

  const answeredParts = parts.filter((p) => p.answered);
  const answeredOpenParts = answeredParts.filter((p) => p.isOpenEnded);
  const gradedOpenParts = answeredOpenParts.filter((p) => p.isGraded);
  const ungradedOpenParts = answeredOpenParts.filter((p) => !p.isGraded);

  const manualPendingParts =
    sub.status === 'submitted' && sub.grading_status === 'pending_review'
      ? parts.filter(
          (p) =>
            !p.isGraded &&
            isManualReadingGradingMode(actById.get(p.activityId)?.grading_mode)
        )
      : [];
  const effectiveUngradedOpenParts =
    ungradedOpenParts.length > 0 ? ungradedOpenParts : manualPendingParts;

  // A draft the student never submitted (and the teacher never reviewed) that only
  // has auto-graded answers is still the student's turn — nothing for the teacher to
  // grade, so it must not appear as teacher work (parity with SQL 062). Typed
  // free-text drafts stay visible so open answers are never dropped.
  const isUnsubmittedDraft =
    sub.status === 'in_progress' &&
    answeredOpenParts.length === 0 &&
    !sub.submitted_at &&
    !sub.teacher_reviewed_at &&
    !sub.teacher_feedback?.trim() &&
    !localReviewedAt &&
    !getReadingWorkflowMeta(notes)?.redo_required &&
    !notes[READING_SECTION_REVIEWED_KEY];
  if (
    isUnsubmittedDraft ||
    (answeredParts.length === 0 &&
      manualPendingParts.length === 0 &&
      sub.status === 'in_progress')
  ) {
    return {
      isPending: false,
      state: 'not_submitted',
      answeredCount: 0,
      answeredOpenCount: 0,
      gradedOpenCount: 0,
      ungradedOpenCount: 0,
      ungradedPartTitles: [],
      ungradedActivityIds: [],
      parts,
    };
  }

  if (isSubmissionRedoPendingForStudent(sub)) {
    return {
      isPending: false,
      state: 'waiting_student_redo',
      answeredCount: answeredParts.length,
      answeredOpenCount: answeredOpenParts.length,
      gradedOpenCount: gradedOpenParts.length,
      ungradedOpenCount: ungradedOpenParts.length,
      ungradedPartTitles: [],
      ungradedActivityIds: [],
      parts,
    };
  }

  if (effectiveUngradedOpenParts.length > 0) {
    const isPartial =
      gradedOpenParts.length > 0 ||
      sub.status === 'reviewed' ||
      Boolean(sub.teacher_feedback?.trim());
    return {
      isPending: true,
      state: isPartial ? 'partially_graded' : 'ungraded_open',
      answeredCount: answeredParts.length,
      answeredOpenCount: Math.max(
        answeredOpenParts.length,
        effectiveUngradedOpenParts.length
      ),
      gradedOpenCount: gradedOpenParts.length,
      ungradedOpenCount: effectiveUngradedOpenParts.length,
      ungradedPartTitles: effectiveUngradedOpenParts.map((p) => p.title),
      ungradedActivityIds: effectiveUngradedOpenParts.map((p) => p.activityId),
      parts,
    };
  }

  if (answeredOpenParts.length > 0) {
    if (isSubmissionRedoResubmitted(sub)) {
      return {
        isPending: true,
        state: 'ungraded_open',
        answeredCount: answeredParts.length,
        answeredOpenCount: answeredOpenParts.length,
        gradedOpenCount: gradedOpenParts.length,
        ungradedOpenCount: answeredOpenParts.length,
        ungradedPartTitles: answeredOpenParts.map((p) => `${p.title} (HS sửa lại)`),
        ungradedActivityIds: answeredOpenParts.map((p) => p.activityId),
        parts,
      };
    }
    return {
      isPending: false,
      state: 'fully_graded',
      answeredCount: answeredParts.length,
      answeredOpenCount: answeredOpenParts.length,
      gradedOpenCount: gradedOpenParts.length,
      ungradedOpenCount: 0,
      ungradedPartTitles: [],
      ungradedActivityIds: [],
      parts,
    };
  }

  // Auto-only section (e.g., T/F, multi-select, inline choice)
  const hasExplicitSectionReview =
    sub.status === 'reviewed' ||
    sub.grading_status === 'teacher_graded' ||
    Boolean(sub.teacher_reviewed_at) ||
    Boolean(localReviewedAt && (!sub.submitted_at || Date.parse(localReviewedAt) >= Date.parse(sub.submitted_at))) ||
    Boolean(notes[READING_SECTION_REVIEWED_KEY]) ||
    Boolean(sub.teacher_feedback?.trim());

  return {
    isPending: !hasExplicitSectionReview && answeredParts.length > 0,
    state:
      hasExplicitSectionReview || answeredParts.length === 0
        ? 'fully_graded'
        : 'unreviewed_section',
    answeredCount: answeredParts.length,
    answeredOpenCount: 0,
    gradedOpenCount: 0,
    ungradedOpenCount: 0,
    ungradedPartTitles: [],
    ungradedActivityIds: [],
    parts,
  };
}

export function isHomeworkSubmissionReviewed(params: {
  status?: string | null;
  teacher_feedback?: string | null;
  teacher_reviewed_at?: string | null;
  localReviewedAt?: string | null;
}): boolean {
  return Boolean(
    params.teacher_reviewed_at ||
      params.localReviewedAt ||
      params.teacher_feedback?.trim() ||
      params.status === 'reviewed'
  );
}

export function formatHomeworkFeedbackForDisplay(
  feedback: string | null | undefined
): string {
  const clean = (feedback ?? '').trim();
  if (!clean || clean === HOMEWORK_REVIEWED_FALLBACK_NOTE) return '';
  return clean;
}

export interface PendingStudentGroup<TItem> {
  studentId: string;
  studentName: string;
  classLabel: string;
  pendingCount: number;
  items: TItem[];
}

export function auditPendingGradingSummary<
  TItem extends {
    studentId: string;
    studentName: string;
    classNames: string[];
    isDemoStudent: boolean;
    skill: string;
    submittedAt: string;
    isPendingAction: boolean;
  },
>(params: {
  items: readonly TItem[];
  openIssues?: readonly QuestionIssueReportRecord[];
  students?: readonly StudentRecord[];
  classes?: readonly ClassRecord[];
  classMembers?: readonly ClassMemberRecord[];
}): {
  totalPendingItemsCount: number;
  totalPendingCount: number;
  pendingReadingCount: number;
  pendingCountByStudentId: Map<string, number>;
  groupsByStudent: PendingStudentGroup<TItem>[];
} {
  const { items, openIssues = [], students = [], classes = [], classMembers = [] } = params;
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const classMap = new Map(
    classes.filter((c) => !c.is_archived).map((c) => [c.id, c.name])
  );

  const realPending = items.filter(
    (i) => !i.isDemoStudent && !isTestStudentAccount(studentMap.get(i.studentId)) && i.isPendingAction
  );
  const pendingReadingCount = realPending.filter((i) => i.skill === 'reading').length;

  const pendingCountByStudentId = new Map<string, number>();
  const groupsMap = new Map<string, PendingStudentGroup<TItem>>();

  for (const item of realPending) {
    pendingCountByStudentId.set(
      item.studentId,
      (pendingCountByStudentId.get(item.studentId) ?? 0) + 1
    );

    const stu = studentMap.get(item.studentId);
    const classNames =
      item.classNames.length > 0
        ? item.classNames
        : classMembers
            .filter((m) => m.student_id === item.studentId)
            .map((m) => classMap.get(m.class_id))
            .filter((n): n is string => Boolean(n));

    const existing = groupsMap.get(item.studentId) ?? {
      studentId: item.studentId,
      studentName: stu?.name ?? item.studentName,
      classLabel: classNames.join(', '),
      pendingCount: 0,
      items: [],
    };
    existing.pendingCount += 1;
    existing.items.push(item);
    groupsMap.set(item.studentId, existing);
  }

  for (const issue of openIssues) {
    if (!issue.student_id) continue;
    const stu = studentMap.get(issue.student_id);
    if (isTestStudentAccount(stu)) continue;
    pendingCountByStudentId.set(
      issue.student_id,
      (pendingCountByStudentId.get(issue.student_id) ?? 0) + 1
    );
  }

  const groupsByStudent = Array.from(groupsMap.values()).sort(
    (a, b) => b.pendingCount - a.pendingCount || a.studentName.localeCompare(b.studentName, 'vi')
  );

  return {
    totalPendingItemsCount: realPending.length,
    totalPendingCount: realPending.length + openIssues.length,
    pendingReadingCount,
    pendingCountByStudentId,
    groupsByStudent,
  };
}
