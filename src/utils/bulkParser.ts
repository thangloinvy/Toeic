import { resolveAudioUrl } from '../services/audioUrlService';
import { AnswerOption, QuestionRecord, ToeicPart } from '../types';

export type DraftQuestionInput = Omit<QuestionRecord, 'id' | 'assignment_id' | 'order_index'>;

export interface ParsedBulkQuestions {
  valid: DraftQuestionInput[];
  errors: string[];
}

function normalizeOpt(raw: unknown, fallback: AnswerOption = 'A'): AnswerOption {
  const s = String(raw ?? '').trim().toUpperCase();
  if (s === 'A' || s === 'B' || s === 'C' || s === 'D') return s;
  return fallback;
}

function normalizePart(raw: unknown): ToeicPart | null {
  const n = Number(String(raw ?? '').replace(/[^0-9]/g, ''));
  if (n >= 1 && n <= 7) return n as ToeicPart;
  return null;
}

export function parseAssignmentBulkJson(rawText: string): ParsedBulkQuestions {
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
      const part = normalizePart(item.part);
      const qText = String(item.question_text ?? item.questionText ?? item.question ?? '').trim();
      if (!part) {
        errors.push(`Câu #${idx + 1}: Thiếu hoặc sai Part (1–7).`);
        return;
      }
      if (!qText) {
        errors.push(`Câu #${idx + 1}: Thiếu nội dung câu hỏi.`);
        return;
      }

      const opts = (item.options ?? {}) as Record<string, unknown>;
      valid.push({
        part,
        source_label: String(item.source_label ?? item.source ?? `ETS Q${idx + 1}`).trim(),
        passage_text: item.passage_text || item.passage ? String(item.passage_text ?? item.passage).trim() : null,
        audio_url: resolveAudioUrl(
          item.audio_url ? String(item.audio_url).trim() : null
        ),
        question_text: qText,
        options: {
          A: String(opts.A ?? item.A ?? '').trim() || 'Option A',
          B: String(opts.B ?? item.B ?? '').trim() || 'Option B',
          C: String(opts.C ?? item.C ?? '').trim() || 'Option C',
          D: String(opts.D ?? item.D ?? '').trim() || (part === 2 ? '(Part 2 không có D)' : 'Option D'),
        },
        correct_option: normalizeOpt(item.correct_option ?? item.correctAnswer ?? item.correct, 'A'),
        explanation: String(item.explanation ?? item.ruleNote ?? '').trim(),
        evidence_sentence: item.evidence_sentence || item.evidenceSentence
          ? String(item.evidence_sentence ?? item.evidenceSentence).trim()
          : null,
      });
    });
  } catch (err) {
    errors.push(err instanceof Error ? `Lỗi JSON: ${err.message}` : 'Không thể đọc JSON.');
  }

  return { valid, errors };
}

export function parseAssignmentBulkText(rawText: string): ParsedBulkQuestions {
  const valid: DraftQuestionInput[] = [];
  const errors: string[] = [];

  const blocks = rawText
    .split(/^\s*---+\s*$/m)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length === 0) {
    return { valid: [], errors: ['Chưa có nội dung để phân tích.'] };
  }

  blocks.forEach((block, idx) => {
    const lines = block.split('\n');
    const fields: Record<string, string> = {};
    let currentKey = '';

    for (const line of lines) {
      const m = line.match(/^([A-Za-zÀ-ỹ0-9_\s]+):\s*(.*)$/);
      if (m) {
        currentKey = m[1].trim().toLowerCase();
        fields[currentKey] = m[2].trim();
      } else if (currentKey) {
        fields[currentKey] = `${fields[currentKey]}\n${line}`.trim();
      }
    }

    const part = normalizePart(fields['part'] ?? fields['phần']);
    const qText = (fields['q'] ?? fields['question'] ?? fields['câu hỏi'] ?? '').trim();

    if (!part) {
      errors.push(`Block #${idx + 1}: Thiếu Part hợp lệ (1–7).`);
      return;
    }
    if (!qText) {
      errors.push(`Block #${idx + 1}: Thiếu nội dung câu hỏi ("Q:").`);
      return;
    }

    const blockBase = (fields['audiobase'] ?? fields['r2base'] ?? '').trim() || undefined;
    valid.push({
      part,
      source_label: (fields['source'] ?? fields['nguồn'] ?? `ETS Q${idx + 1}`).trim(),
      passage_text: (fields['passage'] ?? fields['đoạn văn'] ?? '').trim() || null,
      audio_url: resolveAudioUrl(fields['audio'] ?? null, blockBase),
      question_text: qText,
      options: {
        A: (fields['a'] ?? '').trim() || 'Option A',
        B: (fields['b'] ?? '').trim() || 'Option B',
        C: (fields['c'] ?? '').trim() || 'Option C',
        D: (fields['d'] ?? '').trim() || (part === 2 ? '(Part 2 không có D)' : 'Option D'),
      },
      correct_option: normalizeOpt(fields['correct'] ?? fields['đáp án'], 'A'),
      explanation: (fields['explanation'] ?? fields['rule'] ?? fields['giải thích'] ?? '').trim(),
      evidence_sentence: (fields['evidence'] ?? fields['bằng chứng'] ?? '').trim() || null,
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
Evidence: Employees who need to submit overtime hours should complete their forms before 9:00 P.M. on Friday.
Explanation: Đọc kỹ mốc hạn chót hoàn thành biểu mẫu là trước 9:00 P.M. thứ Sáu.`;
