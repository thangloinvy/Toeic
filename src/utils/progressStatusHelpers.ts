import type {
  ClassroomProgressStatus,
  ReadingSubmissionGradingStatus,
  ReadingTeacherItemNotesMap,
  SubmissionStatus,
} from '../types';
import { getReadingWorkflowMeta } from './readingFeedbackCodec';
import {
  READING_SECTION_REVIEWED_KEY,
  formatHomeworkFeedbackForDisplay,
} from './pendingGradingAuditor';

export interface ExamProgressInput {
  status?: SubmissionStatus | string | null;
  teacher_reviewed_at?: string | null;
  teacher_feedback?: string | null;
}

export interface ReadingProgressInput {
  status?: string | null;
  grading_status?: ReadingSubmissionGradingStatus | string | null;
  submitted_at?: string | null;
  reviewed_at?: string | null;
  teacher_reviewed_at?: string | null;
  teacher_feedback?: string | null;
  teacher_item_notes?: ReadingTeacherItemNotesMap | null;
}

/**
 * Single source of truth for whether an exam submission is completed by teacher
 * review, waiting for student redo, or still pending teacher review.
 * Matches SQL `teacher_grading_queue` (078) and `inboxClassifier.ts`.
 */
export function resolveExamProgressStatus(
  submission: ExamProgressInput | null | undefined,
  localReviewedAt?: string | null
): ClassroomProgressStatus {
  if (!submission) return 'not_started';
  if (submission.status === 'needs_redo') return 'needs_redo';
  if (
    submission.status === 'reviewed' ||
    Boolean(submission.teacher_reviewed_at) ||
    Boolean(localReviewedAt) ||
    Boolean(submission.teacher_feedback?.trim())
  ) {
    return 'completed';
  }
  return 'submitted_pending';
}

/**
 * Single source of truth for whether an exam submission counts as teacher-reviewed
 * when filtering real vs fallback homework feedback.
 */
export function hasCompletedExamReview(
  submission: ExamProgressInput | null | undefined,
  localReviewedAt?: string | null
): boolean {
  if (!submission) return false;
  return Boolean(
    submission.status === 'reviewed' ||
      submission.teacher_reviewed_at ||
      localReviewedAt ||
      formatHomeworkFeedbackForDisplay(submission.teacher_feedback) ||
      submission.teacher_feedback?.trim()
  );
}

function readRedoRequired(sub: ReadingProgressInput): boolean {
  return Boolean(getReadingWorkflowMeta(sub.teacher_item_notes)?.redo_required);
}

function readSectionReviewedAt(sub: ReadingProgressInput): string {
  const raw = sub.teacher_item_notes?.[READING_SECTION_REVIEWED_KEY];
  return typeof raw === 'string' ? raw.trim() : '';
}

/**
 * True when teacher saved a draft (`grading_status === 'pending_review'`) on an
 * un-reviewed reading submission without ever publishing/completing grading.
 * Matches migration 079 (`teacher_grade_reading_submission`).
 */
export function isReadingDraftReviewOnly(sub: ReadingProgressInput): boolean {
  return Boolean(
    sub.grading_status === 'pending_review' &&
      sub.status !== 'reviewed' &&
      !sub.teacher_reviewed_at &&
      !sub.reviewed_at &&
      !readSectionReviewedAt(sub)
  );
}

/**
 * True when teacher has finalized grading/review for a reading or worksheet section,
 * even if top-level `status` remained `'submitted'` or was reverted to `'in_progress'`.
 */
export function isReadingTeacherCompleted(
  sub: ReadingProgressInput | null | undefined,
  options?: { needsTeacher?: boolean; localReviewedAt?: string | null }
): boolean {
  if (!sub) return false;
  if (options?.localReviewedAt && (!sub.submitted_at ||
    Date.parse(options.localReviewedAt) >= Date.parse(sub.submitted_at))) return true;
  if (isReadingDraftReviewOnly(sub)) return false;
  if (
    sub.status === 'reviewed' ||
    sub.grading_status === 'teacher_graded' ||
    Boolean(sub.teacher_reviewed_at) ||
    Boolean(sub.reviewed_at) ||
    Boolean(readSectionReviewedAt(sub))
  ) {
    return true;
  }
  return Boolean(!options?.needsTeacher && sub.teacher_feedback?.trim());
}

/**
 * True when a reading/worksheet section counts as completed by the student (submitted
 * or already reviewed/graded by teacher, including legacy rows whose `status` reverted
 * to `'in_progress'` during auto-save).
 */
export function isReadingSubmissionCompletedByStudent(
  sub: ReadingProgressInput | null | undefined
): boolean {
  if (!sub) return false;
  return Boolean(
    sub.status === 'submitted' ||
      sub.status === 'reviewed' ||
      sub.submitted_at ||
      sub.teacher_reviewed_at ||
      sub.reviewed_at ||
      sub.grading_status === 'teacher_graded' ||
      readSectionReviewedAt(sub)
  );
}

/**
 * Resolves the cell status for a reading/worksheet section in Teacher Class Progress Matrix.
 */
export function resolveReadingMatrixProgressStatus(
  sub: ReadingProgressInput | null | undefined,
  options: {
    needsTeacher: boolean;
    localReviewedAt?: string | null;
  }
): ClassroomProgressStatus {
  if (!sub) return 'not_started';
  const redoRequired = readRedoRequired(sub);
  if (redoRequired) {
    if (sub.status === 'reviewed') return 'needs_redo';
    if (sub.status === 'submitted') return 'submitted_pending';
  }
  const teacherDone = isReadingTeacherCompleted(sub, options);
  if (teacherDone) return 'completed';
  // A stale pre-fix draft may have reverted status after the server accepted work.
  if (sub.status === 'submitted' || (sub.status === 'in_progress' && sub.submitted_at)) {
    return options.needsTeacher || sub.grading_status === 'pending_review'
      ? 'submitted_pending'
      : 'completed';
  }
  return 'not_started';
}
