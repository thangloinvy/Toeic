import { resolveAudioUrl } from '../services/audioUrlService';
import { AnswerOption, ToeicPart } from '../types';
import { DraftQuestionInput, BulkParseOptions } from './bulkParser';
import {
  matchAnswerKeysToQuestions,
  parseAnswerKeyString,
  type ParsedAnswerKeyResult,
} from './answerKeyMatcher';
import {
  DetectedBulkFormat,
  cleanOcrMarkdown,
  detectInputFormat,
  safeParseLooseJson,
} from './bulkInputNormalizer';
import {
  isPlaceholderOptionText,
  splitPipeTeacherNote,
} from './listeningScriptParser';

export interface SmartToeicParseResult {
  format: DetectedBulkFormat;
  questions: DraftQuestionInput[];
  warnings: string[];
  errors: string[];
}

function inferToeicPartFromNumber(num: number | null): ToeicPart | null {
  if (!num || num < 1) return null;
  if (num <= 6) return 1;
  if (num <= 31) return 2;
  if (num <= 70) return 3;
  if (num <= 100) return 4;
  if (num <= 130) return 5;
  if (num <= 146) return 6;
  if (num <= 200) return 7;
  return null;
}

function parseAnswerLetter(raw: unknown): AnswerOption | null {
  const s = String(raw ?? '').trim().toUpperCase();
  if (!s) return null;
  const direct = s.match(/^\(?([A-D])\)?(?:[.):\s]|$)/);
  if (direct) return direct[1] as AnswerOption;
  const labeled = s.match(/(?:ANSWER|KEY|CORRECT|ĐÁP ÁN)\s*[:=\-]?\s*\(?([A-D])\)?/i);
  if (labeled) return labeled[1].toUpperCase() as AnswerOption;
  return null;
}

function normalizePartNum(raw: unknown): ToeicPart | null {
  const n = Number(String(raw ?? '').replace(/[^0-9]/g, ''));
  if (n >= 1 && n <= 7) return n as ToeicPart;
  return null;
}

function cleanOptionMarker(raw: string): { text: string; isMarkedCorrect: boolean } {
  let text = raw.trim();
  let marked = false;
  if (/^\*+/.test(text) || /\*+$/.test(text) || /^__(.+)__$/.test(text)) {
    marked = true;
  }
  text = text
    .replace(/^\*{1,2}\s*/, '')
    .replace(/\s*\*{1,2}$/, '')
    .replace(/^__\s*/, '')
    .replace(/\s*__$/, '')
    .trim();
  return { text, isMarkedCorrect: marked };
}

function parseToeicLooseJson(
  raw: string,
  opts: BulkParseOptions = {}
): SmartToeicParseResult {
  const parsed = safeParseLooseJson<unknown>(raw);
  if (!parsed.ok) {
    return {
      format: 'json',
      questions: [],
      warnings: [],
      errors: [parsed.error],
    };
  }

  const warnings = [...parsed.warnings];
  const errors: string[] = [];
  const root = parsed.data;
  const arr = Array.isArray(root)
    ? root
    : root && typeof root === 'object' && Array.isArray((root as Record<string, unknown>).questions)
      ? ((root as Record<string, unknown>).questions as unknown[])
      : null;

  if (!arr) {
    return {
      format: 'json',
      questions: [],
      warnings,
      errors: ['JSON phải là mảng câu hỏi [...] hoặc object có trường "questions".'],
    };
  }

  const questions: DraftQuestionInput[] = [];
  arr.forEach((rawItem, idx) => {
    if (!rawItem || typeof rawItem !== 'object') return;
    const item = rawItem as Record<string, unknown>;
    const sourceLabel = String(item.source_label ?? item.source ?? `Q${idx + 1}`).trim();
    const numMatch = sourceLabel.match(/(?:Q|Question|Câu)\s*(\d{1,3})/i);
    const num = numMatch ? Number(numMatch[1]) : null;
    const part: ToeicPart =
      normalizePartNum(item.part) ??
      (opts.defaultPart && opts.defaultPart !== 'auto'
        ? opts.defaultPart
        : inferToeicPartFromNumber(num) ?? 5);

    const rawOpts = (item.options ?? {}) as Record<string, unknown>;
    const optA = String(rawOpts.A ?? item.A ?? '').trim();
    const optB = String(rawOpts.B ?? item.B ?? '').trim();
    const optC = String(rawOpts.C ?? item.C ?? '').trim();
    const optD = part === 2 ? '' : String(rawOpts.D ?? item.D ?? '').trim();

    const qText = String(item.question_text ?? item.questionText ?? item.question ?? '').trim();
    const audioScript =
      item.audio_script || item.audioScript || item.transcript || item.script
        ? String(item.audio_script ?? item.audioScript ?? item.transcript ?? item.script).trim()
        : null;
    const passageText =
      item.passage_text || item.passage
        ? String(item.passage_text ?? item.passage).trim()
        : null;

    if (!qText && !audioScript && part > 2) {
      errors.push(`Câu #${idx + 1}: Thiếu nội dung câu hỏi.`);
      return;
    }

    const correctOpt = parseAnswerLetter(
      item.correct_option ?? item.correctAnswer ?? item.correct ?? item.answer
    );
    if (!correctOpt) {
      warnings.push(`Câu #${idx + 1} (${sourceLabel}): Chưa có đáp án đúng — vui lòng chọn A/B/C/D.`);
    }

    questions.push({
      part,
      group_id: typeof item.group_id === 'string' && item.group_id.trim() ? item.group_id.trim() : null,
      source_label: sourceLabel,
      passage_text: passageText,
      audio_script: audioScript,
      audio_url: resolveAudioUrl(
        item.audio_url ? String(item.audio_url).trim() : null,
        opts.defaultAudioBaseUrl
      ),
      question_text: qText || (part === 2 ? `Question ${num ?? idx + 1}` : `Part ${part} Question`),
      options: {
        A: optA || (part === 2 ? '(A)' : 'Option A'),
        B: optB || (part === 2 ? '(B)' : 'Option B'),
        C: optC || (part === 2 ? '(C)' : 'Option C'),
        D: part === 2 ? '' : optD || 'Option D',
      },
      correct_option: correctOpt ?? '',
      correct_option_missing: !correctOpt,
      explanation: String(item.explanation ?? item.ruleNote ?? '').trim(),
      evidence_sentence:
        item.evidence_sentence || item.evidenceSentence
          ? String(item.evidence_sentence ?? item.evidenceSentence).trim()
          : null,
    });
  });

  return { format: 'json', questions, warnings, errors };
}

/**
 * Tách các phương án (A)/(B)/(C)/(D), [A], A., A), A: viết trên cùng 1 dòng hoặc nhiều dòng,
 * đồng thời tách phần ghi chú sau dấu "|" khỏi nội dung tiếng Anh.
 */
function extractInlineOptions(line: string): Array<{
  letter: AnswerOption;
  text: string;
  teacherNote: string;
  isMarkedCorrect: boolean;
}> {
  const matches: Array<{
    letter: AnswerOption;
    isMarkedPrefix: boolean;
    matchStart: number;
    end: number;
  }> = [];
  const re =
    /(^|[\s\n])(?:[-•*]\s*)?(\*{1,2})?(?:\(([A-D])\)|\[([A-D])\]|([A-D])\s*([.):]))(\*{1,2})?(?=\s|$|[A-Za-z0-9"'“])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const leadLen = m[1] ? m[1].length : 0;
    const matchStart = m.index + leadLen;
    const letter = (m[3] || m[4] || m[5]).toUpperCase() as AnswerOption;
    const end = re.lastIndex;
    const afterChar = line[end] ?? '';
    if (m[5]) {
      const hasSpaceAfter = !afterChar || /\s/.test(afterChar);
      const isLineStart = m.index === 0;
      if (!hasSpaceAfter && !(m[6] === ':' && isLineStart)) {
        continue;
      }
    }
    matches.push({
      letter,
      isMarkedPrefix: Boolean(m[2] || m[7]),
      matchStart,
      end,
    });
  }
  if (matches.length === 0) return [];
  return matches.map((cur, idx) => {
    const nextStart = idx + 1 < matches.length ? matches[idx + 1].matchStart : line.length;
    const rawBody = line.slice(cur.end, nextStart).trim();
    const cleaned = cleanOptionMarker(rawBody);
    const { englishText, teacherNote } = splitPipeTeacherNote(cleaned.text);
    return {
      letter: cur.letter,
      text: englishText,
      teacherNote,
      isMarkedCorrect: cur.isMarkedPrefix || cleaned.isMarkedCorrect,
    };
  });
}

function parseToeicMarkdownText(
  raw: string,
  opts: BulkParseOptions = {}
): SmartToeicParseResult {
  const cleaned = cleanOcrMarkdown(raw);
  const warnings: string[] = [];
  const errors: string[] = [];
  if (!cleaned) {
    return {
      format: 'markdown_text',
      questions: [],
      warnings,
      errors: ['Nội dung trống.'],
    };
  }

  const lines = cleaned.split('\n');
  const questions: DraftQuestionInput[] = [];

  let activePartHeader: ToeicPart | null =
    opts.defaultPart && opts.defaultPart !== 'auto' ? opts.defaultPart : null;
  let activeGroupId: string | null = null;
  let activeGroupRange: [number, number] | null = null;
  let activeGroupKind: 'passage' | 'script' | null = null;
  let activeGroupBuffer: string[] = [];
  let collectingSharedBlock = false;

  interface DraftAccum {
    num: number | null;
    part: ToeicPart;
    source_label: string;
    group_id: string | null;
    passage_text: string | null;
    audio_script: string | null;
    audio_url: string | null;
    question_text: string;
    options: Partial<Record<AnswerOption, string>>;
    correct_option: AnswerOption | null;
    explanation: string;
    evidence_sentence: string | null;
    activeField: 'question' | 'script' | 'explanation' | 'evidence' | null;
  }

  let currentQ: DraftAccum | null = null;
  const standaloneAnswerKeyBlocks: string[] = [];
  let collectingStandaloneKeys = false;

  const finalizeCurrentQ = () => {
    if (!currentQ) return;
    const part = currentQ.part;
    const hasContent =
      currentQ.question_text.trim().length > 0 ||
      Boolean(currentQ.audio_script?.trim()) ||
      Object.keys(currentQ.options).length >= 2;
    if (!hasContent) {
      currentQ = null;
      return;
    }

    let resolvedAudioScript = currentQ.audio_script?.trim() || null;
    if (part === 2 && !resolvedAudioScript) {
      const hasRealOpt = (['A', 'B', 'C'] as const).some(
        (k) => !isPlaceholderOptionText(currentQ?.options[k])
      );
      if (hasRealOpt) {
        const stemLine = currentQ.question_text.trim();
        const optLines = (['A', 'B', 'C'] as const)
          .map((k) => {
            const val = currentQ?.options[k]?.trim();
            return val && !isPlaceholderOptionText(val) ? `(${k}) ${val}` : '';
          })
          .filter(Boolean);
        resolvedAudioScript = [stemLine, ...optLines].filter(Boolean).join('\n') || null;
      }
    }

    questions.push({
      part,
      group_id: currentQ.group_id,
      source_label: currentQ.source_label,
      passage_text: currentQ.passage_text,
      audio_script: resolvedAudioScript,
      audio_url: resolveAudioUrl(currentQ.audio_url, opts.defaultAudioBaseUrl),
      question_text:
        currentQ.question_text.trim() ||
        (part === 2 ? `Question ${currentQ.num ?? questions.length + 1}` : `Part ${part} Question`),
      options: {
        A: currentQ.options.A?.trim() || (part === 2 ? '(A)' : 'Option A'),
        B: currentQ.options.B?.trim() || (part === 2 ? '(B)' : 'Option B'),
        C: currentQ.options.C?.trim() || (part === 2 ? '(C)' : 'Option C'),
        D: part === 2 ? '' : currentQ.options.D?.trim() || 'Option D',
      },
      correct_option: currentQ.correct_option ?? '',
      correct_option_missing: !currentQ.correct_option,
      explanation: currentQ.explanation.trim(),
      evidence_sentence: currentQ.evidence_sentence?.trim() || null,
    });
    currentQ = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line || /^-{3,}$/.test(line)) {
      collectingStandaloneKeys = false;
      if (collectingSharedBlock && activeGroupBuffer.length > 0) {
        activeGroupBuffer.push('');
      }
      continue;
    }

    // Detect standalone Answer Key sections (e.g. "Đáp án:\n7. B\n22. C" or "Answers: 1.A 7.B")
    const looksLikeStandaloneKeyHeader =
      /^(?:\*\*)?(?:answers?|answer\s*key|key|đáp\s*án(?:\s*đúng|\s*chuẩn)?)(?:\*\*)?\s*[:：\-]?/i.test(
        line
      ) && !/\([A-D]\)/i.test(line);
    if (looksLikeStandaloneKeyHeader) {
      const restAfterHeader = line
        .replace(/^(?:\*\*)?(?:answers?|answer\s*key|key|đáp\s*án(?:\s*đúng|\s*chuẩn)?)(?:\*\*)?\s*[:：\-]?\s*/i, '')
        .trim();
      const singlePairOnly =
        currentQ &&
        !restAfterHeader.match(/\d{1,3}\s*[:.)\-=]?\s*\(?[A-D]\)?/i) &&
        parseAnswerLetter(restAfterHeader);
      if (singlePairOnly && !collectingStandaloneKeys && currentQ) {
        currentQ.correct_option = singlePairOnly;
        currentQ.activeField = null;
        continue;
      }
      finalizeCurrentQ();
      collectingSharedBlock = false;
      collectingStandaloneKeys = true;
      if (restAfterHeader) standaloneAnswerKeyBlocks.push(restAfterHeader);
      continue;
    }

    if (
      collectingStandaloneKeys &&
      /(?:^|\s)(?:(?:question|câu|q)?\s*0?\d{1,3}\s*[:.)\-=]?\s*\(?[A-D]\)?|[A-D](?:\s+[A-D])+)\s*$/i.test(
        line
      )
    ) {
      standaloneAnswerKeyBlocks.push(line);
      continue;
    } else if (collectingStandaloneKeys) {
      collectingStandaloneKeys = false;
    }

    // 1. Part heading: "## Part 2", "PART 5", "### Part 7 - Reading"
    const partHead = line.match(/^(?:#{1,3}\s+)?\*?\*?PART\s+([1-7])\b/i);
    if (partHead) {
      finalizeCurrentQ();
      activePartHeader = Number(partHead[1]) as ToeicPart;
      collectingSharedBlock = false;
      activeGroupId = null;
      activeGroupRange = null;
      activeGroupBuffer = [];
      continue;
    }

    // 2. Shared Passage / Script directive:
    // "Questions 147–148 refer to the following email." / "Questions 32-34 refer to the following conversation."
    // OR "[PASSAGE]" / "[SCRIPT]"
    const refMatch = line.match(
      /^(?:#{1,3}\s+)?\*?\*?Questions?\s+(\d{1,3})\s*[-–—]\s*(\d{1,3})\s+refer\s+to\s+the\s+following\s+(.+)$/i
    );
    if (refMatch) {
      finalizeCurrentQ();
      const startN = Number(refMatch[1]);
      const endN = Number(refMatch[2]);
      const descLower = refMatch[3].toLowerCase();
      activeGroupRange = [startN, endN];
      activeGroupId = `import-grp-${startN}-${endN}`;
      const inferredPart = inferToeicPartFromNumber(startN) ?? activePartHeader ?? 7;
      activeGroupKind =
        inferredPart <= 4 || /conversation|talk|announcement|broadcast|recording|message/.test(descLower)
          ? 'script'
          : 'passage';
      activeGroupBuffer = [];
      collectingSharedBlock = true;
      continue;
    }

    const explicitBlockTag = line.match(/^\[?(PASSAGE|SCRIPT)\]?\s*:?\s*(.*)$/i);
    if (explicitBlockTag && !currentQ) {
      const kind = explicitBlockTag[1].toUpperCase() === 'SCRIPT' ? 'script' : 'passage';
      activeGroupKind = kind;
      activeGroupId = `import-grp-${Date.now().toString(36)}-${i}`;
      activeGroupRange = null;
      activeGroupBuffer = explicitBlockTag[2].trim() ? [explicitBlockTag[2].trim()] : [];
      collectingSharedBlock = true;
      continue;
    }

    // 3. Question start: "101. ...", "Q101. ...", "Question 7: ...", "7. ..."
    const qStartMatch = line.match(
      /^(?:#{1,3}\s+)?(?:\*\*)?(?:(?:Question|Câu)\s+(\d{1,3})|Q(\d{1,3})|(\d{1,3}))(?:\*\*)?\s*[.):\-]\s*(.*)$/i
    );
    if (qStartMatch) {
      const num = Number(qStartMatch[1] || qStartMatch[2] || qStartMatch[3]);
      const rest = (qStartMatch[4] ?? '').trim();

      // If we were collecting a shared passage/script, stop collecting now
      if (collectingSharedBlock) {
        collectingSharedBlock = false;
      }

      finalizeCurrentQ();

      const inRange =
        Boolean(activeGroupRange && num >= activeGroupRange[0] && num <= activeGroupRange[1]);
      const inferredPart =
        inferToeicPartFromNumber(num) ??
        activePartHeader ??
        (activeGroupKind === 'passage' ? 7 : activeGroupKind === 'script' ? 3 : 5);

      const useSharedGroup =
        Boolean(activeGroupId) &&
        (inRange || (!activeGroupRange && (inferredPart === 3 || inferredPart === 4 || inferredPart === 6 || inferredPart === 7)));
      const sharedText = useSharedGroup ? activeGroupBuffer.join('\n').trim() || null : null;

      currentQ = {
        num,
        part: inferredPart,
        source_label: `Q${num}`,
        group_id: useSharedGroup ? activeGroupId : null,
        passage_text: useSharedGroup && activeGroupKind === 'passage' ? sharedText : null,
        audio_script: useSharedGroup && activeGroupKind === 'script' ? sharedText : null,
        audio_url: null,
        question_text: '',
        options: {},
        correct_option: null,
        explanation: '',
        evidence_sentence: null,
        activeField: 'question',
      };

      // Check if options are inline on the same line after question text
      const inlineAtQuestion = extractInlineOptions(rest);
      const firstOptIdx = rest.search(
        /(?:^|\s)(?:[-•*]\s*)?(?:\*{1,2})?(?:\([A-D]\)|\[[A-D]\]|[A-D]\s*[.):])/i
      );
      if (firstOptIdx >= 0 && inlineAtQuestion.length >= 2) {
        currentQ.question_text = rest.slice(0, firstOptIdx).trim();
        if (currentQ.part === 2) {
          currentQ.audio_script = [currentQ.audio_script, rest].filter(Boolean).join('\n');
        }
        for (const o of inlineAtQuestion) {
          currentQ.options[o.letter] = o.text;
          if (o.teacherNote) {
            currentQ.explanation = [
              currentQ.explanation,
              `(${o.letter}) ${o.teacherNote}`,
            ]
              .filter(Boolean)
              .join('\n');
          }
          if (o.isMarkedCorrect) currentQ.correct_option = o.letter;
        }
      } else {
        currentQ.question_text = rest;
      }
      continue;
    }

    // If still collecting shared passage / script before the first question in range
    if (collectingSharedBlock) {
      activeGroupBuffer.push(rawLine.trimEnd());
      continue;
    }

    if (!currentQ) {
      // Unlabeled passage/script lines before any question
      if (!activeGroupId) {
        activeGroupId = `import-grp-auto-${i}`;
        activeGroupKind = activePartHeader && activePartHeader <= 4 ? 'script' : 'passage';
        activeGroupBuffer = [];
      }
      activeGroupBuffer.push(rawLine.trimEnd());
      collectingSharedBlock = true;
      continue;
    }

    // 4. Metadata fields inside currentQ: Script / Answer / Explanation / Evidence / Audio
    const scriptField = line.match(/^(?:\*\*)?(?:Audio\s*)?(?:Script|Transcript)(?:\*\*)?\s*:\s*(.*)$/i);
    if (scriptField) {
      currentQ.audio_script = [currentQ.audio_script, scriptField[1].trim()].filter(Boolean).join('\n');
      currentQ.activeField = 'script';
      continue;
    }

    const ansField = line.match(/^(?:\*\*)?(?:Answer|Key|Correct|Đáp án)(?:\*\*)?\s*:\s*(.+)$/i);
    if (ansField) {
      const letter = parseAnswerLetter(ansField[1]);
      if (letter) currentQ.correct_option = letter;
      currentQ.activeField = null;
      continue;
    }

    const expField = line.match(/^(?:\*\*)?(?:Explanation|Giải thích|Note)(?:\*\*)?\s*:\s*(.*)$/i);
    if (expField) {
      currentQ.explanation = [currentQ.explanation, expField[1].trim()].filter(Boolean).join('\n');
      currentQ.activeField = 'explanation';
      continue;
    }

    const eviField = line.match(/^(?:\*\*)?(?:Evidence|Bằng chứng)(?:\*\*)?\s*:\s*(.*)$/i);
    if (eviField) {
      currentQ.evidence_sentence = [currentQ.evidence_sentence, eviField[1].trim()].filter(Boolean).join(' ');
      currentQ.activeField = 'evidence';
      continue;
    }

    const audioField = line.match(/^(?:\*\*)?Audio(?:\s*URL)?(?:\*\*)?\s*:\s*(.+)$/i);
    if (audioField) {
      currentQ.audio_url = audioField[1].trim();
      currentQ.activeField = null;
      continue;
    }

    // 5. Option lines: "(A) ...", "A. ...", "*B. ...", "(A) ... (B) ... (C) ..."
    // Note: if we are currently inside Script: of Part 2, keep "(A) ... (B) ... (C) ..." inside audio_script AND also populate options if empty!
    const inlineOpts = extractInlineOptions(line);
    if (inlineOpts.length > 0 && currentQ.activeField !== 'explanation') {
      if (currentQ.activeField === 'script') {
        currentQ.audio_script = [currentQ.audio_script, line].filter(Boolean).join('\n');
        if (currentQ.part <= 2) {
          for (const o of inlineOpts) {
            if (!currentQ.options[o.letter] || isPlaceholderOptionText(currentQ.options[o.letter])) {
              currentQ.options[o.letter] = o.text;
            }
            if (o.teacherNote) {
              currentQ.explanation = [
                currentQ.explanation,
                `(${o.letter}) ${o.teacherNote}`,
              ]
                .filter(Boolean)
                .join('\n');
            }
            if (o.isMarkedCorrect) currentQ.correct_option = o.letter;
          }
        }
      } else {
        for (const o of inlineOpts) {
          currentQ.options[o.letter] = o.text;
          if (o.teacherNote) {
            currentQ.explanation = [
              currentQ.explanation,
              `(${o.letter}) ${o.teacherNote}`,
            ]
              .filter(Boolean)
              .join('\n');
          }
          if (o.isMarkedCorrect) currentQ.correct_option = o.letter;
        }
        currentQ.activeField = null;
      }
      continue;
    }

    // 6. Continuation line for active field
    if (currentQ.activeField === 'script') {
      currentQ.audio_script = [currentQ.audio_script, line].filter(Boolean).join('\n');
    } else if (currentQ.activeField === 'explanation') {
      currentQ.explanation = [currentQ.explanation, line].filter(Boolean).join('\n');
    } else if (currentQ.activeField === 'evidence') {
      currentQ.evidence_sentence = [currentQ.evidence_sentence, line].filter(Boolean).join(' ');
    } else if (currentQ.activeField === 'question') {
      currentQ.question_text = [currentQ.question_text, line].filter(Boolean).join(' ');
    }
  }

  finalizeCurrentQ();

  if (standaloneAnswerKeyBlocks.length > 0 && questions.length > 0) {
    const parsedKeys: ParsedAnswerKeyResult = parseAnswerKeyString(
      standaloneAnswerKeyBlocks.join('\n')
    );
    const matched = matchAnswerKeysToQuestions(questions, parsedKeys);
    matched.matchedIndices.forEach((opt, qIdx) => {
      if (questions[qIdx]?.correct_option_missing) {
        questions[qIdx] = {
          ...questions[qIdx],
          correct_option: opt,
          correct_option_missing: false,
        };
      }
    });
  }

  for (const q of questions) {
    if (q.correct_option_missing) {
      warnings.push(
        `Câu ${q.source_label}: Chưa có đáp án đúng — vui lòng chọn A/B/C/D trong màn hình Xem trước.`
      );
    }
  }

  if (questions.length === 0 && errors.length === 0) {
    errors.push(
      'Không tách được câu hỏi TOEIC nào. Vui lòng đánh số câu (VD: 101. ... hoặc Q7. ...) kèm các phương án (A)/(B)/(C)/(D).'
    );
  }

  return { format: 'markdown_text', questions, warnings, errors };
}

/**
 * Entry point thống nhất cho Smart Bulk Import phân hệ TOEIC (tự nhận diện JSON hay Text/Markdown).
 */
export function parseToeicBulkSmart(
  rawInput: string,
  opts: BulkParseOptions = {}
): SmartToeicParseResult {
  const format = detectInputFormat(rawInput);
  if (format === 'json') {
    return parseToeicLooseJson(rawInput, opts);
  }
  return parseToeicMarkdownText(rawInput, opts);
}

export const SAMPLE_TOEIC_MARKDOWN = `## Part 2
7. Why was this afternoon's meeting canceled?
Script: Q: Why was this afternoon's meeting canceled?
(A) Room 206.
(B) Because the manager is out of the office.
(C) At two o'clock.
Answer: B
Explanation: Câu hỏi Why hỏi lý do — đáp án (B) trả lời trực tiếp bằng "Because...".

## Part 5
101. Ms. Navarro will _____ the quarterly sales figures during Monday's briefing.
(A) *present*
(B) presentation
(C) presently
(D) presenting
Explanation: Sau trợ động từ "will" dùng động từ nguyên mẫu (present).

## Part 7
Questions 147-148 refer to the following email.
To: All Staff
From: IT Support
Subject: Scheduled Server Upgrade
Due to scheduled server upgrades, the payroll portal will be offline from 10:00 P.M. Friday until 6:00 A.M. Saturday. Employees who need to submit overtime hours should complete their forms before 9:00 P.M. on Friday.

147. What is the purpose of the email?
(A) To announce a new payroll system
(B) *To inform staff about temporary portal maintenance*
(C) To request overtime approval
(D) To reschedule a Friday meeting
Evidence: Due to scheduled server upgrades, the payroll portal will be offline from 10:00 P.M. Friday until 6:00 A.M. Saturday.

148. By what time should employees submit overtime forms?
(A) 6:00 A.M. Saturday
(B) *9:00 P.M. Friday*
(C) 10:00 P.M. Friday
(D) Noon Monday
Evidence: Employees who need to submit overtime hours should complete their forms before 9:00 P.M. on Friday.`;

export const SAMPLE_TOEIC_JSON = JSON.stringify(
  [
    {
      part: 5,
      source_label: 'ETS 2022 T1 Q101',
      question_text: 'The marketing team will _____ the new campaign next week.',
      options: { A: 'launch', B: 'launched', C: 'launching', D: 'launcher' },
      correct_option: 'A',
      explanation: 'Sau "will" dùng động từ nguyên mẫu (launch).',
    },
  ],
  null,
  2
);
