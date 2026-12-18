export type ParaphrasePurposeMode = 'receptive_decode' | 'productive_upgrade';

export type TransformationType =
  | 'synonym'
  | 'word_form_structure'
  | 'general_specific'
  | 'antonym_negation'
  | 'indirect_implication'
  | 'collocation_upgrade';

export interface ParaphraseMapping {
  id: string;
  teacher_id?: string | null;
  track: 'toeic' | 'ielts' | 'all';
  purpose_mode: ParaphrasePurposeMode;
  transformation_type: TransformationType;
  topic_tag: string;
  concept_group?: string | null;
  source_phrase: string;
  target_phrase: string;
  source_context_sentence?: string | null;
  target_context_sentence?: string | null;
  alignment_pairs?: Array<{ slot: number; source: string; target: string }>;
  grammar_frame_note?: string | null;
  register_note?: string | null;
  distractor_trap_note?: string | null;
  distractor_phrases?: string[];
  accepted_alternatives?: string[];
  source_module: string;
  source_question_id?: string | null;
  source_exam_ref?: string | null;
  created_at: string;
}

export interface AlignedSegment {
  text: string;
  slot: number | null; // 1..4 dùng để tô màu tương ứng giữa Cột 1 và Cột 2
}

const TOKEN_REGEX = /\[(\d+):\s*([^\]]+)\]/g;

/** Gỡ bỏ cú pháp [1: ...] để lấy câu văn thuần khiết */
export function stripAlignmentMarkers(text?: string | null): string {
  if (!text) return '';
  return text.replace(TOKEN_REGEX, '$2').replace(/\s+/g, ' ').trim();
}

/**
 * Tách câu thành các mảnh văn bản kèm mã slot màu [1: ...], [2: ...].
 * Nếu giáo viên không đánh dấu [1: ...], tự động tô sáng fallbackPhrase làm slot 1.
 */
export function parseAlignedSentence(
  rawSentence?: string | null,
  fallbackPhrase?: string | null
): AlignedSegment[] {
  const base = rawSentence?.trim() || fallbackPhrase?.trim() || '';
  if (!base) return [];

  const markers = new RegExp(TOKEN_REGEX.source, 'g');
  if (base.match(TOKEN_REGEX)) {
    const segments: AlignedSegment[] = [];
    let lastIdx = 0;
    let match: RegExpExecArray | null;
    while ((match = markers.exec(base)) !== null) {
      if (match.index > lastIdx) {
        segments.push({ text: base.slice(lastIdx, match.index), slot: null });
      }
      segments.push({ text: match[2].trim(), slot: Number(match[1]) >= 1 && Number(match[1]) <= 4 ? Number(match[1]) : null });
      lastIdx = markers.lastIndex;
    }
    if (lastIdx < base.length) {
      segments.push({ text: base.slice(lastIdx), slot: null });
    }
    return segments;
  }

  // Fallback: tự động tìm và gán slot 1 cho cụm từ chính bên trong câu ngữ cảnh
  const cleanTarget = stripAlignmentMarkers(fallbackPhrase);
  if (!cleanTarget) return [{ text: base, slot: null }];
  const escaped = cleanTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const idxMatch = new RegExp(escaped, 'i').exec(base);
  if (!idxMatch) return [{ text: base, slot: null }];

  const start = idxMatch.index;
  const end = start + idxMatch[0].length;
  const result: AlignedSegment[] = [];
  if (start > 0) result.push({ text: base.slice(0, start), slot: null });
  result.push({ text: base.slice(start, end), slot: 1 });
  if (end < base.length) result.push({ text: base.slice(end), slot: null });
  return result;
}

/** Tạo câu Cloze che khuyết cụm mục tiêu (KHÔNG lộ số lượng gạch chữ cái) */
export function buildContextualClozePrompt(
  contextSentence: string | null | undefined,
  phraseToMask: string
): { beforeBlank: string; afterBlank: string; answerInContext: string } {
  const cleanSentence = stripAlignmentMarkers(contextSentence);
  const cleanPhrase = stripAlignmentMarkers(phraseToMask);
  if (!cleanSentence || !cleanPhrase) {
    return { beforeBlank: '', afterBlank: '', answerInContext: cleanPhrase };
  }
  const escaped = cleanPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(escaped, 'i').exec(cleanSentence);
  if (!match) {
    return { beforeBlank: cleanSentence + ' → ', afterBlank: '', answerInContext: cleanPhrase };
  }
  return {
    beforeBlank: cleanSentence.slice(0, match.index),
    answerInContext: match[0],
    afterBlank: cleanSentence.slice(match.index + match[0].length),
  };
}

/** Tạo gợi ý chữ cái đầu của từng từ (chỉ mở khi học sinh bấm xin gợi ý bậc 2) */
export function buildFirstLetterHint(phrase: string): string {
  const clean = stripAlignmentMarkers(phrase);
  return clean
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => (word.length <= 2 ? word : `${word[0]}${'_'.repeat(Math.min(word.length - 1, 5))}`))
    .join(' ');
}

function normalizeForComparison(input: string): string {
  return stripAlignmentMarkers(input)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[.,!?;:"()]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface TypingDiffToken {
  word: string;
  status: 'match' | 'missing' | 'wrong';
}

/**
 * Chấm câu học sinh tự gõ đối chiếu với đáp án chính + accepted_alternatives.
 * Trả về mảng diff từng từ để hiển thị đối chiếu 3 giây khi gõ sai.
 */
export function evaluateParaphraseTyping(
  userTyped: string,
  expectedPhrase: string,
  acceptedAlternatives: string[] = []
): { isCorrect: boolean; matchedTarget: string; wordDiffs: TypingDiffToken[] } {
  const normUser = normalizeForComparison(userTyped);
  const candidates = [expectedPhrase, ...acceptedAlternatives].filter((c) => c && c.trim().length > 0);

  for (const candidate of candidates) {
    if (normUser && normUser === normalizeForComparison(candidate)) {
      return {
        isCorrect: true,
        matchedTarget: stripAlignmentMarkers(candidate),
        wordDiffs: stripAlignmentMarkers(candidate)
          .split(/\s+/)
          .map((w) => ({ word: w, status: 'match' })),
      };
    }
  }

  const cleanExpected = stripAlignmentMarkers(expectedPhrase);
  const expectedWords = cleanExpected.split(/\s+/).filter(Boolean);
  const userWords = normalizeForComparison(userTyped).split(/\s+/).filter(Boolean);

  const wordDiffs: TypingDiffToken[] = expectedWords.map((expWord, idx) => {
    const normExp = normalizeForComparison(expWord);
    if (userWords[idx] === normExp) return { word: expWord, status: 'match' };
    if (!userWords[idx]) return { word: expWord, status: 'missing' };
    return { word: expWord, status: 'wrong' };
  });

  return { isCorrect: false, matchedTarget: cleanExpected, wordDiffs };
}
