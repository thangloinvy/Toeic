import type { ReadingSectionCategory, ReadingSectionRecord } from '../types/reading';

export type SectionAudioRole = 'story_chapter' | 'supplementary';

export interface ChapterAudioSegment {
  sectionId: string;
  title: string;
  wordCount: number;
  startSec: number;
  endSec: number;
  included: boolean;
  role?: SectionAudioRole;
}

export interface ProportionalSegmentOptions {
  introOffsetSec?: number;
  outroTrimSec?: number;
  includedIds?: ReadonlySet<string>;
}

export interface AudioUrlCandidate {
  name: string;
  url: string;
  /** Đoạn lời thoại ~10 giây đầu tiên trích từ audio (do AI nghe hoặc nhập gợi ý) */
  spokenTranscript?: string;
  /** Thư mục / Release tag nguồn (nếu trích xuất từ GitHub repo chứa nhiều sách) */
  groupLabel?: string;
  repoPath?: string;
}

export interface AudioAutoMatchOptions {
  /** Mặc định true: nếu số track truyện dư đúng 1 file so với số chương truyện (N+1), tự bỏ qua File 1 (Intro) */
  skipExtraLeadingIntroFile?: boolean;
  /** Tên cuốn sách đang gắn audio để lọc đúng thư mục/nhóm file trong repo nhiều sách */
  bookTitle?: string;
  /** Các link giáo viên đã gắn thủ công trước ở Chương/Mục (sẽ được giữ nguyên & dùng làm mỏ neo) */
  existingSectionUrls?: Readonly<Record<string, string | null | undefined>>;
  /** Các link giáo viên đã gắn thủ công trước ở Bài tập nghe (sẽ được giữ nguyên & dùng làm mỏ neo) */
  existingActivityUrls?: Readonly<Record<string, string | null | undefined>>;
}

export interface AudioAutoMatchDetail {
  sectionId: string;
  sectionTitle: string;
  fileName: string;
  url: string;
  reason: string;
}

export interface ActivityAudioAutoMatchDetail {
  activityId: string;
  sectionId: string;
  activityTitle: string;
  fileName: string;
  url: string;
  reason: string;
}

export interface AudioAutoMatchResult {
  urlBySectionId: Record<string, string>;
  urlByActivityId: Record<string, string>;
  matchedCount: number;
  matchedDetails: AudioAutoMatchDetail[];
  matchedActivityDetails: ActivityAudioAutoMatchDetail[];
  unmatchedCandidates: AudioUrlCandidate[];
  skippedIntroCandidate?: { name: string; url: string; reason: string } | null;
  preservedAnchorsCount?: number;
  scopedGroupLabel?: string | null;
  scopedCandidateCount?: number;
  countStrategyUsed?:
    | 'exact_story_count'
    | 'intro_skip_plus_one'
    | 'anchor_guided_sequence'
    | 'keyword_and_transcript';
}

export type AudioCandidateRole =
  | 'listening_exercise'
  | 'dossier_or_intro'
  | 'story_chapter'
  | 'unknown';

export interface EffectiveSectionAudio {
  url: string;
  mode: 'section_standalone' | 'book_segment' | 'book_full_fallback';
  startSec: number;
  endSec: number | null;
}

const NUMBER_WORDS_MAP: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
};

const ROMAN_NUMERALS_MAP: Record<string, number> = {
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  x: 10,
  xi: 11,
  xii: 12,
};

const EXPLICIT_NON_STORY_TITLE_RE =
  /^(?:thông tin đầu sách|thông tin sách|cover|title page|copyright|contents|table of contents|credits|syllabus|book brief|about the author|about the book|people in the story|characters|before\s+(?:you\s+)?read(?:ing)?|think ahead|pre[\s-]?reading|while[\s-]?reading|after[\s-]?reading(?:\s+activities)?|activities|exercises?|chapter\s*\d*\s*(?:check|activities|exercises?|quiz|questions)|test(?:\s+yourself)?|exit test|projects?|glossary|word\s+list|vocabulary|language|grammar|discussion|dossier|focus on|beyond the story|answer\s+keys?|key\s+to)/i;

const STORY_CHAPTER_TITLE_RE =
  /^(?:(?:chapter|chap\.?|ch\.?|part|story|episode|scene)\s*(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|[ivxlc]+)\b|prologue\b|epilogue\b)/i;

const CHECK_OR_EXERCISE_SUFFIX_RE =
  /\b(?:check|activities|exercises?|quiz|questions?|answers?|workbook)\s*$/i;

function normalizeMatchText(raw: string): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\u00c0-\u024f\s]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseSectionOrderNumber(title: string): number | null {
  const clean = String(title ?? '').trim().toLowerCase();
  const numMatch = clean.match(
    /(?:chapter|chap\.?|ch\.?|part|story|episode|scene)\s*(\d+)\b/i
  );
  if (numMatch) {
    return Number(numMatch[1]);
  }
  const wordMatch = clean.match(
    /(?:chapter|chap\.?|ch\.?|part|story|episode)\s+([a-z]+)\b/i
  );
  if (wordMatch) {
    const token = wordMatch[1].toLowerCase();
    if (NUMBER_WORDS_MAP[token]) return NUMBER_WORDS_MAP[token];
    if (ROMAN_NUMERALS_MAP[token]) return ROMAN_NUMERALS_MAP[token];
  }
  const leadingNum = clean.match(/^(\d+)[\.\):\-]\s+/);
  if (leadingNum) return Number(leadingNum[1]);
  return null;
}

function extractFilenameFromCandidate(cand: AudioUrlCandidate): string {
  const rawName = String(cand.name ?? '').trim();
  if (rawName) return rawName;
  const rawUrl = String(cand.url ?? '').trim();
  if (!rawUrl) return '';
  try {
    const withoutQuery = rawUrl.split('?')[0].split('#')[0];
    const lastSeg = withoutQuery.split('/').pop() || rawUrl;
    return decodeURIComponent(lastSeg);
  } catch {
    return rawUrl;
  }
}

export function extractExplicitChapterNumberFromFilename(fileName: string): number | null {
  const base = fileName.replace(/\.[a-z0-9]{2,5}$/i, '').toLowerCase();
  const explicitMatch = base.match(
    /(?:chapter|chap|ch|part|unit)[\s._-]*0?(\d{1,2})\b/i
  );
  if (explicitMatch) {
    return Number(explicitMatch[1]);
  }
  const wordMatch = base.match(
    /(?:chapter|chap|ch|part)[\s._-]*(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i
  );
  if (wordMatch) {
    return NUMBER_WORDS_MAP[wordMatch[1]] ?? null;
  }
  return null;
}

export function extractGenericTrackNumberFromFilename(fileName: string): number | null {
  const explicit = extractExplicitChapterNumberFromFilename(fileName);
  if (explicit !== null) return explicit;
  const base = fileName.replace(/\.[a-z0-9]{2,5}$/i, '').toLowerCase();
  const trackMatch = base.match(/(?:track|trk|cd|lesson)[\s._-]*0?(\d{1,2})\b/i);
  if (trackMatch) {
    return Number(trackMatch[1]);
  }
  const leadingNum = base.match(/^0?(\d{1,2})(?:[\s._\-]|$)/);
  if (leadingNum) {
    return Number(leadingNum[1]);
  }
  const trailingNum = base.match(/(?:^|[\s._\-])0?(\d{1,2})$/);
  if (trailingNum) {
    return Number(trailingNum[1]);
  }
  return null;
}

export function classifyAudioCandidateRole(fileName: string): AudioCandidateRole {
  const base = String(fileName ?? '').replace(/\.[a-z0-9]{2,5}$/i, '').toLowerCase();
  if (
    /(?:^|[\s._-])(?:listen(?:ing)?|exercise|exercises|ex\d*|activity|activities|act\d*|before[\s._-]*reading|before[\s._-]*you[\s._-]*read|while[\s._-]*reading|after[\s._-]*reading|think[\s._-]*ahead|check|quiz|test|dictation|comprehension)(?:$|[\s._\-\d])/i.test(
      base
    )
  ) {
    return 'listening_exercise';
  }
  if (
    /(?:^|[\s._-])(?:prologue|epilogue|intro(?:duction)?|characters?|people[\s._-]*in|book[\s._-]*brief|country|dossier|glossary|word[\s._-]*list|focus[\s._-]*on|about[\s._-]*the)(?:$|[\s._\-\d])/i.test(
      base
    )
  ) {
    return 'dossier_or_intro';
  }
  if (extractExplicitChapterNumberFromFilename(fileName) !== null) {
    return 'story_chapter';
  }
  return 'unknown';
}

export function isListeningReadingActivity(act: {
  title?: string | null;
  instruction?: string | null;
  payload?: { audio_url?: string | null } | null;
}): boolean {
  if (Boolean(act.payload?.audio_url?.trim())) return true;
  const text = `${act.title ?? ''} ${act.instruction ?? ''}`.toLowerCase();
  return /\b(?:listen(?:ing)?|audio|track|cd|nghe|phát âm)\b/i.test(text);
}

/**
 * Phân loại mục đọc theo chính sách Audiobook Story-Chapter-First:
 * Mặc định CHỈ tự động chọn các chương truyện chính; loại bỏ Thông tin đầu sách,
 * Book brief, People in the story, Before/After Reading, Activities, Glossary, Test...
 */
export function isDefaultStoryAudioSection(sec: {
  title: string;
  category?: ReadingSectionCategory;
  word_count?: number | null;
  content_markdown?: string | null;
}): boolean {
  const title = String(sec.title ?? '').trim();
  const rawWords = Math.max(0, Number(sec.word_count ?? 0) || 0);
  const hasStoryText = Boolean(sec.content_markdown?.trim());
  const words =
    rawWords > 0
      ? rawWords
      : hasStoryText
        ? (sec.content_markdown ?? '').trim().split(/\s+/).filter(Boolean).length
        : 0;

  if (words <= 0 && !hasStoryText) {
    return false;
  }

  if (EXPLICIT_NON_STORY_TITLE_RE.test(title) || CHECK_OR_EXERCISE_SUFFIX_RE.test(title)) {
    return false;
  }

  if (STORY_CHAPTER_TITLE_RE.test(title)) {
    return true;
  }

  // Numbered story section title (e.g., "1. The Arrival") with substantial narrative prose
  if (/^\d+[\.\):]\s+\S+/.test(title) && words >= 80) {
    return true;
  }

  // Fallback for sections categorized as chapter_check with substantial non-reference story prose
  if (sec.category === 'chapter_check' && words >= 120) {
    return true;
  }

  return false;
}

export function classifySectionAudioRole(sec: {
  title: string;
  category?: ReadingSectionCategory;
  word_count?: number | null;
  content_markdown?: string | null;
}): SectionAudioRole {
  return isDefaultStoryAudioSection(sec) ? 'story_chapter' : 'supplementary';
}

export function formatAudioTimestamp(sec: number): string {
  const safe = Math.max(0, Math.floor(Number(sec) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const rem = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function parseAudioTimestamp(raw: string): number | null {
  const clean = String(raw ?? '').trim();
  if (!clean) return null;
  if (/^\d+$/.test(clean)) {
    const val = Number(clean);
    return Number.isFinite(val) && val >= 0 ? Math.floor(val) : null;
  }
  const parts = clean.split(':').map((p) => Number(p.trim()));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    return Math.floor(parts[0] * 60 + parts[1]);
  }
  if (parts.length === 3) {
    return Math.floor(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }
  return null;
}

export function computeProportionalChapterSegments(
  sections: Array<{
    id: string;
    title: string;
    word_count?: number | null;
    content_markdown?: string | null;
    category: ReadingSectionCategory;
    audio_start_sec?: number | null;
    audio_end_sec?: number | null;
  }>,
  totalDurationSec: number,
  options?: ProportionalSegmentOptions
): ChapterAudioSegment[] {
  const totalSec = Math.max(0, Math.round(Number(totalDurationSec) || 0));
  if (sections.length === 0) return [];

  const withFlags = sections.map((sec) => {
    const words = Math.max(0, Number(sec.word_count ?? 0) || 0);
    const hasStory = Boolean(sec.content_markdown?.trim()) || words > 0;
    const role = classifySectionAudioRole(sec);
    const included = options?.includedIds
      ? options.includedIds.has(sec.id)
      : role === 'story_chapter';
    return {
      sectionId: sec.id,
      title: sec.title,
      wordCount: words > 0 ? words : hasStory ? 50 : 0,
      included,
      role,
    };
  });

  const active = withFlags.filter((s) => s.included);
  if (active.length === 0 || totalSec <= 0) {
    return withFlags.map((s) => ({ ...s, startSec: 0, endSec: 0 }));
  }

  const windowStart = Math.min(
    Math.max(0, Math.round(options?.introOffsetSec ?? 0)),
    Math.max(0, totalSec - 1)
  );
  const windowEnd = Math.max(
    windowStart + 1,
    totalSec - Math.max(0, Math.round(options?.outroTrimSec ?? 0))
  );
  const effectiveDuration = Math.max(1, windowEnd - windowStart);

  const totalWords = active.reduce((sum, s) => sum + Math.max(1, s.wordCount), 0);
  const minSlice =
    effectiveDuration >= active.length * 10
      ? 10
      : Math.max(1, Math.floor(effectiveDuration / active.length));

  let cursor = windowStart;
  const allocated = new Map<string, { startSec: number; endSec: number }>();

  active.forEach((item, idx) => {
    const startSec = cursor;
    let endSec: number;
    if (idx === active.length - 1) {
      endSec = windowEnd;
    } else {
      const remainingItems = active.length - 1 - idx;
      const maxAllowedEnd = windowEnd - remainingItems * minSlice;
      const proportional = Math.round(
        (Math.max(1, item.wordCount) / totalWords) * effectiveDuration
      );
      endSec = Math.min(
        maxAllowedEnd,
        Math.max(startSec + minSlice, startSec + proportional)
      );
    }
    allocated.set(item.sectionId, { startSec, endSec });
    cursor = endSec;
  });

  return withFlags.map((s) => {
    const range = allocated.get(s.sectionId);
    return {
      ...s,
      startSec: range?.startSec ?? 0,
      endSec: range?.endSec ?? 0,
    };
  });
}

/**
 * Cập nhật mốc startSec / endSec và tự động nối liền với chương liền kề khi bật `cascadeAdjacent`
 * (End chương trước = Start chương sau), tránh khoảng hở hoặc chồng lấn giữa các chương.
 */
export function updateSegmentBoundaryWithCascade(
  segments: ChapterAudioSegment[],
  sectionId: string,
  field: 'startSec' | 'endSec',
  nextSec: number,
  cascadeAdjacent = true
): ChapterAudioSegment[] {
  const safeVal = Math.max(0, Math.round(Number(nextSec) || 0));
  const next = segments.map((s) => ({ ...s }));
  const targetIdx = next.findIndex((s) => s.sectionId === sectionId);
  if (targetIdx < 0) return next;

  const activeIndices = next
    .map((s, idx) => (s.included ? idx : -1))
    .filter((idx) => idx >= 0);
  const activePos = activeIndices.indexOf(targetIdx);
  const prevIdx = activePos > 0 ? activeIndices[activePos - 1] : -1;
  const nextIdx =
    activePos >= 0 && activePos < activeIndices.length - 1
      ? activeIndices[activePos + 1]
      : -1;

  const cur = next[targetIdx];
  if (field === 'startSec') {
    cur.startSec = safeVal;
    if (cur.endSec > 0 && cur.endSec < safeVal) {
      cur.endSec = safeVal;
    }
    if (cascadeAdjacent && prevIdx >= 0) {
      next[prevIdx].endSec = safeVal;
      if (next[prevIdx].startSec > safeVal) {
        next[prevIdx].startSec = safeVal;
      }
    }
  } else {
    cur.endSec = safeVal;
    if (cur.startSec > safeVal) {
      cur.startSec = safeVal;
    }
    if (cascadeAdjacent && nextIdx >= 0) {
      next[nextIdx].startSec = safeVal;
      if (next[nextIdx].endSec > 0 && next[nextIdx].endSec < safeVal) {
        next[nextIdx].endSec = safeVal;
      }
    }
  }

  return next;
}

/**
 * Parse bảng mốc thời gian giáo viên dán vào (hỗ trợ `00:18 Chapter 1`, `Chapter 2: 03:45`,
 * `00:18 - 03:45 Chapter 1`, hoặc danh sách các mốc `mm:ss` liên tiếp theo thứ tự chương).
 */
export function parsePastedChapterTimestamps(
  rawText: string,
  segments: ChapterAudioSegment[],
  totalDurationSec?: number
): {
  segments: ChapterAudioSegment[];
  matchedCount: number;
  warnings: string[];
} {
  const lines = String(rawText ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0 || segments.length === 0) {
    return {
      segments,
      matchedCount: 0,
      warnings: ['Chưa có dòng mốc thời gian hợp lệ để áp dụng.'],
    };
  }

  interface ParsedCue {
    startSec: number;
    endSec: number | null;
    label: string;
    rawLine: string;
  }

  const cues: ParsedCue[] = [];
  const timeTokenRe = /\b(\d{1,2}:\d{2}(?::\d{2})?)\b/g;

  for (const line of lines) {
    const matches = [...line.matchAll(timeTokenRe)];
    if (matches.length === 0) continue;

    const firstStart = parseAudioTimestamp(matches[0][1]);
    if (firstStart === null) continue;

    let explicitEnd: number | null = null;
    if (matches.length >= 2) {
      const candidateEnd = parseAudioTimestamp(matches[1][1]);
      if (candidateEnd !== null && candidateEnd > firstStart) {
        explicitEnd = candidateEnd;
      }
    }

    const label = line
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
      .replace(/[-–—>|()\[\]]+/g, ' ')
      .replace(/^[:.\s]+|[:.\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    cues.push({
      startSec: firstStart,
      endSec: explicitEnd,
      label,
      rawLine: line,
    });
  }

  if (cues.length === 0) {
    return {
      segments,
      matchedCount: 0,
      warnings: ['Không nhận diện được định dạng mm:ss hoặc hh:mm:ss nào trong văn bản đã dán.'],
    };
  }

  const nextSegs = segments.map((s) => ({ ...s }));
  const includedPool = nextSegs.filter((s) => s.included);
  const usedIds = new Set<string>();
  const warnings: string[] = [];

  const matchedQueue: Array<{ segIdx: number; startSec: number; endSec: number | null }> = [];

  cues.forEach((cue, cueIdx) => {
    let targetIdx = -1;
    const normLabel = normalizeMatchText(cue.label);
    const cueChapNum = cue.label ? parseSectionOrderNumber(cue.label) : null;

    if (normLabel) {
      // 1. Exact or chapter-number match among included segments first, then all segments
      const pools = [
        nextSegs.filter((s) => s.included && !usedIds.has(s.sectionId)),
        nextSegs.filter((s) => !usedIds.has(s.sectionId)),
      ];

      for (const pool of pools) {
        if (targetIdx >= 0) break;

        if (/^prologue\b/i.test(normLabel)) {
          const hit = pool.find((s) => /^prologue\b/i.test(normalizeMatchText(s.title)));
          if (hit) targetIdx = nextSegs.findIndex((s) => s.sectionId === hit.sectionId);
        } else if (/^epilogue\b/i.test(normLabel)) {
          const hit = pool.find((s) => /^epilogue\b/i.test(normalizeMatchText(s.title)));
          if (hit) targetIdx = nextSegs.findIndex((s) => s.sectionId === hit.sectionId);
        }

        if (targetIdx < 0 && cueChapNum !== null) {
          const hit = pool.find(
            (s) =>
              s.role !== 'supplementary' &&
              parseSectionOrderNumber(s.title) === cueChapNum
          );
          if (hit) targetIdx = nextSegs.findIndex((s) => s.sectionId === hit.sectionId);
        }

        if (targetIdx < 0) {
          const hit = pool.find((s) => {
            const nt = normalizeMatchText(s.title);
            return nt && (nt === normLabel || nt.includes(normLabel) || normLabel.includes(nt));
          });
          if (hit) targetIdx = nextSegs.findIndex((s) => s.sectionId === hit.sectionId);
        }
      }
    }

    // 2. Positional fallback onto next unused included story segment
    if (targetIdx < 0) {
      const candidate = includedPool.find((s) => !usedIds.has(s.sectionId));
      if (candidate) {
        targetIdx = nextSegs.findIndex((s) => s.sectionId === candidate.sectionId);
      } else if (cueIdx < nextSegs.length && !usedIds.has(nextSegs[cueIdx].sectionId)) {
        targetIdx = cueIdx;
      }
    }

    if (targetIdx >= 0) {
      usedIds.add(nextSegs[targetIdx].sectionId);
      nextSegs[targetIdx].included = true;
      matchedQueue.push({
        segIdx: targetIdx,
        startSec: cue.startSec,
        endSec: cue.endSec,
      });
    } else {
      warnings.push(`Không khớp được dòng "${cue.rawLine}" vào chương nào.`);
    }
  });

  // Sort chronological start times if cues were out of order? Preserve queue order and derive endSec cleanly
  for (let i = 0; i < matchedQueue.length; i++) {
    const item = matchedQueue[i];
    const nextItem = matchedQueue[i + 1];
    const derivedEnd =
      item.endSec !== null
        ? item.endSec
        : nextItem && nextItem.startSec > item.startSec
          ? nextItem.startSec
          : totalDurationSec && totalDurationSec > item.startSec
            ? Math.round(totalDurationSec)
            : item.startSec + 60;

    nextSegs[item.segIdx].startSec = item.startSec;
    nextSegs[item.segIdx].endSec = Math.max(item.startSec + 1, derivedEnd);
  }

  return {
    segments: nextSegs,
    matchedCount: matchedQueue.length,
    warnings,
  };
}

const BOOK_TITLE_STOP_WORDS = new Set([
  'the',
  'and',
  'of',
  'in',
  'on',
  'for',
  'to',
  'a',
  'an',
  'graded',
  'reader',
  'readers',
  'bookworms',
  'oxford',
  'dominoes',
  'penguin',
  'macmillan',
  'cambridge',
  'black',
  'cat',
  'stage',
  'level',
  'edition',
  'series',
  'b1',
  'b2',
  'a1',
  'a2',
  'c1',
  'book',
  'story',
  'stories',
]);

function extractBookTitleSignals(bookTitle?: string): {
  tokens: string[];
  compact: string;
} {
  const norm = normalizeMatchText(bookTitle ?? '');
  if (!norm) return { tokens: [], compact: '' };
  const tokens = norm
    .split(' ')
    .filter((t) => t.length >= 3 && !BOOK_TITLE_STOP_WORDS.has(t));
  return {
    tokens,
    compact: tokens.join(''),
  };
}

function getCandidateDirectoryKey(cand: Pick<AudioUrlCandidate, 'url' | 'groupLabel' | 'repoPath'>): string {
  if (cand.groupLabel?.trim()) return cand.groupLabel.trim();
  if (cand.repoPath?.trim() && cand.repoPath.includes('/')) {
    return cand.repoPath.split('/').slice(0, -1).join('/');
  }
  try {
    const parsed = new URL(cand.url);
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length <= 1) return parsed.hostname;
    // GitHub release /owner/repo/releases/download/<tag>/file.mp3 -> group by <tag>
    const dlIdx = parts.indexOf('download');
    if (dlIdx >= 0 && parts[dlIdx + 1]) {
      return `Release: ${decodeURIComponent(parts[dlIdx + 1])}`;
    }
    return decodeURIComponent(parts.slice(0, -1).join('/'));
  } catch {
    return '';
  }
}

function extractFilenamePrefixTag(fileName: string): string {
  const base = fileName.replace(/\.[a-z0-9]{2,5}$/i, '').toLowerCase();
  const m = base.match(/^([a-z][a-z0-9_-]{1,24}?)(?:[\s._-]+(?:0?\d{1,3}|ch|chapter|part|track|intro|epilogue|prologue))/i);
  if (!m?.[1]) return '';
  const cleaned = m[1].replace(/[\s._-]+$/, '');
  if (/^(?:track|trk|audio|cd|disc|chapter|chap|ch|part|unit|lesson|file)$/i.test(cleaned)) {
    return '';
  }
  return cleaned;
}

export function scopeAudioCandidatesForBook<T extends AudioUrlCandidate>(
  candidates: readonly T[],
  options?: {
    bookTitle?: string;
    anchoredUrls?: ReadonlyArray<string>;
  }
): {
  scopedCandidates: T[];
  scopedGroupLabel: string | null;
  wasFiltered: boolean;
} {
  if (candidates.length === 0) {
    return { scopedCandidates: [], scopedGroupLabel: null, wasFiltered: false };
  }

  const anchoredSet = new Set(
    (options?.anchoredUrls ?? []).map((u) => u.trim()).filter(Boolean)
  );
  const groupKeys = candidates.map((c) => getCandidateDirectoryKey(c));
  const distinctGroups = Array.from(new Set(groupKeys.filter(Boolean)));

  // 1) Highest accuracy: Manual anchor URLs tell us which folder/release/prefix in a multi-book repo belongs to THIS book!
  if (anchoredSet.size > 0) {
    const anchoredDirKeys = new Set<string>();
    const anchoredPrefixes = new Set<string>();
    for (let i = 0; i < candidates.length; i += 1) {
      const c = candidates[i];
      if (!anchoredSet.has(c.url.trim())) continue;
      if (groupKeys[i]) anchoredDirKeys.add(groupKeys[i]);
      const pref = extractFilenamePrefixTag(c.name || extractFilenameFromCandidate(c));
      if (pref) anchoredPrefixes.add(pref);
    }
    // Also check directory keys directly from raw anchored URLs even if anchor wasn't inside candidate pool yet
    for (const rawAnchorUrl of anchoredSet) {
      const dk = getCandidateDirectoryKey({ url: rawAnchorUrl });
      if (dk && distinctGroups.includes(dk)) {
        anchoredDirKeys.add(dk);
      }
      const fn = extractFilenameFromCandidate({ name: '', url: rawAnchorUrl });
      const pref = extractFilenamePrefixTag(fn);
      if (pref) anchoredPrefixes.add(pref);
    }

    if (anchoredDirKeys.size > 0 && distinctGroups.length > anchoredDirKeys.size) {
      const byDir = candidates.filter((_, idx) => anchoredDirKeys.has(groupKeys[idx]));
      if (byDir.length > 0) {
        return {
          scopedCandidates: byDir,
          scopedGroupLabel: Array.from(anchoredDirKeys).join(', '),
          wasFiltered: true,
        };
      }
    }

    if (anchoredPrefixes.size > 0) {
      const byPrefix = candidates.filter((c) => {
        const pref = extractFilenamePrefixTag(c.name || extractFilenameFromCandidate(c));
        return pref ? anchoredPrefixes.has(pref) : false;
      });
      if (byPrefix.length >= 2 && byPrefix.length < candidates.length) {
        return {
          scopedCandidates: byPrefix,
          scopedGroupLabel: `Tiền tố "${Array.from(anchoredPrefixes).join(', ')}"`,
          wasFiltered: true,
        };
      }
    }
  }

  // 2) Next: Scope by matching Book Title against folder / release tag / filename in multi-book repos
  const { tokens, compact } = extractBookTitleSignals(options?.bookTitle);
  if (tokens.length > 0) {
    if (distinctGroups.length > 1) {
      const matchingGroups = distinctGroups.filter((grp) => {
        const normGrp = normalizeMatchText(grp);
        const compactGrp = normGrp.replace(/\s+/g, '');
        if (compact.length >= 5 && compactGrp.includes(compact)) return true;
        const matchedTokenCount = tokens.filter((tok) => normGrp.includes(tok)).length;
        return tokens.length === 1 ? matchedTokenCount === 1 : matchedTokenCount >= Math.min(2, tokens.length);
      });
      if (matchingGroups.length > 0 && matchingGroups.length < distinctGroups.length) {
        const matchingSet = new Set(matchingGroups);
        const scoped = candidates.filter((_, idx) => matchingSet.has(groupKeys[idx]));
        if (scoped.length > 0) {
          return {
            scopedCandidates: scoped,
            scopedGroupLabel: matchingGroups.join(', '),
            wasFiltered: true,
          };
        }
      }
    }

    // Flat pool (single folder / single big release containing multiple books' tracks by filename)
    const titleMatched = candidates.filter((c) => {
      const hay = normalizeMatchText(
        `${c.groupLabel ?? ''} ${c.repoPath ?? ''} ${c.name || extractFilenameFromCandidate(c)}`
      );
      const compactHay = hay.replace(/\s+/g, '');
      if (compact.length >= 5 && compactHay.includes(compact)) return true;
      const hits = tokens.filter((t) => hay.includes(t)).length;
      return tokens.length === 1 ? hits === 1 : hits >= Math.min(2, tokens.length);
    });
    if (titleMatched.length >= 2 && titleMatched.length < candidates.length) {
      return {
        scopedCandidates: titleMatched,
        scopedGroupLabel: `Theo tên sách "${options?.bookTitle ?? ''}"`,
        wasFiltered: true,
      };
    }
  }

  return {
    scopedCandidates: [...candidates],
    scopedGroupLabel: distinctGroups.length === 1 ? distinctGroups[0] : null,
    wasFiltered: false,
  };
}

/**
 * Tự động khớp danh sách file audio (từ GitHub Repo/Release nhiều sách hoặc danh sách URL dán hàng loạt)
 * kết hợp:
 * - Bảo toàn 100% link giáo viên đã gắn thủ công trước đó & dùng làm "mỏ neo" lọc đúng sách / nội suy thứ tự
 * - Pass 0: Nội dung ~10 giây đầu tiên AI nghe được (`spokenTranscript`) so khớp với văn bản chương & bài nghe
 * - Pass Anchor-Bracket: Khớp chặt các mục trống nằm giữa 2 mốc thủ công của giáo viên
 * - Pass 1–4: Quy tắc đặt tên file (Prologue, Epilogue, Listening exercise, Chapter N, tiêu đề chương)
 * - Pass Anchor-Extrapolate & Pass 5: So sánh số chương truyện vs số file audio (N=N hoặc N+1 bỏ qua File 1 intro)
 */
export function autoMatchAudioUrlsToSections(
  sections: Array<{
    id: string;
    title: string;
    category?: ReadingSectionCategory;
    word_count?: number | null;
    content_markdown?: string | null;
  }>,
  candidates: readonly AudioUrlCandidate[],
  activities: ReadonlyArray<{
    id: string;
    section_id: string;
    title?: string | null;
    instruction?: string | null;
    payload?: { audio_url?: string | null } | null;
  }> = [],
  options?: AudioAutoMatchOptions
): AudioAutoMatchResult {
  const skipExtraIntro = options?.skipExtraLeadingIntroFile !== false;
  const cleanedAll: AudioUrlCandidate[] = candidates
    .map((c) => ({
      name: extractFilenameFromCandidate(c),
      url: String(c.url ?? '').trim(),
      spokenTranscript: c.spokenTranscript?.trim() || undefined,
      groupLabel: c.groupLabel?.trim() || undefined,
      repoPath: c.repoPath?.trim() || undefined,
    }))
    .filter((c) => Boolean(c.url));

  const anchoredUrlBySecId = new Map<string, string>();
  const anchoredUrlByActId = new Map<string, string>();
  const anchoredUrlsList: string[] = [];

  for (const sec of sections) {
    const manual = String(options?.existingSectionUrls?.[sec.id] ?? '').trim();
    if (manual) {
      anchoredUrlBySecId.set(sec.id, manual);
      anchoredUrlsList.push(manual);
    }
  }
  for (const act of activities) {
    const manual = String(options?.existingActivityUrls?.[act.id] ?? '').trim();
    if (manual) {
      anchoredUrlByActId.set(act.id, manual);
      anchoredUrlsList.push(manual);
    }
  }

  const { scopedCandidates, scopedGroupLabel } = scopeAudioCandidatesForBook(cleanedAll, {
    bookTitle: options?.bookTitle,
    anchoredUrls: anchoredUrlsList,
  });

  // Natural sort within scoped book candidates so anchor index arithmetic & sequence extrapolation are deterministic
  const cleanedCandidates = [...scopedCandidates].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );

  const storySections = sections.filter((s) => isDefaultStoryAudioSection(s));
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const listeningActivities = activities.filter((a) => isListeningReadingActivity(a));

  const usedSectionIds = new Set<string>(anchoredUrlBySecId.keys());
  const usedActivityIds = new Set<string>(anchoredUrlByActId.keys());
  const usedUrls = new Set<string>(anchoredUrlsList);
  const urlBySectionId: Record<string, string> = {};
  const urlByActivityId: Record<string, string> = {};
  const matchedDetails: AudioAutoMatchDetail[] = [];
  const matchedActivityDetails: ActivityAudioAutoMatchDetail[] = [];
  let skippedIntroCandidate: AudioAutoMatchResult['skippedIntroCandidate'] = null;
  let countStrategyUsed: AudioAutoMatchResult['countStrategyUsed'] =
    'keyword_and_transcript';
  const preservedAnchorsCount = anchoredUrlBySecId.size + anchoredUrlByActId.size;

  const claimSection = (
    sec: { id: string; title: string },
    cand: AudioUrlCandidate,
    reason: string
  ) => {
    if (usedSectionIds.has(sec.id) || usedUrls.has(cand.url)) return;
    usedSectionIds.add(sec.id);
    usedUrls.add(cand.url);
    urlBySectionId[sec.id] = cand.url;
    matchedDetails.push({
      sectionId: sec.id,
      sectionTitle: sec.title,
      fileName: cand.name,
      url: cand.url,
      reason,
    });
  };

  const claimActivity = (
    act: { id: string; section_id: string; title?: string | null; instruction?: string | null },
    cand: AudioUrlCandidate,
    reason: string
  ) => {
    if (usedActivityIds.has(act.id) || usedUrls.has(cand.url)) return;
    usedActivityIds.add(act.id);
    usedUrls.add(cand.url);
    urlByActivityId[act.id] = cand.url;
    matchedActivityDetails.push({
      activityId: act.id,
      sectionId: act.section_id,
      activityTitle: act.title?.trim() || act.instruction?.trim() || 'Bài tập nghe',
      fileName: cand.name,
      url: cand.url,
      reason,
    });
  };

  // Pass 0: Match using 10-second spoken opening transcript when available
  const sectionProseCache = new Map<string, string>();
  for (const s of sections) {
    const cleanProse = String(s.content_markdown ?? '')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/^#{1,6}\s+/gm, '')
      .slice(0, 420);
    sectionProseCache.set(s.id, normalizeMatchText(`${s.title} ${cleanProse}`));
  }

  for (const cand of cleanedCandidates) {
    if (usedUrls.has(cand.url) || !cand.spokenTranscript) continue;
    const spoken = cand.spokenTranscript;
    const normSpoken = normalizeMatchText(spoken);
    if (normSpoken.length < 6) continue;

    // 0a. Spoken explicit chapter number (e.g. "Chapter One...", "Chapter 3...")
    const spokenChNum =
      extractExplicitChapterNumberFromFilename(spoken) ??
      parseSectionOrderNumber(spoken);
    if (spokenChNum !== null) {
      const hit = storySections.find(
        (s) => !usedSectionIds.has(s.id) && parseSectionOrderNumber(s.title) === spokenChNum
      );
      if (hit) {
        claimSection(hit, cand, `Nghe 10s đầu nhắc Chương ${spokenChNum}`);
        continue;
      }
    }

    // 0b. Spoken listening exercise prompt
    if (
      /\b(?:listening\s+(?:exercise|activity)|listen\s+to|look\s+at\s+the\s+picture|fill\s+in\s+the\s+missing|tick\s+the|answer\s+the\s+questions)\b/i.test(
        spoken
      )
    ) {
      const spokenTokens = new Set(normSpoken.split(' ').filter((t) => t.length >= 4));
      let bestAct: (typeof listeningActivities)[number] | null = null;
      let bestScore = 0;
      for (const act of listeningActivities) {
        if (usedActivityIds.has(act.id)) continue;
        const parentSec = sectionById.get(act.section_id);
        const hayTokens = normalizeMatchText(
          `${parentSec?.title ?? ''} ${act.title ?? ''} ${act.instruction ?? ''}`
        ).split(' ');
        let hits = 0;
        for (const tok of hayTokens) {
          if (tok.length >= 4 && spokenTokens.has(tok)) hits += 1;
        }
        if (hits > bestScore) {
          bestScore = hits;
          bestAct = act;
        }
      }
      if (bestAct && bestScore >= 2) {
        claimActivity(bestAct, cand, 'Nghe 10s đầu khớp lời dẫn bài tập nghe');
        continue;
      }
    }

    // 0c. Spoken opening prose overlap with a story chapter / dossier
    const spokenWords = Array.from(
      new Set(normSpoken.split(' ').filter((w) => w.length >= 4))
    );
    if (spokenWords.length >= 3) {
      let bestSec: (typeof sections)[number] | null = null;
      let bestScore = 0;
      for (const s of sections) {
        if (usedSectionIds.has(s.id)) continue;
        const proseNorm = sectionProseCache.get(s.id) ?? '';
        if (!proseNorm) continue;
        if (normSpoken.length >= 16 && proseNorm.includes(normSpoken.slice(0, 28))) {
          bestSec = s;
          bestScore = 999;
          break;
        }
        let overlap = 0;
        for (const w of spokenWords) {
          if (proseNorm.includes(` ${w}`) || proseNorm.startsWith(w)) {
            overlap += 1;
          }
        }
        if (overlap >= 3 && overlap > bestScore) {
          bestScore = overlap;
          bestSec = s;
        }
      }
      if (bestSec && bestScore >= 3) {
        claimSection(bestSec, cand, 'Nghe 10s đầu khớp đoạn mở đầu văn bản');
        continue;
      }
    }
  }

  // Pass 1: Prologue / Epilogue / Introduction / Dossier / Intro-title matches
  for (const cand of cleanedCandidates) {
    if (usedUrls.has(cand.url)) continue;
    const role = classifyAudioCandidateRole(cand.name);
    if (role === 'listening_exercise') continue;

    const base = cand.name.replace(/\.[a-z0-9]{2,5}$/i, '').toLowerCase();
    const normFile = normalizeMatchText(base).replace(/^\d+\s+/, '');

    if (/\bprologue\b/i.test(base)) {
      const hit = sections.find(
        (s) => !usedSectionIds.has(s.id) && /\bprologue\b/i.test(s.title)
      );
      if (hit) {
        claimSection(hit, cand, 'Khớp từ khóa Prologue');
        continue;
      }
    }
    if (/\bepilogue\b/i.test(base)) {
      const hit = sections.find(
        (s) => !usedSectionIds.has(s.id) && /\bepilogue\b/i.test(s.title)
      );
      if (hit) {
        claimSection(hit, cand, 'Khớp từ khóa Epilogue');
        continue;
      }
    }
    if (role === 'dossier_or_intro' && normFile.length >= 4) {
      const hit = sections.find((s) => {
        if (usedSectionIds.has(s.id)) return false;
        const normTitle = normalizeMatchText(s.title);
        return (
          normTitle.length >= 4 &&
          (normFile.includes(normTitle) || normTitle.includes(normFile))
        );
      });
      if (hit) {
        claimSection(hit, cand, 'Khớp mục Giới thiệu / Dossier');
      }
    }
  }

  // Pass 2: Listening exercise files -> Listening Activities (or explicit Listening sections)
  for (const cand of cleanedCandidates) {
    if (usedUrls.has(cand.url)) continue;
    const role = classifyAudioCandidateRole(cand.name);
    if (role !== 'listening_exercise') continue;

    const candChNum = extractExplicitChapterNumberFromFilename(cand.name);
    const normCandTokens = new Set(
      normalizeMatchText(cand.name.replace(/\.[a-z0-9]{2,5}$/i, ''))
        .split(' ')
        .filter((t) => t.length >= 3 && !/^(?:track|mp3|audio|listen|listening)$/.test(t))
    );

    let bestAct: (typeof listeningActivities)[number] | null = null;
    let bestScore = 0;
    for (const act of listeningActivities) {
      if (usedActivityIds.has(act.id)) continue;
      const parentSec = sectionById.get(act.section_id);
      const actText = `${parentSec?.title ?? ''} ${act.title ?? ''} ${act.instruction ?? ''}`;
      let score = 0;

      if (candChNum !== null && parentSec) {
        const secNum = parseSectionOrderNumber(parentSec.title);
        if (secNum === candChNum) score += 5;
      }
      const actTokens = normalizeMatchText(actText).split(' ');
      for (const tok of actTokens) {
        if (tok.length >= 3 && normCandTokens.has(tok)) {
          score += 2;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestAct = act;
      }
    }

    if (bestAct && bestScore >= 2) {
      claimActivity(bestAct, cand, 'Khớp bài tập nghe theo chương / từ khóa');
      continue;
    }

    // Fallback for listening file -> non-story section explicitly mentioning Listening/title
    const normCandClean = normalizeMatchText(
      cand.name.replace(/\.[a-z0-9]{2,5}$/i, '')
    ).replace(/^\d+\s+/, '');
    const secHit = sections.find((s) => {
      if (usedSectionIds.has(s.id) || isDefaultStoryAudioSection(s)) return false;
      const normTitle = normalizeMatchText(s.title);
      return (
        normTitle.length >= 4 &&
        normCandClean.length >= 4 &&
        (normCandClean.includes(normTitle) || normTitle.includes(normCandClean))
      );
    });
    if (secHit) {
      claimSection(secHit, cand, 'Khớp mục bài nghe');
    }
  }

  // Pass 3: Match explicit chapter/part number in filename against story chapters
  for (const cand of cleanedCandidates) {
    if (usedUrls.has(cand.url)) continue;
    const role = classifyAudioCandidateRole(cand.name);
    if (role === 'listening_exercise' || role === 'dossier_or_intro') continue;
    const fileNum = extractExplicitChapterNumberFromFilename(cand.name);
    if (fileNum === null) continue;
    const hit = storySections.find(
      (s) =>
        !usedSectionIds.has(s.id) &&
        parseSectionOrderNumber(s.title) === fileNum
    );
    if (hit) {
      claimSection(hit, cand, `Khớp số chương #${fileNum}`);
    }
  }

  // Pass 4: Fuzzy normalized title match against remaining story sections (strictly non-exercise files)
  for (const cand of cleanedCandidates) {
    if (usedUrls.has(cand.url)) continue;
    const role = classifyAudioCandidateRole(cand.name);
    if (role === 'listening_exercise') continue;
    const normFile = normalizeMatchText(cand.name.replace(/\.[a-z0-9]{2,5}$/i, '')).replace(
      /^\d+\s+/,
      ''
    );
    if (normFile.length < 4) continue;
    const hit = storySections.find((s) => {
      if (usedSectionIds.has(s.id)) return false;
      const normTitle = normalizeMatchText(s.title);
      return (
        normTitle.length >= 4 &&
        (normFile.includes(normTitle) || normTitle.includes(normFile))
      );
    });
    if (hit) {
      claimSection(hit, cand, 'Khớp theo tiêu đề chương');
    }
  }

  // Pass 4B: Anchor-Guided Bracket & Sequence Extrapolation from teacher's manual links!
  const urlToSortedIdx = new Map<string, number>();
  cleanedCandidates.forEach((c, idx) => {
    urlToSortedIdx.set(c.url, idx);
  });

  // 4B-1: Bracket interpolation across ALL sections when 2 manual anchors bracket an exact 1-to-1 gap
  const secAnchors = sections
    .map((sec, secIdx) => {
      const url = anchoredUrlBySecId.get(sec.id) ?? urlBySectionId[sec.id];
      const poolIdx = url ? urlToSortedIdx.get(url) : undefined;
      return poolIdx !== undefined ? { secIdx, poolIdx, sec } : null;
    })
    .filter((x): x is { secIdx: number; poolIdx: number; sec: (typeof sections)[number] } => x !== null);

  for (let i = 0; i + 1 < secAnchors.length; i += 1) {
    const a = secAnchors[i];
    const b = secAnchors[i + 1];
    const secGap = b.secIdx - a.secIdx;
    const poolGap = b.poolIdx - a.poolIdx;
    if (secGap > 1 && secGap === poolGap) {
      let filledAny = false;
      for (let step = 1; step < secGap; step += 1) {
        const targetSec = sections[a.secIdx + step];
        const cand = cleanedCandidates[a.poolIdx + step];
        if (!targetSec || !cand || usedSectionIds.has(targetSec.id) || usedUrls.has(cand.url)) continue;
        claimSection(
          targetSec,
          cand,
          'Nội suy khoảng giữa 2 link gắn thủ công'
        );
        filledAny = true;
      }
      if (filledAny) countStrategyUsed = 'anchor_guided_sequence';
    }
  }

  // 4B-2: Story-chapter bracket + forward/backward sequence extrapolation from teacher's manual anchors
  const isStoryPoolCand = (c: AudioUrlCandidate) =>
    classifyAudioCandidateRole(c.name) !== 'listening_exercise' &&
    classifyAudioCandidateRole(c.name) !== 'dossier_or_intro' &&
    !/(?:glossary|activities|exercises|answer|key)/i.test(c.name);

  const storyAnchors = storySections
    .map((sec, storyIdx) => {
      const url = anchoredUrlBySecId.get(sec.id) ?? urlBySectionId[sec.id];
      const poolIdx = url ? urlToSortedIdx.get(url) : undefined;
      return poolIdx !== undefined ? { storyIdx, poolIdx, sec } : null;
    })
    .filter((x): x is { storyIdx: number; poolIdx: number; sec: (typeof storySections)[number] } => x !== null);

  // Bracket between two anchored story chapters
  for (let i = 0; i + 1 < storyAnchors.length; i += 1) {
    const a = storyAnchors[i];
    const b = storyAnchors[i + 1];
    const emptyBetween = storySections
      .slice(a.storyIdx + 1, b.storyIdx)
      .filter((s) => !usedSectionIds.has(s.id));
    const candsBetween = cleanedCandidates
      .slice(a.poolIdx + 1, b.poolIdx)
      .filter((c) => !usedUrls.has(c.url) && isStoryPoolCand(c));
    if (emptyBetween.length > 0 && emptyBetween.length === candsBetween.length) {
      countStrategyUsed = 'anchor_guided_sequence';
      emptyBetween.forEach((sec, idx) => {
        claimSection(sec, candsBetween[idx], 'Suy ra nối tiếp từ mỏ neo thủ công');
      });
    }
  }

  // Extrapolate after last anchor & before first anchor when remaining count aligns cleanly
  if (storyAnchors.length > 0) {
    const firstA = storyAnchors[0];
    const emptyBefore = storySections
      .slice(0, firstA.storyIdx)
      .filter((s) => !usedSectionIds.has(s.id));
    const candsBefore = cleanedCandidates
      .slice(0, firstA.poolIdx)
      .filter((c) => !usedUrls.has(c.url) && isStoryPoolCand(c));
    if (emptyBefore.length > 0 && candsBefore.length === emptyBefore.length) {
      countStrategyUsed = 'anchor_guided_sequence';
      emptyBefore.forEach((sec, idx) => {
        claimSection(sec, candsBefore[idx], 'Nối tiếp ngược trước link gắn thủ công');
      });
    } else if (
      skipExtraIntro &&
      emptyBefore.length > 0 &&
      candsBefore.length === emptyBefore.length + 1
    ) {
      countStrategyUsed = 'anchor_guided_sequence';
      const introSkipped = candsBefore[0];
      if (introSkipped && !skippedIntroCandidate) {
        skippedIntroCandidate = {
          name: introSkipped.name,
          url: introSkipped.url,
          reason: `Trước link thủ công có ${candsBefore.length} file cho ${emptyBefore.length} chương → bỏ qua File 1 ("${introSkipped.name}", phần giới thiệu)`,
        };
      }
      candsBefore.slice(1).forEach((cand, idx) => {
        if (emptyBefore[idx]) {
          claimSection(emptyBefore[idx], cand, 'Bỏ qua File 1 → Nối tiếp trước link thủ công');
        }
      });
    }

    const lastA = storyAnchors[storyAnchors.length - 1];
    const emptyAfter = storySections
      .slice(lastA.storyIdx + 1)
      .filter((s) => !usedSectionIds.has(s.id));
    const candsAfter = cleanedCandidates
      .slice(lastA.poolIdx + 1)
      .filter((c) => !usedUrls.has(c.url) && isStoryPoolCand(c));
    if (emptyAfter.length > 0 && candsAfter.length === emptyAfter.length) {
      countStrategyUsed = 'anchor_guided_sequence';
      emptyAfter.forEach((sec, idx) => {
        claimSection(sec, candsAfter[idx], 'Nối tiếp sau link gắn thủ công');
      });
    } else if (emptyAfter.length > 0 && candsAfter.length > emptyAfter.length) {
      // Multi-book flat folder protection: check contiguous sequential track numbering starting right after anchor track!
      const anchorTrackNum = extractGenericTrackNumberFromFilename(
        cleanedCandidates[lastA.poolIdx]?.name ?? ''
      );
      if (anchorTrackNum !== null) {
        const sequentialMatches: AudioUrlCandidate[] = [];
        for (let step = 1; step <= emptyAfter.length; step += 1) {
          const expectedNum = anchorTrackNum + step;
          const hit = candsAfter.find(
            (c) => extractGenericTrackNumberFromFilename(c.name) === expectedNum
          );
          if (hit && !sequentialMatches.includes(hit)) {
            sequentialMatches.push(hit);
          }
        }
        if (sequentialMatches.length === emptyAfter.length) {
          countStrategyUsed = 'anchor_guided_sequence';
          emptyAfter.forEach((sec, idx) => {
            claimSection(
              sec,
              sequentialMatches[idx],
              `Đánh số nối tiếp từ link thủ công (#${anchorTrackNum + idx + 1})`
            );
          });
        }
      }
    }
  }

  // Pass 5: So sánh số chương truyện và số file audio:
  // - N = N -> tự động sắp xếp khớp 1–1 theo thứ tự
  // - N + 1 -> khả năng cao File 1 là file giới thiệu sách -> tự skip File 1 và khớp N file sau vào N chương!
  // (Vẫn an toàn tuyệt đối: nếu 17 track cho 7 chương mà chưa nhận diện được thì KHÔNG đoán bừa)
  const remainingStoryCandidates = cleanedCandidates.filter(
    (c) =>
      !usedUrls.has(c.url) &&
      classifyAudioCandidateRole(c.name) !== 'listening_exercise' &&
      classifyAudioCandidateRole(c.name) !== 'dossier_or_intro' &&
      !/(?:glossary|activities|exercises|answer|key)/i.test(c.name)
  );
  const remainingStories = storySections.filter((s) => !usedSectionIds.has(s.id));
  if (
    remainingStoryCandidates.length > 0 &&
    remainingStories.length > 0 &&
    remainingStoryCandidates.length === remainingStories.length
  ) {
    const naturallySorted = [...remainingStoryCandidates].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );
    countStrategyUsed = 'exact_story_count';
    naturallySorted.forEach((cand, idx) => {
      const targetSec = remainingStories[idx];
      if (targetSec) {
        claimSection(
          targetSec,
          cand,
          'Số file = Số chương truyện → Tự khớp theo thứ tự'
        );
      }
    });
  } else if (
    skipExtraIntro &&
    remainingStories.length > 0 &&
    remainingStoryCandidates.length === remainingStories.length + 1
  ) {
    const naturallySorted = [...remainingStoryCandidates].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );
    const introSkipped = naturallySorted[0];
    const chapterTracks = naturallySorted.slice(1);
    countStrategyUsed = 'intro_skip_plus_one';
    if (introSkipped) {
      skippedIntroCandidate = {
        name: introSkipped.name,
        url: introSkipped.url,
        reason: `Có ${remainingStoryCandidates.length} file cho ${remainingStories.length} chương truyện → bỏ qua File 1 ("${introSkipped.name}", khả năng cao là phần Giới thiệu mở đầu)`,
      };
    }
    chapterTracks.forEach((cand, idx) => {
      const targetSec = remainingStories[idx];
      if (targetSec) {
        claimSection(
          targetSec,
          cand,
          'Đã bỏ qua File 1 (Giới thiệu) → Khớp nối tiếp chương truyện'
        );
      }
    });
  }

  const unmatchedCandidates = cleanedCandidates.filter((c) => !usedUrls.has(c.url));
  return {
    urlBySectionId,
    urlByActivityId,
    matchedCount: matchedDetails.length + matchedActivityDetails.length,
    matchedDetails,
    matchedActivityDetails,
    unmatchedCandidates,
    skippedIntroCandidate,
    preservedAnchorsCount,
    scopedGroupLabel,
    scopedCandidateCount: cleanedCandidates.length,
    countStrategyUsed,
  };
}

/**
 * Quyết định nguồn Audio thực sự được phát cho học sinh ở mỗi mục:
 * - Có MP3 riêng (`section.audio_url`) -> phát file riêng từ 00:00 (bỏ qua mốc sách tránh xung đột).
 * - Có MP3 cả sách + mốc đoạn (`audio_end_sec > audio_start_sec`) -> phát đúng đoạn `[startSec, endSec]`.
 * - Sách cũ chỉ gắn `book.audio_url` chưa chia mốc -> chỉ fallback trên các chương truyện chính.
 * - Các mục phụ lục/bài tập không được gắn audio -> trả null (ẩn hoàn toàn trình phát).
 */
export function resolveEffectiveSectionAudio(
  section: Pick<
    ReadingSectionRecord,
    | 'title'
    | 'category'
    | 'word_count'
    | 'content_markdown'
    | 'audio_url'
    | 'audio_start_sec'
    | 'audio_end_sec'
  >,
  bookAudioUrl: string | null | undefined,
  allBookSections?: ReadonlyArray<
    Pick<ReadingSectionRecord, 'audio_start_sec' | 'audio_end_sec'>
  >
): EffectiveSectionAudio | null {
  const secUrl = String(section.audio_url ?? '').trim();
  if (secUrl) {
    return {
      url: secUrl,
      mode: 'section_standalone',
      startSec: 0,
      endSec: null,
    };
  }

  const bookUrl = String(bookAudioUrl ?? '').trim();
  if (!bookUrl) return null;

  const startSec = Math.max(0, Number(section.audio_start_sec ?? 0) || 0);
  const hasExplicitSegment =
    typeof section.audio_end_sec === 'number' &&
    section.audio_end_sec > startSec;

  if (hasExplicitSegment) {
    return {
      url: bookUrl,
      mode: 'book_segment',
      startSec,
      endSec: Number(section.audio_end_sec),
    };
  }

  // Check whether this book already has segmented chapters defined elsewhere
  const anyBookSegmentsConfigured = Boolean(
    allBookSections?.some(
      (s) =>
        typeof s.audio_end_sec === 'number' &&
        s.audio_end_sec > Math.max(0, Number(s.audio_start_sec ?? 0) || 0)
    )
  );

  if (anyBookSegmentsConfigured) {
    // Unchecked / supplementary sections MUST stay silent rather than playing full book MP3
    return null;
  }

  // Legacy book with unsegmented book.audio_url -> only surface player on actual story chapters
  if (isDefaultStoryAudioSection(section)) {
    return {
      url: bookUrl,
      mode: 'book_full_fallback',
      startSec: 0,
      endSec: null,
    };
  }

  return null;
}

export function snapSegmentsToNearestSilence(
  segments: ChapterAudioSegment[],
  silenceMidpointsSec: number[],
  maxSnapWindowSec = 12
): ChapterAudioSegment[] {
  if (silenceMidpointsSec.length === 0 || segments.length === 0) return segments;
  const sortedSilences = [...silenceMidpointsSec]
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  if (sortedSilences.length === 0) return segments;

  const result = segments.map((s) => ({ ...s }));
  const includedIndices = result
    .map((s, idx) => (s.included ? idx : -1))
    .filter((idx) => idx >= 0);

  for (let k = 0; k < includedIndices.length - 1; k++) {
    const curIdx = includedIndices[k];
    const nextIdx = includedIndices[k + 1];
    const boundary = result[curIdx].endSec;

    let bestMid: number | null = null;
    let bestDist = maxSnapWindowSec + 0.001;
    for (const mid of sortedSilences) {
      const dist = Math.abs(mid - boundary);
      if (dist <= maxSnapWindowSec && dist < bestDist) {
        bestDist = dist;
        bestMid = Math.round(mid);
      }
    }

    if (
      bestMid !== null &&
      bestMid > result[curIdx].startSec + 4 &&
      bestMid < result[nextIdx].endSec - 4
    ) {
      result[curIdx].endSec = bestMid;
      result[nextIdx].startSec = bestMid;
    }
  }

  return result;
}

export async function detectAudioSilenceMidpointsBestEffort(
  audioUrl: string
): Promise<number[]> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return [];
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return [];

  try {
    const res = await fetch(audioUrl, { mode: 'cors' });
    if (!res.ok) return [];
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 80 * 1024 * 1024) return [];

    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(buf);
      const data = decoded.getChannelData(0);
      const sr = decoded.sampleRate || 44100;
      const stepSamples = Math.max(1, Math.floor(sr * 0.25)); // 250ms windows
      const midpoints: number[] = [];

      let silenceStartIdx: number | null = null;
      const minGapWindows = 3; // >= 0.75s silence

      for (let w = 0; w * stepSamples < data.length; w++) {
        const start = w * stepSamples;
        const end = Math.min(data.length, start + stepSamples);
        let sqSum = 0;
        const sampleStride = Math.max(1, Math.floor((end - start) / 120));
        let count = 0;
        for (let i = start; i < end; i += sampleStride) {
          const v = data[i];
          sqSum += v * v;
          count += 1;
        }
        const rms = count > 0 ? Math.sqrt(sqSum / count) : 0;
        if (rms < 0.015) {
          if (silenceStartIdx === null) silenceStartIdx = w;
        } else {
          if (silenceStartIdx !== null && w - silenceStartIdx >= minGapWindows) {
            const midSec = ((silenceStartIdx + w) / 2) * 0.25;
            midpoints.push(Number(midSec.toFixed(1)));
          }
          silenceStartIdx = null;
        }
      }

      return midpoints;
    } finally {
      await ctx.close().catch(() => undefined);
    }
  } catch {
    return [];
  }
}
