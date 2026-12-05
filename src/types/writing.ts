export type WritingTrack = 'ielts' | 'thptqg' | 'communication' | 'general';

export type WritingTaskType =
  | 'ielts_task1'
  | 'ielts_task2'
  | 'paragraph'
  | 'general_essay';

export type WritingTaskStatus = 'draft' | 'published' | 'archived';

export type WritingRewritePolicy =
  | 'full_essay'
  | 'flagged_only'
  | 'teacher_decides';

export type WritingWorkflowStatus =
  | 'not_started'
  | 'submitted_pending'
  | 'needs_redo'
  | 'completed';

export type WritingAssignedRewriteMode = 'none' | 'full_essay' | 'flagged_only';

export type AiRiskLevel = 'low' | 'medium' | 'high';

export interface WritingErrorTagRecord {
  id: string;
  teacher_id?: string;
  code: string;
  label: string;
  description: string;
  color_hex: string;
  sort_order: number;
  is_active: boolean;
}

export interface WritingCommentBankItem {
  id: string;
  teacher_id?: string;
  tag_code: string;
  short_title: string;
  comment_text: string;
  suggested_pattern?: string | null;
  usage_count: number;
  created_at: string;
}

export interface WritingRequiredItem {
  id: string;
  phrase: string;
  hint?: string;
}

export interface WritingTaskRecord {
  id: string;
  teacher_id?: string;
  title: string;
  track: WritingTrack;
  task_type: WritingTaskType;
  status: WritingTaskStatus;
  prompt_text: string;
  chart_image_url?: string | null;
  rubric_notes?: string | null;
  min_words: number;
  time_limit_minutes?: number | null;
  required_items: WritingRequiredItem[];
  strict_no_paste: boolean;
  rewrite_policy: WritingRewritePolicy;
  allow_prefill_draft1_on_rewrite: boolean;
  target_class_ids: string[];
  assigned_student_ids: string[];
  due_at?: string | null;
  created_at: string;
}

export interface WritingTelemetry {
  active_typing_seconds: number;
  total_keystrokes: number;
  backspace_delete_count: number;
  edit_ratio: number;
  blocked_paste_count: number;
  burst_insert_events: number;
  tab_switch_count: number;
  away_seconds: number;
  wpm_buckets: Array<{ minute: number; wpm: number; words: number }>;
  ai_risk_level: AiRiskLevel;
  ai_risk_reasons: string[];
}

export interface WritingAnnotation {
  id: string;
  paragraph_idx: number;
  start_offset: number;
  end_offset: number;
  selected_text: string;
  tag_code: string;
  comment: string;
  better_suggestion?: string;
  must_fix: boolean;
}

export interface WritingCriteriaScores {
  task_achievement?: number;
  coherence_cohesion?: number;
  lexical_resource?: number;
  grammar_accuracy?: number;
  overall_band?: number;
  scale_10_score?: number;
}

export interface WritingFlaggedSentenceFix {
  annotation_id: string;
  original_text: string;
  revised_text: string;
}

export interface WritingSubmissionRecord {
  id: string;
  task_id: string;
  student_id: string;
  workflow_status: WritingWorkflowStatus;
  draft1_text: string;
  draft1_word_count: number;
  draft1_submitted_at?: string | null;
  used_required_items: string[];
  draft1_telemetry: WritingTelemetry;
  annotations: WritingAnnotation[];
  criteria_scores: WritingCriteriaScores;
  error_summary_counts: Record<string, number>;
  teacher_overall_feedback: string;
  sample_upgrade_text?: string | null;
  assigned_rewrite_mode: WritingAssignedRewriteMode;
  graded_at?: string | null;
  draft2_text?: string | null;
  draft2_word_count?: number | null;
  flagged_sentence_fixes?: WritingFlaggedSentenceFix[] | null;
  draft2_telemetry?: WritingTelemetry | null;
  draft2_submitted_at?: string | null;
  teacher_final_comment?: string | null;
  completed_at?: string | null;
  updated_at: string;
}

export interface StudentWritingHubTaskItem extends WritingTaskRecord {
  submission: WritingSubmissionRecord | null;
}

export interface StudentWritingHubPayload {
  student: {
    id: string;
    name: string;
    is_demo_account?: boolean;
  };
  error_tags: WritingErrorTagRecord[];
  tasks: StudentWritingHubTaskItem[];
}

export interface StudentWritingTaskDetailPayload {
  student: {
    id: string;
    name: string;
    is_demo_account?: boolean;
  };
  task: WritingTaskRecord;
  error_tags: WritingErrorTagRecord[];
  submission: WritingSubmissionRecord | null;
}

export const DEFAULT_WRITING_ERROR_TAGS: Array<{
  code: string;
  label: string;
  description: string;
  color_hex: string;
  sort_order: number;
}> = [
  {
    code: 'TR',
    label: 'Đáp ứng đề',
    description:
      'Task Response / Achievement: trả lời đủ vế, đúng trọng tâm, phát triển ý rõ.',
    color_hex: '#2563EB',
    sort_order: 1,
  },
  {
    code: 'COH',
    label: 'Mạch lạc / Từ nối',
    description:
      'Coherence & Cohesion: liên kết câu, chia đoạn logic, sử dụng từ nối tự nhiên.',
    color_hex: '#7C3AED',
    sort_order: 2,
  },
  {
    code: 'VOC',
    label: 'Từ vựng',
    description:
      'Lexical Resource: chọn từ chính xác ngữ cảnh, tránh lặp từ, nâng cấp học thuật.',
    color_hex: '#EA580C',
    sort_order: 3,
  },
  {
    code: 'COL',
    label: 'Kết hợp từ',
    description:
      'Collocation: dùng đúng cặp từ tự nhiên (VD: make a decision, pose a threat).',
    color_hex: '#D97706',
    sort_order: 4,
  },
  {
    code: 'GRM',
    label: 'Ngữ pháp',
    description:
      'Grammar: thì động từ, hòa hợp chủ vị, mạo từ, giới từ, câu bị động.',
    color_hex: '#DC2626',
    sort_order: 5,
  },
  {
    code: 'SEN',
    label: 'Cấu trúc câu',
    description:
      'Sentence Structure: lỗi run-on, fragment, đảo ngữ, mệnh đề quan hệ phức.',
    color_hex: '#DB2777',
    sort_order: 6,
  },
  {
    code: 'SP',
    label: 'Chính tả',
    description: 'Spelling & Punctuation: lỗi đánh máy chính tả và dấu câu.',
    color_hex: '#475569',
    sort_order: 7,
  },
];

export const WRITING_TASK_TYPE_LABELS: Record<WritingTaskType, string> = {
  ielts_task1: 'IELTS Writing Task 1 (150+ từ)',
  ielts_task2: 'IELTS Writing Task 2 (250+ từ)',
  paragraph: 'Đoạn văn ngắn (100–150 từ)',
  general_essay: 'Bài luận tự do / THPT QG',
};
