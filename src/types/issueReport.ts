export type QuestionIssueModuleType =
  | 'exam'
  | 'weakness_drill'
  | 'structure_clinic'
  | 'extensive_reading'
  | 'speed_reading'
  | 'writing'
  | 'speaking'
  | 'vocab_srs';

export type QuestionIssueCategory =
  | 'answer_or_grading'
  | 'typo_or_display'
  | 'audio_or_media'
  | 'unclear_or_feedback';

export type QuestionIssueStatus = 'open' | 'resolved' | 'dismissed';

export interface QuestionIssueContextSnapshot {
  question_text?: string | null;
  options?: Record<string, string> | null;
  student_answer?: string | null;
  system_correct_answer?: string | null;
  explanation?: string | null;
  extra_note?: string | null;
  [key: string]: unknown;
}

export interface QuestionIssueReportRecord {
  id: string;
  teacher_id?: string | null;
  student_id?: string | null;
  student_name: string;
  module_type: QuestionIssueModuleType;
  container_id?: string | null;
  container_title: string;
  item_id?: string | null;
  item_label: string;
  issue_category: QuestionIssueCategory;
  message: string;
  context_snapshot: QuestionIssueContextSnapshot;
  status: QuestionIssueStatus;
  teacher_reply?: string | null;
  created_at: string;
  resolved_at?: string | null;
}

export interface SubmitQuestionIssueInput {
  studentId?: string | null;
  studentName?: string | null;
  moduleType: QuestionIssueModuleType;
  containerId?: string | null;
  containerTitle: string;
  itemId?: string | null;
  itemLabel: string;
  issueCategory: QuestionIssueCategory;
  message: string;
  contextSnapshot?: QuestionIssueContextSnapshot;
}

export const ISSUE_MODULE_LABELS: Record<QuestionIssueModuleType, string> = {
  exam: 'Đề thi',
  weakness_drill: 'Kho câu yếu',
  structure_clinic: 'Phòng khám Cấu trúc',
  extensive_reading: 'Sách Đọc mở rộng',
  speed_reading: 'Trạm Đọc nhanh',
  writing: 'Luyện Viết IELTS',
  speaking: 'Speaking & Shadowing',
  vocab_srs: 'Từ vựng SRS & Arcade',
};

export const ISSUE_CATEGORY_META: Record<
  QuestionIssueCategory,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  answer_or_grading: {
    label: 'Đáp án / Chấm điểm chưa chuẩn',
    shortLabel: 'Sai đáp án / chấm điểm',
    badgeClass: 'bg-fc-error-bg text-fc-error border-fc-error/30',
  },
  typo_or_display: {
    label: 'Lỗi chính tả / Hiển thị câu hỏi',
    shortLabel: 'Lỗi chính tả / hiển thị',
    badgeClass: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
  },
  audio_or_media: {
    label: 'Lỗi Audio / Hình ảnh không tải',
    shortLabel: 'Lỗi Audio / Hình ảnh',
    badgeClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
  },
  unclear_or_feedback: {
    label: 'Em chưa hiểu rõ / Góp ý cải thiện',
    shortLabel: 'Thắc mắc / Góp ý',
    badgeClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
  },
};
