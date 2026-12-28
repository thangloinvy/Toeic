export type LibraryTagCategory = 'topic' | 'level' | 'skill' | 'format' | 'custom';

export type ContentSourceKind = 'assignment' | 'worksheet' | 'reading_book' | 'video_worksheet';

export type DistributionStatus = 'draft' | 'published' | 'archived';

export interface ExamDeliveryRules {
  maxAttempts: number;
  timeLimitMinutes: number;
  allowPause: boolean;
  answerRevealPolicy: 'after_submit' | 'after_due' | 'manual';
  allowLateSubmit: boolean;
  autoCloseAtDue: boolean;
}

export interface ContentDistributionRecord {
  exam_rules?: ExamDeliveryRules | null;
  id: string;
  teacher_id: string;
  source_kind: ContentSourceKind;
  source_id: string;
  target_class_ids: string[];
  assigned_student_ids: string[];
  excluded_student_ids?: string[];
  label: string;
  publish_at?: string | null;
  due_at: string | null;
  status: DistributionStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContentDistributionInput {
  exam_rules?: ExamDeliveryRules | null;
  id?: string;
  source_kind: ContentSourceKind;
  source_id: string;
  target_class_ids: string[];
  assigned_student_ids: string[];
  excluded_student_ids?: string[];
  label: string;
  publish_at?: string | null;
  due_at?: string | null;
  status: DistributionStatus;
  notes?: string | null;
}

export interface ParsedLibraryTag {
  raw: string;
  category: LibraryTagCategory;
  value: string;
  label: string;
}

export const TAG_CATEGORY_ORDER: readonly LibraryTagCategory[] = [
  'skill',
  'level',
  'format',
  'topic',
  'custom',
] as const;

export const TAG_CATEGORY_META: Record<
  LibraryTagCategory,
  {
    label: string;
    shortLabel: string;
    placeholder: string;
    presets: readonly string[];
  }
> = {
  skill: {
    label: 'Kỹ năng',
    shortLabel: 'Kỹ năng',
    placeholder: 'VD: Listening, Reading...',
    presets: ['Listening', 'Reading', 'Writing', 'Speaking', 'Grammar', 'Vocabulary'],
  },
  level: {
    label: 'Trình độ / Level',
    shortLabel: 'Level',
    placeholder: 'VD: B1, TOEIC 600...',
    presets: [
      'A1',
      'A2',
      'B1',
      'B2',
      'C1',
      'TOEIC 450',
      'TOEIC 600',
      'TOEIC 750+',
      'IELTS 5.5',
      'IELTS 6.5+',
    ],
  },
  format: {
    label: 'Dạng bài',
    shortLabel: 'Dạng bài',
    placeholder: 'VD: True/False, MCQ...',
    presets: [
      'True/False',
      'Multiple Choice',
      'Fill in the Blank',
      'Matching',
      'Short Answer',
      'Ordering',
      'Dictation',
      'Essay / Email',
    ],
  },
  topic: {
    label: 'Chủ đề',
    shortLabel: 'Chủ đề',
    placeholder: 'VD: Travel, Office...',
    presets: [
      'Daily Life',
      'Travel',
      'Office & Business',
      'Health',
      'Technology',
      'Environment',
      'Education',
      'Shopping',
      'Finance',
      'Culture',
    ],
  },
  custom: {
    label: 'Thẻ tùy chỉnh',
    shortLabel: 'Khác',
    placeholder: 'Gõ tag tự do rồi nhấn Enter...',
    presets: ['Ôn tập', 'Kiểm tra nhanh', 'Bài về nhà', 'Trọng tâm'],
  },
};

export const CONTENT_SOURCE_KIND_META: Record<
  ContentSourceKind,
  { label: string; shortLabel: string }
> = {
  assignment: { label: 'Đề thi / CBT', shortLabel: 'Đề CBT' },
  worksheet: { label: 'Phiếu bài tập', shortLabel: 'Phiếu' },
  reading_book: { label: 'Đọc mở rộng', shortLabel: 'Sách đọc' },
  video_worksheet: { label: 'Phiếu video', shortLabel: 'Video' },
};

export const DISTRIBUTION_STATUS_META: Record<
  DistributionStatus,
  { label: string; tone: 'success' | 'pending' | 'muted' }
> = {
  published: { label: 'Đang giao', tone: 'success' },
  draft: { label: 'Bản nháp', tone: 'pending' },
  archived: { label: 'Lưu trữ', tone: 'muted' },
};
