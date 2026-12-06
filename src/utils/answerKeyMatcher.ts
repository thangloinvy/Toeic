import type { AnswerOption } from '../types';
import { extractQuestionOriginalKey } from './audioMapping';
import {
  extractCanonicalQuestionCode,
  formatCanonicalCodeLabel,
} from './questionAudioResolver';

export interface ParsedAnswerKeyResult {
  mode: 'numbered' | 'sequential' | 'empty';
  byNumber: Map<number, AnswerOption>;
  byCanonicalCode: Map<string, AnswerOption>;
  sequential: AnswerOption[];
  entryCount: number;
}

export interface KeyMatchResult {
  matchedIndices: Map<number, AnswerOption>;
  matchedCount: number;
  mode: ParsedAnswerKeyResult['mode'];
}

/**
 * Phân tích chuỗi Bảng đáp án do giáo viên dán vào.
 * Hỗ trợ:
 * - Dạng kèm mã đề / số câu: `2022-T1-Q7: B`, `Q7: B`, `Câu 7. B`, `7.B 8.C 22.C`, `1B 2C`
 * - Dạng chuỗi tuần tự thuần chữ: `B C A B...` hoặc `BCAB` (CHỈ dùng khi không có số câu)
 */
export function parseAnswerKeyString(raw: string): ParsedAnswerKeyResult {
  const clean = String(raw ?? '')
    .replace(/\u00A0/g, ' ')
    .replace(/^(?:answers?|answer\s*key|key|đáp\s*án(?:\s*đúng|\s*chuẩn)?)\s*[:：\-–—]?\s*/i, '')
    .trim();

  const byNumber = new Map<number, AnswerOption>();
  const byCanonicalCode = new Map<string, AnswerOption>();

  if (!clean) {
    return {
      mode: 'empty',
      byNumber,
      byCanonicalCode,
      sequential: [],
      entryCount: 0,
    };
  }

  // 1) Ưu tiên nhận diện mã đầy đủ kiểu `2022-T1-Q7: B`, `ETS 2022 - Test 1 - Câu 7 = B`
  const codeRe =
    /((?:ets[\s_-]*)?(?:202\d[\s_.\-/–—]+)?(?:test|t)[\s_.\-/]*0?\d{1,2}[\s_.\-/–—]+(?:q|question|câu)?[\s_.\-]*0?\d{1,3})\s*[:：.)\-=]*\s*\(?([A-D])\)?(?=\s|$|[,;|])/gi;
  let cm: RegExpExecArray | null;
  while ((cm = codeRe.exec(clean)) !== null) {
    const codeObj = extractCanonicalQuestionCode(cm[1], '', '');
    const canon = formatCanonicalCodeLabel(codeObj)?.toLowerCase();
    const opt = cm[2].toUpperCase() as AnswerOption;
    if (canon) {
      byCanonicalCode.set(canon, opt);
    }
    const qn = codeObj?.qKey ? Number(codeObj.qKey.split('-')[0]) : NaN;
    if (Number.isFinite(qn) && qn >= 1 && qn <= 200) {
      byNumber.set(qn, opt);
    }
  }

  // 2) Nhận diện các cặp số câu rõ ràng: `Q7: B`, `Câu 7. B`, `7.B`, `7) B`, `7 - B`, `7B`, `22.C`
  const numRe =
    /(?:^|[\s,;|])(?:(?:question|câu|q)\s*)?0?(\d{1,3})\s*(?:[:：.)\-=]|\s+)?\(?([A-D])\)?(?=\s|$|[,;|.)])/gi;
  let nm: RegExpExecArray | null;
  while ((nm = numRe.exec(clean)) !== null) {
    const num = Number(nm[1]);
    const opt = nm[2].toUpperCase() as AnswerOption;
    if (num >= 1 && num <= 200 && !byNumber.has(num)) {
      byNumber.set(num, opt);
    }
  }

  if (byCanonicalCode.size > 0 || byNumber.size > 0) {
    return {
      mode: 'numbered',
      byNumber,
      byCanonicalCode,
      sequential: [],
      entryCount: Math.max(byNumber.size, byCanonicalCode.size),
    };
  }

  // 3) Chuỗi chữ cái tuần tự (B C A B hoặc BCAB) khi tuyệt đối không có đánh số
  const tokens = clean
    .split(/[\s,;|/]+/)
    .map((t) => t.replace(/^\(([A-D])\)$/i, '$1').trim().toUpperCase())
    .filter(Boolean);

  const sequential: AnswerOption[] = [];
  if (tokens.length === 1 && /^[A-D]{2,}$/.test(tokens[0])) {
    for (const ch of tokens[0]) {
      sequential.push(ch as AnswerOption);
    }
  } else {
    for (const tok of tokens) {
      if (/^[A-D]$/.test(tok)) {
        sequential.push(tok as AnswerOption);
      }
    }
  }

  if (sequential.length > 0) {
    return {
      mode: 'sequential',
      byNumber,
      byCanonicalCode,
      sequential,
      entryCount: sequential.length,
    };
  }

  return {
    mode: 'empty',
    byNumber,
    byCanonicalCode,
    sequential: [],
    entryCount: 0,
  };
}

/**
 * Khớp Bảng đáp án vào danh sách câu hỏi.
 * Khi có đánh số (`1.A ... 7.B ... 22.C` hoặc `Q7: B`), BẮT BUỘC tra cứu theo đúng mã câu / số câu gốc
 * (`2022-T1-Q7` -> `7`, `22.` -> `22`), TUYỆT ĐỐI KHÔNG lấy sai theo index mảng `0, 1, 2`.
 */
export function matchAnswerKeysToQuestions(
  questions: Array<{
    source_label?: string | null;
    question_text?: string | null;
    audio_url?: string | null;
    part?: number;
  }>,
  parsed: ParsedAnswerKeyResult
): KeyMatchResult {
  const matchedIndices = new Map<number, AnswerOption>();
  if (parsed.mode === 'empty' || questions.length === 0) {
    return { matchedIndices, matchedCount: 0, mode: parsed.mode };
  }

  if (parsed.mode === 'sequential') {
    questions.forEach((q, idx) => {
      const opt = parsed.sequential[idx];
      if (!opt) return;
      if (q.part === 2 && opt === 'D') return;
      matchedIndices.set(idx, opt);
    });
    return {
      matchedIndices,
      matchedCount: matchedIndices.size,
      mode: parsed.mode,
    };
  }

  questions.forEach((q, idx) => {
    let resolved: AnswerOption | undefined;

    // 1) Khớp mã đề chuẩn hóa đầy đủ trước (VD: 2022-T1-Q7)
    const codeObj = extractCanonicalQuestionCode(
      q.source_label ?? '',
      q.question_text ?? '',
      q.audio_url ?? ''
    );
    const canonLabel = formatCanonicalCodeLabel(codeObj)?.toLowerCase();
    if (canonLabel && parsed.byCanonicalCode.has(canonLabel)) {
      resolved = parsed.byCanonicalCode.get(canonLabel);
    }

    // 2) Khớp theo số câu gốc trích xuất từ source_label / question_text (VD: 2022-T1-Q7 -> 7, Q22 -> 22)
    if (!resolved) {
      const origKey = extractQuestionOriginalKey({
        source_label: q.source_label ?? '',
        question_text: q.question_text ?? '',
      });
      if (origKey && !origKey.includes('-')) {
        const qNum = Number(origKey);
        if (Number.isFinite(qNum) && parsed.byNumber.has(qNum)) {
          resolved = parsed.byNumber.get(qNum);
        }
      } else if (!origKey && codeObj?.qKey && !codeObj.qKey.includes('-')) {
        const qNum = Number(codeObj.qKey);
        if (Number.isFinite(qNum) && parsed.byNumber.has(qNum)) {
          resolved = parsed.byNumber.get(qNum);
        }
      } else if (!origKey && !codeObj && parsed.byNumber.has(idx + 1)) {
        // Chỉ fallback idx + 1 nếu bản thân câu hỏi KHÔNG hề mang số câu gốc riêng
        resolved = parsed.byNumber.get(idx + 1);
      }
    }

    if (!resolved) return;
    if (q.part === 2 && resolved === 'D') return;
    matchedIndices.set(idx, resolved);
  });

  return {
    matchedIndices,
    matchedCount: matchedIndices.size,
    mode: parsed.mode,
  };
}

export function getMaxConsecutiveOptionRun(
  questions: Array<{ correct_option?: string | null; accepted_answers?: string[] | null }>,
  targetOpt: AnswerOption = 'A'
): number {
  let maxRun = 0;
  let curRun = 0;
  for (const q of questions) {
    if (Array.isArray(q.accepted_answers) && q.accepted_answers.length > 0) {
      curRun = 0;
      continue;
    }
    const opt = String(q.correct_option ?? '').trim().toUpperCase();
    if (opt === targetOpt) {
      curRun += 1;
      if (curRun > maxRun) maxRun = curRun;
    } else {
      curRun = 0;
    }
  }
  return maxRun;
}

export function getOptionRatio(
  questions: Array<{ correct_option?: string | null; accepted_answers?: string[] | null }>,
  targetOpt: AnswerOption = 'A'
): { count: number; total: number; ratio: number } {
  const mcq = questions.filter(
    (q) =>
      !(Array.isArray(q.accepted_answers) && q.accepted_answers.length > 0) &&
      ['A', 'B', 'C', 'D'].includes(String(q.correct_option ?? '').trim().toUpperCase())
  );
  if (mcq.length === 0) return { count: 0, total: 0, ratio: 0 };
  const count = mcq.filter(
    (q) => String(q.correct_option ?? '').trim().toUpperCase() === targetOpt
  ).length;
  return { count, total: mcq.length, ratio: count / mcq.length };
}
