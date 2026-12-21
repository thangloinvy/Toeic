export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export type SpeedReadingTrack =
  | 'ielts'
  | 'thptqg'
  | 'toeic'
  | 'communication'
  | 'general';

export type SpeedReadingTaskStatus = 'draft' | 'published' | 'archived';

export type SpeedReadingModeId = 'guided_pacer' | 'timed_wpm' | 'skim_scan';

export type SpeedReadingUnitMode = 'chunk' | 'line';

export type SpeedReadingAttemptContext = 'homework' | 'self_practice';

export interface SpeedReadingEnabledModes {
  guided_pacer: boolean;
  timed_wpm: boolean;
  skim_scan: boolean;
  sequence_order: SpeedReadingModeId[];
}

export type SpeedReadingPacerMode = 'auto' | 'manual';

export interface SpeedReadingPacerConfig {
  initial_wpm: number;
  target_wpm: number;
  unit_mode: SpeedReadingUnitMode;
  /** 'auto' = Tự động lấy WPM gần nhất của từng HS (gợi ý theo CEFR nếu chưa có); 'manual' = Cố định */
  pacer_mode?: SpeedReadingPacerMode;
}

export interface SpeedReadingComprehensionQuestion {
  id: string;
  question: string;
  options: {
    A: string;
    B: string;
    C: string;
    D: string;
  };
  correct_option?: 'A' | 'B' | 'C' | 'D';
  explanation?: string;
}

export interface SpeedReadingScanItem {
  id: string;
  prompt: string;
  target_sentence_index?: number; // 0-based index in splitIntoSentences(passage_text)
  time_limit_seconds: number;
  explanation?: string;
}

export interface SpeedReadingScanSubmissionItem {
  id: string;
  picked_sentence_index: number | null;
  reaction_sec: number;
}

export interface SpeedReadingComprehensionReviewItem {
  id: string;
  question: string;
  options: {
    A: string;
    B: string;
    C: string;
    D: string;
  };
  correct_option: string;
  explanation?: string;
  selected_option?: string | null;
  is_correct: boolean;
}

export interface SpeedReadingScanReviewItem {
  id: string;
  prompt: string;
  target_sentence_index: number;
  time_limit_seconds: number;
  explanation?: string;
  picked_sentence_index: number | null;
  is_correct: boolean;
}

export interface SpeedReadingTaskRecord {
  id: string;
  teacher_id?: string;
  title: string;
  topic: string;
  cefr_level: CefrLevel;
  track: SpeedReadingTrack;
  status: SpeedReadingTaskStatus;
  passage_text: string;
  word_count: number;
  custom_chunks?: string[] | null;
  enabled_modes: SpeedReadingEnabledModes;
  pacer_config: SpeedReadingPacerConfig;
  comprehension_questions: SpeedReadingComprehensionQuestion[];
  scan_items: SpeedReadingScanItem[];
  target_class_ids: string[];
  assigned_student_ids: string[];
  allow_self_practice: boolean;
  due_at?: string | null;
  created_at: string;
}

export interface SpeedReadingAttemptRecord {
  id: string;
  task_id: string;
  student_id: string;
  attempt_context: SpeedReadingAttemptContext;
  pacer_max_wpm?: number | null;
  reading_seconds?: number | null;
  wpm_score?: number | null;
  is_suspicious_wpm: boolean;
  comprehension_correct: number;
  comprehension_total: number;
  comprehension_pct: number;
  scan_correct: number;
  scan_total: number;
  scan_avg_seconds: number;
  tab_switch_count: number;
  created_at: string;
  teacher_reviewed_at?: string | null;
  task_title?: string;
  comprehension_review?: SpeedReadingComprehensionReviewItem[];
  scan_review?: SpeedReadingScanReviewItem[];
}

export interface StudentSpeedReadingHubPayload {
  student: {
    id: string;
    name: string;
    is_demo_account?: boolean;
    is_test_student?: boolean;
  };
  assigned_tasks: SpeedReadingTaskRecord[];
  self_practice_tasks: SpeedReadingTaskRecord[];
  attempts: SpeedReadingAttemptRecord[];
}

export interface UpsertSpeedReadingTaskInput {
  id?: string;
  title: string;
  topic: string;
  cefr_level: CefrLevel;
  track: SpeedReadingTrack;
  status: SpeedReadingTaskStatus;
  passage_text: string;
  custom_chunks?: string[] | null;
  enabled_modes: SpeedReadingEnabledModes;
  pacer_config: SpeedReadingPacerConfig;
  comprehension_questions: SpeedReadingComprehensionQuestion[];
  scan_items: SpeedReadingScanItem[];
  target_class_ids: string[];
  assigned_student_ids: string[];
  allow_self_practice: boolean;
  due_at?: string | null;
}

export const CEFR_LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export const SPEED_READING_MODE_META: Record<
  SpeedReadingModeId,
  {
    id: SpeedReadingModeId;
    title: string;
    shortLabel: string;
    description: string;
    badgeClass: string;
  }
> = {
  guided_pacer: {
    id: 'guided_pacer',
    title: 'A. Máy dẫn nhịp mắt (Guided Pacer)',
    shortLabel: 'Nhịp mắt Pacer',
    description: 'Chiếu sáng từng cụm ý nghĩa 3–5 từ hoặc theo dòng, rèn mắt nhìn tới & bỏ thói quen đọc lùi.',
    badgeClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
  },
  timed_wpm: {
    id: 'timed_wpm',
    title: 'B. Đọc bấm giờ WPM & Ẩn bài trắc nghiệm',
    shortLabel: 'Đo WPM & Đóng sách',
    description: 'Tính tốc độ WPM thực tế rồi đóng kín đoạn văn để kiểm tra mức độ hiểu ý chính.',
    badgeClass: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
  },
  skim_scan: {
    id: 'skim_scan',
    title: 'C. Phản xạ Skimming & Scanning đếm ngược',
    shortLabel: 'Skim & Scan',
    description: 'Săn thông tin mục tiêu dưới áp lực đồng hồ đếm ngược 15–30s và click trực tiếp câu đáp án.',
    badgeClass: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
  },
};

export const DEFAULT_ENABLED_MODES: SpeedReadingEnabledModes = {
  guided_pacer: true,
  timed_wpm: true,
  skim_scan: true,
  sequence_order: ['guided_pacer', 'timed_wpm', 'skim_scan'],
};

export const DEFAULT_PACER_CONFIG: SpeedReadingPacerConfig = {
  initial_wpm: 140,
  target_wpm: 200,
  unit_mode: 'chunk',
  pacer_mode: 'auto',
};
