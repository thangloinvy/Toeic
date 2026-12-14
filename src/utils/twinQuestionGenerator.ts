import {
  ERROR_TAXONOMY,
  getTagLabel,
  getTagShortLabel,
  isKnownErrorTagId,
} from '../constants/errorTaxonomy';
import type {
  AssignmentRecord,
  AssignmentTrack,
  ErrorBankRecord,
  ErrorTagId,
  StudentRecord,
  ToeicPart,
} from '../types';
import {
  parseAssignmentBulkJson,
  parseAssignmentBulkText,
  type DraftQuestionInput,
} from './bulkParser';

const DEFAULT_TAG_BY_PART: Record<ToeicPart, ErrorTagId> = {
  1: 'p1_passive_being_confusion',
  2: 'p2_indirect_response',
  3: 'p34_paraphrase_miss',
  4: 'p34_paraphrase_miss',
  5: 'p56_word_form',
  6: 'p56_word_form',
  7: 'p7_scanning_miss',
};

export function resolveTwinTargetSkillTag(
  sourceErrors: readonly ErrorBankRecord[],
  explicitTag?: string | null,
  fallbackPart: ToeicPart = 5
): ErrorTagId {
  const cleanExplicit = String(explicitTag ?? '').trim();
  if (
    cleanExplicit &&
    !cleanExplicit.startsWith('beh_') &&
    isKnownErrorTagId(cleanExplicit)
  ) {
    return cleanExplicit;
  }

  for (const eb of sourceErrors) {
    const candidates = [
      eb.primary_tag,
      ...(eb.error_tags ?? []),
      ...(eb.auto_tags ?? []),
    ];
    for (const raw of candidates) {
      const clean = String(raw ?? '').trim();
      if (clean && !clean.startsWith('beh_') && isKnownErrorTagId(clean)) {
        return clean;
      }
    }
  }

  const effectivePart = sourceErrors[0]?.part ?? fallbackPart;
  return DEFAULT_TAG_BY_PART[effectivePart] ?? 'p56_word_form';
}

export interface BuildTwinPromptInput {
  sourceErrors: readonly ErrorBankRecord[];
  skillTag?: string | null;
  part?: ToeicPart;
  twinCount?: 2 | 3;
  studentName?: string;
}

/**
 * Sinh Prompt chuẩn xác 1-Click để giáo viên dán vào Gemini / ChatGPT / Claude
 * tạo 2–3 câu hỏi Song sinh MỚI 100% (unseen) giữ nguyên bẫy ngữ pháp/từ loại & skill_tag mục tiêu.
 */
export function buildTwinQuestionPrompt(input: BuildTwinPromptInput): string {
  const part: ToeicPart = input.part ?? input.sourceErrors[0]?.part ?? 5;
  const resolvedTag = resolveTwinTargetSkillTag(
    input.sourceErrors,
    input.skillTag,
    part
  );
  const tagMeta = ERROR_TAXONOMY[resolvedTag];
  const twinCount: 2 | 3 = input.twinCount === 2 ? 2 : 3;

  const sampleBlocks = input.sourceErrors
    .slice(0, 2)
    .map((eb, idx) => {
      const opts = (['A', 'B', 'C', 'D'] as const)
        .filter((k) => Boolean((eb.options?.[k] ?? '').trim()))
        .map((k) => `(${k}) ${eb.options[k]}`)
        .join('\n');
      const lines: string[] = [
        `--- CÂU MẪU GỐC #${idx + 1} (${eb.source_label || `Part ${eb.part}`}) ---`,
      ];
      if (eb.passage_text?.trim()) {
        lines.push(`Đoạn văn gốc: ${eb.passage_text.trim().slice(0, 500)}`);
      }
      if (eb.audio_script?.trim()) {
        lines.push(`Transcript gốc: ${eb.audio_script.trim().slice(0, 450)}`);
      }
      lines.push(`Câu hỏi: ${eb.question_text}`);
      if (opts) lines.push(opts);
      lines.push(
        `Đáp án đúng: ${eb.correct_option || '—'} | Học sinh chọn nhầm: ${
          eb.last_selected_option ?? eb.selected_option ?? '—'
        }`
      );
      if (eb.explanation?.trim()) {
        lines.push(`Lời giải / Bẫy: ${eb.explanation.trim()}`);
      } else if (eb.auto_tag_reason?.trim()) {
        lines.push(`Phân tích bẫy: ${eb.auto_tag_reason.trim()}`);
      }
      return lines.join('\n');
    })
    .join('\n\n');

  const formatNote = [
    `Part: ${part}`,
    `SkillTag: ${resolvedTag}`,
    `Source: TWIN | Part ${part} | ${tagMeta?.label ?? resolvedTag}`,
    part >= 6 ? `Passage: [Đoạn văn ngắn hoàn toàn mới nếu là Part 6/7]` : '',
    `Q1. [Câu hỏi tiếng Anh MỚI 100% khác ngữ cảnh hoàn toàn so với câu gốc]`,
    part <= 4
      ? `Script: [Lời thoại tiếng Anh MỚI chuẩn ETS Part ${part}]`
      : '',
    `(A) [Phương án A]`,
    `(B) [Phương án B]`,
    `(C) [Phương án C]`,
    part !== 2 ? `(D) [Phương án D]` : '',
    `Đáp án: B`,
    `Giải thích: [Giải thích tiếng Việt chỉ rõ quy tắc & vì sao 3 đáp án nhiễu còn lại gài cùng bẫy ${resolvedTag}]`,
  ]
    .filter(Boolean)
    .join('\n');

  return [
    `Bạn là chuyên gia khảo thí TOEIC chuẩn ETS. Hãy tạo cho tôi ĐÚNG ${twinCount} câu hỏi "SONG SINH" MỚI HOÀN TOÀN cho Part ${part}${
      input.studentName ? ` (kiểm chứng Transfer Mastery cho học viên ${input.studentName})` : ''
    }.`,
    ``,
    `MỤC TIÊU BẮT BUỘC:`,
    `- Nhãn kỹ năng mục tiêu (skill_tag): ${resolvedTag} — ${tagMeta?.label ?? resolvedTag}${
      tagMeta?.hint ? ` (${tagMeta.hint})` : ''
    }.`,
    `- Thay đổi 100% chủ đề, ngữ cảnh, tên riêng, con số và từ vựng bề mặt so với câu gốc để học sinh KHÔNG thể học vẹt.`,
    `- Giữ nguyên y hệt cấu trúc bẫy ngữ pháp / từ loại / suy luận của câu gốc và gài bẫy tương đương ở các phương án nhiễu.`,
    `- Phân bổ đáp án đúng tự nhiên (tránh để toàn bộ là đáp án A).`,
    ``,
    sampleBlocks,
    ``,
    `ĐỊNH DẠNG ĐẦU RA BẮT BUỘC (chỉ trả đúng cấu trúc văn bản dưới đây để hệ thống parse tự động trong 1 chạm, ngăn cách các câu bằng 1 dòng trống):`,
    formatNote,
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

export interface ParsedTwinQuestionsResult {
  valid: DraftQuestionInput[];
  errors: string[];
  warnings: string[];
}

function stripPromptWrapperNoise(raw: string): string {
  let cleaned = String(raw ?? '')
    .replace(/\r\n/g, '\n')
    .trim();

  // Unwrap markdown code fences if user pasted ```text ... ``` or ```json ... ```
  cleaned = cleaned
    .replace(/^```(?:json|text|txt|markdown)?\s*\n?/i, '')
    .replace(/\n?```\s*$/i, '')
    .trim();

  if (cleaned.startsWith('[') || cleaned.startsWith('{')) {
    return cleaned;
  }

  // Strip custom metadata lines (`SkillTag: ...`) and horizontal rules (`---`) that would create empty blocks
  const lines = cleaned.split('\n');
  const outLines: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^(?:skill\s*tag|tag|target[_\s]*tag)\s*[:\-]/i.test(trimmed)) {
      continue;
    }
    if (/^[-=*]{3,}$/.test(trimmed)) {
      outLines.push('');
      continue;
    }
    outLines.push(line);
  }
  return outLines.join('\n').trim();
}

function normalizeStemTokens(text: string): Set<string> {
  const words = String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  return new Set(words);
}

function stemJaccardSimilarity(a: string, b: string): number {
  const setA = normalizeStemTokens(a);
  const setB = normalizeStemTokens(b);
  if (setA.size < 4 || setB.size < 4) return 0;
  let inter = 0;
  for (const tok of setA) {
    if (setB.has(tok)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Parse kết quả AI dán vào (tự động nhận cả Text lẫn JSON), gắn cứng `target_tags: [targetSkillTag]`,
 * kiểm tra khóa đáp án bắt buộc và cảnh báo nếu câu sinh ra quá giống câu gốc.
 */
export function parseTwinQuestionsInput(
  rawText: string,
  options: {
    targetSkillTag: ErrorTagId;
    defaultPart: ToeicPart;
    sourceErrors?: readonly ErrorBankRecord[];
  }
): ParsedTwinQuestionsResult {
  const cleaned = stripPromptWrapperNoise(rawText);
  if (!cleaned) {
    return { valid: [], errors: [], warnings: [] };
  }

  const baseParsed =
    cleaned.startsWith('[') || cleaned.startsWith('{')
      ? parseAssignmentBulkJson(cleaned, { defaultPart: options.defaultPart })
      : parseAssignmentBulkText(cleaned, { defaultPart: options.defaultPart });

  const errors = [...baseParsed.errors];
  const warnings: string[] = [];
  const valid: DraftQuestionInput[] = [];
  const tagShort = getTagShortLabel(options.targetSkillTag);
  const sourceStems = (options.sourceErrors ?? [])
    .map((e) => e.question_text)
    .filter(Boolean);

  baseParsed.valid.forEach((q, idx) => {
    if (q.correct_option_missing || !q.correct_option) {
      return;
    }

    const requiredKeys: Array<'A' | 'B' | 'C' | 'D'> =
      q.part === 2 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
    const hasMissingOption = requiredKeys.some((k) => {
      const val = (q.options?.[k] ?? '').trim();
      return !val || val === `Option ${k}`;
    });
    if (hasMissingOption) {
      errors.push(
        `Câu Song sinh #${idx + 1}: Thiếu nội dung phương án (${requiredKeys.join('/')}).`
      );
      return;
    }

    const enriched: DraftQuestionInput = {
      ...q,
      part: q.part || options.defaultPart,
      skill_section: (q.part || options.defaultPart) <= 4 ? 'listening' : 'reading',
      target_tags: [options.targetSkillTag],
      source_label:
        q.source_label && !/^ETS Q\d+$/i.test(q.source_label.trim())
          ? q.source_label
          : `TWIN · P${q.part || options.defaultPart} · ${tagShort} #${idx + 1}`,
    };

    for (const srcStem of sourceStems) {
      if (stemJaccardSimilarity(enriched.question_text, srcStem) >= 0.72) {
        warnings.push(
          `Câu #${idx + 1} có độ trùng lặp từ vựng cao với câu gốc — nên đổi ngữ cảnh khác để chuẩn Unseen Tầng 3.`
        );
        break;
      }
    }

    valid.push(enriched);
  });

  if (valid.length >= 3) {
    const first = valid[0].correct_option;
    if (first && valid.every((q) => q.correct_option === first)) {
      warnings.push(
        `Tất cả ${valid.length} câu đều có đáp án đúng là (${first}) — cân nhắc trộn thứ tự đáp án trước khi giao.`
      );
    }
  }

  return { valid, errors, warnings };
}

function makeTwinAssignmentCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `TWIN-${suffix}`;
}

/**
 * Tạo payload Phiếu Kiểm chứng Tầng 3: BẮT BUỘC `type = 'mini_test'`
 * (để `submit_student_exam` đánh dấu `is_unseen = true`) và gắn `target_tags = [targetSkillTag]`.
 */
export function buildTwinVerificationAssignmentPayload(params: {
  student: StudentRecord;
  targetSkillTag: ErrorTagId;
  part: ToeicPart;
  track?: AssignmentTrack | null;
  questions: readonly DraftQuestionInput[];
  customTitle?: string;
  dueAt?: string | null;
}): {
  assignment: Omit<AssignmentRecord, 'id' | 'created_at'>;
  questions: DraftQuestionInput[];
} {
  const cleanTitle =
    params.customTitle?.trim() ||
    `Phiếu Kiểm chứng Tầng 3 · ${getTagLabel(params.targetSkillTag)} · ${params.student.name}`;
  const timeLimitMinutes =
    params.part === 5
      ? Math.max(3, params.questions.length)
      : Math.max(5, params.questions.length * 2);

  return {
    assignment: {
      code: makeTwinAssignmentCode(),
      title: cleanTitle,
      type: 'mini_test',
      status: 'published',
      track: params.track ?? params.student.active_tracks?.[0] ?? 'toeic',
      module_type: 'standard_exam',
      target_class_ids: [],
      assigned_student_ids: [params.student.id],
      student_id: params.student.id,
      due_at: params.dueAt ?? null,
      time_limit_minutes: timeLimitMinutes,
      show_result_immediately: true,
    },
    questions: params.questions.map((q) => ({
      ...q,
      skill_section: q.part <= 4 ? 'listening' : 'reading',
      target_tags: Array.from(
        new Set([...(q.target_tags ?? []), params.targetSkillTag])
      ),
    })),
  };
}
