import type {
  MultiSelectPayload,
  MultiSelectRemediationItemSubmission,
  MultiSelectRemediationKind,
  MultiSelectRemediationState,
  ReadingActivityRecord,
  ReadingStudentActivityAnswer,
} from '../types/reading';
import {
  resolveReflectionMatrix,
  type ReflectionMatrixOutcome,
} from './readingReflectionMatrix';

export const REMEDIATION_MIN_CHARS = 15;
export const REMEDIATION_MAX_EVIDENCE_CHARS = 250;
export const REMEDIATION_MIN_WORDS = 3;

const BASIC_ENGLISH_STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'that',
  'with',
  'this',
  'from',
  'they',
  'their',
  'there',
  'were',
  'was',
  'are',
  'had',
  'has',
  'have',
  'been',
  'when',
  'where',
  'who',
  'which',
  'what',
  'into',
  'onto',
  'about',
  'more',
  'than',
  'her',
  'his',
  'she',
  'him',
  'but',
  'not',
]);

export interface MultiSelectRemediationTask {
  itemId: string;
  itemIndex: number;
  text: string;
  kind: MultiSelectRemediationKind;
  correction?: string;
  evidence?: string;
  keywords?: string[];
}

export interface RemediationInputValidation {
  valid: boolean;
  charCount: number;
  wordCount: number;
  message?: string;
}

export interface EvidenceCheckResult {
  passed: boolean;
  feedback: string;
  matchedPassage: boolean;
  matchedSample: boolean;
}

export interface CorrectionCheckResult {
  passed: boolean;
  feedback: string;
  matchedKeywordsCount: number;
  requiredKeywordsCount: number;
}

export interface RemediationItemEvaluationResult {
  passed: boolean;
  feedback: string;
  correctionResult?: CorrectionCheckResult;
  evidenceResult: EvidenceCheckResult;
  matrix: ReflectionMatrixOutcome;
}

export function isMultiSelectRemediationState(
  val: unknown
): val is MultiSelectRemediationState {
  return (
    Boolean(val) &&
    typeof val === 'object' &&
    !Array.isArray(val) &&
    'items' in (val as Record<string, unknown>) &&
    typeof (val as Record<string, unknown>).items === 'object'
  );
}

/**
 * Chuẩn hóa văn bản: chuyển thường, quy đổi nháy cong -> nháy thẳng,
 * bỏ dấu câu thừa và gom khoảng trắng liên tiếp.
 */
export function normalizeRemediationText(text: string): string {
  return String(text ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F\u1E00-\u1EFF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTokens(text: string, minLen = 1): string[] {
  const norm = normalizeRemediationText(text);
  if (!norm) return [];
  return norm.split(' ').filter((w) => w.length >= minLen);
}

function extractContentWords(text: string): string[] {
  return extractTokens(text, 3).filter((w) => !BASIC_ENGLISH_STOPWORDS.has(w));
}

export function validateRemediationInput(
  text: string,
  options?: { maxChars?: number }
): RemediationInputValidation {
  const trimmed = String(text ?? '').trim();
  const charCount = trimmed.length;
  const wordCount = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;

  if (!trimmed) {
    return {
      valid: false,
      charCount,
      wordCount,
      message: 'Vui lòng nhập đầy đủ nội dung (không để trống).',
    };
  }
  if (charCount < REMEDIATION_MIN_CHARS) {
    return {
      valid: false,
      charCount,
      wordCount,
      message: `Nội dung quá ngắn (${charCount}/${REMEDIATION_MIN_CHARS} ký tự). Hãy viết đầy đủ ý hoặc câu trích dẫn nhé.`,
    };
  }
  if (typeof options?.maxChars === 'number' && charCount > options.maxChars) {
    return {
      valid: false,
      charCount,
      wordCount,
      message: `Bằng chứng quá dài (${charCount}/${options.maxChars} ký tự). Hãy chỉ trích dẫn 1–2 câu chứng minh, không chép cả đoạn dài!`,
    };
  }
  if (wordCount < REMEDIATION_MIN_WORDS) {
    return {
      valid: false,
      charCount,
      wordCount,
      message: `Cần ít nhất ${REMEDIATION_MIN_WORDS} từ hoàn chỉnh (hiện tại ${wordCount} từ).`,
    };
  }
  return { valid: true, charCount, wordCount };
}

/**
 * Tách danh sách thẻ lỗi cần sửa lại từ một bài Multi-Select đã chấm:
 * - "wrong_extra": học sinh đã tick nhưng không thuộc đáp án đúng ("Thừa").
 * - "missed_correct": thuộc đáp án đúng nhưng học sinh bỏ sót ("Đáp án đúng"),
 *   trừ khi payload.require_missed_evidence === false.
 */
export function getMultiSelectRemediationTasks(
  activity: ReadingActivityRecord,
  studentAnswer: ReadingStudentActivityAnswer
): {
  tasks: MultiSelectRemediationTask[];
  wrongExtraCount: number;
  missedCorrectCount: number;
  needsRemediation: boolean;
} {
  if (
    activity.activity_type !== 'multi_select' ||
    activity.grading_mode !== 'auto' ||
    !Array.isArray(activity.answer_key) ||
    activity.answer_key.length === 0
  ) {
    return {
      tasks: [],
      wrongExtraCount: 0,
      missedCorrectCount: 0,
      needsRemediation: false,
    };
  }

  const payload = activity.payload as MultiSelectPayload;
  const items = payload?.items ?? [];
  const requireMissed = payload?.require_missed_evidence !== false;

  const pickedSet = new Set(
    Array.isArray(studentAnswer) ? studentAnswer.map((v) => String(v)) : []
  );
  const keySet = new Set(activity.answer_key.map((v) => String(v)));

  const tasks: MultiSelectRemediationTask[] = [];
  let wrongExtraCount = 0;
  let missedCorrectCount = 0;

  items.forEach((item, idx) => {
    const picked = pickedSet.has(item.id);
    const isCorrect = keySet.has(item.id);

    if (picked && !isCorrect) {
      wrongExtraCount += 1;
      tasks.push({
        itemId: item.id,
        itemIndex: idx + 1,
        text: item.text,
        kind: 'wrong_extra',
        correction: item.correction,
        evidence: item.evidence,
        keywords: item.keywords,
      });
    } else if (!picked && isCorrect && requireMissed) {
      missedCorrectCount += 1;
      tasks.push({
        itemId: item.id,
        itemIndex: idx + 1,
        text: item.text,
        kind: 'missed_correct',
        correction: item.correction,
        evidence: item.evidence,
        keywords: item.keywords,
      });
    }
  });

  return {
    tasks,
    wrongExtraCount,
    missedCorrectCount,
    needsRemediation: tasks.length > 0,
  };
}

/**
 * Kiểm tra đoạn trích dẫn bằng chứng:
 * 1. Đạt độ dài tối thiểu (>= 15 ký tự, >= 3 từ).
 * 2. Nếu có `passage`: bắt buộc tồn tại trong bài đọc (chuẩn hóa, hoặc >= 70% token
 *    nằm trong cùng một câu / cửa sổ câu của bài đọc).
 * 3. Nếu có `sampleEvidence`: kiểm tra khớp trực tiếp hoặc trùng >= 50% từ khóa nội dung.
 */
export function checkEvidenceMatch(
  studentEvidence: string,
  options: { passage?: string; sampleEvidence?: string }
): EvidenceCheckResult {
  const validation = validateRemediationInput(studentEvidence, {
    maxChars: REMEDIATION_MAX_EVIDENCE_CHARS,
  });
  if (!validation.valid) {
    return {
      passed: false,
      feedback: validation.message ?? 'Đoạn bằng chứng chưa hợp lệ.',
      matchedPassage: false,
      matchedSample: false,
    };
  }

  const normEvidence = normalizeRemediationText(studentEvidence);
  const studentTokens = extractTokens(studentEvidence, 2);
  const studentContent = extractContentWords(studentEvidence);

  let matchedPassage = true;
  if (options.passage && options.passage.trim()) {
    const normPassage = normalizeRemediationText(options.passage);
    if (normPassage.includes(normEvidence)) {
      matchedPassage = true;
    } else {
      // Thử đối chiếu theo từng câu / cụm câu trong bài đọc để chịu lỗi gõ thiếu 1-2 từ
      const sentences = String(options.passage)
        .split(/(?<=[.!?])\s+|\n+/)
        .map((s) => normalizeRemediationText(s))
        .filter(Boolean);

      const checkWindow = (windowText: string): boolean => {
        if (!windowText) return false;
        const winSet = new Set(windowText.split(' '));
        const pool = studentContent.length > 0 ? studentContent : studentTokens;
        if (pool.length === 0) return false;
        const hits = pool.filter((t) => winSet.has(t)).length;
        return hits / pool.length >= 0.7;
      };

      matchedPassage = sentences.some((s, i) => {
        if (checkWindow(s)) return true;
        if (i + 1 < sentences.length && checkWindow(`${s} ${sentences[i + 1]}`)) {
          return true;
        }
        return false;
      });

      if (!matchedPassage) {
        return {
          passed: false,
          feedback:
            'Đoạn trích dẫn chưa khớp với nội dung bài đọc. Em hãy chọn hoặc chép chính xác câu từ bài đọc nhé.',
          matchedPassage: false,
          matchedSample: false,
        };
      }
    }
  }

  let matchedSample = true;
  if (options.sampleEvidence && options.sampleEvidence.trim()) {
    const normSample = normalizeRemediationText(options.sampleEvidence);
    const sampleContent = extractContentWords(options.sampleEvidence);

    if (
      normSample.includes(normEvidence) ||
      normEvidence.includes(normSample)
    ) {
      matchedSample = true;
    } else if (sampleContent.length > 0 && studentContent.length > 0) {
      const sampleSet = new Set(sampleContent);
      const studentSet = new Set(studentContent);
      let overlap = 0;
      for (const w of sampleSet) {
        if (studentSet.has(w)) overlap += 1;
      }
      const ratio = overlap / Math.max(1, Math.min(sampleSet.size, 6));
      matchedSample = ratio >= 0.45 && overlap >= 2;
      if (!matchedSample) {
        return {
          passed: false,
          feedback:
            'Đoạn trích này có trong bài nhưng chưa chứng minh đúng ý câu đang xét. Hãy tìm câu chứa thông tin trực tiếp về câu này nhé!',
          matchedPassage,
          matchedSample: false,
        };
      }
    }
  }

  return {
    passed: true,
    feedback: 'Bằng chứng hợp lệ và khớp với bài đọc!',
    matchedPassage,
    matchedSample,
  };
}

/**
 * Kiểm tra phần sửa thông tin cho đúng (áp dụng cho lỗi "Thừa"):
 * 1. Đạt độ dài tối thiểu (>= 15 ký tự, >= 3 từ).
 * 2. Không cho chép nguyên văn lại câu sai gốc.
 * 3. Nếu có `keywords`: yêu cầu khớp tối thiểu ceil(60% * số keywords).
 */
export function checkCorrectionMatch(
  studentCorrection: string,
  options: {
    originalWrongText: string;
    sampleCorrection?: string;
    keywords?: string[];
  }
): CorrectionCheckResult {
  const cleanKeywords = (options.keywords ?? [])
    .map((k) => normalizeRemediationText(k))
    .filter(Boolean);
  const requiredKeywordsCount =
    cleanKeywords.length > 0
      ? Math.min(cleanKeywords.length, Math.max(1, Math.ceil(cleanKeywords.length * 0.6)))
      : 0;

  const validation = validateRemediationInput(studentCorrection);
  if (!validation.valid) {
    return {
      passed: false,
      feedback: validation.message ?? 'Phần sửa thông tin chưa hợp lệ.',
      matchedKeywordsCount: 0,
      requiredKeywordsCount,
    };
  }

  const normStudent = normalizeRemediationText(studentCorrection);
  const normOriginal = normalizeRemediationText(options.originalWrongText);

  if (normStudent === normOriginal) {
    return {
      passed: false,
      feedback:
        'Em đang chép nguyên lại câu sai. Hãy sửa thông tin cho đúng với nội dung bài đọc nhé!',
      matchedKeywordsCount: 0,
      requiredKeywordsCount,
    };
  }

  if (cleanKeywords.length > 0) {
    const tokenSet = new Set(normStudent.split(' '));
    const matchedKeywordsCount = cleanKeywords.filter(
      (kw) => normStudent.includes(kw) || tokenSet.has(kw)
    ).length;

    if (matchedKeywordsCount < requiredKeywordsCount) {
      return {
        passed: false,
        feedback: `Phần sửa thông tin chưa nêu đủ ý cốt lõi (${matchedKeywordsCount}/${requiredKeywordsCount} từ khóa trọng tâm). Hãy đọc kỹ lại chi tiết trong bài nhé!`,
        matchedKeywordsCount,
        requiredKeywordsCount,
      };
    }

    return {
      passed: true,
      feedback: 'Phần sửa thông tin chính xác!',
      matchedKeywordsCount,
      requiredKeywordsCount,
    };
  }

  return {
    passed: true,
    feedback: options.sampleCorrection
      ? 'Đã ghi nhận bài sửa — hãy đối chiếu với đáp án mẫu bên dưới.'
      : 'Đã ghi nhận bài sửa và lưu gửi giáo viên xem xét.',
    matchedKeywordsCount: 0,
    requiredKeywordsCount: 0,
  };
}

export function evaluateMultiSelectRemediationItem(
  task: MultiSelectRemediationTask,
  draft: { correctionText?: string; evidenceText: string },
  passage?: string
): RemediationItemEvaluationResult {
  const evidenceResult = checkEvidenceMatch(draft.evidenceText, {
    passage,
    sampleEvidence: task.evidence,
  });

  if (task.kind === 'wrong_extra') {
    const correctionResult = checkCorrectionMatch(draft.correctionText ?? '', {
      originalWrongText: task.text,
      sampleCorrection: task.correction,
      keywords: task.keywords,
    });

    const matrix = resolveReflectionMatrix(
      correctionResult.passed,
      evidenceResult.passed
    );
    const passed = correctionResult.passed && evidenceResult.passed;
    const feedback = passed
      ? `${matrix.headline} — Đã khắc phục xong câu này!`
      : !correctionResult.passed
        ? `${matrix.headline} — ${correctionResult.feedback}`
        : `${matrix.headline} — ${evidenceResult.feedback}`;

    return {
      passed,
      feedback,
      correctionResult,
      evidenceResult,
      matrix,
    };
  }

  const matrix = resolveReflectionMatrix(true, evidenceResult.passed);
  return {
    passed: evidenceResult.passed,
    feedback: evidenceResult.passed
      ? `${matrix.headline} — Đã tìm đúng bằng chứng chứng minh nhận định!`
      : `${matrix.headline} — ${evidenceResult.feedback}`,
    evidenceResult,
    matrix,
  };
}

export function computeMultiSelectRemediationProgress(
  tasks: readonly MultiSelectRemediationTask[],
  state?: MultiSelectRemediationState | null
): {
  passedCount: number;
  totalCount: number;
  allPassed: boolean;
} {
  const totalCount = tasks.length;
  if (totalCount === 0) {
    return { passedCount: 0, totalCount: 0, allPassed: true };
  }
  const itemsMap: Record<string, MultiSelectRemediationItemSubmission> =
    state?.items ?? {};
  let passedCount = 0;
  for (const t of tasks) {
    if (itemsMap[t.itemId]?.passed) {
      passedCount += 1;
    }
  }
  return {
    passedCount,
    totalCount,
    allPassed: passedCount >= totalCount,
  };
}

/**
 * Ẩn các trường đáp án remediation (`correction`, `evidence`, `keywords`) trước khi HS nộp bài.
 */
export function maskMultiSelectPayloadForPreSubmit(
  payload: MultiSelectPayload
): MultiSelectPayload {
  return {
    ...payload,
    items: (payload.items ?? []).map((item) => ({
      id: item.id,
      text: item.text,
    })),
  };
}
