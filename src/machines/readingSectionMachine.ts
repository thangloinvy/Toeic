import { createMachine, type TaggedEvent, type TaggedState } from './core';

export type ReadingSectionViewStatus =
  | 'read_only_unread'
  | 'read_only_completed'
  | 'taking'
  | 'retrying'
  | 'submitted_auto_graded'
  | 'submitted_pending_teacher'
  | 'submitted_remediation_required'
  | 'redo_required_by_teacher'
  | 'redo_resubmitted'
  | 'teacher_reviewed';

export type ReadingSectionLayout =
  | 'single_story'
  | 'split'
  | 'single_exercises'
  | 'empty';

export interface ResolveReadingSectionInput {
  readonly hasStoryPanel: boolean;
  readonly hasActivities: boolean;
  readonly submissionStatus?: 'in_progress' | 'submitted' | 'reviewed' | null;
  readonly gradingStatus?: string | null;
  readonly isRetrying?: boolean;
  readonly isRedoPendingByTeacher?: boolean;
  readonly isRedoResubmitted?: boolean;
  readonly hasAnyRemediation?: boolean;
  readonly allRemediationCompleted?: boolean;
  readonly hasManualActivity?: boolean;
}

export interface ReadingSectionDerivedMachine {
  readonly status: ReadingSectionViewStatus;
  readonly layout: ReadingSectionLayout;
  readonly isSplitLayout: boolean;
  readonly isSubmittedView: boolean;
  readonly canEditAnswers: boolean;
  readonly canRetry: boolean;
  readonly showDraftButton: boolean;
  readonly showProgressCard: boolean;
  readonly showSubmitButton: boolean;
}

/**
 * Single source of truth for Extensive Reading section workspace mode & layout.
 * Eliminates conflicting booleans across `StudentReadingTab`:
 * - Read-only sections (`!hasActivities`) NEVER split the screen and NEVER allow "Chỉnh sửa / Nộp lại" confusion.
 * - Multi-select sections with unresolved remediation errors LOCK the retry button so students fix evidence instead of guessing checkboxes.
 */
export function resolveReadingSectionState(
  input: ResolveReadingSectionInput
): ReadingSectionDerivedMachine {
  const {
    hasStoryPanel,
    hasActivities,
    submissionStatus = null,
    gradingStatus = null,
    isRetrying = false,
    isRedoPendingByTeacher = false,
    isRedoResubmitted = false,
    hasAnyRemediation = false,
    allRemediationCompleted = true,
    hasManualActivity = false,
  } = input;

  const layout: ReadingSectionLayout =
    hasStoryPanel && hasActivities
      ? 'split'
      : hasStoryPanel && !hasActivities
        ? 'single_story'
        : hasActivities
          ? 'single_exercises'
          : 'empty';

  const isSubmittedRecord =
    submissionStatus === 'submitted' || submissionStatus === 'reviewed';

  if (!hasActivities) {
    const status: ReadingSectionViewStatus = isSubmittedRecord
      ? 'read_only_completed'
      : 'read_only_unread';
    return {
      status,
      layout,
      isSplitLayout: false,
      isSubmittedView: isSubmittedRecord,
      canEditAnswers: !isSubmittedRecord,
      canRetry: false,
      showDraftButton: false,
      showProgressCard: false,
      showSubmitButton: !isSubmittedRecord,
    };
  }

  const isSubmittedView = isSubmittedRecord && !isRetrying;

  let status: ReadingSectionViewStatus;
  if (!isSubmittedRecord) {
    status = 'taking';
  } else if (isRetrying) {
    status = 'retrying';
  } else if (isRedoPendingByTeacher) {
    status = 'redo_required_by_teacher';
  } else if (isRedoResubmitted) {
    status = 'redo_resubmitted';
  } else if (submissionStatus === 'reviewed' || gradingStatus === 'teacher_graded') {
    status = 'teacher_reviewed';
  } else if (hasAnyRemediation && !allRemediationCompleted) {
    status = 'submitted_remediation_required';
  } else if (gradingStatus === 'pending_review' || hasManualActivity) {
    status = 'submitted_pending_teacher';
  } else {
    status = 'submitted_auto_graded';
  }

  const canRetry =
    isSubmittedView &&
    !isRedoPendingByTeacher &&
    !(hasAnyRemediation && !allRemediationCompleted);

  return {
    status,
    layout,
    isSplitLayout: layout === 'split',
    isSubmittedView,
    canEditAnswers: !isSubmittedView,
    canRetry,
    showDraftButton: !isSubmittedView,
    showProgressCard: true,
    showSubmitButton: !isSubmittedView,
  };
}

interface ReadingSectionDocState extends TaggedState<ReadingSectionViewStatus> {}
type ReadingSectionDocEvent = TaggedEvent<
  | 'MARK_READ'
  | 'SUBMIT'
  | 'REQUIRE_REMEDIATION'
  | 'COMPLETE_REMEDIATION'
  | 'TEACHER_REVIEW'
  | 'TEACHER_REQUEST_REDO'
  | 'STUDENT_RESUBMIT_REDO'
  | 'RETRY'
>;

export const readingSectionMachineSpec = createMachine<
  ReadingSectionDocState,
  ReadingSectionDocEvent
>({
  id: 'reading-section',
  title: 'Extensive Reading Section Layout & Grading Lifecycle',
  domain: 'reading',
  files: [
    'src/machines/readingSectionMachine.ts',
    'src/components/reading/StudentReadingTab.tsx',
    'src/components/reading/ReadingActivityRenderer.tsx',
    'src/utils/multiSelectRemediationEngine.ts',
  ],
  invariants: [
    'Sections with 0 activities ALWAYS render single-column (`layout !== split`), never show draft/re-edit chrome.',
    'If `hasAnyRemediation && !allRemediationCompleted`, `canRetry` MUST remain false until all remediation evidence cards pass.',
    'Section horizontal progress strip preserves exact DB `sort_order` instead of re-bucketing by category.',
  ],
  initialState: { status: 'taking' },
  states: {
    read_only_unread: {
      label: 'Chỉ đọc · Chưa đánh dấu',
      description: 'Mục không có bài tập; hiển thị 1 cột văn bản và nút Đánh dấu đã đọc & Tiếp tục.',
      allowedNext: ['read_only_completed'],
    },
    read_only_completed: {
      label: 'Chỉ đọc · Đã hoàn thành',
      description: 'Đã đánh dấu đọc xong; hiển thị nút chuyển thẳng mục tiếp theo.',
      allowedNext: [],
    },
    taking: {
      label: 'Đang làm bài',
      description: 'Học sinh đang đọc và điền đáp án; tự động lưu nháp mỗi 2 giây.',
      allowedNext: [
        'submitted_auto_graded',
        'submitted_pending_teacher',
        'submitted_remediation_required',
        'teacher_reviewed',
      ],
    },
    submitted_remediation_required: {
      label: 'Đã nộp · Cần sửa lỗi & tìm bằng chứng',
      description: 'Khóa chọn lại đáp án trắc nghiệm nhiều lựa chọn; mở bảng Sửa thông tin & Bằng chứng.',
      allowedNext: ['submitted_auto_graded', 'teacher_reviewed'],
    },
    submitted_auto_graded: {
      label: 'Đã nộp · Chấm tự động xong',
      description: 'Hiển thị đáp án đúng vs bài làm và cho phép làm lại.',
      allowedNext: ['retrying', 'teacher_reviewed', 'redo_required_by_teacher'],
    },
    submitted_pending_teacher: {
      label: 'Đã nộp · Chờ giáo viên chấm tự luận',
      description: 'Xuất hiện trong UnifiedGradingInbox; câu tự luận chưa bị chấm 0 điểm.',
      allowedNext: ['teacher_reviewed', 'redo_required_by_teacher', 'retrying'],
    },
    redo_required_by_teacher: {
      label: 'GV yêu cầu sửa lại tự luận',
      description: 'Hiển thị băng vàng yêu cầu học sinh gõ lại câu chỉnh sửa.',
      allowedNext: ['redo_resubmitted'],
    },
    redo_resubmitted: {
      label: 'HS đã gửi bản sửa · Chờ GV duyệt',
      description: 'Thông báo giáo viên kiểm tra lại bản sửa của học sinh.',
      allowedNext: ['teacher_reviewed', 'redo_required_by_teacher'],
    },
    teacher_reviewed: {
      label: 'Giáo viên đã chấm & nhận xét',
      description: 'Hiển thị nhận xét, điểm tự luận, đáp án tham khảo và theo dõi đã đọc phản hồi.',
      allowedNext: ['retrying', 'redo_required_by_teacher'],
    },
    retrying: {
      label: 'Đang làm lại bài tập',
      description: 'Mở lại form trả lời khi giáo viên cho phép hoặc bài không bị khóa remediation.',
      allowedNext: [
        'submitted_auto_graded',
        'submitted_pending_teacher',
        'submitted_remediation_required',
      ],
    },
  },
  transition(state) {
    return state;
  },
});
