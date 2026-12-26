import type {
  AuditionChunkErrorStat,
  AuditionChunkStatKind,
  AuditionMasteryBucket,
  AuditionSessionSummary,
  AuditionWordAttemptPayload,
  AuditionWordHistoryStat,
  VocabCardRecord,
  VocabGameSessionRecord,
} from '../types';
import {
  AUDITION_BUFFER_OUTRO_SEC,
  AUDITION_FINISH_MOVE_RATIO,
  AUDITION_MIN_SONG_SEC,
  AUDITION_PAUSE_MAX_SEC,
  AUDITION_REPEAT_COOLDOWN_TURNS,
  AUDITION_SYNTH_OUTRO_BARS,
  AUDITION_SYNTH_TARGET_SEC,
  computeEffectiveSongDurationSec,
  formatAuditionDurationClock,
  type AuditionSongDurationPlan,
} from './auditionMusicMath';
export {
  AUDITION_BUFFER_OUTRO_SEC,
  AUDITION_FINISH_MOVE_RATIO,
  AUDITION_MIN_SONG_SEC,
  AUDITION_PAUSE_MAX_SEC,
  AUDITION_REPEAT_COOLDOWN_TURNS,
  AUDITION_SYNTH_OUTRO_BARS,
  AUDITION_SYNTH_TARGET_SEC,
  computeEffectiveSongDurationSec,
  formatAuditionDurationClock,
  type AuditionSongDurationPlan,
};
import {
  AUDITION_CHUNK_LABELS,
  chunkSelectionToIndices,
  describeChunkSelection,
  pickAuditionChunkSelection,
  segmentWordIntoChunks,
  type AuditionChunkKind,
} from './auditionWordChunks';
import {
  AUDITION_SWEET_SPOT,
  computeProgressiveTurnBeatBudget,
  pickAuditionRandomIndices,
  type AuditionFailureCategory,
  type AuditionFailureCode,
  type AuditionGrade,
  type AuditionPaceMode,
  type AuditionPromptMode,
  type AuditionTurnPlan,
  type TurnBeatBudget,
} from './vocabAuditionEngine';

export type AuditionWordStrengthTier = 'weak' | 'medium' | 'strong';

export interface AuditionWordWeaknessResult {
  score: number;
  tier: AuditionWordStrengthTier;
}

/**
 * Scores a vocabulary card's weakness before a match using BOTH SRS card telemetry
 * and historical Audition word performance (misses, BADs, wrong keystrokes).
 */
export function computeAuditionWordWeakness(
  card: VocabCardRecord,
  historyStat?: AuditionWordHistoryStat | null,
  nowMs = Date.now()
): AuditionWordWeaknessResult {
  let score = 0;

  // 1) SRS mastery level
  if (card.mastery_level <= 0) {
    score += 36;
  } else if (card.mastery_level === 1) {
    score += 25;
  } else if (card.mastery_level === 2) {
    score += 13;
  } else if (card.mastery_level === 3) {
    score += 5;
  }

  // 2) Due / overdue SRS date
  const dueMs = new Date(card.next_review_at).getTime();
  if (!Number.isNaN(dueMs) && dueMs <= nowMs) {
    const overdueDays = Math.max(0, (nowMs - dueMs) / 86_400_000);
    score += 14 + Math.min(16, overdueDays * 2.5);
  }

  // 3) Directional wrong vs correct ratio
  const wrongTotal = (card.en_to_vi_wrong ?? 0) + (card.vi_to_en_wrong ?? 0);
  const correctTotal = (card.en_to_vi_correct ?? 0) + (card.vi_to_en_correct ?? 0);
  if (wrongTotal > 0) {
    const wrongRate = wrongTotal / Math.max(1, wrongTotal + correctTotal);
    score += Math.min(26, wrongTotal * 4 + wrongRate * 16);
  }

  // 4) FSRS difficulty score + review staleness
  if (typeof card.difficulty_score === 'number' && Number.isFinite(card.difficulty_score)) {
    score += Math.max(0, Math.min(12, (card.difficulty_score - 2) * 3));
  }
  if (card.last_reviewed_at) {
    const reviewedMs = new Date(card.last_reviewed_at).getTime();
    if (!Number.isNaN(reviewedMs)) {
      const staleDays = Math.max(0, (nowMs - reviewedMs) / 86_400_000);
      score += Math.min(10, staleDays * 0.7);
    }
  } else if (card.mastery_level <= 1) {
    score += 6;
  }

  // 5) Audition historical performance
  if (historyStat) {
    const auditionPenalty =
      (historyStat.miss_count ?? 0) * 14 +
      (historyStat.bad_count ?? 0) * 6 +
      (historyStat.wrong_key_count ?? 0) * 2.5;
    score += Math.min(40, auditionPenalty);
    if (historyStat.last_bucket === 'urgent') {
      score += 22;
    } else if (historyStat.last_bucket === 'weak') {
      score += 10;
    } else if (historyStat.last_bucket === 'mastered' && (historyStat.miss_count ?? 0) === 0) {
      score = Math.max(0, score - 8);
    }
  }

  const rounded = Math.round(score * 10) / 10;
  const tier: AuditionWordStrengthTier =
    rounded >= 44 ? 'weak' : rounded >= 20 ? 'medium' : 'strong';
  return { score: rounded, tier };
}

export interface AuditionDirectorCardState {
  card: VocabCardRecord;
  wordKey: string;
  baseWeaknessScore: number;
  baseTier: AuditionWordStrengthTier;
  seenCount: number;
  lastSeenTurn: number;
  cleanHitsInMatch: number;
  missOrBadInMatch: number;
  wrongKeysInMatch: number;
  lastRequiredLetters: number;
  clearedFullWordClean: boolean;
}

export interface AuditionDirectorState {
  cards: AuditionDirectorCardState[];
  turnIndex: number;
  lastWordKey: string | null;
  lastFinishMoveTriggered: boolean;
  seed: number;
}

export function createAuditionDirectorState(params: {
  poolCards: VocabCardRecord[];
  historyStats?: readonly AuditionWordHistoryStat[];
  seed?: number;
  nowMs?: number;
}): AuditionDirectorState {
  const nowMs = params.nowMs ?? Date.now();
  const historyMap = new Map<string, AuditionWordHistoryStat>();
  for (const st of params.historyStats ?? []) {
    historyMap.set(st.word_key.toLowerCase(), st);
  }

  const uniqueMap = new Map<string, VocabCardRecord>();
  for (const card of params.poolCards) {
    if ((card.status ?? 'approved') !== 'approved') continue;
    const key = card.word.trim().toLowerCase();
    if (!key || uniqueMap.has(key)) continue;
    uniqueMap.set(key, card);
  }

  const cards: AuditionDirectorCardState[] = Array.from(uniqueMap.entries()).map(
    ([wordKey, card]) => {
      const hist = historyMap.get(wordKey);
      const weakness = computeAuditionWordWeakness(card, hist, nowMs);
      return {
        card,
        wordKey,
        baseWeaknessScore: weakness.score,
        baseTier: weakness.tier,
        seenCount: 0,
        lastSeenTurn: -10,
        cleanHitsInMatch: 0,
        missOrBadInMatch: 0,
        wrongKeysInMatch: 0,
        lastRequiredLetters: 0,
        clearedFullWordClean: false,
      };
    }
  );

  return {
    cards,
    turnIndex: 0,
    lastWordKey: null,
    lastFinishMoveTriggered: false,
    seed: params.seed ?? 1337,
  };
}

function createTurnPlanForCard(params: {
  entry: AuditionDirectorCardState;
  turnIndex: number;
  isFinishWindow: boolean;
  progressiveEnabled: boolean;
  promptMode: AuditionPromptMode;
  seed: number;
}): AuditionTurnPlan {
  const cleanWord = String(params.entry.card.word ?? '').trim();
  const totalLetters = Math.max(1, cleanWord.replace(/\s+/g, '').length);
  const allNonSpace = pickAuditionRandomIndices(cleanWord, totalLetters);
  const chunks = segmentWordIntoChunks(cleanWord);
  const allChunkIndices = chunks.map((_, i) => i);

  // Non-progressive or battle recall => full word every turn
  if (!params.progressiveEnabled || params.promptMode === 'battle_recall') {
    return {
      stageLevel: params.turnIndex + 1,
      requiredLetters: totalLetters,
      totalLetters,
      targetIndices: allNonSpace,
      activeTargetSlice: allNonSpace.map((i) => cleanWord[i]).join(''),
      isFullWord: true,
      isFinishMove: params.isFinishWindow,
      chunks,
      targetChunkIndices: allChunkIndices,
      isChunked: false,
      chunkSummary: describeChunkSelection(chunks, allChunkIndices),
    };
  }

  // Hybrid Step 1: First 2 turns = 1 random highlighted letter warm-up
  if (params.turnIndex < 2 && params.entry.seenCount === 0) {
    const effectiveSeed = params.seed + params.turnIndex * 7919;
    const targetIndices = pickAuditionRandomIndices(cleanWord, 1, effectiveSeed);
    return {
      stageLevel: params.turnIndex + 1,
      requiredLetters: targetIndices.length,
      totalLetters,
      targetIndices,
      activeTargetSlice: targetIndices.map((i) => cleanWord[i]).join(''),
      isFullWord: totalLetters <= 1,
      isFinishMove: false,
      chunks,
      targetChunkIndices: [],
      isChunked: false,
      chunkSummary: '',
    };
  }

  // Hybrid Step 3: Final ~15% of song = Full Word + Finish Move climax (x2 points)
  if (params.isFinishWindow) {
    return {
      stageLevel: Math.max(3, params.turnIndex + 1),
      requiredLetters: totalLetters,
      totalLetters,
      targetIndices: allNonSpace,
      activeTargetSlice: allNonSpace.map((i) => cleanWord[i]).join(''),
      isFullWord: true,
      isFinishMove: true,
      chunks,
      targetChunkIndices: allChunkIndices,
      isChunked: false,
      chunkSummary: describeChunkSelection(chunks, allChunkIndices),
    };
  }

  // Hybrid Step 2: Middle of song — driven by THIS word's mastery & repeat escalation
  let desiredLetters: number;
  if (params.entry.seenCount === 0) {
    if (params.entry.baseTier === 'strong') {
      desiredLetters = totalLetters;
    } else if (params.entry.baseTier === 'medium') {
      desiredLetters = Math.max(3, Math.ceil(totalLetters * 0.62));
    } else {
      desiredLetters = Math.max(2, Math.min(5, Math.ceil(totalLetters * 0.38)));
    }
  } else {
    // Repeat appearance: never drop back to 1 random letter; always escalate!
    const prev = Math.max(1, params.entry.lastRequiredLetters);
    const stepUp = prev <= 1 ? Math.max(2, Math.ceil(totalLetters * 0.45)) : prev + Math.max(2, Math.ceil(totalLetters * 0.3));
    desiredLetters =
      params.entry.seenCount >= 2 || prev >= Math.ceil(totalLetters * 0.72)
        ? totalLetters
        : Math.min(totalLetters, stepUp);
  }

  if (desiredLetters >= totalLetters || chunks.length <= 1) {
    return {
      stageLevel: params.entry.seenCount + (params.entry.baseTier === 'strong' ? 3 : 2),
      requiredLetters: totalLetters,
      totalLetters,
      targetIndices: allNonSpace,
      activeTargetSlice: allNonSpace.map((i) => cleanWord[i]).join(''),
      isFullWord: true,
      isFinishMove: false,
      chunks,
      targetChunkIndices: allChunkIndices,
      isChunked: false,
      chunkSummary: describeChunkSelection(chunks, allChunkIndices),
    };
  }

  const targetChunkIndices = pickAuditionChunkSelection(chunks, Math.max(2, desiredLetters));
  const targetIndices = chunkSelectionToIndices(chunks, targetChunkIndices, cleanWord);
  const requiredLetters = targetIndices.length;
  const isFullWord = requiredLetters >= totalLetters;

  return {
    stageLevel: params.entry.seenCount + 2,
    requiredLetters,
    totalLetters,
    targetIndices: isFullWord ? allNonSpace : targetIndices,
    activeTargetSlice: (isFullWord ? allNonSpace : targetIndices)
      .map((i) => cleanWord[i])
      .join(''),
    isFullWord,
    isFinishMove: false,
    chunks,
    targetChunkIndices: isFullWord ? allChunkIndices : targetChunkIndices,
    isChunked: !isFullWord,
    chunkSummary: describeChunkSelection(
      chunks,
      isFullWord ? allChunkIndices : targetChunkIndices
    ),
  };
}

export interface PickNextAuditionTurnResult {
  shouldEnterOutro: boolean;
  entry: AuditionDirectorCardState | null;
  plan: AuditionTurnPlan | null;
  budget: TurnBeatBudget | null;
}

/**
 * Selects the next word turn during a live full-song match, respecting:
 * - >= 3-turn cooldown between repeats (scaled down only if pool < 4)
 * - Priority boost for missed/wrong-key words and weak SRS/Audition history
 * - Cooldown for cleanly mastered words
 * - End-of-song outro stop condition so the final turn never gets abruptly cut off
 */
export function pickNextAuditionTurn(
  state: AuditionDirectorState,
  options: {
    bpm: number;
    paceMode: AuditionPaceMode;
    promptMode: AuditionPromptMode;
    progressiveEnabled: boolean;
    activeDurationSec: number;
    remainingActiveSec: number;
    elapsedActiveSec?: number;
    isSongInOutro?: boolean;
  }
): PickNextAuditionTurnResult {
  if (state.cards.length === 0) {
    return { shouldEnterOutro: true, entry: null, plan: null, budget: null };
  }

  if (options.isSongInOutro) {
    return { shouldEnterOutro: true, entry: null, plan: null, budget: null };
  }

  const finishWindowThreshold = Math.max(
    11,
    options.activeDurationSec * AUDITION_FINISH_MOVE_RATIO
  );
  const progress =
    options.activeDurationSec > 0
      ? Math.max(0, Math.min(1, 1 - options.remainingActiveSec / options.activeDurationSec))
      : 0;
  const isFinishWindow =
    state.turnIndex >= 2 &&
    (options.remainingActiveSec <= finishWindowThreshold || progress >= 1 - AUDITION_FINISH_MOVE_RATIO);

  const cooldownGap = Math.min(
    AUDITION_REPEAT_COOLDOWN_TURNS + 1,
    Math.max(1, state.cards.length)
  );

  let eligible = state.cards.filter(
    (c) => c.seenCount === 0 || state.turnIndex - c.lastSeenTurn >= cooldownGap
  );
  if (eligible.length === 0) {
    eligible = state.cards.filter((c) => c.wordKey !== state.lastWordKey);
  }
  if (eligible.length === 0) {
    eligible = state.cards;
  }

  const scored = eligible.map((entry, idx) => {
    let priority = entry.baseWeaknessScore;

    if (entry.seenCount === 0) {
      priority += 28;
      // Warm-up turns 0-1 gently favor manageable lengths while still preferring weak words
      if (state.turnIndex < 2) {
        const len = entry.card.word.replace(/\s+/g, '').length;
        if (len >= 5 && len <= 9) priority += 10;
        if (len > 13) priority -= 8;
      }
    } else {
      // Missed or clumsy words return much higher priority than mastered ones
      if (entry.missOrBadInMatch > 0 || entry.wrongKeysInMatch > 0) {
        priority += entry.missOrBadInMatch * 48 + entry.wrongKeysInMatch * 10;
      }
      if (entry.cleanHitsInMatch > 0 && entry.missOrBadInMatch === 0) {
        priority -= entry.cleanHitsInMatch * 36;
      }
      if (entry.clearedFullWordClean && entry.missOrBadInMatch === 0) {
        priority -= 25;
      }
      priority -= entry.seenCount * 8;
    }

    // Small deterministic tie-breaker from session seed so runs aren't identical
    const jitter = (((state.seed + idx * 97 + state.turnIndex * 53) % 17) - 8) * 0.25;
    return { entry, priority: priority + jitter };
  });

  scored.sort(
    (a, b) =>
      b.priority - a.priority ||
      a.entry.seenCount - b.entry.seenCount ||
      a.entry.lastSeenTurn - b.entry.lastSeenTurn
  );

  const chosen = scored[0].entry;
  const plan = createTurnPlanForCard({
    entry: chosen,
    turnIndex: state.turnIndex,
    isFinishWindow,
    progressiveEnabled: options.progressiveEnabled,
    promptMode: options.promptMode,
    seed: state.seed,
  });
  const budget = computeProgressiveTurnBeatBudget({
    word: chosen.card.word,
    requiredLetters: plan.requiredLetters,
    bpm: options.bpm,
    pace: options.paceMode,
    isFinishMove: plan.isFinishMove,
    promptMode: options.promptMode,
  });

  // Stop starting new turns once remaining song time cannot accommodate another turn cleanly
  if (
    state.turnIndex >= 1 &&
    options.remainingActiveSec < Math.max(2.6, budget.durationSec * 0.78)
  ) {
    return { shouldEnterOutro: true, entry: null, plan: null, budget: null };
  }

  return {
    shouldEnterOutro: false,
    entry: chosen,
    plan,
    budget,
  };
}

export function recordAuditionTurnOutcome(
  state: AuditionDirectorState,
  params: {
    wordKey: string;
    grade: AuditionGrade;
    wrongKeyCount: number;
    requiredLetters: number;
    isFullWord: boolean;
    isFinishMove: boolean;
    spellingCorrect?: boolean;
  }
): AuditionDirectorState {
  const cleanHit =
    params.grade === 'PERFECT' || params.grade === 'GREAT' || params.grade === 'COOL';
  const isTimingOnlyMiss =
    params.grade === 'MISS' &&
    params.spellingCorrect === true &&
    params.wrongKeyCount === 0;
  const missedOrBad =
    (params.grade === 'MISS' && !isTimingOnlyMiss) || params.grade === 'BAD';

  const nextCards = state.cards.map((c) => {
    if (c.wordKey !== params.wordKey) return c;
    return {
      ...c,
      seenCount: c.seenCount + 1,
      lastSeenTurn: state.turnIndex,
      cleanHitsInMatch: c.cleanHitsInMatch + (cleanHit && params.wrongKeyCount === 0 ? 1 : 0),
      missOrBadInMatch: c.missOrBadInMatch + (missedOrBad ? 1 : 0),
      wrongKeysInMatch: c.wrongKeysInMatch + Math.max(0, params.wrongKeyCount),
      lastRequiredLetters: Math.max(c.lastRequiredLetters, params.requiredLetters),
      clearedFullWordClean:
        c.clearedFullWordClean || (params.isFullWord && cleanHit && params.wrongKeyCount === 0),
    };
  });

  return {
    ...state,
    cards: nextCards,
    turnIndex: state.turnIndex + 1,
    lastWordKey: params.wordKey,
    lastFinishMoveTriggered: state.lastFinishMoveTriggered || params.isFinishMove,
  };
}

/**
 * Signed timing delta relative to AUDITION_SWEET_SPOT (0.78).
 * Negative = early ("Sớm Xms"), Positive = late ("Trễ Xms").
 */
export function computeAuditionTimingOffsetMs(
  beatProgress: number,
  turnDurationSec: number,
  timedOut = false
): number {
  const safeDur = Math.max(0.5, Number.isFinite(turnDurationSec) ? turnDurationSec : 4);
  const clamped = timedOut ? 1.05 : Math.max(0, Math.min(1.15, beatProgress));
  return Math.round((clamped - AUDITION_SWEET_SPOT) * safeDur * 1000);
}

export function formatTimingOffsetLabel(offsetMs: number | null | undefined): string {
  if (offsetMs == null || !Number.isFinite(offsetMs)) return '—';
  const abs = Math.abs(Math.round(offsetMs));
  if (abs <= 55) return 'Chuẩn';
  return offsetMs < 0 ? `Sớm ${abs}ms` : `Trễ ${abs}ms`;
}

export interface AuditionTurnAttemptLog {
  turnIndex: number;
  word: string;
  meaning: string;
  partOfSpeech?: string;
  grade: AuditionGrade;
  points: number;
  timingOffsetMs: number;
  wrongKeys: string[];
  chunkKinds: AuditionChunkKind[];
  chunkSummary: string;
  isFullWord: boolean;
  isFinishMove: boolean;
  spellingCorrect?: boolean;
  failureCategory?: AuditionFailureCategory | null;
  failureCode?: AuditionFailureCode | null;
}

export interface AuditionWordReportRow {
  word: string;
  wordKey: string;
  meaning: string;
  partOfSpeech?: string;
  attemptsCount: number;
  grades: AuditionGrade[];
  perfectCount: number;
  greatCount: number;
  coolCount: number;
  badCount: number;
  missCount: number;
  spellingCorrectCount: number;
  spellingMissCount: number;
  timingMissCount: number;
  wrongKeyCount: number;
  wrongKeys: string[];
  avgTimingOffsetMs: number | null;
  chunkLabels: string[];
  chunkKinds: AuditionChunkStatKind[];
  chunkErrors: Partial<Record<AuditionChunkStatKind, { attempts: number; errors: number }>>;
  masteryBucket: AuditionMasteryBucket;
}

export interface AuditionChunkBreakdownRow {
  kind: AuditionChunkStatKind;
  label: string;
  attempts: number;
  errors: number;
  accuracyPct: number;
}

export interface AuditionSessionComparison {
  previousCount: number;
  previousBestScore: number | null;
  previousAvgScore: number | null;
  previousAvgAccuracy: number | null;
  scoreDeltaVsAvg: number | null;
  accuracyDeltaVsAvg: number | null;
  recentPoints: Array<{
    id: string;
    playedAt: string;
    score: number;
    accuracy: number | null;
    trackTitle: string;
    isCurrent?: boolean;
  }>;
}

export interface AuditionEnglishSkillSummary {
  spellingAccuracyPct: number;
  spellingCorrectTurns: number;
  cleanSpellingTurns: number;
  spellingMissTurns: number;
  rememberedWordsCount: number;
  reviewWordsCount: number;
  timingOnlyMissWords: string[];
}

export interface AuditionGameSkillSummary {
  rhythmAccuracyPct: number;
  onBeatHits: number;
  timingOnlyMissCount: number;
  spellingMissCount: number;
  avgTimingOffsetMs: number | null;
  timingTendency: 'on_beat' | 'early' | 'late' | 'none';
}

export interface AuditionPersonalProgressSummary {
  isNewPersonalBest: boolean;
  nextGoalTitle: string;
  nextGoalHint: string;
}

export interface AuditionPostDanceReportData {
  totalTurns: number;
  accuracy: number;
  gradeCounts: Record<AuditionGrade, number>;
  wordRows: AuditionWordReportRow[];
  buckets: {
    urgent: AuditionWordReportRow[];
    weak: AuditionWordReportRow[];
    mastered: AuditionWordReportRow[];
  };
  chunkBreakdown: AuditionChunkBreakdownRow[];
  comparison: AuditionSessionComparison;
  englishSkill: AuditionEnglishSkillSummary;
  gameSkill: AuditionGameSkillSummary;
  personalProgress: AuditionPersonalProgressSummary;
  wordResultsPayload: AuditionWordAttemptPayload[];
  summaryPayload: AuditionSessionSummary;
}

export function isQualifyingAuditionPersonalBest(params: {
  isCompleted: boolean;
  score: number;
  totalTurns: number;
  cleanHits: number;
  accuracy: number;
  previousBestScore: number | null;
}): boolean {
  if (!params.isCompleted) return false;
  if (!Number.isFinite(params.score) || params.score <= 0) return false;
  if (params.totalTurns <= 0 || params.cleanHits <= 0) return false;
  if (params.previousBestScore === null || params.previousBestScore === 0) {
    return params.accuracy >= 50;
  }
  return params.score > params.previousBestScore;
}

export function classifyAuditionWordBucket(stats: {
  perfectCount: number;
  greatCount: number;
  coolCount: number;
  badCount: number;
  missCount: number;
  wrongKeyCount: number;
  spellingCorrectCount?: number;
  spellingMissCount?: number;
  timingMissCount?: number;
}): AuditionMasteryBucket {
  if (
    typeof stats.spellingCorrectCount === 'number' &&
    typeof stats.spellingMissCount === 'number'
  ) {
    const spellingTotal = stats.spellingCorrectCount + stats.spellingMissCount;
    if (
      stats.spellingMissCount >= 1 &&
      (stats.spellingCorrectCount === 0 ||
        stats.spellingMissCount >= stats.spellingCorrectCount)
    ) {
      return 'urgent';
    }
    if (spellingTotal > 0 && stats.spellingMissCount / spellingTotal >= 0.5) {
      return 'urgent';
    }
    if (stats.spellingMissCount > 0 || stats.wrongKeyCount >= 2) {
      return 'weak';
    }
    if (stats.spellingCorrectCount > 0 && stats.wrongKeyCount <= 1) {
      return 'mastered';
    }
    return 'weak';
  }

  const cleanHits = stats.perfectCount + stats.greatCount + stats.coolCount;
  const total = cleanHits + stats.badCount + stats.missCount;
  if (stats.missCount >= 1 && (cleanHits === 0 || stats.missCount >= cleanHits)) {
    return 'urgent';
  }
  if (total > 0 && (stats.missCount + stats.badCount) / total >= 0.5) {
    return 'urgent';
  }
  if (stats.missCount > 0 || stats.badCount > 0 || stats.wrongKeyCount >= 2) {
    return 'weak';
  }
  if (cleanHits > 0 && stats.wrongKeyCount <= 1) {
    return 'mastered';
  }
  return 'weak';
}

export function buildAuditionPostDanceReport(params: {
  attempts: readonly AuditionTurnAttemptLog[];
  score: number;
  durationSeconds: number;
  maxCombo: number;
  maxPerfectChain: number;
  trackId: string;
  trackTitle: string;
  bpm: number;
  paceMode: string;
  promptMode: string;
  battleMode: string;
  songDurationSec: number;
  rivalName?: string | null;
  rivalScore?: number | null;
  previousSessions?: readonly VocabGameSessionRecord[];
  externalBestScore?: number | null;
  isCompleted: boolean;
}): AuditionPostDanceReportData {
  const gradeCounts: Record<AuditionGrade, number> = {
    PERFECT: 0,
    GREAT: 0,
    COOL: 0,
    BAD: 0,
    MISS: 0,
  };

  type WordAccum = {
    word: string;
    wordKey: string;
    meaning: string;
    partOfSpeech?: string;
    grades: AuditionGrade[];
    perfectCount: number;
    greatCount: number;
    coolCount: number;
    badCount: number;
    missCount: number;
    spellingCorrectCount: number;
    spellingMissCount: number;
    timingMissCount: number;
    wrongKeyCount: number;
    wrongKeys: string[];
    timingSum: number;
    timingCount: number;
    chunkLabels: Set<string>;
    chunkKinds: Set<AuditionChunkStatKind>;
    chunkErrors: Partial<Record<AuditionChunkStatKind, { attempts: number; errors: number }>>;
  };

  const wordMap = new Map<string, WordAccum>();
  const chunkTotals = new Map<AuditionChunkStatKind, { attempts: number; errors: number }>();

  let spellingCorrectTurns = 0;
  let cleanSpellingTurns = 0;
  let spellingMissTurns = 0;
  let timingOnlyMissCount = 0;
  let globalTimingSum = 0;
  let globalTimingCount = 0;

  for (const log of params.attempts) {
    gradeCounts[log.grade] += 1;
    const spellingCorrect = log.spellingCorrect ?? log.grade !== 'MISS';
    const isTimingOnlyMiss = log.grade === 'MISS' && spellingCorrect;
    const isSpellingMiss = log.grade === 'MISS' && !spellingCorrect;

    if (spellingCorrect) {
      spellingCorrectTurns += 1;
      if (log.wrongKeys.length === 0) cleanSpellingTurns += 1;
    } else {
      spellingMissTurns += 1;
    }
    if (isTimingOnlyMiss) timingOnlyMissCount += 1;

    const wordKey = log.word.trim().toLowerCase();
    let acc = wordMap.get(wordKey);
    if (!acc) {
      acc = {
        word: log.word.trim(),
        wordKey,
        meaning: log.meaning,
        partOfSpeech: log.partOfSpeech,
        grades: [],
        perfectCount: 0,
        greatCount: 0,
        coolCount: 0,
        badCount: 0,
        missCount: 0,
        spellingCorrectCount: 0,
        spellingMissCount: 0,
        timingMissCount: 0,
        wrongKeyCount: 0,
        wrongKeys: [],
        timingSum: 0,
        timingCount: 0,
        chunkLabels: new Set<string>(),
        chunkKinds: new Set<AuditionChunkStatKind>(),
        chunkErrors: {},
      };
      wordMap.set(wordKey, acc);
    }

    acc.grades.push(log.grade);
    if (log.grade === 'PERFECT') acc.perfectCount += 1;
    else if (log.grade === 'GREAT') acc.greatCount += 1;
    else if (log.grade === 'COOL') acc.coolCount += 1;
    else if (log.grade === 'BAD') acc.badCount += 1;
    else acc.missCount += 1;

    if (spellingCorrect) acc.spellingCorrectCount += 1;
    else acc.spellingMissCount += 1;
    if (isTimingOnlyMiss) acc.timingMissCount += 1;

    acc.wrongKeyCount += log.wrongKeys.length;
    for (const wk of log.wrongKeys) {
      if (wk && !acc.wrongKeys.includes(wk)) acc.wrongKeys.push(wk);
    }

    if (!isSpellingMiss && Number.isFinite(log.timingOffsetMs)) {
      acc.timingSum += log.timingOffsetMs;
      acc.timingCount += 1;
      globalTimingSum += log.timingOffsetMs;
      globalTimingCount += 1;
    }

    if (log.chunkSummary) {
      acc.chunkLabels.add(log.chunkSummary);
    }

    const effectiveKinds: AuditionChunkStatKind[] =
      log.chunkKinds.length > 0 ? Array.from(new Set(log.chunkKinds)) : ['word'];
    const hadChunkError =
      log.spellingCorrect !== undefined
        ? !spellingCorrect || log.wrongKeys.length > 0
        : log.grade === 'MISS' || log.grade === 'BAD' || log.wrongKeys.length > 0;

    for (const kind of effectiveKinds) {
      acc.chunkKinds.add(kind);
      const wordChunk = acc.chunkErrors[kind] ?? { attempts: 0, errors: 0 };
      wordChunk.attempts += 1;
      if (hadChunkError) wordChunk.errors += 1;
      acc.chunkErrors[kind] = wordChunk;

      const globalChunk = chunkTotals.get(kind) ?? { attempts: 0, errors: 0 };
      globalChunk.attempts += 1;
      if (hadChunkError) globalChunk.errors += 1;
      chunkTotals.set(kind, globalChunk);
    }
  }

  const bucketRank: Record<AuditionMasteryBucket, number> = {
    urgent: 0,
    weak: 1,
    mastered: 2,
  };

  const wordRows: AuditionWordReportRow[] = Array.from(wordMap.values())
    .map((acc) => {
      const masteryBucket = classifyAuditionWordBucket(acc);
      return {
        word: acc.word,
        wordKey: acc.wordKey,
        meaning: acc.meaning,
        partOfSpeech: acc.partOfSpeech,
        attemptsCount: acc.grades.length,
        grades: acc.grades,
        perfectCount: acc.perfectCount,
        greatCount: acc.greatCount,
        coolCount: acc.coolCount,
        badCount: acc.badCount,
        missCount: acc.missCount,
        spellingCorrectCount: acc.spellingCorrectCount,
        spellingMissCount: acc.spellingMissCount,
        timingMissCount: acc.timingMissCount,
        wrongKeyCount: acc.wrongKeyCount,
        wrongKeys: acc.wrongKeys,
        avgTimingOffsetMs:
          acc.timingCount > 0 ? Math.round(acc.timingSum / acc.timingCount) : null,
        chunkLabels: Array.from(acc.chunkLabels),
        chunkKinds: Array.from(acc.chunkKinds),
        chunkErrors: acc.chunkErrors,
        masteryBucket,
      };
    })
    .sort(
      (a, b) =>
        bucketRank[a.masteryBucket] - bucketRank[b.masteryBucket] ||
        b.spellingMissCount - a.spellingMissCount ||
        b.missCount + b.badCount - (a.missCount + a.badCount) ||
        b.wrongKeyCount - a.wrongKeyCount ||
        a.word.localeCompare(b.word)
    );

  const buckets = {
    urgent: wordRows.filter((w) => w.masteryBucket === 'urgent'),
    weak: wordRows.filter((w) => w.masteryBucket === 'weak'),
    mastered: wordRows.filter((w) => w.masteryBucket === 'mastered'),
  };

  const chunkBreakdown: AuditionChunkBreakdownRow[] = Array.from(chunkTotals.entries())
    .map(([kind, st]) => ({
      kind,
      label: AUDITION_CHUNK_LABELS[kind] ?? kind,
      attempts: st.attempts,
      errors: st.errors,
      accuracyPct:
        st.attempts > 0
          ? Math.max(0, Math.round(((st.attempts - st.errors) / st.attempts) * 100))
          : 100,
    }))
    .sort((a, b) => a.accuracyPct - b.accuracyPct || b.attempts - a.attempts);

  const totalTurns = params.attempts.length;
  const onBeatHits = gradeCounts.PERFECT + gradeCounts.GREAT + gradeCounts.COOL;
  const totalHits = onBeatHits + gradeCounts.BAD;
  const accuracy = totalTurns > 0 ? Math.round((totalHits / totalTurns) * 100) : 0;
  const spellingAccuracyPct =
    totalTurns > 0 ? Math.round((spellingCorrectTurns / totalTurns) * 100) : 0;
  const rhythmAccuracyPct =
    totalTurns > 0 ? Math.round((onBeatHits / totalTurns) * 100) : 0;
  const avgTimingOffsetMs =
    globalTimingCount > 0 ? Math.round(globalTimingSum / globalTimingCount) : null;
  const timingTendency: AuditionGameSkillSummary['timingTendency'] =
    avgTimingOffsetMs === null
      ? 'none'
      : Math.abs(avgTimingOffsetMs) <= 55
        ? 'on_beat'
        : avgTimingOffsetMs < 0
          ? 'early'
          : 'late';
  const timingOnlyMissWords = wordRows
    .filter((w) => w.timingMissCount > 0 && w.spellingMissCount === 0)
    .map((w) => w.word);

  // Session comparison uses previous completed Audition sessions
  const prevCompleted = (params.previousSessions ?? []).filter(
    (s) => s.game_type === 'audition' && s.is_completed !== false
  );
  const previousCount = prevCompleted.length;
  const previousBestScore =
    prevCompleted.length > 0 ? Math.max(...prevCompleted.map((s) => s.score)) : null;
  const effectiveBestBeforeMatch =
    previousBestScore !== null &&
    params.externalBestScore != null &&
    Number.isFinite(params.externalBestScore)
      ? Math.max(previousBestScore, params.externalBestScore)
      : previousBestScore ??
        (params.externalBestScore != null && Number.isFinite(params.externalBestScore)
          ? params.externalBestScore
          : null);
  const previousAvgScore =
    prevCompleted.length > 0
      ? Math.round(prevCompleted.reduce((sum, s) => sum + s.score, 0) / prevCompleted.length)
      : null;
  const prevWithAcc = prevCompleted.filter((s) => s.accuracy != null);
  const previousAvgAccuracy =
    prevWithAcc.length > 0
      ? Math.round(
          prevWithAcc.reduce((sum, s) => sum + Number(s.accuracy ?? 0), 0) /
            prevWithAcc.length
        )
      : null;

  const isNewPersonalBest = isQualifyingAuditionPersonalBest({
    isCompleted: params.isCompleted,
    score: params.score,
    totalTurns,
    cleanHits: onBeatHits,
    accuracy,
    previousBestScore: effectiveBestBeforeMatch,
  });

  const reviewWordsCount = buckets.urgent.length + buckets.weak.length;
  let nextGoalTitle: string;
  let nextGoalHint: string;
  if (!params.isCompleted) {
    nextGoalTitle = 'Hoàn thành trọn 1 bài nhạc';
    nextGoalHint =
      'Chơi đến hết bài hát để hệ thống ghi nhận điểm tiến bộ, kỷ lục cá nhân và mở khóa Sao Từ Vựng.';
  } else if (params.score <= 0 || onBeatHits === 0) {
    nextGoalTitle = 'Chinh phục 3 lượt đầu tiên ≥ 50% chính xác';
    nextGoalHint =
      spellingMissTurns > timingOnlyMissCount
        ? 'Hãy gõ chậm hơn ở chế độ Chậm (Slow) hoặc ôn trước các từ bị trượt bằng Flashcard nhé.'
        : 'Em nhớ từ khá tốt! Lần tới hãy chờ thanh sáng chạm vạch vàng rồi bấm SPACE.';
  } else if (buckets.urgent.length > 0) {
    nextGoalTitle = `Ôn lại ${buckets.urgent.length} từ cần gấp trước trận sau`;
    nextGoalHint =
      'Bấm nút ôn bằng Flashcard để củng cố nghĩa và chính tả, giúp lần nhảy tới không còn vấp phím.';
  } else if (timingOnlyMissCount >= 2 || (timingTendency !== 'on_beat' && timingTendency !== 'none')) {
    nextGoalTitle =
      timingTendency === 'early'
        ? 'Canh SPACE chậm hơn một nhịp'
        : timingTendency === 'late'
          ? 'Canh SPACE sớm hơn một nhịp'
          : 'Nâng khả năng bắt nhịp lên ≥ 80%';
    nextGoalHint =
      'Gõ xong từ rồi thả lỏng tay chờ bi sáng chạm đúng vạch vàng ở 2/3 cuối thanh nhịp.';
  } else if (accuracy < 80) {
    nextGoalTitle = 'Chạm mốc 80% chính xác trọn bài';
    nextGoalHint =
      'Duy trì độ chính xác chính tả và hạn chế gõ nhầm phím để chuỗi Combo tăng điểm nhanh hơn.';
  } else if (!isNewPersonalBest && effectiveBestBeforeMatch !== null && effectiveBestBeforeMatch > 0) {
    nextGoalTitle = `Vượt kỷ lục ${effectiveBestBeforeMatch.toLocaleString('vi-VN')} đ`;
    nextGoalHint =
      'Thử giữ chuỗi Perfect ở phần Finish Move cuối bài để bứt phá điểm số mới!';
  } else {
    nextGoalTitle = 'Thử sức bài BPM nhanh hơn hoặc chế độ Đối kháng';
    nextGoalHint =
      'Em đang làm rất tốt cả từ vựng lẫn nhịp! Tăng nhẹ tốc độ nhạc để rèn phản xạ gõ từ nhanh hơn.';
  }

  const recentPoints = [
    ...prevCompleted
      .slice(0, 5)
      .reverse()
      .map((s) => ({
        id: s.id,
        playedAt: s.played_at,
        score: s.score,
        accuracy: s.accuracy,
        trackTitle: s.audition_summary?.track_title ?? 'Audition 3D',
        isCurrent: false,
      })),
    ...(params.isCompleted
      ? [
          {
            id: 'current',
            playedAt: new Date().toISOString(),
            score: params.score,
            accuracy,
            trackTitle: params.trackTitle,
            isCurrent: true,
          },
        ]
      : []),
  ];

  const wordResultsPayload: AuditionWordAttemptPayload[] = wordRows.map((row) => ({
    word: row.word,
    meaning: row.meaning,
    attempts_count: row.attemptsCount,
    perfect_count: row.perfectCount,
    great_count: row.greatCount,
    cool_count: row.coolCount,
    bad_count: row.badCount,
    miss_count: row.missCount,
    wrong_key_count: row.wrongKeyCount,
    wrong_keys: row.wrongKeys,
    avg_timing_offset_ms: row.avgTimingOffsetMs,
    chunk_kinds: row.chunkKinds,
    chunk_errors: row.chunkErrors,
    mastery_bucket: row.masteryBucket,
  }));

  const chunkStatsSummary: AuditionChunkErrorStat[] = chunkBreakdown.map((c) => ({
    kind: c.kind,
    attempts: c.attempts,
    errors: c.errors,
  }));

  const summaryPayload: AuditionSessionSummary = {
    track_id: params.trackId,
    track_title: params.trackTitle,
    bpm: params.bpm,
    pace_mode: params.paceMode,
    prompt_mode: params.promptMode,
    battle_mode: params.battleMode,
    song_duration_sec: Math.round(params.songDurationSec),
    played_duration_sec: Math.round(params.durationSeconds),
    max_combo: params.maxCombo,
    max_perfect_chain: params.maxPerfectChain,
    total_turns: totalTurns,
    grade_counts: { ...gradeCounts },
    rival_name: params.rivalName ?? null,
    rival_score: params.rivalScore ?? null,
    chunk_stats: chunkStatsSummary,
    mastered_count: buckets.mastered.length,
    weak_count: buckets.weak.length,
    urgent_count: buckets.urgent.length,
  };

  return {
    totalTurns,
    accuracy,
    gradeCounts,
    wordRows,
    buckets,
    chunkBreakdown,
    comparison: {
      previousCount,
      previousBestScore,
      previousAvgScore,
      previousAvgAccuracy,
      scoreDeltaVsAvg:
        params.isCompleted && previousAvgScore !== null
          ? params.score - previousAvgScore
          : null,
      accuracyDeltaVsAvg:
        params.isCompleted && previousAvgAccuracy !== null
          ? accuracy - previousAvgAccuracy
          : null,
      recentPoints,
    },
    englishSkill: {
      spellingAccuracyPct,
      spellingCorrectTurns,
      cleanSpellingTurns,
      spellingMissTurns,
      rememberedWordsCount: buckets.mastered.length,
      reviewWordsCount,
      timingOnlyMissWords,
    },
    gameSkill: {
      rhythmAccuracyPct,
      onBeatHits,
      timingOnlyMissCount,
      spellingMissCount: spellingMissTurns,
      avgTimingOffsetMs,
      timingTendency,
    },
    personalProgress: {
      isNewPersonalBest,
      nextGoalTitle,
      nextGoalHint,
    },
    wordResultsPayload,
    summaryPayload,
  };
}
