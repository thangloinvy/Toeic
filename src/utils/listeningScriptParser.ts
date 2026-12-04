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

function stripSpeakerAndNumberPrefix(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:Q\d+|\d+)[.):\-\s]+/i, '')
    .replace(/^(?:Q|Question)\s*:\s*/i, '')
    .replace(SPEAKER_PREFIX_RE, '')
    .trim();
}

function extractScriptFromExplanation(explanation?: string | null): string {
  const exp = (explanation ?? '').trim();
  if (!exp) return '';

  // 1. Explicit [Transcript] / Script: / Transcript: block
  const labeled = exp.match(
    /(?:\[?\b(?:audio\s*)?(?:transcript|script)\b\]?\s*:?\s*)([\s\S]+)$/i
  );
  if (labeled && labeled[1].trim().length >= 12) {
    return labeled[1].trim();
  }

  // 2. Inline Part 2 / Part 1 options like "(A) ... (B) ... (C) ..."
  if (/\(A\)[\s\S]+\(B\)[\s\S]+\(C\)/i.test(exp)) {
    return exp;
  }

  return '';
}

/**
 * Chuẩn hóa đọc Audio Script đa nguồn (tương thích ngược 100%).
 */
export function resolveListeningScript(
  question: ScriptResolvableQuestion,
  groupQuestions?: readonly ScriptResolvableQuestion[]
): ResolvedListeningScript {
  const direct = (question.audio_script ?? '').trim();
  if (direct) {
    return { script: direct, source: 'audio_script' };
  }

  // Nếu là Part 1–4, kiểm tra passage_text (nhiều bài cũ lưu transcript ở passage_text)
  if (question.part <= 4) {
    const passage = (question.passage_text ?? '').trim();
    if (passage) {
      return { script: passage, source: 'passage_text' };
    }
  }

  // Nếu là Part 3 hoặc Part 4, tìm câu cùng group_id hoặc cùng audio_url
  if ((question.part === 3 || question.part === 4) && Array.isArray(groupQuestions)) {
    for (const mate of groupQuestions) {
      if (mate === question) continue;
      const sameGroup =
        (Boolean(question.group_id) && mate.group_id === question.group_id) ||
        (Boolean(question.audio_url) && mate.audio_url === question.audio_url);
      if (!sameGroup) continue;
      const mateScript = (mate.audio_script ?? '').trim();
      if (mateScript) {
        return { script: mateScript, source: 'group_script' };
      }
      const matePassage = (mate.passage_text ?? '').trim();
      if (matePassage) {
        return { script: matePassage, source: 'group_script' };
      }
    }
  }

  // Fallback tts:// trong audio_url
  if (question.part <= 4 && question.audio_url?.startsWith('tts://')) {
    const ttsText = question.audio_url.replace(/^tts:\/\//, '').trim();
    if (ttsText) {
      return { script: ttsText, source: 'tts_url' };
    }
  }

  // Fallback từ explanation (Script: / Transcript: / (A)...(B)...(C)...)
  const fromExp = extractScriptFromExplanation(question.explanation);
  if (fromExp) {
    return { script: fromExp, source: 'explanation_fallback' };
  }

  return { script: '', source: 'none' };
}

/**
 * Tách 4 phát biểu A–D cho Part 1.
 */
export function parsePart1Script(rawScript: string): Part1Statement[] {
  const clean = (rawScript ?? '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const matches: Array<{ option: 'A' | 'B' | 'C' | 'D'; index: number; end: number }> = [];
  const markerRe = /(?:^|[\n\s])(?:\(([A-D])\)|([A-D])[.)])\s+/g;
  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(clean)) !== null) {
    const opt = (m[1] || m[2]).toUpperCase() as 'A' | 'B' | 'C' | 'D';
    // Avoid false positives like "A man is..." when not at start/newline and without parenthesis
    if (!m[1] && m[2] === 'A' && !clean.slice(m.index, m.index + 4).includes('.')) {
      continue;
    }
    matches.push({ option: opt, index: m.index, end: markerRe.lastIndex });
  }

  if (matches.length === 0) return [];

  const results: Part1Statement[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].index : clean.length;
    const body = stripSpeakerAndNumberPrefix(clean.slice(cur.end, nextStart))
      .replace(/\s+/g, ' ')
      .trim();
    if (body && !seen.has(cur.option)) {
      seen.add(cur.option);
      results.push({ option: cur.option, text: body });
    }
  }
  return results;
}

/**
 * Nhận diện 1 trong 14 dạng câu mở đầu của Part 2 (thuộc 7 nhóm lớn).
 */
export function detectPart2PromptType(promptText: string): Part2PromptType {
  const clean = stripSpeakerAndNumberPrefix(promptText).replace(/\s+/g, ' ').trim();
  const lower = clean.toLowerCase();
  if (!lower) return 'statement';

  // 1. Tag question: ends with ", don't you?" / ", isn't it?" / ", right?"
  if (
    /,\s*(?:don't|doesn't|didn't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't|won't|wouldn't|can't|couldn't|shouldn't|do|does|did|is|are|was|were|have|has|will|would|can|could|should)\s+(?:you|we|they|he|she|it|there)\s*\??$/i.test(
      lower
    ) ||
    /,\s*right\s*\?$/i.test(lower)
  ) {
    return 'tag';
  }

  // 2. Choice question: "... or ...?" (not "or anything / or something")
  if (
    /\bor\b/i.test(lower) &&
    !/\bor\s+(?:not|anything|something|so)\s*\??$/i.test(lower) &&
    /^(?:do|does|did|is|are|was|were|will|would|should|can|could|have|has|which|would you like|would you rather|are we|should we|did you)\b/i.test(
      lower
    )
  ) {
    return 'choice';
  }

  // 3. Wh- questions
  if (/^who(?:'s|\s|$)/i.test(lower) || /^whose\b/i.test(lower)) return 'wh_who';
  if (/^where(?:'s|\s|$)/i.test(lower)) return 'wh_where';
  if (/^when(?:'s|\s|$)/i.test(lower) || /^what\s+time\b/i.test(lower)) return 'wh_when';
  if (/^why(?:'s|\s|$)/i.test(lower) || /^how\s+come\b/i.test(lower)) return 'wh_why';
  if (/^how\s+often\b/i.test(lower)) return 'wh_how_freq';
  if (/^how\s+long\b/i.test(lower)) return 'wh_how_duration';
  if (/^how\s+much\b/i.test(lower) || /^how\s+many\b/i.test(lower)) return 'wh_how_cost';
  if (/^how\b/i.test(lower)) return 'wh_how_method';
  if (/^(?:what|which)\b/i.test(lower)) return 'wh_what';

  // 4. Negative questions
  if (
    /^(?:don't|doesn't|didn't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't|won't|can't|couldn't|wouldn't|shouldn't)\b/i.test(
      lower
    )
  ) {
    return 'negative';
  }

  // 5. Yes/No questions
  if (
    /^(?:do|does|did|is|are|was|were|have|has|had|will|would|can|could|should|may|might)\b/i.test(
      lower
    )
  ) {
    return 'yes_no';
  }

  // 6. Statement (declarative prompt)
  return 'statement';
}

/**
 * Tách cấu trúc script Part 2 thành promptText, promptType, responses A/B/C và độ đầy đủ.
 */
export function parsePart2Script(rawScript: string): ParsedPart2Script {
  const clean = (rawScript ?? '').replace(/\r\n/g, '\n').trim();
  if (!clean) {
    return {
      promptText: '',
      promptType: 'statement',
      responses: {},
      scriptCompleteness: 'partial',
    };
  }

  // Match option markers (A), (B), (C) or A., B., C. or A), B), C)
  const matches: Array<{ option: 'A' | 'B' | 'C'; index: number; end: number }> = [];
  const markerRe = /(?:^|[\n\s])(?:\(([A-C])\)|([A-C])[.)])\s+/g;
  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(clean)) !== null) {
    const opt = (m[1] || m[2]).toUpperCase() as 'A' | 'B' | 'C';
    matches.push({ option: opt, index: m.index, end: markerRe.lastIndex });
  }

  const promptRaw = matches.length > 0 ? clean.slice(0, matches[0].index) : clean;
  const promptText = stripSpeakerAndNumberPrefix(promptRaw)
    .replace(/\s+/g, ' ')
    .trim();

  const responses: Partial<Record<'A' | 'B' | 'C', string>> = {};
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].index : clean.length;
    const body = stripSpeakerAndNumberPrefix(clean.slice(cur.end, nextStart))
      .replace(/\s+/g, ' ')
      .trim();
    if (body && !responses[cur.option]) {
      responses[cur.option] = body;
    }
  }

  const hasAllThree = Boolean(responses.A && responses.B && responses.C);
  return {
    promptText,
    promptType: detectPart2PromptType(promptText),
    responses,
    scriptCompleteness: promptText && hasAllThree ? 'full' : 'partial',
  };
}

function classifySpeakerGender(speakerRaw: string): 'man' | 'woman' | 'unknown' {
  const s = speakerRaw.trim().toLowerCase();
  if (/^(?:w-|w\d|woman|female)/.test(s)) return 'woman';
  if (/^(?:m-|m\d|man|male)/.test(s)) return 'man';
  return 'unknown';
}

function splitIntoSentences(text: string): Array<{ text: string; start: number; end: number }> {
  const out: Array<{ text: string; start: number; end: number }> = [];
  const re = /[^.!?\n]+(?:[.!?]+|\n+|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const leadWs = raw.length - raw.trimStart().length;
    const start = m.index + leadWs;
    const end = start + trimmed.length;
    out.push({ text: trimmed, start, end });
  }
  return out;
}

/**
 * Tách hội thoại Part 3 (theo nhãn người nói chuẩn ETS) hoặc độc thoại Part 4 (theo câu).
 */
export function parsePart34Script(rawScript: string): ScriptTurn[] {
  const clean = (rawScript ?? '').replace(/\r\n/g, '\n').trim();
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

  // Nếu có >= 2 lượt gắn nhãn người nói (chuẩn hội thoại Part 3)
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

  // Nếu là độc thoại Part 4 (0 hoặc 1 nhãn người nói duy nhất) → tách theo từng câu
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

  const sentences = splitIntoSentences(body);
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
