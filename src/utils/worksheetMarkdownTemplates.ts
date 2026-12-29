import {
  READING_ACTIVITY_TYPE_LABELS,
  isManualReadingGradingMode,
  type ReadingActivityType,
} from '../types/reading';
import type {
  ParsedReadingActivityDraft,
  ParsedReadingBookDraft,
} from './readingBulkParser';

export interface WorksheetMarkdownTemplate {
  id: string;
  type: ReadingActivityType;
  label: string;
  shortDesc: string;
  snippet: string;
}

export const WORKSHEET_MARKDOWN_TEMPLATES: readonly WorksheetMarkdownTemplate[] = [
  {
    id: 'tpl-true-false',
    type: 'true_false',
    label: 'True / False',
    shortDesc: 'Đúng/Sai kèm (T)/(F) hoặc (Đúng)/(Sai)',
    snippet: `## Exercise 1
[type: true_false]

1. Money is important. (T)
2. Money grows on trees. (F)`,
  },
  {
    id: 'tpl-true-false-correction',
    type: 'true_false',
    label: 'True / False & Correction',
    shortDesc: 'Chọn False phải viết lại câu đúng ngay bên dưới',
    snippet: `## True / False & Correction
[type: true_false_correction]
Correct the false statements.

1. A week has seven days. (T)
2. A year has ten months. (F)`,
  },
  {
    id: 'tpl-mcq',
    type: 'multiple_choice',
    label: 'Trắc nghiệm',
    shortDesc: 'A/B/C/D kèm Answer: A',
    snippet: `## Exercise 2
[type: multiple_choice]

1. Where do you save money?
A. Bank
B. Cinema
C. Park
Answer: A`,
  },
  {
    id: 'tpl-fill-blank',
    type: 'fill_word_bank',
    label: 'Điền từ',
    shortDesc: 'Hộp từ + câu khuyết chỗ ____',
    snippet: `## Exercise 3
[type: fill_word_bank]
Word bank: save, budget, income

1. I always ____ 20% of my salary. | save
2. A clear ____ helps you control spending. | budget`,
  },
  {
    id: 'tpl-matching',
    type: 'matching',
    label: 'Nối cặp',
    shortDesc: 'Cặp trái | phải rõ ràng',
    snippet: `## Exercise 4
[type: matching]

1. savings | money kept for the future
2. expense | money spent on something
3. salary | monthly payment for work`,
  },
  {
    id: 'tpl-ordering',
    type: 'ordering',
    label: 'Sắp xếp',
    shortDesc: 'Các bước + Order: b, a, c',
    snippet: `## Exercise 5
[type: ordering]

a. Compare prices at two stores.
b. Make a shopping list.
c. Pay at the counter.
Order: b, a, c`,
  },
  {
    id: 'tpl-multi-select',
    type: 'multi_select',
    label: 'Chọn nhiều',
    shortDesc: 'Đánh dấu đáp án đúng bằng [x]',
    snippet: `## Exercise 6
[type: multi_select]

1. Track your daily spending. [x]
2. Buy everything on impulse.
3. Set a monthly savings goal. [x]`,
  },
  {
    id: 'tpl-short-answer',
    type: 'short_answer',
    label: 'Tự luận ngắn',
    shortDesc: 'Câu hỏi mở giáo viên chấm',
    snippet: `## Exercise 7
[type: short_answer]

1. What is one habit that helps you save money?
2. Would you prefer to save or invest? Why?`,
  },
] as const;

export interface ParsedActivityDiagnostic {
  tempId: string;
  sectionTitle: string;
  activityTitle: string;
  activityType: ReadingActivityType;
  typeLabel: string;
  isManual: boolean;
  questionCount: number;
  answerCount: number;
  missingAnswerCount: number;
  warnings: string[];
}

export interface ParsedDraftDiagnostics {
  totalSections: number;
  totalActivities: number;
  totalQuestions: number;
  totalAnswers: number;
  totalMissingAnswers: number;
  activities: ParsedActivityDiagnostic[];
}

function countDraftQuestions(act: ParsedReadingActivityDraft): number {
  const p = act.payload as Record<string, unknown> | null;
  if (!p) return 0;
  if (Array.isArray(p.items)) return p.items.length;
  if (Array.isArray(p.questions)) return p.questions.length;
  if (Array.isArray(p.left_items)) return p.left_items.length;
  if (Array.isArray(p.blank_ids)) return p.blank_ids.length;
  return 1;
}

function countDraftAnswers(act: ParsedReadingActivityDraft): number {
  const key = act.answer_key;
  if (Array.isArray(key)) return key.length;
  if (key && typeof key === 'object') return Object.keys(key).length;
  return 0;
}

export function buildParsedDraftDiagnostics(
  draft: ParsedReadingBookDraft
): ParsedDraftDiagnostics {
  const activities: ParsedActivityDiagnostic[] = [];
  let totalQuestions = 0;
  let totalAnswers = 0;
  let totalMissingAnswers = 0;

  for (const sec of draft.sections) {
    for (const act of sec.activities) {
      const isManual =
        isManualReadingGradingMode(act.grading_mode) ||
        act.grading_mode === 'opinion_only' ||
        act.activity_type === 'short_answer' ||
        act.activity_type === 'writing_project';
      const questionCount = countDraftQuestions(act);
      const answerCount = countDraftAnswers(act);
      const missingAnswerCount = isManual
        ? 0
        : act.activity_type === 'multi_select'
          ? answerCount === 0
            ? 1
            : 0
          : Math.max(0, questionCount - answerCount);

      totalQuestions += questionCount;
      totalAnswers += answerCount;
      totalMissingAnswers += missingAnswerCount;

      activities.push({
        tempId: act.tempId,
        sectionTitle: sec.title,
        activityTitle: act.title || sec.title,
        activityType: act.activity_type,
        typeLabel:
          READING_ACTIVITY_TYPE_LABELS[act.activity_type]?.replace(/\s*\([^)]*\)$/, '') ??
          act.activity_type,
        isManual,
        questionCount,
        answerCount,
        missingAnswerCount,
        warnings: [...(act.warnings ?? [])],
      });
    }
  }

  return {
    totalSections: draft.sections.length,
    totalActivities: activities.length,
    totalQuestions,
    totalAnswers,
    totalMissingAnswers,
    activities,
  };
}
