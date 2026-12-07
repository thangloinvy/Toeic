import type { AssignmentTrack, ListeningMaskMode } from './index';

export type ListeningRedoWorkflowStatus = 'assigned' | 'in_progress' | 'completed';

export interface ListeningRedoItem {
  question_id: string;
  question_order: number;
  part: number;
  part_label: string;
  audio_url: string | null;
  audio_script?: string | null;
  question_text: string;
  options: Record<string, string>;
  correct_option: string;
  original_wrong_option?: string | null;
  target_dictation_sentence: string;
  context_before?: string | null;
  context_after?: string | null;
  dictation_role_label_vi: string;
  is_audio_letter_locked: boolean;
  explanation?: string | null;
}

export interface ListeningRedoItemProgress {
  step1_passed: boolean;
  step2_passed: boolean;
  audio_replay_count: number;
  first_pass_hint_ratio: number;
  clean_retry_count: number;
  final_typed_sentence: string;
  step2_attempts: number;
  step2_first_try_correct: boolean;
  completed_at?: string | null;
}

export interface ListeningRedoTaskRecord {
  id: string;
  teacher_id?: string | null;
  student_id: string;
  source_submission_id?: string | null;
  source_assignment_id?: string | null;
  title: string;
  track: AssignmentTrack | string;
  teacher_note?: string | null;
  max_hint_ratio: number;
  listening_mask_mode?: ListeningMaskMode;
  allow_student_toggle_mask?: boolean;
  items: ListeningRedoItem[];
  workflow_status: ListeningRedoWorkflowStatus;
  due_at?: string | null;
  created_at: string;
  completed_at?: string | null;
}

export interface ListeningRedoSubmissionRecord {
  id: string;
  redo_task_id: string;
  student_id: string;
  item_progress: Record<string, ListeningRedoItemProgress>;
  completed_count: number;
  total_count: number;
  updated_at: string;
  submitted_at?: string | null;
  teacher_reviewed_at?: string | null;
}

export interface ListeningRedoWithSubmission {
  task: ListeningRedoTaskRecord;
  submission: ListeningRedoSubmissionRecord | null;
}

export interface CreateListeningRedoInput {
  teacherId?: string | null;
  studentId: string;
  sourceSubmissionId?: string | null;
  sourceAssignmentId?: string | null;
  title: string;
  track?: AssignmentTrack | string;
  teacherNote?: string | null;
  maxHintRatio?: number;
  listeningMaskMode?: ListeningMaskMode;
  allowStudentToggleMask?: boolean;
  items: ListeningRedoItem[];
  dueAt?: string | null;
}

export interface ListeningRedoSummaryStats {
  completedCount: number;
  totalCount: number;
  avgAudioReplays: number;
  cleanRetryItemCount: number;
  firstTryCorrectCount: number;
}
