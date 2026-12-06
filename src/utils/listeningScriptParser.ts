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
  scriptTeacherNote?: string;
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
  if (/nghe\s+audio\s+.+chọn\s+đáp\s+án\s+đúng/i.test(clean)) return true;
  if (/^(?:question|q|câu)\s*\d{0,3}[.:)?!]*$/i.test(clean)) return true;
  if (/^part\s*[1-4]\s*(?:question|câu\s*hỏi)?[.:)?!]*$/i.test(clean)) return true;
  if (/^(?:mark your answer|select the best response|listen to the)/i.test(clean)) {
    return true;
  }
  return false;
}

export function splitPipeTeacherNote(raw: string): {
  englishText: string;
  teacherNote: string;
} {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { englishText: '', teacherNote: '' };
  const pipeIdx = trimmed.indexOf('|');
  if (pipeIdx < 0) {
    return { englishText: trimmed, teacherNote: '' };
  }
  return {
    englishText: trimmed.slice(0, pipeIdx).trim(),
    teacherNote: trimmed.slice(pipeIdx + 1).trim(),
  };
}

export function isStaleListeningMissingScriptReason(reason?: string | null): boolean {
  const r = (reason ?? '').trim();
  if (!r) return true;
  return /Chưa đủ dữ liệu text|chưa có nội dung của cả 3 phương án|thiếu full script|Chưa có Audio Script đầy đủ|câu này chưa có nội dung của \(A\)|đang thiếu text của/i.test(
    r
  );
}

function stripSpeakerAndNumberPrefix(raw: string): string {
  let out = (raw ?? '')
    .trim()
    .replace(/^(?:[-•*▪‣]+\s*)+/, '')
    .replace(/^\*{1,2}([^*]+)\*{1,2}/, '$1')
    .trim();

  for (let i = 0; i < 3; i++) {
    const next = out
      .replace(/^(?:Question|Câu|Q)\s*\d+\s*[.):\-\]]+\s*/i, '')
      .replace(/^\d{1,3}\s*[.):\-\]]+\s*/, '')
      .replace(/^(?:Q|Question|Câu)\s*:\s*/i, '')
      .replace(SPEAKER_PREFIX_RE, '')
      .trim();
    if (next === out) break;
    out = next;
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
  // Matches: "(A)", "[A]", "A.", "A)", "A:" optionally preceded by bullets (-, •, *) or **bold**
  const markerRe = new RegExp(
    `(^|[\\n\\r\\s])(?:[-•*]\\s*)?(?:\\*{1,2})?(?:\\(([${letterGroup}])\\)|\\[([${letterGroup}])\\]|([${letterGroup}])\\s*([.):]))(?:\\*{1,2})?(?=\\s|$|[A-Za-z0-9"'“])`,
    'gi'
  );

  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(text)) !== null) {
    const leadWsLen = m[1] ? m[1].length : 0;
    const markerStart = m.index + leadWsLen;
    const rawLetter = (m[2] || m[3] || m[4] || '').toUpperCase() as T;
    const punct = m[5] ?? '';
    const end = markerRe.lastIndex;
    const afterChar = text[end] ?? '';

    // For unparenthesized "A." / "B:" / "C)" require whitespace or end of string unless preceded by newline
    if (m[4]) {
      const hasSpaceAfter = !afterChar || /\s/.test(afterChar);
      const isAtLineStart = m.index === 0 || m[1] === '\n' || m[1] === '\r';
      if (!hasSpaceAfter && !(punct === ':' && isAtLineStart)) {
        continue;
      }
      // Guard against mid-sentence false positives like "Grade A." or "Plan B." unless after line break / prompt punctuation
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

function extractScriptFromExplanation(explanation?: string | null): string {
  const exp = (explanation ?? '').trim();
  if (!exp) return '';

  // 1. Explicit [Transcript] / Script: / Transcript: block
  const labeled = exp.match(
    /(?:\[?\b(?:audio\s*)?(?:transcript|script)\b\]?\s*:?\s*)([\s\S]+)$/i
  );
  if (labeled && labeled[1].trim().length >= 8) {
    return labeled[1].trim();
  }

  // 2. Any script with >= 1 clear option marker in any supported notation (A), [A], A., A), A:
  const markers = findOptionMarkers(exp, ['A', 'B', 'C', 'D']);
  if (markers.length >= 2) {
    return exp;
  }
  if (markers.length === 1 && /\(\s*[A-D]\s*\)|\[\s*[A-D]\s*\]/i.test(exp)) {
    return exp;
  }

  return '';
}

function buildSynthesizedPart2Script(
  promptText: string,
  responses: Partial<Record<'A' | 'B' | 'C', string>>,
  optionNotes?: Partial<Record<'A' | 'B' | 'C', string>>
): string {
  const lines: string[] = [];
  if (promptText.trim()) lines.push(promptText.trim());
  for (const opt of ['A', 'B', 'C'] as const) {
    const body = responses[opt]?.trim();
    if (!body) continue;
    const note = optionNotes?.[opt]?.trim();
    lines.push(note ? `(${opt}) ${body} | ${note}` : `(${opt}) ${body}`);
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
  const direct = (question.audio_script ?? '').trim();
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
      // Thử ghép từ question_text + options nếu giáo viên nhập trực tiếp vào 2 ô này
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
      mergedNotes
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

  // Nếu là Part 3–4, kiểm tra passage_text (nhiều bài cũ lưu transcript ở passage_text)
  if (passage) {
    return { script: passage, source: 'passage_text' };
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
  if (ttsText) {
    return { script: ttsText, source: 'tts_url' };
  }

  // Fallback từ explanation
  if (fromExp) {
    return { script: fromExp, source: 'explanation_fallback' };
  }

  return { script: '', source: 'none' };
}

/**
 * Tách 4 phát biểu A–D cho Part 1 (hỗ trợ đa ký hiệu (A), [A], A., A), A:, - (A) và tách ghi chú sau |).
 */
export function parsePart1Script(rawScript: string): Part1Statement[] {
  const clean = (rawScript ?? '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const matches = findOptionMarkers(clean, ['A', 'B', 'C', 'D']);
  if (matches.length === 0) return [];

  const results: Part1Statement[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].matchStart : clean.length;
    const rawSlice = stripSpeakerAndNumberPrefix(clean.slice(cur.end, nextStart))
      .replace(/\s+/g, ' ')
      .trim();
    const { englishText, teacherNote } = splitPipeTeacherNote(rawSlice);
    if (englishText && !isPlaceholderOptionText(englishText) && !seen.has(cur.option)) {
      seen.add(cur.option);
      results.push({
        option: cur.option,
        text: englishText,
        teacherNote: teacherNote || undefined,
      });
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

  // 2. Choice question: "... or ...?" (including "Would you like [A] or [B]?", "Do you prefer [A] or [B]?", "Should we [A] or [B]?")
  // Guard against idioms like "or not?", "or anything?", "or something?", "or so?"
  if (
    /\bor\b/i.test(lower) &&
    !/\bor\s+(?:not|anything|something|so)\s*\??$/i.test(lower) &&
    /^(?:do|does|did|is|are|was|were|will|would|should|can|could|have|has|which|would you like|would you rather|do you prefer|are we|should we|did you)\b/i.test(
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
 * Tách cấu trúc script Part 2 thành promptText, promptType, responses A/B/C, ghi chú sau | và độ đầy đủ.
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

  // Match (A), [A], A., A), A:, - (A), • (A) (cả chữ hoa/thường & viết liền hay xuống dòng)
  const matches = findOptionMarkers(clean, ['A', 'B', 'C']);

  const promptRaw = matches.length > 0 ? clean.slice(0, matches[0].matchStart) : clean;
  const promptCleaned = stripSpeakerAndNumberPrefix(promptRaw)
    .replace(/\s+/g, ' ')
    .trim();
  const promptSplit = splitPipeTeacherNote(promptCleaned);
  const promptText = isPlaceholderListeningQuestionText(promptSplit.englishText)
    ? ''
    : promptSplit.englishText;

  const responses: Partial<Record<'A' | 'B' | 'C', string>> = {};
  const optionNotes: Partial<Record<'A' | 'B' | 'C', string>> = {};
  const collectedNotes: string[] = [];
  if (promptSplit.teacherNote) {
    collectedNotes.push(promptSplit.teacherNote);
  }

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].matchStart : clean.length;
    const rawSlice = stripSpeakerAndNumberPrefix(clean.slice(cur.end, nextStart))
      .replace(/\s+/g, ' ')
      .trim();
    const { englishText, teacherNote } = splitPipeTeacherNote(rawSlice);
    if (englishText && !isPlaceholderOptionText(englishText) && !responses[cur.option]) {
      responses[cur.option] = englishText;
    }
    if (teacherNote && !optionNotes[cur.option]) {
      optionNotes[cur.option] = teacherNote;
      collectedNotes.push(`(${cur.option}) ${teacherNote}`);
    }
  }

  const hasAllThree = Boolean(responses.A && responses.B && responses.C);
  return {
    promptText,
    promptType: detectPart2PromptType(promptText),
    responses,
    optionNotes: Object.keys(optionNotes).length > 0 ? optionNotes : undefined,
    scriptTeacherNote:
      collectedNotes.length > 0 ? collectedNotes.join(' • ') : undefined,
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
