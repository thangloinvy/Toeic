export type QuestionFormat =
  | 'mcq_single'
  | 'mcq_multi'
  | 'tfng_ynng'
  | 'gap_fill'
  | 'matching'
  | 'short_answer'
  | 'thpt_leaflet_cloze'
  | 'thpt_arrangement'
  | 'thpt_clause_cloze'
  | 'thpt_reading_comp';

export type QuestionSkillSection = 'listening' | 'reading' | 'mixed';

export type ScoreScaleType = 'toeic_raw' | 'toeic_scaled' | 'ielts_band' | 'scale_10';

export interface SectionBreakdownItem {
  correct: number;
  total: number;
}

export interface WordLimitValidationResult {
  wordCount: number;
  numberCount: number;
  maxWords: number | null;
  maxNumbers: number | null;
  isExceeded: boolean;
  message: string | null;
}

export const WORD_LIMIT_RULES = [
  'ONE WORD ONLY',
  'ONE WORD AND/OR A NUMBER',
  'NO MORE THAN TWO WORDS',
  'NO MORE THAN TWO WORDS AND/OR A NUMBER',
  'NO MORE THAN THREE WORDS',
  'NO MORE THAN THREE WORDS AND/OR A NUMBER',
] as const;

export const QUESTION_FORMAT_META: Record<
  QuestionFormat,
  {
    id: QuestionFormat;
    label: string;
    shortLabel: string;
    trackHint: 'toeic' | 'ielts' | 'thptqg';
    badgeClass: string;
  }
> = {
  mcq_single: {
    id: 'mcq_single',
    label: 'Trắc nghiệm 1 đáp án (A/B/C/D)',
    shortLabel: 'Trắc nghiệm',
    trackHint: 'toeic',
    badgeClass: 'bg-fc-workspace text-fc-text border-fc-divider',
  },
  mcq_multi: {
    id: 'mcq_multi',
    label: 'IELTS · Chọn nhiều đáp án (TWO / THREE letters)',
    shortLabel: 'Choose 2–3',
    trackHint: 'ielts',
    badgeClass: 'bg-fc-error-bg text-fc-error border-fc-error/30',
  },
  tfng_ynng: {
    id: 'tfng_ynng',
    label: 'IELTS · TRUE/FALSE/NOT GIVEN hoặc YES/NO/NOT GIVEN',
    shortLabel: 'TFNG / YNNG',
    trackHint: 'ielts',
    badgeClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
  },
  gap_fill: {
    id: 'gap_fill',
    label: 'IELTS · Điền từ vào chỗ trống (Note/Summary/Table)',
    shortLabel: 'Gap-fill',
    trackHint: 'ielts',
    badgeClass: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
  },
  matching: {
    id: 'matching',
    label: 'IELTS · Matching Headings / Features / Endings',
    shortLabel: 'Matching',
    trackHint: 'ielts',
    badgeClass: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
  },
  short_answer: {
    id: 'short_answer',
    label: 'IELTS · Trả lời ngắn (Short Answer)',
    shortLabel: 'Short Answer',
    trackHint: 'ielts',
    badgeClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
  },
  thpt_leaflet_cloze: {
    id: 'thpt_leaflet_cloze',
    label: 'THPT QG · Đọc điền Tờ rơi / Thông báo (6 câu)',
    shortLabel: 'Tờ rơi / Thông báo',
    trackHint: 'thptqg',
    badgeClass: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
  },
  thpt_arrangement: {
    id: 'thpt_arrangement',
    label: 'THPT QG · Sắp xếp hội thoại / thư / đoạn văn (a-e)',
    shortLabel: 'Sắp xếp a–e',
    trackHint: 'thptqg',
    badgeClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
  },
  thpt_clause_cloze: {
    id: 'thpt_clause_cloze',
    label: 'THPT QG · Đọc điền mệnh đề / câu dài (5 câu)',
    shortLabel: 'Điền mệnh đề',
    trackHint: 'thptqg',
    badgeClass: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
  },
  thpt_reading_comp: {
    id: 'thpt_reading_comp',
    label: 'THPT QG · Đọc hiểu 8–10 câu (có chèn câu [I]-[IV])',
    shortLabel: 'Đọc hiểu [I]–[IV]',
    trackHint: 'thptqg',
    badgeClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
  },
};
