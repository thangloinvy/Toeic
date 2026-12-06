import type {
  AnswerOption,
  QuestionFormat,
  ShuffledOptionEntry,
  ShuffledQuestionOptionMap,
  ToeicPart,
} from '../types';
import { getChoicesForPart } from '../types';

/**
 * Cắt sạch mọi tiền tố nhãn chữ cái cũ như `(A) `, `[A] `, `A. `, `A) `, `A: `, `A - `, `（A） `
 * trước khi xáo trộn để không bao giờ hiển thị kiểu `A. (C) Free shipping`.
 * Lưu ý: KHÔNG cắt các từ tiếng Anh bắt đầu bằng "A " như "A construction firm".
 */
export function stripOldOptionPrefix(raw: string | null | undefined): string {
  let clean = String(raw ?? '').trim();
  if (!clean) return '';

  const prefixPatterns: RegExp[] = [
    /^[(\[（]\s*[A-Da-d]\s*[)\]）]\s*[:.\-–—]?\s*/,
    /^[A-Da-d]\s*[)\]）.:]\s+/,
    /^[A-Da-d]\s*[-–—]\s+/,
    /^[A-Da-d]\.(?=\S)/,
  ];

  // Lặp tối đa 3 vòng để lột sạch trường hợp bọc kép kiểu "A. (C) ..."
  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false;
    for (const re of prefixPatterns) {
      if (re.test(clean)) {
        const next = clean.replace(re, '').trim();
        if (next && next !== clean) {
          clean = next;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  return clean;
}

const POSITION_DEPENDENT_OPTION_PATTERNS: RegExp[] = [
  /\bboth\s+\(?[a-d]\)?\s+and\s+\(?[a-d]\)?\b/i,
  /\bneither\s+\(?[a-d]\)?\s+nor\s+\(?[a-d]\)?\b/i,
  /^\s*\(?[a-d]\)?\s+and\s+\(?[a-d]\)?\s*$/i,
  /\ball\s+of\s+the\s+above\b/i,
  /\bnone\s+of\s+the\s+above\b/i,
  /\bcả\s+(?:hai|ba|bốn|tất\s*cả)\s+(?:phương\s*án|đáp\s*án|ý)?\s*(?:trên|a\s*(?:và|&)\s*b)/i,
  /\btất\s+cả\s+(?:các\s+)?(?:phương\s*án|đáp\s*án|ý)\s+trên\b/i,
  /\bkhông\s+có\s+(?:phương\s*án|đáp\s*án)\s+nào\s+(?:ở\s+)?trên\b/i,
];

const NON_SHUFFLE_FORMATS = new Set<QuestionFormat>([
  'tfng_ynng',
  'gap_fill',
  'short_answer',
  'mcq_multi',
  'matching',
]);

export function canShuffleQuestion(input: {
  part: ToeicPart;
  questionFormat?: QuestionFormat;
  questionText?: string | null;
  options?: Record<string, string> | null;
}): { canShuffle: boolean; reason: string | null } {
  const { part, questionFormat, questionText, options } = input;

  if (part === 1 || part === 2) {
    return {
      canShuffle: false,
      reason: `Listening Part ${part} đọc trực tiếp nhãn (A), (B), (C) trong file âm thanh.`,
    };
  }

  if (questionFormat && NON_SHUFFLE_FORMATS.has(questionFormat)) {
    return {
      canShuffle: false,
      reason: 'Dạng câu điền từ / nối thông tin không sử dụng xáo trộn A-B-C-D.',
    };
  }

  const rawValues = Object.values(options ?? {})
    .map((v) => stripOldOptionPrefix(v))
    .filter(Boolean);

  if (rawValues.length < 2) {
    return {
      canShuffle: false,
      reason: 'Không đủ phương án có nội dung để xáo trộn.',
    };
  }

  // Kiểm tra TRUE / FALSE / NOT GIVEN hoặc YES / NO / NOT GIVEN
  const normalizedUpper = rawValues.map((v) => v.toUpperCase());
  const isTfNg = normalizedUpper.some(
    (v) => v === 'TRUE' || v === 'FALSE' || v === 'NOT GIVEN' || v === 'YES' || v === 'NO'
  ) &&
    normalizedUpper.every((v) =>
      ['TRUE', 'FALSE', 'NOT GIVEN', 'NG', 'YES', 'NO'].includes(v)
    );
  if (isTfNg) {
    return {
      canShuffle: false,
      reason: 'Câu hỏi TRUE/FALSE/NOT GIVEN hoặc YES/NO/NOT GIVEN giữ nguyên thứ tự chuẩn.',
    };
  }

  // Kiểm tra câu chèn câu vào vị trí cố định [1] [2] [3] [4]
  const qLower = String(questionText ?? '').toLowerCase();
  const isBracketSlots =
    rawValues.every((v) => /^[\[(]?[1-4][\])]?$/.test(v)) ||
    ((qLower.includes('[1]') || qLower.includes('positions marked')) &&
      rawValues.some((v) => /^[\[(]?[1-4][\])]?$/.test(v)));
  if (isBracketSlots) {
    return {
      canShuffle: false,
      reason: 'Câu chèn câu vào vị trí [1] [2] [3] [4] cố định theo thứ tự đoạn văn.',
    };
  }

  // Kiểm tra phương án phụ thuộc vị trí (Both A and B, All of the above, None of the above...)
  for (const val of rawValues) {
    if (POSITION_DEPENDENT_OPTION_PATTERNS.some((re) => re.test(val))) {
      return {
        canShuffle: false,
        reason: `Phương án "${val}" phụ thuộc vị trí tương đối nên giữ nguyên thứ tự gốc.`,
      };
    }
  }

  return { canShuffle: true, reason: null };
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seedStr?: string): () => number {
  if (!seedStr) return () => Math.random();
  let state = hashSeed(seedStr) || 1;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Xáo trộn các phương án bằng Fisher-Yates (ưu tiên đổi chữ cái đáp án đúng so với lần làm sai trước),
 * giữ nguyên ánh xạ 2 chiều `displayLetter <-> originalKey` để chấm điểm chính xác 100%.
 */
export function shuffleQuestionOptions(input: {
  questionId?: string;
  part: ToeicPart;
  questionFormat?: QuestionFormat;
  questionText?: string | null;
  options: Record<string, string>;
  correctOption: string;
  previousWrongOption?: string | null;
  enableShuffle?: boolean;
  seed?: string;
}): ShuffledQuestionOptionMap {
  const choices = getChoicesForPart(input.part);
  const corUpper = String(input.correctOption ?? '').trim().toUpperCase() as AnswerOption;
  const prevWrongUpper = String(input.previousWrongOption ?? '').trim().toUpperCase();

  const rawItems: Array<{ originalKey: AnswerOption; cleanText: string }> = choices
    .map((key) => ({
      originalKey: key,
      cleanText: stripOldOptionPrefix(input.options?.[key] ?? ''),
    }))
    .filter((item) => item.cleanText.length > 0 || item.originalKey in (input.options ?? {}));

  const fallbackItems =
    rawItems.length > 0
      ? rawItems
      : choices.map((k) => ({ originalKey: k, cleanText: '' }));

  const check = canShuffleQuestion({
    part: input.part,
    questionFormat: input.questionFormat,
    questionText: input.questionText,
    options: input.options,
  });

  const shouldShuffle =
    (input.enableShuffle ?? true) && check.canShuffle && fallbackItems.length >= 2;

  const working = [...fallbackItems];
  if (shouldShuffle) {
    const rng = makeRng(input.seed);
    for (let i = working.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = working[i];
      working[i] = working[j];
      working[j] = tmp;
    }

    // Chống trùng vị trí cũ của đáp án đúng (và nếu có thể tránh đặt ngay vị trí HS từng chọn sai)
    const corIdx = working.findIndex((w) => w.originalKey === corUpper);
    if (corIdx >= 0 && choices[corIdx] === corUpper) {
      const altIdx = working.findIndex(
        (_, idx) =>
          idx !== corIdx &&
          choices[idx] !== corUpper &&
          (!prevWrongUpper || choices[idx] !== prevWrongUpper)
      );
      const swapIdx =
        altIdx >= 0 ? altIdx : working.findIndex((_, idx) => idx !== corIdx && choices[idx] !== corUpper);
      if (swapIdx >= 0) {
        const tmp = working[corIdx];
        working[corIdx] = working[swapIdx];
        working[swapIdx] = tmp;
      }
    }
  }

  const entries: ShuffledOptionEntry[] = working.map((item, idx) => ({
    displayLetter: choices[idx],
    originalKey: item.originalKey,
    cleanText: item.cleanText,
  }));

  const displayToOriginal: Partial<Record<AnswerOption, AnswerOption>> = {};
  const originalToDisplay: Partial<Record<AnswerOption, AnswerOption>> = {};
  for (const e of entries) {
    displayToOriginal[e.displayLetter] = e.originalKey;
    originalToDisplay[e.originalKey] = e.displayLetter;
  }

  return {
    entries,
    displayToOriginal,
    originalToDisplay,
    wasShuffled: shouldShuffle,
    lockReason: check.canShuffle ? null : check.reason,
  };
}

export function gradeShuffledSelection(
  displayLetter: AnswerOption | null | undefined,
  displayToOriginal: Partial<Record<AnswerOption, AnswerOption>>,
  originalCorrectOption: string
): {
  selectedOriginalKey: AnswerOption | null;
  isCorrect: boolean;
} {
  if (!displayLetter) {
    return { selectedOriginalKey: null, isCorrect: false };
  }
  const orig = displayToOriginal[displayLetter] ?? displayLetter;
  const corUpper = String(originalCorrectOption ?? '').trim().toUpperCase();
  return {
    selectedOriginalKey: orig,
    isCorrect: orig === corUpper,
  };
}
