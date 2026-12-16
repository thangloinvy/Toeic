import { VocabCardRecord, VocabGameSessionRecord, VocabGameType } from '../types';

export type VocabGameSourceMode = 'due_or_weak' | 'all';
export type WordSearchDifficulty = 'easy' | 'hard';
export type MatchPairMode = 'en_to_meaning' | 'en_to_media_meaning';
export type GravityPromptMode = 'meaning_to_word' | 'cloze_to_word';
export type GravityDifficulty = 'easy' | 'medium' | 'hard';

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
  };

  for (const s of sessions) {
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
