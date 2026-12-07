import type {
  AnswerOption,
  ListeningDiagnosticEvidence,
  SavedAnswerLoopRange,
  ToeicPart,
} from '../types';
import {
  isPlaceholderOptionText,
  parsePart1Script,
  parsePart2Script,
  splitScriptIntoSentences,
} from './listeningScriptParser';

export const AUDIO_LOOP_STORAGE_KEY = 'audio_loop_segments_v1';

export type AudioLoopMode =
  | 'off'
  | 'key_only'
  | 'stem_and_key'
  | 'distractor_chosen'
  | 'custom';

export interface AudioTimeRange {
  startSec: number;
  endSec: number;
}

export interface PartQuickJumpSegment {
  key: 'Q' | 'A' | 'B' | 'C' | 'D';
  label: string;
  startSec: number;
  endSec: number;
}

export interface EstimatedAudioSegments {
  duration: number;
  estimationSource: 'saved' | 'part12_script' | 'part34_script_match' | 'fallback_cursor';
  hasSavedCustomRange: boolean;
  savedRange: AudioTimeRange | null;
  keyRange: AudioTimeRange | null;
  stemRange: AudioTimeRange | null;
  distractorRange: AudioTimeRange | null;
  quickJumps: PartQuickJumpSegment[];
  matchedScriptSentence: string | null;
}

export interface LoopStorageKeyInput {
  canonicalCode?: string | null;
  questionId?: string | null;
  errorItemId?: string | null;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'to', 'of', 'in', 'on', 'at', 'for', 'from', 'by', 'with', 'about',
  'as', 'into', 'like', 'through', 'after', 'over', 'between', 'out',
  'and', 'or', 'but', 'so', 'yet', 'if', 'that', 'this', 'these', 'those',
  'it', 'its', 'they', 'them', 'their', 'he', 'him', 'his', 'she', 'her',
  'we', 'us', 'our', 'you', 'your', 'i', 'me', 'my', 'will', 'would',
  'can', 'could', 'should', 'may', 'might', 'must', 'have', 'has', 'had',
  'do', 'does', 'did', 'not', 'no', 'yes', 'very', 'just', 'there', 'here',
]);

function roundTenths(sec: number): number {
  return Math.round(sec * 10) / 10;
}

export function clampAudioRange(
  startSec: number,
  endSec: number,
  duration: number,
  minSpan = 0.5
): AudioTimeRange {
  const safeDur = Number.isFinite(duration) && duration > 0 ? duration : 10;
  const effMinSpan = Math.min(Math.max(0.2, minSpan), safeDur);
  let s = Number.isFinite(startSec) ? Math.max(0, startSec) : 0;
  let e = Number.isFinite(endSec) ? Math.min(safeDur, endSec) : safeDur;

  if (s >= e || e - s < effMinSpan) {
    if (s + effMinSpan <= safeDur) {
      e = s + effMinSpan;
    } else {
      e = safeDur;
      s = Math.max(0, safeDur - effMinSpan);
    }
  }
  return {
    startSec: roundTenths(s),
    endSec: roundTenths(e),
  };
}

export function createCursorFallbackLoopRange(
  currentTime: number,
  duration: number
): AudioTimeRange {
  const safeDur = Number.isFinite(duration) && duration > 0 ? duration : 10;
  const cur = Number.isFinite(currentTime) ? Math.max(0, Math.min(safeDur, currentTime)) : 0;
  let start = Math.max(0, cur - 2);
  let end = Math.min(safeDur, cur + 3);
  if (end - start < Math.min(5, safeDur)) {
    if (start === 0) {
      end = Math.min(safeDur, 5);
    } else if (end >= safeDur) {
      start = Math.max(0, safeDur - 5);
    }
  }
  return clampAudioRange(start, end, safeDur, Math.min(1, safeDur));
}

export function buildLoopStorageKeys(input: LoopStorageKeyInput): string[] {
  const keys: string[] = [];
  const code = String(input.canonicalCode ?? '')
    .trim()
    .toLowerCase();
  if (code) keys.push(`code:${code}`);
  const qid = String(input.questionId ?? '').trim();
  if (qid) keys.push(`q:${qid}`);
  const ebId = String(input.errorItemId ?? '').trim();
  if (ebId) keys.push(`eb:${ebId}`);
  return keys;
}

export function readSavedAudioLoopMap(): Record<string, SavedAnswerLoopRange> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(AUDIO_LOOP_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, SavedAnswerLoopRange>;
  } catch {
    return {};
  }
}

function isValidSavedRange(r: unknown): r is SavedAnswerLoopRange {
  if (!r || typeof r !== 'object') return false;
  const cand = r as Partial<SavedAnswerLoopRange>;
  return (
    typeof cand.startSec === 'number' &&
    typeof cand.endSec === 'number' &&
    Number.isFinite(cand.startSec) &&
    Number.isFinite(cand.endSec) &&
    cand.startSec >= 0 &&
    cand.endSec > cand.startSec + 0.2
  );
}

export function getSavedAudioLoopRange(
  input: LoopStorageKeyInput,
  diagnosticEvidence?: ListeningDiagnosticEvidence | null
): SavedAnswerLoopRange | null {
  const evidenceRange = isValidSavedRange(diagnosticEvidence?.answer_loop_range)
    ? diagnosticEvidence!.answer_loop_range!
    : null;

  const map = readSavedAudioLoopMap();
  let localRange: SavedAnswerLoopRange | null = null;
  for (const k of buildLoopStorageKeys(input)) {
    const candidate = map[k];
    if (isValidSavedRange(candidate)) {
      localRange = candidate;
      break;
    }
  }

  if (localRange && evidenceRange) {
    const localTs = Date.parse(localRange.updatedAt || '') || 0;
    const evTs = Date.parse(evidenceRange.updatedAt || '') || 0;
    return localTs >= evTs ? localRange : evidenceRange;
  }
  return localRange ?? evidenceRange ?? null;
}

export function saveAudioLoopRangeLocal(
  input: LoopStorageKeyInput,
  range: SavedAnswerLoopRange
): Record<string, SavedAnswerLoopRange> {
  const next = { ...readSavedAudioLoopMap() };
  const keys = buildLoopStorageKeys(input);
  for (const k of keys) {
    next[k] = range;
  }
  if (typeof window !== 'undefined' && window.localStorage && keys.length > 0) {
    try {
      window.localStorage.setItem(AUDIO_LOOP_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
  return next;
}

export function clearAudioLoopRangeLocal(input: LoopStorageKeyInput): void {
  const keys = buildLoopStorageKeys(input);
  if (keys.length === 0) return;
  const next = { ...readSavedAudioLoopMap() };
  for (const k of keys) {
    delete next[k];
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(AUDIO_LOOP_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors cleanly
    }
  }
}

interface SpokenBlock {
  key: 'Q' | 'A' | 'B' | 'C' | 'D';
  label: string;
  text: string;
}

function distributeSpokenBlocks(
  blocks: SpokenBlock[],
  duration: number
): PartQuickJumpSegment[] {
  if (blocks.length === 0 || !Number.isFinite(duration) || duration <= 0) {
    return [];
  }

  const gapCount = Math.max(0, blocks.length - 1);
  // Ideal Part 1/2 pacing: ~1.0s intro, ~1.1s pause between stem & options
  let introPad = Math.min(1.0, Math.max(0.25, duration * 0.075));
  let gapSec = Math.min(1.1, Math.max(0.35, duration * 0.068));

  const fixedOverhead = introPad + gapCount * gapSec;
  const maxOverhead = duration * 0.45;
  if (fixedOverhead > maxOverhead && fixedOverhead > 0) {
    const scale = maxOverhead / fixedOverhead;
    introPad *= scale;
    gapSec *= scale;
  }

  const spokenBudget = Math.max(0.5, duration - introPad - gapCount * gapSec);
  const weights = blocks.map((b) => {
    const clean = b.text.replace(/\s+/g, ' ').trim();
    const words = clean ? clean.split(/\s+/).length : 0;
    return Math.max(10, clean.length + words * 2);
  });
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  const cushionBefore = duration >= 6 ? 0.4 : Math.min(0.4, duration * 0.05);
  const cushionAfter = duration >= 6 ? 0.5 : Math.min(0.5, duration * 0.06);

  let cursor = introPad;
  const result: PartQuickJumpSegment[] = [];

  for (let i = 0; i < blocks.length; i += 1) {
    const blockDuration = (weights[i] / totalWeight) * spokenBudget;
    const rawStart = cursor;
    const rawEnd = cursor + blockDuration;
    const padded = clampAudioRange(
      rawStart - cushionBefore,
      rawEnd + cushionAfter,
      duration,
      Math.min(0.7, duration * 0.15)
    );
    result.push({
      key: blocks[i].key,
      label: blocks[i].label,
      startSec: padded.startSec,
      endSec: padded.endSec,
    });
    cursor = rawEnd + gapSec;
  }

  return result;
}

function tokenizeContentWords(text?: string | null): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function stripSpeakerTag(sentence: string): string {
  return sentence
    .replace(
      /^(?:M-(?:Au|Br|Cn|Am|US|UK|Ca)|W-(?:Au|Br|Cn|Am|US|UK|Ca)|[MW]\d|Man|Woman|Male|Female|Speaker\s*\d+|Narrator|Host|Interviewer|Guest)\s*:\s*/i,
      ''
    )
    .trim();
}

function extractQuotedEnglishClues(explanation?: string | null): string[] {
  if (!explanation) return [];
  const matches: string[] = [];
  const re = /["“'`]([A-Za-z0-9][A-Za-z0-9\s,'’.-]{2,80})["”'`]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(explanation)) !== null) {
    const phrase = m[1].trim();
    if (phrase.split(/\s+/).length >= 1) {
      matches.push(phrase);
    }
  }
  return matches;
}

interface IndexedSentence {
  raw: string;
  cleanSentence: string;
  charStart: number;
  charEnd: number;
  score: number;
}

function matchLongAudioSentence(params: {
  duration: number;
  script: string;
  correctOptionText?: string | null;
  explanation?: string | null;
  evidenceSentence?: string | null;
  diagnosticEvidence?: ListeningDiagnosticEvidence | null;
}): { range: AudioTimeRange; matchedScriptSentence: string } | null {
  const cleanedScript = params.script
    .replace(/^(?:\[?\b(?:audio\s*)?(?:transcript|script)\b\]?\s*:\s*)/i, '')
    .trim();
  const totalLen = cleanedScript.length;
  if (totalLen < 12) return null;

  // Split into sentence chunks with exact charStart / charEnd inside cleanedScript
  const sentences: IndexedSentence[] = [];
  for (const chunk of splitScriptIntoSentences(cleanedScript)) {
    const trimmed = chunk.text.trim();
    if (!trimmed) continue;
    // Skip pure teacher summary lines after arrows or notes
    if (/^(?:→|->|=>|Giải thích|Đáp án|Key|Answer)\b/i.test(trimmed)) continue;
    const cleanSentence = stripSpeakerTag(trimmed);
    if (cleanSentence.length < 4) continue;
    sentences.push({
      raw: trimmed,
      cleanSentence,
      charStart: chunk.start,
      charEnd: chunk.end,
      score: 0,
    });
  }

  if (sentences.length === 0) return null;

  const evNeedle = String(params.evidenceSentence ?? '').trim().toLowerCase();
  const evWords = new Set(tokenizeContentWords(params.evidenceSentence));
  const correctWords = new Set(tokenizeContentWords(params.correctOptionText));
  const answerHighlights = (params.diagnosticEvidence?.script_highlights ?? [])
    .filter((h) => h.kind === 'answer' && h.quote?.trim().length >= 3)
    .map((h) => h.quote.trim().toLowerCase());
  const quotedClues = extractQuotedEnglishClues(params.explanation).map((q) =>
    q.toLowerCase()
  );

  for (const s of sentences) {
    const sLower = s.cleanSentence.toLowerCase();
    const sWords = new Set(tokenizeContentWords(s.cleanSentence));

    // Strongest signal: explicit evidence sentence substring match
    if (evNeedle.length >= 6) {
      if (sLower.includes(evNeedle) || evNeedle.includes(sLower)) {
        s.score += 100;
      }
      let evOverlap = 0;
      for (const w of evWords) {
        if (sWords.has(w)) evOverlap += 1;
      }
      s.score += evOverlap * 10;
    }

    // Answer highlight quotes detected by listeningErrorAnalyzer
    for (const q of answerHighlights) {
      if (sLower.includes(q)) {
        s.score += 24;
      }
    }

    // Quoted English clues from pedagogical explanation
    for (const clue of quotedClues) {
      if (clue.length >= 4 && sLower.includes(clue)) {
        s.score += 16;
      } else {
        for (const w of tokenizeContentWords(clue)) {
          if (sWords.has(w)) s.score += 5;
        }
      }
    }

    // Keyword overlap with correct option text
    for (const w of correctWords) {
      if (sWords.has(w)) {
        s.score += 6;
      }
    }
  }

  let bestIdx = 0;
  for (let i = 1; i < sentences.length; i += 1) {
    if (sentences[i].score > sentences[bestIdx].score) {
      bestIdx = i;
    }
  }

  // Fallback if scores are all zero: pick middle sentence rather than failing completely
  if (sentences[bestIdx].score <= 0) {
    bestIdx = Math.floor(sentences.length / 2);
  }

  const chosen = sentences[bestIdx];
  let spanStart = chosen.charStart;
  let spanEnd = chosen.charEnd;

  // Include 1 adjacent sentence if chosen sentence is very brief so speaker context isn't clipped
  if (chosen.cleanSentence.length < 48 && bestIdx + 1 < sentences.length) {
    const nextSent = sentences[bestIdx + 1];
    if (nextSent.charEnd - spanStart <= 220) {
      spanEnd = nextSent.charEnd;
    }
  }

  const rawStartSec = (spanStart / totalLen) * params.duration;
  const rawEndSec = (spanEnd / totalLen) * params.duration;

  const cushionBefore = params.duration >= 8 ? 1.5 : Math.min(1.5, params.duration * 0.12);
  const cushionAfter = params.duration >= 8 ? 1.8 : Math.min(1.8, params.duration * 0.15);

  const range = clampAudioRange(
    rawStartSec - cushionBefore,
    rawEndSec + cushionAfter,
    params.duration,
    Math.min(2.5, params.duration * 0.35)
  );

  return {
    range,
    matchedScriptSentence: chosen.cleanSentence,
  };
}

export interface EstimateAudioSegmentsParams {
  duration: number;
  part: ToeicPart;
  audioScript?: string | null;
  options?: Partial<Record<AnswerOption, string>>;
  correctOption: string;
  selectedOption?: string | null;
  explanation?: string | null;
  evidenceSentence?: string | null;
  diagnosticEvidence?: ListeningDiagnosticEvidence | null;
  savedLoopRange?: SavedAnswerLoopRange | null;
}

/**
 * Estimates smart `[startSec, endSec]` answer and distractor loop windows on an audio track.
 * Priority:
 * 1) Saved custom loop range (`savedLoopRange` / `diagnostic_evidence.answer_loop_range` / `localStorage`)
 * 2) Part 1 & Part 2 auto-estimation from `parsedScript` + `-0.4s / +0.5s` safety cushions
 * 3) Part 3, Part 4 & IELTS Listening sentence match from `audio_script` + `-1.5s / +1.8s` cushions
 * 4) Null `keyRange` (uses 5s cursor window on demand) when no script exists
 */
export function estimateAudioAnswerSegments(
  params: EstimateAudioSegmentsParams
): EstimatedAudioSegments {
  const safeDuration =
    Number.isFinite(params.duration) && params.duration > 0 ? params.duration : 0;
  const savedRangeNormalized = isValidSavedRange(params.savedLoopRange) && safeDuration > 0
    ? clampAudioRange(
        params.savedLoopRange!.startSec,
        params.savedLoopRange!.endSec,
        safeDuration
      )
    : null;

  if (safeDuration <= 0) {
    return {
      duration: 0,
      estimationSource: savedRangeNormalized ? 'saved' : 'fallback_cursor',
      hasSavedCustomRange: Boolean(savedRangeNormalized),
      savedRange: savedRangeNormalized,
      keyRange: savedRangeNormalized,
      stemRange: null,
      distractorRange: null,
      quickJumps: [],
      matchedScriptSentence: null,
    };
  }

  const corKey = String(params.correctOption ?? '')
    .trim()
    .toUpperCase() as AnswerOption;
  const selKey = String(params.selectedOption ?? '')
    .trim()
    .toUpperCase() as AnswerOption;

  const cleanScript = String(params.audioScript ?? '').trim();

  // Priority 2: TOEIC Part 1 & Part 2 segment distribution
  if (params.part === 1 || params.part === 2) {
    const blocks: SpokenBlock[] = [];

    if (params.part === 2) {
      const p2 = cleanScript ? parsePart2Script(cleanScript) : null;
      const stemTxt = p2?.promptText?.trim() ?? '';
      if (stemTxt) {
        blocks.push({ key: 'Q', label: 'Câu hỏi', text: stemTxt });
      }
      for (const opt of ['A', 'B', 'C'] as const) {
        const fromScript = p2?.responses?.[opt]?.trim() ?? '';
        const fromOpts = !isPlaceholderOptionText(params.options?.[opt])
          ? String(params.options?.[opt] ?? '').trim()
          : '';
        const txt = fromScript || fromOpts;
        if (txt) {
          blocks.push({ key: opt, label: `(${opt})`, text: txt });
        }
      }
    } else {
      const p1Statements = cleanScript ? parsePart1Script(cleanScript) : [];
      const stmtByOpt = new Map(p1Statements.map((s) => [s.option, s.text]));
      for (const opt of ['A', 'B', 'C', 'D'] as const) {
        const fromScript = stmtByOpt.get(opt)?.trim() ?? '';
        const fromOpts = !isPlaceholderOptionText(params.options?.[opt])
          ? String(params.options?.[opt] ?? '').trim()
          : '';
        const txt = fromScript || fromOpts;
        if (txt) {
          blocks.push({ key: opt, label: `(${opt})`, text: txt });
        }
      }
    }

    const optionBlockCount = blocks.filter((b) => b.key !== 'Q').length;
    if (optionBlockCount >= 2) {
      const jumps = distributeSpokenBlocks(blocks, safeDuration);
      const jumpByKey = new Map(jumps.map((j) => [j.key, j]));
      const stemHit = jumpByKey.get('Q');
      const keyHit = jumpByKey.get(corKey as 'A' | 'B' | 'C' | 'D');
      const distHit =
        selKey && selKey !== corKey
          ? jumpByKey.get(selKey as 'A' | 'B' | 'C' | 'D')
          : undefined;

      const autoKeyRange = keyHit
        ? { startSec: keyHit.startSec, endSec: keyHit.endSec }
        : null;

      return {
        duration: safeDuration,
        estimationSource: savedRangeNormalized
          ? 'saved'
          : autoKeyRange
            ? 'part12_script'
            : 'fallback_cursor',
        hasSavedCustomRange: Boolean(savedRangeNormalized),
        savedRange: savedRangeNormalized,
        keyRange: savedRangeNormalized ?? autoKeyRange,
        stemRange: stemHit
          ? { startSec: stemHit.startSec, endSec: stemHit.endSec }
          : null,
        distractorRange: distHit
          ? { startSec: distHit.startSec, endSec: distHit.endSec }
          : null,
        quickJumps: jumps,
        matchedScriptSentence: null,
      };
    }
  }

  // Priority 3: Part 3, Part 4 & IELTS Listening long script keyword/evidence matching
  if (cleanScript) {
    const matched = matchLongAudioSentence({
      duration: safeDuration,
      script: cleanScript,
      correctOptionText: params.options?.[corKey] ?? '',
      explanation: params.explanation,
      evidenceSentence: params.evidenceSentence,
      diagnosticEvidence: params.diagnosticEvidence,
    });
    if (matched) {
      return {
        duration: safeDuration,
        estimationSource: savedRangeNormalized ? 'saved' : 'part34_script_match',
        hasSavedCustomRange: Boolean(savedRangeNormalized),
        savedRange: savedRangeNormalized,
        keyRange: savedRangeNormalized ?? matched.range,
        stemRange: null,
        distractorRange: null,
        quickJumps: [],
        matchedScriptSentence: matched.matchedScriptSentence,
      };
    }
  }

  // Priority 4: Saved range alone or no script available -> cursor fallback on demand
  return {
    duration: safeDuration,
    estimationSource: savedRangeNormalized ? 'saved' : 'fallback_cursor',
    hasSavedCustomRange: Boolean(savedRangeNormalized),
    savedRange: savedRangeNormalized,
    keyRange: savedRangeNormalized,
    stemRange: null,
    distractorRange: null,
    quickJumps: [],
    matchedScriptSentence: null,
  };
}
