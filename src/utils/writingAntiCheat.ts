import type {
  AiRiskLevel,
  WritingAnnotation,
  WritingCriteriaScores,
  WritingRequiredItem,
  WritingTelemetry,
} from '../types';

export const BASE64_IMAGE_BLOCK_MESSAGE =
  'Không được lưu ảnh Base64 vào cơ sở dữ liệu (tránh đầy dung lượng Free Tier). Vui lòng dùng link ảnh ngoài (GitHub Releases, Imgur hoặc URL trực tiếp) hoặc bảng số liệu Markdown.';

const BLOCKED_INPUT_TYPES = new Set([
  'insertFromPaste',
  'insertFromPasteAsQuotation',
  'insertFromDrop',
  'insertReplacementText',
]);

export function isBlockedBase64ImageUrl(url?: string | null): boolean {
  if (!url) return false;
  return /^\s*data:image\//i.test(url);
}

export function assertNoBase64ImageUrl(url?: string | null): void {
  if (isBlockedBase64ImageUrl(url)) {
    throw new Error(BASE64_IMAGE_BLOCK_MESSAGE);
  }
}

export function isBlockedBeforeInputType(inputType?: string | null): boolean {
  if (!inputType) return false;
  return BLOCKED_INPUT_TYPES.has(inputType);
}

export function countWritingWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  const tokens = cleaned.match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g);
  return tokens ? tokens.length : 0;
}

export function detectUsedRequiredItems(
  essayText: string,
  requiredItems: readonly WritingRequiredItem[]
): string[] {
  if (!essayText.trim() || requiredItems.length === 0) return [];
  const lower = essayText.toLowerCase().replace(/\s+/g, ' ');
  const used: string[] = [];

  for (const item of requiredItems) {
    const phrase = item.phrase.trim();
    if (!phrase) continue;
    // Allow variants separated by "/" inside phrase
    const alts = phrase
      .split(/\s*\/\s*/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (alts.some((alt) => lower.includes(alt))) {
      used.push(item.id);
    }
  }
  return used;
}

export function roundToHalfBand(raw: number): number {
  const clamped = Math.max(0, Math.min(9, raw));
  return Math.round(clamped * 2) / 2;
}

export function computeIeltsWritingOverallBand(
  scores: Pick<
    WritingCriteriaScores,
    | 'task_achievement'
    | 'coherence_cohesion'
    | 'lexical_resource'
    | 'grammar_accuracy'
  >
): number {
  const vals = [
    scores.task_achievement,
    scores.coherence_cohesion,
    scores.lexical_resource,
    scores.grammar_accuracy,
  ].filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));

  if (vals.length === 0) return 0;
  const avg = vals.reduce((sum, v) => sum + v, 0) / vals.length;
  // IELTS rounding rule: .25 rounds up to .5, .75 rounds up to next whole band
  return Math.min(9, Math.round(avg * 2 + 0.0001) / 2);
}

export function computeErrorSummaryCounts(
  annotations: readonly WritingAnnotation[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const ann of annotations) {
    const code = ann.tag_code.trim().toUpperCase();
    if (!code) continue;
    counts[code] = (counts[code] ?? 0) + 1;
  }
  return counts;
}

/**
 * Multi-layer AI & Copy Integrity evaluator:
 * Detects blocked pastes, sudden burst inserts (extensions), excessive tab switching,
 * and secondary-screen copying (long essay >= 150 words with edit_ratio < 3% and robotic steady WPM).
 */
export function evaluateAiIntegrityRisk(
  telemetry: Omit<WritingTelemetry, 'ai_risk_level' | 'ai_risk_reasons'>,
  wordCount: number
): { ai_risk_level: AiRiskLevel; ai_risk_reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;

  if (telemetry.blocked_paste_count >= 1) {
    reasons.push(
      `Đã chặn ${telemetry.blocked_paste_count} lần cố gắng dán (Paste / Drop) văn bản từ bên ngoài.`
    );
    score += telemetry.blocked_paste_count >= 3 ? 3 : 2;
  }

  if (telemetry.burst_insert_events >= 1) {
    reasons.push(
      `Phát hiện ${telemetry.burst_insert_events} lần chèn chuỗi ký tự dài đột ngột (dấu hiệu extension / công cụ gõ tự động).`
    );
    score += 3;
  }

  if (telemetry.tab_switch_count >= 3 || telemetry.away_seconds >= 90) {
    reasons.push(
      `Rời khỏi cửa sổ thi ${telemetry.tab_switch_count} lần (tổng ${telemetry.away_seconds}s ở ngoài tab).`
    );
    score += telemetry.tab_switch_count >= 5 || telemetry.away_seconds >= 180 ? 2 : 1;
  }

  // Secondary-screen ChatGPT copying heuristic
  if (wordCount >= 150 && telemetry.edit_ratio < 0.03) {
    // Check if WPM buckets are suspiciously steady
    const nonZeroWpms = telemetry.wpm_buckets
      .map((b) => b.wpm)
      .filter((w) => w > 5);
    let lowVariance = false;
    if (nonZeroWpms.length >= 3) {
      const mean = nonZeroWpms.reduce((s, w) => s + w, 0) / nonZeroWpms.length;
      const variance =
        nonZeroWpms.reduce((s, w) => s + (w - mean) ** 2, 0) / nonZeroWpms.length;
      const stdDev = Math.sqrt(variance);
      if (mean > 20 && stdDev / mean < 0.16) {
        lowVariance = true;
      }
    }

    if (lowVariance) {
      reasons.push(
        `Bài dài ${wordCount} từ nhưng tỷ lệ sửa xóa cực thấp (${(
          telemetry.edit_ratio * 100
        ).toFixed(
          1
        )}% < 3%) kèm nhịp gõ đều tăm tắp — dấu hiệu nhìn màn hình phụ/điện thoại chép lại.`
      );
      score += 3;
    } else {
      reasons.push(
        `Bài dài ${wordCount} từ với tỷ lệ xóa sửa rất thấp (${(
          telemetry.edit_ratio * 100
        ).toFixed(1)}% < 3%).`
      );
      score += 2;
    }
  }

  let ai_risk_level: AiRiskLevel = 'low';
  if (score >= 4) ai_risk_level = 'high';
  else if (score >= 2) ai_risk_level = 'medium';

  return { ai_risk_level, ai_risk_reasons: reasons };
}

export function createEmptyTelemetry(): WritingTelemetry {
  return {
    active_typing_seconds: 0,
    total_keystrokes: 0,
    backspace_delete_count: 0,
    edit_ratio: 0,
    blocked_paste_count: 0,
    burst_insert_events: 0,
    tab_switch_count: 0,
    away_seconds: 0,
    wpm_buckets: [],
    ai_risk_level: 'low',
    ai_risk_reasons: [],
  };
}
