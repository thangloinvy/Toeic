import type { AuditionSongRecord } from '../types';
import { recoverPlayableAudioSrc } from './audioPlaybackHelper';
import { checkTypedVocabAnswer } from './vocabStudy';

export type AuditionTrackId =
  | 'neon_chill'
  | 'seoul_pop'
  | 'cyber_synth'
  | 'fever_club'
  | (string & {});
export type AuditionPromptMode = 'full_visible' | 'warmup_hint' | 'battle_recall';
export type AuditionPaceMode = 'relaxed' | 'normal' | 'fast' | 'crazy';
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
  relaxed: {
    id: 'relaxed',
    label: 'Chậm · Khởi động',
    shortLabel: 'Thanh dài',
    tempoMultiplier: 0.76,
    danceTimeScale: 0.72,
    stageEnergy: 0.7,
    perfectWindow: 0.095,
    scoreMultiplier: 0.85,
    orbHint: 'Nhạc giữ nguyên tốc độ gốc · Thanh nhịp dài, nhiều thời gian gõ chữ',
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
    orbHint: 'Nhạc giữ nguyên tốc độ gốc · Nhịp Audition tiêu chuẩn',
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
    orbHint: 'Nhạc giữ nguyên bản gốc · Thanh nhịp gọn & vũ công nhảy bốc hơn (+30% điểm)',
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
    orbHint: 'Nhạc giữ nguyên bản gốc · Thanh nhịp siêu nhanh thử thách (+65% điểm!)',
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
  const bpm = Math.max(60, Math.min(200, Math.round(Number(song.bpm) || 110)));
  return {
    id: `teacher:${song.id}`,
    title: song.title,
    artist: song.artist || '',
    vibe: song.artist
      ? `${song.artist} · ${song.vibe || 'Nhạc GV gửi'}`
      : song.vibe || 'Nhạc giáo viên gửi',
    bpm,
    difficultyLabel: `Nhạc GV · ${bpm} BPM`,
    accentHex: song.accent_hex || '#ec4899',
    secondaryHex: song.secondary_hex || '#22d3ee',
    chordRootsHz: [293.66, 220.0, 246.94, 196.0],
    bassLineHz: [73.42, 73.42, 55.0, 65.41, 61.74, 61.74, 49.0, 61.74],
    audioUrl: song.audio_url,
    isTeacherTrack: true,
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
    accentHex: '#22d3ee',
    secondaryHex: '#6366f1',
    chordRootsHz: [261.63, 220.0, 174.61, 196.0], // C4 Am F G
    bassLineHz: [65.41, 65.41, 55.0, 55.0, 43.65, 43.65, 49.0, 55.0],
  },
  {
    id: 'seoul_pop',
    title: 'Seoul Starlight Pop',
    vibe: 'K-Pop Dance Floor',
    bpm: 92,
    difficultyLabel: 'Dễ · 92 BPM',
    accentHex: '#ec4899',
    secondaryHex: '#8b5cf6',
    chordRootsHz: [293.66, 220.0, 246.94, 196.0], // D4 A Bm G
    bassLineHz: [73.42, 73.42, 55.0, 65.41, 61.74, 61.74, 49.0, 61.74],
  },
  {
    id: 'cyber_synth',
    title: 'CyberNeon Overdrive',
    vibe: 'Synthwave 80s Electro',
    bpm: 106,
    difficultyLabel: 'Vừa · 106 BPM',
    accentHex: '#d946ef',
    secondaryHex: '#06b6d4',
    chordRootsHz: [220.0, 174.61, 261.63, 196.0], // Am F C G
    bassLineHz: [55.0, 55.0, 43.65, 43.65, 65.41, 65.41, 49.0, 55.0],
  },
  {
    id: 'fever_club',
    title: 'Audition Club Fever',
    vibe: 'High-Tempo Club House',
    bpm: 120,
    difficultyLabel: 'Nhanh · 120 BPM',
    accentHex: '#f59e0b',
    secondaryHex: '#f43f5e',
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
}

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

  if (pace === 'relaxed') {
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
 * Single-bar comfortable beat budget matched to the original 1.0x song BPM,
 * scaled by both required letter count and the 4 difficulty pace tiers.
 */
export function computeProgressiveTurnBeatBudget(params: {
  word: string;
  requiredLetters: number;
  bpm: number;
  pace: AuditionPaceMode;
  isFinishMove?: boolean;
}): TurnBeatBudget {
  const safeSongBpm = Math.max(58, Math.min(200, Number(params.bpm) || 92));
  const req = Math.max(1, params.requiredLetters);

  let totalBeats: number;
  if (params.pace === 'relaxed') {
    totalBeats = req <= 2 ? 12 : req <= 5 ? 16 : 20;
  } else if (params.pace === 'normal') {
    totalBeats = req <= 2 ? 8 : req <= 5 ? 12 : 16;
  } else if (params.pace === 'fast') {
    totalBeats = req <= 2 ? 6 : req <= 5 ? 8 : 12;
  } else {
    totalBeats = req <= 2 ? 4 : req <= 5 ? 6 : 8;
  }

  if (params.isFinishMove && params.pace !== 'crazy') {
    totalBeats = Math.min(24, totalBeats + 4);
  }

  const measures = Math.max(1, Math.round(totalBeats / 4));
  const clean = String(params.word ?? '').trim();
  const isFinishMove = Boolean(params.isFinishMove ?? (clean.length >= 11 || /\s/.test(clean)));
  const durationSec = (totalBeats * 60) / safeSongBpm;
  return { measures, totalBeats, isFinishMove, durationSec };
}

export interface AuditionTurnPlan {
  stageLevel: number;
  requiredLetters: number;
  totalLetters: number;
  targetIndices: number[];
  activeTargetSlice: string;
  isFullWord: boolean;
  isFinishMove: boolean;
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

  const isFullWord = requiredLetters >= totalLetters;
  const effectiveSeed = (params.seed ?? 1337) + turnIdx * 7919;
  const targetIndices = isFullWord
    ? allNonSpace
    : pickAuditionRandomIndices(cleanWord, requiredLetters, effectiveSeed);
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
  outcome: 'correct' | 'completed' | 'wrong_reset' | 'ignored';
  keyOrderIndex: number;
}

/**
 * Evaluates a single character keystroke against the ordered active target sequence (Audition Online style):
 * - Matching next character advances `nextTyped`.
 * - Mismatched character triggers `'wrong_reset'` and resets `nextTyped` to `''`.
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
    nextTyped: '',
    outcome: 'wrong_reset',
    keyOrderIndex: current.length,
  };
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

    return chars.map((ch, idx) => {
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
 * Zero-dependency Web Audio API beat synthesizer + HTML5 real-audio sync engine + authentic Audition Online SFX.
 */
export class AuditionBeatAudioEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private track: AuditionTrackSpec = AUDITION_TRACKS[0];
  private paceMode: AuditionPaceMode = 'normal';
  private schedulerId: number | null = null;
  private isPlaying = false;
  private muted = false;
  private offsetMs = 0;

  private audioEl: HTMLAudioElement | null = null;
  private previewAudioEl: HTMLAudioElement | null = null;
  private customBlobUrls: string[] = [];
  private metronomeOnCustomAudio = false;
  private customRecoveryStage = 0;

  private startAudioTime = 0;
  private pausedBeatFloat = 0;
  private nextNoteBeat = 0;

  private getBeatDurationSec(): number {
    // Keep both real audio and built-in tracks locked to original 1.0x BPM so bar duration matches durationSec 1:1
    return 60 / Math.max(58, this.track.bpm);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.muted ? 0 : 0.52;
      this.musicGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.muted ? 0 : 0.82;
      if (typeof this.ctx.createDynamicsCompressor === 'function') {
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.knee.value = 12;
        comp.ratio.value = 4;
        comp.attack.value = 0.002;
        comp.release.value = 0.12;
        this.sfxGain.connect(comp);
        comp.connect(this.ctx.destination);
      } else {
        this.sfxGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  public start(
    track: AuditionTrackSpec,
    offsetMs = 0,
    options?: { paceMode?: AuditionPaceMode; metronomeOnCustomAudio?: boolean }
  ): void {
    this.stop();
    this.stopPreview();
    this.track = track;
    this.offsetMs = offsetMs;
    this.paceMode = options?.paceMode ?? 'normal';
    this.metronomeOnCustomAudio = options?.metronomeOnCustomAudio ?? false;
    this.customRecoveryStage = 0;

    const ctx = this.ensureContext();
    this.isPlaying = true;
    this.pausedBeatFloat = 0;
    this.nextNoteBeat = 0;

    if (track.audioUrl && typeof Audio !== 'undefined') {
      const audio = new Audio(track.audioUrl);
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = this.muted ? 0 : 0.92;
      audio.playbackRate = 1;
      (audio as unknown as { preservesPitch?: boolean; webkitPreservesPitch?: boolean }).preservesPitch = true;
      (audio as unknown as { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
      this.audioEl = audio;

      audio.onerror = () => {
        if (!this.isPlaying || this.audioEl !== audio || !track.audioUrl) return;
        const stage = this.customRecoveryStage;
        this.customRecoveryStage += 1;
        if (stage >= 2) {
          // Graceful synth fallback if remote URL is unreachable
          this.disposeCustomAudioElement();
          if (ctx) {
            this.startAudioTime = ctx.currentTime + 0.05;
            this.schedulerId = window.setInterval(() => this.schedulerTick(), 25);
          }
          return;
        }
        void recoverPlayableAudioSrc(track.audioUrl, stage).then((res) => {
          if (!this.isPlaying || this.audioEl !== audio || !res) return;
          if (res.isObjectUrl) {
            this.customBlobUrls.push(res.src);
          }
          audio.src = res.src;
          audio.playbackRate = 1;
          void audio.play().catch(() => undefined);
        });
      };

      void audio.play().catch(() => {
        // Fallback to synth scheduler only if element fails before playing
        if (this.isPlaying && ctx && !this.schedulerId) {
          this.startAudioTime = ctx.currentTime + 0.05;
          this.schedulerId = window.setInterval(() => this.schedulerTick(), 25);
        }
      });

      if (ctx) {
        this.startAudioTime = ctx.currentTime + 0.05;
        this.schedulerId = window.setInterval(() => this.schedulerTick(), 25);
      }
      return;
    }

    if (!ctx) return;
    this.startAudioTime = ctx.currentTime + 0.05;
    this.schedulerId = window.setInterval(() => this.schedulerTick(), 25);
  }

  public previewUrl(url: string, _paceMode: AuditionPaceMode = 'normal'): void {
    this.stopPreview();
    if (!url.trim() || typeof Audio === 'undefined') return;
    const audio = new Audio(url);
    audio.loop = true;
    audio.volume = this.muted ? 0 : 0.92;
    audio.playbackRate = 1;
    (audio as unknown as { preservesPitch?: boolean; webkitPreservesPitch?: boolean }).preservesPitch = true;
    (audio as unknown as { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
    this.previewAudioEl = audio;
    void audio.play().catch(() => undefined);
  }

  public stopPreview(): void {
    if (this.previewAudioEl) {
      try {
        this.previewAudioEl.pause();
        this.previewAudioEl.src = '';
      } catch {
        // ignore cleanup error
      }
      this.previewAudioEl = null;
    }
  }

  private disposeCustomAudioElement(): void {
    if (this.audioEl) {
      try {
        this.audioEl.onerror = null;
        this.audioEl.pause();
        this.audioEl.src = '';
      } catch {
        // ignore cleanup error
      }
      this.audioEl = null;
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

  public pause(): void {
    if (!this.isPlaying) return;
    this.pausedBeatFloat = this.getCurrentBeatFloat();
    this.isPlaying = false;
    if (this.audioEl) {
      this.audioEl.pause();
    }
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  public resume(): void {
    if (this.isPlaying) return;
    const ctx = this.ensureContext();
    this.isPlaying = true;
    if (this.audioEl) {
      this.audioEl.playbackRate = 1;
      void this.audioEl.play().catch(() => undefined);
    }
    if (ctx) {
      this.startAudioTime = ctx.currentTime - this.pausedBeatFloat * this.getBeatDurationSec();
      this.nextNoteBeat = Math.ceil(this.pausedBeatFloat * 2) / 2;
      this.schedulerId = window.setInterval(() => this.schedulerTick(), 25);
    }
  }

  public stop(): void {
    this.isPlaying = false;
    this.disposeCustomAudioElement();
    this.stopPreview();
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  public setOffsetMs(offsetMs: number): void {
    this.offsetMs = Math.max(-250, Math.min(250, offsetMs));
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.audioEl) {
      this.audioEl.volume = muted ? 0 : 0.92;
    }
    if (this.previewAudioEl) {
      this.previewAudioEl.volume = muted ? 0 : 0.92;
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(muted ? 0 : 0.52, this.ctx.currentTime, 0.02);
    }
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(muted ? 0 : 0.82, this.ctx.currentTime, 0.02);
    }
  }

  public getCurrentBeatFloat(): number {
    if (!this.isPlaying) {
      return this.pausedBeatFloat;
    }
    if (this.audioEl && !this.audioEl.paused && this.audioEl.readyState >= 2) {
      // audioEl.currentTime advances naturally at playbackRate, matching track base BPM
      const elapsedSongSec = Math.max(0, this.audioEl.currentTime - this.offsetMs / 1000);
      return elapsedSongSec * (Math.max(58, this.track.bpm) / 60);
    }
    if (!this.ctx) {
      return this.pausedBeatFloat;
    }
    const elapsedSec = Math.max(
      0,
      this.ctx.currentTime - this.startAudioTime - this.offsetMs / 1000
    );
    return elapsedSec / this.getBeatDurationSec();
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

  public playBeatCountdownTick(beatInMeasure: 1 | 2 | 3 | 4): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(beatInMeasure === 4 ? 1320 : 880, now);
    gain.gain.setValueAtTime(beatInMeasure === 4 ? 0.14 : 0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.065);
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
    if (!this.isPlaying || !this.ctx || !this.musicGain) return;
    const usingCustomAudio =
      Boolean(this.audioEl && !this.audioEl.paused && this.audioEl.readyState >= 2);
    if (usingCustomAudio && !this.metronomeOnCustomAudio) {
      return;
    }

    const lookAheadSec = 0.12;
    const beatDur = this.getBeatDurationSec();
    const currentBeat = (this.ctx.currentTime - this.startAudioTime) / beatDur;

    while (this.nextNoteBeat <= currentBeat + lookAheadSec / beatDur) {
      const audioTime = this.startAudioTime + this.nextNoteBeat * beatDur;
      if (audioTime >= this.ctx.currentTime - 0.02) {
        if (usingCustomAudio) {
          const beatIdx = Math.round(this.nextNoteBeat);
          if (Math.abs(this.nextNoteBeat - beatIdx) < 0.05) {
            this.triggerWoodblockMetronome(audioTime, beatIdx % 4 === 0);
          }
        } else {
          this.scheduleEighthStep(Math.round(this.nextNoteBeat * 2), audioTime);
        }
      }
      this.nextNoteBeat += 0.5;
    }
  }

  private triggerWoodblockMetronome(time: number, isDownbeat: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isDownbeat ? 1120 : 840, time);
    gain.gain.setValueAtTime(isDownbeat ? 0.11 : 0.055, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(time);
    osc.stop(time + 0.05);
  }

  private scheduleEighthStep(stepIdx: number, time: number): void {
    if (!this.ctx || !this.musicGain) return;
    const subInBar = ((stepIdx % 8) + 8) % 8; // 8 eighth-notes per 4/4 measure
    const barIdx = Math.floor(stepIdx / 8);
    const trackBpm = Math.max(58, this.track.bpm);

    // Kick on beats 1 & 3 (plus upbeat kick on high speed/BPM)
    if (
      subInBar === 0 ||
      subInBar === 4 ||
      ((trackBpm >= 120 || this.paceMode === 'fast' || this.paceMode === 'crazy') && subInBar === 6)
    ) {
      this.triggerKick(time);
    }
    // Snare on beats 2 & 4
    if (subInBar === 2 || subInBar === 6) {
      this.triggerSnare(time);
    }
    // Hi-hat on offbeats / eighths
    if (subInBar % 2 === 1 || trackBpm >= 105) {
      this.triggerHat(time, subInBar % 2 === 1 ? 0.09 : 0.045);
    }
    // Groove synth bass
    const bassFreq = this.track.bassLineHz[subInBar % this.track.bassLineHz.length];
    this.triggerBass(time, bassFreq);

    // Extra K-pop synth pluck arp on fast/crazy speeds so faster speeds sound noticeably sharper
    if ((this.paceMode === 'fast' || this.paceMode === 'crazy') && subInBar % 2 === 1) {
      const rootHz = this.track.chordRootsHz[barIdx % this.track.chordRootsHz.length];
      this.triggerPluck(time, rootHz * 2);
    }

    // Warm chord stab on beat 1 of each bar
    if (subInBar === 0) {
      const rootHz = this.track.chordRootsHz[barIdx % this.track.chordRootsHz.length];
      this.triggerChord(time, rootHz);
    }
  }

  private triggerKick(time: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.14);
    gain.gain.setValueAtTime(0.65, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.25);
  }

  private triggerSnare(time: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, time);
    osc.frequency.exponentialRampToValueAtTime(95, time + 0.09);
    gain.gain.setValueAtTime(0.24, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.13);
  }

  private triggerHat(time: number, vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(6400, time);
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.035);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.04);
  }

  private triggerBass(time: number, freq: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(0.14, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.19);
  }

  private triggerPluck(time: number, freq: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(0.08, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.12);
  }

  private triggerChord(time: number, rootHz: number): void {
    if (!this.ctx || !this.musicGain) return;
    [rootHz, rootHz * 1.25, rootHz * 1.5].forEach((hz) => {
      if (!this.ctx || !this.musicGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, time);
      gain.gain.setValueAtTime(0.065, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.45);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(time);
      osc.stop(time + 0.46);
    });
  }
}
