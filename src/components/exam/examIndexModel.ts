import type { StudentQuestionPayload } from '../../types';
import type { AssignmentTrack } from '../../types/classTrack';
import { extractQuestionNumber } from '../../utils/questionGrouping';

export type ExamIndexFilter = 'all' | 'unanswered' | 'flagged';

export type ExamPartSectionKind = 'listening' | 'reading' | 'general';

export interface ExamIndexItem {
  index: number;
  question: StudentQuestionPayload;
  number: number;
  part: number;
  done: boolean;
  flagged: boolean;
  current: boolean;
}

export interface ExamPartGroup {
  part: number;
  label: string;
  shortLabel: string;
  sectionKind: ExamPartSectionKind;
  items: ExamIndexItem[];
  totalCount: number;
  answeredCount: number;
  unansweredCount: number;
  flaggedCount: number;
}

export interface ExamIndexSummary {
  allItems: ExamIndexItem[];
  filteredItems: ExamIndexItem[];
  partGroups: ExamPartGroup[];
  filteredPartGroups: ExamPartGroup[];
  counts: {
    total: number;
    answered: number;
    unanswered: number;
    flagged: number;
  };
}

const TOEIC_PART_META: Record<
  number,
  { label: string; shortLabel: string; sectionKind: ExamPartSectionKind }
> = {
  1: { label: 'Part 1 · Mô tả tranh', shortLabel: 'Part 1', sectionKind: 'listening' },
  2: { label: 'Part 2 · Hỏi – Đáp', shortLabel: 'Part 2', sectionKind: 'listening' },
  3: { label: 'Part 3 · Hội thoại', shortLabel: 'Part 3', sectionKind: 'listening' },
  4: { label: 'Part 4 · Bài nói', shortLabel: 'Part 4', sectionKind: 'listening' },
  5: { label: 'Part 5 · Hoàn thành câu', shortLabel: 'Part 5', sectionKind: 'reading' },
  6: { label: 'Part 6 · Hoàn thành đoạn văn', shortLabel: 'Part 6', sectionKind: 'reading' },
  7: { label: 'Part 7 · Đọc hiểu', shortLabel: 'Part 7', sectionKind: 'reading' },
};

export function formatExamPartLabel(
  part: number,
  track?: AssignmentTrack
): { label: string; shortLabel: string; sectionKind: ExamPartSectionKind } {
  if (!track || track === 'toeic') {
    const meta = TOEIC_PART_META[part];
    if (meta) return meta;
  }
  return {
    label: `Part ${part}`,
    shortLabel: `Part ${part}`,
    sectionKind: 'general',
  };
}

function matchesFilter(item: ExamIndexItem, filter: ExamIndexFilter): boolean {
  if (filter === 'unanswered') return !item.done;
  if (filter === 'flagged') return item.flagged;
  return true;
}

export function buildExamIndexSummary(
  questions: StudentQuestionPayload[],
  options: {
    current: number;
    flags: Record<string, boolean>;
    isDone: (question: StudentQuestionPayload) => boolean;
    filter: ExamIndexFilter;
    track?: AssignmentTrack;
  }
): ExamIndexSummary {
  const { current, flags, isDone, filter, track } = options;

  const allItems: ExamIndexItem[] = questions.map((question, index) => ({
    index,
    question,
    number: extractQuestionNumber(question, index + 1),
    part: question.part,
    done: isDone(question),
    flagged: Boolean(flags[question.id]),
    current: index === current,
  }));

  const groupedMap = new Map<number, ExamIndexItem[]>();
  for (const item of allItems) {
    const list = groupedMap.get(item.part);
    if (list) list.push(item);
    else groupedMap.set(item.part, [item]);
  }

  const sortedParts = Array.from(groupedMap.keys()).sort((a, b) => a - b);
  const partGroups: ExamPartGroup[] = sortedParts.map((part) => {
    const items = groupedMap.get(part) ?? [];
    const answeredCount = items.filter((item) => item.done).length;
    const flaggedCount = items.filter((item) => item.flagged).length;
    const meta = formatExamPartLabel(part, track);
    return {
      part,
      label: meta.label,
      shortLabel: meta.shortLabel,
      sectionKind: meta.sectionKind,
      items,
      totalCount: items.length,
      answeredCount,
      unansweredCount: items.length - answeredCount,
      flaggedCount,
    };
  });

  const filteredPartGroups: ExamPartGroup[] = partGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => matchesFilter(item, filter)),
    }))
    .filter((group) => group.items.length > 0);

  const filteredItems = allItems.filter((item) => matchesFilter(item, filter));
  const answered = allItems.filter((item) => item.done).length;
  const flagged = allItems.filter((item) => item.flagged).length;

  return {
    allItems,
    filteredItems,
    partGroups,
    filteredPartGroups,
    counts: {
      total: allItems.length,
      answered,
      unanswered: allItems.length - answered,
      flagged,
    },
  };
}
