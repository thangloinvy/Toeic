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
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    dotClass: 'bg-blue-600',
  },
  ielts: {
    id: 'ielts',
    label: 'IELTS',
    shortLabel: 'IELTS',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    dotClass: 'bg-rose-600',
  },
  thptqg: {
    id: 'thptqg',
    label: 'THPT QG',
    shortLabel: 'THPT QG',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-600',
  },
  communication: {
    id: 'communication',
    label: 'Giao tiếp',
    shortLabel: 'Giao tiếp',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  speed_reading: {
    id: 'speed_reading',
    label: 'Đọc nhanh',
    shortLabel: 'Đọc nhanh',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    dotClass: 'bg-violet-600',
  },
  general: {
    id: 'general',
    label: 'Tổng hợp',
    shortLabel: 'Tổng hợp',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-500',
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
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  submitted_pending: {
    id: 'submitted_pending',
    label: 'Chờ chấm',
    shortLabel: 'Chờ chấm',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  needs_redo: {
    id: 'needs_redo',
    label: 'Cần sửa / Làm lại (Redo)',
    shortLabel: 'Cần sửa (Redo)',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
  },
  completed: {
    id: 'completed',
    label: 'Hoàn thành',
    shortLabel: 'Hoàn thành',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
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
    dotClass: 'bg-indigo-600',
    pillClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  {
    id: 'blue',
    label: 'Xanh dương',
    dotClass: 'bg-blue-600',
    pillClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  {
    id: 'emerald',
    label: 'Xanh lá',
    dotClass: 'bg-emerald-600',
    pillClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    id: 'rose',
    label: 'Hồng đậm',
    dotClass: 'bg-rose-600',
    pillClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  {
    id: 'amber',
    label: 'Vàng cam',
    dotClass: 'bg-amber-500',
    pillClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  {
    id: 'violet',
    label: 'Tím',
    dotClass: 'bg-violet-600',
    pillClass: 'bg-violet-50 text-violet-800 border-violet-200',
  },
];

export function getClassColorOption(color?: string | null) {
  return (
    CLASS_COLOR_OPTIONS.find((c) => c.id === color) ?? CLASS_COLOR_OPTIONS[0]
  );
}
