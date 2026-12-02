import { AnswerOption, ToeicPart } from '../types';

export type ToeicSection = 'LC' | 'RC';

export interface ToeicClassificationInput {
  question_number?: number | null;
  question_text?: string | null;
  passage_text?: string | null;
  transcript_text?: string | null;
  options?: Partial<Record<AnswerOption, string>>;
  group_size?: number;
  has_image?: boolean;
}

export interface ToeicClassificationResult {
  question_number_detected: number | null;
  section: ToeicSection;
  part: ToeicPart;
  sub_type: string;
  renumbered_detected: boolean;
  confidence: number;
  needs_human_review: boolean;
  reasoning: string;
}

export function partFromEtsNumber(num: number): ToeicPart | null {
  if (num >= 1 && num <= 6) return 1;
  if (num >= 7 && num <= 31) return 2;
  if (num >= 32 && num <= 70) return 3;
  if (num >= 71 && num <= 100) return 4;
  if (num >= 101 && num <= 130) return 5;
  if (num >= 131 && num <= 146) return 6;
  if (num >= 147 && num <= 200) return 7;
  return null;
}

export function extractAudioRangeNumbers(baseName: string): number[] | null {
  // Match ranges like "32-34", "32_34", "2022-T1-32-34", "p3_32_34"
  const rangeMatch = baseName.match(/(?:^|[^0-9])(\d{1,3})\s*[-_]\s*(\d{1,3})(?:$|[^0-9])/);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    if (start >= 1 && end > start && end - start <= 4 && end <= 200) {
      return Array.from({ length: end - start + 1 }, (_, i) => start + i);
    }
  }
  return null;
}

/**
 * Detects TOEIC Part (1-4) from an audio filename like "2022-T1-32-34.mp3" or "2022-T1-7.mp3".
 * Priority: explicit "part3"/"p3" tag -> question range (e.g. 32-34 -> Part 3) -> trailing question number (e.g. -7 -> Part 2).
 */
export function detectPartFromAudioFilename(filename: string): ToeicPart | null {
  const base = filename.replace(/\.[^.]+$/, '').trim();

  // 1. Explicit Part tag ("part3", "part_3", "p3", avoiding "t1"/"test1")
  const explicit = base.match(/(?:^|[^a-z0-9])(?:part[\s_-]?|p)([1-4])(?:$|[^0-9])/i);
  if (explicit) {
    return Number(explicit[1]) as ToeicPart;
  }

  // 2. Range like "32-34" or "71-73"
  const range = extractAudioRangeNumbers(base);
  if (range && range.length > 0) {
    const mapped = partFromEtsNumber(range[0]);
    if (mapped && mapped <= 4) return mapped;
  }

  // 3. Single trailing question number like "2022-T1-7" or "q15"
  const qNum =
    base.match(/(?:^|[^a-z0-9])q(\d{1,3})(?:$|[^0-9])/i) ??
    base.match(/[-_](\d{1,3})$/);
  if (qNum) {
    const n = Number(qNum[1]);
    const mapped = partFromEtsNumber(n);
    if (mapped && mapped <= 4) return mapped;
  }

  return null;
}

function hasBlankMarker(text: string): boolean {
  return /_{2,}|\(\s*\.\.\.\s*\)|\[\s*\d{1,3}\s*\]\s*_{2,}|-{3,}/.test(text);
}

function countNonEmptyOptions(options?: Partial<Record<AnswerOption, string>>): number {
  if (!options) return 0;
  return (['A', 'B', 'C', 'D'] as AnswerOption[]).filter(
    (k) => Boolean(options[k]?.trim())
  ).length;
}

function countDocumentMarkers(passage: string): number {
  const docMarkers = passage.match(/\[(?:Document|Passage)\s*\d+\]|^(?:E-?mail|Memo|Notice|Article|Letter|Text Message|Chat|Advertisement|Schedule|Invoice|Form)\b/gim);
  if (!docMarkers) return 1;
  return Math.min(3, Math.max(1, docMarkers.length));
}

export function classifyToeicQuestion(
  input: ToeicClassificationInput
): ToeicClassificationResult {
  const qText = (input.question_text ?? '').trim();
  const passage = (input.passage_text ?? '').trim();
  const transcript = (input.transcript_text ?? '').trim();
  const combinedText = `${qText}\n${passage}\n${transcript}`;
  const num = input.question_number ?? null;
  const numberPart = num ? partFromEtsNumber(num) : null;

  const optD = (input.options?.D ?? '').trim();
  const optCount = countNonEmptyOptions(input.options);
  const hasGraphicCue = /look at the graphic/i.test(qText);

  const makeResult = (
    part: ToeicPart,
    subType: string,
    confidence: number,
    reasoning: string,
    needsHumanReview = false
  ): ToeicClassificationResult => ({
    question_number_detected: num,
    section: part <= 4 ? 'LC' : 'RC',
    part,
    sub_type: subType,
    renumbered_detected: Boolean(numberPart && numberPart !== part),
    confidence,
    needs_human_review: needsHumanReview,
    reasoning,
  });

  // --------------------------------------------------------------------------
  // PRIORITY 1: STRUCTURE & CONTEXT
  // --------------------------------------------------------------------------

  // 1) Part 2: Only 3 options (A, B, C) and no D, OR "Mark your answer on your answer sheet."
  if (
    (optCount === 3 && !optD) ||
    /mark your answer on your answer sheet/i.test(qText)
  ) {
    return makeResult(
      2,
      'part2_question_response',
      0.98,
      'Chỉ có 3 phương án (A, B, C) và không có phương án (D), đúng cấu trúc Part 2.'
    );
  }

  // 2) Part 1: Image cue or 4 descriptive statements with no question stem
  const isPart1Statements =
    !qText &&
    optCount === 4 &&
    ['A', 'B', 'C', 'D'].some((k) =>
      /\b(?:is|are)\s+(?:being\s+)?\w+ing\b|\bthere\s+(?:is|are)\b|\bhas\s+been\b/i.test(
        input.options?.[k as AnswerOption] ?? ''
      )
    );
  if (input.has_image || isPart1Statements) {
    return makeResult(
      1,
      'part1_photograph',
      0.95,
      'Không có câu hỏi dẫn mà chỉ có ảnh/4 câu mô tả hành động trạng thái, khớp Part 1.'
    );
  }

  // 3) Part 3 vs Part 4 (Listening cues in question stem or transcript)
  const hasPart3SpeakerCue =
    /\b(?:the man|the woman|the speakers|the men|the women)\b/i.test(qText) ||
    /(?:^|\n)\s*(?:M-Cn|M-Au|W-Br|W-Am|Man|Woman)\s*:/i.test(transcript);

  const hasPart4SpeakerCue =
    /\b(?:the speaker|the listener|the listeners|the announcement|the broadcast|the message|the advertisement|the tour guide|the audience|the caller|the host)\b/i.test(
      qText
    );

  if (hasPart3SpeakerCue) {
    const subType = hasGraphicCue
      ? 'part3_graphic'
      : /why does the (?:man|woman) say,\s*["“]/i.test(qText)
        ? 'part3_implied_meaning'
        : 'part3_conversation';
    return makeResult(
      3,
      subType,
      0.96,
      'Câu hỏi/transcript có từ khóa hội thoại từ 2 người trở lên ("the man", "the woman", "the speakers"), khớp Part 3.'
    );
  }

  if (hasPart4SpeakerCue && !hasPart3SpeakerCue) {
    const subType = hasGraphicCue ? 'part4_graphic' : 'part4_talk';
    return makeResult(
      4,
      subType,
      0.95,
      'Câu hỏi nhắc đến 1 người nói/bài nói độc thoại ("the speaker", "the announcement", "the broadcast"), khớp Part 4.'
    );
  }

  // 4) Part 7 [1]-[4] sentence insertion vs Part 6 numbered blank sentence completion
  if (/\[\s*1\s*\].*\[\s*2\s*\].*\[\s*3\s*\].*\[\s*4\s*\]/i.test(qText) || /positions marked \[1\]/i.test(qText)) {
    const docCount = passage ? countDocumentMarkers(passage) : 1;
    const sub = docCount >= 3 ? 'part7_triple' : docCount === 2 ? 'part7_double' : 'part7_single';
    return makeResult(
      7,
      sub,
      0.97,
      'Câu hỏi yêu cầu chọn vị trí đánh dấu [1], [2], [3], [4] trong bài đọc, đặc trưng của Part 7.'
    );
  }

  // 5) Part 6: Passage contains numbered blanks (e.g. [131] _____ or 131. _____) or "Which sentence best fits blank"
  const passageHasBlanks =
    Boolean(passage) &&
    (/\[\s*\d{1,3}\s*\]\s*_{2,}|\b\d{1,3}\.\s*_{2,}|_{3,}/.test(passage) ||
      /best fits blank/i.test(qText));
  if (passageHasBlanks) {
    return makeResult(
      6,
      'part6_text_completion',
      0.96,
      'Đoạn văn có chỗ trống đánh số trực tiếp để điền từ/câu, đúng cấu trúc Part 6.'
    );
  }

  // 6) Part 5: Single standalone sentence (no passage) with 1 blank
  if (!passage && hasBlankMarker(qText)) {
    return makeResult(
      5,
      'part5_incomplete_sentence',
      0.98,
      'Câu đơn lẻ có 1 chỗ trống và 4 phương án A–D, khớp cấu trúc Part 5.'
    );
  }

  // 7) Part 7: Complete passage without blanks OR explicit reading cues
  const hasPart7Cue =
    Boolean(passage) ||
    /\b(?:the article|the e-?mail|the writer|the author|paragraph\s+\d+|line\s+\d+|the table|the price list|NOT mentioned|NOT indicated|closest in meaning)\b/i.test(
      qText
    ) ||
    /at\s+\d{1,2}:\d{2}\s*(?:A\.M\.|P\.M\.)/i.test(qText);

  if (hasPart7Cue) {
    const docCount = passage ? countDocumentMarkers(passage) : 1;
    const sub =
      numberPart === 7 && num && num >= 186
        ? 'part7_triple'
        : numberPart === 7 && num && num >= 176
          ? 'part7_double'
          : docCount >= 3
            ? 'part7_triple'
            : docCount === 2
              ? 'part7_double'
              : 'part7_single';
    return makeResult(
      7,
      sub,
      passage ? 0.96 : 0.88,
      passage
        ? 'Có văn bản hoàn chỉnh không có chỗ trống điền từ, khớp Part 7.'
        : 'Câu hỏi chứa từ khóa đọc hiểu văn bản ("article", "e-mail", "paragraph", "NOT mentioned"), khớp Part 7.'
    );
  }

  // --------------------------------------------------------------------------
  // PRIORITY 2: QUESTION NUMBER FALLBACK / AMBIGUOUS EDGE CASE
  // --------------------------------------------------------------------------
  if (numberPart) {
    const subMap: Record<ToeicPart, string> = {
      1: 'part1_photograph',
      2: 'part2_question_response',
      3: 'part3_conversation',
      4: 'part4_talk',
      5: 'part5_incomplete_sentence',
      6: 'part6_text_completion',
      7: num && num >= 186 ? 'part7_triple' : num && num >= 176 ? 'part7_double' : 'part7_single',
    };
    return {
      question_number_detected: num,
      section: numberPart <= 4 ? 'LC' : 'RC',
      part: numberPart,
      sub_type: subMap[numberPart],
      renumbered_detected: false,
      confidence: 0.85,
      needs_human_review: false,
      reasoning: `Phân loại theo dải số thứ tự chuẩn ETS (Q${num} → Part ${numberPart}).`,
    };
  }

  // Group of 3 listening-style questions without text passage
  if (input.group_size === 3 && !hasBlankMarker(combinedText)) {
    return makeResult(
      3,
      'part3_conversation',
      0.65,
      'Cụm 3 câu hỏi liên tiếp không có văn bản đọc hiểu, tạm xếp Part 3 nhưng cần giáo viên xác nhận.',
      true
    );
  }

  // Ambiguous standalone question with no number, no blank, no passage, no speaker cues
  return {
    question_number_detected: null,
    section: 'RC',
    part: 7,
    sub_type: 'part7_single',
    renumbered_detected: false,
    confidence: 0.5,
    needs_human_review: true,
    reasoning:
      'Câu hỏi đơn lẻ thiếu số thứ tự, đoạn văn và dấu hiệu người nói để phân biệt chắc chắn giữa Part 3, 4 và 7.',
  };
}
