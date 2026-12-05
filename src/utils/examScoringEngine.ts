import type {
  AssignmentTrack,
  QuestionFormat,
  QuestionRecord,
  QuestionSkillSection,
  ScoreScaleType,
  SectionBreakdownItem,
  StudentQuestionPayload,
  WordLimitValidationResult,
} from '../types';

/**
 * Normalizes student or key text answer (case-insensitive, collapsed spaces, trailing punct stripped).
 */
export function normalizeAnswerText(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.,;!?]+$/g, '')
    .trim();
}

/**
 * Expands IELTS answer syntax:
 * - Splits alternatives on `/` (e.g., "colour / color" -> ["colour", "color"])
 * - Expands optional words in parentheses (e.g., "(the) library" -> ["library", "the library"])
 */
export function expandAcceptedVariants(raw: string): string[] {
  const clean = raw.trim();
  if (!clean) return [];

  const parts = clean.split(/\s*\/\s*/);
  const out: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (val: string) => {
    const norm = normalizeAnswerText(val);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  };

  for (const part of parts) {
    if (/\([^)]+\)/.test(part)) {
      const omitted = part.replace(/\([^)]+\)/g, ' ');
      const kept = part.replace(/[()]/g, ' ');
      pushUnique(omitted);
      pushUnique(kept);
    } else {
      pushUnique(part);
    }
  }

  return out;
}

/**
 * Grades a student's text input against `accepted_answers` and optional `fallbackCorrect`.
 */
export function gradeTextAnswer(
  studentText?: string | null,
  acceptedAnswers?: readonly string[] | null,
  fallbackCorrect?: string | null
): boolean {
  const stu = normalizeAnswerText(studentText);
  if (!stu) return false;

  const pool: string[] = [];
  if (Array.isArray(acceptedAnswers)) {
    for (const item of acceptedAnswers) {
      pool.push(...expandAcceptedVariants(String(item ?? '')));
    }
  }
  if (fallbackCorrect && fallbackCorrect.trim()) {
    pool.push(...expandAcceptedVariants(fallbackCorrect));
  }

  return pool.includes(stu);
}

/**
 * Parses IELTS word limit rules and checks live student input against word/number limits.
 */
export function validateWordLimitRule(
  answer: string,
  rule?: string | null
): WordLimitValidationResult {
  const trimmed = answer.trim();
  const tokens = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];
  let wordCount = 0;
  let numberCount = 0;

  for (const tok of tokens) {
    const cleanTok = tok.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
    if (!cleanTok) continue;
    if (/^\d+(?:[.,:/-]\d+)*$/.test(cleanTok)) {
      numberCount++;
    } else {
      wordCount++;
    }
  }

  if (!rule || !rule.trim()) {
    return {
      wordCount,
      numberCount,
      maxWords: null,
      maxNumbers: null,
      isExceeded: false,
      message: null,
    };
  }

  const upper = rule.toUpperCase();
  let maxWords: number | null = null;
  let maxNumbers: number | null = null;

  if (upper.includes('ONE WORD ONLY') || upper.includes('NO MORE THAN ONE WORD ONLY')) {
    maxWords = 1;
    maxNumbers = 0;
  } else if (upper.includes('ONE WORD')) {
    maxWords = 1;
    maxNumbers = upper.includes('NUMBER') ? 1 : 0;
  } else if (upper.includes('TWO WORDS')) {
    maxWords = 2;
    maxNumbers = upper.includes('NUMBER') ? 2 : 0;
  } else if (upper.includes('THREE WORDS')) {
    maxWords = 3;
    maxNumbers = upper.includes('NUMBER') ? 3 : 0;
  } else if (upper.includes('NUMBER ONLY')) {
    maxWords = 0;
    maxNumbers = 1;
  }

  let isExceeded = false;
  let message: string | null = null;

  if (maxWords !== null) {
    if (maxWords === 0 && wordCount > 0) {
      isExceeded = true;
      message = `Quy tắc "${rule}": Chỉ được nhập số, không nhập chữ.`;
    } else if (wordCount > maxWords) {
      isExceeded = true;
      message = `Vượt giới hạn từ! Quy tắc "${rule}" chỉ cho phép tối đa ${maxWords} từ (bạn đang gõ ${wordCount} từ).`;
    } else if (maxNumbers === 0 && numberCount > 0 && !upper.includes('NUMBER')) {
      isExceeded = true;
      message = `Quy tắc "${rule}" không cho phép nhập chữ số.`;
    } else if (upper.includes('AND/OR A NUMBER') && numberCount > 1 && wordCount + numberCount > maxWords + 1) {
      isExceeded = true;
      message = `Vượt giới hạn quy tắc "${rule}" (quá nhiều số/từ).`;
    }
  }

  return {
    wordCount,
    numberCount,
    maxWords,
    maxNumbers,
    isExceeded,
    message,
  };
}

/**
 * Grades a single question client-side (used for Preview mode & unit tests).
 * Matches server RPC `submit_student_exam` logic 100%.
 */
export function gradeQuestionAnswer(
  question: Pick<
    QuestionRecord | StudentQuestionPayload,
    'question_format' | 'accepted_answers'
  > & { correct_option?: string | null },
  response: {
    selected_option?: string | null;
    text_answer?: string | null;
    multi_selected_options?: string[] | null;
  }
): boolean {
  const format: QuestionFormat = question.question_format ?? 'mcq_single';

  if (format === 'gap_fill' || format === 'short_answer') {
    return gradeTextAnswer(
      response.text_answer ?? response.selected_option ?? '',
      question.accepted_answers,
      question.correct_option ?? null
    );
  }

  if (format === 'mcq_multi') {
    const stuSet = Array.from(
      new Set(
        (response.multi_selected_options ?? [])
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      )
    ).sort();

    const rawExpected =
      question.accepted_answers && question.accepted_answers.length > 0
        ? question.accepted_answers
        : String(question.correct_option ?? '')
            .split(/[,;\s]+/)
            .filter(Boolean);

    const expSet = Array.from(
      new Set(rawExpected.map((s) => String(s).trim().toUpperCase()).filter(Boolean))
    ).sort();

    return (
      expSet.length > 0 &&
      stuSet.length === expSet.length &&
      stuSet.every((val, i) => val === expSet[i])
    );
  }

  const stu = (response.selected_option ?? '').trim().toLowerCase();
  const exp = (question.correct_option ?? '').trim().toLowerCase();
  return Boolean(stu && exp && stu === exp);
}

/**
 * Converts raw IELTS score to official Band 0.0 - 9.0 (0.5 step) on 40Q scale.
 * For shorter standalone passages/sections (< 40Q), scales proportionally and marks `isEstimated = true`.
 */
export function convertIeltsRawToBand(
  correct: number,
  total: number,
  skillSection: QuestionSkillSection = 'reading'
): { band: number; isEstimated: boolean; equivalentOutOf40: number } {
  if (total <= 0 || correct <= 0) {
    return { band: 0, isEstimated: total !== 40, equivalentOutOf40: 0 };
  }

  const isEstimated = total !== 40;
  const eq = isEstimated ? Math.round((correct / total) * 40) : correct;

  let band = 0;
  if (skillSection === 'listening') {
    if (eq >= 39) band = 9.0;
    else if (eq >= 37) band = 8.5;
    else if (eq >= 35) band = 8.0;
    else if (eq >= 32) band = 7.5;
    else if (eq >= 30) band = 7.0;
    else if (eq >= 26) band = 6.5;
    else if (eq >= 23) band = 6.0;
    else if (eq >= 18) band = 5.5;
    else if (eq >= 16) band = 5.0;
    else if (eq >= 13) band = 4.5;
    else if (eq >= 11) band = 4.0;
    else if (eq >= 8) band = 3.5;
    else if (eq >= 6) band = 3.0;
    else if (eq >= 4) band = 2.5;
    else if (eq >= 2) band = 2.0;
    else if (eq >= 1) band = 1.0;
  } else {
    if (eq >= 39) band = 9.0;
    else if (eq >= 37) band = 8.5;
    else if (eq >= 35) band = 8.0;
    else if (eq >= 33) band = 7.5;
    else if (eq >= 30) band = 7.0;
    else if (eq >= 27) band = 6.5;
    else if (eq >= 23) band = 6.0;
    else if (eq >= 19) band = 5.5;
    else if (eq >= 15) band = 5.0;
    else if (eq >= 13) band = 4.5;
    else if (eq >= 10) band = 4.0;
    else if (eq >= 8) band = 3.5;
    else if (eq >= 6) band = 3.0;
    else if (eq >= 4) band = 2.5;
    else if (eq >= 2) band = 2.0;
    else if (eq >= 1) band = 1.0;
  }

  return { band, isEstimated, equivalentOutOf40: eq };
}

/**
 * Converts THPT QG score to 0.00 - 10.00 scale (0.25 pts/question on a 40-question exam).
 */
export function convertThptqgToScale10(correct: number, total: number): number {
  if (total <= 0 || correct <= 0) return 0;
  return Number(((correct / total) * 10).toFixed(2));
}

export function computeSubmissionScaledScore(
  track: AssignmentTrack | undefined | null,
  correct: number,
  total: number,
  skillSection: QuestionSkillSection = 'reading'
): {
  score_scale_type: ScoreScaleType;
  scaled_score: number | null;
  is_estimated_band: boolean;
} {
  if (track === 'ielts') {
    const res = convertIeltsRawToBand(correct, total, skillSection);
    return {
      score_scale_type: 'ielts_band',
      scaled_score: res.band,
      is_estimated_band: res.isEstimated,
    };
  }
  if (track === 'thptqg') {
    return {
      score_scale_type: 'scale_10',
      scaled_score: convertThptqgToScale10(correct, total),
      is_estimated_band: false,
    };
  }
  return {
    score_scale_type: 'toeic_raw',
    scaled_score: null,
    is_estimated_band: false,
  };
}

export function computeSectionBreakdown(
  rows: Array<{ question_format?: QuestionFormat; is_correct: boolean }>
): Record<string, SectionBreakdownItem> {
  const out: Record<string, SectionBreakdownItem> = {};
  for (const r of rows) {
    const key = r.question_format ?? 'mcq_single';
    const cur = out[key] ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (r.is_correct) cur.correct += 1;
    out[key] = cur;
  }
  return out;
}

export function formatScaledScoreLabel(params: {
  track?: AssignmentTrack | null;
  score_scale_type?: ScoreScaleType | null;
  scaled_score?: number | null;
  score_correct: number;
  score_total: number;
}): string | null {
  const scaleType =
    params.score_scale_type ??
    (params.track === 'ielts'
      ? 'ielts_band'
      : params.track === 'thptqg'
      ? 'scale_10'
      : 'toeic_raw');

  if (scaleType === 'ielts_band') {
    const val =
      typeof params.scaled_score === 'number'
        ? params.scaled_score
        : convertIeltsRawToBand(params.score_correct, params.score_total).band;
    return `Band ${val.toFixed(1)}`;
  }

  if (scaleType === 'scale_10') {
    const val =
      typeof params.scaled_score === 'number'
        ? params.scaled_score
        : convertThptqgToScale10(params.score_correct, params.score_total);
    return `${val.toFixed(2)} / 10`;
  }

  return null;
}
