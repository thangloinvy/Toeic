import type { QueueSpeakingSub, QueueSpeakingTask, QueueWritingSub, QueueWritingTask } from '../services/modules/teacherQueue';
import type {
  ClassMemberRecord,
  ClassRecord,
  ErrorRedoTaskRecord,
  ListeningRedoWithSubmission,
  ReadingActivityRecord,
  ReadingSectionRecord,
  ReadingSubmissionRecord,
  SpeedReadingAttemptRecord,
  SpeedReadingTaskRecord,
  StructureClinicRecord,
  StructureClinicSubmissionRecord,
  TeacherTab,
  WorkspaceSnapshot,
} from '../types';
import { isManualReadingGradingMode, isTestStudentAccount } from '../types';
import type { ReviewableInboxModule } from '../services/modules/inboxReviewService';
import { getReviewStorageKey } from '../services/modules/inboxReviewService';
import { formatScaledScoreLabel } from './examScoringEngine';
import {
  auditReadingSubmissionPendingParts,
  formatHomeworkFeedbackForDisplay,
  isHomeworkSubmissionReviewed,
  type ReadingPendingAuditResult,
} from './pendingGradingAuditor';
import { summarizeListeningRedoStats } from '../services/modules/listeningRedoService';
import {
  extractExplicitAnswerKeyFromScript,
  isPlaceholderListeningQuestionText,
  isPlaceholderOptionText,
  parsePart2Script,
  splitPipeTeacherNote,
} from './listeningScriptParser';
import { detectSuspiciousKeyConflict } from './listeningErrorAnalyzer';

export type InboxSkillType =
  | 'exam'
  | 'reading'
  | 'writing'
  | 'structure_clinic'
  | 'speaking'
  | 'listening_redo'
  | 'error_redo'
  | 'speed_reading'
  | 'video_worksheet';

export type InboxReviewState =
  | 'needs_manual_grading'
  | 'needs_homework_review'
  | 'waiting_student_redo'
  | 'reviewed_completed';

export type ExamQueueSummary = Pick<WorkspaceSnapshot['submissions'][number],
  'id' | 'assignment_id' | 'student_id' | 'status' | 'score_scale_type' | 'scaled_score' |
  'score_correct' | 'score_total' | 'tab_switch_count' | 'teacher_reviewed_at' | 'teacher_feedback' | 'redo_note'>;

export interface UnifiedInboxItem {
  id: string;
  rawSubmissionId: string;
  skill: InboxSkillType;
  reviewState: InboxReviewState;
  reviewModule?: ReviewableInboxModule;
  targetTab: TeacherTab;
  studentId: string;
  studentName: string;
  isDemoStudent: boolean;
  isTestStudent: boolean;
  classIds: string[];
  classNames: string[];
  track: string;
  title: string;
  submittedAt: string;
  waitHours: number;
  scoreLabel: string;
  previewSnippet?: string | null;
  warningLabel?: string | null;
  examSubmissionId?: string;
  examRawStatus?: string;
  examSummary?: ExamQueueSummary;
  readingSubmission?: ReadingSubmissionRecord;
  readingBookId?: string;
  readingBookTitle?: string;
  readingSection?: ReadingSectionRecord;
  readingAudit?: ReadingPendingAuditResult;
  firstUngradedActivityId?: string | null;
  isPartial?: boolean;
  writingSubmissionId?: string;
  clinicSubmissionId?: string;
  speakingSubmissionId?: string;
  listeningRedoRecord?: ListeningRedoWithSubmission;
  errorRedoRecord?: ErrorRedoTaskRecord;
}

export interface BuildUnifiedInboxInput {
  workspace: WorkspaceSnapshot;
  writingTasks: QueueWritingTask[];
  writingSubs: QueueWritingSub[];
  clinics: StructureClinicRecord[];
  clinicSubs: StructureClinicSubmissionRecord[];
  speakingTasks: QueueSpeakingTask[];
  speakingSubs: QueueSpeakingSub[];
  speedTasks: SpeedReadingTaskRecord[];
  speedAttempts: SpeedReadingAttemptRecord[];
  listeningRedos: ListeningRedoWithSubmission[];
  errorRedos?: ErrorRedoTaskRecord[];
  localReviewedMap?: Record<string, string>;
}

const REVIEW_STATE_PRIORITY: Record<InboxReviewState, number> = {
  needs_manual_grading: 0,
  needs_homework_review: 1,
  waiting_student_redo: 2,
  reviewed_completed: 3,
};

export const INBOX_REVIEW_STATE_META: Record<
  InboxReviewState,
  { label: string; shortLabel: string; badgeClass: string; dotClass: string }
> = {
  needs_manual_grading: {
    label: 'Cần chấm tay',
    shortLabel: 'Chưa chấm tay',
    badgeClass: 'bg-fc-error-bg border-fc-error/30 text-fc-error',
    dotClass: 'bg-fc-error',
  },
  needs_homework_review: {
    label: 'Bài tập mới nộp · Chờ GV kiểm tra',
    shortLabel: 'Chờ GV kiểm tra',
    badgeClass: 'bg-fc-pending-bg border-fc-pending/30 text-fc-pending',
    dotClass: 'bg-fc-pending',
  },
  waiting_student_redo: {
    label: 'Chờ HS sửa lại',
    shortLabel: 'Chờ HS làm lại',
    badgeClass: 'bg-fc-selected border-fc-selected-border text-fc-pressed',
    dotClass: 'bg-fc-primary',
  },
  reviewed_completed: {
    label: 'Đã chấm & Duyệt',
    shortLabel: 'Đã duyệt',
    badgeClass: 'bg-fc-success-bg border-fc-success/30 text-fc-success-ink',
    dotClass: 'bg-fc-success',
  },
};

function truncateSnippet(raw: string | null | undefined, maxLen = 120): string | null {
  const clean = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export function computeWaitHours(isoDate: string): number {
  const ms = new Date(isoDate).getTime();
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, (Date.now() - ms) / 3_600_000);
}

export function normalizeInboxSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('vi')
    .replaceAll('đ', 'd')
    .trim();
}

export function formatCompactWaitDurationVi(isoDate: string): {
  label: string;
  isUrgent: boolean;
} {
  const hours = computeWaitHours(isoDate);
  if (hours >= 48) {
    return {
      label: `${Math.floor(hours / 24)} ngày`,
      isUrgent: true,
    };
  }
  if (hours >= 24) {
    return {
      label: `${Math.floor(hours)} giờ`,
      isUrgent: true,
    };
  }
  if (hours >= 1) {
    return {
      label: `${Math.floor(hours)} giờ`,
      isUrgent: false,
    };
  }
  const mins = Math.max(1, Math.round(hours * 60));
  return {
    label: `${mins} phút`,
    isUrgent: false,
  };
}

export function formatWaitDurationVi(isoDate: string): {
  label: string;
  isUrgent: boolean;
} {
  const hours = computeWaitHours(isoDate);
  if (hours >= 48) {
    return {
      label: `Chờ ${Math.floor(hours / 24)} ngày`,
      isUrgent: true,
    };
  }
  if (hours >= 24) {
    return {
      label: `Chờ ${Math.floor(hours)} giờ`,
      isUrgent: true,
    };
  }
  if (hours >= 1) {
    return {
      label: `${Math.floor(hours)} giờ trước`,
      isUrgent: false,
    };
  }
  const mins = Math.max(1, Math.round(hours * 60));
  return {
    label: `${mins} phút trước`,
    isUrgent: false,
  };
}

function extractOpenEndedAnswerSnippet(
  answers: Record<string, unknown> | null | undefined,
  openActivities: readonly ReadingActivityRecord[]
): string | null {
  if (!answers || typeof answers !== 'object') return null;

  const inspectAnswerVal = (val: unknown): string | null => {
    if (!val) return null;
    if (typeof val === 'string') return truncateSnippet(val);
    if (typeof val !== 'object' || Array.isArray(val)) return null;
    const obj = val as Record<string, unknown>;
    if (typeof obj.text === 'string' && obj.text.trim()) {
      return truncateSnippet(obj.text);
    }
    if (obj.responses && typeof obj.responses === 'object') {
      for (const v of Object.values(obj.responses as Record<string, unknown>)) {
        if (typeof v === 'string' && v.trim()) {
          return truncateSnippet(v);
        }
      }
    }
    if (obj.redo_rewrites && typeof obj.redo_rewrites === 'object') {
      for (const v of Object.values(obj.redo_rewrites as Record<string, unknown>)) {
        if (typeof v === 'string' && v.trim()) {
          return truncateSnippet(v);
        }
      }
    }
    return null;
  };

  for (const act of openActivities) {
    const hit = inspectAnswerVal((answers as Record<string, unknown>)[act.id]);
    if (hit) return hit;
  }

  for (const val of Object.values(answers)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const obj = val as Record<string, unknown>;
      if ('responses' in obj || 'text' in obj || 'redo_rewrites' in obj) {
        const hit = inspectAnswerVal(obj);
        if (hit) return hit;
      }
    }
  }
  return null;
}

// Selecting an option only changes the order of suspicious candidates,
// never whether a conflict exists. No student answers are required here.
export function countKeyConflicts(questions: WorkspaceSnapshot['questions']): number {
  let criticalKeyConflictCount = 0;
  for (const q of questions) {
    const rawScript = (q.audio_script ?? '').trim();
    const curKey = String(q.correct_option ?? '').trim().toUpperCase();
    const explicitKey = rawScript ? extractExplicitAnswerKeyFromScript(rawScript) : null;
    if (explicitKey && explicitKey !== curKey && !(q.part === 2 && explicitKey === 'D')) {
      criticalKeyConflictCount += 1;
      continue;
    }
    if (q.part === 2) {
      const parsed = parsePart2Script(rawScript);
      const prompt =
        parsed.promptText ||
        (!isPlaceholderListeningQuestionText(q.question_text)
          ? splitPipeTeacherNote(q.question_text).englishText
          : '');
      const responses: Partial<Record<'A' | 'B' | 'C' | 'D', string>> = {
        A:
          parsed.responses.A ||
          (!isPlaceholderOptionText(q.options.A)
            ? splitPipeTeacherNote(String(q.options.A ?? '')).englishText
            : ''),
        B:
          parsed.responses.B ||
          (!isPlaceholderOptionText(q.options.B)
            ? splitPipeTeacherNote(String(q.options.B ?? '')).englishText
            : ''),
        C:
          parsed.responses.C ||
          (!isPlaceholderOptionText(q.options.C)
            ? splitPipeTeacherNote(String(q.options.C ?? '')).englishText
            : ''),
      };
      const conflict = detectSuspiciousKeyConflict({
        part: 2,
        promptText: prompt,
        promptType: parsed.promptType,
        responses,
        currentKey: curKey,
      });
      if (conflict) {
        criticalKeyConflictCount += 1;
      }
    }
  }
  return criticalKeyConflictCount;
}

export function formatExamCard(
  s: ExamQueueSummary,
  a: WorkspaceSnapshot['assignments'][number] | undefined,
  criticalKeyConflictCount: number
) {
  const cleanFeedback = formatHomeworkFeedbackForDisplay(s.teacher_feedback);
  const scaledText = formatScaledScoreLabel({
    track: a?.track,
    score_scale_type: s.score_scale_type,
    scaled_score: s.scaled_score,
    score_correct: s.score_correct,
    score_total: s.score_total,
  });

  const warnings: string[] = [];
  if (s.tab_switch_count > 0) warnings.push(`Rời tab ${s.tab_switch_count}x`);
  if (criticalKeyConflictCount > 0) {
    warnings.push(`Nghi sai đáp án đề (${criticalKeyConflictCount} câu)`);
  }

  return {
    scoreLabel: `${s.score_correct}/${s.score_total} câu${
      scaledText ? ` · ${scaledText}` : ''
    }`,
    previewSnippet: cleanFeedback
      ? `Nhận xét: ${truncateSnippet(cleanFeedback, 100)}`
      : s.redo_note
        ? `Yêu cầu làm lại: ${truncateSnippet(s.redo_note, 100)}`
        : null,
    warningLabel: warnings.length > 0 ? warnings.join(' · ') : null,
  };
}

export function formatReadingCard(
  rsub: ReadingSubmissionRecord, audit: ReadingPendingAuditResult,
  reviewState: InboxReviewState, sectionActs: ReadingActivityRecord[]
) {
  const openEndedActs = sectionActs.filter(
    (a) =>
      isManualReadingGradingMode(a.grading_mode) ||
      a.activity_type === 'short_answer' ||
      a.activity_type === 'writing_project'
  );
  const openSnippet = extractOpenEndedAnswerSnippet(rsub.answers, openEndedActs);

  const missingLabel =
    reviewState === 'needs_manual_grading' && audit.state !== 'partially_graded'
      ? audit.ungradedPartTitles.length > 0
        ? `Chờ chấm tự luận: ${audit.ungradedPartTitles.join(', ')}`
        : 'Chờ chấm tự luận'
      : audit.ungradedPartTitles.length > 0
        ? audit.state === 'partially_graded'
          ? `Chấm dở · Còn ${audit.ungradedOpenCount} phần: ${audit.ungradedPartTitles.join(', ')}`
          : `Chờ chấm: ${audit.ungradedPartTitles.join(', ')}`
        : audit.state === 'unreviewed_section'
          ? 'Mục mới làm · Chờ GV kiểm tra'
          : null;

  return {
    scoreLabel:
      (rsub.auto_total ?? 0) > 0
        ? `${rsub.auto_score ?? 0}/${rsub.auto_total} trắc nghiệm${
            audit.answeredOpenCount > 0
              ? ` · ${audit.gradedOpenCount}/${audit.answeredOpenCount} phần tự luận đã chấm`
              : ''
          }`
        : audit.answeredOpenCount > 0
          ? `${audit.gradedOpenCount}/${audit.answeredOpenCount} phần tự luận đã chấm`
          : 'Đã hoàn thành phần đọc',
    previewSnippet: openSnippet
      ? `Trả lời HS: "${openSnippet}"`
      : rsub.teacher_feedback
        ? `Nhận xét: ${truncateSnippet(rsub.teacher_feedback, 100)}`
        : null,
    warningLabel: missingLabel,
  };
}

export function buildUnifiedInboxItems(
  input: BuildUnifiedInboxInput
): UnifiedInboxItem[] {
  const {
    workspace,
    writingTasks,
    writingSubs,
    clinics,
    clinicSubs,
    speakingTasks,
    speakingSubs,
    speedTasks,
    speedAttempts,
    listeningRedos,
    errorRedos = [],
    localReviewedMap = {},
  } = input;

  const out: UnifiedInboxItem[] = [];
  const studentMap = new Map(workspace.students.map((s) => [s.id, s]));
  const classMap = new Map<string, ClassRecord>(
    (workspace.classes ?? []).filter((c) => !c.is_archived).map((c) => [c.id, c])
  );

  const studentClassMap = new Map<string, ClassRecord[]>();
  for (const cm of (workspace.classMembers ?? []) as ClassMemberRecord[]) {
    const cls = classMap.get(cm.class_id);
    if (!cls) continue;
    const arr = studentClassMap.get(cm.student_id) ?? [];
    if (!arr.some((x) => x.id === cls.id)) arr.push(cls);
    studentClassMap.set(cm.student_id, arr);
  }

  const getStudentMeta = (studentId: string) => {
    const stu = studentMap.get(studentId);
    if (!stu) return null;
    const classes = studentClassMap.get(studentId) ?? [];
    const testStuFlag = isTestStudentAccount(stu);
    return {
      student: stu,
      isDemoStudent: testStuFlag,
      isTestStudent: testStuFlag,
      classIds: classes.map((c) => c.id),
      classNames: classes.map((c) => c.name),
    };
  };

  // Pre-index Questions & Answers for Exam checks
  const questionsByAssignment = new Map<string, typeof workspace.questions>();
  for (const q of workspace.questions ?? []) {
    const list = questionsByAssignment.get(q.assignment_id) ?? [];
    list.push(q);
    questionsByAssignment.set(q.assignment_id, list);
  }

  const answersBySubmission = new Map<string, typeof workspace.submissionAnswers>();
  for (const sa of workspace.submissionAnswers ?? []) {
    const list = answersBySubmission.get(sa.submission_id) ?? [];
    list.push(sa);
    answersBySubmission.set(sa.submission_id, list);
  }

  // -------------------------------------------------------------------------
  // 1. Standard Exams (submissions)
  // -------------------------------------------------------------------------
  const assignMap = new Map(workspace.assignments.map((a) => [a.id, a]));
  for (const s of workspace.submissions ?? []) {
    const meta = getStudentMeta(s.student_id);
    if (!meta) continue;
    const a = assignMap.get(s.assignment_id);
    const assignQuestions = questionsByAssignment.get(s.assignment_id) ?? [];
    const subAnswers = answersBySubmission.get(s.id) ?? [];
    const answerByQId = new Map(subAnswers.map((ans) => [ans.question_id, ans]));

    const hasUngradedOpenQuestion = assignQuestions.some((q) => {
      if (q.question_format !== 'short_answer') return false;
      if (Array.isArray(q.accepted_answers) && q.accepted_answers.length > 0) {
        return false;
      }
      const sa = answerByQId.get(q.id);
      return Boolean(sa?.text_answer?.trim());
    });

    const localRev = localReviewedMap[getReviewStorageKey('exam', s.id)];
    const reviewedStamp = s.teacher_reviewed_at || localRev || null;

    const criticalKeyConflictCount = reviewedStamp ? 0 : countKeyConflicts(assignQuestions);

    const cleanFeedback = formatHomeworkFeedbackForDisplay(s.teacher_feedback);
    const hwReviewed = isHomeworkSubmissionReviewed({
      status: s.status,
      teacher_feedback: s.teacher_feedback,
      teacher_reviewed_at: s.teacher_reviewed_at,
      localReviewedAt: localRev,
    });

    let reviewState: InboxReviewState;
    if (s.status === 'needs_redo') {
      reviewState = 'waiting_student_redo';
    } else if (
      !hwReviewed &&
      ((hasUngradedOpenQuestion && !cleanFeedback) || criticalKeyConflictCount > 0)
    ) {
      reviewState = 'needs_manual_grading';
    } else if (!hwReviewed) {
      reviewState = 'needs_homework_review';
    } else {
      reviewState = 'reviewed_completed';
    }

    out.push({
      id: `exam-${s.id}`,
      rawSubmissionId: s.id,
      skill: 'exam',
      reviewState,
      reviewModule: 'exam',
      targetTab: 'submissions',
      studentId: meta.student.id,
      studentName: meta.student.name,
      isDemoStudent: meta.isDemoStudent,
      isTestStudent: meta.isTestStudent,
      classIds: meta.classIds,
      classNames: meta.classNames,
      track: a?.track ?? 'toeic',
      title: a?.title ?? 'Bài kiểm tra',
      submittedAt: s.submitted_at,
      waitHours: computeWaitHours(s.submitted_at),
      ...formatExamCard(s, a, criticalKeyConflictCount),
      examSubmissionId: s.id,
      examRawStatus: s.status,
    });
  }

  // -------------------------------------------------------------------------
  // 2. Extensive Reading (reading_submissions) — Deep per-Exercise audit
  // -------------------------------------------------------------------------
  const rSecMap = new Map((workspace.readingSections ?? []).map((s) => [s.id, s]));
  const rBookMap = new Map((workspace.readingBooks ?? []).map((b) => [b.id, b]));
  const rActs = workspace.readingActivities ?? [];

  for (const rsub of workspace.readingSubmissions ?? []) {
    const meta = getStudentMeta(rsub.student_id);
    if (!meta) continue;
    const sec = rSecMap.get(rsub.section_id);
    const book = rBookMap.get(sec?.book_id ?? rsub.book_id);
    const sectionActs = sec ? rActs.filter((a) => a.section_id === sec.id) : [];
    const localRev = localReviewedMap[getReviewStorageKey('reading', rsub.id)];

    const audit = auditReadingSubmissionPendingParts(rsub, sectionActs, localRev);
    if (audit.state === 'not_submitted') {
      continue;
    }

    let reviewState: InboxReviewState;
    if (audit.state === 'waiting_student_redo') {
      reviewState = 'waiting_student_redo';
    } else if (
      audit.state === 'ungraded_open' ||
      audit.state === 'partially_graded' ||
      (rsub.status === 'submitted' && rsub.grading_status === 'pending_review')
    ) {
      reviewState = 'needs_manual_grading';
    } else if (audit.state === 'unreviewed_section') {
      reviewState = 'needs_homework_review';
    } else {
      reviewState = 'reviewed_completed';
    }

    const fallbackSection: ReadingSectionRecord = sec ?? {
      id: rsub.section_id,
      book_id: rsub.book_id,
      category: 'chapter_check',
      title: 'Mục Đọc mở rộng',
      sort_order: 1,
      is_unlocked: true,
    };

    const submittedAt = rsub.submitted_at || rsub.updated_at;
    out.push({
      id: `read-${rsub.id}`,
      rawSubmissionId: rsub.id,
      skill: 'reading',
      reviewState,
      reviewModule: 'reading',
      targetTab: 'reading',
      studentId: meta.student.id,
      studentName: meta.student.name,
      isDemoStudent: meta.isDemoStudent,
      isTestStudent: meta.isTestStudent,
      classIds: meta.classIds,
      classNames: meta.classNames,
      track: 'general',
      title: `${book?.title ?? 'Đọc mở rộng'} · ${fallbackSection.title}`,
      submittedAt,
      waitHours: computeWaitHours(submittedAt),
      ...formatReadingCard(rsub, audit, reviewState, sectionActs),
      readingSubmission: rsub,
      readingBookId: book?.id ?? rsub.book_id,
      readingBookTitle: book?.title ?? 'Đọc mở rộng',
      readingSection: fallbackSection,
      readingAudit: audit,
      firstUngradedActivityId: audit.ungradedActivityIds[0] ?? null,
      isPartial: audit.state === 'partially_graded',
    });
  }

  // -------------------------------------------------------------------------
  // 3. IELTS Writing Essays (writing_submissions)
  // -------------------------------------------------------------------------
  const wTaskMap = new Map(writingTasks.map((t) => [t.id, t]));
  for (const w of writingSubs) {
    const meta = getStudentMeta(w.student_id);
    const task = wTaskMap.get(w.task_id);
    if (!meta || !task) continue;
    const hasSubmittedText =
      Boolean(w.draft1_submitted_at || w.draft2_submitted_at) ||
      Boolean(w.draft1_text?.trim() || w.draft1_word_count);
    if (w.workflow_status === 'not_started' && !hasSubmittedText) continue;

    let reviewState: InboxReviewState;
    if (w.workflow_status === 'needs_redo') {
      reviewState = 'waiting_student_redo';
    } else if (
      w.workflow_status === 'submitted_pending' ||
      (Boolean(w.draft1_submitted_at || w.draft2_submitted_at) && !w.graded_at)
    ) {
      reviewState = 'needs_manual_grading';
    } else {
      reviewState = 'reviewed_completed';
    }

    const submittedAt =
      w.draft2_submitted_at || w.draft1_submitted_at || w.updated_at;
    const risk = w.risk ?? w.draft1_telemetry?.ai_risk_level;

    out.push({
      id: `writing-${w.id}`,
      rawSubmissionId: w.id,
      skill: 'writing',
      reviewState,
      targetTab: 'writing',
      studentId: meta.student.id,
      studentName: meta.student.name,
      isDemoStudent: meta.isDemoStudent,
      isTestStudent: meta.isTestStudent,
      classIds: meta.classIds,
      classNames: meta.classNames,
      track: task.track,
      title: task.title,
      submittedAt,
      waitHours: computeWaitHours(submittedAt),
      scoreLabel:
        typeof w.criteria_scores?.overall_band === 'number'
          ? `Band ${w.criteria_scores.overall_band.toFixed(1)} · ${
              w.draft2_word_count ?? w.draft1_word_count
            } từ`
          : `${w.draft2_word_count ?? w.draft1_word_count} từ`,
      previewSnippet: truncateSnippet(w.draft2_text || w.draft1_text || '', 115),
      warningLabel:
        risk === 'high'
          ? 'Cảnh báo AI Đỏ'
          : risk === 'medium'
            ? 'Nghi vấn AI Vàng'
            : null,
      writingSubmissionId: w.id,
    });
  }

  // -------------------------------------------------------------------------
  // 4. Structure Clinics (structure_clinic_submissions)
  // -------------------------------------------------------------------------
  const clinicMap = new Map(clinics.map((c) => [c.id, c]));
  for (const cs of clinicSubs) {
    const meta = getStudentMeta(cs.student_id);
    const clinic = clinicMap.get(cs.clinic_id);
    if (!meta || !clinic) continue;
    const sentenceCount = cs.student_sentences?.length ?? 0;
    if (
      cs.workflow_status === 'not_started' &&
      !cs.submitted_at &&
      sentenceCount === 0
    ) {
      continue;
    }

    let reviewState: InboxReviewState;
    if (cs.workflow_status === 'needs_redo') {
      reviewState = 'waiting_student_redo';
    } else if (
      cs.workflow_status === 'submitted_pending' ||
      (Boolean(cs.submitted_at) && !cs.graded_at)
    ) {
      reviewState = 'needs_manual_grading';
    } else {
      reviewState = 'reviewed_completed';
    }

    const submittedAt = cs.submitted_at || cs.updated_at;
    const firstSentence = cs.student_sentences?.[0]?.sentence;

    out.push({
      id: `clinic-${cs.id}`,
      rawSubmissionId: cs.id,
      skill: 'structure_clinic',
      reviewState,
      targetTab: 'writing',
      studentId: meta.student.id,
      studentName: meta.student.name,
      isDemoStudent: meta.isDemoStudent,
      isTestStudent: meta.isTestStudent,
      classIds: meta.classIds,
      classNames: meta.classNames,
      track: clinic.track,
      title: `${clinic.target_structure} (${clinic.title})`,
      submittedAt,
      waitHours: computeWaitHours(submittedAt),
      scoreLabel: `${sentenceCount} câu tự viết · Chặng 2-3: ${cs.guided_score_correct}/${cs.guided_score_total}`,
      previewSnippet: firstSentence ? `Câu viết: "${truncateSnippet(firstSentence, 105)}"` : null,
      warningLabel:
        (cs.anti_cheat_telemetry?.blocked_paste_count ?? 0) > 0
          ? `Chặn Paste ${cs.anti_cheat_telemetry.blocked_paste_count}x`
          : null,
      clinicSubmissionId: cs.id,
    });
  }

  // -------------------------------------------------------------------------
  // 5. Speaking & Shadowing (speaking_submissions)
  // -------------------------------------------------------------------------
  const spkTaskMap = new Map(speakingTasks.map((t) => [t.id, t]));
  for (const sp of speakingSubs) {
    const meta = getStudentMeta(sp.student_id);
    const task = spkTaskMap.get(sp.task_id);
    if (!meta || !task) continue;
    const attemptCount = sp.attempts?.length ?? 0;
    if (
      sp.workflow_status === 'not_started' &&
      !sp.latest_submitted_at &&
      attemptCount === 0
    ) {
      continue;
    }

    let reviewState: InboxReviewState;
    if (sp.workflow_status === 'needs_redo') {
      reviewState = 'waiting_student_redo';
    } else if (
      sp.workflow_status === 'submitted_pending' ||
      ((Boolean(sp.latest_submitted_at) || attemptCount > 0) && !sp.graded_at)
    ) {
      reviewState = 'needs_manual_grading';
    } else {
      reviewState = 'reviewed_completed';
    }

    const submittedAt = sp.latest_submitted_at || sp.updated_at;
    out.push({
      id: `speaking-${sp.id}`,
      rawSubmissionId: sp.id,
      skill: 'speaking',
      reviewState,
      targetTab: 'speaking',
      studentId: meta.student.id,
      studentName: meta.student.name,
      isDemoStudent: meta.isDemoStudent,
      isTestStudent: meta.isTestStudent,
      classIds: meta.classIds,
      classNames: meta.classNames,
      track: task.track,
      title: task.title,
      submittedAt,
      waitHours: computeWaitHours(submittedAt),
      scoreLabel:
        typeof sp.rubric_scores?.overall_band === 'number'
          ? `Band ${sp.rubric_scores.overall_band.toFixed(1)}`
          : typeof sp.rubric_scores?.shadowing_match_pct === 'number'
            ? `${sp.rubric_scores.shadowing_match_pct}% Shadowing`
            : sp.attempts ? `${attemptCount} lượt thu âm` : 'Đã nộp bản thu',
      previewSnippet: sp.teacher_overall_feedback
        ? `Nhận xét: ${truncateSnippet(sp.teacher_overall_feedback, 100)}`
        : null,
      speakingSubmissionId: sp.id,
    });
  }

  // -------------------------------------------------------------------------
  // 6. Listening 2-Step Redos (listening_redo_tasks + submissions)
  // -------------------------------------------------------------------------
  for (const lr of listeningRedos) {
    const meta = getStudentMeta(lr.task.student_id);
    if (!meta) continue;
    const st = summarizeListeningRedoStats(lr);
    const isDone = lr.task.workflow_status === 'completed';
    const reviewTargetId = lr.submission?.id ?? lr.task.id;
    const localRev =
      localReviewedMap[getReviewStorageKey('listening_redo', reviewTargetId)] ||
      localReviewedMap[getReviewStorageKey('listening_redo', lr.task.id)];
    const reviewedStamp = lr.submission?.teacher_reviewed_at || localRev || null;

    let reviewState: InboxReviewState;
    if (!isDone) {
      reviewState = 'waiting_student_redo';
    } else if (!reviewedStamp) {
      reviewState = 'needs_homework_review';
    } else {
      reviewState = 'reviewed_completed';
    }

    const submittedAt =
      lr.submission?.submitted_at ||
      lr.submission?.updated_at ||
      lr.task.completed_at ||
      lr.task.created_at;

    out.push({
      id: `lr-${lr.task.id}`,
      rawSubmissionId: reviewTargetId,
      skill: 'listening_redo',
      reviewState,
      reviewModule: isDone ? 'listening_redo' : undefined,
      targetTab: 'submissions',
      studentId: meta.student.id,
      studentName: meta.student.name,
      isDemoStudent: meta.isDemoStudent,
      isTestStudent: meta.isTestStudent,
      classIds: meta.classIds,
      classNames: meta.classNames,
      track: lr.task.track || 'toeic',
      title: lr.task.title,
      submittedAt,
      waitHours: computeWaitHours(submittedAt),
      scoreLabel: `${st.completedCount}/${st.totalCount} câu · Nghe TB ${st.avgAudioReplays}x · Đúng lần 1 B2: ${st.firstTryCorrectCount}/${st.totalCount}`,
      warningLabel:
        st.cleanRetryItemCount > 0
          ? `${st.cleanRetryItemCount} câu chép lại tự lực`
          : null,
      listeningRedoRecord: lr,
    });
  }

  // -------------------------------------------------------------------------
  // 6b. Targeted Error Redo Tasks (error_redo_tasks)
  // -------------------------------------------------------------------------
  for (const er of errorRedos) {
    const meta = getStudentMeta(er.student_id);
    if (!meta) continue;
    const isDone = er.workflow_status === 'completed';
    const total = er.score_total || er.items.length;
    const correct = er.score_correct ?? 0;
    const localRev = localReviewedMap[getReviewStorageKey('error_redo', er.id)];
    const reviewedStamp = er.teacher_reviewed_at || localRev || null;

    let reviewState: InboxReviewState;
    if (!isDone) {
      reviewState = 'waiting_student_redo';
    } else if (!reviewedStamp) {
      reviewState = 'needs_homework_review';
    } else {
      reviewState = 'reviewed_completed';
    }

    const submittedAt = er.completed_at || er.created_at;
    out.push({
      id: `er-${er.id}`,
      rawSubmissionId: er.id,
      skill: 'error_redo',
      reviewState,
      reviewModule: isDone ? 'error_redo' : undefined,
      targetTab: 'submissions',
      studentId: meta.student.id,
      studentName: meta.student.name,
      isDemoStudent: meta.isDemoStudent,
      isTestStudent: meta.isTestStudent,
      classIds: meta.classIds,
      classNames: meta.classNames,
      track: er.track || 'toeic',
      title: er.title,
      submittedAt,
      waitHours: computeWaitHours(submittedAt),
      scoreLabel: isDone
        ? `Làm lại chọn lọc · Đúng ${correct}/${total} câu`
        : `Đang chờ HS làm (${er.items.length} câu)`,
      previewSnippet: er.teacher_note || null,
      errorRedoRecord: er,
    });
  }

  // -------------------------------------------------------------------------
  // 7. Speed Reading (speed_reading_attempts)
  // -------------------------------------------------------------------------
  const srTaskMap = new Map(speedTasks.map((t) => [t.id, t]));
  for (const att of speedAttempts) {
    const meta = getStudentMeta(att.student_id);
    if (!meta) continue;
    const task = srTaskMap.get(att.task_id);
    const localRev = localReviewedMap[getReviewStorageKey('speed_reading', att.id)];
    const reviewedStamp = att.teacher_reviewed_at || localRev || null;

    const reviewState: InboxReviewState = reviewedStamp
      ? 'reviewed_completed'
      : 'needs_homework_review';

    out.push({
      id: `sr-${att.id}`,
      rawSubmissionId: att.id,
      skill: 'speed_reading',
      reviewState,
      reviewModule: 'speed_reading',
      targetTab: 'speed-reading',
      studentId: meta.student.id,
      studentName: meta.student.name,
      isDemoStudent: meta.isDemoStudent,
      isTestStudent: meta.isTestStudent,
      classIds: meta.classIds,
      classNames: meta.classNames,
      track: task?.track ?? 'general',
      title: att.task_title || task?.title || 'Bài Đọc nhanh',
      submittedAt: att.created_at,
      waitHours: computeWaitHours(att.created_at),
      scoreLabel: `${
        att.wpm_score
          ? `${att.wpm_score} WPM`
          : att.pacer_max_wpm
            ? `Pacer ${att.pacer_max_wpm} WPM`
            : '— WPM'
      } · ${att.comprehension_pct}% hiểu`,
      warningLabel: att.is_suspicious_wpm ? 'WPM >600 nghi đọc lướt' : null,
    });
  }

  return sortInboxItems(out);
}

export function sortInboxItems(items: readonly UnifiedInboxItem[]): UnifiedInboxItem[] {
  return items.toSorted((a, b) => {
    const pa = REVIEW_STATE_PRIORITY[a.reviewState];
    const pb = REVIEW_STATE_PRIORITY[b.reviewState];
    if (pa !== pb) return pa - pb;
    return b.submittedAt.localeCompare(a.submittedAt);
  });
}

export function isNeedsTeacherAction(state: InboxReviewState): boolean {
  return state === 'needs_manual_grading' || state === 'needs_homework_review';
}
