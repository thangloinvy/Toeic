export type SpeakingTrack = 'ielts' | 'communication' | 'thptqg' | 'general';

export type SpeakingTaskMode =
  | 'ielts_part1'
  | 'ielts_part2'
  | 'ielts_part3'
  | 'shadowing_drill'
  | 'comm_roleplay'
  | 'fluency_432';

export type SpeakingTaskStatus = 'draft' | 'published' | 'archived';

export type SpeakingWorkflowStatus =
  | 'not_started'
  | 'submitted_pending'
  | 'needs_redo'
  | 'completed';

export type SpeakingSourceType =
  | 'github_release'
  | 'vocaroo'
  | 'google_drive'
  | 'external_shadowing_web'
  | 'direct_audio_url';

export type SpeakingNoteCategory =
  | 'pronunciation'
  | 'intonation'
  | 'fluency'
  | 'grammar'
  | 'vocab_idea'
  | 'praise';

export interface SpeakingPromptsPayload {
  topic?: string;
  cue_points?: string[];
  questions?: string[];
  dialogue_lines?: Array<{ speaker: string; text: string }>;
}

export interface SpeakingTaskRecord {
  id: string;
  teacher_id?: string;
  title: string;
  track: SpeakingTrack;
  task_mode: SpeakingTaskMode;
  status: SpeakingTaskStatus;
  prompts: SpeakingPromptsPayload;
  prep_seconds: number;
  speaking_seconds: number;
  model_audio_url?: string | null;
  reference_script?: string | null;
  external_practice_tool_url?: string | null;
  show_script_before_submit: boolean;
  target_vocab_phrases: string[];
  target_class_ids: string[];
  assigned_student_ids: string[];
  due_at?: string | null;
  created_at: string;
}

export interface SpeakingAttemptRecord {
  attempt_number: number;
  submitted_at: string;
  submitted_by: 'student' | 'teacher_zalo_upload';
  recording_url: string;
  source_type: SpeakingSourceType;
  external_score_pct?: number | null;
  result_screenshot_url?: string | null;
  student_note?: string | null;
}

export interface SpeakingTimestampNote {
  id: string;
  attempt_number: number;
  second_mark: number;
  formatted_time: string;
  category: SpeakingNoteCategory;
  error_word_or_phrase?: string | null;
  phonetic_or_fix?: string | null;
  comment: string;
  pushed_to_vocab: boolean;
}

export interface SpeakingRubricScores {
  // IELTS Speaking 0.0-9.0
  fluency_coherence?: number;
  lexical_resource?: number;
  grammar_accuracy?: number;
  pronunciation?: number;
  overall_band?: number;
  // Giao tiếp / Shadowing (0-10 or %)
  clarity?: number;
  intonation_linking?: number;
  natural_reflex?: number;
  shadowing_match_pct?: number;
}

export interface SpeakingSubmissionRecord {
  id: string;
  task_id: string;
  student_id: string;
  workflow_status: SpeakingWorkflowStatus;
  attempts: SpeakingAttemptRecord[];
  latest_recording_url?: string | null;
  latest_submitted_at?: string | null;
  timestamp_notes: SpeakingTimestampNote[];
  rubric_scores: SpeakingRubricScores;
  teacher_overall_feedback: string;
  model_answer_upgrade?: string | null;
  graded_at?: string | null;
  updated_at: string;
}

export interface StudentSpeakingHubTaskItem extends SpeakingTaskRecord {
  submission: SpeakingSubmissionRecord | null;
}

export interface StudentSpeakingHubPayload {
  student: {
    id: string;
    name: string;
    is_demo_account?: boolean;
  };
  tasks: StudentSpeakingHubTaskItem[];
}

export interface StudentSpeakingTaskDetailPayload {
  student: {
    id: string;
    name: string;
    is_demo_account?: boolean;
  };
  task: SpeakingTaskRecord;
  submission: SpeakingSubmissionRecord | null;
}

export const SPEAKING_TASK_MODE_LABELS: Record<SpeakingTaskMode, string> = {
  ielts_part1: 'IELTS Part 1 (Hỏi đáp nhanh)',
  ielts_part2: 'IELTS Part 2 (Cue Card 1p + 2p)',
  ielts_part3: 'IELTS Part 3 (Thảo luận sâu)',
  shadowing_drill: 'Shadowing Drill (Nhại chuẩn)',
  comm_roleplay: 'Giao tiếp Roleplay',
  fluency_432: 'Phản xạ Nói 4 / 3 / 2 phút',
};

export const SPEAKING_SOURCE_TYPE_LABELS: Record<SpeakingSourceType, string> = {
  github_release: 'GitHub Releases Audio',
  vocaroo: 'Vocaroo Embed',
  google_drive: 'Google Drive Audio',
  external_shadowing_web: 'Web Shadowing Ngoài',
  direct_audio_url: 'Link Audio Trực tiếp',
};

export const SPEAKING_NOTE_CATEGORY_META: Record<
  SpeakingNoteCategory,
  {
    code: SpeakingNoteCategory;
    label: string;
    shortLabel: string;
    colorHex: string;
    badgeClass: string;
  }
> = {
  pronunciation: {
    code: 'pronunciation',
    label: 'Phát âm / Âm cuối',
    shortLabel: 'Phát âm',
    colorHex: '#DC2626',
    badgeClass: 'bg-fc-error-bg text-fc-error border-fc-error/30',
  },
  intonation: {
    code: 'intonation',
    label: 'Trọng âm & Ngữ điệu',
    shortLabel: 'Ngữ điệu',
    colorHex: '#7C3AED',
    badgeClass: 'bg-fc-selected text-fc-hover border-fc-selected-border',
  },
  fluency: {
    code: 'fluency',
    label: 'Độ trôi chảy / Ngập ngừng',
    shortLabel: 'Trôi chảy',
    colorHex: '#EA580C',
    badgeClass: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
  },
  grammar: {
    code: 'grammar',
    label: 'Ngữ pháp nói',
    shortLabel: 'Ngữ pháp',
    colorHex: '#2563EB',
    badgeClass: 'bg-fc-selected text-fc-hover border-fc-selected-border',
  },
  vocab_idea: {
    code: 'vocab_idea',
    label: 'Từ vựng & Ý tưởng',
    shortLabel: 'Từ vựng',
    colorHex: '#16A34A',
    badgeClass: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
  },
  praise: {
    code: 'praise',
    label: 'Điểm làm tốt',
    shortLabel: 'Khen ngợi',
    colorHex: '#CA8A04',
    badgeClass: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
  },
};
