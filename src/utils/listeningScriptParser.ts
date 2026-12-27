import { listeningText } from './listeningCues';
export type ScriptResolutionSource =
  | 'audio_script'
  | 'group_script'
  | 'passage_text'
  | 'tts_url'
  | 'explanation_fallback'
  | 'none';

export interface ScriptResolvableQuestion {
  part: number;
  group_id?: string | null;
  question_text?: string | null;
  audio_script?: string | null;
  passage_text?: string | null;
  audio_url?: string | null;
  explanation?: string | null;
  options?: Record<string, string> | null;
}

export interface ResolvedListeningScript {
  script: string;
  source: ScriptResolutionSource;
}

export interface Part1Statement {
  option: 'A' | 'B' | 'C' | 'D';
  text: string;
  teacherNote?: string;
}

export type Part2PromptType =
  | 'wh_who'
  | 'wh_where'
  | 'wh_when'
  | 'wh_why'
  | 'wh_what'
  | 'wh_how_freq'
  | 'wh_how_duration'
  | 'wh_how_cost'
  | 'wh_how_method'
  | 'choice'
  | 'tag'
  | 'negative'
  | 'yes_no'
  | 'statement';

export interface ParsedPart2Script {
  promptText: string;
  promptType: Part2PromptType;
  responses: Partial<Record<'A' | 'B' | 'C', string>>;
  optionNotes?: Partial<Record<'A' | 'B' | 'C', string>>;
  generalNote?: string;
  scriptTeacherNote?: string;
  explicitAnswerKey?: 'A' | 'B' | 'C' | 'D';
  scriptCompleteness: 'full' | 'partial';
}

export interface ScriptTurn {
  turnIndex: number;
  speakerRaw: string;
  speakerGender: 'man' | 'woman' | 'unknown';
  text: string;
  charStart: number;
  charEnd: number;
  positionRatio: number; // 0.0 -> 1.0
}

const SPEAKER_PREFIX_RE =
  /^(?:[MW](?:-(?:Au|Br|Cn|Am|US|UK|Ca))?|[MW]\d|Man|Woman|Male|Female|Speaker\s*\d+|Narrator|Host|Interviewer|Guest)\s*:\s*/i;

const SPEAKER_INLINE_RE =
  /(?:^|[\n\r]+|\s+)(M-(?:Au|Br|Cn|Am|US|UK|Ca)|W-(?:Au|Br|Cn|Am|US|UK|Ca)|M[1-9]|W[1-9]|Man|Woman|Male|Female|Speaker\s*\d+|Narrator)\s*:\s*/gi;

const SCRIPT_HEADER_RE =
  /^(?:\[?\b(?:audio\s*)?(?:transcript|script)\b\]?\s*:\s*)/i;

const SUMMARY_OR_NOTE_LINE_RE =
  /^(?:[→➜➔▶►✓✔✅💡⭐📌📝]|->|=>|(?:Đáp\s*án|Key|Answer|Giải\s*thích|Ghi\s*chú|Lưu\s*ý|Bẫy|Paraphrase|Tạm\s*dịch|Dịch|Nhận\s*xét|Phân\s*tích)\b\s*(?:[:：\-–—]|$))/i;

const INLINE_ARROW_RE = /(?:→|->|=>|➜|➔)/;

export function isPlaceholderOptionText(text?: string | null): boolean {
  const clean = (text ?? '').trim();
  if (!clean) return true;
  if (/^[\(\[]?[A-D][\)\].:\s]*$/i.test(clean)) return true;
  if (/^(?:option|đáp\s*án|phương\s*án)\s*[\(\[]?[A-D][\)\].:\s]*$/i.test(clean)) {
    return true;
  }
  return false;
}

export function isPlaceholderListeningQuestionText(text?: string | null): boolean {
  const clean = (text ?? '').trim();
  if (!clean) return true;
  if (/^\[?\s*listening\s+part\s*[1-4]\s*\]?/i.test(clean)) return true;
  if (/nghe\s+audio\s+.+chọn\s+đáp\s*án\s+đúng/i.test(clean)) return true;
  if (/^(?:question|q|câu)\s*\d{0,3}[.:)?!]*$/i.test(clean)) return true;
  if (/^part\s*[1-4]\s*(?:question|câu\s*hỏi)?[.:)?!]*$/i.test(clean)) return true;
  if (/^(?:mark your answer|select the best response|listen to the)/i.test(clean)) {
    return true;
  }
  return false;
}

/**
 * Tách nội dung tiếng Anh và ghi chú sau dấu `|` hoặc `//` (bỏ qua http://, https://)
 * TRƯỚC khi quét mốc phương án để bảo vệ mọi ký hiệu (A)(B)(C) trong lời bình tiếng Việt.
 */
export function splitPipeTeacherNote(raw: string): {
  englishText: string;
  teacherNote: string;
} {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { englishText: '', teacherNote: '' };

  const pipeIdx = trimmed.indexOf('|');
  // Find ` //` or `//` not preceded by `http:` / `https:` / `tts:`
  let slashIdx = -1;
  const slashRe = /(?<!:)\/\//g;
  const sm = slashRe.exec(trimmed);
  if (sm) slashIdx = sm.index;

  let splitIdx = -1;
  let sepLen = 1;
  if (pipeIdx >= 0 && (slashIdx < 0 || pipeIdx <= slashIdx)) {
    splitIdx = pipeIdx;
    sepLen = 1;
  } else if (slashIdx >= 0) {
    splitIdx = slashIdx;
    sepLen = 2;
  }

  if (splitIdx < 0) {
    return { englishText: trimmed, teacherNote: '' };
  }

  return {
    englishText: trimmed.slice(0, splitIdx).trim(),
    teacherNote: trimmed.slice(splitIdx + sepLen).trim(),
  };
}

function splitInlineArrow(line: string): {
  contentPart: string;
  arrowNotePart: string;
} {
  const m = INLINE_ARROW_RE.exec(line);
  if (!m || m.index === undefined) {
    return { contentPart: line.trim(), arrowNotePart: '' };
  }
  return {
    contentPart: line.slice(0, m.index).trim(),
    arrowNotePart: line.slice(m.index).trim(),
  };
}

export function isStaleListeningMissingScriptReason(reason?: string | null): boolean {
  const r = (reason ?? '').trim();
  if (!r) return true;
  return /Chưa đủ dữ liệu text|chưa có nội dung của cả 3 phương án|thiếu full script|Chưa có Audio Script đầy đủ|câu này chưa có nội dung của \(A\)|đang thiếu text của/i.test(
    r
  );
}

function normalizeScriptInputChars(raw?: string | null): string {
  return String(raw ?? '')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/（\s*([A-Da-d])\s*）/g, '($1)')
    .replace(/：\s*/g, ': ');
}

function stripSpeakerAndNumberPrefix(raw: string): string {
  let out = normalizeScriptInputChars(raw)
    .trim()
    .replace(/^(?:[-•*▪‣]+\s*)+/, '')
    .replace(/^\*{1,2}([^*]+)\*{1,2}/, '$1')
    .trim();

  for (let i = 0; i < 5; i++) {
    const next = out
      // Strip explicit exam/question codes: "[2022-T1-Q7]", "2022-T1-Q07 -", "ETS 2022 - Test 1 - Q7:"
      .replace(
        /^\[?\s*(?:ets[\s_-]*)?(?:202\d[\s_.\-/–—]+)?(?:test|t)[\s_.\-/]*0?\d{1,2}[\s_.\-/–—]+(?:q|question|câu)?[\s_.\-]*0?\d{1,3}(?:[-–—]0?\d{1,3})?\s*(?:\]\s*(?:[.):\-–—]\s*)?|(?:[.):\-–—]\s*|\s+|$))/i,
        ''
      )
      .replace(/^(?:Question|Câu|Q)\s*0?\d{1,3}\s*[.):\-–—\]]+\s*/i, '')
      .replace(/^0?\d{1,3}\s*[.):\-–—\]]+\s*/, '')
      .replace(/^(?:Q|Question|Câu)\s*:\s*/i, '')
      .replace(SPEAKER_PREFIX_RE, '')
      .trim();
    if (next === out) break;
    out = next;
  }

  // Strip wrapping quotes if the entire stem/option was wrapped: `"Where did...?"`
  if (
    out.length >= 2 &&
    ((out.startsWith('"') && out.endsWith('"')) ||
      (out.startsWith('“') && out.endsWith('”')))
  ) {
    out = out.slice(1, -1).trim();
  }

  return out;
}

function findOptionMarkers<T extends 'A' | 'B' | 'C' | 'D'>(
  text: string,
  allowedLetters: readonly T[]
): Array<{ option: T; matchStart: number; markerStart: number; end: number }> {
  const hits: Array<{
    option: T;
    matchStart: number;
    markerStart: number;
    end: number;
  }> = [];
  const letterGroup = allowedLetters.join('');
  // Matches: "(A)", "[A]", "A.", "A)", "A:", "A -", "(a)", "a.", optionally preceded by bullets (-, •, *) or **bold**
  const markerRe = new RegExp(
    `(^|[\\n\\r\\s])(?:[-•*▪‣]\\s*)?(?:\\*{1,2})?(?:\\(([${letterGroup}])\\)|\\[([${letterGroup}])\\]|([${letterGroup}])(?:\\s*([.):])|\\s+([\\-–—])(?=\\s)))(?:\\*{1,2})?(?=\\s|$|[A-Za-z0-9"'“])`,
    'gi'
  );

  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(text)) !== null) {
    const leadWsLen = m[1] ? m[1].length : 0;
    const markerStart = m.index + leadWsLen;
    const rawLetter = (m[2] || m[3] || m[4] || '').toUpperCase() as T;
    const punct = m[5] || m[6] || '';
    const end = markerRe.lastIndex;
    const afterChar = text[end] ?? '';

    if (m[4]) {
      const hasSpaceAfter = !afterChar || /\s/.test(afterChar);
      const isAtLineStart = m.index === 0 || m[1] === '\n' || m[1] === '\r';
      if (!hasSpaceAfter && !(punct === ':' && isAtLineStart)) {
        continue;
      }
      const beforeSlice = text.slice(Math.max(0, markerStart - 16), markerStart);
      if (
        !isAtLineStart &&
        hits.length === 0 &&
        punct === '.' &&
        /[A-Za-z0-9]\s+$/.test(beforeSlice)
      ) {
        continue;
      }
    }

    hits.push({
      option: rawLetter,
      matchStart: markerStart,
      markerStart,
      end,
    });
  }

  return hits;
}

/**
 * Filter hits to a strictly ascending sequence (e.g. A -> B -> C or A -> B -> C -> D)
 * without repeating an already-collected option.
 */
function pickAscendingMarkers<T extends 'A' | 'B' | 'C' | 'D'>(
  hits: Array<{ option: T; matchStart: number; markerStart: number; end: number }>,
  allowedLetters: readonly T[],
  alreadyCollected: Partial<Record<T, string>>
): Array<{ option: T; matchStart: number; markerStart: number; end: number }> {
  const orderMap = new Map<T, number>();
  allowedLetters.forEach((l, idx) => orderMap.set(l, idx));

  let maxSeenIdx = -1;
  for (const l of allowedLetters) {
    if (alreadyCollected[l]) {
      maxSeenIdx = Math.max(maxSeenIdx, orderMap.get(l) ?? -1);
    }
  }

  const out: Array<{ option: T; matchStart: number; markerStart: number; end: number }> = [];
  for (const h of hits) {
    const idx = orderMap.get(h.option);
    if (idx === undefined) continue;
    if (alreadyCollected[h.option]) continue;
    if (idx > maxSeenIdx) {
      out.push(h);
      maxSeenIdx = idx;
    }
  }
  return out;
}

function normalizeEchoComparable(raw: string): string {
  return (raw ?? '')
    .trim()
    .replace(/^(?:[→➜➔▶►✓✔✅💡⭐📌📝\-•*]|\->|=>)+\s*/g, '')
    .replace(/^(?:Đáp\s*án(?:\s*đúng|\s*chuẩn)?|Correct\s*answer|Key|Answer)\s*[:：\-–—]?\s*/i, '')
    .replace(/^(?:\([A-D]\)|\[[A-D]\]|[A-D][.):])\s*/i, '')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/[.!?,\s]+/g, ' ')
    .trim()
    .toLowerCase();
}

function splitCommentarySegments(rawLine: string): string[] {
  const cleaned = (rawLine ?? '')
    .trim()
    .replace(/^(?:[→➜➔▶►✓✔✅💡⭐📌📝\-•*]|\->|=>)+\s*/g, '')
    .trim();
  if (!cleaned) return [];

  const segments: string[] = [];
  let rest = cleaned;
  while (rest.length > 0) {
    const { englishText, teacherNote } = splitPipeTeacherNote(rest);
    if (englishText) segments.push(englishText);
    if (!teacherNote) break;
    rest = teacherNote;
  }
  return segments;
}

function detectTargetedOptionInComment<T extends 'A' | 'B' | 'C' | 'D'>(
  segment: string,
  allowedLetters: readonly T[]
): T | null {
  const clean = segment.trim();
  const group = allowedLetters.join('');
  // 1. Explicit trap/elimination phrasing referring to a specific option: "Bẫy (C) ...", "Loại (B) ..."
  const trapRe = new RegExp(
    `^(?:bẫy|loại|nhiễu|sai|chọn\\s*nhầm|phương\\s*án|lựa\\s*chọn|đáp\\s*án)\\s*[\\(\\[]?([${group}])[\\)\\]]?(?=[\\s:.,—–\\-]|$)`,
    'i'
  );
  const tm = clean.match(trapRe);
  if (tm?.[1]) {
    return tm[1].toUpperCase() as T;
  }

  // 2. Bracketed letter explicitly followed by trap/note punctuation or keyword: "(C): ...", "(B) - bẫy ..."
  const leadRe = new RegExp(
    `^[\\(\\[]([${group}])[\\)\\]]\\s*(?:[:\\-–—]|bẫy|sai|loại|nhiễu|lặp|đồng\\s*âm|cận\\s*âm|lệch|dịch|nói\\s*lái)`,
    'i'
  );
  const lm = clean.match(leadRe);
  if (lm?.[1]) {
    return lm[1].toUpperCase() as T;
  }

  return null;
}

interface StructuredParseResult<T extends 'A' | 'B' | 'C' | 'D'> {
  stemText: string;
  options: Partial<Record<T, string>>;
  optionNotes: Partial<Record<T, string>>;
  generalNotes: string[];
}

/**
 * State-machine line-by-line parser:
 * 1. Isolates footer/summary/arrow commentary lines first (`→`, `->`, `=>`, `Đáp án`, `Bẫy`, ...)
 * 2. Splits inline arrows mid-line (`(C) ... → (A) ... | Bẫy (C)...`)
 * 3. Strips `|` and `//` notes BEFORE scanning `(A)/(B)/(C)/(D)` markers
 * 4. Collects options in strictly ascending order; repeated `(A)` after A/B/C are collected is treated as summary/footer
 */
function parseStructuredOptions<T extends 'A' | 'B' | 'C' | 'D'>(
  rawScript: string,
  allowedLetters: readonly T[]
): StructuredParseResult<T> {
  const normalized = normalizeScriptInputChars(rawScript)
    .replace(SCRIPT_HEADER_RE, '')
    .trim();

  if (!normalized) {
    return {
      stemText: '',
      options: {},
      optionNotes: {},
      generalNotes: [],
    };
  }

  const lines = normalized.split('\n');
  let phase: 'stem' | 'options' | 'footer' = 'stem';
  const stemLines: string[] = [];
  const options: Partial<Record<T, string>> = {};
  const optionNotes: Partial<Record<T, string>> = {};
  const summaryLines: string[] = [];
  const rawInlineNotes: Array<{ sourceOption: T; note: string }> = [];
  let lastCollectedOption: T | null = null;

  const isAllCollected = (): boolean =>
    allowedLetters.every((l) => Boolean(options[l]));

  const lineStartOptRe = new RegExp(
    `^(?:[-•*▪‣]\\s*)?(?:\\*{1,2})?(?:${SPEAKER_PREFIX_RE.source})?(?:\\(([${allowedLetters.join('')}])\\)|\\[([${allowedLetters.join('')}])\\]|([${allowedLetters.join('')}])(?:\\s*[.):]|\\s+[\\-–—](?=\\s)))`,
    'i'
  );

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // 1. Explicit footer / summary / arrow / Vietnamese note line
    if (SUMMARY_OR_NOTE_LINE_RE.test(trimmed)) {
      summaryLines.push(trimmed);
      if (lastCollectedOption) phase = 'footer';
      continue;
    }

    // 2. If already in footer phase after collecting all options, preserve as summary commentary
    if (phase === 'footer') {
      summaryLines.push(trimmed);
      continue;
    }

    // 3. Split inline arrow first (e.g., "(C) Can I replace the sign? → (A) ...")
    const { contentPart, arrowNotePart } = splitInlineArrow(trimmed);
    if (arrowNotePart) {
      summaryLines.push(arrowNotePart);
    }
    if (!contentPart) {
      if (lastCollectedOption) phase = 'footer';
      continue;
    }

    // 4. Split `|` / `//` note BEFORE scanning option markers so `(A)(B)(C)` inside notes are protected
    const { englishText: contentBeforePipe, teacherNote: linePipeNote } =
      splitPipeTeacherNote(contentPart);

    const startOptMatch = contentBeforePipe.match(lineStartOptRe);
    const startOptLetter = (
      startOptMatch?.[1] ||
      startOptMatch?.[2] ||
      startOptMatch?.[3] ||
      ''
    ).toUpperCase() as T | '';

    // Repeated `(A)` after options are already collected is a summary line (e.g. missing `→` prefix)
    if (
      startOptLetter &&
      options[startOptLetter] &&
      (isAllCollected() || Object.keys(options).length >= 2)
    ) {
      summaryLines.push(contentPart);
      phase = 'footer';
      continue;
    }

    // Scan option markers inside `contentBeforePipe` ONLY
    const rawHits = findOptionMarkers(contentBeforePipe, allowedLetters);
    const ascendingHits = pickAscendingMarkers(rawHits, allowedLetters, options);

    // Guard single-line inline format: "Question? (A) Opt1 (B) Opt2 (C) Opt3 | Note"
    const isLineStartOption = Boolean(startOptLetter && ascendingHits.length > 0 && ascendingHits[0].option === startOptLetter);
    const isSingleLineWithEmbeddedOptions =
      phase === 'stem' &&
      !isLineStartOption &&
      ascendingHits.length >= 2 &&
      ascendingHits[0].option === 'A';

    if (isLineStartOption || isSingleLineWithEmbeddedOptions) {
      if (isSingleLineWithEmbeddedOptions) {
        const stemChunk = stripSpeakerAndNumberPrefix(
          contentBeforePipe.slice(0, ascendingHits[0].matchStart)
        )
          .replace(/\s+/g, ' ')
          .trim();
        if (stemChunk) stemLines.push(stemChunk);
      }

      phase = 'options';
      for (let i = 0; i < ascendingHits.length; i++) {
        const cur = ascendingHits[i];
        const nextStart =
          i + 1 < ascendingHits.length
            ? ascendingHits[i + 1].matchStart
            : contentBeforePipe.length;
        const body = stripSpeakerAndNumberPrefix(
          contentBeforePipe.slice(cur.end, nextStart)
        )
          .replace(/\s+/g, ' ')
          .trim();
        if (body && !isPlaceholderOptionText(body) && !options[cur.option]) {
          options[cur.option] = body;
          lastCollectedOption = cur.option;
        }
      }

      if (linePipeNote) {
        if (ascendingHits.length === 1) {
          rawInlineNotes.push({
            sourceOption: ascendingHits[0].option,
            note: linePipeNote,
          });
        } else {
          summaryLines.push(linePipeNote);
        }
      }
      if (arrowNotePart) phase = 'footer';
      continue;
    }

    // Regular stem or option-continuation line
    if (phase === 'stem') {
      const cleanedStemLine = stripSpeakerAndNumberPrefix(contentBeforePipe)
        .replace(/\s+/g, ' ')
        .trim();
      if (cleanedStemLine) stemLines.push(cleanedStemLine);
      if (linePipeNote) summaryLines.push(linePipeNote);
    } else if (phase === 'options' && lastCollectedOption) {
      const cleanedCont = stripSpeakerAndNumberPrefix(contentBeforePipe)
        .replace(/\s+/g, ' ')
        .trim();
      if (cleanedCont && !isPlaceholderOptionText(cleanedCont)) {
        options[lastCollectedOption] = `${options[lastCollectedOption] ?? ''} ${cleanedCont}`.trim();
      }
      if (linePipeNote) {
        rawInlineNotes.push({
          sourceOption: lastCollectedOption,
          note: linePipeNote,
        });
      }
    }

    if (arrowNotePart) {
      phase = 'footer';
    }
  }

  // Build normalized echo lookup from collected options to strip verbatim echoes in footer lines
  const collectedOptionNorms = new Set<string>();
  for (const letter of allowedLetters) {
    const val = options[letter];
    if (val) {
      const norm = normalizeEchoComparable(val);
      if (norm) collectedOptionNorms.add(norm);
    }
  }

  const generalNotes: string[] = [];
  const generalNormSet = new Set<string>();

  const pushGeneralNote = (noteText: string) => {
    const clean = noteText.trim();
    if (!clean) return;
    const norm = clean.toLowerCase().replace(/\s+/g, ' ');
    if (generalNormSet.has(norm)) return;
    generalNormSet.add(norm);
    generalNotes.push(clean);
  };

  const assignOptionNote = (opt: T, noteText: string) => {
    const clean = noteText.trim();
    if (!clean) return;
    if (!optionNotes[opt]) {
      optionNotes[opt] = clean;
    } else if (!optionNotes[opt]!.toLowerCase().includes(clean.toLowerCase())) {
      optionNotes[opt] = `${optionNotes[opt]} • ${clean}`;
    }
  };

  // Route inline notes from specific option lines (e.g. "(C) text | note")
  for (const inlineItem of rawInlineNotes) {
    const segs = splitCommentarySegments(inlineItem.note);
    for (const seg of segs) {
      const normSeg = normalizeEchoComparable(seg);
      if (normSeg && collectedOptionNorms.has(normSeg)) continue;
      const targeted = detectTargetedOptionInComment(seg, allowedLetters);
      assignOptionNote(targeted ?? inlineItem.sourceOption, seg);
      pushGeneralNote(seg);
    }
  }

  // Route summary / footer / arrow lines without overwriting options or mangling (A)(B)(C) mentions
  for (const sumLine of summaryLines) {
    const segs = splitCommentarySegments(sumLine);
    for (const seg of segs) {
      const cleanSeg = seg
        .replace(/^(?:Đáp\s*án|Key|Answer)\s*[:：\-–—]?\s*/i, '')
        .trim();
      if (!cleanSeg) continue;

      const normSeg = normalizeEchoComparable(cleanSeg);
      // Skip verbatim repetition of any option text (e.g. "→ (A) Sure, I'll write my name down.")
      if (normSeg && collectedOptionNorms.has(normSeg)) {
        continue;
      }
      // Also skip bare key indicators like "(A)" or "A" without commentary
      if (/^[\(\[]?[A-D][\)\].:\s]*$/i.test(cleanSeg)) {
        continue;
      }

      const targeted = detectTargetedOptionInComment(cleanSeg, allowedLetters);
      if (targeted) {
        assignOptionNote(targeted, cleanSeg);
      }
      pushGeneralNote(cleanSeg);
    }
  }

  const rawStemJoined = stemLines.join(' ').replace(/\s+/g, ' ').trim();
  const stemText = isPlaceholderListeningQuestionText(rawStemJoined)
    ? ''
    : rawStemJoined;

  return {
    stemText,
    options,
    optionNotes,
    generalNotes,
  };
}

export function extractScriptFromExplanation(explanation?: string | null): string {
  const exp = normalizeScriptInputChars(explanation).trim();
  if (!exp) return '';

  // 1. Explicit [Transcript] / Script: / Transcript: block
  const labeled = exp.match(
    /(?:\[?\b(?:audio\s*)?(?:transcript|script)\b\]?\s*:\s*)([\s\S]+)$/i
  );
  if (labeled && labeled[1].trim().length >= 8) {
    return labeled[1].trim();
  }

  // 2. Any script with >= 2 option markers BEFORE notes/arrows
  const parsedP2 = parsePart2Script(exp);
  if (Object.keys(parsedP2.responses).length >= 2) {
    return exp;
  }
  const parsedP1 = parsePart1Script(exp);
  if (parsedP1.length >= 2) {
    return exp;
  }

  return '';
}

function buildSynthesizedPart2Script(
  promptText: string,
  responses: Partial<Record<'A' | 'B' | 'C', string>>,
  optionNotes?: Partial<Record<'A' | 'B' | 'C', string>>,
  generalNote?: string
): string {
  const lines: string[] = [];
  if (promptText.trim()) lines.push(promptText.trim());
  for (const opt of ['A', 'B', 'C'] as const) {
    const body = responses[opt]?.trim();
    if (!body) continue;
    const note = optionNotes?.[opt]?.trim();
    lines.push(note ? `(${opt}) ${body} | ${note}` : `(${opt}) ${body}`);
  }
  const noteTrim = (generalNote ?? '').trim();
  if (noteTrim) {
    const alreadyInOptionNotes = (['A', 'B', 'C'] as const).some(
      (opt) => optionNotes?.[opt]?.trim().toLowerCase() === noteTrim.toLowerCase()
    );
    if (!alreadyInOptionNotes) {
      lines.push(`Ghi chú: ${noteTrim}`);
    }
  }
  return lines.join('\n').trim();
}

function buildSynthesizedPart1Script(
  statements: Partial<Record<'A' | 'B' | 'C' | 'D', Part1Statement>>
): string {
  const lines: string[] = [];
  for (const opt of ['A', 'B', 'C', 'D'] as const) {
    const st = statements[opt];
    if (!st?.text?.trim()) continue;
    lines.push(
      st.teacherNote?.trim()
        ? `(${opt}) ${st.text.trim()} | ${st.teacherNote.trim()}`
        : `(${opt}) ${st.text.trim()}`
    );
  }
  return lines.join('\n').trim();
}

/**
 * Chuẩn hóa đọc Audio Script đa nguồn (hợp nhất thông minh nhiều trường & tương thích ngược 100%).
 */
export function resolveListeningScript(
  question: ScriptResolvableQuestion,
  groupQuestions?: readonly ScriptResolvableQuestion[]
): ResolvedListeningScript {
  const direct = listeningText((question.audio_script ?? '').trim());
  const passage = question.part <= 4 ? (question.passage_text ?? '').trim() : '';
  const ttsText =
    question.part <= 4 && question.audio_url?.startsWith('tts://')
      ? question.audio_url.replace(/^tts:\/\//, '').trim()
      : '';
  const fromExp = extractScriptFromExplanation(question.explanation);

  if (question.part === 2) {
    const sources: Array<{ text: string; src: ScriptResolutionSource }> = [];
    if (direct) sources.push({ text: direct, src: 'audio_script' });
    if (passage) sources.push({ text: passage, src: 'passage_text' });
    if (ttsText) sources.push({ text: ttsText, src: 'tts_url' });
    if (fromExp) sources.push({ text: fromExp, src: 'explanation_fallback' });

    if (sources.length === 0) {
      const stem = !isPlaceholderListeningQuestionText(question.question_text)
        ? (question.question_text ?? '').trim()
        : '';
      const optResp: Partial<Record<'A' | 'B' | 'C', string>> = {};
      for (const opt of ['A', 'B', 'C'] as const) {
        const val = (question.options?.[opt] ?? '').trim();
        if (!isPlaceholderOptionText(val)) {
          optResp[opt] = splitPipeTeacherNote(val).englishText;
        }
      }
      const synth = buildSynthesizedPart2Script(stem, optResp);
      return synth ? { script: synth, source: 'audio_script' } : { script: '', source: 'none' };
    }

    let mergedPrompt = '';
    const mergedResponses: Partial<Record<'A' | 'B' | 'C', string>> = {};
    const mergedNotes: Partial<Record<'A' | 'B' | 'C', string>> = {};
    const mergedGeneralNotes: string[] = [];

    for (const s of sources) {
      const p = parsePart2Script(s.text);
      if (!mergedPrompt && p.promptText && !isPlaceholderListeningQuestionText(p.promptText)) {
        mergedPrompt = p.promptText;
      }
      for (const opt of ['A', 'B', 'C'] as const) {
        if (!mergedResponses[opt] && p.responses[opt]) {
          mergedResponses[opt] = p.responses[opt];
        }
        if (!mergedNotes[opt] && p.optionNotes?.[opt]) {
          mergedNotes[opt] = p.optionNotes[opt];
        }
      }
      const gNote = p.generalNote || p.scriptTeacherNote;
      if (gNote && !mergedGeneralNotes.includes(gNote)) {
        mergedGeneralNotes.push(gNote);
      }
    }

    if (!mergedPrompt && !isPlaceholderListeningQuestionText(question.question_text)) {
      mergedPrompt = stripSpeakerAndNumberPrefix(question.question_text ?? '');
    }
    for (const opt of ['A', 'B', 'C'] as const) {
      if (!mergedResponses[opt] && question.options?.[opt]) {
        const rawOpt = String(question.options[opt]).trim();
        if (!isPlaceholderOptionText(rawOpt)) {
          const split = splitPipeTeacherNote(rawOpt);
          mergedResponses[opt] = split.englishText;
          if (split.teacherNote && !mergedNotes[opt]) {
            mergedNotes[opt] = split.teacherNote;
          }
        }
      }
    }

    const primaryParsed = parsePart2Script(sources[0].text);
    const neededMerge =
      primaryParsed.scriptCompleteness !== 'full' &&
      (mergedPrompt !== primaryParsed.promptText ||
        (['A', 'B', 'C'] as const).some(
          (opt) => !primaryParsed.responses[opt] && Boolean(mergedResponses[opt])
        ));

    if (!neededMerge) {
      return { script: sources[0].text, source: sources[0].src };
    }

    const synthesized = buildSynthesizedPart2Script(
      mergedPrompt,
      mergedResponses,
      mergedNotes,
      mergedGeneralNotes.join(' • ')
    );
    return {
      script: synthesized || sources[0].text,
      source: sources[0].src,
    };
  }

  if (question.part === 1) {
    const sources: Array<{ text: string; src: ScriptResolutionSource }> = [];
    if (direct) sources.push({ text: direct, src: 'audio_script' });
    if (passage) sources.push({ text: passage, src: 'passage_text' });
    if (ttsText) sources.push({ text: ttsText, src: 'tts_url' });
    if (fromExp) sources.push({ text: fromExp, src: 'explanation_fallback' });

    if (sources.length === 0) {
      const optMap: Partial<Record<'A' | 'B' | 'C' | 'D', Part1Statement>> = {};
      for (const opt of ['A', 'B', 'C', 'D'] as const) {
        const rawOpt = (question.options?.[opt] ?? '').trim();
        if (!isPlaceholderOptionText(rawOpt)) {
          const split = splitPipeTeacherNote(rawOpt);
          optMap[opt] = {
            option: opt,
            text: split.englishText,
            teacherNote: split.teacherNote || undefined,
          };
        }
      }
      const synth = buildSynthesizedPart1Script(optMap);
      return synth ? { script: synth, source: 'audio_script' } : { script: '', source: 'none' };
    }

    const mergedMap: Partial<Record<'A' | 'B' | 'C' | 'D', Part1Statement>> = {};
    for (const s of sources) {
      for (const st of parsePart1Script(s.text)) {
        if (!mergedMap[st.option]) mergedMap[st.option] = st;
      }
    }
    for (const opt of ['A', 'B', 'C', 'D'] as const) {
      if (!mergedMap[opt] && question.options?.[opt]) {
        const rawOpt = String(question.options[opt]).trim();
        if (!isPlaceholderOptionText(rawOpt)) {
          const split = splitPipeTeacherNote(rawOpt);
          mergedMap[opt] = {
            option: opt,
            text: split.englishText,
            teacherNote: split.teacherNote || undefined,
          };
        }
      }
    }

    const primaryList = parsePart1Script(sources[0].text);
    const mergedCount = Object.keys(mergedMap).length;
    if (mergedCount > primaryList.length) {
      return {
        script: buildSynthesizedPart1Script(mergedMap) || sources[0].text,
        source: sources[0].src,
      };
    }
    return { script: sources[0].text, source: sources[0].src };
  }

  if (direct) {
    return { script: direct, source: 'audio_script' };
  }

  if (passage) {
    return { script: passage, source: 'passage_text' };
  }

  if ((question.part === 3 || question.part === 4) && Array.isArray(groupQuestions)) {
    for (const mate of groupQuestions) {
      if (mate === question) continue;
      const sameGroup =
        (Boolean(question.group_id) && mate.group_id === question.group_id) ||
        (Boolean(question.audio_url) && mate.audio_url === question.audio_url);
      if (!sameGroup) continue;
      const mateScript = listeningText((mate.audio_script ?? '').trim());
      if (mateScript) {
        return { script: mateScript, source: 'group_script' };
      }
      const matePassage = (mate.passage_text ?? '').trim();
      if (matePassage) {
        return { script: matePassage, source: 'group_script' };
      }
    }
  }

  if (ttsText) {
    return { script: ttsText, source: 'tts_url' };
  }

  if (fromExp) {
    return { script: fromExp, source: 'explanation_fallback' };
  }

  return { script: '', source: 'none' };
}

/**
 * Tách 4 phát biểu A–D cho Part 1 bằng State-Machine chống nhiễu.
 */
export function parsePart1Script(rawScript: string): Part1Statement[] {
  const parsed = parseStructuredOptions<'A' | 'B' | 'C' | 'D'>(
    rawScript,
    ['A', 'B', 'C', 'D']
  );
  const results: Part1Statement[] = [];
  for (const opt of ['A', 'B', 'C', 'D'] as const) {
    const text = parsed.options[opt]?.trim();
    if (!text) continue;
    results.push({
      option: opt,
      text,
      teacherNote: parsed.optionNotes[opt]?.trim() || undefined,
    });
  }
  return results;
}

/**
 * Nhận diện 1 trong 14 dạng câu mở đầu của Part 2.
 */
export function detectPart2PromptType(promptText: string): Part2PromptType {
  const clean = stripSpeakerAndNumberPrefix(promptText).replace(/\s+/g, ' ').trim();
  const lower = clean.toLowerCase();
  if (!lower) return 'statement';

  if (
    /,\s*(?:don't|doesn't|didn't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't|won't|wouldn't|can't|couldn't|shouldn't|do|does|did|is|are|was|were|have|has|will|would|can|could|should)\s+(?:you|we|they|he|she|it|there)\s*\??$/i.test(
      lower
    ) ||
    /,\s*right\s*\?$/i.test(lower)
  ) {
    return 'tag';
  }

  if (
    /\bor\b/i.test(lower) &&
    !/\bor\s+(?:not|anything|something|so)\s*\??$/i.test(lower) &&
    /^(?:do|does|did|is|are|was|were|will|would|should|can|could|have|has|which|would you like|would you rather|do you prefer|are we|should we|did you)\b/i.test(
      lower
    )
  ) {
    return 'choice';
  }

  if (/^who(?:'s|\s|$)/i.test(lower) || /^whose\b/i.test(lower)) return 'wh_who';
  if (/^where(?:'s|\s|$)/i.test(lower)) return 'wh_where';
  if (/^when(?:'s|\s|$)/i.test(lower) || /^what\s+time\b/i.test(lower)) return 'wh_when';
  if (/^why(?:'s|\s|$)/i.test(lower) || /^how\s+come\b/i.test(lower)) return 'wh_why';
  if (/^how\s+often\b/i.test(lower)) return 'wh_how_freq';
  if (/^how\s+long\b/i.test(lower)) return 'wh_how_duration';
  if (/^how\s+much\b/i.test(lower) || /^how\s+many\b/i.test(lower)) return 'wh_how_cost';
  if (/^how\b/i.test(lower)) return 'wh_how_method';
  if (/^(?:what|which)\b/i.test(lower)) return 'wh_what';

  if (
    /^(?:don't|doesn't|didn't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't|won't|can't|couldn't|wouldn't|shouldn't)\b/i.test(
      lower
    )
  ) {
    return 'negative';
  }

  if (
    /^(?:do|does|did|is|are|was|were|have|has|had|will|would|can|could|should|may|might)\b/i.test(
      lower
    )
  ) {
    return 'yes_no';
  }

  return 'statement';
}

/**
 * Trích xuất đáp án chuẩn được giáo viên ghi tường minh ngay trong Audio Script:
 * VD: `→ (B) Because...`, `-> B`, `=> (C)`, `Đáp án: B`, `Key: B`, `Answer: (B)`.
 * Tuyệt đối bỏ qua các chữ cái nhắc trong ghi chú bẫy như `Bẫy (C) lặp từ`.
 */
export function extractExplicitAnswerKeyFromScript(
  rawScript: string
): 'A' | 'B' | 'C' | 'D' | null {
  const clean = normalizeScriptInputChars(rawScript).trim();
  if (!clean) return null;

  for (const rawLine of clean.split(/\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // 1) Mũi tên tổng kết đáp án (→ (B) ... / -> B / => (A)) — chỉ đọc phần TRƯỚC dấu `|` / `//`
    const beforePipe = splitPipeTeacherNote(line).englishText || line;
    const arrowMatch = beforePipe.match(
      /(?:^|\s)(?:→|➜|➔|->|=>)\s*(?:Đáp\s*án(?:\s*đúng)?\s*[:：\-]?\s*)?(?:\(([A-D])\)|\[([A-D])\]|([A-D])(?=[.):\s]|$))/i
    );
    if (arrowMatch) {
      const letter = (arrowMatch[1] || arrowMatch[2] || arrowMatch[3] || '').toUpperCase();
      if (letter === 'A' || letter === 'B' || letter === 'C' || letter === 'D') {
        return letter;
      }
    }

    // 2) Dòng khai báo key tường minh: "Đáp án: B", "Answer: (B)", "Key: C"
    const labelMatch = beforePipe.match(
      /^(?:[-•*]\s*)?(?:\*\*)?(?:Đáp\s*án(?:\s*đúng|\s*chuẩn)?|Correct\s*answer|Answer\s*key|Key|Answer)(?:\*\*)?\s*[:：\-=]\s*(?:\(([A-D])\)|\[([A-D])\]|([A-D])(?=[.):\s]|$))/i
    );
    if (labelMatch) {
      const letter = (labelMatch[1] || labelMatch[2] || labelMatch[3] || '').toUpperCase();
      if (letter === 'A' || letter === 'B' || letter === 'C' || letter === 'D') {
        return letter;
      }
    }
  }

  return null;
}

/**
 * Tách cấu trúc script Part 2 theo State-Machine chống nhiễu mũi tên `→` và `(A)/(B)/(C)` trong ghi chú tiếng Việt.
 */
export function parsePart2Script(rawScript: string): ParsedPart2Script {
  const clean = normalizeScriptInputChars(rawScript).trim();
  if (!clean) {
    return {
      promptText: '',
      promptType: 'statement',
      responses: {},
      scriptCompleteness: 'partial',
    };
  }

  const parsed = parseStructuredOptions<'A' | 'B' | 'C'>(clean, ['A', 'B', 'C']);
  const promptText = parsed.stemText;
  const responses = parsed.options;
  const optionNotes = parsed.optionNotes;
  const generalNote =
    parsed.generalNotes.length > 0 ? parsed.generalNotes.join(' • ') : undefined;
  const explicitKey = extractExplicitAnswerKeyFromScript(clean);

  const hasAllThree = Boolean(responses.A && responses.B && responses.C);
  return {
    promptText,
    promptType: detectPart2PromptType(promptText),
    responses,
    optionNotes: Object.keys(optionNotes).length > 0 ? optionNotes : undefined,
    generalNote,
    scriptTeacherNote: generalNote,
    explicitAnswerKey:
      explicitKey === 'A' || explicitKey === 'B' || explicitKey === 'C'
        ? explicitKey
        : undefined,
    scriptCompleteness: promptText && hasAllThree ? 'full' : 'partial',
  };
}

/**
 * Làm sạch hộp "Giải thích / Ghi chú": loại bỏ bản sao thô `Script: ... → (A) ... |`
 * vốn đã hiển thị trên lưới đáp án và khử trùng lặp giữa explanation với scriptTeacherNote.
 */
function cleanPedagogicalSegment(
  rawText: string,
  knownOptionNorms: ReadonlySet<string>,
  promptNorm: string
): string {
  const cleanedLines: string[] = [];
  for (const line of (rawText ?? '').split(/\r?\n/)) {
    const rawParts = line.split(/\s*(?:•|\|)\s*/);
    const keptParts: string[] = [];

    for (const rawPart of rawParts) {
      const cleanPart = rawPart
        .replace(/💡+/g, ' ')
        .trim()
        .replace(/^(?:[→➜➔▶►✓✔✅💡⭐📌📝\-•*]|\->|=>)+\s*/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cleanPart) continue;

      // Bỏ chữ "(A)" / "(A)." đứng trơ trọi hoặc phần lặp lại y nguyên đáp án đã hiển thị phía trên
      if (/^[\(\[]?[A-D][\)\].:\s]*$/i.test(cleanPart)) continue;

      const normPart = normalizeEchoComparable(cleanPart);
      if (!normPart) continue;
      if (knownOptionNorms.has(normPart)) continue;
      if (promptNorm && normPart === promptNorm) continue;

      keptParts.push(cleanPart);
    }

    if (keptParts.length > 0) {
      cleanedLines.push(keptParts.join(' • '));
    }
  }
  return cleanedLines.join('\n').trim();
}

export function extractCleanPedagogicalExplanation(params: {
  explanation?: string | null;
  resolvedScript?: string | null;
  part?: number;
  parsedPart2?: ParsedPart2Script | null;
  parsedPart1?: readonly Part1Statement[];
  options?: Record<string, string> | null;
  correctOption?: string | null;
}): string {
  const {
    explanation,
    resolvedScript,
    part,
    parsedPart2,
    parsedPart1,
    options,
  } = params;
  const outParts: string[] = [];
  const normSeen = new Set<string>();

  const knownOptionNorms = new Set<string>();
  if (parsedPart2?.responses) {
    for (const val of Object.values(parsedPart2.responses)) {
      const n = normalizeEchoComparable(val ?? '');
      if (n) knownOptionNorms.add(n);
    }
  }
  for (const st of parsedPart1 ?? []) {
    const n = normalizeEchoComparable(st.text);
    if (n) knownOptionNorms.add(n);
  }
  if (options) {
    for (const val of Object.values(options)) {
      if (!val || isPlaceholderOptionText(val)) continue;
      const n = normalizeEchoComparable(splitPipeTeacherNote(val).englishText || val);
      if (n) knownOptionNorms.add(n);
    }
  }
  const promptNorm = normalizeEchoComparable(parsedPart2?.promptText ?? '');

  const pushUnique = (raw: string | undefined | null) => {
    const clean = cleanPedagogicalSegment(raw ?? '', knownOptionNorms, promptNorm);
    if (!clean) return;
    const norm = clean.toLowerCase().replace(/\s+/g, ' ');
    if (normSeen.has(norm)) return;
    for (const existing of normSeen) {
      if (existing.includes(norm) || norm.includes(existing)) {
        if (norm.length > existing.length) {
          normSeen.delete(existing);
          const idx = outParts.findIndex(
            (p) => p.toLowerCase().replace(/\s+/g, ' ') === existing
          );
          if (idx >= 0) outParts[idx] = clean;
          normSeen.add(norm);
        }
        return;
      }
    }
    normSeen.add(norm);
    outParts.push(clean);
  };

  if (parsedPart2?.generalNote || parsedPart2?.scriptTeacherNote) {
    pushUnique(parsedPart2.generalNote || parsedPart2.scriptTeacherNote);
  }

  const rawExp = (explanation ?? '').replace(/\r\n/g, '\n').trim();
  const cleanResolved = (resolvedScript ?? '').replace(/\r\n/g, '\n').trim();
  if (rawExp && rawExp !== cleanResolved) {
    // Strip any embedded Script: / Transcript: block while extracting real commentary from it
    const scriptBlockMatch = rawExp.match(
      /^([\s\S]*?)(\[?\b(?:audio\s*)?(?:transcript|script)\b\]?\s*:\s*[\s\S]+)$/i
    );
    const proseBeforeScript = scriptBlockMatch ? scriptBlockMatch[1].trim() : '';
    const candidateBlock = scriptBlockMatch ? scriptBlockMatch[2] : rawExp;

    if (proseBeforeScript) {
      pushUnique(proseBeforeScript);
    }

    if (part === 2 || part === 1) {
      // Check if candidateBlock looks like a repeated script dump
      const looksLikeScriptDump =
        SCRIPT_HEADER_RE.test(candidateBlock.trim()) ||
        Boolean(parsedPart2?.promptText && candidateBlock.includes(parsedPart2.promptText)) ||
        findOptionMarkers(candidateBlock, ['A', 'B', 'C', 'D']).length >= 2;

      if (looksLikeScriptDump) {
        if (part === 2) {
          const parsedFromExp = parsePart2Script(candidateBlock);
          pushUnique(parsedFromExp.generalNote || parsedFromExp.scriptTeacherNote);
        } else {
          const parsedExpStruct = parseStructuredOptions<'A' | 'B' | 'C' | 'D'>(
            candidateBlock,
            ['A', 'B', 'C', 'D']
          );
          for (const g of parsedExpStruct.generalNotes) pushUnique(g);
          for (const st of parsedPart1 ?? []) {
            if (st.teacherNote) pushUnique(`(${st.option}) ${st.teacherNote}`);
          }
        }
      } else {
        pushUnique(candidateBlock);
      }
    } else {
      pushUnique(rawExp);
    }
  }

  return outParts.join('\n').trim();
}

function classifySpeakerGender(speakerRaw: string): 'man' | 'woman' | 'unknown' {
  const s = speakerRaw.trim().toLowerCase();
  if (/^(?:w-|w\d|woman|female)/.test(s)) return 'woman';
  if (/^(?:m-|m\d|man|male)/.test(s)) return 'man';
  return 'unknown';
}

const ABBREV_TRAILING_RE =
  /(?:^|[\s(\["'])(?:[Aa]|[Pp]|Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|No|Fig|Inc|Ltd|Corp|U\.S|e\.g|i\.e)\.$/;

const MERIDIEM_TRAILING_RE = /(?:^|[\s(\["'])[AaPp]\.[Mm]\.$/;

export function splitScriptIntoSentences(
  text: string
): Array<{ text: string; start: number; end: number }> {
  const rawChunks: Array<{ text: string; start: number; end: number }> = [];
  const re = /[^.!?\n]+(?:[.!?]+|\n+|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const leadWs = raw.length - raw.trimStart().length;
    const start = m.index + leadWs;
    const end = start + trimmed.length;
    rawChunks.push({ text: trimmed, start, end });
  }

  const merged: Array<{ text: string; start: number; end: number }> = [];
  for (const chunk of rawChunks) {
    const prev = merged[merged.length - 1];
    const isMeridiemTailAfterLetter =
      Boolean(prev) &&
      /(?:^|[\s(\["'])[AaPp]\.$/.test(prev!.text) &&
      /^[Mm]\.\s*$/.test(chunk.text);
    const shouldMerge =
      Boolean(prev) &&
      (ABBREV_TRAILING_RE.test(prev!.text) ||
        isMeridiemTailAfterLetter ||
        (MERIDIEM_TRAILING_RE.test(prev!.text) && /^[a-z]/.test(chunk.text)));

    if (shouldMerge && prev) {
      prev.text = text.slice(prev.start, chunk.end).trim();
      prev.end = chunk.end;
    } else {
      merged.push({ ...chunk });
    }
  }
  return merged;
}

/**
 * Tách hội thoại Part 3 (theo nhãn người nói chuẩn ETS) hoặc độc thoại Part 4 (theo câu).
 */
export function parsePart34Script(rawScript: string): ScriptTurn[] {
  const clean = normalizeScriptInputChars(rawScript).trim();
  if (!clean) return [];

  const speakerHits: Array<{
    speakerRaw: string;
    matchStart: number;
    contentStart: number;
  }> = [];

  const re = new RegExp(SPEAKER_INLINE_RE.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) !== null) {
    speakerHits.push({
      speakerRaw: m[1].trim(),
      matchStart: m.index,
      contentStart: re.lastIndex,
    });
  }

  if (speakerHits.length >= 2) {
    const turns: ScriptTurn[] = [];
    const totalLen = Math.max(1, clean.length);
    for (let i = 0; i < speakerHits.length; i++) {
      const cur = speakerHits[i];
      const endPos = i + 1 < speakerHits.length ? speakerHits[i + 1].matchStart : clean.length;
      const body = clean.slice(cur.contentStart, endPos).replace(/\s+/g, ' ').trim();
      if (!body) continue;
      const mid = (cur.contentStart + endPos) / 2;
      turns.push({
        turnIndex: turns.length,
        speakerRaw: cur.speakerRaw,
        speakerGender: classifySpeakerGender(cur.speakerRaw),
        text: body,
        charStart: cur.contentStart,
        charEnd: endPos,
        positionRatio: Math.min(1, Math.max(0, mid / totalLen)),
      });
    }
    return turns;
  }

  let body = clean;
  let speakerRaw = 'Speaker';
  let speakerGender: 'man' | 'woman' | 'unknown' = 'unknown';
  let baseOffset = 0;

  if (speakerHits.length === 1) {
    speakerRaw = speakerHits[0].speakerRaw;
    speakerGender = classifySpeakerGender(speakerRaw);
    baseOffset = speakerHits[0].contentStart;
    body = clean.slice(baseOffset).trim();
  }

  const sentences = splitScriptIntoSentences(body);
  if (sentences.length === 0) return [];

  const totalSentences = sentences.length;
  return sentences.map((sent, idx) => ({
    turnIndex: idx,
    speakerRaw,
    speakerGender,
    text: sent.text.replace(/\s+/g, ' ').trim(),
    charStart: baseOffset + sent.start,
    charEnd: baseOffset + sent.end,
    positionRatio:
      totalSentences === 1 ? 0.5 : Number((idx / (totalSentences - 1)).toFixed(3)),
  }));
}

export interface LiveScriptPreview {
  isEmpty: boolean;
  hasStem: boolean;
  stemPreview: string;
  parsedOptions: Array<'A' | 'B' | 'C' | 'D'>;
  missingOptions: Array<'A' | 'B' | 'C' | 'D'>;
  turnCount: number;
  isComplete: boolean;
  summaryText: string;
}

/**
 * Xem trước nhận diện tức thì khi giáo viên gõ/dán Script vào ô textarea.
 */
export function previewParsedListeningScript(
  part: number,
  rawText: string
): LiveScriptPreview {
  const clean = normalizeScriptInputChars(rawText).trim();
  if (!clean) {
    return {
      isEmpty: true,
      hasStem: false,
      stemPreview: '',
      parsedOptions: [],
      missingOptions: part === 2 ? ['A', 'B', 'C'] : part === 1 ? ['A', 'B', 'C', 'D'] : [],
      turnCount: 0,
      isComplete: false,
      summaryText: 'Ô Script đang trống — chưa có dữ liệu.',
    };
  }

  if (part === 2) {
    const parsed = parsePart2Script(clean);
    const allOpts: Array<'A' | 'B' | 'C'> = ['A', 'B', 'C'];
    const parsedOptions = allOpts.filter((o) => Boolean(parsed.responses[o]?.trim()));
    const missingOptions = allOpts.filter((o) => !parsed.responses[o]?.trim());
    const hasStem = Boolean(parsed.promptText.trim());
    const shortStem =
      parsed.promptText.length > 52
        ? `${parsed.promptText.slice(0, 50)}…`
        : parsed.promptText;
    const isComplete = hasStem && missingOptions.length === 0;

    const parts: string[] = [];
    parts.push(hasStem ? `Câu gốc ("${shortStem}")` : 'Thiếu câu hỏi gốc');
    if (parsedOptions.length > 0) {
      parts.push(
        missingOptions.length === 0
          ? 'Đủ 3 đáp án (A), (B), (C)'
          : `Đã có (${parsedOptions.join('), (')})`
      );
    }
    if (missingOptions.length > 0) {
      parts.push(`Thiếu (${missingOptions.join('), (')})`);
    }

    return {
      isEmpty: false,
      hasStem,
      stemPreview: parsed.promptText,
      parsedOptions,
      missingOptions,
      turnCount: 0,
      isComplete,
      summaryText: parts.join(' · '),
    };
  }

  if (part === 1) {
    const statements = parsePart1Script(clean);
    const allOpts: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
    const found = new Set(statements.map((s) => s.option));
    const parsedOptions = allOpts.filter((o) => found.has(o));
    const missingOptions = allOpts.filter((o) => !found.has(o));
    const isComplete = missingOptions.length === 0;
    return {
      isEmpty: false,
      hasStem: true,
      stemPreview: '',
      parsedOptions,
      missingOptions,
      turnCount: statements.length,
      isComplete,
      summaryText: isComplete
        ? 'Đủ 4 phát biểu (A), (B), (C), (D)'
        : parsedOptions.length > 0
        ? `Đã nhận (${parsedOptions.join('), (')}) · Thiếu (${missingOptions.join('), (')})`
        : 'Chưa nhận diện được mốc (A), (B), (C), (D)',
    };
  }

  const turns = parsePart34Script(clean);
  const turnCount = turns.length;
  const isComplete = turnCount >= 2;
  return {
    isEmpty: false,
    hasStem: turnCount > 0,
    stemPreview: turns[0]?.text ?? '',
    parsedOptions: [],
    missingOptions: [],
    turnCount,
    isComplete,
    summaryText:
      turnCount >= 2
        ? `Đã nhận diện ${turnCount} lượt thoại / câu Audio Script`
        : turnCount === 1
        ? 'Mới nhận 1 câu — nên dán đủ toàn đoạn hội thoại/bài nói'
        : 'Chưa tách được câu thoại trong Script',
  };
}
