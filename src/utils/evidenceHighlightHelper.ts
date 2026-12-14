import type {
  FillWordBankPayload,
  InlineChoicePayload,
  MatchingPayload,
  MultiSelectPayload,
  MultipleChoicePayload,
  OrderingPayload,
  ReadingActivityRecord,
  ShortAnswerPayload,
  TrueFalsePayload,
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

/**
 * Lấy danh sách nhãn câu hỏi (`Câu 1`, `Câu 2`...) từ các hoạt động của 1 mục đọc hiểu
 * để học sinh gắn đúng nhãn câu hỏi khi tô sáng bằng chứng.
 */
export function extractQuestionLabelsFromActivities(
  activities: readonly ReadingActivityRecord[]
): string[] {
  const multiActivity = activities.length > 1;
  const labels: string[] = [];

  activities.forEach((act, actIdx) => {
    const prefix = multiActivity ? `HĐ${actIdx + 1} · ` : '';
    let count = 0;

    switch (act.activity_type) {
      case 'multiple_choice':
        count = (act.payload as MultipleChoicePayload)?.items?.length ?? 0;
        break;
      case 'true_false':
        count = (act.payload as TrueFalsePayload)?.items?.length ?? 0;
        break;
      case 'multi_select':
        count = (act.payload as MultiSelectPayload)?.items?.length ?? 0;
        break;
      case 'matching':
        count = (act.payload as MatchingPayload)?.left_items?.length ?? 0;
        break;
      case 'ordering':
        count = (act.payload as OrderingPayload)?.items?.length ?? 0;
        break;
      case 'inline_choice':
        count = (act.payload as InlineChoicePayload)?.items?.length ?? 0;
        break;
      case 'fill_word_bank': {
        const fb = act.payload as FillWordBankPayload;
        count =
          fb?.variant === 'cloze_passage'
            ? fb?.blank_ids?.length ?? 0
            : fb?.items?.length ?? 0;
        break;
      }
      case 'short_answer':
        count = (act.payload as ShortAnswerPayload)?.questions?.length ?? 0;
        break;
      default:
        count = 0;
    }

    if (count === 0) {
      if (multiActivity) {
        labels.push(`HĐ${actIdx + 1}`);
      }
      return;
    }

    for (let i = 1; i <= count; i += 1) {
      labels.push(`${prefix}Câu ${i}`);
    }
  });

  return labels;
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
