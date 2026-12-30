import {
  isManualReadingGradingMode,
  MatchingPayload,
  ReadingActivityRecord,
  ReadingStudentActivityAnswer,
} from '../types/reading';
import {
  normalizeMatchingAnswerMap,
  normalizeMatchingItems,
  normalizeMatchingToken,
  resolveLeftItemId,
  resolveRightItemId,
} from './matchingBoardHelper';

export interface HighlightPassageToken {
  index: number;
  raw: string;
  leadingPunct: string;
  wordCore: string;
  trailingPunct: string;
}

/**
 * Tách đoạn văn DECODE thành danh sách từ đánh chỉ số 0..N-1 ổn định.
 */
export function tokenizeHighlightPassage(text: string): HighlightPassageToken[] {
  const rawTokens = text.trim().split(/\s+/).filter(Boolean);
  return rawTokens.map((raw, index) => {
    const match = raw.match(/^([^a-zA-Z0-9']*)([a-zA-Z0-9'-]+)([^a-zA-Z0-9']*)$/);
    if (!match) {
      return {
        index,
        raw,
        leadingPunct: '',
        wordCore: raw,
        trailingPunct: '',
      };
    }
    return {
      index,
      raw,
      leadingPunct: match[1] ?? '',
      wordCore: match[2] ?? raw,
      trailingPunct: match[3] ?? '',
    };
  });
}

export function countWordsInText(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

export interface ActivityEvaluationResult {
  score: number;
  total: number;
  hasKey: boolean;
  isTeacherReview: boolean;
  isManualReview?: boolean;
  isOpinionOnly: boolean;
  itemCorrectMap: Record<string, boolean>;
}

export function normalizeGapAnswer(val: unknown): string {
  return String(val ?? '')
    .trim()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/[.!]+$/, '')
    .trim()
    .toLowerCase();
}

function stripGapPunctAndSpaces(normalized: string): string {
  return normalized.replace(/['’‘\-\s]+/g, '');
}

function levenshteinDist1Max(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 1) return 2;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp: number[] = Array.from({ length: cols }, (_, j) => j);
  for (let i = 1; i < rows; i++) {
    let prevDiag = dp[0];
    dp[0] = i;
    for (let j = 1; j < cols; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prevDiag + cost);
      prevDiag = temp;
    }
  }
  return dp[cols - 1];
}

export function splitAcceptedGapVariants(expectedRaw: string): string[] {
  return String(expectedRaw ?? '')
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean);
}

export interface GapAnswerEvaluationDetail {
  isCorrect: boolean;
  isNearMiss: boolean;
  hintReason: 'apostrophe_hyphen' | 'typo' | null;
  primaryExpected: string;
  acceptedVariants: string[];
}

export function evaluateGapAnswerDetail(
  actualRaw: unknown,
  expectedRaw: unknown
): GapAnswerEvaluationDetail {
  const acceptedVariants = splitAcceptedGapVariants(String(expectedRaw ?? ''));
  const primaryExpected = acceptedVariants[0] ?? '';
  const actualNorm = normalizeGapAnswer(actualRaw);

  if (!actualNorm || acceptedVariants.length === 0) {
    return {
      isCorrect: false,
      isNearMiss: false,
      hintReason: null,
      primaryExpected,
      acceptedVariants,
    };
  }

  for (const variant of acceptedVariants) {
    if (normalizeGapAnswer(variant) === actualNorm) {
      return {
        isCorrect: true,
        isNearMiss: false,
        hintReason: null,
        primaryExpected,
        acceptedVariants,
      };
    }
  }

  if (actualNorm.length >= 2) {
    const actualStripped = stripGapPunctAndSpaces(actualNorm);
    for (const variant of acceptedVariants) {
      const varNorm = normalizeGapAnswer(variant);
      if (actualStripped && actualStripped === stripGapPunctAndSpaces(varNorm)) {
        return {
          isCorrect: false,
          isNearMiss: true,
          hintReason: 'apostrophe_hyphen',
          primaryExpected,
          acceptedVariants,
        };
      }
    }

    for (const variant of acceptedVariants) {
      const varNorm = normalizeGapAnswer(variant);
      if (varNorm.length >= 4 && levenshteinDist1Max(actualNorm, varNorm) <= 1) {
        return {
          isCorrect: false,
          isNearMiss: true,
          hintReason: 'typo',
          primaryExpected,
          acceptedVariants,
        };
      }
    }
  }

  return {
    isCorrect: false,
    isNearMiss: false,
    hintReason: null,
    primaryExpected,
    acceptedVariants,
  };
}

/**
 * Chấm điểm tự động cho 1 bài tập Extensive Reading (đồng bộ 100% với hàm PL/pgSQL save_student_reading_section).
 */
export function evaluateReadingActivity(
  activity: ReadingActivityRecord,
  studentAnswer: ReadingStudentActivityAnswer
): ActivityEvaluationResult {
  const isTeacherReview = isManualReadingGradingMode(activity.grading_mode);
  const isOpinionOnly = activity.grading_mode === 'opinion_only';
  if (isTeacherReview || isOpinionOnly) {
    return {
      score: 0,
      total: 0,
      hasKey: false,
      isTeacherReview,
      isManualReview: isTeacherReview,
      isOpinionOnly,
      itemCorrectMap: {},
    };
  }
  const key = activity.answer_key;
  const hasKey =
    activity.grading_mode === 'auto' &&
    key !== null &&
    key !== undefined &&
    (Array.isArray(key) ? key.length > 0 : Object.keys(key).length > 0);

  if (!hasKey) {
    return {
      score: 0,
      total: 0,
      hasKey: false,
      isTeacherReview,
      isOpinionOnly,
      itemCorrectMap: {},
    };
  }

  const itemCorrectMap: Record<string, boolean> = {};

  if (
    (activity.activity_type === 'multi_select' ||
      activity.activity_type === 'text_highlight') &&
    Array.isArray(key)
  ) {
    const keySet = new Set(key.map((v) => String(v)));
    const pickedArr = Array.isArray(studentAnswer)
      ? Array.from(new Set(studentAnswer.map((v) => String(v))))
      : [];

    let hits = 0;
    let misses = 0;
    for (const val of pickedArr) {
      if (keySet.has(val)) {
        hits += 1;
        itemCorrectMap[val] = true;
      } else {
        misses += 1;
        itemCorrectMap[val] = false;
      }
    }

    return {
      score: Math.max(0, hits - misses),
      total: key.length,
      hasKey: true,
      isTeacherReview: false,
      isOpinionOnly: false,
      itemCorrectMap,
    };
  }

  if (activity.activity_type === 'ordering' && Array.isArray(key)) {
    const pickedArr = Array.isArray(studentAnswer)
      ? studentAnswer.map((v) => String(v))
      : [];
    let score = 0;
    key.forEach((expectedId, idx) => {
      const ok = pickedArr[idx] === String(expectedId);
      itemCorrectMap[String(idx)] = ok;
      if (ok) score += 1;
    });
    return {
      score,
      total: key.length,
      hasKey: true,
      isTeacherReview: false,
      isOpinionOnly: false,
      itemCorrectMap,
    };
  }

  if (activity.activity_type === 'true_false' && !Array.isArray(key) && typeof key === 'object') {
    const keyObj = key as Record<string, boolean>;
    const ansObj =
      studentAnswer && !Array.isArray(studentAnswer) && typeof studentAnswer === 'object'
        ? (studentAnswer as Record<string, boolean>)
        : {};
    let score = 0;
    const entries = Object.entries(keyObj);
    for (const [k, expected] of entries) {
      const ok = ansObj[k] === expected;
      itemCorrectMap[k] = ok;
      if (ok) score += 1;
    }
    return {
      score,
      total: entries.length,
      hasKey: true,
      isTeacherReview: false,
      isOpinionOnly: false,
      itemCorrectMap,
    };
  }

  if (activity.activity_type === 'multiple_choice' && !Array.isArray(key) && typeof key === 'object') {
    const keyObj = key as Record<string, string>;
    const ansObj =
      studentAnswer && !Array.isArray(studentAnswer) && typeof studentAnswer === 'object'
        ? (studentAnswer as Record<string, string>)
        : {};
    let score = 0;
    const entries = Object.entries(keyObj);
    for (const [k, expected] of entries) {
      const actualNorm = String(ansObj[k] ?? '').trim().toLowerCase();
      const expectedNorm = String(expected ?? '').trim().toLowerCase();
      const ok = Boolean(actualNorm) && actualNorm === expectedNorm;
      itemCorrectMap[k] = ok;
      if (ok) score += 1;
    }
    return {
      score,
      total: entries.length,
      hasKey: true,
      isTeacherReview: false,
      isOpinionOnly: false,
      itemCorrectMap,
    };
  }

  if (
    activity.activity_type === 'matching' &&
    !Array.isArray(key) &&
    typeof key === 'object'
  ) {
    const keyObj = key as Record<string, string>;
    const ansObj =
      studentAnswer && !Array.isArray(studentAnswer) && typeof studentAnswer === 'object'
        ? (studentAnswer as Record<string, string>)
        : {};
    const payload = activity.payload as MatchingPayload | undefined;
    const leftItems = normalizeMatchingItems(payload?.left_items, 'left');
    const rightItems = normalizeMatchingItems(payload?.right_items, 'right');
    const normAns = normalizeMatchingAnswerMap(ansObj, leftItems, rightItems);

    let score = 0;
    const entries = Object.entries(keyObj);
    for (const [rawK, rawExpected] of entries) {
      const canonicalLeftId = resolveLeftItemId(rawK, leftItems);
      const normKeyTok = normalizeMatchingToken(rawK);

      let rawActual: unknown = ansObj[rawK];
      if (rawActual === undefined || String(rawActual).trim() === '') {
        rawActual = canonicalLeftId ? normAns[canonicalLeftId] : undefined;
      }
      if (rawActual === undefined || String(rawActual).trim() === '') {
        const matchedEntry = Object.entries(ansObj).find(
          ([ak]) => normalizeMatchingToken(ak) === normKeyTok
        );
        rawActual = matchedEntry?.[1];
      }

      const actualCanonical = resolveRightItemId(rawActual, rightItems);
      const actualTok = normalizeMatchingToken(actualCanonical || rawActual);

      const variants = splitAcceptedGapVariants(String(rawExpected ?? ''));
      const ok =
        Boolean(actualTok) &&
        variants.some((variant) => {
          const variantCanonical = resolveRightItemId(variant, rightItems);
          const expectedTok = normalizeMatchingToken(variantCanonical || variant);
          return Boolean(expectedTok) && actualTok === expectedTok;
        });

      itemCorrectMap[rawK] = ok;
      if (canonicalLeftId && canonicalLeftId !== rawK) {
        itemCorrectMap[canonicalLeftId] = ok;
      }
      if (ok) score += 1;
    }

    return {
      score,
      total: entries.length,
      hasKey: true,
      isTeacherReview: false,
      isOpinionOnly: false,
      itemCorrectMap,
    };
  }

  if (
    (activity.activity_type === 'fill_word_bank' ||
      activity.activity_type === 'inline_choice') &&
    !Array.isArray(key) &&
    typeof key === 'object'
  ) {
    const keyObj = key as Record<string, string>;
    const ansObj =
      studentAnswer && !Array.isArray(studentAnswer) && typeof studentAnswer === 'object'
        ? (studentAnswer as Record<string, string>)
        : {};
    let score = 0;
    const entries = Object.entries(keyObj);
    for (const [k, expected] of entries) {
      const ok = evaluateGapAnswerDetail(ansObj[k], expected).isCorrect;
      itemCorrectMap[k] = ok;
      if (ok) score += 1;
    }
    return {
      score,
      total: entries.length,
      hasKey: true,
      isTeacherReview: false,
      isOpinionOnly: false,
      itemCorrectMap,
    };
  }

  return {
    score: 0,
    total: 0,
    hasKey: false,
    isTeacherReview,
    isOpinionOnly,
    itemCorrectMap: {},
  };
}

export function evaluateReadingSection(
  activities: ReadingActivityRecord[],
  answers: Record<string, ReadingStudentActivityAnswer>
): {
  autoScore: number;
  autoTotal: number;
  hasOpenReviewItems: boolean;
  hasManualReviewItems: boolean;
  hasUnconfiguredAutoItems: boolean;
} {
  let autoScore = 0;
  let autoTotal = 0;
  let hasOpenReviewItems = false;
  let hasManualReviewItems = false;
  let hasUnconfiguredAutoItems = false;

  for (const act of activities) {
    if (isManualReadingGradingMode(act.grading_mode)) {
      hasOpenReviewItems = true;
      hasManualReviewItems = true;
      continue;
    }
    if (act.grading_mode === 'opinion_only') {
      continue;
    }
    const res = evaluateReadingActivity(act, answers[act.id]);
    if (!res.hasKey) {
      hasUnconfiguredAutoItems = true;
    } else {
      autoScore += res.score;
      autoTotal += res.total;
    }
  }

  return {
    autoScore,
    autoTotal,
    hasOpenReviewItems,
    hasManualReviewItems,
    hasUnconfiguredAutoItems,
  };
}

export interface TrueFalseItemReviewState {
  studentAnswer: boolean | null;
  correctAnswer: boolean | null;
  hasKey: boolean;
  isCorrect: boolean;
  studentLabel: string;
  correctLabel: string | null;
  status: 'correct' | 'wrong' | 'unanswered' | 'unconfigured';
}

function normalizeOptionalBoolean(raw: unknown): boolean | null {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    if (clean === 'true') return true;
    if (clean === 'false') return false;
  }
  return null;
}

function formatTrueFalseLabel(val: boolean | null): string {
  if (val === true) return 'True (Đúng)';
  if (val === false) return 'False (Sai)';
  return 'Chưa trả lời';
}

/**
 * Chuẩn hóa dữ liệu đối chiếu cho từng câu True/False trong chế độ chấm & xem lại:
 * luôn trả về rõ cả câu trả lời của học sinh và đáp án chuẩn.
 */
export function resolveTrueFalseItemReview(
  rawPicked: unknown,
  rawExpected: unknown
): TrueFalseItemReviewState {
  const studentAnswer = normalizeOptionalBoolean(rawPicked);
  const correctAnswer = normalizeOptionalBoolean(rawExpected);
  const hasKey = correctAnswer !== null;
  const isCorrect = hasKey && studentAnswer === correctAnswer;

  let status: TrueFalseItemReviewState['status'];
  if (!hasKey) {
    status = 'unconfigured';
  } else if (studentAnswer === null) {
    status = 'unanswered';
  } else if (isCorrect) {
    status = 'correct';
  } else {
    status = 'wrong';
  }

  return {
    studentAnswer,
    correctAnswer,
    hasKey,
    isCorrect,
    studentLabel: formatTrueFalseLabel(studentAnswer),
    correctLabel: correctAnswer !== null ? formatTrueFalseLabel(correctAnswer) : null,
    status,
  };
}

/**
 * Tách các cụm từ rời phân tách bằng `/` (dạng bài sắp xếp từ thành câu B1) thành danh sách word chips.
 * Ví dụ: `"1. Robin / did / Why / Sherwood / go to / ?"` -> `['Robin', 'did', 'Why', 'Sherwood', 'go to', '?']`.
 */
export function extractUnscrambleTokensFromPrompt(prompt: string): string[] | null {
  const raw = String(prompt ?? '').trim();
  if (!raw || !raw.includes('/')) return null;
  if (/https?:\/\//i.test(raw)) return null;

  const cleaned = raw.replace(/^(?:\(?\s*(?:\d+|[a-z])\s*[.):-]\s*)/i, '').trim();
  if (!cleaned.includes('/')) return null;

  const tokens = cleaned
    .split('/')
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length < 3) return null;
  if (tokens.some((t) => t.split(/\s+/).length > 4 || t.length > 48)) {
    return null;
  }
  return tokens;
}

export function joinUnscrambleTokens(tokens: string[]): string {
  let out = '';
  for (const raw of tokens) {
    const tok = raw.trim();
    if (!tok) continue;
    if (!out) {
      out = tok;
    } else if (/^[.,?!;:’'’)\]]+$/.test(tok)) {
      out += tok;
    } else {
      out += ` ${tok}`;
    }
  }
  return out;
}

const OCR_DOT_BLANK_RE = /(?:_{2,}|[•…]{2,}|\.{3,}(?:[&α]\.{1,4})?)/g;

/**
 * Chuẩn hóa đoạn văn điền từ bị mất dấu `{{1}}` (do OCR biến ô trống thành `........` hoặc `...&α..`)
 * thành các placeholder `{{1}}`, `{{2}}`... để học sinh luôn có ô điền tương tác.
 */
export function normalizeClozePassageTokens(passage: string): {
  passage: string;
  blankIds: string[];
} {
  const raw = String(passage ?? '');
  if (!raw.trim()) return { passage: raw, blankIds: [] };

  const existingMatches = Array.from(raw.matchAll(/\{\{(\d+)\}\}/g)).map(
    (m) => m[1]
  );
  if (existingMatches.length > 0) {
    return { passage: raw, blankIds: existingMatches };
  }

  let idx = 0;
  const blankIds: string[] = [];
  const normalized = raw.replace(OCR_DOT_BLANK_RE, () => {
    idx += 1;
    const id = String(idx);
    blankIds.push(id);
    return `{{${id}}}`;
  });
  return { passage: normalized, blankIds };
}

/**
 * Tách 1 câu có ô trống dạng `___` hoặc dấu chấm OCR `........` thành các đoạn chữ quanh ô trống.
 */
export function splitSentenceByBlanks(text: string): string[] {
  const raw = String(text ?? '');
  return raw.split(/(?:_{2,}|[•…]{2,}|\.{3,}(?:[&α]\.{1,4})?)/);
}
