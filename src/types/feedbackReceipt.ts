export type FeedbackNotificationModuleType =
  | 'reading'
  | 'extensive_reading'
  | 'exam'
  | 'writing'
  | 'structure_clinic'
  | 'speaking'
  | 'issue_report'
  | 'error_redo';

export function isReadingFeedbackModule(moduleType: string | null | undefined): boolean {
  return moduleType === 'reading' || moduleType === 'extensive_reading';
}

export type StudentFeedbackReaction = 'understood' | 'has_question';

export interface StudentFeedbackNotificationRecord {
  id: string;
  teacher_id?: string | null;
  student_id: string;
  module_type: FeedbackNotificationModuleType;
  source_id: string;
  container_id?: string | null;
  section_key?: string | null;
  title: string;
  summary_preview: string;
  requires_redo: boolean;
  sent_at: string;
  seen_at?: string | null;
  acknowledged_at?: string | null;
  student_reaction?: StudentFeedbackReaction | null;
  student_followup_note?: string | null;
  teacher_seen_followup_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface NotifyStudentFeedbackInput {
  studentId: string;
  moduleType: FeedbackNotificationModuleType;
  sourceId: string;
  title: string;
  summaryPreview?: string | null;
  containerId?: string | null;
  sectionKey?: string | null;
  requiresRedo?: boolean;
}
