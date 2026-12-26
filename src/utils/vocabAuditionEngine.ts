import type { AuditionSongRecord } from '../types';
import { recoverPlayableAudioSrc } from './audioPlaybackHelper';
import {
  fetchAssetBuffer,
  resolveAuditionAssetFetchUrl,
} from './auditionAssetCache';
import {
  chunkSelectionToIndices,
  describeChunkSelection,
  pickAuditionChunkSelection,
  segmentWordIntoChunks,
  type AuditionWordChunk,
} from './auditionWordChunks';
import {
  AUDITION_DUCK_LEVEL,
  computeAuditionLoopRegion,
  computeBeatFloat,
  computeEffectiveSongDurationSec,
  computeNormalizeGain,
  measureRms,
  wrapSongTimeToLoop,
  type AuditionLoopRegion,
  type AuditionSongDurationPlan,
  type AutoBeatGridResult,
} from './auditionMusicMath';
import { analyzeAuditionAudioBuffer } from './auditionAutoBeat';
import { checkTypedVocabAnswer } from './vocabStudy';

export type AuditionTrackId =
  | 'neon_chill'
  | 'seoul_pop'
  | 'cyber_synth'
  | 'fever_club'
  | (string & {});
export type AuditionPromptMode = 'full_visible' | 'warmup_hint' | 'battle_recall';
export type AuditionPaceMode = 'ultra_slow' | 'relaxed' | 'normal' | 'fast' | 'crazy';
export type AuditionBattleMode = 'solo' | 'rival_rookie' | 'rival_dancer' | 'rival_idol';
export type AuditionGraphicsQuality = 'high' | 'medium' | 'lite_2d';
export type AuditionGrade = 'PERFECT' | 'GREAT' | 'COOL' | 'BAD' | 'MISS';
export type AuditionDanceState = 'idle' | 'groove' | 'great' | 'perfect' | 'fever' | 'miss';

export interface AuditionTrackSpec {
  id: AuditionTrackId;
  title: string;
  vibe: string;
  bpm: number;
  difficultyLabel: string;
  accentHex: string;
  secondaryHex: string;
  chordRootsHz: readonly number[];
  bassLineHz: readonly number[];
  audioUrl?: string | null;
  artist?: string;
  isTeacherTrack?: boolean;
  /** Offset (ms) từ đầu file nhạc tới beat 1 thực sự. */
  firstBeatOffsetMs?: number;
  /** Giây bắt đầu khi nghe thử (điệp khúc). */
  previewStartSec?: number;
  /** Điểm kết thúc tùy chọn (giây) cho bài hát dài; null = chơi hết file. */
  playEndSec?: number | null;
}

export interface AuditionSpeedProfile {
  id: AuditionPaceMode;
  label: string;
  shortLabel: string;
  tempoMultiplier: number;
  danceTimeScale: number;
  stageEnergy: number;
  perfectWindow: number;
  scoreMultiplier: number;
  orbHint: string;
}

export const AUDITION_SPEED_PROFILES: Record<AuditionPaceMode, AuditionSpeedProfile> = {
  ultra_slow: {
    id: 'ultra_slow',
    label: 'Siêu chậm · Tập gõ',
    shortLabel: 'Siêu chậm',
    tempoMultiplier: 0.62,
    danceTimeScale: 0.62,
    stageEnergy: 0.58,
    perfectWindow: 0.115,
    scoreMultiplier: 0.7,
    orbHint: 'Siêu chậm (~15 WPM) · Dư dả thời gian đọc nghĩa & tập gõ từng phím',
  },
  relaxed: {
    id: 'relaxed',
    label: 'Chậm · Khởi động',
    shortLabel: 'Thanh dài',
    tempoMultiplier: 0.76,
    danceTimeScale: 0.72,
    stageEnergy: 0.7,
    perfectWindow: 0.095,
    scoreMultiplier: 0.85,
    orbHint: 'Chậm (~23 WPM) · Thoải mái đọc & gõ chữ',
  },
  normal: {
    id: 'normal',
    label: 'Vừa · Chuẩn Pop',
    shortLabel: 'Chuẩn 1x',
    tempoMultiplier: 1.0,
    danceTimeScale: 1.0,
    stageEnergy: 1.0,
    perfectWindow: 0.075,
    scoreMultiplier: 1.0,
    orbHint: 'Theo tốc độ gõ trung bình người thật (~40 WPM)',
  },
  fast: {
    id: 'fast',
    label: 'Nhanh · Sàn Club',
    shortLabel: 'Nhanh +30%',
    tempoMultiplier: 1.28,
    danceTimeScale: 1.38,
    stageEnergy: 1.45,
    perfectWindow: 0.062,
    scoreMultiplier: 1.3,
    orbHint: 'Theo tốc độ gõ thành thạo ~55 WPM (+30% điểm)',
  },
  crazy: {
    id: 'crazy',
    label: 'Siêu tốc · Crazy',
    shortLabel: 'Crazy +65%',
    tempoMultiplier: 1.55,
    danceTimeScale: 1.72,
    stageEnergy: 1.9,
    perfectWindow: 0.052,
    scoreMultiplier: 1.65,
    orbHint: 'Theo tốc độ gõ cao thủ ~74 WPM (+65% điểm!)',
  },
};

export function computeEffectiveAuditionBpm(
  baseBpm: number,
  pace: AuditionPaceMode = 'normal'
): number {
  const safeBase = Math.max(55, Math.min(200, Number(baseBpm) || 92));
  const mult = AUDITION_SPEED_PROFILES[pace]?.tempoMultiplier ?? 1;
  return Math.round(Math.max(58, Math.min(210, safeBase * mult)));
}

export function buildTeacherAuditionTrackSpec(song: AuditionSongRecord): AuditionTrackSpec {
  // Keep 2 decimals: rounding to a whole BPM would let the beat grid drift away from the real drums
  const bpm = Math.round(Math.max(60, Math.min(200, Number(song.bpm) || 110)) * 100) / 100;
  return {
    id: `teacher:${song.id}`,
    title: song.title,
    artist: song.artist || '',
    vibe: song.artist
      ? `${song.artist} · ${song.vibe || 'Nhạc GV gửi'}`
      : song.vibe || 'Nhạc giáo viên gửi',
    bpm,
    difficultyLabel: `Nhạc GV · ${bpm} BPM`,
    accentHex: song.accent_hex || '#7357FF',
    secondaryHex: song.secondary_hex || '#30E6FF',
    chordRootsHz: [293.66, 220.0, 246.94, 196.0],
    bassLineHz: [73.42, 73.42, 55.0, 65.41, 61.74, 61.74, 49.0, 61.74],
    audioUrl: song.audio_url,
    isTeacherTrack: true,
    firstBeatOffsetMs: Math.max(0, Math.min(120000, Math.round(Number(song.first_beat_offset_ms) || 0))),
    previewStartSec: Math.max(0, Math.min(3600, Number(song.preview_start_sec) || 0)),
    playEndSec:
      song.play_end_sec != null &&
      Number.isFinite(Number(song.play_end_sec)) &&
      Number(song.play_end_sec) >= 30
        ? Math.min(3600, Number(song.play_end_sec))
        : null,
  };
}

export const AUDITION_SWEET_SPOT = 0.78;

export const AUDITION_TRACKS: readonly AuditionTrackSpec[] = [
  {
    id: 'neon_chill',
    title: 'Midnight Study Groove',
    vibe: 'Lo-Fi Synth Bounce',
    bpm: 80,
    difficultyLabel: 'Rất dễ · 80 BPM',
    accentHex: '#7357FF',
    secondaryHex: '#30E6FF',
    chordRootsHz: [261.63, 220.0, 174.61, 196.0], // C4 Am F G
    bassLineHz: [65.41, 65.41, 55.0, 55.0, 43.65, 43.65, 49.0, 55.0],
  },
  {
    id: 'seoul_pop',
    title: 'Seoul Starlight Pop',
    vibe: 'K-Pop Dance Floor',
    bpm: 92,
    difficultyLabel: 'Dễ · 92 BPM',
    accentHex: '#7357FF',
    secondaryHex: '#FF6B9D',
    chordRootsHz: [293.66, 220.0, 246.94, 196.0], // D4 A Bm G
    bassLineHz: [73.42, 73.42, 55.0, 65.41, 61.74, 61.74, 49.0, 61.74],
  },
  {
    id: 'cyber_synth',
    title: 'CyberNeon Overdrive',
    vibe: 'Synthwave 80s Electro',
    bpm: 106,
    difficultyLabel: 'Vừa · 106 BPM',
    accentHex: '#8B5CF6',
    secondaryHex: '#30E6FF',
    chordRootsHz: [220.0, 174.61, 261.63, 196.0], // Am F C G
    bassLineHz: [55.0, 55.0, 43.65, 43.65, 65.41, 65.41, 49.0, 55.0],
  },
  {
    id: 'fever_club',
    title: 'Audition Club Fever',
    vibe: 'High-Tempo Club House',
    bpm: 120,
    difficultyLabel: 'Nhanh · 120 BPM',
    accentHex: '#FFD166',
    secondaryHex: '#7357FF',
    chordRootsHz: [329.63, 261.63, 293.66, 246.94], // Em C D Bm
    bassLineHz: [82.41, 82.41, 65.41, 65.41, 73.42, 73.42, 61.74, 73.42],
  },
];

export const AUDITION_RIVAL_PROFILES: Record<
  Exclude<AuditionBattleMode, 'solo'>,
  { name: string; title: string; perfectProb: number; greatProb: number; coolProb: number }
> = {
  rival_rookie: {
    name: 'Minji (Tân binh)',
    title: 'Tân binh · Thích hợp khởi động',
    perfectProb: 0.25,
    greatProb: 0.42,
    coolProb: 0.23,
  },
  rival_dancer: {
    name: 'Kai (Vũ công)',
    title: 'Vũ công · Phản xạ chuẩn',
    perfectProb: 0.46,
    greatProb: 0.36,
    coolProb: 0.14,
  },
  rival_idol: {
    name: 'Sora (Thần tượng)',
    title: 'Thần tượng · Thử thách cao thủ',
    perfectProb: 0.68,
    greatProb: 0.24,
    coolProb: 0.06,
  },
};

export const AUDITION_INTRO_BEATS = 8;

export type AuditionIntroCountdownLabel = 'READY' | '3' | '2' | '1' | 'GO!';

export interface AuditionIntroState {
  isIntro: boolean;
  remainingBeats: number;
  countdownLabel: AuditionIntroCountdownLabel | null;
  progress: number;
}

/**
 * Maps current beat position during the opening warm-up phase ("nhạc chờ")
 * to an Audition Online intro countdown: READY -> 3 -> 2 -> 1 -> GO! -> Turn 1.
 */
export function computeAuditionIntroState(
  currentBeat: number,
  introBeats: number = AUDITION_INTRO_BEATS
): AuditionIntroState {
  const safeTotal = Math.max(1, Number.isFinite(introBeats) ? introBeats : AUDITION_INTRO_BEATS);
  const safeBeat = Math.max(0, Number.isFinite(currentBeat) ? currentBeat : 0);
  if (safeBeat >= safeTotal) {
    return {
      isIntro: false,
      remainingBeats: 0,
      countdownLabel: null,
      progress: 1,
    };
  }
  const remainingBeats = Math.max(0, safeTotal - safeBeat);
  const progress = Math.min(1, safeBeat / safeTotal);
  let countdownLabel: AuditionIntroCountdownLabel;
  if (remainingBeats > 4) {
    countdownLabel = 'READY';
  } else if (remainingBeats > 3) {
    countdownLabel = '3';
  } else if (remainingBeats > 2) {
    countdownLabel = '2';
  } else if (remainingBeats > 1) {
    countdownLabel = '1';
  } else {
    countdownLabel = 'GO!';
  }
  return {
    isIntro: true,
    remainingBeats,
    countdownLabel,
    progress,
  };
}

export interface TurnBeatBudget {
  measures: number;
  totalBeats: number;
  isFinishMove: boolean;
  durationSec: number;
  targetCharsPerSec?: number;
  equivalentWpm?: number;
}

export interface HumanTypingBenchmark {
  /** Typing speed in characters per second (standard WPM = CPS * 60 / 5). */
  charsPerSec: number;
  /** Time to read prompt and locate the first key. */
  reactionSec: number;
  /** Cushion to line up the SPACE hit on the golden sweet spot (0.78). */
  spaceAimSec: number;
  /** Minimum full bar duration in seconds so single-letter turns never feel jarring. */
  minBarSec: number;
  /** Extra showcase window on finish-move turns. */
  finishBonusSec: number;
  /** Hard beat cap so ultra-fast BPM tracks never produce runaway bars. */
  maxBeats: number;
}

/**
 * Calibrated around average human computer typing speed (~40 WPM ≈ 200 CPM ≈ 3.3 chars/sec).
 */
export const AUDITION_HUMAN_TYPING_BENCHMARKS: Readonly<
  Record<AuditionPaceMode, HumanTypingBenchmark>
> = {
  ultra_slow: {
    charsPerSec: 1.25, // ~15 WPM (beginner / gentle typing practice)
    reactionSec: 1.9,
    spaceAimSec: 1.3,
    minBarSec: 7.2,
    finishBonusSec: 1.8,
    maxBeats: 40,
  },
  relaxed: {
    charsPerSec: 1.9, // ~23 WPM
    reactionSec: 1.4,
    spaceAimSec: 0.95,
    minBarSec: 5.2,
    finishBonusSec: 1.3,
    maxBeats: 32,
  },
  normal: {
    charsPerSec: 3.3, // ~40 WPM (average human typing speed)
    reactionSec: 1.05,
    spaceAimSec: 0.75,
    minBarSec: 3.8,
    finishBonusSec: 1.0,
    maxBeats: 28,
  },
  fast: {
    charsPerSec: 4.6, // ~55 WPM
    reactionSec: 0.7,
    spaceAimSec: 0.52,
    minBarSec: 2.7,
    finishBonusSec: 0.75,
    maxBeats: 22,
  },
  crazy: {
    charsPerSec: 6.2, // ~74 WPM
    reactionSec: 0.5,
    spaceAimSec: 0.38,
    minBarSec: 2.1,
    finishBonusSec: 0,
    maxBeats: 18,
  },
};

export const AUDITION_PROMPT_RECALL_SEC: Readonly<Record<AuditionPromptMode, number>> = {
  full_visible: 0,
  warmup_hint: 0.35,
  battle_recall: 0.75,
};

/**
 * Computes generous Audition bar budget based on word length, BPM, and chosen pace mode
 * so students can type comfortably without feeling rushed.
 */
export function computeTurnBeatBudget(
  word: string,
  bpm: number,
  pace: AuditionPaceMode = 'normal'
): TurnBeatBudget {
  const clean = String(word ?? '').trim();
  const safeBpm = Math.max(60, Math.min(180, Number(bpm) || 92));
  const hasSpaces = /\s/.test(clean);
  const len = clean.length;

  let measures: number;
  if (len >= 11 || hasSpaces) {
    measures = 4;
  } else if (len >= 6) {
    measures = 3;
  } else {
    measures = 2;
  }

  if (pace === 'ultra_slow') {
    measures += 2;
  } else if (pace === 'relaxed') {
    measures += 1;
  } else if (pace === 'fast') {
    measures = Math.max(1, measures - 1);
  } else if (pace === 'crazy') {
    measures = Math.max(1, measures - 2);
  }

  if (safeBpm >= 115 && pace !== 'fast' && pace !== 'crazy') {
    measures += 1;
  }

  const totalBeats = measures * 4;
  const isFinishMove = len >= 11 || hasSpaces;
  const durationSec = (totalBeats * 60) / safeBpm;
  return { measures, totalBeats, isFinishMove, durationSec };
}

/**
 * Computes the single-bar beat budget from real-world human typing speed (WPM / CPS),
 * reaction + recall latency, and the 0.78 sweet spot position — then snaps cleanly
 * to whole beats on the song's actual BPM grid so fast and slow songs give fair typing time.
 */
export function computeProgressiveTurnBeatBudget(params: {
  word: string;
  requiredLetters: number;
  bpm: number;
  pace: AuditionPaceMode;
  isFinishMove?: boolean;
  promptMode?: AuditionPromptMode;
}): TurnBeatBudget {
  const safeSongBpm = Math.max(58, Math.min(200, Number(params.bpm) || 92));
  const req = Math.max(1, params.requiredLetters);
  const bench = AUDITION_HUMAN_TYPING_BENCHMARKS[params.pace] ?? AUDITION_HUMAN_TYPING_BENCHMARKS.normal;
  const recallBonusSec = params.promptMode
    ? (AUDITION_PROMPT_RECALL_SEC[params.promptMode] ?? 0)
    : 0;
  const typingTimeSec = req / bench.charsPerSec;
  const neededBeforeSpaceSec =
    bench.reactionSec + recallBonusSec + typingTimeSec + bench.spaceAimSec;
  const clean = String(params.word ?? '').trim();
  const isFinishMove = Boolean(
    params.isFinishMove ?? (clean.length >= 11 || /\s/.test(clean))
  );
  const finishBonusSec = isFinishMove ? bench.finishBonusSec : 0;

  // Ensure the student can finish typing & aim SPACE before the orb hits AUDITION_SWEET_SPOT (0.78)
  const targetBarSec = Math.max(
    bench.minBarSec,
    neededBeforeSpaceSec / AUDITION_SWEET_SPOT + finishBonusSec
  );
  const beatDurSec = 60 / safeSongBpm;
  const totalBeats = Math.max(
    3,
    Math.min(bench.maxBeats, Math.round(targetBarSec / beatDurSec))
  );
  const measures = Math.max(1, Math.round(totalBeats / 4));
  const durationSec = totalBeats * beatDurSec;
  const equivalentWpm = Math.round((bench.charsPerSec * 60) / 5);

  return {
    measures,
    totalBeats,
    isFinishMove,
    durationSec,
    targetCharsPerSec: bench.charsPerSec,
    equivalentWpm,
  };
}

export interface AuditionTurnPlan {
  stageLevel: number;
  requiredLetters: number;
  totalLetters: number;
  targetIndices: number[];
  activeTargetSlice: string;
  isFullWord: boolean;
  isFinishMove: boolean;
  /** Learning chunks of the whole word (prefix / root / suffix / syllable). */
  chunks?: AuditionWordChunk[];
  /** Indices into `chunks` the learner must type this turn (empty for the 1 random-letter turn). */
  targetChunkIndices?: number[];
  /** true when the turn asks for whole chunks (>= 2 letters) instead of random letters. */
  isChunked?: boolean;
  /** e.g. "Gốc từ" or "Tiền tố + Gốc từ". */
  chunkSummary?: string;
}

/**
 * Sorts a shuffled pool so shorter words appear early and longer words crescendo into later rounds / Finish Moves.
 */
export function buildProgressiveAuditionDeck<T extends { word: string }>(
  pool: readonly T[],
  limit: number,
  shuffleFn: (items: T[]) => T[] = (arr) => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
): T[] {
  const picked = shuffleFn([...pool]).slice(0, Math.max(1, limit));
  const jitter = new Map<T, number>(picked.map((item, i) => [item, ((i % 3) - 1) * 1.1]));
  return [...picked].sort((a, b) => {
    const lenA = a.word.replace(/\s+/g, '').length + (jitter.get(a) ?? 0);
    const lenB = b.word.replace(/\s+/g, '').length + (jitter.get(b) ?? 0);
    return lenA - lenB;
  });
}

function createSeededPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashWordSeed(word: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < word.length; i++) {
    h = (Math.imul(31, h) + word.charCodeAt(i)) >>> 0;
  }
  return h;
}

/**
 * Selects `requiredCount` random non-space letter indices from `word`, sorted left-to-right,
 * so the learner always types highlighted keycaps sequentially from left to right.
 */
export function pickAuditionRandomIndices(
  word: string,
  requiredCount: number,
  seed?: number
): number[] {
  const cleanWord = String(word ?? '').trim();
  const chars = Array.from(cleanWord);
  const nonSpaceIndices: number[] = [];
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] !== ' ') {
      nonSpaceIndices.push(i);
    }
  }
  if (requiredCount >= nonSpaceIndices.length || nonSpaceIndices.length <= 1) {
    return nonSpaceIndices;
  }
  const targetCount = Math.max(1, requiredCount);
  const rand =
    typeof seed === 'number'
      ? createSeededPrng(hashWordSeed(cleanWord, seed))
      : Math.random;
  const pool = [...nonSpaceIndices];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, targetCount).sort((a, b) => a - b);
}

/**
 * Computes progressive Audition turn complexity: starts at 1 random highlighted letter on Turn 0
 * and ramps up smoothly across turns to the full word + Finish Move climax.
 */
export function computeAuditionTurnPlan(params: {
  word: string;
  turnIndex: number;
  totalTurns: number;
  progressiveEnabled?: boolean;
  promptMode?: AuditionPromptMode;
  seed?: number;
}): AuditionTurnPlan {
  const cleanWord = String(params.word ?? '').trim();
  const nonSpaceChars = cleanWord.replace(/\s+/g, '');
  const totalLetters = Math.max(1, nonSpaceChars.length);
  const totalTurns = Math.max(1, params.totalTurns);
  const turnIdx = Math.max(0, Math.min(totalTurns - 1, params.turnIndex));
  const allNonSpace = pickAuditionRandomIndices(cleanWord, totalLetters);

  const chunks = segmentWordIntoChunks(cleanWord);
  const allChunkIndices = chunks.map((_, i) => i);

  if (params.progressiveEnabled === false || params.promptMode === 'battle_recall') {
    return {
      stageLevel: turnIdx + 1,
      requiredLetters: totalLetters,
      totalLetters,
      targetIndices: allNonSpace,
      activeTargetSlice: allNonSpace.map((i) => cleanWord[i]).join(''),
      isFullWord: true,
      isFinishMove:
        turnIdx === totalTurns - 1 || totalLetters >= 11 || /\s/.test(cleanWord),
      chunks,
      targetChunkIndices: allChunkIndices,
      isChunked: false,
      chunkSummary: describeChunkSelection(chunks, allChunkIndices),
    };
  }

  let requiredLetters: number;
  if (turnIdx === 0) {
    requiredLetters = 1;
  } else if (turnIdx === 1) {
    requiredLetters = Math.min(totalLetters, 2);
  } else if (turnIdx === 2) {
    requiredLetters = Math.min(totalLetters, 3);
  } else if (turnIdx >= totalTurns - 1) {
    requiredLetters = totalLetters;
  } else {
    const progress = turnIdx / Math.max(1, totalTurns - 2);
    const interpolated = Math.round(1 + progress * (totalLetters - 1));
    requiredLetters = Math.min(totalLetters, Math.max(turnIdx + 1, interpolated));
  }

  // 1 letter => random (keeps the warm-up playful). 2+ letters => whole learning CHUNKS chosen by a fixed rule.
  let isFullWord = requiredLetters >= totalLetters;
  let targetIndices: number[];
  let targetChunkIndices: number[] = [];
  let isChunked = false;
  if (isFullWord) {
    targetIndices = allNonSpace;
    targetChunkIndices = allChunkIndices;
  } else if (requiredLetters <= 1) {
    const effectiveSeed = (params.seed ?? 1337) + turnIdx * 7919;
    targetIndices = pickAuditionRandomIndices(cleanWord, requiredLetters, effectiveSeed);
  } else {
    targetChunkIndices = pickAuditionChunkSelection(chunks, requiredLetters);
    targetIndices = chunkSelectionToIndices(chunks, targetChunkIndices, cleanWord);
    requiredLetters = targetIndices.length;
    isFullWord = requiredLetters >= totalLetters;
    isChunked = !isFullWord;
    if (isFullWord) {
      targetIndices = allNonSpace;
      targetChunkIndices = allChunkIndices;
    }
  }
  const activeTargetSlice = targetIndices.map((i) => cleanWord[i]).join('');
  const isFinishMove =
    turnIdx === totalTurns - 1 ||
    (isFullWord &&
      turnIdx >= Math.floor(totalTurns * 0.65) &&
      (totalLetters >= 9 || /\s/.test(cleanWord)));

  return {
    stageLevel: turnIdx + 1,
    requiredLetters,
    totalLetters,
    targetIndices,
    activeTargetSlice,
    isFullWord,
    isFinishMove,
    chunks,
    targetChunkIndices,
    isChunked,
    chunkSummary: describeChunkSelection(chunks, targetChunkIndices),
  };
}

/**
 * Checks whether the learner typed either the highlighted random letter sequence or the entire full word.
 */
export function checkAuditionTurnInput(
  typedValue: string,
  activeTargetSlice: string,
  fullWord: string
): boolean {
  const cleanTyped = String(typedValue ?? '').trim();
  if (!cleanTyped) return false;
  const compactTyped = cleanTyped.replace(/\s+/g, '').toLowerCase();
  const compactSlice = String(activeTargetSlice ?? '').replace(/\s+/g, '').toLowerCase();
  if (compactSlice && compactTyped === compactSlice) {
    return true;
  }
  return (
    checkTypedVocabAnswer(cleanTyped, activeTargetSlice) ||
    checkTypedVocabAnswer(cleanTyped, fullWord)
  );
}

export interface AuditionKeystrokeResult {
  nextTyped: string;
  outcome: 'correct' | 'completed' | 'wrong_key' | 'ignored';
  keyOrderIndex: number;
  expectedChar?: string;
  pressedChar?: string;
}

/**
 * Evaluates a single character keystroke against the ordered active target sequence:
 * - Matching next character advances `nextTyped`.
 * - Mismatched character returns `'wrong_key'` while preserving already-typed characters.
 */
export function applyAuditionKeystroke(params: {
  currentTyped: string;
  keyChar: string;
  activeTargetSlice: string;
}): AuditionKeystrokeResult {
  const cleanTarget = String(params.activeTargetSlice ?? '').replace(/\s+/g, '');
  const cleanKey = String(params.keyChar ?? '').replace(/\s+/g, '');
  if (!cleanTarget || cleanKey.length !== 1) {
    return { nextTyped: params.currentTyped, outcome: 'ignored', keyOrderIndex: -1 };
  }
  const current = String(params.currentTyped ?? '').replace(/\s+/g, '');
  if (current.length >= cleanTarget.length) {
    return {
      nextTyped: current,
      outcome: 'ignored',
      keyOrderIndex: cleanTarget.length - 1,
    };
  }
  const expected = cleanTarget[current.length];
  if (cleanKey.toLowerCase() === expected.toLowerCase()) {
    const nextTyped = current + cleanKey.toLowerCase();
    return {
      nextTyped,
      outcome: nextTyped.length >= cleanTarget.length ? 'completed' : 'correct',
      keyOrderIndex: current.length,
    };
  }
  return {
    nextTyped: current,
    outcome: 'wrong_key',
    keyOrderIndex: current.length,
    expectedChar: expected,
    pressedChar: cleanKey,
  };
}

export type AuditionPromptPhase = 'typing' | 'wait_yellow' | 'hit_space';

export interface AuditionPromptStateInfo {
  phase: AuditionPromptPhase;
  label: string;
}

export function computeAuditionTurnPromptState(params: {
  isTypedComplete: boolean;
  beatProgress: number;
  paceMode?: AuditionPaceMode;
}): AuditionPromptStateInfo {
  if (!params.isTypedComplete) {
    return { phase: 'typing', label: 'Gõ các phím được tô sáng' };
  }
  const perfectWindow = params.paceMode
    ? (AUDITION_SPEED_PROFILES[params.paceMode]?.perfectWindow ?? 0.075)
    : 0.075;
  const hitZoneStart = Math.max(0.45, AUDITION_SWEET_SPOT - perfectWindow);
  const progress = Number.isFinite(params.beatProgress) ? params.beatProgress : 0;
  if (progress < hitZoneStart) {
    return { phase: 'wait_yellow', label: 'Chờ vạch vàng' };
  }
  return { phase: 'hit_space', label: 'SPACE!' };
}

export interface AuditionTimingResult {
  grade: AuditionGrade;
  points: number;
  nextCombo: number;
  nextPerfectChain: number;
  danceState: AuditionDanceState;
}

/**
 * Evaluates both spelling accuracy and Audition beat-bar hit timing against AUDITION_SWEET_SPOT (0.78).
 */
export function gradeAuditionTiming(params: {
  beatProgress: number;
  typedCorrect: boolean;
  combo: number;
  perfectChain?: number;
  isFinishMove: boolean;
  isFever: boolean;
  paceMode?: AuditionPaceMode;
}): AuditionTimingResult {
  const { beatProgress, typedCorrect, combo, isFinishMove, isFever, paceMode } = params;
  const perfectChain = Math.max(0, params.perfectChain ?? 0);

  if (!typedCorrect) {
    return {
      grade: 'MISS',
      points: 0,
      nextCombo: 0,
      nextPerfectChain: 0,
      danceState: 'miss',
    };
  }

  const clamped = Math.max(0, Math.min(1.2, beatProgress));
  const delta = Math.abs(clamped - AUDITION_SWEET_SPOT);
  const speedProfile = paceMode ? AUDITION_SPEED_PROFILES[paceMode] : null;
  const perfectWindow = speedProfile ? speedProfile.perfectWindow : 0.07;
  const greatWindow = perfectWindow * 2;
  const coolWindow = perfectWindow * 3.14;
  const badWindow = perfectWindow * 4.28;
  const speedMult = speedProfile ? speedProfile.scoreMultiplier : 1;

  let grade: AuditionGrade;
  let basePoints = 0;
  let nextCombo = combo;
  let nextPerfectChain = 0;
  let danceState: AuditionDanceState = 'groove';

  if (delta <= perfectWindow) {
    grade = 'PERFECT';
    basePoints = 1000 + combo * 200 + perfectChain * 150;
    nextCombo = combo + 1;
    nextPerfectChain = perfectChain + 1;
    danceState = isFever || nextCombo >= 4 ? 'fever' : 'perfect';
  } else if (delta <= greatWindow) {
    grade = 'GREAT';
    basePoints = 700 + combo * 100;
    nextCombo = combo + 1;
    nextPerfectChain = 0;
    danceState = isFever || nextCombo >= 4 ? 'fever' : 'great';
  } else if (delta <= coolWindow) {
    grade = 'COOL';
    basePoints = 450 + combo * 50;
    nextCombo = combo + 1;
    nextPerfectChain = 0;
    danceState = 'groove';
  } else if (delta <= badWindow) {
    grade = 'BAD';
    basePoints = 200;
    nextCombo = 0;
    nextPerfectChain = 0;
    danceState = 'groove';
  } else {
    return {
      grade: 'MISS',
      points: 0,
      nextCombo: 0,
      nextPerfectChain: 0,
      danceState: 'miss',
    };
  }

  const finishMult = isFinishMove ? 2 : 1;
  const feverMult = isFever ? 1.5 : 1;
  const points = Math.round(basePoints * finishMult * feverMult * speedMult);

  return {
    grade,
    points,
    nextCombo,
    nextPerfectChain,
    danceState,
  };
}

export type AuditionFailureCategory = 'spelling' | 'timing';
export type AuditionFailureCode =
  | 'incomplete_typing'
  | 'wrong_key_typing'
  | 'too_early'
  | 'too_late';

export interface AuditionFailureFeedback {
  category: AuditionFailureCategory;
  code: AuditionFailureCode;
  categoryTag: string;
  label: string;
  detail: string;
}

export function classifyAuditionFailureReason(params: {
  reason: 'space' | 'timeout';
  typedCorrect: boolean;
  typedLength: number;
  requiredLength: number;
  wrongKeyCount: number;
  beatProgress: number;
}): AuditionFailureFeedback {
  const typedLen = Math.max(0, Math.floor(params.typedLength));
  const reqLen = Math.max(1, Math.floor(params.requiredLength));
  const wrongCount = Math.max(0, Math.floor(params.wrongKeyCount));

  if (!params.typedCorrect) {
    if (params.reason === 'space') {
      if (typedLen === 0 && wrongCount > 0) {
        return {
          category: 'spelling',
          code: 'wrong_key_typing',
          categoryTag: 'Lỗi chính tả',
          label: 'Sai phím',
          detail: `Gõ sai ${wrongCount} lần trước khi bấm SPACE`,
        };
      }
      return {
        category: 'spelling',
        code: 'incomplete_typing',
        categoryTag: 'Lỗi chính tả',
        label: 'Gõ thiếu chữ',
        detail:
          typedLen > 0
            ? `Mới gõ ${typedLen}/${reqLen} phím được tô sáng`
            : 'Chưa gõ các phím được tô sáng',
      };
    }
    if (wrongCount > 0) {
      return {
        category: 'spelling',
        code: 'wrong_key_typing',
        categoryTag: 'Lỗi chính tả',
        label: 'Sai phím',
        detail: `Vướng phím sai (${wrongCount} lần) · ${typedLen}/${reqLen} phím`,
      };
    }
    return {
      category: 'spelling',
      code: 'incomplete_typing',
      categoryTag: 'Lỗi chính tả',
      label: 'Gõ thiếu chữ',
      detail: `Hết nhịp · mới gõ ${typedLen}/${reqLen} phím`,
    };
  }

  if (params.reason === 'timeout' || params.beatProgress > AUDITION_SWEET_SPOT) {
    return {
      category: 'timing',
      code: 'too_late',
      categoryTag: 'Lỗi bắt nhịp',
      label: 'Bấm quá muộn',
      detail:
        params.reason === 'timeout'
          ? 'Đã gõ đủ chữ nhưng chưa kịp bấm SPACE'
          : 'Bi đã đi qua vạch vàng',
    };
  }

  return {
    category: 'timing',
    code: 'too_early',
    categoryTag: 'Lỗi bắt nhịp',
    label: 'Bấm quá sớm',
    detail: 'Hãy chờ bi chạm vạch vàng rồi bấm SPACE',
  };
}

/**
 * Determines whether pressing Space should immediately strike the Audition beat orb.
 * Single words trigger beat immediately; multi-word phrases let Space type normally until
 * the typed string already matches the full phrase.
 */
export function shouldSpaceTriggerBeat(typedValue: string, targetWord: string): boolean {
  const cleanTarget = String(targetWord ?? '').trim();
  if (!cleanTarget) return true;
  if (!/\s/.test(cleanTarget)) return true;
  return checkTypedVocabAnswer(typedValue, cleanTarget);
}

export interface AuditionCharSlot {
  char: string;
  typedChar: string | null;
  status: 'correct' | 'wrong' | 'pending' | 'space' | 'auto';
  hintChar: string | null;
  isNextCursor: boolean;
  isAutoFilled?: boolean;
  isTargetKey?: boolean;
  targetOrderIndex?: number;
  /** Index into the word's chunk list (for grouped rendering). */
  chunkIndex?: number;
}

/**
 * Generates visual character slots for the Beat Deck.
 * - Accepts either legacy `requiredLetters?: number` or `{ targetIndices, wrongFlashOrderIndex }`.
 */
export function buildAuditionCharSlots(
  targetWord: string,
  typedValue: string,
  promptMode: AuditionPromptMode,
  requiredLettersOrOptions?:
    | number
    | {
        targetIndices?: readonly number[];
        wrongFlashOrderIndex?: number | null;
        chunks?: readonly AuditionWordChunk[];
      }
): AuditionCharSlot[] {
  const chars = Array.from(String(targetWord ?? '').trim());

  if (
    requiredLettersOrOptions &&
    typeof requiredLettersOrOptions === 'object' &&
    Array.isArray(requiredLettersOrOptions.targetIndices)
  ) {
    const targetIndices = [...requiredLettersOrOptions.targetIndices];
    const targetOrderByCharIdx = new Map<number, number>(
      targetIndices.map((charIdx, orderIdx) => [charIdx, orderIdx])
    );
    const typedLetters = Array.from(String(typedValue ?? '').replace(/\s+/g, ''));
    const wrongOrderIdx = requiredLettersOrOptions.wrongFlashOrderIndex ?? null;

    const chunkList = requiredLettersOrOptions.chunks ?? [];
    const chunkOfChar = (idx: number): number | undefined => {
      for (let c = 0; c < chunkList.length; c++) {
        if (idx >= chunkList[c].start && idx < chunkList[c].end) return c;
      }
      return undefined;
    };

    const built = chars.map((ch, idx): AuditionCharSlot => {
      if (ch === ' ') {
        return {
          char: ' ',
          typedChar: null,
          status: 'space',
          hintChar: ' ',
          isNextCursor: false,
          isTargetKey: false,
        };
      }

      const orderIdx = targetOrderByCharIdx.get(idx);
      if (orderIdx === undefined) {
        return {
          char: ch,
          typedChar: null,
          status: 'auto',
          hintChar: promptMode === 'battle_recall' ? null : ch,
          isNextCursor: false,
          isAutoFilled: true,
          isTargetKey: false,
        };
      }

      const isTyped = orderIdx < typedLetters.length;
      const isNextCursor = orderIdx === typedLetters.length;
      const isWrongFlash = !isTyped && wrongOrderIdx === orderIdx;
      const hintChar = promptMode === 'full_visible' ? ch : null;

      return {
        char: ch,
        typedChar: isTyped ? ch : null,
        status: isTyped ? 'correct' : isWrongFlash ? 'wrong' : 'pending',
        hintChar,
        isNextCursor,
        isTargetKey: true,
        targetOrderIndex: orderIdx,
      };
    });
    if (chunkList.length > 0) {
      built.forEach((slot, idx) => {
        slot.chunkIndex = chunkOfChar(idx);
      });
    }
    return built;
  }

  const requiredLetters =
    typeof requiredLettersOrOptions === 'number' ? requiredLettersOrOptions : undefined;
  const typedChars = Array.from(String(typedValue ?? ''));
  let activeCharCount = 0;
  let lastActiveSlotIndex = chars.length;

  if (typeof requiredLetters === 'number' && requiredLetters > 0) {
    lastActiveSlotIndex = -1;
    let counted = 0;
    for (let i = 0; i < chars.length; i++) {
      if (chars[i] !== ' ') {
        counted += 1;
        if (counted === requiredLetters) {
          lastActiveSlotIndex = i;
          break;
        }
      }
    }
    if (lastActiveSlotIndex === -1) {
      lastActiveSlotIndex = chars.length - 1;
    }
  }

  return chars.map((ch, idx) => {
    const isPastActiveSlice =
      typeof requiredLetters === 'number' &&
      requiredLetters > 0 &&
      idx > lastActiveSlotIndex;

    if (isPastActiveSlice) {
      return {
        char: ch,
        typedChar: null,
        status: ch === ' ' ? 'space' : 'auto',
        hintChar: ch,
        isNextCursor: false,
        isAutoFilled: ch !== ' ',
      };
    }

    const isNextCursor = idx === typedChars.length;
    if (ch === ' ') {
      const typed = typedChars[idx] ?? null;
      return {
        char: ' ',
        typedChar: typed,
        status: typed === null ? 'space' : typed === ' ' ? 'correct' : 'wrong',
        hintChar: ' ',
        isNextCursor,
      };
    }

    activeCharCount += 1;
    const typed = typedChars[idx] ?? null;
    const isBoundary = idx === 0 || idx === chars.length - 1 || chars[idx - 1] === ' ';
    const isScaffold =
      promptMode === 'full_visible' ||
      (promptMode === 'warmup_hint' &&
        (isBoundary || (activeCharCount - 1) % 4 === 0));
    const hintChar = isScaffold ? ch : null;

    if (typed === null) {
      return {
        char: ch,
        typedChar: null,
        status: 'pending',
        hintChar,
        isNextCursor,
      };
    }

    const isMatch = typed.toLowerCase() === ch.toLowerCase();
    return {
      char: ch,
      typedChar: typed,
      status: isMatch ? 'correct' : 'wrong',
      hintChar,
      isNextCursor,
    };
  });
}

/**
 * Simulates a 1v1 Rival Bot dancer's turn score & animation state.
 */
export function simulateRivalBotTurn(
  mode: Exclude<AuditionBattleMode, 'solo'>,
  turnIndex: number,
  isFinishMove: boolean,
  randomFn: () => number = Math.random
): { grade: AuditionGrade; points: number; danceState: AuditionDanceState } {
  const profile = AUDITION_RIVAL_PROFILES[mode];
  const roll = randomFn();
  const comboFactor = Math.min(6, Math.floor(turnIndex / 2));

  let grade: AuditionGrade;
  let basePts: number;
  let danceState: AuditionDanceState;

  if (roll < profile.perfectProb) {
    grade = 'PERFECT';
    basePts = 1000 + comboFactor * 180;
    danceState = comboFactor >= 4 ? 'fever' : 'perfect';
  } else if (roll < profile.perfectProb + profile.greatProb) {
    grade = 'GREAT';
    basePts = 700 + comboFactor * 90;
    danceState = 'great';
  } else if (roll < profile.perfectProb + profile.greatProb + profile.coolProb) {
    grade = 'COOL';
    basePts = 450;
    danceState = 'groove';
  } else {
    grade = 'MISS';
    basePts = 0;
    danceState = 'miss';
  }

  return {
    grade,
    points: Math.round(basePts * (isFinishMove ? 2 : 1)),
    danceState,
  };
}

/**
 * Zero-dependency Web Audio engine for Audition 3D.
 *
 * Music modes (picked automatically, best first):
 *  1. `buffer`  – teacher MP3 decoded once, played through ONE AudioContext clock (sample-accurate, phase-locked
 *                 beat grid via first-beat offset, whole-bar seamless loop, loudness normalised).
 *  2. `element` – streaming <audio> fallback when the file cannot be fetched/decoded (CORS, exotic codec).
 *  3. `synth`   – built-in synthesised tracks (kick/snare/hat/bass/pads with reverb + sidechain pump).
 *
 * Mixer buses:  [buffer | synth | drums] -> musicBus (session fade) -> musicVolume (user volume · duck · mute)
 *               -> masterBus -> limiter -> speakers;   sfxGain -> compressor -> masterBus;  voiceGain -> masterBus.
 * NOTE: there is deliberately NO metronome/tick sound while playing — only the music itself.
 */
export type AuditionAudioMode = 'synth' | 'buffer' | 'element';

const MUSIC_BASE_GAIN = 0.52;
const SFX_BASE_GAIN = 0.82;
const VOICE_BASE_GAIN = 1.3;
const ELEMENT_BASE_VOLUME = 0.92;

export type AuditionAudioHealthStatus =
  | 'idle'
  | 'ready'
  | 'fallback_visual'
  | 'retrying';

export class AuditionBeatAudioEngine {
  private ctx: AudioContext | null = null;
  private masterBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicVolume: GainNode | null = null;
  private bassBus: GainNode | null = null;
  private padBus: GainNode | null = null;
  private drumBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private track: AuditionTrackSpec = AUDITION_TRACKS[0];
  private paceMode: AuditionPaceMode = 'normal';
  private schedulerId: number | null = null;
  private isPlaying = false;
  private muted = false;
  private offsetMs = 0;
  private mode: AuditionAudioMode = 'synth';

  private volumes = { music: 1, sfx: 1, voice: 0.35 };
  private duckLevel = 1;
  private duckTimer: number | null = null;

  // Streaming <audio> fallback + lobby preview
  private audioEl: HTMLAudioElement | null = null;
  private previewAudioEl: HTMLAudioElement | null = null;
  private customBlobUrls: string[] = [];
  private customRecoveryStage = 0;

  // Decoded-buffer playback (single clock)
  private decoded: {
    url: string;
    buffer: AudioBuffer;
    gain: number;
    autoGrid?: AutoBeatGridResult | null;
  } | null = null;
  private preparing = new Map<string, Promise<boolean>>();
  private source: AudioBufferSourceNode | null = null;
  private trackGain: GainNode | null = null;
  private loopRegion: AuditionLoopRegion | null = null;
  private firstBeatSec = 0;
  private activeBpm = 110;
  private songPlan: AuditionSongDurationPlan = computeEffectiveSongDurationSec({
    isTeacherTrack: false,
    bpm: 92,
  });
  private outroStarted = false;
  private songFinished = false;
  private isPreviewLoop = false;
  private audioHealthStatus: AuditionAudioHealthStatus = 'idle';
  private audioStatusListener:
    | ((status: AuditionAudioHealthStatus, reason?: string) => void)
    | null = null;

  public setAudioStatusListener(
    cb: ((status: AuditionAudioHealthStatus, reason?: string) => void) | null
  ): void {
    this.audioStatusListener = cb;
  }

  public getAudioHealthStatus(): AuditionAudioHealthStatus {
    return this.audioHealthStatus;
  }

  private emitAudioStatus(status: AuditionAudioHealthStatus, reason?: string): void {
    this.audioHealthStatus = status;
    this.audioStatusListener?.(status, reason);
  }

  // Voice clips (recorded pronunciations)
  private voiceBuffers = new Map<string, AudioBuffer>();
  private voiceSource: AudioBufferSourceNode | null = null;

  // Shared timeline (all modes): songTime = sessionStartPos + (ctx.now - sessionStartCtxTime)
  private sessionStartCtxTime = 0;
  private sessionStartPos = 0;
  private pausedSongTime = 0;
  private pausedBeatFloat = 0;
  private nextNoteBeat = 0;

  private getBeatDurationSec(): number {
    // Locked to the song's effective 1.0x BPM (auto-detected for legacy unsynced uploads)
    return 60 / Math.max(58, this.activeBpm);
  }

  private getOutputLatencySec(): number {
    const c = this.ctx as (AudioContext & { outputLatency?: number }) | null;
    if (!c) return 0;
    const v = c.outputLatency ?? c.baseLatency ?? 0;
    return Number.isFinite(v) ? Math.max(0, Math.min(0.35, v)) : 0;
  }

  private currentSongTime(): number {
    if (!this.ctx) return this.pausedSongTime;
    return this.sessionStartPos + (this.ctx.currentTime - this.sessionStartCtxTime);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      const ctx = new AudioCtor();
      this.ctx = ctx;

      // Master: gain -> soft limiter -> speakers (prevents clipping when music + SFX + voice stack up)
      this.masterBus = ctx.createGain();
      if (typeof ctx.createDynamicsCompressor === 'function') {
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -5;
        limiter.knee.value = 5;
        limiter.ratio.value = 14;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.18;
        this.masterBus.connect(limiter);
        limiter.connect(ctx.destination);
      } else {
        this.masterBus.connect(ctx.destination);
      }

      // Music chain
      this.musicVolume = ctx.createGain();
      this.musicVolume.connect(this.masterBus);
      this.musicBus = ctx.createGain();
      this.musicBus.connect(this.musicVolume);
      this.drumBus = ctx.createGain();
      this.drumBus.connect(this.musicBus);
      this.bassBus = ctx.createGain();
      this.bassBus.connect(this.musicBus);
      this.padBus = ctx.createGain();
      this.padBus.connect(this.musicBus);

      // Reverb (generated impulse response) for pads / plucks / snare tail
      this.reverbSend = ctx.createGain();
      this.reverbSend.gain.value = 0.34;
      if (typeof ctx.createConvolver === 'function') {
        const convolver = ctx.createConvolver();
        const irLength = Math.floor(ctx.sampleRate * 1.5);
        const ir = ctx.createBuffer(2, irLength, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const data = ir.getChannelData(ch);
          for (let i = 0; i < irLength; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLength, 2.7);
          }
        }
        convolver.buffer = ir;
        const reverbReturn = ctx.createGain();
        reverbReturn.gain.value = 0.55;
        this.reverbSend.connect(convolver);
        convolver.connect(reverbReturn);
        reverbReturn.connect(this.musicBus);
      }
      this.padBus.connect(this.reverbSend);

      // Shared white-noise buffer for drums
      const noiseLen = ctx.sampleRate * 2;
      this.noiseBuffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      const noiseData = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) noiseData[i] = Math.random() * 2 - 1;

      // SFX chain (compressor keeps Spacebar strike crisp over loud songs)
      this.sfxGain = ctx.createGain();
      if (typeof ctx.createDynamicsCompressor === 'function') {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.knee.value = 12;
        comp.ratio.value = 4;
        comp.attack.value = 0.002;
        comp.release.value = 0.12;
        this.sfxGain.connect(comp);
        comp.connect(this.masterBus);
      } else {
        this.sfxGain.connect(this.masterBus);
      }

      // Voice chain
      this.voiceGain = ctx.createGain();
      this.voiceGain.connect(this.masterBus);

      this.applyVolumes(0);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private applyVolumes(timeConstant = 0.03): void {
    const ctx = this.ctx;
    if (ctx) {
      const now = ctx.currentTime;
      this.musicVolume?.gain.setTargetAtTime(
        this.muted ? 0 : MUSIC_BASE_GAIN * this.volumes.music * this.duckLevel,
        now,
        timeConstant
      );
      this.sfxGain?.gain.setTargetAtTime(
        this.muted ? 0 : SFX_BASE_GAIN * this.volumes.sfx,
        now,
        timeConstant
      );
      this.voiceGain?.gain.setTargetAtTime(
        this.muted ? 0 : VOICE_BASE_GAIN * this.volumes.voice,
        now,
        timeConstant
      );
    }
    const elementVol = this.getElementVolume();
    if (this.audioEl) this.audioEl.volume = elementVol;
    if (this.previewAudioEl) this.previewAudioEl.volume = elementVol;
  }

  private getElementVolume(): number {
    if (this.muted) return 0;
    return Math.max(0, Math.min(1, ELEMENT_BASE_VOLUME * this.volumes.music * this.duckLevel));
  }

  /** Call synchronously inside the user's click so iOS/Safari allow audio later (after async loading). */
  public unlockAudio(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore
    }
  }

  // ----------------------------------------------------------------------------------------------
  // Mixer
  // ----------------------------------------------------------------------------------------------

  public setMusicVolume(volume: number): void {
    this.volumes.music = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
    this.applyVolumes();
  }

  public setSfxVolume(volume: number): void {
    this.volumes.sfx = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
    this.applyVolumes();
  }

  public setVoiceVolume(volume: number): void {
    this.volumes.voice = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.35));
    this.applyVolumes();
  }

  /** Lowers the music while a vocabulary word is spoken, then eases it back. */
  public duckMusic(level: number = AUDITION_DUCK_LEVEL, holdMs = 1400): void {
    this.duckLevel = Math.max(0.1, Math.min(1, level));
    this.applyVolumes(0.04);
    if (this.duckTimer !== null) window.clearTimeout(this.duckTimer);
    this.duckTimer = window.setTimeout(() => this.releaseDuck(), Math.max(200, holdMs));
  }

  public releaseDuck(): void {
    if (this.duckTimer !== null) {
      window.clearTimeout(this.duckTimer);
      this.duckTimer = null;
    }
    if (this.duckLevel === 1) return;
    this.duckLevel = 1;
    this.applyVolumes(0.22);
  }

  public setOffsetMs(offsetMs: number): void {
    this.offsetMs = Math.max(-250, Math.min(250, offsetMs));
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyVolumes(0.02);
  }

  // ----------------------------------------------------------------------------------------------
  // Loading
  // ----------------------------------------------------------------------------------------------

  /**
   * Downloads (cached) + decodes the track so the game can start on a single sample-accurate clock.
   * Resolves with the mode that will be used. Never rejects.
   */
  public prepareTrack(
    track: AuditionTrackSpec,
    onProgress?: (fraction: number) => void
  ): Promise<AuditionAudioMode> {
    const url = track.audioUrl?.trim();
    if (!url) {
      this.emitAudioStatus('idle');
      onProgress?.(1);
      return Promise.resolve('synth');
    }
    if (this.decoded?.url === url) {
      this.emitAudioStatus('ready');
      onProgress?.(1);
      return Promise.resolve('buffer');
    }
    let pending = this.preparing.get(url);
    if (!pending) {
      pending = this.decodeTrack(url, onProgress).finally(() => {
        this.preparing.delete(url);
      });
      this.preparing.set(url, pending);
    }
    return pending.then((ok) => {
      onProgress?.(1);
      return ok ? 'buffer' : 'element';
    });
  }

  private async decodeTrack(
    url: string,
    onProgress?: (fraction: number) => void
  ): Promise<boolean> {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return false;
      const bytes = await fetchAssetBuffer(url, {
        sizeHint: 4 * 1024 * 1024,
        onProgress: (p) => onProgress?.(p.fraction * 0.85),
      });
      onProgress?.(0.88);
      const audioBuffer = await ctx.decodeAudioData(bytes.slice(0));
      const channels: Float32Array[] = [audioBuffer.getChannelData(0)];
      if (audioBuffer.numberOfChannels > 1) channels.push(audioBuffer.getChannelData(1));
      let autoGrid: AutoBeatGridResult | null = null;
      try {
        autoGrid = analyzeAuditionAudioBuffer(audioBuffer);
      } catch {
        autoGrid = null;
      }
      this.decoded = {
        url,
        buffer: audioBuffer,
        gain: computeNormalizeGain(measureRms(channels)),
        autoGrid,
      };
      return true;
    } catch {
      return false;
    }
  }

  /** Duration (s) of the currently decoded song, if any. */
  public getDecodedDurationSec(): number | null {
    return this.decoded?.buffer.duration ?? null;
  }

  /** Effective BPM for the active track (uses runtime auto-detection for legacy unsynced songs). */
  public getActiveBpm(): number {
    return this.activeBpm;
  }

  /** Auto-detected preview start (chorus) for the decoded song, if available. */
  public getDecodedPreviewStartSec(url?: string | null): number | null {
    if (!this.decoded?.autoGrid || this.decoded.autoGrid.method !== 'auto') return null;
    if (url && this.decoded.url !== url.trim()) return null;
    return this.decoded.autoGrid.previewStartSec > 0 ? this.decoded.autoGrid.previewStartSec : null;
  }

  // ----------------------------------------------------------------------------------------------
  // Transport
  // ----------------------------------------------------------------------------------------------

  private clearScheduler(): void {
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  private beginFadeIn(seconds: number): void {
    if (!this.ctx || !this.musicBus) return;
    const now = this.ctx.currentTime;
    const g = this.musicBus.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(0.0001, now);
    g.linearRampToValueAtTime(1, now + Math.max(0.02, seconds));
  }

  private fadeOutBus(seconds: number): void {
    if (!this.ctx || !this.musicBus) return;
    const now = this.ctx.currentTime;
    const g = this.musicBus.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0.0001, g.value), now);
    g.linearRampToValueAtTime(0.0001, now + Math.max(0.02, seconds));
  }

  private stopSource(fadeSeconds: number): void {
    const src = this.source;
    const tg = this.trackGain;
    this.source = null;
    this.trackGain = null;
    if (!src || !this.ctx) return;
    try {
      src.stop(this.ctx.currentTime + fadeSeconds + 0.03);
    } catch {
      // already stopped
    }
    src.onended = () => {
      try {
        src.disconnect();
        tg?.disconnect();
      } catch {
        // ignore
      }
    };
  }

  private launchBufferSource(ctx: AudioContext, songPos: number, when: number): void {
    const decoded = this.decoded;
    const region = this.loopRegion;
    if (!decoded || !region || !this.musicBus) return;
    const src = ctx.createBufferSource();
    src.buffer = decoded.buffer;
    if (this.songPlan.shouldLoop) {
      src.loop = true;
      src.loopStart = region.loopStartSec;
      src.loopEnd = region.loopEndSec;
    } else {
      src.loop = false;
    }
    const tg = ctx.createGain();
    tg.gain.value = decoded.gain;
    src.connect(tg);
    tg.connect(this.musicBus);
    const startOffset = src.loop
      ? wrapSongTimeToLoop(songPos, region)
      : Math.max(0, Math.min(Math.max(0, decoded.buffer.duration - 0.1), songPos));
    src.start(when, startOffset);
    this.source = src;
    this.trackGain = tg;
    this.sessionStartCtxTime = when;
    this.sessionStartPos = songPos;
  }

  public start(
    track: AuditionTrackSpec,
    offsetMs = 0,
    options?: { paceMode?: AuditionPaceMode; isPreview?: boolean }
  ): void {
    this.hardStop();
    this.track = track;
    this.offsetMs = Math.max(-250, Math.min(250, offsetMs));
    this.paceMode = options?.paceMode ?? 'normal';
    this.isPreviewLoop = Boolean(options?.isPreview);
    this.outroStarted = false;
    this.songFinished = false;
    this.customRecoveryStage = 0;
    this.firstBeatSec = 0;
    this.activeBpm = Math.max(58, Number(track.bpm) || 110);
    this.loopRegion = null;
    this.pausedBeatFloat = 0;
    this.pausedSongTime = 0;
    this.nextNoteBeat = 0;

    const ctx = this.ensureContext();
    this.isPlaying = true;
    const url = track.audioUrl?.trim();

    if (url && ctx && this.decoded?.url === url) {
      this.mode = 'buffer';
      const buffer = this.decoded.buffer;
      const isUnsyncedLegacy = Boolean(
        track.isTeacherTrack &&
          !(track.firstBeatOffsetMs && track.firstBeatOffsetMs > 0) &&
          !(track.previewStartSec && track.previewStartSec > 0)
      );
      const autoGrid = this.decoded.autoGrid;
      const useAutoGrid = Boolean(
        isUnsyncedLegacy &&
          autoGrid &&
          autoGrid.method === 'auto' &&
          autoGrid.confidence >= 0.25
      );
      this.activeBpm = useAutoGrid
        ? Math.max(58, autoGrid!.bpm)
        : Math.max(58, Number(track.bpm) || 110);
      const firstBeat = Math.min(
        Math.max(
          0,
          useAutoGrid ? autoGrid!.firstBeatSec : (track.firstBeatOffsetMs ?? 0) / 1000
        ),
        Math.max(0, buffer.duration - 0.5)
      );
      this.firstBeatSec = firstBeat;
      this.songPlan = computeEffectiveSongDurationSec({
        isTeacherTrack: true,
        bpm: this.activeBpm,
        firstBeatSec: firstBeat,
        decodedDurationSec: buffer.duration,
        playEndSec: track.playEndSec ?? null,
      });
      this.loopRegion =
        this.songPlan.loopRegion ??
        computeAuditionLoopRegion(buffer.duration, firstBeat, this.activeBpm);
      // Start slightly before beat 1 so skipped silence never delays the intro
      const lead = Math.min(firstBeat, 0.6);
      this.launchBufferSource(ctx, firstBeat - lead, ctx.currentTime + 0.08);
      this.beginFadeIn(0.4);
      this.emitAudioStatus('ready');
      return;
    }

    if (url && typeof Audio !== 'undefined') {
      this.startElementMode(ctx, track, url);
      return;
    }

    if (url) {
      this.emitAudioStatus(
        'fallback_visual',
        'Không tải được file nhạc — đang bật chế độ nhịp thị giác theo BPM.'
      );
    } else {
      this.emitAudioStatus('idle');
    }
    this.startSynthMode(ctx);
  }

  private startSynthMode(ctx: AudioContext | null): void {
    this.mode = 'synth';
    this.disposeCustomAudioElement();
    this.firstBeatSec = 0;
    this.activeBpm = Math.max(58, Number(this.track.bpm) || 110);
    this.songPlan = computeEffectiveSongDurationSec({
      isTeacherTrack: false,
      bpm: this.activeBpm,
    });
    if (!ctx) return;
    this.sessionStartPos = 0;
    this.sessionStartCtxTime = ctx.currentTime + 0.05;
    this.nextNoteBeat = 0;
    this.beginFadeIn(0.45);
    this.clearScheduler();
    this.schedulerId = window.setInterval(() => this.schedulerTick(), 25);
  }

  private startElementMode(ctx: AudioContext | null, track: AuditionTrackSpec, url: string): void {
    this.mode = 'element';
    this.firstBeatSec = Math.max(0, (track.firstBeatOffsetMs ?? 0) / 1000);
    this.songPlan = computeEffectiveSongDurationSec({
      isTeacherTrack: true,
      bpm: track.bpm,
      firstBeatSec: this.firstBeatSec,
      decodedDurationSec: null,
      playEndSec: track.playEndSec ?? null,
    });
    const audio = new Audio(resolveAuditionAssetFetchUrl(url));
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = this.getElementVolume();
    audio.playbackRate = 1;
    (audio as unknown as { preservesPitch?: boolean }).preservesPitch = true;
    (audio as unknown as { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
    audio.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        this.songPlan = computeEffectiveSongDurationSec({
          isTeacherTrack: true,
          bpm: track.bpm,
          firstBeatSec: this.firstBeatSec,
          decodedDurationSec: audio.duration,
          playEndSec: track.playEndSec ?? null,
        });
        audio.loop = this.songPlan.shouldLoop;
      }
    });
    this.audioEl = audio;

    audio.addEventListener('playing', () => {
      if (this.isPlaying && this.audioEl === audio) {
        this.emitAudioStatus('ready');
      }
    });
    audio.onerror = () => {
      if (!this.isPlaying || this.audioEl !== audio || !track.audioUrl) return;
      const stage = this.customRecoveryStage;
      this.customRecoveryStage += 1;
      if (stage >= 2) {
        // Graceful visual-rhythm fallback if the remote URL is unreachable
        this.emitAudioStatus(
          'fallback_visual',
          'Không tải được file nhạc — đang bật chế độ nhịp thị giác theo BPM.'
        );
        this.startSynthMode(ctx);
        return;
      }
      void recoverPlayableAudioSrc(track.audioUrl, stage).then((res) => {
        if (!this.isPlaying || this.audioEl !== audio || !res) {
          if (this.isPlaying && this.audioEl === audio && !res) {
            this.emitAudioStatus(
              'fallback_visual',
              'Không tải được file nhạc — đang bật chế độ nhịp thị giác theo BPM.'
            );
            this.startSynthMode(ctx);
          }
          return;
        }
        if (res.isObjectUrl) {
          this.customBlobUrls.push(res.src);
        }
        audio.src = res.src;
        audio.playbackRate = 1;
        void audio.play().catch(() => {
          if (this.isPlaying && this.audioEl === audio) {
            this.emitAudioStatus(
              'fallback_visual',
              'Trình duyệt chặn phát audio tự động — đang bật chế độ nhịp thị giác.'
            );
            this.startSynthMode(ctx);
          }
        });
      });
    };

    void audio.play().catch(() => {
      if (this.isPlaying && this.audioEl === audio) {
        this.emitAudioStatus(
          'fallback_visual',
          'Không phát được file nhạc — đang bật chế độ nhịp thị giác theo BPM.'
        );
        this.startSynthMode(ctx);
      }
    });
  }

  public async retryTrackAudio(
    track: AuditionTrackSpec,
    offsetMs: number,
    _paceMode: AuditionPaceMode
  ): Promise<boolean> {
    const url = track.audioUrl?.trim();
    if (!url) {
      this.emitAudioStatus('idle');
      return true;
    }
    this.emitAudioStatus('retrying');
    this.customRecoveryStage = 0;
    if (this.decoded?.url === url) {
      this.decoded = null;
    }
    const nextMode = await this.prepareTrack(track);
    if (nextMode === 'buffer') {
      if (this.isPlaying) {
        const ctx = this.ensureContext();
        if (ctx && this.decoded?.url === url) {
          this.clearScheduler();
          this.disposeCustomAudioElement();
          this.mode = 'buffer';
          this.offsetMs = offsetMs;
          const lead = Math.min(this.firstBeatSec, 0.6);
          this.launchBufferSource(ctx, this.firstBeatSec - lead, ctx.currentTime + 0.05);
          this.beginFadeIn(0.25);
        }
      }
      this.emitAudioStatus('ready');
      return true;
    }
    if (typeof Audio !== 'undefined' && this.isPlaying) {
      const ctx = this.ensureContext();
      this.clearScheduler();
      this.startElementMode(ctx, track, url);
      return true;
    }
    this.emitAudioStatus(
      'fallback_visual',
      'Vẫn chưa tải được audio — tiếp tục chơi với nhịp thị giác theo BPM.'
    );
    return false;
  }

  /** Stops everything immediately (used before starting a new session). */
  private hardStop(): void {
    this.isPlaying = false;
    this.clearScheduler();
    this.stopSource(0.02);
    this.disposeCustomAudioElement();
    this.stopPreview();
    this.stopVoice();
  }

  public pause(): void {
    if (!this.isPlaying) return;
    this.pausedBeatFloat = this.getCurrentBeatFloat();
    this.pausedSongTime =
      this.mode === 'element' ? (this.audioEl?.currentTime ?? this.pausedSongTime) : this.currentSongTime();
    this.isPlaying = false;
    this.clearScheduler();
    if (this.mode === 'buffer') {
      this.fadeOutBus(0.06);
      this.stopSource(0.06);
    } else if (this.mode === 'synth') {
      this.fadeOutBus(0.06);
    } else if (this.audioEl) {
      this.audioEl.pause();
    }
  }

  public resume(): void {
    if (this.isPlaying) return;
    const ctx = this.ensureContext();
    this.isPlaying = true;
    if (this.mode === 'element') {
      if (this.audioEl) {
        this.audioEl.playbackRate = 1;
        void this.audioEl.play().catch(() => undefined);
      }
      return;
    }
    if (!ctx) return;
    if (this.mode === 'buffer') {
      this.launchBufferSource(ctx, this.pausedSongTime, ctx.currentTime + 0.05);
      this.beginFadeIn(0.18);
      return;
    }
    this.sessionStartPos = 0;
    this.sessionStartCtxTime = ctx.currentTime - this.pausedSongTime;
    this.nextNoteBeat = Math.ceil(this.pausedBeatFloat * 2) / 2;
    this.beginFadeIn(0.18);
    this.clearScheduler();
    this.schedulerId = window.setInterval(() => this.schedulerTick(), 25);
  }

  /** Stops playback with a short fade so exits / game-over never click or cut off abruptly. */
  public stop(fadeMs = 90): void {
    const fade = Math.max(0, fadeMs) / 1000;
    const wasActive = this.isPlaying;
    this.isPlaying = false;
    this.clearScheduler();
    if (wasActive && fade > 0) {
      this.fadeOutBus(fade);
    }
    this.stopSource(fade);
    this.disposeCustomAudioElement(fade > 0 ? fadeMs : 0);
    this.stopPreview(fade > 0 ? Math.min(fadeMs, 200) : 0);
    this.stopVoice();
  }

  /** Releases decoded audio + closes the AudioContext (call when leaving the game for good). */
  public dispose(): void {
    this.hardStop();
    this.releaseDuck();
    this.decoded = null;
    this.preparing.clear();
    this.voiceBuffers.clear();
    const ctx = this.ctx;
    this.ctx = null;
    this.masterBus = null;
    this.musicBus = null;
    this.musicVolume = null;
    this.bassBus = null;
    this.padBus = null;
    this.drumBus = null;
    this.reverbSend = null;
    this.sfxGain = null;
    this.voiceGain = null;
    this.noiseBuffer = null;
    if (ctx) {
      void ctx.close().catch(() => undefined);
    }
  }

  // ----------------------------------------------------------------------------------------------
  // Lobby preview (starts at the teacher's chosen chorus point, fades in/out)
  // ----------------------------------------------------------------------------------------------

  public previewUrl(url: string, _paceMode: AuditionPaceMode = 'normal', startSec = 0): void {
    this.stopPreview();
    if (!url.trim() || typeof Audio === 'undefined') return;
    const audio = new Audio(resolveAuditionAssetFetchUrl(url));
    const resolvedStart =
      startSec > 0 ? startSec : (this.getDecodedPreviewStartSec(url) ?? 0);
    const jumpTo = Math.max(0, resolvedStart);
    audio.loop = true;
    audio.volume = 0;
    audio.playbackRate = 1;
    (audio as unknown as { preservesPitch?: boolean }).preservesPitch = true;
    (audio as unknown as { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
    audio.addEventListener('loadedmetadata', () => {
      if (jumpTo > 0 && jumpTo < (audio.duration || 0) - 2) {
        audio.currentTime = jumpTo;
      }
    });
    audio.addEventListener('timeupdate', () => {
      if (jumpTo > 0 && audio.currentTime > jumpTo + 30) {
        audio.currentTime = jumpTo;
      }
    });
    this.previewAudioEl = audio;
    audio.addEventListener('playing', () => {
      if (this.previewAudioEl === audio) {
        this.emitAudioStatus('ready');
      }
    });
    audio.onerror = () => {
      if (this.previewAudioEl === audio) {
        this.emitAudioStatus(
          'fallback_visual',
          'Không tải được bản nghe thử — có thể bấm Thử tải audio hoặc chơi bằng nhịp thị giác.'
        );
      }
    };
    void audio.play().catch(() => {
      if (this.previewAudioEl === audio) {
        this.emitAudioStatus(
          'fallback_visual',
          'Trình duyệt chưa phát được bản nghe thử — đang dùng chế độ nhịp thị giác.'
        );
      }
    });
    this.rampElementVolume(audio, () => this.getElementVolume(), 420);
  }

  private rampElementVolume(
    audio: HTMLAudioElement,
    target: () => number,
    durationMs: number
  ): void {
    const startedAt = performance.now();
    const startVol = audio.volume;
    const timer = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - startedAt) / Math.max(30, durationMs));
      try {
        audio.volume = Math.max(0, Math.min(1, startVol + (target() - startVol) * t));
      } catch {
        window.clearInterval(timer);
        return;
      }
      if (t >= 1) window.clearInterval(timer);
    }, 30);
  }

  private fadeOutAndDispose(audio: HTMLAudioElement, fadeMs: number): void {
    const startedAt = performance.now();
    const startVol = audio.volume;
    const timer = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - startedAt) / Math.max(30, fadeMs));
      try {
        audio.volume = Math.max(0, startVol * (1 - t));
      } catch {
        // ignore
      }
      if (t >= 1) {
        window.clearInterval(timer);
        try {
          audio.pause();
          audio.src = '';
        } catch {
          // ignore cleanup error
        }
      }
    }, 30);
  }

  public stopPreview(fadeMs = 0): void {
    const audio = this.previewAudioEl;
    this.previewAudioEl = null;
    if (!audio) return;
    if (fadeMs > 0) {
      this.fadeOutAndDispose(audio, fadeMs);
      return;
    }
    try {
      audio.pause();
      audio.src = '';
    } catch {
      // ignore cleanup error
    }
  }

  private disposeCustomAudioElement(fadeMs = 0): void {
    const audio = this.audioEl;
    this.audioEl = null;
    if (audio) {
      audio.onerror = null;
      if (fadeMs > 0) {
        this.fadeOutAndDispose(audio, fadeMs);
      } else {
        try {
          audio.pause();
          audio.src = '';
        } catch {
          // ignore cleanup error
        }
      }
    }
    for (const url of this.customBlobUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
    this.customBlobUrls = [];
  }

  // ----------------------------------------------------------------------------------------------
  // Voice clips (recorded pronunciations routed through the mixer + auto-ducking)
  // ----------------------------------------------------------------------------------------------

  public stopVoice(): void {
    const src = this.voiceSource;
    this.voiceSource = null;
    if (!src) return;
    src.onended = null;
    try {
      src.stop();
      src.disconnect();
    } catch {
      // ignore
    }
  }

  /** Resolves true when the clip is playing (false => caller should fall back to the device voice). */
  public async playVoiceClip(url: string): Promise<boolean> {
    if (this.volumes.voice <= 0.005) return true;
    const ctx = this.ensureContext();
    if (!ctx || !this.voiceGain) return false;
    try {
      let buffer = this.voiceBuffers.get(url);
      if (!buffer) {
        const bytes = await fetchAssetBuffer(url, { sizeHint: 32 * 1024 });
        buffer = await ctx.decodeAudioData(bytes.slice(0));
        this.voiceBuffers.set(url, buffer);
        if (this.voiceBuffers.size > 40) {
          const oldest = this.voiceBuffers.keys().next().value;
          if (oldest !== undefined) this.voiceBuffers.delete(oldest);
        }
      }
      this.stopVoice();
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.voiceGain);
      this.voiceSource = src;
      this.duckMusic(AUDITION_DUCK_LEVEL, buffer.duration * 1000 + 300);
      src.onended = () => {
        if (this.voiceSource === src) {
          this.voiceSource = null;
          this.releaseDuck();
        }
      };
      src.start();
      return true;
    } catch {
      return false;
    }
  }

  /** Downloads + decodes one clip. Resolves false when the clip is missing / blocked. */
  public async probeVoiceClip(url: string): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (this.voiceBuffers.has(url)) return true;
    try {
      const bytes = await fetchAssetBuffer(url, { sizeHint: 32 * 1024 });
      this.voiceBuffers.set(url, await ctx.decodeAudioData(bytes.slice(0)));
      return true;
    } catch {
      return false;
    }
  }

  /** Decodes clips ahead of time (one at a time). Stops at the first failure and reports it. */
  public async prefetchVoiceClips(urls: string[]): Promise<boolean> {
    for (const url of urls) {
      if (!(await this.probeVoiceClip(url))) return false;
    }
    return true;
  }

  // ----------------------------------------------------------------------------------------------
  // Clock
  // ----------------------------------------------------------------------------------------------

  public getSongPlan(): AuditionSongDurationPlan {
    return this.songPlan;
  }

  public getSongTimelineInfo(): {
    elapsedSec: number;
    activeDurationSec: number;
    totalDurationSec: number;
    remainingActiveSec: number;
    remainingTotalSec: number;
    progress: number;
    isInOutro: boolean;
    isFinished: boolean;
  } {
    const rawSongSec =
      this.mode === 'element'
        ? this.isPlaying
          ? (this.audioEl?.currentTime ?? this.pausedSongTime)
          : this.pausedSongTime
        : this.isPlaying
          ? this.currentSongTime()
          : this.pausedSongTime;

    const elapsedSec = Math.max(0, rawSongSec - this.firstBeatSec);
    const activeDurationSec = Math.max(10, this.songPlan.activeDurationSec);
    const totalDurationSec = Math.max(activeDurationSec, this.songPlan.totalDurationSec);
    const remainingActiveSec = Math.max(0, activeDurationSec - elapsedSec);
    const remainingTotalSec = Math.max(0, totalDurationSec - elapsedSec);
    const progress = Math.max(0, Math.min(1, elapsedSec / activeDurationSec));
    const isInOutro =
      !this.isPreviewLoop && (this.outroStarted || elapsedSec >= activeDurationSec);
    const isFinished =
      !this.isPreviewLoop && (this.songFinished || elapsedSec >= totalDurationSec);

    return {
      elapsedSec,
      activeDurationSec,
      totalDurationSec,
      remainingActiveSec,
      remainingTotalSec,
      progress,
      isInOutro,
      isFinished,
    };
  }

  /** Triggers a graceful musical ending + volume fade-out as the song finishes. */
  public beginOutro(fadeSec?: number): void {
    if (this.outroStarted) return;
    this.outroStarted = true;
    const dur = Math.max(0.8, fadeSec ?? this.songPlan.outroSec);
    if (this.mode === 'element') {
      if (this.audioEl) {
        this.rampElementVolume(this.audioEl, () => 0, dur * 1000);
      }
      return;
    }
    this.fadeOutBus(dur);
  }

  public getCurrentBeatFloat(): number {
    if (!this.isPlaying) {
      return this.pausedBeatFloat;
    }
    if (this.mode === 'element') {
      const audio = this.audioEl;
      if (audio && !audio.paused && audio.readyState >= 2) {
        return computeBeatFloat({
          songTimeSec: audio.currentTime,
          firstBeatSec: this.firstBeatSec,
          userOffsetSec: this.offsetMs / 1000,
          latencySec: this.getOutputLatencySec(),
          bpm: this.activeBpm,
        });
      }
      // Not audible yet: hold at beat 0 so the intro never counts down before the music starts
      return 0;
    }
    if (!this.ctx) {
      return this.pausedBeatFloat;
    }
    return computeBeatFloat({
      songTimeSec: this.currentSongTime(),
      firstBeatSec: this.firstBeatSec,
      userOffsetSec: this.offsetMs / 1000,
      latencySec: this.getOutputLatencySec(),
      bpm: this.activeBpm,
    });
  }

  public getBeatPulse(): number {
    const beat = this.getCurrentBeatFloat();
    const frac = beat - Math.floor(beat);
    return Math.max(0, 1 - frac * 2.2);
  }

  /**
   * Audition Online intro countdown tick ("READY -> 3 -> 2 -> 1 -> GO!") played during opening warm-up.
   */
  public playIntroCountdownTick(step: '3' | '2' | '1' | 'GO!'): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    if (step === 'GO!') {
      const goNotes = [1046.5, 1318.51, 1567.98];
      goNotes.forEach((hz, idx) => {
        if (!this.sfxGain) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === goNotes.length - 1 ? 'triangle' : 'sine';
        const t = now + idx * 0.018;
        osc.frequency.setValueAtTime(hz, t);
        gain.gain.setValueAtTime(0.24, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.29);
      });
      this.playNoiseBurst(now, 0.1, 5400, 0.16);
      return;
    }

    const baseHz = step === '3' ? 740 : step === '2' ? 830 : 932;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseHz, now);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.095);

    const overtone = ctx.createOscillator();
    const overtoneGain = ctx.createGain();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(baseHz * 2, now);
    overtoneGain.gain.setValueAtTime(0.11, now);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    overtone.connect(overtoneGain);
    overtoneGain.connect(this.sfxGain);
    overtone.start(now);
    overtone.stop(now + 0.07);

    this.playNoiseBurst(now, 0.025, 3600, 0.08);
  }

  /**
   * Replicates the iconic tactile mechanical/arcade Audition Online Spacebar "tách-bụp" strike transient.
   */
  private triggerSpaceBarTransient(startTime: number, intensity = 1): void {
    if (!this.ctx || !this.sfxGain) return;
    const scale = Math.max(0.2, Math.min(1.25, intensity));

    // Tactile punchy body thump ("bụp")
    const body = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    body.type = 'sine';
    body.frequency.setValueAtTime(310, startTime);
    body.frequency.exponentialRampToValueAtTime(78, startTime + 0.028);
    bodyGain.gain.setValueAtTime(0.52 * scale, startTime);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.036);
    body.connect(bodyGain);
    bodyGain.connect(this.sfxGain);
    body.start(startTime);
    body.stop(startTime + 0.04);

    // Tight rim/arcade clave click ("tách")
    const clave = this.ctx.createOscillator();
    const claveGain = this.ctx.createGain();
    clave.type = 'triangle';
    clave.frequency.setValueAtTime(1520, startTime);
    clave.frequency.exponentialRampToValueAtTime(880, startTime + 0.016);
    claveGain.gain.setValueAtTime(0.26 * scale, startTime);
    claveGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.024);
    clave.connect(claveGain);
    claveGain.connect(this.sfxGain);
    clave.start(startTime);
    clave.stop(startTime + 0.028);

    // Crisp dual-band mechanical Spacebar snap
    this.playNoiseBurst(startTime, 0.024, 2850, 0.36 * scale);
    this.playNoiseBurst(startTime, 0.012, 5600, 0.22 * scale);
  }

  public playSpaceStrikeSfx(
    grade: AuditionGrade,
    options?: { perfectChain?: number; isFinishMove?: boolean; isFever?: boolean }
  ): void {
    this.playHitSfx(grade, { ...options, triggeredBySpace: true });
  }

  public playHitSfx(
    grade: AuditionGrade,
    options?: {
      perfectChain?: number;
      isFinishMove?: boolean;
      isFever?: boolean;
      triggeredBySpace?: boolean;
    }
  ): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const triggeredBySpace = options?.triggeredBySpace !== false;
    const chain = Math.min(10, Math.max(0, (options?.perfectChain ?? 1) - 1));
    const pitchFactor = Math.pow(2, chain / 12); // Escalates +1 semitone per consecutive PERFECT!

    if (grade === 'MISS') {
      if (triggeredBySpace) {
        this.triggerSpaceBarTransient(now, 0.55);
      }
      // Audition filtered descending scratch/buzz
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(56, now + 0.26);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(950, now);
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.29);
      this.playNoiseBurst(now, 0.13, 1300, 0.16);
      return;
    }

    if (triggeredBySpace) {
      const strikeIntensity =
        grade === 'PERFECT' || grade === 'GREAT' ? 1.0 : grade === 'COOL' ? 0.85 : 0.6;
      this.triggerSpaceBarTransient(now, strikeIntensity);
    }

    if (grade === 'PERFECT') {
      // Iconic Audition crystalline bell triad (instant tight attack + metallic partial)
      const bellChord = [1046.5, 1567.98, 2093.0];
      bellChord.forEach((hz, idx) => {
        if (!this.sfxGain) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === 1 ? 'triangle' : 'sine';
        const t = now + idx * 0.014;
        osc.frequency.setValueAtTime(hz * pitchFactor, t);
        gain.gain.setValueAtTime(0.26, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.37);
      });

      // Inharmonic crystal bell overtone partial (2.756x)
      const bellOver = ctx.createOscillator();
      const bellOverGain = ctx.createGain();
      bellOver.type = 'sine';
      bellOver.frequency.setValueAtTime(1046.5 * 2.756 * pitchFactor, now);
      bellOverGain.gain.setValueAtTime(0.095, now);
      bellOverGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      bellOver.connect(bellOverGain);
      bellOverGain.connect(this.sfxGain);
      bellOver.start(now);
      bellOver.stop(now + 0.17);

      // Rising sparkle tail notes
      [1318.51, 1567.98, 2093.0].forEach((hz, idx) => {
        if (!this.sfxGain) return;
        const shimmer = ctx.createOscillator();
        const shimmerGain = ctx.createGain();
        shimmer.type = 'sine';
        const t = now + 0.02 + idx * 0.018;
        shimmer.frequency.setValueAtTime(hz * pitchFactor, t);
        shimmerGain.gain.setValueAtTime(0.14, t);
        shimmerGain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        shimmer.connect(shimmerGain);
        shimmerGain.connect(this.sfxGain);
        shimmer.start(t);
        shimmer.stop(t + 0.21);
      });

      this.playNoiseBurst(now, 0.11, 6800, 0.16);

      if (options?.isFinishMove || options?.isFever) {
        const sub = ctx.createOscillator();
        const subGain = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(135, now);
        sub.frequency.exponentialRampToValueAtTime(42, now + 0.34);
        subGain.gain.setValueAtTime(0.48, now);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.37);
        sub.connect(subGain);
        subGain.connect(this.sfxGain);
        sub.start(now);
        sub.stop(now + 0.38);
        this.playNoiseBurst(now, 0.22, 3600, 0.16);
      }
      return;
    }

    if (grade === 'GREAT') {
      [987.77, 1318.51].forEach((hz, idx) => {
        if (!this.sfxGain) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const t = now + (idx === 0 ? 0.008 : 0.036);
        osc.frequency.setValueAtTime(hz, t);
        gain.gain.setValueAtTime(0.24, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.25);
      });
      const harmonic = ctx.createOscillator();
      const harmonicGain = ctx.createGain();
      harmonic.type = 'sine';
      harmonic.frequency.setValueAtTime(1975.53, now + 0.008);
      harmonicGain.gain.setValueAtTime(0.09, now + 0.008);
      harmonicGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      harmonic.connect(harmonicGain);
      harmonicGain.connect(this.sfxGain);
      harmonic.start(now + 0.008);
      harmonic.stop(now + 0.17);
      this.playNoiseBurst(now, 0.06, 4800, 0.1);
      return;
    }

    if (grade === 'COOL') {
      [783.99, 1046.5].forEach((hz, idx) => {
        if (!this.sfxGain) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t = now + (idx === 0 ? 0.008 : 0.032);
        osc.frequency.setValueAtTime(hz, t);
        gain.gain.setValueAtTime(0.21, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.19);
      });
      return;
    }

    // BAD: muted low dull tone
    const badOsc = ctx.createOscillator();
    const badGain = ctx.createGain();
    badOsc.type = 'sine';
    badOsc.frequency.setValueAtTime(240, now);
    badOsc.frequency.exponentialRampToValueAtTime(165, now + 0.14);
    badGain.gain.setValueAtTime(0.16, now);
    badGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    badOsc.connect(badGain);
    badGain.connect(this.sfxGain);
    badOsc.start(now);
    badOsc.stop(now + 0.16);
  }

  public playKeyTick(isCorrect: boolean, keyIndex = 0): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const pentatonicHz = [587.33, 659.25, 783.99, 880, 987.77, 1174.66, 1318.51];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isCorrect ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(
      isCorrect ? pentatonicHz[Math.abs(keyIndex) % pentatonicHz.length] : 185,
      now
    );
    gain.gain.setValueAtTime(isCorrect ? 0.14 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isCorrect ? 0.055 : 0.09));
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  public playWordReadyCue(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    [1318.51, 1760].forEach((hz, i) => {
      if (!this.sfxGain) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }

  public playLevelUpSfx(level: number): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const base = 440 + Math.min(8, level) * 28;
    [base, base * 1.25, base * 1.5].forEach((hz, i) => {
      if (!this.sfxGain) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  public playFinishMoveAlertSfx(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    this.playNoiseBurst(now, 0.22, 2400, 0.18);
    [587.33, 880, 1174.66].forEach((hz, i) => {
      if (!this.sfxGain) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.19);
    });
  }

  public playFeverStartSfx(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(330, now);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.34);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public playMatchFinishSfx(didWin: boolean): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const notes = didWin
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
      : [440, 523.25, 659.25, 783.99];
    notes.forEach((hz, i) => {
      if (!this.sfxGain) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.085;
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.44);
    });
    if (didWin) {
      this.playNoiseBurst(now + 0.1, 0.55, 1900, 0.14);
    }
  }

  // ----------------------------------------------------------------------------------------------
  // Built-in synth tracks (kick / snare / hat / bass / pads with reverb + sidechain pump)
  // ----------------------------------------------------------------------------------------------

  private playNoiseBurst(startTime: number, duration: number, cutoffHz: number, volume: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cutoffHz;
    filter.Q.value = 1.2;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(startTime);
  }

  private schedulerTick(): void {
    if (!this.isPlaying || !this.ctx || this.mode !== 'synth') return;

    const lookAheadSec = 0.12;
    const beatDur = this.getBeatDurationSec();
    const currentBeat = (this.ctx.currentTime - this.sessionStartCtxTime) / beatDur;

    while (this.nextNoteBeat <= currentBeat + lookAheadSec / beatDur) {
      const audioTime = this.sessionStartCtxTime + this.nextNoteBeat * beatDur;
      if (audioTime >= this.ctx.currentTime - 0.02) {
        this.scheduleEighthStep(Math.round(this.nextNoteBeat * 2), audioTime);
      }
      this.nextNoteBeat += 0.5;
    }
  }

  private scheduleEighthStep(stepIdx: number, time: number): void {
    if (!this.ctx) return;

    if (!this.isPreviewLoop && this.songPlan.mainBars !== null) {
      const mainSteps = this.songPlan.mainBars * 8;
      const outroBars = this.songPlan.outroBars ?? 2;
      const endSteps = (this.songPlan.mainBars + outroBars) * 8;
      if (stepIdx >= endSteps) {
        this.songFinished = true;
        return;
      }
      // Natural musical outro: drop drums/bass, sustain warm final tonic chord & fade out
      if (stepIdx >= mainSteps) {
        if (stepIdx === mainSteps) {
          this.outroStarted = true;
          const tonicHz = this.track.chordRootsHz[0] ?? 261.63;
          this.triggerOutroChord(time, tonicHz, Math.max(1.8, this.songPlan.outroSec));
          this.fadeOutBus(Math.max(1.2, this.songPlan.outroSec));
        }
        return;
      }
    }

    const subInBar = ((stepIdx % 8) + 8) % 8; // 8 eighth-notes per 4/4 measure
    const barIdx = Math.floor(stepIdx / 8);
    const trackBpm = Math.max(58, this.activeBpm);
    const energetic = trackBpm >= 120 || this.paceMode === 'fast' || this.paceMode === 'crazy';

    // Kick on beats 1 & 3 (plus upbeat kick on high speed/BPM)
    if (subInBar === 0 || subInBar === 4 || (energetic && subInBar === 6)) {
      this.triggerKick(time);
    }
    // Snare/clap on beats 2 & 4
    if (subInBar === 2 || subInBar === 6) {
      this.triggerSnare(time);
    }
    // Hi-hat: closed on eighths, open hat on the off-beat before the bar turns
    if (subInBar === 7) {
      this.triggerHat(time, 0.07, true);
    } else if (subInBar % 2 === 1 || trackBpm >= 105) {
      this.triggerHat(time, subInBar % 2 === 1 ? 0.085 : 0.04, false);
    }
    // Groove synth bass
    this.triggerBass(time, this.track.bassLineHz[subInBar % this.track.bassLineHz.length]);

    // Extra K-pop synth pluck arp on fast/crazy speeds
    if ((this.paceMode === 'fast' || this.paceMode === 'crazy') && subInBar % 2 === 1) {
      const rootHz = this.track.chordRootsHz[barIdx % this.track.chordRootsHz.length];
      this.triggerPluck(time, rootHz * 2);
    }

    // Lush chord pad on beat 1 of each bar
    if (subInBar === 0) {
      const rootHz = this.track.chordRootsHz[barIdx % this.track.chordRootsHz.length];
      this.triggerChord(time, rootHz);
    }
  }

  /** Short filtered noise hit, returns the output gain so callers can also send it to the reverb. */
  private noiseHit(
    time: number,
    duration: number,
    filterType: 'highpass' | 'bandpass' | 'lowpass',
    freq: number,
    q: number,
    volume: number,
    dest: AudioNode
  ): GainNode | null {
    if (!this.ctx || !this.noiseBuffer) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(time, Math.random() * 1.6, duration + 0.02);
    return gain;
  }

  /** Sidechain "pump": pads and bass duck on every kick like a club mix. */
  private sidechainPump(time: number): void {
    for (const bus of [this.bassBus, this.padBus]) {
      if (!bus) continue;
      bus.gain.setValueAtTime(0.5, time);
      bus.gain.linearRampToValueAtTime(1, time + 0.17);
    }
  }

  private triggerKick(time: number): void {
    if (!this.ctx || !this.drumBus) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.13);
    gain.gain.setValueAtTime(0.95, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.3);
    osc.connect(gain);
    gain.connect(this.drumBus);
    osc.start(time);
    osc.stop(time + 0.32);
    // Beater click
    this.noiseHit(time, 0.014, 'bandpass', 3200, 1.1, 0.32, this.drumBus);
    this.sidechainPump(time);
  }

  private triggerSnare(time: number): void {
    if (!this.ctx || !this.drumBus) return;
    const body = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(205, time);
    body.frequency.exponentialRampToValueAtTime(115, time + 0.09);
    bodyGain.gain.setValueAtTime(0.2, time);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    body.connect(bodyGain);
    bodyGain.connect(this.drumBus);
    body.start(time);
    body.stop(time + 0.13);
    // Noise crack + clap-style tail with a touch of reverb
    const crack = this.noiseHit(time, 0.17, 'highpass', 1700, 0.7, 0.34, this.drumBus);
    if (crack && this.reverbSend) {
      const send = this.ctx.createGain();
      send.gain.value = 0.28;
      crack.connect(send);
      send.connect(this.reverbSend);
    }
  }

  private triggerHat(time: number, volume: number, open: boolean): void {
    if (!this.drumBus) return;
    this.noiseHit(time, open ? 0.13 : 0.04, 'highpass', 7600, 0.5, volume, this.drumBus);
  }

  private triggerBass(time: number, freq: number): void {
    if (!this.ctx || !this.bassBus) return;
    const saw = this.ctx.createOscillator();
    const square = this.ctx.createOscillator();
    saw.type = 'sawtooth';
    square.type = 'square';
    saw.frequency.setValueAtTime(freq, time);
    square.frequency.setValueAtTime(freq * 2, time);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 5;
    filter.frequency.setValueAtTime(1100, time);
    filter.frequency.exponentialRampToValueAtTime(230, time + 0.16);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.17, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.2);
    const squareGain = this.ctx.createGain();
    squareGain.gain.value = 0.35;
    saw.connect(filter);
    square.connect(squareGain);
    squareGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.bassBus);
    saw.start(time);
    square.start(time);
    saw.stop(time + 0.21);
    square.stop(time + 0.21);
  }

  private triggerPluck(time: number, freq: number): void {
    if (!this.ctx || !this.padBus) return;
    const tri = this.ctx.createOscillator();
    const saw = this.ctx.createOscillator();
    tri.type = 'triangle';
    saw.type = 'sawtooth';
    tri.frequency.setValueAtTime(freq, time);
    saw.frequency.setValueAtTime(freq, time);
    saw.detune.value = 7;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, time);
    filter.frequency.exponentialRampToValueAtTime(900, time + 0.12);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.09, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
    tri.connect(filter);
    saw.connect(filter);
    filter.connect(gain);
    gain.connect(this.padBus);
    tri.start(time);
    saw.start(time);
    tri.stop(time + 0.15);
    saw.stop(time + 0.15);
  }

  private triggerChord(time: number, rootHz: number): void {
    if (!this.ctx || !this.padBus) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(900, time);
    filter.frequency.exponentialRampToValueAtTime(2200, time + 0.35);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.09, time + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 1.25);
    filter.connect(gain);
    gain.connect(this.padBus);
    [rootHz, rootHz * 1.25, rootHz * 1.5, rootHz * 2].forEach((hz) => {
      if (!this.ctx) return;
      for (const detune of [-7, 7]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(hz, time);
        osc.detune.value = detune;
        const oscGain = this.ctx.createGain();
        oscGain.gain.value = 0.3;
        osc.connect(oscGain);
        oscGain.connect(filter);
        osc.start(time);
        osc.stop(time + 1.28);
      }
    });
  }

  private triggerOutroChord(time: number, rootHz: number, durationSec: number): void {
    if (!this.ctx || !this.padBus) return;
    const dur = Math.max(1.5, durationSec);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.7;
    filter.frequency.setValueAtTime(1600, time);
    filter.frequency.exponentialRampToValueAtTime(420, time + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.14, time + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);
    filter.connect(gain);
    gain.connect(this.padBus);
    [rootHz, rootHz * 1.25, rootHz * 1.5, rootHz * 2].forEach((hz) => {
      if (!this.ctx) return;
      for (const detune of [-6, 6]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(hz, time);
        osc.detune.value = detune;
        const oscGain = this.ctx.createGain();
        oscGain.gain.value = 0.34;
        osc.connect(oscGain);
        oscGain.connect(filter);
        osc.start(time);
        osc.stop(time + dur + 0.05);
      }
    });
  }
}
