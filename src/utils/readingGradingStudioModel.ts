import {
  isManualReadingGradingMode,
  type FillWordBankPayload,
  type InlineChoicePayload,
  type MatchingPayload,
  type MultipleChoicePayload,
  type MultiSelectPayload,
  type ReadingActivityRecord,
  type ReadingStudentActivityAnswer,
  type ReadingTeacherItemNotesMap,
  type TrueFalsePayload,
} from '../types/reading';
import type { UnifiedInboxItem } from './inboxClassifier';
import { evaluateReadingActivity } from './readingEngine';
import { getQuestionFeedback } from './readingFeedbackCodec';
import { normalizeMatchingAnswerMap, normalizeMatchingItems } from './matchingBoardHelper';

export type AutoReviewRowStatus = 'correct' | 'incorrect' | 'blank' | 'check';

export interface AutoReviewTableRow {
  id: string;
  numberLabel: string;
  prompt: string;
  speaker?: string | null;
  studentReason?: string | null;
  studentPick: string;
  expectedAnswer: string;
  status: AutoReviewRowStatus;
}

export interface AutoReviewSummary {
  hasKey: boolean;
  total: number;
  correctCount: number;
  incorrectCount: number;
  blankCount: number;
  checkCount: number;
  isPerfect: boolean;
  rows: AutoReviewTableRow[];
}

export interface ChapterPassageBlock {
  kind: 'paragraph' | 'heading' | 'image';
  text: string;
  imageUrl?: string;
  imageAlt?: string;
  matchCount: number;
}

export interface ErrorChipSummaryEntry {
  label: string;
  count: number;
}

/**
 * Formats the primary priority CTA label on the teacher Today screen.
 * When a reading submission is partially graded with a known next part (e.g. Exercise 3),
 * returns "Tiếp tục Exercise 3" instead of the generic "Chấm bài tiếp theo".
 */
export function formatPriorityReadingCta(item: Pick<UnifiedInboxItem, 'isPartial' | 'reviewState' | 'readingAudit'>): string {
  const rawPart = item.readingAudit?.ungradedPartTitles?.[0]?.trim();
  const nextPart = rawPart?.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (item.isPartial && nextPart) {
    return `Tiếp tục ${nextPart}`;
  }
  if (item.reviewState === 'needs_manual_grading') {
    return 'Chấm bài tiếp theo';
  }
  return 'Kiểm tra bài tiếp theo';
}

/**
 * Extracts readable auto-graded rows for the Teacher MCQ Review Table
 * (Câu · Học sinh chọn · Đáp án chuẩn · Kết quả) with filterable statuses.
 */
export function buildAutoActivityReviewSummary(
  activity: ReadingActivityRecord,
  value: ReadingStudentActivityAnswer | undefined,
  falseReasons?: Record<string, string>
): AutoReviewSummary {
  const evalRes = evaluateReadingActivity(activity, value);
  const rows: AutoReviewTableRow[] = [];
  const isManual = isManualReadingGradingMode(activity.grading_mode);

  const pushRow = (
    id: string,
    idx: number,
    prompt: string,
    studentPick: string,
    expectedAnswer: string,
    hasStudentVal: boolean,
    isCorrect: boolean,
    extra?: { speaker?: string | null; studentReason?: string | null }
  ) => {
    const status: AutoReviewRowStatus = !evalRes.hasKey || isManual
      ? 'check'
      : !hasStudentVal
        ? 'blank'
        : isCorrect
          ? 'correct'
          : 'incorrect';
    rows.push({
      id,
      numberLabel: String(idx + 1).padStart(2, '0'),
      prompt: prompt.trim(),
      speaker: extra?.speaker ?? null,
      studentReason: extra?.studentReason?.trim() || null,
      studentPick: hasStudentVal ? studentPick : 'Bỏ trống',
      expectedAnswer: expectedAnswer || '—',
      status,
    });
  };

  if (activity.activity_type === 'multi_select') {
    const p = activity.payload as MultiSelectPayload;
    const selectedSet = new Set(Array.isArray(value) ? value.map(String) : []);
    const keySet = new Set(Array.isArray(activity.answer_key) ? activity.answer_key.map(String) : []);
    p.items.forEach((item, idx) => {
      const checked = selectedSet.has(item.id);
      const isKey = keySet.has(item.id);
      const isCorrect = evalRes.hasKey ? checked === isKey : false;
      const hasVal = checked || (isKey && evalRes.hasKey);
      pushRow(
        item.id,
        idx,
        item.text,
        checked ? 'Đã chọn' : 'Không chọn',
        evalRes.hasKey ? (isKey ? 'Chọn' : 'Không chọn') : '—',
        selectedSet.size > 0 ? checked || !isKey : false,
        hasVal ? isCorrect : false
      );
    });
  } else if (activity.activity_type === 'true_false') {
    const p = activity.payload as TrueFalsePayload;
    const ansObj = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, string>;
    const keyObj = (activity.answer_key && typeof activity.answer_key === 'object' && !Array.isArray(activity.answer_key)
      ? activity.answer_key
      : {}) as Record<string, string>;
    (p.items ?? []).forEach((st, idx) => {
      const actual = String(ansObj[st.id] ?? '').trim();
      const expected = String(keyObj[st.id] ?? '').trim();
      const label = (v: string) =>
        v.toLowerCase() === 'true' ? 'Đúng (T)' : v.toLowerCase() === 'false' ? 'Sai (F)' : v || '—';
      pushRow(
        st.id,
        idx,
        st.text,
        label(actual),
        evalRes.hasKey ? label(expected) : '—',
        Boolean(actual),
        Boolean(evalRes.itemCorrectMap[st.id]),
        {
          speaker: st.speaker ?? null,
          studentReason: actual.toLowerCase() === 'false' ? falseReasons?.[st.id] ?? null : null,
        }
      );
    });
  } else if (activity.activity_type === 'multiple_choice') {
    const p = activity.payload as MultipleChoicePayload;
    const ansObj = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, string>;
    const keyObj = (activity.answer_key && typeof activity.answer_key === 'object' && !Array.isArray(activity.answer_key)
      ? activity.answer_key
      : {}) as Record<string, string>;
    (p.items ?? []).forEach((item, idx) => {
      const optMap = new Map(item.options.map((o) => [o.id, o.text]));
      const actualId = String(ansObj[item.id] ?? '').trim();
      const expectedId = String(keyObj[item.id] ?? '').trim();
      pushRow(
        item.id,
        idx,
        item.prompt,
        optMap.get(actualId) ?? actualId,
        evalRes.hasKey ? optMap.get(expectedId) ?? expectedId : '—',
        Boolean(actualId),
        Boolean(evalRes.itemCorrectMap[item.id])
      );
    });
  } else if (activity.activity_type === 'inline_choice') {
    const p = activity.payload as InlineChoicePayload;
    const ansObj = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, string>;
    const keyObj = (activity.answer_key && typeof activity.answer_key === 'object' && !Array.isArray(activity.answer_key)
      ? activity.answer_key
      : {}) as Record<string, string>;
    (p.items ?? []).forEach((item, idx) => {
      const actual = String(ansObj[item.id] ?? '').trim();
      const expected = String(keyObj[item.id] ?? '').trim();
      pushRow(
        item.id,
        idx,
        item.template.replace(/\{\{[^}]+\}\}/g, '___'),
        actual,
        evalRes.hasKey ? expected : '—',
        Boolean(actual),
        Boolean(evalRes.itemCorrectMap[item.id])
      );
    });
  } else if (activity.activity_type === 'fill_word_bank') {
    const p = activity.payload as FillWordBankPayload;
    const ansObj = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, string>;
    const keyObj = (activity.answer_key && typeof activity.answer_key === 'object' && !Array.isArray(activity.answer_key)
      ? activity.answer_key
      : {}) as Record<string, string>;
    const items = p.items ?? [];
    if (items.length > 0) {
      items.forEach((it, idx) => {
        const actual = String(ansObj[it.id] ?? '').trim();
        const expected = String(keyObj[it.id] ?? '').trim();
        pushRow(
          it.id,
          idx,
          it.text,
          actual,
          evalRes.hasKey ? expected : '—',
          Boolean(actual),
          Boolean(evalRes.itemCorrectMap[it.id])
        );
      });
    } else {
      const blankIds = p.blank_ids?.length
        ? p.blank_ids
        : Array.from(
            new Set([
              ...Object.keys(keyObj),
              ...Object.keys(ansObj),
            ])
          );
      blankIds.forEach((bid, idx) => {
        const actual = String(ansObj[bid] ?? '').trim();
        const expected = String(keyObj[bid] ?? '').trim();
        pushRow(
          bid,
          idx,
          `Ô trống ${idx + 1}`,
          actual,
          evalRes.hasKey ? expected : '—',
          Boolean(actual),
          Boolean(evalRes.itemCorrectMap[bid])
        );
      });
    }
  } else if (activity.activity_type === 'matching') {
    const p = activity.payload as MatchingPayload;
    const leftItems = normalizeMatchingItems(p.left_items ?? [], 'left');
    const rightItems = normalizeMatchingItems(p.right_items ?? [], 'right');
    const ansMap = normalizeMatchingAnswerMap(value, leftItems, rightItems);
    const keyMap = normalizeMatchingAnswerMap(activity.answer_key, leftItems, rightItems);
    const rightById = new Map(rightItems.map((r) => [r.id, r.text]));
    leftItems.forEach((leftItem, idx) => {
      const actualId = ansMap[leftItem.id] ?? '';
      const expectedId = keyMap[leftItem.id] ?? '';
      pushRow(
        leftItem.id,
        idx,
        leftItem.text,
        rightById.get(actualId) ?? actualId,
        evalRes.hasKey ? rightById.get(expectedId) ?? expectedId : '—',
        Boolean(actualId),
        Boolean(evalRes.itemCorrectMap[leftItem.id])
      );
    });
  }

  const correctCount = rows.filter((r) => r.status === 'correct').length;
  const incorrectCount = rows.filter((r) => r.status === 'incorrect').length;
  const blankCount = rows.filter((r) => r.status === 'blank').length;
  const checkCount = rows.filter((r) => r.status === 'check').length;
  const total = evalRes.total > 0 ? evalRes.total : rows.length;
  const effectiveCorrect = evalRes.total > 0 ? evalRes.score : correctCount;

  return {
    hasKey: evalRes.hasKey,
    total,
    correctCount: effectiveCorrect,
    incorrectCount,
    blankCount,
    checkCount,
    isPerfect:
      evalRes.hasKey &&
      !isManual &&
      total > 0 &&
      effectiveCorrect === total &&
      incorrectCount === 0 &&
      blankCount === 0,
    rows,
  };
}

/**
 * Splits chapter markdown into clean reading blocks (headings, paragraphs, intact images)
 * for the side-by-side "Đối chiếu sách" mode with optional keyword match counts.
 */
export function parseChapterBlocksForComparison(
  markdown: string | null | undefined,
  query = ''
): ChapterPassageBlock[] {
  const source = String(markdown ?? '').replace(/\r\n?/g, '\n').trim();
  if (!source) return [];

  const q = query.trim().toLocaleLowerCase('vi');
  const countMatches = (text: string): number => {
    if (!q) return 0;
    const hay = text.toLocaleLowerCase('vi');
    let count = 0;
    let pos = 0;
    while (true) {
      const idx = hay.indexOf(q, pos);
      if (idx === -1) break;
      count += 1;
      pos = idx + Math.max(1, q.length);
    }
    return count;
  };

  const blocks: ChapterPassageBlock[] = [];
  const rawChunks = source.split(/\n{2,}/);
  for (const chunk of rawChunks) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;

    const imgMatch = /^!\[([^\]]*)\]\(\s*<?([^\s)>"]+)>?(?:\s+"[^"]*")?\s*\)$/.exec(trimmed);
    if (imgMatch?.[2]) {
      blocks.push({
        kind: 'image',
        text: '',
        imageAlt: imgMatch[1].trim() || 'Minh họa chương sách',
        imageUrl: imgMatch[2],
        matchCount: 0,
      });
      continue;
    }

    if (/^#{1,3}\s+/.test(trimmed)) {
      const clean = trimmed.replace(/^#{1,3}\s+/, '').trim();
      blocks.push({
        kind: 'heading',
        text: clean,
        matchCount: countMatches(clean),
      });
      continue;
    }

    // Extract inline images cleanly onto their own blocks so aspect ratios remain intact
    const parts = trimmed.split(/(!\[[^\]]*\]\(\s*<?[^\s)>"]+>?(?:\s+"[^"]*")?\s*\))/g);
    for (const part of parts) {
      const pTrim = part.trim();
      if (!pTrim) continue;
      const inlineImg = /^!\[([^\]]*)\]\(\s*<?([^\s)>"]+)>?(?:\s+"[^"]*")?\s*\)$/.exec(pTrim);
      if (inlineImg?.[2]) {
        blocks.push({
          kind: 'image',
          text: '',
          imageAlt: inlineImg[1].trim() || 'Minh họa chương sách',
          imageUrl: inlineImg[2],
          matchCount: 0,
        });
      } else {
        const clean = pTrim
          .replace(/\*\*([^*\n]+)\*\*/g, '$1')
          .replace(/(?<!\*)\*([^*\n]+)\*/g, '$1')
          .trim();
        blocks.push({
          kind: 'paragraph',
          text: clean,
          matchCount: countMatches(clean),
        });
      }
    }
  }
  return blocks;
}

/**
 * Aggregates error chip tags applied by the teacher across a reading submission
 * so Deep Feedback mode can show a clean error breakdown summary.
 */
export function buildReadingErrorChipSummary(
  itemNotes: ReadingTeacherItemNotesMap,
  targets: ReadonlyArray<{ activityId: string; itemKey: string; itemIdx: number }>
): ErrorChipSummaryEntry[] {
  const counts = new Map<string, number>();
  for (const t of targets) {
    const fb = getQuestionFeedback(itemNotes, t.activityId, t.itemKey, t.itemIdx);
    for (const chip of fb?.error_chips ?? []) {
      counts.set(chip, (counts.get(chip) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'vi'));
}
