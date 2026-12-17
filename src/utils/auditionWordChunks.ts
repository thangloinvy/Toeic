/**
 * Pronunciation/morphology aware word chunking for Audition 3D.
 *
 * Instead of picking random letters, learners type whole CHUNKS that carry meaning or sound:
 *   re | im | burse | ment  ->  Tiền tố · Gốc từ · Gốc từ · Hậu tố
 *   bud | get               ->  Âm tiết · Âm tiết
 * The rules are deterministic (no randomness) so students can learn the pattern and predict
 * which chunk comes next. Everything here is pure and unit-tested.
 */

export type AuditionChunkKind = 'prefix' | 'root' | 'suffix' | 'syllable' | 'word';

export interface AuditionWordChunk {
  text: string;
  /** Index (inclusive) into the trimmed word, spaces included. */
  start: number;
  /** Index (exclusive). */
  end: number;
  kind: AuditionChunkKind;
}

export const AUDITION_CHUNK_LABELS: Record<AuditionChunkKind, string> = {
  prefix: 'Tiền tố',
  root: 'Gốc từ',
  suffix: 'Hậu tố',
  syllable: 'Âm tiết',
  word: 'Từ',
};

const PREFIXES = [
  'counter',
  'contra',
  'inter',
  'trans',
  'under',
  'super',
  'multi',
  'over',
  'semi',
  'anti',
  'auto',
  'dis',
  'mis',
  'pre',
  'pro',
  'sub',
  'non',
  'con',
  'com',
  'out',
  'ex',
  'un',
  'in',
  'im',
  'en',
  'em',
  're',
  'de',
  'co',
] as const;

const SUFFIXES = [
  'ization',
  'isation',
  'ation',
  'ition',
  'ment',
  'ness',
  'tion',
  'sion',
  'ship',
  'able',
  'ible',
  'ical',
  'ance',
  'ence',
  'ally',
  'less',
  'ful',
  'ous',
  'ive',
  'ing',
  'ity',
  'ize',
  'ise',
  'ify',
  'ate',
  'est',
  'ent',
  'ant',
  'age',
  'ure',
  'ism',
  'ist',
  'ery',
  'ary',
  'ory',
  'ee',
  'ly',
  'al',
  'er',
  'or',
  'ed',
  'es',
  'ic',
] as const;

/** Words that merely look like they carry an affix. */
const NO_AFFIX_WORDS = new Set([
  'enough',
  'during',
  'ready',
  'reason',
  'really',
  'real',
  'rest',
  'result',
  'interest',
  'invoice',
  'order',
  'other',
  'another',
  'number',
  'paper',
  'water',
  'office',
  'price',
  'service',
  'ender',
  'under',
  'inter',
]);

const COMPOUND_HEADS = new Set([
  'ware',
  'dead',
  'soft',
  'hard',
  'head',
  'work',
  'week',
  'back',
  'bank',
  'book',
  'time',
  'land',
  'sales',
  'pay',
  'cash',
  'fire',
  'home',
  'mail',
  'note',
  'road',
  'rail',
  'post',
  'stock',
  'news',
  'check',
  'over',
  'out',
  'under',
  'data',
  'web',
  'team',
]);

const COMPOUND_TAILS = new Set([
  'house',
  'line',
  'work',
  'room',
  'ware',
  'book',
  'time',
  'land',
  'board',
  'port',
  'bank',
  'mark',
  'roll',
  'desk',
  'side',
  'point',
  'pack',
  'flow',
  'shop',
  'store',
  'stock',
  'place',
  'ground',
  'hold',
  'box',
  'case',
  'card',
  'sheet',
  'list',
  'quarters',
  'base',
  'site',
  'view',
  'time',
]);

function detectCompound(lower: string): number {
  if (lower.length < 7) return -1;
  for (let i = 3; i <= lower.length - 3; i++) {
    if (COMPOUND_HEADS.has(lower.slice(0, i)) && COMPOUND_TAILS.has(lower.slice(i))) return i;
  }
  return -1;
}

const VALID_ONSETS = new Set([
  'bl',
  'br',
  'cl',
  'cr',
  'dr',
  'fl',
  'fr',
  'gl',
  'gr',
  'pl',
  'pr',
  'sc',
  'sk',
  'sl',
  'sm',
  'sn',
  'sp',
  'st',
  'sw',
  'tr',
  'tw',
  'str',
  'spr',
  'scr',
  'spl',
]);

const DIGRAPHS = ['ch', 'sh', 'th', 'ph', 'wh', 'ck', 'ng', 'gh', 'qu'];

function isVowelAt(word: string, i: number): boolean {
  const ch = word[i];
  if (ch === 'a' || ch === 'e' || ch === 'i' || ch === 'o' || ch === 'u') {
    // "qu" => the u is consonantal
    return !(ch === 'u' && i > 0 && word[i - 1] === 'q');
  }
  if (ch === 'y') {
    if (i === 0) return false;
    if (i + 1 < word.length && 'aeiou'.includes(word[i + 1])) return false;
    return true;
  }
  return false;
}

function hasVowel(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    if (isVowelAt(text, i)) return true;
  }
  return false;
}

function splitConsonantUnits(cluster: string): string[] {
  const units: string[] = [];
  let i = 0;
  while (i < cluster.length) {
    const pair = cluster.slice(i, i + 2);
    if (DIGRAPHS.includes(pair)) {
      units.push(pair);
      i += 2;
    } else {
      units.push(cluster[i]);
      i += 1;
    }
  }
  return units;
}

/**
 * Splits a single lower-case word (letters only) into pronounceable syllables using
 * vowel-group + consonant-cluster rules (V-CV, VC-CV, onset-aware for 3+ consonants).
 */
export function syllabifyWord(word: string): Array<{ start: number; end: number }> {
  const w = word.toLowerCase();
  const len = w.length;
  if (len <= 3) return [{ start: 0, end: len }];

  const nuclei: Array<{ s: number; e: number }> = [];
  let i = 0;
  while (i < len) {
    if (isVowelAt(w, i)) {
      let j = i;
      while (j < len && isVowelAt(w, j)) j++;
      nuclei.push({ s: i, e: j });
      i = j;
    } else {
      i++;
    }
  }

  // Silent final "e" (make, line) is not a syllable, but consonant+"le" (table) is.
  if (nuclei.length > 1) {
    const last = nuclei[nuclei.length - 1];
    const isFinalE = last.s === len - 1 && last.e === len && w[len - 1] === 'e';
    const prevIsConsonant = len >= 2 && !isVowelAt(w, len - 2);
    const isConsonantLe = len >= 3 && w[len - 2] === 'l' && !isVowelAt(w, len - 3);
    if (isFinalE && prevIsConsonant && !isConsonantLe) {
      nuclei.pop();
    }
  }
  if (nuclei.length <= 1) return [{ start: 0, end: len }];

  const boundaries: number[] = [];
  for (let n = 0; n < nuclei.length - 1; n++) {
    const from = nuclei[n].e;
    const to = nuclei[n + 1].s;
    const cluster = w.slice(from, to);
    const units = splitConsonantUnits(cluster);
    const m = units.length;
    if (m === 0) {
      boundaries.push(from);
      continue;
    }
    let boundary: number;
    const nextNucleus = nuclei[n + 1];
    const isConsonantLeEnding =
      n === nuclei.length - 2 &&
      nextNucleus.s === len - 1 &&
      w[len - 1] === 'e' &&
      w[len - 2] === 'l' &&
      m >= 2;
    if (isConsonantLeEnding) {
      boundary = Math.max(from, to - 2); // ta-ble, can-dle, sin-gle
    } else if (m === 1) {
      const unit = units[0];
      // V-CV (open syllable); x / ck / ng close the previous syllable (ex-ec-ute, sing-er)
      boundary = unit === 'ck' || unit === 'ng' || unit === 'x' ? to : from;
    } else if (m === 2) {
      const firstUnitLen = units[0].length;
      boundary = from + firstUnitLen; // VC-CV
    } else {
      const lastPair = units[m - 2] + units[m - 1];
      const lastTriple = m >= 3 ? units[m - 3] + units[m - 2] + units[m - 1] : '';
      const lastUnitsLen = units[m - 1].length;
      const pairLen = units[m - 2].length + lastUnitsLen;
      const tripleLen = m >= 3 ? units[m - 3].length + pairLen : 0;
      if (m >= 4 && VALID_ONSETS.has(lastTriple)) {
        boundary = to - tripleLen;
      } else if (VALID_ONSETS.has(lastPair)) {
        boundary = to - pairLen;
      } else {
        boundary = to - lastUnitsLen;
      }
      boundary = Math.max(from + 1, boundary);
    }
    boundaries.push(boundary);
  }

  const ranges: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  for (const b of boundaries) {
    ranges.push({ start: cursor, end: b });
    cursor = b;
  }
  ranges.push({ start: cursor, end: len });
  return ranges.filter((r) => r.end > r.start);
}

interface MorphologySplit {
  prefixEnd: number;
  suffixStart: number;
}

function startsWithValidOnset(rest: string): boolean {
  let cons = '';
  for (let i = 0; i < rest.length && !isVowelAt(rest, i); i++) cons += rest[i];
  if (cons.length <= 1) return true;
  if (DIGRAPHS.includes(cons)) return true;
  if (cons.length === 2) return VALID_ONSETS.has(cons);
  if (cons.length === 3) return VALID_ONSETS.has(cons);
  return false;
}

/** Words that start like a prefix but are not prefixed. */
const NO_PREFIX_STARTS = ['reason', 'ready', 'real', 'rest', 'result', 'interest', 'enough', 'deal', 'dec', 'deli'];

function detectMorphology(word: string): MorphologySplit {
  const none: MorphologySplit = { prefixEnd: 0, suffixStart: word.length };
  if (word.length < 6 || NO_AFFIX_WORDS.has(word)) return none;

  let suffixStart = word.length;
  for (const suffix of SUFFIXES) {
    if (!word.endsWith(suffix)) continue;
    const root = word.slice(0, word.length - suffix.length);
    if (root.length < 3 || !hasVowel(root)) continue;
    if (suffix.length <= 2 && word.length < 6) continue;
    if (['ate', 'est', 'ent', 'ant', 'age', 'ure', 'ing', 'ive', 'ous', 'ity', 'ize', 'ise', 'ify'].includes(suffix) && word.length < 7) {
      continue;
    }
    if (suffix === 'es' || suffix === 'ed' || suffix === 'er' || suffix === 'or') {
      // keep verbs/nouns like "needed", "teacher" splittable only when the root is substantial
      if (root.length < 4) continue;
    }
    suffixStart = word.length - suffix.length;
    break;
  }

  let prefixEnd = 0;
  const body = word.slice(0, suffixStart);
  const blockedPrefix = NO_PREFIX_STARTS.some((start) => word.startsWith(start));
  for (const prefix of PREFIXES) {
    if (blockedPrefix) break;
    if (!body.startsWith(prefix)) continue;
    const rest = body.slice(prefix.length);
    const minRest = prefix.length <= 2 ? 4 : 3;
    if (rest.length < minRest || !hasVowel(rest)) continue;
    if (!startsWithValidOnset(rest)) continue;
    if (isVowelAt(rest, 0) && prefix !== 're' && prefix !== 'un') continue;
    prefixEnd = prefix.length;
    break;
  }
  return { prefixEnd, suffixStart };
}

function chunkSingleToken(token: string, offset: number): AuditionWordChunk[] {
  const lower = token.toLowerCase();
  const len = lower.length;
  if (len <= 4) {
    return [{ text: token, start: offset, end: offset + len, kind: 'word' }];
  }

  const compoundAt = detectCompound(lower);
  if (compoundAt > 0) {
    return [
      { text: token.slice(0, compoundAt), start: offset, end: offset + compoundAt, kind: 'root' },
      { text: token.slice(compoundAt), start: offset + compoundAt, end: offset + len, kind: 'root' },
    ];
  }

  const { prefixEnd, suffixStart } = detectMorphology(lower);
  const hasAffix = prefixEnd > 0 || suffixStart < len;
  const chunks: AuditionWordChunk[] = [];

  const push = (s: number, e: number, kind: AuditionChunkKind) => {
    if (e > s) chunks.push({ text: token.slice(s, e), start: offset + s, end: offset + e, kind });
  };

  if (!hasAffix) {
    const syllables = syllabifyWord(lower);
    if (syllables.length <= 1) {
      return [{ text: token, start: offset, end: offset + len, kind: 'word' }];
    }
    for (const syl of syllables) push(syl.start, syl.end, 'syllable');
    return chunks;
  }

  push(0, prefixEnd, 'prefix');
  const rootText = lower.slice(prefixEnd, suffixStart);
  if (rootText.length > 5) {
    for (const syl of syllabifyWord(rootText)) {
      push(prefixEnd + syl.start, prefixEnd + syl.end, 'root');
    }
  } else {
    push(prefixEnd, suffixStart, 'root');
  }
  push(suffixStart, len, 'suffix');
  return chunks;
}

/**
 * Segments a vocabulary word/phrase into learning chunks. Offsets refer to the TRIMMED word
 * (spaces included) so they line up with Audition keycap slots.
 */
export function segmentWordIntoChunks(word: string): AuditionWordChunk[] {
  const clean = String(word ?? '').trim();
  if (!clean) return [];
  const chunks: AuditionWordChunk[] = [];
  const tokenRe = /\S+/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(clean)) !== null) {
    chunks.push(...chunkSingleToken(match[0], match.index));
  }
  return chunks;
}

function letterCount(chunk: AuditionWordChunk): number {
  return chunk.text.replace(/\s+/g, '').length;
}

const EXPANSION_RANK: Record<AuditionChunkKind, number> = {
  root: 0,
  syllable: 1,
  word: 1,
  prefix: 2,
  suffix: 3,
};

/**
 * Chooses WHICH chunks to type for a turn that needs about `targetLetters` letters.
 * Rule (always the same): start from the root (or the heaviest syllable), then grow outward —
 * neighbouring root pieces first, then prefix, then suffix; ties grow to the right.
 * Returns ascending chunk indices (contiguous), never empty.
 */
export function pickAuditionChunkSelection(
  chunks: readonly AuditionWordChunk[],
  targetLetters: number
): number[] {
  if (chunks.length === 0) return [];
  const total = chunks.reduce((sum, c) => sum + letterCount(c), 0);
  if (targetLetters >= total) return chunks.map((_, i) => i);

  const rootIdx = chunks.map((c, i) => (c.kind === 'root' ? i : -1)).filter((i) => i >= 0);
  const sylIdx = chunks.map((c, i) => (c.kind === 'syllable' ? i : -1)).filter((i) => i >= 0);
  const pool = rootIdx.length > 0 ? rootIdx : sylIdx.length > 0 ? sylIdx : [0];
  // Heaviest piece first (it usually carries the stress); ties -> earliest
  let start = pool[0];
  for (const idx of pool) {
    if (letterCount(chunks[idx]) > letterCount(chunks[start])) start = idx;
  }

  let left = start;
  let right = start;
  let letters = letterCount(chunks[start]);
  while (letters < targetLetters && (left > 0 || right < chunks.length - 1)) {
    const canLeft = left > 0;
    const canRight = right < chunks.length - 1;
    let takeLeft: boolean;
    if (canLeft && canRight) {
      takeLeft = EXPANSION_RANK[chunks[left - 1].kind] < EXPANSION_RANK[chunks[right + 1].kind];
    } else {
      takeLeft = canLeft;
    }
    if (takeLeft) {
      left -= 1;
      letters += letterCount(chunks[left]);
    } else {
      right += 1;
      letters += letterCount(chunks[right]);
    }
  }

  const out: number[] = [];
  for (let i = left; i <= right; i++) out.push(i);
  return out;
}

/** "Gốc từ" or "Tiền tố + Gốc từ" — unique labels in reading order. */
export function describeChunkSelection(
  chunks: readonly AuditionWordChunk[],
  selection: readonly number[]
): string {
  const labels: string[] = [];
  for (const idx of selection) {
    const label = AUDITION_CHUNK_LABELS[chunks[idx].kind];
    if (!labels.includes(label)) labels.push(label);
  }
  return labels.join(' + ');
}

/** Non-space character indices (into the trimmed word) covered by the selected chunks. */
export function chunkSelectionToIndices(
  chunks: readonly AuditionWordChunk[],
  selection: readonly number[],
  word: string
): number[] {
  const clean = String(word ?? '').trim();
  const out: number[] = [];
  for (const idx of selection) {
    const chunk = chunks[idx];
    for (let i = chunk.start; i < chunk.end; i++) {
      if (clean[i] !== ' ') out.push(i);
    }
  }
  return out.sort((a, b) => a - b);
}
