import type {
  FillWordBankPayload,
  MatchingPayload,
  InlineChoicePayload,
  MultipleChoicePayload,
  MultiSelectPayload,
  OrderingPayload,
  TrueFalsePayload,
  ReadingActivityRecord,
  ShortAnswerPayload,
} from '../types/reading';

export interface LabeledEvidenceMark {
  id: string;
  quote: string;
  questionLabel: string;
  color?: 'yellow' | 'green';
}

export interface EvidenceColorStyle {
  markClass: string;
  badgeClass: string;
  chipClass: string;
}

const QUESTION_PALETTE: readonly EvidenceColorStyle[] = [
  {
    markClass: 'bg-amber-200/90 text-slate-950 rounded px-1 py-0.5',
    badgeClass: 'bg-amber-600 text-white',
    chipClass: 'bg-amber-50 border-amber-300 text-amber-950',
  },
  {
    markClass: 'bg-emerald-200/90 text-slate-950 rounded px-1 py-0.5',
    badgeClass: 'bg-emerald-600 text-white',
    chipClass: 'bg-emerald-50 border-emerald-300 text-emerald-950',
  },
  {
    markClass: 'bg-sky-200/90 text-slate-950 rounded px-1 py-0.5',
    badgeClass: 'bg-sky-600 text-white',
    chipClass: 'bg-sky-50 border-sky-300 text-sky-950',
  },
  {
    markClass: 'bg-violet-200/90 text-slate-950 rounded px-1 py-0.5',
    badgeClass: 'bg-violet-600 text-white',
    chipClass: 'bg-violet-50 border-violet-300 text-violet-950',
  },
  {
    markClass: 'bg-rose-200/90 text-slate-950 rounded px-1 py-0.5',
    badgeClass: 'bg-rose-600 text-white',
    chipClass: 'bg-rose-50 border-rose-300 text-rose-950',
  },
];

function getEvidenceQuestionIds(act: ReadingActivityRecord): Array<string | undefined> {
  switch (act.activity_type) {
    case 'multiple_choice':
    case 'true_false':
    case 'multi_select':
    case 'ordering':
    case 'inline_choice':
      return (act.payload as MultipleChoicePayload | TrueFalsePayload | MultiSelectPayload | OrderingPayload | InlineChoicePayload)?.items?.map(item => item?.id) ?? [];
    case 'matching':
      return (act.payload as MatchingPayload)?.left_items?.map(item => item?.id) ?? [];
    case 'fill_word_bank': {
      const fb = act.payload as FillWordBankPayload;
      return fb?.variant === 'cloze_passage'
        ? fb?.blank_ids ?? []
        : fb?.items?.map(item => item?.id) ?? [];
    }
    case 'short_answer':
      return (act.payload as ShortAnswerPayload)?.questions?.map(item => item?.id) ?? [];
    default:
      return [];
  }
}

/**
 * Worksheet titles can explicitly name an exercise (B, B. Read…, B — Read…).
 * For untitled/ambiguous groups keep legacy labels rather than guess a letter.
 */
function worksheetLabels(
  title: string | null | undefined,
  ids: readonly (string | undefined)[]
): string[] | undefined {
  // Plain spaces are only accepted before a capitalized instruction, not "A life of habits".
  const match = title?.trim().match(/^([A-Z])([1-9]\d*)?(?:$|\s*[.:)·•–—-]|\s+(?=[A-Z]))/);
  if (!match || !ids.length) return undefined;
  const [, letter, explicitNumber] = match;
  if (explicitNumber) return ids.length === 1 ? [letter + explicitNumber] : undefined;

  const numberPattern = new RegExp('^(?:' + letter + '\\s*)?([1-9]\\d*)$', 'i');
  const numbers = ids.map(id => String(id ?? '').trim().match(numberPattern)?.[1]);
  const useOriginalNumbers = numbers.every(Boolean) && new Set(numbers).size === ids.length;
  return ids.map((_, pos) => letter + (useOriginalNumbers ? numbers[pos] : pos + 1));
}

export function extractQuestionLabelsFromActivities(
  activities: readonly ReadingActivityRecord[],
  isWorksheet = false
): string[] {
  const multiActivity = activities.length > 1;
  const idsByAct = activities.map(getEvidenceQuestionIds);
  const candidates = isWorksheet ? activities.map((act, idx) => worksheetLabels(act.title, idsByAct[idx])) : [];
  const frequency = new Map<string, number>();
  for (const group of candidates) {
    for (const label of group ?? []) frequency.set(label, (frequency.get(label) ?? 0) + 1);
  }

  return activities.flatMap((_, idx) => {
    const labels = candidates[idx];
    if (labels?.every(label => frequency.get(label) === 1)) return labels;
    const prefix = multiActivity ? 'HĐ' + (idx + 1) + ' · ' : '';
    const ids = idsByAct[idx];
    if (!ids.length) return multiActivity ? ['HĐ' + (idx + 1)] : [];
    return ids.map((_, pos) => prefix + 'Câu ' + (pos + 1));
  });
}

/**
 * Trả về bảng màu phân biệt theo số thứ tự câu (hoặc màu Vàng/Xanh nếu có chọn tay).
 */
export function getEvidenceColorClasses(
  questionLabel: string,
  explicitColor?: 'yellow' | 'green'
): EvidenceColorStyle {
  if (explicitColor === 'yellow') return QUESTION_PALETTE[0];
  if (explicitColor === 'green') return QUESTION_PALETTE[1];

  const nums = questionLabel.match(/\d+/g);
  const lastNum = nums ? Number(nums[nums.length - 1]) : 1;
  const idx =
    Number.isFinite(lastNum) && lastNum > 0
      ? (lastNum - 1) % QUESTION_PALETTE.length
      : 0;
  return QUESTION_PALETTE[idx];
}

/**
 * Tách đoạn text thành các mảnh có/không được tô sáng bằng chứng kèm nhãn câu hỏi.
 * Ưu tiên khớp trích dẫn dài trước để tránh trích dẫn ngắn đè lên trích dẫn dài hơn.
 */
export function splitTextWithLabeledMarks(
  text: string,
  marks: readonly LabeledEvidenceMark[]
): Array<{ text: string; mark?: LabeledEvidenceMark }> {
  if (!text || marks.length === 0) {
    return text ? [{ text }] : [];
  }

  const orderedMarks = [...marks]
    .filter((m) => m.quote.trim().length >= 2)
    .sort((a, b) => b.quote.length - a.quote.length);

  let segments: Array<{ text: string; mark?: LabeledEvidenceMark }> = [{ text }];

  for (const m of orderedMarks) {
    const cleanQuote = m.quote.trim().replace(/\s+/g, ' ');
    if (cleanQuote.length < 2) continue;
    const needle = cleanQuote.toLowerCase();
    const next: typeof segments = [];

    for (const seg of segments) {
      if (seg.mark) {
        next.push(seg);
        continue;
      }
      const idx = seg.text.toLowerCase().indexOf(needle);
      if (idx === -1) {
        next.push(seg);
        continue;
      }
      if (idx > 0) {
        next.push({ text: seg.text.slice(0, idx) });
      }
      next.push({
        text: seg.text.slice(idx, idx + cleanQuote.length),
        mark: m,
      });
      if (idx + cleanQuote.length < seg.text.length) {
        next.push({ text: seg.text.slice(idx + cleanQuote.length) });
      }
    }

    segments = next;
  }

  return segments;
}
