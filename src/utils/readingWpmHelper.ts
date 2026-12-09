/**
 * Bộ helper thuần xử lý Timed Reading (WPM), định dạng thời gian đọc
 * và chuyển đổi Markdown bài đọc MinerU thành văn bản thuần để đối chiếu bằng chứng.
 */

export const MIN_TIMED_READING_SECONDS = 5;
export const MAX_VALID_WPM = 1200;

export function calculateReadingWpm(
  wordCount: number,
  durationSeconds: number
): number {
  const words = Math.floor(Number(wordCount) || 0);
  const secs = Math.floor(Number(durationSeconds) || 0);
  if (words <= 0 || secs < MIN_TIMED_READING_SECONDS) {
    return 0;
  }
  const raw = Math.round((words / secs) * 60);
  return Math.min(MAX_VALID_WPM, Math.max(1, raw));
}

export function formatReadingDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  if (safe === 0) return '0s';
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem === 0 ? `${mins}p` : `${mins}p ${String(rem).padStart(2, '0')}s`;
}

export function formatStopwatchClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function computeAverageReadingWpm(
  items: Array<{ reading_wpm?: number | null }>
): number {
  const valid = items
    .map((item) => Number(item.reading_wpm ?? 0))
    .filter((w) => Number.isFinite(w) && w > 0);
  if (valid.length === 0) return 0;
  return Math.round(valid.reduce((sum, w) => sum + w, 0) / valid.length);
}

/**
 * Loại bỏ cú pháp Markdown ảnh, heading, bold/italic, code và HTML
 * để giữ nguyên câu chữ gốc phục vụ đối chiếu bằng chứng (Remediation).
 */
export function stripMarkdownForEvidenceMatching(markdown: string): string {
  return String(markdown ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<small\b[^>]*>\s*<span\b[^>]*page_footnote[^>]*>[\s\S]*?<\/span>\s*<\/small>/gi, ' ')
    .replace(/<(?:sup|sub)\b[^>]*>[\s\S]*?<\/(?:sup|sub)>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__|\*|_|`)/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
