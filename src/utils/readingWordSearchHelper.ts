import type { VocabCardRecord } from '../types';
import type {
  ReadingActivityRecord,
  ReadingWordSearchPlacedWord,
  ShortAnswerPayload,
  TextHighlightPayload,
} from '../types/reading';
import {
  generateWordSearchPuzzle,
  normalizeGridWord,
  shuffleArray,
} from './vocabGames';

export interface WordSearchWordInput {
  word: string;
  hint?: string;
}

const WORD_SQUARE_HEADER_OR_INSTR_RE =
  /\b(?:word\s*square|word\s*search|wordsearch|circle\s+(?:the\s+)?(?:seven|eight|nine|ten|\d+|new)?\s*words?|find\s+(?:the\s+)?(?:hidden\s+)?words?\s+in\s+(?:the\s+)?(?:word\s*)?(?:square|grid|puzzle))\b/i;

/**
 * Kiểm tra xem khối dòng có chứa bảng ma trận chữ cái Word Square (như MinerU trích từ sách đọc) không.
 */
export function hasMinerUWordSquareGridLines(rawLines: readonly string[]): boolean {
  let letterGridLikeLines = 0;
  for (const raw of rawLines) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) continue;
    // Bảng pipe kiểu MinerU (`M.G.G.G... | MNMVCLSAQWG | MNTGBSTREAM`)
    if (trimmed.includes('|')) {
      const cells = trimmed
        .split('|')
        .map((c) =>
          c
            .replace(/\$[^$]*\$/g, '')
            .replace(/\\[a-z]+\{([^}]*)\}/gi, '$1')
            .replace(/[^A-Za-z]/g, '')
        )
        .filter((c) => c.length >= 6 && /^[A-Z]+$/.test(c));
      if (cells.length >= 3) {
        return true;
      }
    }
    // Hoặc nhiều dòng chữ in hoa liền/cách dấu cách (`M N M V C L S A Q W G`)
    const upperOnly = trimmed.replace(/[^A-Za-z]/g, '');
    if (
      upperOnly.length >= 7 &&
      upperOnly === upperOnly.toUpperCase() &&
      !/\b(?:CHAPTER|ACTIVITIES|VOCABULARY|BEFORE|AFTER|LISTENING|SPEAKING|READING|WRITING)\b/.test(
        trimmed
      )
    ) {
      letterGridLikeLines += 1;
    }
  }
  return letterGridLikeLines >= 4;
}

export function isWordSearchActivityBlock(
  rawLines: readonly string[],
  instruction: string
): boolean {
  const joinedInstr = String(instruction ?? '').trim();
  const hasKeyword =
    WORD_SQUARE_HEADER_OR_INSTR_RE.test(joinedInstr) ||
    rawLines.some((l) => WORD_SQUARE_HEADER_OR_INSTR_RE.test(l));
  if (hasKeyword) return true;
  return hasMinerUWordSquareGridLines(rawLines);
}

function deterministicUnitRng(seedText: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Rút danh sách từ cần tìm từ dòng đề bài / danh sách từ hoặc từ danh sách bài Matching liền trước.
 */
export function extractWordSearchTargetWords(
  rawLines: readonly string[],
  instruction: string,
  previousMatchingWords: readonly WordSearchWordInput[] = []
): WordSearchWordInput[] {
  const picked: WordSearchWordInput[] = [];
  const seen = new Set<string>();

  const addWord = (rawWord: string, hint?: string) => {
    const cleaned = rawWord
      .replace(/^[-•*\d.)]+\s*/, '')
      .replace(/[*_`~"'()[\]]/g, '')
      .replace(/[.,;:!?]+$/, '')
      .trim();
    if (!cleaned) return;
    const { gridWord } = normalizeGridWord(cleaned);
    if (gridWord.length < 2 || gridWord.length > 16) return;
    if (seen.has(gridWord)) return;
    seen.add(gridWord);
    picked.push({ word: cleaned, ...(hint ? { hint } : {}) });
  };

  // 1. Từ nằm ngay trong đề bài dạng liệt kê ("circle the words: outlaw, greedy, earl...")
  const inlineListMatch = instruction.match(
    /(?:words?|following)\s*:\s*(.+)$/i
  );
  if (inlineListMatch?.[1]) {
    const parts = inlineListMatch[1]
      .split(/[,;|•]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const p of parts) {
      addWord(p);
    }
  }

  // 2. Dòng liệt kê từ riêng trong body (không phải bảng chữ cái in hoa & không phải câu hướng dẫn)
  if (picked.length === 0) {
    for (const raw of rawLines) {
      const trimmed = String(raw ?? '').trim();
      if (!trimmed) continue;
      if (trimmed.includes('|') || trimmed.includes('\\begin{') || trimmed.includes('\\textsf')) {
        continue;
      }
      if (WORD_SQUARE_HEADER_OR_INSTR_RE.test(trimmed)) continue;
      // Bỏ qua dòng lưới toàn chữ in hoa
      const alphaOnly = trimmed.replace(/[^A-Za-z]/g, '');
      if (alphaOnly.length >= 6 && alphaOnly === alphaOnly.toUpperCase()) continue;

      if (/[,;|•]/.test(trimmed)) {
        for (const part of trimmed.split(/[,;|•]+/)) {
          if (part.trim().split(/\s+/).length <= 3) {
            addWord(part);
          }
        }
      } else if (/^(?:[-•*]|\d{1,2}[.)]?)\s+[a-zA-Z][a-zA-Z\s'-]{1,24}$/.test(trimmed)) {
        const stripped = trimmed.replace(/^(?:[-•*]|\d{1,2}[.)]?)\s+/, '').trim();
        if (stripped.split(/\s+/).length <= 3) {
          addWord(stripped);
        }
      }
    }
  }

  // 3. Kế thừa từ bài Matching / Vocabulary ngay trước đó ("circle the seven new words from exercise 1")
  const referencesPrevExercise =
    /from\s+(?:exercise|activity|ex\.?)\s*\d+|new\s+words|above\s+words/i.test(
      `${instruction}\n${rawLines.join('\n')}`
    );

  if (
    previousMatchingWords.length > 0 &&
    (picked.length === 0 || referencesPrevExercise)
  ) {
    for (const item of previousMatchingWords) {
      addWord(item.word, item.hint);
    }
  }

  return picked;
}

/**
 * Tạo payload Word Search hoàn chỉnh (lưới chữ + tọa độ từng từ + đáp án chuẩn hóa)
 * lưu gọn trong `text_highlight` để tương thích 100% với RPC & chấm điểm server-side.
 */
export function buildReadingWordSearchPayload(
  wordInputs: readonly WordSearchWordInput[],
  instruction = '',
  seedKey?: string
): {
  payload: TextHighlightPayload;
  answerKey: string[];
} {
  const uniqueInputs: WordSearchWordInput[] = [];
  const seenNorm = new Set<string>();
  for (const item of wordInputs) {
    const cleanWord = String(item.word ?? '').trim();
    const { gridWord } = normalizeGridWord(cleanWord);
    if (gridWord.length < 2 || gridWord.length > 16 || seenNorm.has(gridWord)) continue;
    seenNorm.add(gridWord);
    uniqueInputs.push({
      word: cleanWord,
      ...(item.hint?.trim() ? { hint: item.hint.trim() } : {}),
    });
  }

  const hintByNorm = new Map<string, string>();
  const syntheticCards: VocabCardRecord[] = uniqueInputs.map((item, idx) => {
    const { gridWord } = normalizeGridWord(item.word);
    if (item.hint) hintByNorm.set(gridWord, item.hint);
    return {
      id: `ws-${idx + 1}-${gridWord}`,
      student_id: 'reading-word-search',
      word: item.word,
      common_trap_meaning: '',
      toeic_meaning: item.hint ?? '',
      example_sentence: '',
      source_label: 'reading',
      cohort: 'recent',
      status: 'approved',
      next_review_at: '2026-01-01T00:00:00Z',
      mastery_level: 0,
      created_at: '2026-01-01T00:00:00Z',
    };
  });

  const rng = deterministicUnitRng(
    seedKey || `${instruction}:${uniqueInputs.map((u) => u.word).join(',')}`
  );
  const orderedCards = shuffleArray(syntheticCards, rng);
  const puzzle = generateWordSearchPuzzle(
    orderedCards,
    'easy',
    Math.max(6, orderedCards.length),
    rng
  );

  const placed: ReadingWordSearchPlacedWord[] = puzzle.placedWords.map((pw) => ({
    word: pw.card.word,
    normalized: pw.gridWord,
    ...(hintByNorm.get(pw.gridWord) ? { hint: hintByNorm.get(pw.gridWord) } : {}),
    cells: pw.cells,
  }));

  const payload: TextHighlightPayload = {
    text: instruction || 'Find the hidden vocabulary words in the letter grid.',
    target_hint: placed.map((w) => w.word).join(', '),
    variant: 'word_search',
    word_search: {
      size: puzzle.size,
      grid: puzzle.grid,
      words: placed,
    },
  };

  return {
    payload,
    answerKey: placed.map((w) => w.normalized),
  };
}

/**
 * Kiểm tra xem một activity lưu nhầm dạng `short_answer` có thực chất là `WORD SQUARE` / `Word Search` hay không.
 */
export function detectWordSearchUpgradeFromActivity(
  activity: ReadingActivityRecord,
  contextWords: readonly WordSearchWordInput[] = []
): {
  activityId: string;
  sectionId: string;
  payload: TextHighlightPayload;
  answerKey: string[];
  reason: string;
} | null {
  if (
    activity.activity_type === 'text_highlight' &&
    (activity.payload as TextHighlightPayload)?.variant === 'word_search'
  ) {
    return null;
  }
  if (activity.activity_type !== 'short_answer') {
    return null;
  }

  const lines: string[] = [];
  const p = activity.payload as ShortAnswerPayload;
  if (p?.reading_box?.text?.trim()) {
    lines.push(...p.reading_box.text.split(/\r?\n/));
  }
  if (Array.isArray(p?.questions)) {
    for (const q of p.questions) {
      if (q?.prompt?.trim()) lines.push(...q.prompt.split(/\r?\n/));
    }
  }

  if (!isWordSearchActivityBlock(lines, activity.instruction ?? '')) {
    return null;
  }

  const words = extractWordSearchTargetWords(
    lines,
    activity.instruction ?? '',
    contextWords
  );
  if (words.length < 2) {
    return null;
  }

  const built = buildReadingWordSearchPayload(
    words,
    activity.instruction ?? '',
    activity.id
  );
  return {
    activityId: activity.id,
    sectionId: activity.section_id,
    payload: built.payload,
    answerKey: built.answerKey,
    reason: `Nhận diện Word Search (${words.length} từ ẩn trong ô chữ)`,
  };
}
