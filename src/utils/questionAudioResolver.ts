import type { QuestionRecord } from '../types';
import {
  getSavedAudioBaseUrl,
  isSupportedAudioFilename,
  resolveAudioUrl,
  type GitHubReleaseAsset,
} from '../services/audioUrlService';
import { extractAudioFileKey } from './audioMapping';
import { extractScriptFromExplanation } from './listeningScriptParser';

export interface CanonicalQuestionCode {
  fullCode: string | null;
  testCode: string | null;
  qKey: string | null;
  year: string | null;
  testNum: string | null;
}

export interface WorkspaceQuestionLookup {
  byId: Map<string, QuestionRecord>;
  byFullCode: Map<string, QuestionRecord[]>;
  byTestCode: Map<string, QuestionRecord[]>;
  bySourceNorm: Map<string, QuestionRecord[]>;
}

export interface ResolvedRealAudioResult {
  audioUrl: string | null;
  audioSource: 'direct' | 'base_url' | 'workspace_match' | 'github_release' | 'missing';
  inheritedScript: string | null;
  matchedQuestionId: string | null;
}

export interface ParsedBulkScriptEntry {
  qKey: string;
  canonicalCode?: string | null;
  rawHeader: string;
  script: string;
}

export function formatCanonicalCodeLabel(code: CanonicalQuestionCode): string | null {
  if (code.fullCode) return code.fullCode.toUpperCase();
  if (code.testCode) return code.testCode.toUpperCase();
  if (code.qKey) return `Q${code.qKey}`;
  return null;
}

export function isRealHttpAudioUrl(url?: string | null): boolean {
  const clean = String(url ?? '').trim();
  if (!clean) return false;
  if (/^(?:tts:\/\/|data:(?:audio|video)\/)/i.test(clean)) return false;
  if (/^blob:/i.test(clean)) return true;
  if (/^\/audio\/.+\.(?:mp3|m4a|wav|ogg|aac|webm)(?:\?.*)?$/i.test(clean)) return true;
  return /^https?:\/\/.+/i.test(clean);
}

export function isRelativeAudioAssetRef(url?: string | null): boolean {
  const clean = String(url ?? '').trim();
  if (!clean) return false;
  if (/^(?:tts:\/\/|data:|https?:\/\/)/i.test(clean)) return false;
  return isSupportedAudioFilename(clean);
}

function normalizeLabelKey(label?: string | null): string {
  return String(label ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Trích xuất mã định danh chuẩn từ source_label / question_text / tên file audio.
 * VD: "ETS 2022 - Test 1 - Q07" | "2022-T1-Q7" | "[Listening Part 2] Nghe audio 2022-T1-Q7..."
 * -> { fullCode: "2022-t1-q7", testCode: "t1-q7", qKey: "7", year: "2022", testNum: "1" }
 */
export function extractCanonicalQuestionCode(
  sourceLabel?: string | null,
  questionText?: string | null,
  audioUrl?: string | null
): CanonicalQuestionCode {
  const candidates = [
    String(sourceLabel ?? ''),
    String(questionText ?? ''),
    isRelativeAudioAssetRef(audioUrl) || isRealHttpAudioUrl(audioUrl)
      ? String(audioUrl ?? '').split('?')[0].split('#')[0].split('/').pop() ?? ''
      : '',
  ].filter(Boolean);

  let bestPartial: CanonicalQuestionCode | null = null;
  let globalYear: string | null = null;
  let globalTestNum: string | null = null;
  let globalQKey: string | null = null;

  for (const raw of candidates) {
    const clean = raw
      .replace(/\.(mp3|m4a|wav|ogg|aac|webm)$/i, '')
      .replace(/\[?\s*listening\s+part\s*[1-4]\s*\]?/gi, ' ');

    // Direct compact code: 2022-T1-Q7, 2022_T1_32-34, ETS2022-Test1-Q21
    const compactMatch = clean.match(
      /(?:ets[\s_-]*)?(202\d)[\s_.\-/–—]+(?:test|t)[\s_.\-/]*0?(\d{1,2})[\s_.\-/–—]+(?:q|question|câu)?[\s_.\-]*0?(\d{1,3}(?:[-–—]0?\d{1,3})?)\b/i
    );
    if (compactMatch) {
      const year = compactMatch[1];
      const testNum = String(Number(compactMatch[2]));
      const qKeyRaw = compactMatch[3].replace(/[–—]/g, '-');
      const qKey = qKeyRaw.includes('-')
        ? qKeyRaw
            .split('-')
            .map((p) => String(Number(p)))
            .join('-')
        : String(Number(qKeyRaw));
      return {
        fullCode: `${year}-t${testNum}-q${qKey}`,
        testCode: `t${testNum}-q${qKey}`,
        qKey,
        year,
        testNum,
      };
    }

    const yearMatch = clean.match(/\b(?:ets[\s_-]*)?(202\d)\b/i);
    const testMatch = clean.match(/\b(?:test|set|vol|t)[\s_.\-]*0?(\d{1,2})\b/i);
    const audioParsed = extractAudioFileKey(clean);

    let qKey = audioParsed.key;
    if (!qKey) {
      const qMatch =
        clean.match(/\b(?:q|question|câu)[\s_.\-]*0?(\d{1,3}(?:[-–—]0?\d{1,3})?)\b/i) ??
        clean.match(/(?:[-–—]|^)\s*0?(\d{1,3})\s*$/);
      if (qMatch?.[1]) {
        const rawNum = qMatch[1].replace(/[–—]/g, '-');
        qKey = rawNum.includes('-')
          ? rawNum
              .split('-')
              .map((p) => String(Number(p)))
              .join('-')
          : String(Number(rawNum));
      }
    }

    const year = yearMatch?.[1] ?? null;
    const testNum = testMatch?.[1] ? String(Number(testMatch[1])) : null;
    if (year && !globalYear) globalYear = year;
    if (testNum && !globalTestNum) globalTestNum = testNum;
    if (qKey && !globalQKey) globalQKey = qKey;

    if (qKey) {
      const cur: CanonicalQuestionCode = {
        fullCode: year && testNum ? `${year}-t${testNum}-q${qKey}` : null,
        testCode: testNum ? `t${testNum}-q${qKey}` : null,
        qKey,
        year,
        testNum,
      };
      if (cur.fullCode) return cur;
      if (
        !bestPartial ||
        (cur.testCode && !bestPartial.testCode)
      ) {
        bestPartial = cur;
      }
    }
  }

  if (globalQKey) {
    return {
      fullCode:
        globalYear && globalTestNum
          ? `${globalYear}-t${globalTestNum}-q${globalQKey}`
          : bestPartial?.fullCode ?? null,
      testCode: globalTestNum
        ? `t${globalTestNum}-q${globalQKey}`
        : bestPartial?.testCode ?? null,
      qKey: globalQKey,
      year: globalYear,
      testNum: globalTestNum,
    };
  }

  return bestPartial ?? { fullCode: null, testCode: null, qKey: null, year: null, testNum: null };
}

function scoreQuestionRichness(q: QuestionRecord): number {
  let score = 0;
  if (isRealHttpAudioUrl(q.audio_url)) score += 10;
  else if (isRelativeAudioAssetRef(q.audio_url)) score += 4;
  if (q.audio_script?.trim()) score += 6;
  if (q.explanation?.trim()) score += 1;
  return score;
}

export function buildWorkspaceQuestionLookup(
  questions: readonly QuestionRecord[]
): WorkspaceQuestionLookup {
  const byId = new Map<string, QuestionRecord>();
  const byFullCode = new Map<string, QuestionRecord[]>();
  const byTestCode = new Map<string, QuestionRecord[]>();
  const bySourceNorm = new Map<string, QuestionRecord[]>();

  const sorted = [...questions].sort(
    (a, b) => scoreQuestionRichness(b) - scoreQuestionRichness(a)
  );

  for (const q of sorted) {
    if (!byId.has(q.id)) byId.set(q.id, q);
    const code = extractCanonicalQuestionCode(q.source_label, q.question_text, q.audio_url);
    if (code.fullCode) {
      const list = byFullCode.get(code.fullCode) ?? [];
      list.push(q);
      byFullCode.set(code.fullCode, list);
    }
    if (code.testCode) {
      const list = byTestCode.get(code.testCode) ?? [];
      list.push(q);
      byTestCode.set(code.testCode, list);
    }
    const srcNorm = normalizeLabelKey(q.source_label);
    if (srcNorm) {
      const list = bySourceNorm.get(srcNorm) ?? [];
      list.push(q);
      bySourceNorm.set(srcNorm, list);
    }
  }

  return { byId, byFullCode, byTestCode, bySourceNorm };
}

function tryResolveDirectRealAudio(
  rawUrl?: string | null
): { url: string | null; source: 'direct' | 'base_url' | null } {
  if (!rawUrl) return { url: null, source: null };
  if (isRealHttpAudioUrl(rawUrl)) {
    return { url: rawUrl.trim(), source: 'direct' };
  }
  if (isRelativeAudioAssetRef(rawUrl)) {
    const base = getSavedAudioBaseUrl();
    if (base) {
      const resolved = resolveAudioUrl(rawUrl, base);
      if (isRealHttpAudioUrl(resolved)) {
        return { url: resolved, source: 'base_url' };
      }
    }
  }
  return { url: null, source: null };
}

function matchGitHubAssetForTarget(
  target: {
    part: number;
    source_label?: string | null;
    question_text?: string | null;
    audio_url?: string | null;
  },
  assets: readonly GitHubReleaseAsset[]
): string | null {
  if (!assets || assets.length === 0) return null;

  // 1) Khớp tên file trực tiếp nếu target đang lưu tên file tương đối (VD: "2022-T1-Q7.mp3")
  if (isRelativeAudioAssetRef(target.audio_url)) {
    const relName = String(target.audio_url)
      .trim()
      .split('/')
      .pop()
      ?.toLowerCase();
    if (relName) {
      const exactFile = assets.find((a) => a.name.toLowerCase() === relName);
      if (exactFile && isRealHttpAudioUrl(exactFile.downloadUrl)) {
        return exactFile.downloadUrl;
      }
    }
  }

  const targetCode = extractCanonicalQuestionCode(
    target.source_label,
    target.question_text,
    target.audio_url
  );
  if (!targetCode.qKey) return null;

  const parsedAssets = assets.map((asset) => ({
    asset,
    code: extractCanonicalQuestionCode(asset.name, '', asset.name),
    fileKey: extractAudioFileKey(asset.name),
  }));

  // 2) Full code exact match (year + test + qKey)
  if (targetCode.fullCode) {
    const hit = parsedAssets.find(
      (a) => a.code.fullCode === targetCode.fullCode
    );
    if (hit && isRealHttpAudioUrl(hit.asset.downloadUrl)) {
      return hit.asset.downloadUrl;
    }
  }

  // 3) Test code match (t1-q7, provided year isn't conflicting)
  if (targetCode.testCode) {
    const hit = parsedAssets.find(
      (a) =>
        a.code.testCode === targetCode.testCode &&
        (!targetCode.year || !a.code.year || a.code.year === targetCode.year)
    );
    if (hit && isRealHttpAudioUrl(hit.asset.downloadUrl)) {
      return hit.asset.downloadUrl;
    }
  }

  // 4) Single qKey or Part 3/4 range match (only if neither year nor testNum conflicts)
  const compatible = (aCode: CanonicalQuestionCode) => {
    if (targetCode.year && aCode.year && targetCode.year !== aCode.year) return false;
    if (targetCode.testNum && aCode.testNum && targetCode.testNum !== aCode.testNum) return false;
    return true;
  };

  const singleHit = parsedAssets.find(
    (a) => compatible(a.code) && a.fileKey.key === targetCode.qKey
  );
  if (singleHit && isRealHttpAudioUrl(singleHit.asset.downloadUrl)) {
    return singleHit.asset.downloadUrl;
  }

  if ((target.part === 3 || target.part === 4) && !targetCode.qKey.includes('-')) {
    const qNum = Number(targetCode.qKey);
    if (Number.isFinite(qNum)) {
      const rangeHit = parsedAssets.find(
        (a) =>
          compatible(a.code) &&
          a.fileKey.rangeStart !== null &&
          a.fileKey.rangeEnd !== null &&
          a.fileKey.rangeEnd > a.fileKey.rangeStart &&
          qNum >= a.fileKey.rangeStart &&
          qNum <= a.fileKey.rangeEnd
      );
      if (rangeHit && isRealHttpAudioUrl(rangeHit.asset.downloadUrl)) {
        return rangeHit.asset.downloadUrl;
      }
    }
  }

  return null;
}

/**
 * Cơ chế 3 tầng lấy đúng Audio gốc & Audio Script của câu hỏi Listening.
 * Tuyệt đối KHÔNG fallback sang tts:// hay window.speechSynthesis.
 */
export function resolveQuestionRealAudioAndScript(
  target: {
    id?: string;
    question_id?: string | null;
    part: number;
    source_label?: string | null;
    question_text?: string | null;
    audio_url?: string | null;
    audio_script?: string | null;
  },
  lookup?: WorkspaceQuestionLookup | null,
  githubAssets?: readonly GitHubReleaseAsset[] | null
): ResolvedRealAudioResult {
  if (target.part > 4) {
    return {
      audioUrl: null,
      audioSource: 'missing',
      inheritedScript: null,
      matchedQuestionId: null,
    };
  }

  // Tier 1: Direct URL or relative filename resolved with saved audio base URL
  const tier1 = tryResolveDirectRealAudio(target.audio_url);
  let audioUrl: string | null = tier1.url;
  let audioSource: ResolvedRealAudioResult['audioSource'] =
    tier1.source ?? 'missing';
  let inheritedScript: string | null = target.audio_script?.trim() || null;
  let matchedQuestionId: string | null = null;

  // Tier 2: Cross-lookup across workspace questions by question_id or canonical code
  if (lookup) {
    const candidates: QuestionRecord[] = [];
    const lookupId = target.question_id ?? target.id;
    if (lookupId) {
      const directQ = lookup.byId.get(lookupId);
      if (directQ) candidates.push(directQ);
    }

    const code = extractCanonicalQuestionCode(
      target.source_label,
      target.question_text,
      target.audio_url
    );
    if (code.fullCode) {
      for (const c of lookup.byFullCode.get(code.fullCode) ?? []) {
        if (c.part === target.part && !candidates.some((x) => x.id === c.id)) {
          candidates.push(c);
        }
      }
    }
    if (code.testCode) {
      for (const c of lookup.byTestCode.get(code.testCode) ?? []) {
        if (c.part === target.part && !candidates.some((x) => x.id === c.id)) {
          candidates.push(c);
        }
      }
    }
    const srcNorm = normalizeLabelKey(target.source_label);
    if (srcNorm) {
      for (const c of lookup.bySourceNorm.get(srcNorm) ?? []) {
        if (c.part === target.part && !candidates.some((x) => x.id === c.id)) {
          candidates.push(c);
        }
      }
    }

    for (const mate of candidates) {
      if (!audioUrl) {
        const mateAudio = tryResolveDirectRealAudio(mate.audio_url);
        if (mateAudio.url) {
          audioUrl = mateAudio.url;
          audioSource = 'workspace_match';
          matchedQuestionId = mate.id;
        }
      }
      if (!inheritedScript) {
        const mateDirect = mate.audio_script?.trim();
        const mateExpScript = extractScriptFromExplanation(mate.explanation);
        if (mateDirect) {
          inheritedScript = mateDirect;
          if (!matchedQuestionId) matchedQuestionId = mate.id;
        } else if (mateExpScript) {
          inheritedScript = mateExpScript;
          if (!matchedQuestionId) matchedQuestionId = mate.id;
        }
      }
      if (audioUrl && inheritedScript) break;
    }
  }

  // Tier 3: Match against GitHub Releases assets via canonical code
  if (!audioUrl && githubAssets && githubAssets.length > 0) {
    const ghUrl = matchGitHubAssetForTarget(target, githubAssets);
    if (ghUrl && isRealHttpAudioUrl(ghUrl)) {
      audioUrl = ghUrl;
      audioSource = 'github_release';
    }
  }

  return {
    audioUrl,
    audioSource,
    inheritedScript,
    matchedQuestionId,
  };
}

export function resolveCrossQuestionScript(
  target: {
    id?: string;
    question_id?: string | null;
    part: number;
    source_label?: string | null;
    question_text?: string | null;
    audio_url?: string | null;
    audio_script?: string | null;
    explanation?: string | null;
  },
  lookup?: WorkspaceQuestionLookup | null
): { script: string; matchedQuestionId: string | null; canonicalCode: string | null } {
  const codeObj = extractCanonicalQuestionCode(
    target.source_label,
    target.question_text,
    target.audio_url
  );
  const canonicalCode = formatCanonicalCodeLabel(codeObj);
  const direct = target.audio_script?.trim();
  if (direct) {
    return { script: direct, matchedQuestionId: target.id ?? null, canonicalCode };
  }
  const fromSelfExp = extractScriptFromExplanation(target.explanation);
  if (fromSelfExp) {
    return { script: fromSelfExp, matchedQuestionId: target.id ?? null, canonicalCode };
  }
  const res = resolveQuestionRealAudioAndScript(target, lookup, null);
  return {
    script: res.inheritedScript ?? '',
    matchedQuestionId: res.matchedQuestionId,
    canonicalCode,
  };
}

/**
 * Tách một đoạn Transcript dài (Q1..Q31...) dán hàng loạt thành từng câu theo số câu gốc.
 * Hỗ trợ: "7. Do you...", "Q7.", "Question 7:", "2022-T1-Q7.", "[2022-T1-Q7]", "32-34."
 */
export function parseBulkListeningScriptsByQuestionNumber(
  rawText: string
): ParsedBulkScriptEntry[] {
  const text = String(rawText ?? '')
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!text) return [];

  const headerLineRe =
    /^\[?(?:(?:ets[\s_-]*)?(?:202\d[\s_.\-/–—]+)?(?:test|t)[\s_.\-/]*0?\d{1,2}[\s_.\-/–—]+)?(?:question|câu|q)?[\s_.\-]*0?(\d{1,3}(?:\s*[-–—]\s*0?\d{1,3})?)\s*\]?\s*(?:[.):\-–—]|\s*$)/i;

  const lines = text.split('\n');
  const entries: ParsedBulkScriptEntry[] = [];
  let curKey: string | null = null;
  let curCanonicalCode: string | null = null;
  let curHeader = '';
  let curLines: string[] = [];

  const flush = () => {
    if (!curKey) return;
    const body = curLines.join('\n').trim();
    if (body) {
      entries.push({
        qKey: curKey,
        canonicalCode: curCanonicalCode,
        rawHeader: curHeader,
        script: body,
      });
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    // Skip pure option lines like "(A) ...", "A.", "10:00"
    const looksLikeOption = /^(?:[-•*]\s*)?(?:\([A-D]\)|\[[A-D]\]|[A-D](?:[.):]|\s+-)\s)/i.test(trimmed);
    const m = !looksLikeOption ? trimmed.match(headerLineRe) : null;

    if (m) {
      const rawNum = m[1].replace(/\s+/g, '').replace(/[–—]/g, '-');
      const validNum = rawNum.includes('-')
        ? (() => {
            const [a, b] = rawNum.split('-').map(Number);
            return a >= 1 && b <= 200 && b > a && b - a <= 4 ? `${a}-${b}` : null;
          })()
        : (() => {
            const n = Number(rawNum);
            return n >= 1 && n <= 200 ? String(n) : null;
          })();

      // Avoid treating inline numbers like "10 dollars" or "5 minutes" as question headers
      const restAfterHeader = trimmed.slice(m[0].length).trim();
      const followedByUnit = /^(?:dollars|cents|euros|minutes|hours|days|weeks|months|years|am|pm|a\.m\.|p\.m\.|%)/i.test(
        restAfterHeader
      );

      if (validNum && !followedByUnit) {
        flush();
        curKey = validNum;
        curHeader = trimmed.slice(0, m[0].length).trim();
        const hdrCode = extractCanonicalQuestionCode(curHeader, '', '');
        curCanonicalCode = formatCanonicalCodeLabel(hdrCode);
        curLines = restAfterHeader ? [restAfterHeader] : [];
        continue;
      }
    }

    if (curKey) {
      curLines.push(line);
    }
  }
  flush();

  return entries;
}

export function detectAndExtractMultiQuestionScript(
  rawText: string,
  targetQuestionNumber?: string | number | null
): {
  isMultiQuestion: boolean;
  entries: ParsedBulkScriptEntry[];
  matchedEntry: ParsedBulkScriptEntry | null;
} {
  const entries = parseBulkListeningScriptsByQuestionNumber(rawText);
  if (entries.length < 2) {
    return { isMultiQuestion: false, entries, matchedEntry: null };
  }

  const targetNorm = targetQuestionNumber != null
    ? String(targetQuestionNumber)
        .replace(/^0+/, '')
        .trim()
        .toLowerCase()
    : '';
  const targetNumOnly = targetNorm.match(/(\d+(?:-\d+)?)$/)?.[1] ?? targetNorm;

  const matchedEntry = targetNumOnly
    ? entries.find(
        (e) =>
          e.qKey.toLowerCase() === targetNumOnly ||
          e.canonicalCode?.toLowerCase() === targetNorm
      ) ?? null
    : null;

  return {
    isMultiQuestion: true,
    entries,
    matchedEntry,
  };
}
