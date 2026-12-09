import { decodeBasicHtmlEntities, type StoryBlock } from './readingStoryParser';

function normalizeForEvidenceLookup(raw: string): string {
  const decoded = decodeBasicHtmlEntities(String(raw ?? ''));
  return decoded
    .replace(/<(?:sup|sub)\b[^>]*>[\s\S]*?<\/(?:sup|sub)>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\*\*/g, '')
    .replace(/\*/g, '')
    .replace(/[’‘`]/g, "'")
    .replace(/[“”]/g, '"')
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractContentTokens(normalized: string): string[] {
  return normalized
    .split(/\s+/)
    .map((t) => t.replace(/^'+|'+$/g, ''))
    .filter((t) => t.length >= 3);
}

/**
 * Tìm index của block (paragraph hoặc callout) khớp nhất với đoạn bằng chứng hoặc giải thích.
 * Pass 1: Khớp chính xác chuỗi con đã chuẩn hóa (bỏ thẻ <sup>, dấu câu thừa).
 * Pass 2: Fallback theo tỷ lệ trùng lặp từ khóa nội dung (>= 3 từ và >= 55% query tokens).
 */
export function findEvidenceBlockIndex(
  blocks: StoryBlock[],
  evidenceQuery: string
): number | null {
  const queryNorm = normalizeForEvidenceLookup(evidenceQuery);
  if (!queryNorm || queryNorm.length < 4) return null;

  // Pass 1: Exact substring match on paragraph / callout blocks
  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i];
    if (blk.kind !== 'paragraph' && blk.kind !== 'callout') continue;
    const blkNorm = normalizeForEvidenceLookup(blk.text);
    if (!blkNorm) continue;
    if (blkNorm.includes(queryNorm)) {
      return i;
    }
  }

  // Pass 2: Best content-token overlap (handles slightly edited explanations / ellipses)
  const queryTokens = Array.from(new Set(extractContentTokens(queryNorm)));
  if (queryTokens.length < 3) return null;

  let bestIdx: number | null = null;
  let bestScore = 0;

  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i];
    if (blk.kind !== 'paragraph' && blk.kind !== 'callout') continue;
    const blkNorm = normalizeForEvidenceLookup(blk.text);
    if (!blkNorm) continue;

    const blkTokenSet = new Set(extractContentTokens(blkNorm));
    let matchedCount = 0;
    for (const qt of queryTokens) {
      if (blkTokenSet.has(qt)) matchedCount += 1;
    }

    const ratio = matchedCount / queryTokens.length;
    if (matchedCount >= 3 && ratio >= 0.55) {
      // Favor higher ratio first, then more matched tokens
      const score = ratio * 100 + matchedCount;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
  }

  return bestIdx;
}
