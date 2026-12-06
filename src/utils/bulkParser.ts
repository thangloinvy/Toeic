import { resolveAudioUrl } from '../services/audioUrlService';
import { AnswerOption, QuestionRecord, ToeicPart } from '../types';
import {
  matchAnswerKeysToQuestions,
  parseAnswerKeyString,
  type ParsedAnswerKeyResult,
} from './answerKeyMatcher';
import { classifyToeicQuestion } from './toeicClassifier';

export type DraftQuestionInput = Omit<
  QuestionRecord,
  'id' | 'assignment_id' | 'order_index'
> & {
  correct_option_missing?: boolean;
};
export type EditableQuestionDraft = DraftQuestionInput & { id?: string };

export interface ParsedBulkQuestions {
  valid: DraftQuestionInput[];
  errors: string[];
}

export interface BulkParseOptions {
  defaultPart?: ToeicPart | 'auto';
  defaultAudioBaseUrl?: string;
}

/**
 * Strictly extracts A/B/C/D answer option if explicitly present; NEVER silently falls back to 'A'.
 */
function parseOptionalOpt(raw: unknown): AnswerOption | null {
  const s = String(raw ?? '').trim().toUpperCase();
  if (!s) return null;
  const direct = s.match(/^\(?([A-D])\)?(?:\s|[.):\-]|$)/);
  if (direct) return direct[1] as AnswerOption;
  const labeled = s.match(/(?:ANSWER|CORRECT|KEY|ĐÁP ÁN|DA)\s*[:=\-]?\s*\(?([A-D])\)?/i);
  if (labeled) return labeled[1].toUpperCase() as AnswerOption;
  const clean = s.replace(/[^A-D]/g, '');
  if (clean.length === 1) return clean as AnswerOption;
  return null;
}

/**
 * Detects whether an option line is explicitly marked as the correct answer
 * via '*', '**bold**', '<u>underline</u>', '<b>bold</b>', or '[A]' bracket.
 * Strips formatting markers from the cleaned option text.
 */
function inspectMarkedOptionText(rawOptText: string): {
  cleaned: string;
  isMarkedCorrect: boolean;
} {
  let text = rawOptText.trim();
  let marked = false;

  if (/^\*+|\*+$/.test(text) || /^<u>[\s\S]*<\/u>$/i.test(text) || /^<b>[\s\S]*<\/b>$/i.test(text)) {
    marked = true;
  }
  if (/^\*{2}[\s\S]+\*{2}$/.test(text) || /^__[\s\S]+__$/.test(text)) {
    marked = true;
  }

  text = text
    .replace(/<\/?(?:u|b|strong|em)>/gi, '')
    .replace(/^\*+\s*/, '')
    .replace(/\s*\*+$/, '')
    .replace(/^__\s*/, '')
    .replace(/\s*__$/, '')
    .trim();

  return { cleaned: text, isMarkedCorrect: marked };
}

function inspectMarkedLetterPrefix(rawLine: string): {
  letter: AnswerOption;
  text: string;
  isMarkedCorrect: boolean;
} | null {
  const trimmed = rawLine.trim();
  // Matches: "*(A) foo", "**(A) foo**", "<u>A. foo</u>", "[A] foo", "(A)* foo", "A.* foo", "(A) foo"
  const m = trimmed.match(
    /^(?:(\*{1,2}|<u>|<b>|__)\s*)?(?:\(([A-D])\)|\[([A-D])\]|([A-D])[.):])(?:\s*(\*{1,2}|<\/u>|<\/b>|__))?\s*(.+)$/i
  );
  if (!m) return null;

  const hasPrefixTag = Boolean(m[1]);
  const hasBracketLetter = Boolean(m[3]);
  const letter = (m[2] || m[3] || m[4]).toUpperCase() as AnswerOption;
  const hasMidStar = Boolean(m[5]);
  const { cleaned, isMarkedCorrect } = inspectMarkedOptionText(m[6]);

  return {
    letter,
    text: cleaned,
    isMarkedCorrect: hasPrefixTag || hasBracketLetter || hasMidStar || isMarkedCorrect,
  };
}

function normalizePart(raw: unknown): ToeicPart | null {
  const n = Number(String(raw ?? '').replace(/[^0-9]/g, ''));
  if (n >= 1 && n <= 7) return n as ToeicPart;
  return null;
}

function buildOptionsForPart(
  part: ToeicPart,
  rawOpts: Partial<Record<AnswerOption, string>>
): Record<AnswerOption, string> {
  return {
    A: (rawOpts.A ?? '').trim() || 'Option A',
    B: (rawOpts.B ?? '').trim() || 'Option B',
    C: (rawOpts.C ?? '').trim() || 'Option C',
    D: part === 2 ? '' : (rawOpts.D ?? '').trim() || 'Option D',
  };
}

const KNOWN_KEY_MAP: Record<string, string> = {
  source: 'source',
  nguồn: 'source',
  part: 'part',
  phần: 'part',
  passage: 'passage',
  'đoạn văn': 'passage',
  audiobase: 'audiobase',
  r2base: 'audiobase',
  audio: 'audio',
  q: 'q',
  question: 'q',
  'câu hỏi': 'q',
  a: 'a',
  b: 'b',
  c: 'c',
  d: 'd',
  correct: 'correct',
  'correct answer': 'correct',
  answer: 'correct',
  'answer key': 'correct',
  key: 'correct',
  'đáp án': 'correct',
  'đáp án đúng': 'correct',
  explanation: 'explanation',
  rule: 'explanation',
  'giải thích': 'explanation',
  transcript: 'transcript',
  script: 'transcript',
  evidence: 'evidence',
  'bằng chứng': 'evidence',
};

export function parseAssignmentBulkJson(
  rawText: string,
  opts: BulkParseOptions = {}
): ParsedBulkQuestions {
  const valid: DraftQuestionInput[] = [];
  const errors: string[] = [];

  try {
    const parsed = JSON.parse(rawText);
    const arr = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.questions)
        ? parsed.questions
        : null;

    if (!arr) {
      return {
        valid: [],
        errors: ['JSON phải là mảng [...] hoặc object có trường "questions".'],
      };
    }

    arr.forEach((item: Record<string, unknown>, idx: number) => {
      const qText = String(item.question_text ?? item.questionText ?? item.question ?? '').trim();
      if (!qText) {
        errors.push(`Câu #${idx + 1}: Thiếu nội dung câu hỏi.`);
        return;
      }

      const rawOpts = (item.options ?? {}) as Record<string, unknown>;
      const passageVal =
        item.passage_text || item.passage
          ? String(item.passage_text ?? item.passage).trim()
          : null;
      const sourceLabel = String(item.source_label ?? item.source ?? `ETS Q${idx + 1}`).trim();
      const numMatch = sourceLabel.match(/(?:Q|Question|Câu)\s*(\d{1,3})/i);

      const part: ToeicPart =
        normalizePart(item.part) ??
        (opts.defaultPart && opts.defaultPart !== 'auto'
          ? opts.defaultPart
          : classifyToeicQuestion({
              question_number: numMatch ? Number(numMatch[1]) : null,
              question_text: qText,
              passage_text: passageVal,
              options: {
                A: String(rawOpts.A ?? item.A ?? ''),
                B: String(rawOpts.B ?? item.B ?? ''),
                C: String(rawOpts.C ?? item.C ?? ''),
                D: String(rawOpts.D ?? item.D ?? ''),
              },
            }).part);

      const detectedCorrect = parseOptionalOpt(
        item.correct_option ?? item.correctAnswer ?? item.correct ?? item.answer
      );
      if (!detectedCorrect) {
        errors.push(`Câu #${idx + 1} (${sourceLabel}): Thiếu đáp án đúng — vui lòng chọn A/B/C/D.`);
      }

      const audioScriptVal =
        item.audio_script || item.audioScript || item.transcript || item.script
          ? String(
              item.audio_script ?? item.audioScript ?? item.transcript ?? item.script
            ).trim()
          : null;

      valid.push({
        part,
        group_id: typeof item.group_id === 'string' ? item.group_id : null,
        source_label: sourceLabel,
        passage_text: passageVal,
        audio_script: audioScriptVal,
        audio_url: resolveAudioUrl(
          item.audio_url ? String(item.audio_url).trim() : null,
          opts.defaultAudioBaseUrl
        ),
        question_text: qText,
        options: buildOptionsForPart(part, {
          A: String(rawOpts.A ?? item.A ?? ''),
          B: String(rawOpts.B ?? item.B ?? ''),
          C: String(rawOpts.C ?? item.C ?? ''),
          D: String(rawOpts.D ?? item.D ?? ''),
        }),
        correct_option: detectedCorrect ?? '',
        correct_option_missing: !detectedCorrect,
        explanation: String(item.explanation ?? item.ruleNote ?? '').trim(),
        evidence_sentence:
          item.evidence_sentence || item.evidenceSentence
            ? String(item.evidence_sentence ?? item.evidenceSentence).trim()
            : null,
      });
    });
  } catch (err) {
    errors.push(err instanceof Error ? `Lỗi JSON: ${err.message}` : 'Không thể đọc JSON.');
  }

  return { valid, errors };
}

interface SeedMetadata {
  part?: ToeicPart;
  sourceLabel?: string;
  passageText?: string | null;
  audioUrl?: string | null;
  audioBase?: string;
  correctOption?: AnswerOption | null;
  explanation?: string;
  evidence?: string | null;
}

function isPureDirectionHeader(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return true;
  if (
    /^(?:questions?\s+\d+\s*[-–—]\s*\d+\s+refer\s+to\b|part\s*[1-7]\b|listening\s+part\s*[1-4]\b|directions?:)/i.test(
      cleaned
    ) &&
    !/\([A-D]\)|^[A-D][.):]\s+/m.test(cleaned)
  ) {
    return true;
  }
  return false;
}

function extractDirectionRange(text: string): [number, number] | null {
  const m = text.match(/questions?\s+(\d{1,3})\s*[-–—]\s*(\d{1,3})\s+refer\s+to/i);
  if (!m) return null;
  const s = Number(m[1]);
  const e = Number(m[2]);
  if (s >= 1 && e >= s && e <= 200) return [s, e];
  return null;
}

/**
 * Extracts trailing/standalone answer key lists such as:
 * "Answers:\n32. B\n33. C\n34. A" or "Đáp án: 32.B 33.C 34.A"
 */
function extractAnswerKeyBlock(block: string): ParsedAnswerKeyResult | null {
  const trimmed = block.trim();
  if (
    !/^(?:answers?|answer\s*key|key|đáp\s*án(?:\s*đúng|\s*chuẩn)?)\s*[:：\-]?/i.test(trimmed) ||
    /\([A-D]\)|^[A-D][.):]\s+/m.test(trimmed)
  ) {
    return null;
  }
  const parsed = parseAnswerKeyString(trimmed);
  return parsed.entryCount >= 1 ? parsed : null;
}

function parseNaturalBlock(
  block: string,
  idx: number,
  defaultPart: ToeicPart | 'auto',
  defaultAudioBaseUrl?: string,
  seed: SeedMetadata = {}
): {
  question: DraftQuestionInput | null;
  detectedNumber: number | null;
  meta: SeedMetadata;
} {
  const rawLines = block
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  let explicitBlockPart: ToeicPart | undefined = seed.part;
  let sourceLabel = seed.sourceLabel ?? '';
  let audioUrl: string | null = seed.audioUrl ?? null;
  let audioBase = seed.audioBase ?? defaultAudioBaseUrl;
  let correctOption: AnswerOption | null = seed.correctOption ?? null;
  let explanation = seed.explanation ?? '';
  let evidence: string | null = seed.evidence ?? null;
  let passageText: string | null = seed.passageText ?? null;

  if (rawLines.length === 0) {
    return {
      question: null,
      detectedNumber: null,
      meta: { part: explicitBlockPart, audioUrl, audioBase },
    };
  }

  const contentLines: string[] = [];

  for (const line of rawLines) {
    const partMatch = line.match(/^(?:part|phần)\s*[:\-]\s*(\d)/i);
    if (partMatch) {
      const p = normalizePart(partMatch[1]);
      if (p) explicitBlockPart = p;
      continue;
    }
    const srcMatch = line.match(/^(?:source|nguồn)\s*:\s*(.+)$/i);
    if (srcMatch) {
      sourceLabel = srcMatch[1].trim();
      continue;
    }
    const audioBaseMatch = line.match(/^(?:audiobase|r2base)\s*:\s*(.+)$/i);
    if (audioBaseMatch) {
      audioBase = audioBaseMatch[1].trim();
      continue;
    }
    const audioMatch = line.match(/^audio\s*:\s*(.+)$/i);
    if (audioMatch) {
      audioUrl = audioMatch[1].trim();
      continue;
    }
    const ansMatch = line.match(
      /^(?:=>\s*)?(?:correct(?:\s+answer)?|answer(?:\s+key)?|key|đáp\s*án(?:\s*đúng)?|da)\s*[:=\-]\s*\(?([A-Da-d])\)?/i
    );
    if (ansMatch) {
      const parsed = parseOptionalOpt(ansMatch[1]);
      if (parsed) correctOption = parsed;
      continue;
    }
    const expMatch = line.match(/^(?:explanation|rule|giải thích)\s*:\s*(.+)$/i);
    if (expMatch) {
      explanation = expMatch[1].trim();
      continue;
    }
    const transcriptMatch = line.match(/^(?:transcript|script)\s*:\s*(.+)$/i);
    if (transcriptMatch) {
      explanation = explanation
        ? `${explanation}\n[Transcript] ${transcriptMatch[1].trim()}`
        : `[Transcript] ${transcriptMatch[1].trim()}`;
      continue;
    }
    const evMatch = line.match(/^(?:evidence|bằng chứng)\s*:\s*(.+)$/i);
    if (evMatch) {
      evidence = evMatch[1].trim();
      continue;
    }
    const pasMatch = line.match(/^(?:passage|đoạn văn)\s*:\s*(.+)$/i);
    if (pasMatch) {
      passageText = pasMatch[1].trim();
      continue;
    }
    contentLines.push(line);
  }

  const body = contentLines.join('\n').trim();
  if (!body || isPureDirectionHeader(body)) {
    return {
      question: null,
      detectedNumber: null,
      meta: { part: explicitBlockPart, audioUrl, audioBase },
    };
  }

  // Extract inline or line-by-line options (supports "*", "**bold**", "<u>", "[A]" correct markers)
  const optRegex =
    /(?:^|\s)(\*{1,2})?(?:\(([A-D])\)|\[([A-D])\]|([A-D])[.):])\s*([\s\S]*?)(?=(?:\s+(?:\*{1,2})?(?:\([A-D]\)|\[[A-D]\]|[A-D][.):]\s+))|$)/g;
  const optMap: Partial<Record<AnswerOption, string>> = {};
  let firstOptionIndex = -1;

  const qLines: string[] = [];
  let inOptions = false;
  for (const line of contentLines) {
    if (!inOptions && qLines.length === 0 && isPureDirectionHeader(line)) {
      continue;
    }
    const lineOpt = inspectMarkedLetterPrefix(line);
    if (lineOpt) {
      inOptions = true;
      // Check if multiple options sit on this single line (e.g. "*(A) foo (B) bar")
      const multiMatches = Array.from(line.matchAll(optRegex));
      if (multiMatches.length > 1) {
        for (const mm of multiMatches) {
          const l = (mm[2] || mm[3] || mm[4]).toUpperCase() as AnswerOption;
          const { cleaned, isMarkedCorrect } = inspectMarkedOptionText(mm[5]);
          optMap[l] = cleaned;
          if ((mm[1] || mm[3] || isMarkedCorrect) && !correctOption) {
            correctOption = l;
          }
        }
      } else {
        optMap[lineOpt.letter] = lineOpt.text;
        if (lineOpt.isMarkedCorrect && !correctOption) {
          correctOption = lineOpt.letter;
        }
      }
    } else if (!inOptions) {
      qLines.push(line);
    }
  }

  // Fallback: inline options on the same line as the question stem
  if (Object.keys(optMap).length === 0) {
    const matches = Array.from(body.matchAll(optRegex));
    if (matches.length >= 2) {
      firstOptionIndex = matches[0].index ?? -1;
      for (const m of matches) {
        const l = (m[2] || m[3] || m[4]).toUpperCase() as AnswerOption;
        const { cleaned, isMarkedCorrect } = inspectMarkedOptionText(m[5]);
        optMap[l] = cleaned;
        if ((m[1] || m[3] || isMarkedCorrect) && !correctOption) {
          correctOption = l;
        }
      }
    }
  }

  let qText =
    firstOptionIndex > 0
      ? body.slice(0, firstOptionIndex).trim()
      : qLines.join('\n').trim();

  let detectedNumber: number | null = null;
  const numPrefix =
    qText.match(/^(?:q|question|câu)\s*(\d+)\s*[:.]\s*([\s\S]+)$/i) ??
    qText.match(/^(\d{1,3})\.\s+([\s\S]+)$/);
  if (numPrefix) {
    detectedNumber = Number(numPrefix[1]);
    if (!sourceLabel) sourceLabel = `Q${numPrefix[1]}`;
    qText = numPrefix[2].trim();
  } else {
    const srcNum = sourceLabel.match(/(?:Q|Question|Câu)\s*(\d{1,3})/i);
    if (srcNum) detectedNumber = Number(srcNum[1]);
    qText = qText.replace(/^(?:q|question|câu hỏi)\s*:\s*/i, '').trim();
  }

  if (!qText && Object.keys(optMap).length === 0) {
    return {
      question: null,
      detectedNumber: null,
      meta: { part: explicitBlockPart, audioUrl, audioBase },
    };
  }

  const finalQ = qText || `Câu hỏi #${idx + 1}`;
  const part: ToeicPart =
    explicitBlockPart ??
    (defaultPart !== 'auto'
      ? defaultPart
      : classifyToeicQuestion({
          question_number: detectedNumber,
          question_text: finalQ,
          passage_text: passageText,
          transcript_text: explanation,
          options: optMap,
        }).part);

  const resolvedAudio = resolveAudioUrl(audioUrl, audioBase);
  return {
    question: {
      part,
      source_label: sourceLabel || `ETS Q${idx + 1}`,
      passage_text: passageText,
      audio_url: resolvedAudio,
      question_text: finalQ,
      options: buildOptionsForPart(part, optMap),
      correct_option: correctOption ?? '',
      correct_option_missing: !correctOption,
      explanation,
      evidence_sentence: evidence,
    },
    detectedNumber,
    meta: { part: explicitBlockPart ?? part, audioUrl: resolvedAudio ?? audioUrl, audioBase },
  };
}

function splitChunkIntoBlocks(rawChunk: string): string[] {
  const byDoubleNewline = rawChunk
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const initialPieces = byDoubleNewline.length > 1 ? byDoubleNewline : [rawChunk];
  // Separate embedded trailing answer-key sections (e.g. "\nAnswers:\n32. B\n33. C") even if no blank line precedes them
  const pieces: string[] = [];
  for (const p of initialPieces) {
    const keySplit = p.match(
      /^([\s\S]+?)\n((?:answers?|answer\s*key|key|đáp\s*án(?:\s*đúng)?)\s*[:\-]?[\s\S]*)$/i
    );
    if (keySplit && extractAnswerKeyBlock(keySplit[2]) !== null) {
      pieces.push(keySplit[1].trim(), keySplit[2].trim());
    } else {
      pieces.push(p);
    }
  }

  const out: string[] = [];

  for (const piece of pieces) {
    if (
      /^(?:passage|đoạn văn)\s*:/im.test(piece) ||
      /\n\s*(?:q|question)\s*:/i.test(piece) ||
      extractAnswerKeyBlock(piece) !== null
    ) {
      out.push(piece);
      continue;
    }

    const sub = piece
      .split(/\n(?=(?:\d{1,3}\.\s+|(?:Question|Câu)\s+\d+\s*[:.]))/i)
      .map((s) => s.trim())
      .filter(Boolean);

    if (sub.length > 1) {
      out.push(...sub);
    } else {
      out.push(piece);
    }
  }

  return out;
}

export function parseAssignmentBulkText(
  rawText: string,
  opts: BulkParseOptions = {}
): ParsedBulkQuestions {
  const valid: Array<{ q: DraftQuestionInput; num: number | null }> = [];
  const errors: string[] = [];
  const answerKeyParts: ParsedAnswerKeyResult[] = [];
  const defaultPart: ToeicPart | 'auto' = opts.defaultPart ?? 'auto';

  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { valid: [], errors: ['Chưa có nội dung câu hỏi để phân tích.'] };
  }

  const topChunks = normalized
    .split(/^\s*---+\s*$/m)
    .map((b) => b.trim())
    .filter(Boolean);

  let globalIdx = 0;

  topChunks.forEach((topChunk, chunkIdx) => {
    const blocks = splitChunkIntoBlocks(topChunk);
    let activeExplicitPart: ToeicPart | undefined = undefined;
    let activeAudioBase: string | undefined = opts.defaultAudioBaseUrl;
    let activeSharedAudioUrl: string | null = null;
    let activeGroupRange: [number, number] | null = null;
    let activeGroupId: string | null = null;
    let chunkGroupCounter = 0;

    blocks.forEach((block) => {
      const idx = globalIdx;
      globalIdx += 1;

      // Support standalone answer key blocks (e.g. "Answers:\n32. B\n33. C\n34. A" or "7.B 22.C")
      const maybeAnswerParsed = extractAnswerKeyBlock(block);
      if (maybeAnswerParsed) {
        answerKeyParts.push(maybeAnswerParsed);
        return;
      }

      const dirRange = extractDirectionRange(block);
      if (dirRange) {
        activeGroupRange = dirRange;
        chunkGroupCounter += 1;
        activeGroupId = `grp-${chunkIdx}-${chunkGroupCounter}-${Date.now().toString(36)}`;
      }

      const lines = block.split('\n');
      const fields: Record<string, string> = {};
      let currentKey = '';
      let matchedKnownCount = 0;

      for (const line of lines) {
        const m = line.match(/^([A-Za-zÀ-ỹ0-9_\s]+):\s*(.*)$/);
        if (m) {
          const rawKey = m[1].trim().toLowerCase();
          const canonical = KNOWN_KEY_MAP[rawKey];
          if (canonical) {
            currentKey = canonical;
            matchedKnownCount += 1;
            fields[currentKey] = fields[currentKey]
              ? `${fields[currentKey]}\n${m[2].trim()}`
              : m[2].trim();
            continue;
          }
        }
        if (currentKey) {
          fields[currentKey] = `${fields[currentKey]}\n${line}`.trim();
        }
      }

      const explicitPart = normalizePart(fields['part']);
      const blockBase = (fields['audiobase'] ?? '').trim() || activeAudioBase;
      const explicitAudio = (fields['audio'] ?? '').trim() || null;

      if (explicitPart) activeExplicitPart = explicitPart;
      if (fields['audiobase']?.trim()) activeAudioBase = fields['audiobase'].trim();

      if (explicitAudio) {
        const resolvedExplicit = resolveAudioUrl(explicitAudio, blockBase);
        if (resolvedExplicit && (explicitPart === 3 || explicitPart === 4 || dirRange || isPureDirectionHeader(block))) {
          activeSharedAudioUrl = resolvedExplicit;
          if (!activeGroupId) {
            chunkGroupCounter += 1;
            activeGroupId = `grp-${chunkIdx}-${chunkGroupCounter}-${Date.now().toString(36)}`;
          }
        }
      }

      // Pure structured block when both Q: and explicit A:/B:/C: keys exist
      if (matchedKnownCount >= 2 && fields['q'] && (fields['a'] || fields['b'] || fields['c'])) {
        const qText = (fields['q'] ?? '').trim();
        if (!qText) {
          errors.push(`Block #${idx + 1}: Thiếu nội dung câu hỏi ("Q:").`);
          return;
        }
        const srcLabel = (fields['source'] ?? `ETS Q${idx + 1}`).trim();
        const numMatch = srcLabel.match(/(?:Q|Question|Câu)\s*(\d{1,3})/i);
        const qNum = numMatch ? Number(numMatch[1]) : null;
        const passageVal = (fields['passage'] ?? '').trim() || null;
        const transcriptText = (fields['transcript'] ?? '').trim();

        const aParsed = fields['a'] ? inspectMarkedOptionText(fields['a']) : null;
        const bParsed = fields['b'] ? inspectMarkedOptionText(fields['b']) : null;
        const cParsed = fields['c'] ? inspectMarkedOptionText(fields['c']) : null;
        const dParsed = fields['d'] ? inspectMarkedOptionText(fields['d']) : null;

        let markedLetter: AnswerOption | null = null;
        if (aParsed?.isMarkedCorrect) markedLetter = 'A';
        else if (bParsed?.isMarkedCorrect) markedLetter = 'B';
        else if (cParsed?.isMarkedCorrect) markedLetter = 'C';
        else if (dParsed?.isMarkedCorrect) markedLetter = 'D';

        const part: ToeicPart =
          explicitPart ??
          activeExplicitPart ??
          (defaultPart !== 'auto'
            ? defaultPart
            : classifyToeicQuestion({
                question_number: qNum,
                question_text: qText,
                passage_text: passageVal,
                transcript_text: transcriptText,
                options: {
                  A: aParsed?.cleaned ?? fields['a'],
                  B: bParsed?.cleaned ?? fields['b'],
                  C: cParsed?.cleaned ?? fields['c'],
                  D: dParsed?.cleaned ?? fields['d'],
                },
              }).part);

        const inActiveRange =
          Boolean(activeGroupRange && qNum && qNum >= activeGroupRange[0] && qNum <= activeGroupRange[1]);
        const shouldInheritSharedAudio = part === 3 || part === 4 || inActiveRange;
        const rawAudio = explicitAudio ?? (shouldInheritSharedAudio ? activeSharedAudioUrl : null);
        const resolvedAudio = resolveAudioUrl(rawAudio, blockBase);
        if (resolvedAudio && shouldInheritSharedAudio) {
          activeSharedAudioUrl = resolvedAudio;
        }

        const detectedCorrect = parseOptionalOpt(fields['correct']) ?? markedLetter;
        const baseExpl = (fields['explanation'] ?? '').trim();
        const explanation = transcriptText
          ? baseExpl
            ? `${baseExpl}\n[Transcript] ${transcriptText}`
            : `[Transcript] ${transcriptText}`
          : baseExpl;

        valid.push({
          num: qNum,
          q: {
            part,
            group_id:
              shouldInheritSharedAudio && resolvedAudio
                ? (activeGroupId ?? `grp-${chunkIdx}-auto`)
                : null,
            source_label: srcLabel,
            passage_text: passageVal,
            audio_script: transcriptText || null,
            audio_url: resolvedAudio,
            question_text: qText,
            options: buildOptionsForPart(part, {
              A: aParsed?.cleaned ?? fields['a'],
              B: bParsed?.cleaned ?? fields['b'],
              C: cParsed?.cleaned ?? fields['c'],
              D: dParsed?.cleaned ?? fields['d'],
            }),
            correct_option: detectedCorrect ?? '',
            correct_option_missing: !detectedCorrect,
            explanation,
            evidence_sentence: (fields['evidence'] ?? '').trim() || null,
          },
        });
        return;
      }

      // Hybrid or Natural TOEIC block
      const inferredPart = explicitPart ?? activeExplicitPart;
      const seed: SeedMetadata = {
        part: inferredPart,
        sourceLabel: (fields['source'] ?? '').trim() || undefined,
        passageText: (fields['passage'] ?? '').trim() || null,
        audioBase: blockBase,
        audioUrl: explicitAudio ?? activeSharedAudioUrl,
        correctOption: fields['correct'] ? parseOptionalOpt(fields['correct']) : null,
        explanation: (fields['explanation'] ?? '').trim() || undefined,
        evidence: (fields['evidence'] ?? '').trim() || null,
      };

      const sourceBody = fields['q'] ? fields['q'] : block;
      const { question, detectedNumber, meta } = parseNaturalBlock(
        sourceBody,
        idx,
        defaultPart,
        opts.defaultAudioBaseUrl,
        seed
      );

      if (meta.part && (explicitPart || isPureDirectionHeader(block))) {
        activeExplicitPart = meta.part;
      }
      if (meta.audioBase) activeAudioBase = meta.audioBase;
      if (
        meta.audioUrl &&
        ((meta.part ?? activeExplicitPart) === 3 ||
          (meta.part ?? activeExplicitPart) === 4 ||
          isPureDirectionHeader(block) ||
          Boolean(dirRange))
      ) {
        activeSharedAudioUrl = resolveAudioUrl(meta.audioUrl, activeAudioBase) ?? meta.audioUrl;
        if (!activeGroupId) {
          chunkGroupCounter += 1;
          activeGroupId = `grp-${chunkIdx}-${chunkGroupCounter}-${Date.now().toString(36)}`;
        }
      }

      if (question) {
        const inRange = Boolean(
          activeGroupRange &&
            detectedNumber &&
            detectedNumber >= activeGroupRange[0] &&
            detectedNumber <= activeGroupRange[1]
        );
        if ((question.part === 3 || question.part === 4 || inRange) && question.audio_url) {
          question.group_id = activeGroupId ?? `grp-${chunkIdx}-auto`;
        } else if (question.part !== 3 && question.part !== 4 && !inRange) {
          // Clear group audio inheritance once outside a Part 3/4 or direction range unless explicit Audio:
          if (!explicitAudio) {
            question.audio_url = null;
          }
          question.group_id = null;
        }
        valid.push({ num: detectedNumber, q: question });
      } else if (!isPureDirectionHeader(block) && !fields['part'] && !fields['audio']) {
        errors.push(
          `Block #${idx + 1}: Không nhận diện được câu hỏi và các đáp án A/B/C/D.`
        );
      }
    });
  });

  // Apply bottom answer key list STRICTLY by exact question number / canonical code (never by array index when numbered)
  const mergedByNumber = new Map<number, AnswerOption>();
  const mergedByCanonical = new Map<string, AnswerOption>();
  const mergedSequential: AnswerOption[] = [];
  let hasNumberedKeys = false;
  for (const partRes of answerKeyParts) {
    if (partRes.mode === 'numbered') {
      hasNumberedKeys = true;
      partRes.byNumber.forEach((opt, qn) => mergedByNumber.set(qn, opt));
      partRes.byCanonicalCode.forEach((opt, code) => mergedByCanonical.set(code, opt));
    } else if (partRes.mode === 'sequential') {
      mergedSequential.push(...partRes.sequential);
    }
  }

  const combinedParsedKeys: ParsedAnswerKeyResult = hasNumberedKeys
    ? {
        mode: 'numbered',
        byNumber: mergedByNumber,
        byCanonicalCode: mergedByCanonical,
        sequential: [],
        entryCount: Math.max(mergedByNumber.size, mergedByCanonical.size),
      }
    : mergedSequential.length > 0
      ? {
          mode: 'sequential',
          byNumber: mergedByNumber,
          byCanonicalCode: mergedByCanonical,
          sequential: mergedSequential,
          entryCount: mergedSequential.length,
        }
      : {
          mode: 'empty',
          byNumber: mergedByNumber,
          byCanonicalCode: mergedByCanonical,
          sequential: [],
          entryCount: 0,
        };

  const missingQuestionSeeds = valid.map(({ num, q }) => ({
    source_label: q.source_label,
    question_text: num ? `${num}. ${q.question_text}` : q.question_text,
    audio_url: q.audio_url,
    part: q.part,
  }));
  const matchedKeys = matchAnswerKeysToQuestions(missingQuestionSeeds, combinedParsedKeys);

  const finalValid: DraftQuestionInput[] = valid.map(({ q }, i) => {
    if (q.correct_option_missing && matchedKeys.matchedIndices.has(i)) {
      return {
        ...q,
        correct_option: matchedKeys.matchedIndices.get(i)!,
        correct_option_missing: false,
      };
    }
    if (q.correct_option_missing) {
      errors.push(
        `Câu #${i + 1} (${q.source_label}): Thiếu đáp án đúng — vui lòng chọn A/B/C/D.`
      );
    }
    return q;
  });

  return { valid: finalValid, errors };
}

export const SAMPLE_ASSIGNMENT_TEXT = `Source: ETS 2022 – Test 3 – Q104
Part: 5
Q: Ms. Navarro will _____ the quarterly sales figures during Monday's executive briefing.
A: present
B: presentation
C: presently
D: presenting
Correct: A
Explanation: Sau trợ động từ "will" dùng động từ nguyên mẫu (present = trình bày).
---
Source: ETS 2022 – Test 3 – Q154
Part: 7
Passage: Due to scheduled server upgrades, the internal payroll portal will be offline from 10:00 P.M. Friday until 6:00 A.M. Saturday. Employees who need to submit overtime hours should complete their forms before 9:00 P.M. on Friday.
Q: By what time should employees submit overtime forms?
A: 6:00 A.M. Saturday
B: 9:00 P.M. Friday
C: 10:00 P.M. Friday
D: Noon Monday
Correct: B
Evidence: Employees who need to submit overtime hours should complete their forms before 9:00 P.M. on Friday.`;
