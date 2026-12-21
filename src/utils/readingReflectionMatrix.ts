export type ReflectionMatrixCode =
  | 'completed'
  | 'find_evidence'
  | 'review_reasoning'
  | 'retry_both';

export type ReflectionMatrixTone = 'success' | 'pending' | 'error';

export interface ReflectionMatrixOutcome {
  code: ReflectionMatrixCode;
  answerCorrect: boolean;
  evidenceCorrect: boolean;
  headline: string;
  guidance: string;
  tone: ReflectionMatrixTone;
  answerBadge: 'Đáp án: Đúng' | 'Đáp án: Sai';
  evidenceBadge: 'Bằng chứng: Đúng' | 'Bằng chứng: Sai';
}

/**
 * Standard 2×2 Answer × Evidence reflection matrix (Figma BP07 Reflect, node 61:1776).
 * Keeps answer correctness and evidence correctness independent so a single UI action
 * never conflates both steps.
 */
export function resolveReflectionMatrix(
  answerCorrect: boolean,
  evidenceCorrect: boolean
): ReflectionMatrixOutcome {
  const answerBadge = answerCorrect ? 'Đáp án: Đúng' : 'Đáp án: Sai';
  const evidenceBadge = evidenceCorrect ? 'Bằng chứng: Đúng' : 'Bằng chứng: Sai';

  if (answerCorrect && evidenceCorrect) {
    return {
      code: 'completed',
      answerCorrect: true,
      evidenceCorrect: true,
      headline: 'Hoàn thành',
      guidance: 'Em đã sửa đúng cả đáp án và trích dẫn bằng chứng chính xác.',
      tone: 'success',
      answerBadge,
      evidenceBadge,
    };
  }

  if (answerCorrect && !evidenceCorrect) {
    return {
      code: 'find_evidence',
      answerCorrect: true,
      evidenceCorrect: false,
      headline: 'Tìm lại bằng chứng',
      guidance:
        'Đáp án đã đúng, nhưng đoạn bằng chứng chưa khớp trực tiếp với bài đọc. Hãy chọn lại câu chứng minh.',
      tone: 'pending',
      answerBadge,
      evidenceBadge,
    };
  }

  if (!answerCorrect && evidenceCorrect) {
    return {
      code: 'review_reasoning',
      answerCorrect: false,
      evidenceCorrect: true,
      headline: 'Xem lại cách suy luận',
      guidance:
        'Em đã tìm đúng chỗ trong bài, nhưng lựa chọn đáp án chưa khớp với chi tiết đó. Hãy đọc lại và chọn đáp án khác.',
      tone: 'pending',
      answerBadge,
      evidenceBadge,
    };
  }

  return {
    code: 'retry_both',
    answerCorrect: false,
    evidenceCorrect: false,
    headline: 'Thử lại cả hai bước',
    guidance:
      'Cả đáp án và bằng chứng đều chưa chính xác. Hãy đọc lại đoạn văn liên quan rồi thử sửa từng bước nhé.',
    tone: 'error',
    answerBadge,
    evidenceBadge,
  };
}
