import type {
  ReadingManualEvaluationEntry,
  ReadingSubmissionRecord,
} from '../../../types';

export type ReadingGradingLifecycleState =
  | 'ungraded'
  | 'in_progress'
  | 'draft_saved'
  | 'ready_to_publish'
  | 'published'
  | 'redo_requested'
  | 'publish_failed';

export type ReadingStatusTone =
  | 'neutral'
  | 'primary'
  | 'pending'
  | 'ready'
  | 'success'
  | 'redo'
  | 'error';

export interface ReadingGradingStatusBadge {
  state: ReadingGradingLifecycleState;
  label: string;
  detail: string;
  tone: ReadingStatusTone;
  priorPublishedLabel: string | null;
  badgeClass: string;
}

const BADGE_CLASS_BY_TONE: Record<ReadingStatusTone, string> = {
  neutral:
    'bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-muted)] border-[var(--fc-ui-divider)]',
  primary:
    'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]',
  pending:
    'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/35',
  ready:
    'bg-[var(--fc-study-selected)] text-[var(--fc-study-hover)] border-[var(--fc-study-primary)]/45',
  success:
    'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/35',
  redo:
    'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/50',
  error:
    'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/40',
};

function formatShortDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function resolveReadingGradingStatus(params: {
  submission: Pick<
    ReadingSubmissionRecord,
    'status' | 'grading_status' | 'reviewed_at' | 'teacher_reviewed_at'
  > | null;
  ungradedOpenCount: number;
  gradedOpenCount: number;
  isDirtyDraft: boolean;
  isLocalDraftSaved: boolean;
  isRedoPending: boolean;
  isResubmitted: boolean;
  savingReview: boolean;
  saveErrorMessage?: string | null;
}): ReadingGradingStatusBadge {
  const {
    submission,
    ungradedOpenCount,
    gradedOpenCount,
    isDirtyDraft,
    isLocalDraftSaved,
    isRedoPending,
    isResubmitted,
    savingReview,
    saveErrorMessage,
  } = params;

  const hasPreviouslyPublished = Boolean(
    submission &&
      submission.status === 'reviewed' &&
      (submission.grading_status === 'teacher_graded' ||
        submission.teacher_reviewed_at ||
        submission.reviewed_at)
  );
  const priorDate = hasPreviouslyPublished
    ? formatShortDateTime(submission?.teacher_reviewed_at || submission?.reviewed_at)
    : null;
  const priorPublishedLabel = hasPreviouslyPublished
    ? `Đã gửi lần trước${priorDate ? `: ${priorDate}` : ''}`
    : null;

  const make = (
    state: ReadingGradingLifecycleState,
    label: string,
    detail: string,
    tone: ReadingStatusTone,
    includePrior = true
  ): ReadingGradingStatusBadge => ({
    state,
    label,
    detail,
    tone,
    priorPublishedLabel: includePrior ? priorPublishedLabel : null,
    badgeClass: BADGE_CLASS_BY_TONE[tone],
  });

  if (saveErrorMessage) {
    return make(
      'publish_failed',
      'Gửi thất bại',
      saveErrorMessage,
      'error',
      true
    );
  }

  if (savingReview) {
    return make(
      'in_progress',
      'Đang chấm',
      'Đang lưu thay đổi…',
      'primary',
      true
    );
  }

  if (isDirtyDraft) {
    if (isLocalDraftSaved) {
      return make(
        'draft_saved',
        'Đã lưu nháp',
        'Bản nháp mới · Chưa gửi học sinh',
        'pending',
        true
      );
    }
    return make(
      'in_progress',
      'Đang chấm',
      'Bản nháp mới · Chưa gửi học sinh',
      'primary',
      true
    );
  }

  if (isRedoPending) {
    return make(
      'redo_requested',
      'Yêu cầu sửa lại',
      'Đang chờ học sinh gửi lại bản sửa',
      'redo',
      false
    );
  }

  if (isResubmitted) {
    return make(
      'in_progress',
      'Đang chấm',
      'Học sinh vừa sửa lại · Chờ duyệt',
      'primary',
      true
    );
  }

  if (ungradedOpenCount > 0) {
    if (gradedOpenCount > 0 || submission?.grading_status === 'pending_review') {
      return make(
        'draft_saved',
        'Đã lưu nháp',
        `Còn ${ungradedOpenCount} phần chưa chấm · Chưa gửi phần mới`,
        'pending',
        true
      );
    }
    return make(
      'ungraded',
      'Chưa chấm',
      `Còn ${ungradedOpenCount} phần cần chấm`,
      'neutral',
      false
    );
  }

  if (
    submission?.status === 'reviewed' &&
    submission?.grading_status !== 'pending_review'
  ) {
    return make(
      'published',
      'Đã trả bài',
      'Đã công bố kết quả tới học sinh',
      'success',
      false
    );
  }

  return make(
    'ready_to_publish',
    'Sẵn sàng trả bài',
    'Đã chấm xong các phần · Bấm Hoàn tất để trả bài',
    'ready',
    false
  );
}

export function formatReadingAdvanceSummary(
  manualEvals: Record<string, ReadingManualEvaluationEntry> | undefined,
  redoRequired?: boolean
): string {
  const entries = Object.values(manualEvals ?? {}).filter(
    (e) => typeof e?.score === 'number' && Number.isFinite(e.score)
  );
  const statusText = redoRequired ? 'Yêu cầu sửa lại' : 'Đã trả bài';
  if (entries.length === 1) {
    const first = entries[0];
    const maxScore =
      typeof first.max_score === 'number' && Number.isFinite(first.max_score) && first.max_score > 0
        ? first.max_score
        : 10;
    return `${first.score}/${maxScore} · ${statusText}`;
  }
  if (entries.length > 1) {
    const total = entries.reduce((sum, e) => sum + (e.score ?? 0), 0);
    const maxTotal = entries.reduce(
      (sum, e) =>
        sum +
        (typeof e.max_score === 'number' && Number.isFinite(e.max_score) && e.max_score > 0
          ? e.max_score
          : 10),
      0
    );
    return `${total}/${maxTotal} · ${statusText}`;
  }
  return statusText;
}
