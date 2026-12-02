import type { GitHubReleaseAsset } from '../services/audioUrlService';
import type { EditableQuestionDraft } from './bulkParser';

export interface AudioMappingProposal {
  questionIdx: number;
  sourceLabel: string;
  questionNumberKey: string | null;
  part: number;
  selectedAssetUrl: string | null;
  selectedAssetName: string | null;
  status: 'matched' | 'unmatched';
  statusNote: string;
}

function stripYearAndTestPrefixes(raw: string): string {
  return raw
    // Bỏ năm 2020-2029 (kể cả ETS2022, ETS_2024)
    .replace(/\b(?:ets[\s_-]*)?202\d\b/gi, ' ')
    // Bỏ Test 1, T1, Vol 3, Set 2, Part 2, P2, LC1
    .replace(/\b(?:test|vol|set|part|lc|t|p)[\s_-]*\d{1,2}\b/gi, ' ')
    .trim();
}

function normalizeSingleNum(numStr: string): string {
  const n = Number(numStr);
  return Number.isFinite(n) && n > 0 ? String(n) : numStr.replace(/^0+/, '') || numStr;
}

/**
 * Trích xuất số câu TOEIC gốc chuẩn hóa từ câu hỏi (ưu tiên source_label, sau đó question_text).
 * VD: "ETS 2022 - Test 1 - Q09" -> "9", "Q32-34" -> "32-34".
 */
export function extractQuestionOriginalKey(
  q: Pick<EditableQuestionDraft, 'source_label' | 'question_text'>
): string | null {
  const sources = [q.source_label ?? '', q.question_text ?? ''];

  for (const rawSrc of sources) {
    if (!rawSrc.trim()) continue;
    const cleaned = stripYearAndTestPrefixes(rawSrc);

    // 1) Dải câu: Q32-34, 32–34, 32_34
    const rangeMatch = cleaned.match(/\b0?(\d{1,3})\s*[-–—_]\s*0?(\d{1,3})\b/);
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      if (a >= 1 && b <= 200 && b > a && b - a <= 4) {
        return `${a}-${b}`;
      }
    }

    // 2) Nhãn tường minh Q09, Question 9, Câu 9
    const explicitMatch = cleaned.match(
      /(?:^|[^a-z0-9])(?:q|question|câu)[\s._-]*0?(\d{1,3})\b/i
    );
    if (explicitMatch) {
      const n = Number(explicitMatch[1]);
      if (n >= 1 && n <= 200) return String(n);
    }

    // 3) Số đứng cuối sau dấu gạch ngang hoặc đầu câu: "- 09", "9."
    const fallbackMatch =
      cleaned.match(/(?:[-–—]|^)\s*0?(\d{1,3})\s*$/) ??
      cleaned.match(/^\s*0?(\d{1,3})\s*[.:)]/);
    if (fallbackMatch) {
      const n = Number(fallbackMatch[1]);
      if (n >= 1 && n <= 200) return String(n);
    }
  }

  return null;
}

/**
 * Trích xuất số câu / dải câu chuẩn hóa từ tên file Audio (hoặc URL).
 * VD: "ETS2022_Test1_Q09.mp3" -> key: "9", "32-34.mp3" -> key: "32-34", rangeStart: 32, rangeEnd: 34.
 */
export function extractAudioFileKey(urlOrFilename: string): {
  fileName: string;
  key: string | null;
  rangeStart: number | null;
  rangeEnd: number | null;
} {
  const withoutQuery = urlOrFilename.trim().split('?')[0].split('#')[0];
  const fileName = withoutQuery.split('/').pop() || withoutQuery;
  const baseName = fileName.replace(/\.(mp3|wav|m4a|ogg|aac)$/i, '');
  const cleaned = stripYearAndTestPrefixes(baseName);

  // 1) Dải số: 32-34, 32_34, Q32-34
  const rangeMatch = cleaned.match(/(?:^|\D)0?(\d{1,3})\s*[-–—_]\s*0?(\d{1,3})(?:$|\D)/);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    if (a >= 1 && b <= 200 && b > a && b - a <= 4) {
      return {
        fileName,
        key: `${a}-${b}`,
        rangeStart: a,
        rangeEnd: b,
      };
    }
  }

  // 2) Số đơn: Q09, question_9, 09, 9
  const explicitMatch = cleaned.match(/(?:q|question|câu)[\s._-]*0?(\d{1,3})\b/i);
  if (explicitMatch) {
    const n = Number(explicitMatch[1]);
    if (n >= 1 && n <= 200) {
      return { fileName, key: String(n), rangeStart: n, rangeEnd: n };
    }
  }

  const singleMatches = cleaned.match(/\b0?(\d{1,3})\b/g);
  if (singleMatches && singleMatches.length > 0) {
    const last = singleMatches[singleMatches.length - 1];
    const norm = normalizeSingleNum(last);
    const n = Number(norm);
    if (n >= 1 && n <= 200) {
      return { fileName, key: norm, rangeStart: n, rangeEnd: n };
    }
  }

  return { fileName, key: null, rangeStart: null, rangeEnd: null };
}

/**
 * Khớp chính xác theo số câu gốc (Exact Match Only — tuyệt đối không khớp theo index mảng).
 */
export function buildAudioMappingProposals(
  questions: EditableQuestionDraft[],
  assets: GitHubReleaseAsset[]
): AudioMappingProposal[] {
  const parsedAssets = assets.map((asset) => ({
    asset,
    parsed: extractAudioFileKey(asset.name),
  }));

  const proposals: AudioMappingProposal[] = [];

  questions.forEach((q, qIdx) => {
    if (q.part < 1 || q.part > 4) return;

    const qKey = extractQuestionOriginalKey(q);
    let matchedAsset: GitHubReleaseAsset | null = null;

    if (qKey) {
      if (qKey.includes('-')) {
        const hit = parsedAssets.find((a) => a.parsed.key === qKey);
        matchedAsset = hit?.asset ?? null;
      } else {
        const qNum = Number(qKey);
        // Ưu tiên khớp chính xác số đơn ("9" === "9")
        const exactHit = parsedAssets.find((a) => a.parsed.key === qKey);
        if (exactHit) {
          matchedAsset = exactHit.asset;
        } else if (q.part === 3 || q.part === 4) {
          // Với Part 3/4, cho phép khớp nếu số câu nằm trong dải (VD: 32, 33, 34 -> 32-34.mp3)
          const rangeHit = parsedAssets.find(
            (a) =>
              a.parsed.rangeStart !== null &&
              a.parsed.rangeEnd !== null &&
              a.parsed.rangeEnd > a.parsed.rangeStart &&
              qNum >= a.parsed.rangeStart &&
              qNum <= a.parsed.rangeEnd
          );
          matchedAsset = rangeHit?.asset ?? null;
        }
      }
    }

    if (matchedAsset) {
      proposals.push({
        questionIdx: qIdx,
        sourceLabel: q.source_label || `Câu ${qIdx + 1}`,
        questionNumberKey: qKey,
        part: q.part,
        selectedAssetUrl: matchedAsset.downloadUrl,
        selectedAssetName: matchedAsset.name,
        status: 'matched',
        statusNote: 'Khớp chính xác',
      });
    } else {
      proposals.push({
        questionIdx: qIdx,
        sourceLabel: q.source_label || `Câu ${qIdx + 1}`,
        questionNumberKey: qKey,
        part: q.part,
        selectedAssetUrl: q.audio_url ?? null,
        selectedAssetName: null,
        status: 'unmatched',
        statusNote: qKey
          ? `Chưa tìm thấy file khớp cho Câu ${qKey}`
          : 'Chưa xác định được số câu gốc',
      });
    }
  });

  return proposals;
}
