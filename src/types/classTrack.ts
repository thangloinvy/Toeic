export type LearningTrack =
  | 'toeic'
  | 'ielts'
  | 'thptqg'
  | 'communication'
  | 'speed_reading'
  | 'general';

export type StudentTrackId = 'toeic' | 'ielts' | 'thptqg' | 'communication';

export type AssignmentTrack =
  | 'toeic'
  | 'ielts'
  | 'thptqg'
  | 'communication'
  | 'speed_reading';

export type AssignmentModuleType =
  | 'standard_exam'
  | 'speed_reading'
  | 'ielts_writing'
  | 'speaking_hub'
  | 'extensive_reading';

export type ClassroomProgressStatus =
  | 'not_started'
  | 'submitted_pending'
  | 'needs_redo'
  | 'completed';

export interface TrackTargets {
  toeic?: {
    current_l?: number;
    current_r?: number;
    target?: number;
  };
  ielts?: {
    current_overall?: number;
    target_overall?: number;
    listening?: number;
    reading?: number;
    writing?: number;
    speaking?: number;
  };
  thptqg?: {
    current_score?: number;
    target_score?: number;
  };
  communication?: {
    current_level?: string;
    target_goal?: string;
  };
}

export interface ClassRecord {
  id: string;
  teacher_id?: string;
  name: string;
  description?: string | null;
  primary_track: 'toeic' | 'ielts' | 'thptqg' | 'communication' | 'general';
  supported_tracks: StudentTrackId[];
  color: string;
  is_archived: boolean;
  schedule_note?: string | null;
  default_target_label?: string | null;
  created_at: string;
}

export interface ClassMemberRecord {
  id: string;
  class_id: string;
  student_id: string;
  joined_at: string;
}

export interface StudentClassSummary {
  id: string;
  name: string;
  primary_track: 'toeic' | 'ielts' | 'thptqg' | 'communication' | 'general';
  color: string;
}

export const ALL_STUDENT_TRACKS: StudentTrackId[] = [
  'toeic',
  'ielts',
  'thptqg',
  'communication',
];

export const TRACK_META: Record<
  LearningTrack,
  {
    id: LearningTrack;
    label: string;
    shortLabel: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  toeic: {
    id: 'toeic',
    label: 'TOEIC',
    shortLabel: 'TOEIC',
    badgeClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    dotClass: 'bg-fc-primary',
  },
  ielts: {
    id: 'ielts',
    label: 'IELTS',
    shortLabel: 'IELTS',
    badgeClass: 'bg-fc-error-bg text-fc-error border-fc-error/30',
    dotClass: 'bg-fc-error',
  },
  thptqg: {
    id: 'thptqg',
    label: 'THPT QG',
    shortLabel: 'THPT QG',
    badgeClass: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
    dotClass: 'bg-fc-success',
  },
  communication: {
    id: 'communication',
    label: 'Giao tiếp',
    shortLabel: 'Giao tiếp',
    badgeClass: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    dotClass: 'bg-fc-pending',
  },
  speed_reading: {
    id: 'speed_reading',
    label: 'Đọc nhanh',
    shortLabel: 'Đọc nhanh',
    badgeClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    dotClass: 'bg-fc-primary',
  },
  general: {
    id: 'general',
    label: 'Tổng hợp',
    shortLabel: 'Tổng hợp',
    badgeClass: 'bg-fc-workspace text-fc-text border-fc-divider',
    dotClass: 'bg-fc-muted',
  },
};

export const MODULE_TYPE_LABELS: Record<AssignmentModuleType, string> = {
  standard_exam: 'Đề chuẩn (CBT)',
  speed_reading: 'Luyện đọc nhanh',
  ielts_writing: 'IELTS Writing',
  speaking_hub: 'Speaking Hub',
  extensive_reading: 'Đọc mở rộng',
};

export const PROGRESS_STATUS_META: Record<
  ClassroomProgressStatus,
  {
    id: ClassroomProgressStatus;
    label: string;
    shortLabel: string;
    badgeClass: string;
  }
> = {
  not_started: {
    id: 'not_started',
    label: 'Chưa làm',
    shortLabel: 'Chưa làm',
    badgeClass: 'bg-fc-workspace text-fc-text border-fc-divider',
  },
  submitted_pending: {
    id: 'submitted_pending',
    label: 'Chờ chấm',
    shortLabel: 'Chờ chấm',
    badgeClass: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
  },
  needs_redo: {
    id: 'needs_redo',
    label: 'Cần sửa / Làm lại (Redo)',
    shortLabel: 'Cần sửa (Redo)',
    badgeClass: 'bg-fc-error-bg text-fc-error border-fc-error/30',
  },
  completed: {
    id: 'completed',
    label: 'Hoàn thành',
    shortLabel: 'Hoàn thành',
    badgeClass: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
  },
};

export const CLASS_COLOR_OPTIONS: Array<{
  id: string;
  label: string;
  dotClass: string;
  pillClass: string;
}> = [
  {
    id: 'indigo',
    label: 'Chàm (Indigo)',
    dotClass: 'bg-fc-primary',
    pillClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
  },
  {
    id: 'blue',
    label: 'Xanh dương',
    dotClass: 'bg-fc-primary',
    pillClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
  },
  {
    id: 'emerald',
    label: 'Xanh lá',
    dotClass: 'bg-fc-success',
    pillClass: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
  },
  {
    id: 'rose',
    label: 'Hồng đậm',
    dotClass: 'bg-fc-error',
    pillClass: 'bg-fc-error-bg text-fc-error border-fc-error/30',
  },
  {
    id: 'amber',
    label: 'Vàng cam',
    dotClass: 'bg-fc-pending',
    pillClass: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
  },
  {
    id: 'violet',
    label: 'Tím',
    dotClass: 'bg-fc-primary',
    pillClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
  },
];

export function getClassColorOption(color?: string | null) {
  return (
    CLASS_COLOR_OPTIONS.find((c) => c.id === color) ?? CLASS_COLOR_OPTIONS[0]
  );
}
