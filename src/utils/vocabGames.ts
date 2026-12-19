import { VocabCardRecord, VocabGameSessionRecord, VocabGameType } from '../types';

export type VocabGameSourceMode = 'due_or_weak' | 'all';
export type WordSearchDifficulty = 'easy' | 'hard';
export type MatchPairMode = 'en_to_meaning' | 'en_to_media_meaning';
export type GravityPromptMode = 'meaning_to_word' | 'cloze_to_word';
export type GravityDifficulty = 'easy' | 'medium' | 'hard';
export type WordScramblePromptMode = 'meaning_to_word' | 'cloze_to_word' | 'audio_to_word';
export type WordScrambleDifficulty = 'easy' | 'medium' | 'hard';

export interface ScrambleSlot {
  kind: 'letter' | 'separator';
  /** Với 'letter': chỉ số trong targetLetters; với 'separator': ký tự phân cách (' ', '-') */
  letterIndex: number;
  char: string;
}

export interface ScrambleLetterTile {
  id: string;
  char: string;
  originalIndex: number;
}

export interface WordScrambleItem {
  card: VocabCardRecord;
  targetLetters: string;
  slots: ScrambleSlot[];
  tiles: ScrambleLetterTile[];
  prefilledCount: number;
}

export interface GridCellCoord {
  r: number;
  c: number;
}

export interface PlacedWordItem {
  card: VocabCardRecord;
  gridWord: string;
  removedSpacesOrSymbols: boolean;
  cells: GridCellCoord[];
  colorIndex: number;
}

export interface WordSearchPuzzle {
  size: number;
  grid: string[][];
  placedWords: PlacedWordItem[];
}

export interface MatchTileItem {
  tileId: string;
  cardId: string;
  side: 'en' | 'target';
  card: VocabCardRecord;
}

export interface GamePersonalBest {
  bestScore: number;
  fastestSeconds: number;
  bestAccuracy: number | null;
  sessionsCount: number;
}

export function shuffleArray<T>(items: readonly T[], randomFn: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(randomFn() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function isDueOrWeakCard(card: VocabCardRecord, nowMs = Date.now()): boolean {
  if (card.mastery_level <= 1) return true;
  const dueMs = new Date(card.next_review_at).getTime();
  return !Number.isNaN(dueMs) && dueMs <= nowMs;
}

/**
 * Chọn bộ từ vựng cho trò chơi:
 * - 'due_or_weak': ưu tiên các từ mastery_level <= 1 hoặc đã đến hạn ôn SRS; nếu chưa đủ số lượng cần thiết thì bù thêm từ còn lại theo mức thuộc tăng dần.
 * - 'all': trộn ngẫu nhiên toàn bộ từ đã học.
 */
export function selectVocabPoolForGame(
  allCards: VocabCardRecord[],
  sourceMode: VocabGameSourceMode,
  desiredCount?: number,
  randomFn: () => number = Math.random
): VocabCardRecord[] {
  // Khử trùng theo word (case-insensitive) để tránh 2 thẻ trùng chữ trong cùng 1 bàn chơi
  const uniqueMap = new Map<string, VocabCardRecord>();
  for (const card of allCards) {
    if ((card.status ?? 'approved') !== 'approved') continue;
    const key = card.word.trim().toLowerCase();
    if (!key) continue;
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, card);
    }
  }
  const uniqueCards = Array.from(uniqueMap.values());
  if (uniqueCards.length === 0) return [];

  let ordered: VocabCardRecord[];
  if (sourceMode === 'all') {
    ordered = shuffleArray(uniqueCards, randomFn);
  } else {
    const nowMs = Date.now();
    const priority = shuffleArray(
      uniqueCards.filter((c) => isDueOrWeakCard(c, nowMs)),
      randomFn
    );
    const rest = shuffleArray(
      uniqueCards.filter((c) => !isDueOrWeakCard(c, nowMs)),
      randomFn
    ).sort((a, b) => a.mastery_level - b.mastery_level);
    ordered = [...priority, ...rest];
  }

  if (desiredCount && desiredCount > 0) {
    return ordered.slice(0, desiredCount);
  }
  return ordered;
}

/**
 * Chuẩn hóa từ tiếng Anh để đặt vào lưới Word Search (chỉ giữ chữ cái A-Z in hoa).
 * VD: "head up" -> "HEADUP", "sign-up" -> "SIGNUP".
 */
export function normalizeGridWord(rawWord: string): {
  gridWord: string;
  removedSpacesOrSymbols: boolean;
} {
  const trimmed = rawWord.trim();
  const lettersOnly = trimmed.replace(/[^a-zA-Z]/g, '').toUpperCase();
  const removedSpacesOrSymbols = /[^a-zA-Z]/.test(trimmed);
  return {
    gridWord: lettersOnly,
    removedSpacesOrSymbols,
  };
}

const EASY_DIRS: Array<[number, number]> = [
  [0, 1], // Ngang trái -> phải
  [1, 0], // Dọc trên -> dưới
];

const HARD_DIRS: Array<[number, number]> = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function generateWordSearchPuzzle(
  poolCards: VocabCardRecord[],
  difficulty: WordSearchDifficulty,
  maxWords = 8,
  randomFn: () => number = Math.random
): WordSearchPuzzle {
  const candidates = poolCards
    .map((card) => {
      const { gridWord, removedSpacesOrSymbols } = normalizeGridWord(card.word);
      return { card, gridWord, removedSpacesOrSymbols };
    })
    .filter((item) => item.gridWord.length >= 2 && item.gridWord.length <= 14);

  const picked = candidates.slice(0, Math.min(maxWords, Math.max(6, maxWords)));
  const maxWordLen = picked.reduce((m, x) => Math.max(m, x.gridWord.length), 0);
  const size = maxWordLen <= 9 ? 10 : Math.max(12, maxWordLen);

  // Sắp xếp từ dài đặt trước để tỷ lệ đặt thành công cao nhất
  const sortedToPlace = picked.toSorted((a, b) => b.gridWord.length - a.gridWord.length);
  const dirs = difficulty === 'easy' ? EASY_DIRS : HARD_DIRS;

  const grid: string[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => '')
  );
  const placedWords: PlacedWordItem[] = [];

  for (const item of sortedToPlace) {
    const w = item.gridWord;
    if (w.length > size) continue;

    let placedCells: GridCellCoord[] | null = null;

    // Liệt kê mọi (r, c, dir) hợp lệ rồi trộn ngẫu nhiên để đảm bảo luôn tìm được chỗ nếu còn trống
    const possiblePlacements: Array<{ r: number; c: number; dr: number; dc: number }> = [];
    for (const [dr, dc] of dirs) {
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const endR = r + dr * (w.length - 1);
          const endC = c + dc * (w.length - 1);
          if (endR >= 0 && endR < size && endC >= 0 && endC < size) {
            possiblePlacements.push({ r, c, dr, dc });
          }
        }
      }
    }

    const shuffledPlacements = shuffleArray(possiblePlacements, randomFn);
    for (const pos of shuffledPlacements) {
      let fits = true;
      const cells: GridCellCoord[] = [];
      for (let k = 0; k < w.length; k++) {
        const rr = pos.r + pos.dr * k;
        const cc = pos.c + pos.dc * k;
        const existing = grid[rr][cc];
        if (existing !== '' && existing !== w[k]) {
          fits = false;
          break;
        }
        cells.push({ r: rr, c: cc });
      }
      if (fits) {
        placedCells = cells;
        break;
      }
    }

    if (placedCells) {
      for (let k = 0; k < w.length; k++) {
        const { r, c } = placedCells[k];
        grid[r][c] = w[k];
      }
      placedWords.push({
        card: item.card,
        gridWord: w,
        removedSpacesOrSymbols: item.removedSpacesOrSymbols,
        cells: placedCells,
        colorIndex: placedWords.length % 8,
      });
    }
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!grid[r][c]) {
        const idx = Math.floor(randomFn() * ALPHABET.length);
        grid[r][c] = ALPHABET[idx];
      }
    }
  }

  return {
    size,
    grid,
    placedWords,
  };
}

/**
 * Tính các ô thẳng hàng (ngang, dọc, chéo 45 độ) từ ô bắt đầu tới ô hiện tại (có snap góc gần nhất để dễ kéo trên trackpad).
 */
export function computeSnappedLineCells(
  start: GridCellCoord,
  target: GridCellCoord,
  gridSize: number
): GridCellCoord[] {
  const drRaw = target.r - start.r;
  const dcRaw = target.c - start.c;
  if (drRaw === 0 && dcRaw === 0) return [start];

  const absR = Math.abs(drRaw);
  const absC = Math.abs(dcRaw);

  let stepR = 0;
  let stepC = 0;
  let steps = 0;

  if (absR === 0) {
    stepR = 0;
    stepC = Math.sign(dcRaw);
    steps = absC;
  } else if (absC === 0) {
    stepR = Math.sign(drRaw);
    stepC = 0;
    steps = absR;
  } else {
    const ratio = absR / absC;
    if (ratio < 0.42) {
      // Gần phương ngang
      stepR = 0;
      stepC = Math.sign(dcRaw);
      steps = absC;
    } else if (ratio > 2.4) {
      // Gần phương dọc
      stepR = Math.sign(drRaw);
      stepC = 0;
      steps = absR;
    } else {
      // Chéo 45 độ
      stepR = Math.sign(drRaw);
      stepC = Math.sign(dcRaw);
      steps = Math.max(absR, absC);
    }
  }

  const cells: GridCellCoord[] = [start];
  for (let k = 1; k <= steps; k++) {
    const nr = start.r + stepR * k;
    const nc = start.c + stepC * k;
    if (nr < 0 || nr >= gridSize || nc < 0 || nc >= gridSize) break;
    cells.push({ r: nr, c: nc });
  }
  return cells;
}

export function doCellPathsMatch(a: GridCellCoord[], b: GridCellCoord[]): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  const forward = a.every((cell, i) => cell.r === b[i].r && cell.c === b[i].c);
  if (forward) return true;
  const len = b.length;
  return a.every((cell, i) => cell.r === b[len - 1 - i].r && cell.c === b[len - 1 - i].c);
}

export function createMatchBoardTiles(
  poolCards: VocabCardRecord[],
  pairCount: 6 | 8,
  randomFn: () => number = Math.random
): MatchTileItem[] {
  const selected = poolCards.slice(0, pairCount);
  const tiles: MatchTileItem[] = [];
  for (const card of selected) {
    tiles.push({
      tileId: `en-${card.id}`,
      cardId: card.id,
      side: 'en',
      card,
    });
    tiles.push({
      tileId: `target-${card.id}`,
      cardId: card.id,
      side: 'target',
      card,
    });
  }
  return shuffleArray(tiles, randomFn);
}

export function computePersonalBests(
  sessions: VocabGameSessionRecord[]
): Record<VocabGameType, GamePersonalBest | null> {
  const result: Record<VocabGameType, GamePersonalBest | null> = {
    word_search: null,
    match: null,
    gravity: null,
    audition: null,
    word_scramble: null,
  };

  for (const s of sessions) {
    if (s.is_completed === false) continue;
    const cur = result[s.game_type];
    if (!cur) {
      result[s.game_type] = {
        bestScore: s.score,
        fastestSeconds: s.duration_seconds,
        bestAccuracy: s.accuracy,
        sessionsCount: 1,
      };
    } else {
      cur.sessionsCount += 1;
      if (s.score > cur.bestScore) cur.bestScore = s.score;
      if (s.duration_seconds > 0 && (cur.fastestSeconds === 0 || s.duration_seconds < cur.fastestSeconds)) {
        cur.fastestSeconds = s.duration_seconds;
      }
      if (s.accuracy !== null && (cur.bestAccuracy === null || s.accuracy > cur.bestAccuracy)) {
        cur.bestAccuracy = s.accuracy;
      }
    }
  }

  return result;
}

export interface MissedWordAggregateItem {
  word: string;
  count: number;
  card?: VocabCardRecord;
}

export function aggregateTopMissedWords(
  sessions: VocabGameSessionRecord[],
  vocabCards: VocabCardRecord[],
  limit = 8
): MissedWordAggregateItem[] {
  const cardByLower = new Map<string, VocabCardRecord>();
  const canonicalWordByLower = new Map<string, string>();
  for (const c of vocabCards) {
    const lower = c.word.trim().toLowerCase();
    if (!cardByLower.has(lower)) {
      cardByLower.set(lower, c);
      canonicalWordByLower.set(lower, c.word);
    }
  }

  const counts = new Map<string, number>();
  for (const session of sessions) {
    for (const raw of session.missed_words ?? []) {
      const clean = String(raw ?? '').trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();
      counts.set(lower, (counts.get(lower) ?? 0) + 1);
      if (!canonicalWordByLower.has(lower)) {
        canonicalWordByLower.set(lower, clean);
      }
    }
  }

  return Array.from(counts.entries())
    .map(([lower, count]) => ({
      word: canonicalWordByLower.get(lower) ?? lower,
      count,
      card: cardByLower.get(lower),
    }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, limit);
}

export const GRAVITY_START_Y = 2;
export const GRAVITY_SHIELD_Y = 85;
export const GRAVITY_TRAVEL_DIST = GRAVITY_SHIELD_Y - GRAVITY_START_Y; // 83%

export interface GravityDifficultyRuntimeParams {
  maxConcurrent: number;
  baseSpeedPerSec: number; // % of arena height per second
  maxSpeedPerSec: number;
  spawnIntervalMs: number;
  postDestroyDelayMs: number;
}

/**
 * Chuẩn hóa thông số tốc độ rơi theo thời gian thực (deltaTime giây):
 * - Dễ (mặc định): 1 thiên thạch duy nhất, rơi 20–22s (~3.95%/s), nghỉ 0.8s sau khi bắn nổ,
 *   tăng tối đa +5% mỗi 8 từ đúng nhưng không bao giờ nhanh hơn 16s.
 * - Trung bình: mở đầu 1 thiên thạch, lên tối đa 2 sau >=5 từ đúng (cách nhau >=4.5s), rơi 14–16s.
 * - Khó: tối đa 2–3 thiên thạch, rơi 9–11s + thiên thạch đỏ bẫy nghĩa x2 điểm.
 */
export function computeGravityDifficultyParams(
  difficulty: GravityDifficulty,
  destroyedCount: number
): GravityDifficultyRuntimeParams {
  if (difficulty === 'easy') {
    const step = Math.floor(Math.max(0, destroyedCount) / 8);
    const minFallSecCap = 16;
    const maxSpeedPerSec = GRAVITY_TRAVEL_DIST / minFallSecCap; // ~5.1875 %/s
    const rawSpeed = (GRAVITY_TRAVEL_DIST / 21) * Math.pow(1.05, step); // ~3.95 %/s -> ~21s
    return {
      maxConcurrent: 1,
      baseSpeedPerSec: Math.min(maxSpeedPerSec, rawSpeed),
      maxSpeedPerSec,
      spawnIntervalMs: 4500,
      postDestroyDelayMs: 800,
    };
  }

  if (difficulty === 'hard') {
    const step = Math.floor(Math.max(0, destroyedCount) / 6);
    const maxSpeedPerSec = GRAVITY_TRAVEL_DIST / 8.5; // không nhanh hơn 8.5s
    const rawSpeed = (GRAVITY_TRAVEL_DIST / 10) * (1 + step * 0.05); // ~8.3 %/s -> ~10s
    return {
      maxConcurrent: destroyedCount >= 8 ? 3 : 2,
      baseSpeedPerSec: Math.min(maxSpeedPerSec, rawSpeed),
      maxSpeedPerSec,
      spawnIntervalMs: 3200,
      postDestroyDelayMs: 350,
    };
  }

  // medium
  const step = Math.floor(Math.max(0, destroyedCount) / 6);
  const maxSpeedPerSec = GRAVITY_TRAVEL_DIST / 12.5;
  const rawSpeed = (GRAVITY_TRAVEL_DIST / 15) * (1 + step * 0.05); // ~5.53 %/s -> ~15s
  return {
    maxConcurrent: destroyedCount >= 5 ? 2 : 1,
    baseSpeedPerSec: Math.min(maxSpeedPerSec, rawSpeed),
    maxSpeedPerSec,
    spawnIntervalMs: 4500,
    postDestroyDelayMs: 500,
  };
}

export function describeWordCharCountHint(word: string): string {
  const clean = word.trim();
  if (!clean) return '';
  const tokens = clean.split(/\s+/).filter(Boolean);
  const letterCount = clean.replace(/[^a-zA-Z0-9\u00C0-\u024F]/g, '').length;
  if (tokens.length > 1) {
    return `${letterCount} chữ cái · ${tokens.length} từ`;
  }
  return `${letterCount} chữ cái`;
}

/**
 * Tách một từ/cụm từ tiếng Anh thành các ô chữ cái và dấu phân cách (dấu cách, gạch nối...).
 * VD: "set up" -> targetLetters = "SETUP", slots gồm 3 ô + ' ' + 2 ô.
 */
export function buildScrambleSlots(rawWord: string): {
  targetLetters: string;
  slots: ScrambleSlot[];
} {
  const trimmed = rawWord.trim();
  const slots: ScrambleSlot[] = [];
  let letters = '';
  let lastWasSeparator = false;

  for (const ch of trimmed) {
    if (/[a-zA-Z]/.test(ch)) {
      const upper = ch.toUpperCase();
      slots.push({ kind: 'letter', letterIndex: letters.length, char: upper });
      letters += upper;
      lastWasSeparator = false;
    } else if (letters.length > 0 && !lastWasSeparator && (ch === ' ' || ch === '-' || ch === "'")) {
      slots.push({ kind: 'separator', letterIndex: -1, char: ch });
      lastWasSeparator = true;
    }
  }

  while (slots.length > 0 && slots[slots.length - 1].kind === 'separator') {
    slots.pop();
  }

  return { targetLetters: letters, slots };
}

/**
 * Xáo trộn mảng chữ cái, đảm bảo khác thứ tự gốc nếu có ít nhất 2 chữ cái khác nhau.
 */
export function scrambleLetterOrder(
  targetLetters: string,
  randomFn: () => number = Math.random
): ScrambleLetterTile[] {
  const chars = targetLetters.toUpperCase().split('');
  const base: ScrambleLetterTile[] = chars.map((char, originalIndex) => ({
    id: `${originalIndex}-${char}`,
    char,
    originalIndex,
  }));

  const uniqueCount = new Set(chars).size;
  if (base.length <= 1 || uniqueCount <= 1) return base;

  let candidate = shuffleArray(base, randomFn);
  for (let attempt = 0; attempt < 12; attempt++) {
    const joined = candidate.map((t) => t.char).join('');
    if (joined !== targetLetters.toUpperCase()) return candidate;
    candidate = shuffleArray(base, randomFn);
  }

  // Fallback tất định: đổi chỗ cặp chữ khác nhau đầu tiên
  const fallback = [...base];
  for (let i = 0; i < fallback.length; i++) {
    for (let j = i + 1; j < fallback.length; j++) {
      if (fallback[i].char !== fallback[j].char) {
        [fallback[i], fallback[j]] = [fallback[j], fallback[i]];
        return fallback;
      }
    }
  }
  return fallback;
}

export function createWordScrambleDeck(
  poolCards: VocabCardRecord[],
  difficulty: WordScrambleDifficulty,
  roundCount?: number,
  randomFn: () => number = Math.random
): WordScrambleItem[] {
  const targetCount =
    roundCount ?? (difficulty === 'easy' ? 6 : difficulty === 'medium' ? 8 : 10);

  const candidates = poolCards
    .map((card) => {
      const { targetLetters, slots } = buildScrambleSlots(card.word);
      return { card, targetLetters, slots };
    })
    .filter((item) => item.targetLetters.length >= 2 && item.targetLetters.length <= 18);

  const picked = shuffleArray(candidates, randomFn).slice(0, Math.min(targetCount, candidates.length));

  return picked.map(({ card, targetLetters, slots }) => {
    const prefilledCount = difficulty === 'easy' && targetLetters.length >= 3 ? 1 : 0;
    return {
      card,
      targetLetters,
      slots,
      tiles: scrambleLetterOrder(targetLetters, randomFn),
      prefilledCount,
    };
  });
}

export function computeWordScrambleScore(params: {
  wordLength: number;
  wrongAttempts: number;
  hintsUsed: number;
  streak: number;
  difficulty: WordScrambleDifficulty;
}): number {
  const mult = params.difficulty === 'hard' ? 1.6 : params.difficulty === 'medium' ? 1.25 : 1;
  const base = 100 + Math.max(0, params.wordLength) * 10 + Math.min(Math.max(0, params.streak), 5) * 20;
  const penalty = Math.max(0, params.wrongAttempts) * 20 + Math.max(0, params.hintsUsed) * 25;
  return Math.max(20, Math.round((base - penalty) * mult));
}

export function maskWordInExampleSentence(sentence: string, rawWord: string): string {
  const cleanSentence = sentence.trim();
  const cleanWord = rawWord.trim();
  if (!cleanSentence || !cleanWord) return '';
  const escaped = cleanWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const pattern = new RegExp(`\\b${escaped}(?:s|es|ed|ing)?\\b`, 'gi');
  if (pattern.test(cleanSentence)) {
    return cleanSentence.replace(pattern, (matched) => '_'.repeat(Math.max(5, Math.min(matched.length, 10))));
  }
  return `${cleanSentence} (_____)`;
}

export const DEMO_TEST_PIN = '5678';
export const DEMO_TEST_MIN_ARCADE_WORDS = 8;

export function isDemoUnlockPin(pin?: string | null): boolean {
  return (pin ?? '').trim().toUpperCase() === DEMO_TEST_PIN;
}

const DEMO_ARCADE_STARTER_SEEDS: ReadonlyArray<{
  id: string;
  word: string;
  part_of_speech: string;
  common_trap_meaning: string;
  toeic_meaning: string;
  example_sentence: string;
}> = [
  {
    id: 'demo-arcade-card-01',
    word: 'budget',
    part_of_speech: 'n',
    common_trap_meaning: 'túi đựng',
    toeic_meaning: 'ngân sách, dự toán',
    example_sentence: 'The finance team reviewed the annual budget before approving the new software.',
  },
  {
    id: 'demo-arcade-card-02',
    word: 'agenda',
    part_of_speech: 'n',
    common_trap_meaning: 'lịch trình cá nhân',
    toeic_meaning: 'chương trình nghị sự (cuộc họp)',
    example_sentence: 'Please send the meeting agenda to all department heads before noon.',
  },
  {
    id: 'demo-arcade-card-03',
    word: 'deadline',
    part_of_speech: 'n',
    common_trap_meaning: 'đường ranh giới',
    toeic_meaning: 'hạn chót nộp việc',
    example_sentence: 'We must submit the client report before the Friday deadline.',
  },
  {
    id: 'demo-arcade-card-04',
    word: 'proposal',
    part_of_speech: 'n',
    common_trap_meaning: 'lời cầu hôn',
    toeic_meaning: 'bản đề xuất dự án',
    example_sentence: 'The board unanimously approved our marketing proposal for the third quarter.',
  },
  {
    id: 'demo-arcade-card-05',
    word: 'contract',
    part_of_speech: 'n',
    common_trap_meaning: 'co rút lại',
    toeic_meaning: 'hợp đồng',
    example_sentence: 'Both companies signed a two-year service contract yesterday.',
  },
  {
    id: 'demo-arcade-card-06',
    word: 'schedule',
    part_of_speech: 'n',
    common_trap_meaning: 'sổ ghi chú',
    toeic_meaning: 'lịch trình, thời gian biểu',
    example_sentence: 'Our production schedule was adjusted to meet the unexpected surge in orders.',
  },
  {
    id: 'demo-arcade-card-07',
    word: 'inventory',
    part_of_speech: 'n',
    common_trap_meaning: 'sự phát minh',
    toeic_meaning: 'hàng tồn kho, bảng kiểm kê',
    example_sentence: 'The warehouse manager conducts a complete inventory check every Friday.',
  },
  {
    id: 'demo-arcade-card-08',
    word: 'negotiate',
    part_of_speech: 'v',
    common_trap_meaning: 'từ chối giao dịch',
    toeic_meaning: 'đàm phán, thương lượng',
    example_sentence: 'Our procurement lead will negotiate better shipping rates with the supplier.',
  },
  {
    id: 'demo-arcade-card-09',
    word: 'conference',
    part_of_speech: 'n',
    common_trap_meaning: 'sự tự tin',
    toeic_meaning: 'hội nghị, hội thảo',
    example_sentence: 'More than three hundred engineers attended the annual technology conference.',
  },
  {
    id: 'demo-arcade-card-10',
    word: 'reimbursement',
    part_of_speech: 'n',
    common_trap_meaning: 'tiền phạt chậm nộp',
    toeic_meaning: 'khoản hoàn trả chi phí công tác',
    example_sentence: 'Keep your hotel receipts to request a travel reimbursement from accounting.',
  },
  {
    id: 'demo-arcade-card-11',
    word: 'accommodation',
    part_of_speech: 'n',
    common_trap_meaning: 'sự khen ngợi',
    toeic_meaning: 'chỗ ở, phòng lưu trú',
    example_sentence: 'The HR office arranged hotel accommodation for all visiting trainers.',
  },
  {
    id: 'demo-arcade-card-12',
    word: 'set up',
    part_of_speech: 'phr v',
    common_trap_meaning: 'ngồi xuống',
    toeic_meaning: 'thiết lập, sắp đặt, bố trí',
    example_sentence: 'The technicians arrived early to set up the projector in the main auditorium.',
  },
];

/**
 * Bộ 12 thẻ từ vựng TOEIC mẫu giúp tài khoản Demo (PIN 5678) và Tài khoản Học sinh Test
 * mở khóa tức thì đủ cả 4 trò chơi (Word Search, Match 6/8 cặp, Gravity, Audition 3D).
 */
export function buildDemoTestArcadeCards(
  studentId = 'stu-demo-5678',
  nowIso = new Date().toISOString()
): VocabCardRecord[] {
  return DEMO_ARCADE_STARTER_SEEDS.map((seed) => ({
    id: seed.id,
    student_id: studentId,
    word: seed.word,
    part_of_speech: seed.part_of_speech,
    common_trap_meaning: seed.common_trap_meaning,
    toeic_meaning: seed.toeic_meaning,
    example_sentence: seed.example_sentence,
    source_label: 'Demo Arcade Pack',
    cohort: 'recent',
    status: 'approved',
    requested_by: 'teacher',
    next_review_at: nowIso,
    mastery_level: 1,
    created_at: nowIso,
  }));
}

export function mergeDemoTestArcadeCards(
  cards: VocabCardRecord[],
  options: {
    isTestAccount?: boolean;
    pin?: string | null;
    studentId?: string | null;
  }
): { cards: VocabCardRecord[]; usingDemoStarterPack: boolean } {
  const canUnlockDemo = Boolean(options.isTestAccount) || isDemoUnlockPin(options.pin);
  if (!canUnlockDemo) {
    return { cards, usingDemoStarterPack: false };
  }

  const existingWords = new Set<string>();
  for (const card of cards) {
    if ((card.status ?? 'approved') !== 'approved') continue;
    const key = card.word.trim().toLowerCase();
    if (key) existingWords.add(key);
  }

  if (existingWords.size >= DEMO_TEST_MIN_ARCADE_WORDS) {
    return { cards, usingDemoStarterPack: false };
  }

  const extra = buildDemoTestArcadeCards(options.studentId || 'stu-demo-5678').filter(
    (seedCard) => !existingWords.has(seedCard.word.trim().toLowerCase())
  );

  if (extra.length === 0) {
    return { cards, usingDemoStarterPack: false };
  }

  return {
    cards: [...cards, ...extra],
    usingDemoStarterPack: true,
  };
}
