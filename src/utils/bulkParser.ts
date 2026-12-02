import { resolveAudioUrl } from '../services/audioUrlService';
import { AnswerOption, QuestionRecord, ToeicPart } from '../types';
import { classifyToeicQuestion } from './toeicClassifier';

export type DraftQuestionInput = Omit<QuestionRecord, 'id' | 'assignment_id' | 'order_index'>;
export type EditableQuestionDraft = DraftQuestionInput & { id?: string };

export interface ParsedBulkQuestions {
  valid: DraftQuestionInput[];
  errors: string[];
}

export interface BulkParseOptions {
  defaultPart?: ToeicPart | 'auto';
  defaultAudioBaseUrl?: string;
}

function normalizeOpt(raw: unknown, fallback: AnswerOption = 'A'): AnswerOption {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-D]/g, '');
  if (s.startsWith('A')) return 'A';
  if (s.startsWith('B')) return 'B';
  if (s.startsWith('C')) return 'C';
  if (s.startsWith('D')) return 'D';
  return fallback;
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
  answer: 'correct',
  key: 'correct',
  'đáp án': 'correct',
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

      const explicitOrFallbackPart =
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

      const part = explicitOrFallbackPart;
      valid.push({
        part,
        source_label: sourceLabel,
        passage_text: passageVal,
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
        correct_option: normalizeOpt(
          item.correct_option ?? item.correctAnswer ?? item.correct,
          'A'
        ),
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
  correctOption?: AnswerOption;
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

function parseNaturalBlock(
  block: string,
  idx: number,
  defaultPart: ToeicPart | 'auto',
  defaultAudioBaseUrl?: string,
  seed: SeedMetadata = {}
): { question: DraftQuestionInput | null; meta: SeedMetadata } {
  const rawLines = block
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  let explicitBlockPart: ToeicPart | undefined = seed.part;
  let sourceLabel = seed.sourceLabel ?? '';
  let audioUrl: string | null = seed.audioUrl ?? null;
  let audioBase = seed.audioBase ?? defaultAudioBaseUrl;
  let correctOption: AnswerOption = seed.correctOption ?? 'A';
  let explanation = seed.explanation ?? '';
  let evidence: string | null = seed.evidence ?? null;
  let passageText: string | null = seed.passageText ?? null;

  if (rawLines.length === 0) {
    return {
      question: null,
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
      /^(?:correct|answer|key|đáp án|da)\s*[:=\-]\s*\(?([A-Da-d])\)?/i
    );
    if (ansMatch) {
      correctOption = normalizeOpt(ansMatch[1], 'A');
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
      meta: { part: explicitBlockPart, audioUrl, audioBase },
    };
  }

  // Extract inline options whether on separate lines or single line:
  // Supports: "A. foo", "A) foo", "(A) foo", "(A)foo", "A: foo"
  const optRegex =
    /(?:^|\s)(?:\(([A-D])\)\s*|([A-D])[.):]\s+)([\s\S]*?)(?=(?:\s+(?:\([A-D]\)\s*|[A-D][.):]\s+))|$)/g;
  const optMap: Partial<Record<AnswerOption, string>> = {};
  let firstOptionIndex = -1;

  const qLines: string[] = [];
  let inOptions = false;
  for (const line of contentLines) {
    // Strip leading direction header line if someone pasted "Questions 32-34 refer to..." right above question 32
    if (!inOptions && qLines.length === 0 && isPureDirectionHeader(line)) {
      continue;
    }
    const lineOpt = line.match(/^\(?([A-D])\)?[.):]\s*(.+)$/);
    if (lineOpt) {
      inOptions = true;
      const letter = lineOpt[1].toUpperCase() as AnswerOption;
      const multiMatches = Array.from(line.matchAll(optRegex));
      if (multiMatches.length > 1) {
        for (const mm of multiMatches) {
          const l = (mm[1] || mm[2]).toUpperCase() as AnswerOption;
          optMap[l] = mm[3].trim();
        }
      } else {
        optMap[letter] = lineOpt[2].trim();
      }
    } else if (!inOptions) {
      qLines.push(line);
    }
  }

  // Fallback: inline options inside the same line as the question stem
  if (Object.keys(optMap).length === 0) {
    const matches = Array.from(body.matchAll(optRegex));
    if (matches.length >= 2) {
      firstOptionIndex = matches[0].index ?? -1;
      for (const m of matches) {
        const l = (m[1] || m[2]).toUpperCase() as AnswerOption;
        optMap[l] = m[3].trim();
      }
    }
  }

  let qText =
    firstOptionIndex > 0
      ? body.slice(0, firstOptionIndex).trim()
      : qLines.join('\n').trim();

  // Strip leading "Q:", "Question 32:", "Câu 32:", "32." while keeping source hint if absent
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
      correct_option: correctOption,
      explanation,
      evidence_sentence: evidence,
    },
    meta: { part: explicitBlockPart ?? part, audioUrl: resolvedAudio ?? audioUrl, audioBase },
  };
}

function splitChunkIntoBlocks(rawChunk: string): string[] {
  const byDoubleNewline = rawChunk
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const pieces = byDoubleNewline.length > 1 ? byDoubleNewline : [rawChunk];
  const out: string[] = [];

  for (const piece of pieces) {
    // Do not split Part 6/7 structured blocks with Passage: that may contain numbered lines
    if (/^(?:passage|đoạn văn)\s*:/im.test(piece) || /\n\s*(?:q|question)\s*:/i.test(piece)) {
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
  const valid: DraftQuestionInput[] = [];
  const errors: string[] = [];
  const defaultPart: ToeicPart | 'auto' = opts.defaultPart ?? 'auto';

  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { valid: [], errors: ['Chưa có nội dung câu hỏi để phân tích.'] };
  }

  // Split by explicit "---" separators first, then sub-split numbered Part 3/4/5 blocks inside each chunk
  const topChunks = normalized
    .split(/^\s*---+\s*$/m)
    .map((b) => b.trim())
    .filter(Boolean);

  let globalIdx = 0;

  topChunks.forEach((topChunk) => {
    const blocks = splitChunkIntoBlocks(topChunk);
    let activeExplicitPart: ToeicPart | undefined = undefined;
    let activeAudioBase: string | undefined = opts.defaultAudioBaseUrl;
    let activeSharedAudioUrl: string | null = null;

    blocks.forEach((block) => {
      const idx = globalIdx;
      globalIdx += 1;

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

      // Pure structured block when both Q: and explicit A:/B:/C: keys exist
      if (matchedKnownCount >= 2 && fields['q'] && (fields['a'] || fields['b'] || fields['c'])) {
        const qText = (fields['q'] ?? '').trim();
        if (!qText) {
          errors.push(`Block #${idx + 1}: Thiếu nội dung câu hỏi ("Q:").`);
          return;
        }
        const srcLabel = (fields['source'] ?? `ETS Q${idx + 1}`).trim();
        const numMatch = srcLabel.match(/(?:Q|Question|Câu)\s*(\d{1,3})/i);
        const passageVal = (fields['passage'] ?? '').trim() || null;
        const transcriptText = (fields['transcript'] ?? '').trim();

        const part: ToeicPart =
          explicitPart ??
          activeExplicitPart ??
          (defaultPart !== 'auto'
            ? defaultPart
            : classifyToeicQuestion({
                question_number: numMatch ? Number(numMatch[1]) : null,
                question_text: qText,
                passage_text: passageVal,
                transcript_text: transcriptText,
                options: {
                  A: fields['a'],
                  B: fields['b'],
                  C: fields['c'],
                  D: fields['d'],
                },
              }).part);

        const rawAudio = explicitAudio ?? (part === 3 || part === 4 ? activeSharedAudioUrl : null);
        const resolvedAudio = resolveAudioUrl(rawAudio, blockBase);
        if (resolvedAudio && (part === 3 || part === 4)) {
          activeSharedAudioUrl = resolvedAudio;
        }

        const baseExpl = (fields['explanation'] ?? '').trim();
        const explanation = transcriptText
          ? baseExpl
            ? `${baseExpl}\n[Transcript] ${transcriptText}`
            : `[Transcript] ${transcriptText}`
          : baseExpl;

        valid.push({
          part,
          source_label: srcLabel,
          passage_text: passageVal,
          audio_url: resolvedAudio,
          question_text: qText,
          options: buildOptionsForPart(part, {
            A: fields['a'],
            B: fields['b'],
            C: fields['c'],
            D: fields['d'],
          }),
          correct_option: normalizeOpt(fields['correct'], 'A'),
          explanation,
          evidence_sentence: (fields['evidence'] ?? '').trim() || null,
        });
        return;
      }

      // Hybrid or Natural TOEIC block (supports Part: 3 + Q: + (A)...(D) OR pure 32. ... (A)...(D))
      const inferredPart = explicitPart ?? activeExplicitPart;
      const seed: SeedMetadata = {
        part: inferredPart,
        sourceLabel: (fields['source'] ?? '').trim() || undefined,
        passageText: (fields['passage'] ?? '').trim() || null,
        audioBase: blockBase,
        audioUrl: explicitAudio ?? activeSharedAudioUrl,
        correctOption: fields['correct'] ? normalizeOpt(fields['correct'], 'A') : undefined,
        explanation: (fields['explanation'] ?? '').trim() || undefined,
        evidence: (fields['evidence'] ?? '').trim() || null,
      };

      const sourceBody = fields['q'] ? fields['q'] : block;
      const { question, meta } = parseNaturalBlock(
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
      if (meta.audioUrl && ((meta.part ?? activeExplicitPart) === 3 || (meta.part ?? activeExplicitPart) === 4 || isPureDirectionHeader(block))) {
        activeSharedAudioUrl = resolveAudioUrl(meta.audioUrl, activeAudioBase) ?? meta.audioUrl;
      }

      if (question) {
        valid.push(question);
      } else if (!isPureDirectionHeader(block) && !fields['part'] && !fields['audio']) {
        errors.push(
          `Block #${idx + 1}: Không nhận diện được câu hỏi và các đáp án A/B/C/D.`
        );
      }
    });
  });

  return { valid, errors };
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
