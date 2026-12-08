import type {
  AnswerOption,
  AssignmentTrack,
  ListeningMaskMode,
  QuestionFormat,
  ToeicPart,
} from './index';

export interface Part6NonTargetBlank {
  question_id: string | null;
  question_number: number;
  correct_option?: string;
  filled_text: string;
}

export interface ResolvedSharedContext {
  passage_group_key: string;
  source_assignment_id: string | null;
  source_assignment_title: string | null;
  anchor_question_id: string | null;
  question_number: number | null;
  group_range_label: string | null;
  sibling_total_count: number;
  hidden_sibling_count: number;
  has_shared_context: boolean;
  passage_text: string | null;
  passage_html: string | null;
  image_url: string | null;
  audio_url: string | null;
  audio_script: string | null;
  non_target_blanks: Part6NonTargetBlank[];
}

export interface ShuffledOptionEntry {
  displayLetter: AnswerOption;
  originalKey: AnswerOption;
  cleanText: string;
}

export interface ShuffledQuestionOptionMap {
  entries: ShuffledOptionEntry[];
  displayToOriginal: Partial<Record<AnswerOption, AnswerOption>>;
  originalToDisplay: Partial<Record<AnswerOption, AnswerOption>>;
  wasShuffled: boolean;
  lockReason: string | null;
}

export interface TargetedRedoItemPayload {
  error_bank_id: string;
  question_id: string | null;
  assignment_id: string | null;
  part: ToeicPart;
  question_format?: QuestionFormat;
  source_label: string;
  question_number: number | null;
  passage_group_key: string;
  group_range_label: string | null;
  sibling_total_count: number;
  has_shared_context: boolean;
  passage_text: string | null;
  passage_html?: string | null;
  image_url?: string | null;
  audio_url: string | null;
  audio_script: string | null;
  non_target_blanks: Part6NonTargetBlank[];
  question_text: string;
  options: Record<string, string>;
  correct_option?: string;
  accepted_answers?: string[];
  original_wrong_option: string | null;
  explanation?: string;
  evidence_sentence: string | null;
  can_shuffle: boolean;
  shuffle_lock_reason: string | null;
}

export interface TargetedRedoStudentAnswerEntry {
  error_bank_id: string;
  question_id: string | null;
  selected_display_letter: AnswerOption | null;
  selected_original_key: string | null;
  text_answer?: string | null;
  evidence_quote?: string | null;
  is_correct: boolean;
  display_to_original?: Partial<Record<AnswerOption, AnswerOption>>;
  option_mapping?: Partial<Record<AnswerOption, AnswerOption>>;
  shuffled_entries?: ShuffledOptionEntry[];
}

export type ErrorRedoWorkflowStatus = 'assigned' | 'in_progress' | 'completed';

export interface ErrorRedoTaskRecord {
  id: string;
  teacher_id?: string | null;
  student_id: string;
  title: string;
  track: AssignmentTrack;
  teacher_note?: string | null;
  due_at?: string | null;
  shuffle_options: boolean;
  require_evidence: boolean;
  listening_mask_mode?: ListeningMaskMode;
  allow_student_toggle_mask?: boolean;
  items: TargetedRedoItemPayload[];
  student_answers: Record<string, TargetedRedoStudentAnswerEntry>;
  score_correct: number;
  score_total: number;
  workflow_status: ErrorRedoWorkflowStatus;
  completed_at?: string | null;
  teacher_reviewed_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface CreateErrorRedoTaskInput {
  teacherId?: string | null;
  studentId: string;
  title: string;
  track?: AssignmentTrack;
  teacherNote?: string | null;
  dueAt?: string | null;
  shuffleOptions: boolean;
  requireEvidence: boolean;
  listeningMaskMode?: ListeningMaskMode;
  allowStudentToggleMask?: boolean;
  items: TargetedRedoItemPayload[];
}
