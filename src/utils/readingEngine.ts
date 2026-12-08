import {
  isManualReadingGradingMode,
  ReadingActivityRecord,
  ReadingStudentActivityAnswer,
} from '../types/reading';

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

function normalizeGapAnswer(val: unknown): string {
  return String(val ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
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

  if (
    (activity.activity_type === 'fill_word_bank' ||
      activity.activity_type === 'matching' ||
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
      const actualNorm = normalizeGapAnswer(ansObj[k]);
      const expectedNorm = normalizeGapAnswer(expected);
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
