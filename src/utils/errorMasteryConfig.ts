export const ERROR_MASTERY_THRESHOLD_KEY = 'toeic_error_mastery_threshold_v1';
export const MASTERY_THRESHOLD_EVENT = 'toeic:mastery-threshold-changed';

export type ErrorMasteryThreshold = 1 | 2 | 3;

export function normalizeMasteryThreshold(raw: unknown): ErrorMasteryThreshold {
  const num = Number(raw);
  if (num === 1 || num === 3) return num;
  return 2;
}

export function hasExplicitLocalMasteryThreshold(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(ERROR_MASTERY_THRESHOLD_KEY);
    return raw === '1' || raw === '2' || raw === '3';
  } catch {
    return false;
  }
}

export function getErrorMasteryThreshold(): ErrorMasteryThreshold {
  if (typeof window === 'undefined') return 2;
  try {
    const raw = window.localStorage.getItem(ERROR_MASTERY_THRESHOLD_KEY);
    if (raw === '1') return 1;
    if (raw === '3') return 3;
  } catch {
    // ignore storage read errors
  }
  return 2;
}

export function setErrorMasteryThreshold(threshold: ErrorMasteryThreshold | number): void {
  const safe: ErrorMasteryThreshold = normalizeMasteryThreshold(threshold);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ERROR_MASTERY_THRESHOLD_KEY, String(safe));
    window.dispatchEvent(
      new CustomEvent(MASTERY_THRESHOLD_EVENT, { detail: safe })
    );
  } catch {
    // ignore storage write errors
  }
}

export function formatErrorMasteryProgress(
  consecutiveCorrect: number | null | undefined,
  thresholdInput?: number | null
): {
  consecutive: number;
  threshold: number;
  remaining: number;
  isMastered: boolean;
  dots: string;
  label: string;
} {
  const threshold = Math.max(
    1,
    Math.min(5, thresholdInput ?? getErrorMasteryThreshold())
  );
  const consecutive = Math.max(0, Math.min(threshold, consecutiveCorrect ?? 0));
  const remaining = Math.max(0, threshold - consecutive);
  const isMastered = consecutive >= threshold;
  const dots = '●'.repeat(consecutive) + '○'.repeat(remaining);
  return {
    consecutive,
    threshold,
    remaining,
    isMastered,
    dots,
    label: `Tiến độ xoá lỗi: ${dots} (${consecutive}/${threshold} lần đúng)`,
  };
}
