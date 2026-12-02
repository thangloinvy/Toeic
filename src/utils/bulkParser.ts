import { resolveAudioUrl } from '../services/audioUrlService';
import { AnswerOption, QuestionRecord, ToeicPart } from '../types';

export type DraftQuestionInput = Omit<QuestionRecord, 'id' | 'assignment_id' | 'order_index'>;
export type EditableQuestionDraft = DraftQuestionInput & { id?: string };

export interface ParsedBulkQuestions {
  valid: DraftQuestionInput[];
  errors: string[];
}

export interface BulkParseOptions {
  defaultPart?: ToeicPart;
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
      const part = normalizePart(item.part) ?? opts.defaultPart ?? null;
      const qText = String(item.question_text ?? item.questionText ?? item.question ?? '').trim();
      if (!part) {
        errors.push(`Câu #${idx + 1}: Thiếu hoặc sai Part (1–7).`);
        return;
      }
      if (!qText) {
        errors.push(`Câu #${idx + 1}: Thiếu nội dung câu hỏi.`);
        return;
      }

      const rawOpts = (item.options ?? {}) as Record<string, unknown>;
      valid.push({
        part,
        source_label: String(item.source_label ?? item.source ?? `ETS Q${idx + 1}`).trim(),
        passage_text:
          item.passage_text || item.passage
            ? String(item.passage_text ?? item.passage).trim()
            : null,
        audio_url: resolveAudioUrl(
          item.audio_url ? String(item.audio_url).trim() : null,
          opts.defaultAudioBaseUrl
        ),
        question_text: qText,
        options: {
          A: String(rawOpts.A ?? item.A ?? '').trim() || 'Option A',
          B: String(rawOpts.B ?? item.B ?? '').trim() || 'Option B',
          C: String(rawOpts.C ?? item.C ?? '').trim() || 'Option C',
          D:
            String(rawOpts.D ?? item.D ?? '').trim() ||
            (part === 2 ? '(Part 2 không có D)' : 'Option D'),
        },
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

function parseNaturalBlock(
  block: string,
  idx: number,
  defaultPart: ToeicPart,
  defaultAudioBaseUrl?: string
): DraftQuestionInput | null {
  // Clean lines and extract optional metadata lines first
  const rawLines = block
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) return null;

  let part: ToeicPart = defaultPart;
  let sourceLabel = '';
  let audioUrl: string | null = null;
  let audioBase = defaultAudioBaseUrl;
  let correctOption: AnswerOption = 'A';
  let explanation = '';
  let evidence: string | null = null;
  let passageText: string | null = null;

  const contentLines: string[] = [];

  for (const line of rawLines) {
    const partMatch = line.match(/^(?:part|phần)\s*[:\-]\s*(\d)/i);
    if (partMatch) {
      const p = normalizePart(partMatch[1]);
      if (p) part = p;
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

  const body = contentLines.join('\n');

  // Extract inline options whether on separate lines or single line:
  // Supports: "A. foo", "A) foo", "(A) foo", "A: foo"
  const optRegex = /(?:^|\s)\(?([A-D])\)?[.):]\s+([\s\S]*?)(?=(?:\s+\(?[A-D]\)?[.):]\s+)|$)/g;
  const optMap: Partial<Record<AnswerOption, string>> = {};
  let firstOptionIndex = -1;

  // Try line-by-line options first (most reliable for multiline text)
  const qLines: string[] = [];
  let inOptions = false;
  for (const line of contentLines) {
    const lineOpt = line.match(/^\(?([A-D])\)?[.):]\s*(.+)$/);
    if (lineOpt) {
      inOptions = true;
      const letter = lineOpt[1].toUpperCase() as AnswerOption;
      // Check if multiple options are on this same line: "(A) foo (B) bar"
      const multiMatches = Array.from(line.matchAll(optRegex));
      if (multiMatches.length > 1) {
        for (const mm of multiMatches) {
          optMap[mm[1].toUpperCase() as AnswerOption] = mm[2].trim();
        }
      } else {
        optMap[letter] = lineOpt[2].trim();
      }
    } else if (!inOptions) {
      qLines.push(line);
    }
  }

  // Fallback: inline options inside a single line with question
  if (Object.keys(optMap).length === 0) {
    const matches = Array.from(body.matchAll(optRegex));
    if (matches.length >= 2) {
      firstOptionIndex = matches[0].index ?? -1;
      for (const m of matches) {
        optMap[m[1].toUpperCase() as AnswerOption] = m[2].trim();
      }
    }
  }

  let qText =
    firstOptionIndex > 0
      ? body.slice(0, firstOptionIndex).trim()
      : qLines.join('\n').trim();

  // Strip leading "Q:", "Question 1:", "Câu 1:", "101." while extracting source hint if absent
  const numPrefix = qText.match(/^(?:q|question|câu)\s*(\d+)\s*[:.]\s*([\s\S]+)$/i) ??
    qText.match(/^(\d{1,3})\.\s+([\s\S]+)$/);
  if (numPrefix) {
    if (!sourceLabel) sourceLabel = `Q${numPrefix[1]}`;
    qText = numPrefix[2].trim();
  } else {
    qText = qText.replace(/^(?:q|question|câu hỏi)\s*:\s*/i, '').trim();
  }

  if (!qText && Object.keys(optMap).length === 0) {
    return null;
  }

  const finalQ = qText || `Câu hỏi #${idx + 1}`;
  return {
    part,
    source_label: sourceLabel || `ETS Q${idx + 1}`,
    passage_text: passageText,
    audio_url: resolveAudioUrl(audioUrl, audioBase),
    question_text: finalQ,
    options: {
      A: optMap.A || 'Option A',
      B: optMap.B || 'Option B',
      C: optMap.C || 'Option C',
      D: optMap.D || (part === 2 ? '(Part 2 không có D)' : 'Option D'),
    },
    correct_option: correctOption,
    explanation,
    evidence_sentence: evidence,
  };
}

export function parseAssignmentBulkText(
  rawText: string,
  opts: BulkParseOptions = {}
): ParsedBulkQuestions {
  const valid: DraftQuestionInput[] = [];
  const errors: string[] = [];
  const defaultPart: ToeicPart = opts.defaultPart ?? 5;

  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { valid: [], errors: ['Chưa có nội dung câu hỏi để phân tích.'] };
  }

  // Split by explicit "---" separators first; if none, split by double blank lines or numbered questions
  let blocks = normalized
    .split(/^\s*---+\s*$/m)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length === 1 && !normalized.includes('---')) {
    const byDoubleNewline = normalized
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);

    if (byDoubleNewline.length > 1) {
      // Only split by double-newline if multiple blocks contain question/option markers
      const looksLikeMultiQ = byDoubleNewline.filter((b) =>
        /(?:^|\n)\s*(?:q:|question|câu|\d{1,3}\.|[A-D][.):]\s|\([A-D]\))/i.test(b)
      ).length;
      if (looksLikeMultiQ > 1) {
        blocks = byDoubleNewline;
      }
    } else {
      // Split by numbered questions like "\n101. " or "\nQ101:"
      const byNumbered = normalized
        .split(/\n(?=(?:\d{1,3}\.\s+|(?:Question|Câu)\s+\d+\s*[:.]))/i)
        .map((b) => b.trim())
        .filter(Boolean);
      if (byNumbered.length > 1) {
        blocks = byNumbered;
      }
    }
  }

  blocks.forEach((block, idx) => {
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

    // If block uses structured keys (Q: / A: / B: ...)
    if (matchedKnownCount >= 2 && (fields['q'] || fields['a'])) {
      const part = normalizePart(fields['part']) ?? defaultPart;
      const qText = (fields['q'] ?? '').trim();
      if (!qText) {
        errors.push(`Block #${idx + 1}: Thiếu nội dung câu hỏi ("Q:").`);
        return;
      }
      const blockBase = (fields['audiobase'] ?? '').trim() || opts.defaultAudioBaseUrl;
      valid.push({
        part,
        source_label: (fields['source'] ?? `ETS Q${idx + 1}`).trim(),
        passage_text: (fields['passage'] ?? '').trim() || null,
        audio_url: resolveAudioUrl(fields['audio'] ?? null, blockBase),
        question_text: qText,
        options: {
          A: (fields['a'] ?? '').trim() || 'Option A',
          B: (fields['b'] ?? '').trim() || 'Option B',
          C: (fields['c'] ?? '').trim() || 'Option C',
          D:
            (fields['d'] ?? '').trim() ||
            (part === 2 ? '(Part 2 không có D)' : 'Option D'),
        },
        correct_option: normalizeOpt(fields['correct'], 'A'),
        explanation: (fields['explanation'] ?? '').trim(),
        evidence_sentence: (fields['evidence'] ?? '').trim() || null,
      });
      return;
    }

    // Fallback: Natural TOEIC test text (e.g. "101. ... (A) ... (B) ... Answer: B")
    const natural = parseNaturalBlock(block, idx, defaultPart, opts.defaultAudioBaseUrl);
    if (natural) {
      valid.push(natural);
    } else {
      errors.push(
        `Block #${idx + 1}: Không nhận diện được câu hỏi và các đáp án A/B/C/D.`
      );
    }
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
Evidence: Employees who need to submit overtime hours should complete their forms before 9:00 P.M. on Friday.
Explanation: Đọc kỹ mốc hạn chót hoàn thành biểu mẫu là trước 9:00 P.M. thứ Sáu.`;
