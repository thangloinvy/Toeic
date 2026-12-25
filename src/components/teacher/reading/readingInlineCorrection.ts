import type {
  ReadingManualEvaluationEntry,
  ReadingQuestionFeedbackEntry,
} from '../../../types';

export interface InlinePhraseCorrectionParams {
  originalText: string;
  currentCorrected: string;
  selectedText: string;
  replacement: string;
  startOffset?: number;
  endOffset?: number;
}

/**
 * Applies a phrase-level correction from a DOM text selection inside a student's
 * reading answer. Preserves prior edits when `currentCorrected` already differs
 * from `originalText`.
 */
export function applyInlinePhraseCorrection(
  params: InlinePhraseCorrectionParams
): string {
  const {
    originalText,
    currentCorrected,
    selectedText,
    replacement,
    startOffset,
    endOffset,
  } = params;

  const base = currentCorrected.trim() ? currentCorrected : originalText;
  const target = selectedText;
  if (!target.length) return base;

  // 1. Exact offset splice when replacing on the matching base string.
  if (
    typeof startOffset === 'number' &&
    typeof endOffset === 'number' &&
    startOffset >= 0 &&
    endOffset > startOffset &&
    endOffset <= base.length &&
    base.slice(startOffset, endOffset) === target
  ) {
    return `${base.slice(0, startOffset)}${replacement}${base.slice(endOffset)}`;
  }

  // 2. If user highlighted inside rendered text whose offsets shifted due to prior diff,
  //    pick the occurrence closest to `startOffset` (or the first occurrence).
  const firstIdx = base.indexOf(target);
  if (firstIdx !== -1) {
    let bestIdx = firstIdx;
    if (typeof startOffset === 'number' && startOffset >= 0) {
      let cursor = firstIdx;
      let bestDist = Math.abs(cursor - startOffset);
      while (cursor !== -1) {
        const dist = Math.abs(cursor - startOffset);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = cursor;
        }
        cursor = base.indexOf(target, cursor + 1);
      }
    }
    return `${base.slice(0, bestIdx)}${replacement}${base.slice(bestIdx + target.length)}`;
  }

  // 3. Fallback case-insensitive / trimmed search so slight whitespace diffs still apply.
  const trimmedTarget = target.trim();
  if (trimmedTarget && trimmedTarget !== target) {
    const trimIdx = base.indexOf(trimmedTarget);
    if (trimIdx !== -1) {
      return `${base.slice(0, trimIdx)}${replacement.trim()}${base.slice(trimIdx + trimmedTarget.length)}`;
    }
  }

  // 4. Last resort: replace on originalText using offsets if valid.
  if (
    base !== originalText &&
    typeof startOffset === 'number' &&
    typeof endOffset === 'number' &&
    startOffset >= 0 &&
    endOffset > startOffset &&
    endOffset <= originalText.length &&
    originalText.slice(startOffset, endOffset) === target
  ) {
    return `${originalText.slice(0, startOffset)}${replacement}${originalText.slice(endOffset)}`;
  }

  return base;
}

export function hasQuestionFeedbackContent(
  fb: ReadingQuestionFeedbackEntry | null | undefined
): boolean {
  if (!fb) return false;
  return Boolean(
    (fb.source_citations?.length ?? 0) > 0 ||
    fb.corrected_sentence?.trim() ||
      fb.comment?.trim() ||
      (fb.error_chips && fb.error_chips.length > 0) ||
      fb.redo_required
  );
}

export function getQuestionStatusMeta(
  fb: ReadingQuestionFeedbackEntry | null | undefined
): { graded: boolean; label: string; tone: 'success' | 'caution' | 'none' } {
  if (!fb) return { graded: false, label: '', tone: 'none' };
  const hasCorrection = Boolean(fb.corrected_sentence?.trim());
  const hasComment = Boolean(fb.comment?.trim() || fb.source_citations?.length || (fb.error_chips && fb.error_chips.length > 0));
  if (fb.redo_required) {
    return { graded: true, label: 'Cần sửa lại', tone: 'caution' };
  }
  if (hasCorrection && hasComment) {
    return { graded: true, label: 'Đã sửa & nhận xét', tone: 'success' };
  }
  if (hasCorrection) {
    return { graded: true, label: 'Đã sửa', tone: 'success' };
  }
  if (hasComment) {
    return { graded: true, label: 'Đã nhận xét', tone: 'success' };
  }
  return { graded: false, label: '', tone: 'none' };
}

export interface ManualScoreValidationResult {
  valid: boolean;
  error: string | null;
  effectiveMax: number;
}

export const DEFAULT_MANUAL_MAX_SCORE = 10;

export function validateManualScoreEntry(
  entry: ReadingManualEvaluationEntry | undefined,
  options?: { allowBonus?: boolean }
): ManualScoreValidationResult {
  const allowBonus = Boolean(options?.allowBonus);
  const hasExplicitMax =
    entry?.max_score !== undefined &&
    entry?.max_score !== null &&
    !Number.isNaN(entry.max_score);
  const effectiveMax = hasExplicitMax
    ? Number(entry!.max_score)
    : DEFAULT_MANUAL_MAX_SCORE;

  if (hasExplicitMax && (!Number.isFinite(effectiveMax) || effectiveMax <= 0)) {
    return {
      valid: false,
      error: 'Điểm tối đa phải lớn hơn 0.',
      effectiveMax: DEFAULT_MANUAL_MAX_SCORE,
    };
  }

  const hasScore =
    entry?.score !== undefined &&
    entry?.score !== null &&
    !Number.isNaN(entry.score);
  if (!hasScore) {
    return { valid: true, error: null, effectiveMax };
  }

  const score = Number(entry!.score);
  if (!Number.isFinite(score) || score < 0) {
    return {
      valid: false,
      error: 'Điểm đạt không được nhỏ hơn 0.',
      effectiveMax,
    };
  }

  if (!allowBonus && score > effectiveMax) {
    return {
      valid: false,
      error: hasExplicitMax
        ? `Điểm đạt (${score}) vượt quá điểm tối đa (${effectiveMax}). Bật "Điểm thưởng" nếu muốn cho điểm vượt thang.`
        : `Điểm đạt (${score}) vượt quá thang mặc định (${DEFAULT_MANUAL_MAX_SCORE}). Hãy nhập "Điểm tối đa" hoặc bật "Điểm thưởng".`,
      effectiveMax,
    };
  }

  return { valid: true, error: null, effectiveMax };
}

export function validateAllManualScores(
  manualEvals: Record<string, ReadingManualEvaluationEntry> | undefined,
  bonusFlagsByActivityId: Record<string, boolean> = {}
): Record<string, ManualScoreValidationResult> {
  const results: Record<string, ManualScoreValidationResult> = {};
  const entries = manualEvals ?? {};
  for (const [actId, entry] of Object.entries(entries)) {
    results[actId] = validateManualScoreEntry(entry, {
      allowBonus: Boolean(bonusFlagsByActivityId[actId]),
    });
  }
  return results;
}
