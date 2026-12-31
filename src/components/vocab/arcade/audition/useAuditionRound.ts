import { useRef, useState } from 'react';
import type { VocabCardRecord } from '../../../../types';
import {
  AuditionBeatAudioEngine,
  type AuditionDanceState,
  type AuditionFailureFeedback,
  type AuditionGrade,
  type AuditionIntroState,
  type AuditionTurnPlan,
  type TurnBeatBudget,
} from '../../../../utils/vocabAuditionEngine';
import { type AuditionDirectorState, type AuditionPostDanceReportData, type AuditionTurnAttemptLog } from '../../../../utils/auditionSmartDirector';
import type { AuditionBattleMode, AuditionPaceMode, AuditionPromptMode } from '../../../../utils/vocabAuditionEngine';

interface Options {
  phase: "summary" | "setup" | "playing";
  battleMode: AuditionBattleMode;
  paceMode: AuditionPaceMode;
  promptMode: AuditionPromptMode;
  progressiveEnabled: boolean;
  sessionSeed: number;
}

export function useAuditionRound({ phase, battleMode, paceMode, promptMode, progressiveEnabled, sessionSeed }: Options) {
  // Live full-song session state
  const [paused, setPaused] = useState(false);
  const [pauseElapsedSec, setPauseElapsedSec] = useState<number>(0);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [isOutro, setIsOutro] = useState(false);
  const [activeCard, setActiveCard] = useState<VocabCardRecord | null>(null);
  const [activeTurnPlan, setActiveTurnPlan] = useState<AuditionTurnPlan>({
    stageLevel: 1,
    requiredLetters: 1,
    totalLetters: 1,
    targetIndices: [0],
    activeTargetSlice: '',
    isFullWord: true,
    isFinishMove: false,
  });
  const [activeBudget, setActiveBudget] = useState<TurnBeatBudget>({
    measures: 2,
    totalBeats: 8,
    isFinishMove: false,
    durationSec: 4.5,
  });
  const [turnNumber, setTurnNumber] = useState(1);
  const [songClock, setSongClock] = useState({
    elapsedSec: 0,
    activeDurationSec: 120,
    remainingActiveSec: 120,
    progress: 0,
  });
  const [typedInput, setTypedInput] = useState('');
  const [wrongFlashOrderIdx, setWrongFlashOrderIdx] = useState<number | null>(null);
  const [wrongKeyFeedback, setWrongKeyFeedback] = useState<{
    keyChar: string;
    nonce: number;
  } | null>(null);
  const [orbInHitZone, setOrbInHitZone] = useState(false);
  const [score, setScore] = useState(0);
  const [rivalScore, setRivalScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [perfectChain, setPerfectChain] = useState(0);
  const [maxPerfectChain, setMaxPerfectChain] = useState(0);
  const [playerDanceState, setPlayerDanceState] = useState<AuditionDanceState>('groove');
  const [rivalDanceState, setRivalDanceState] = useState<AuditionDanceState>('groove');
  const [hitBurstNonce, setHitBurstNonce] = useState(0);
  const [lastCallout, setLastCallout] = useState<{
    id: number;
    grade: AuditionGrade;
    points: number;
    perfectChain: number;
    isFinishMove: boolean;
    revealedWord?: string;
    failure?: AuditionFailureFeedback;
    timingHint?: 'Hơi sớm' | 'Hơi muộn';
  } | null>(null);
  const [gradeCounts, setGradeCounts] = useState<Record<AuditionGrade, number>>({
    PERFECT: 0,
    GREAT: 0,
    COOL: 0,
    BAD: 0,
    MISS: 0,
  });
  const [missedWords, setMissedWords] = useState<string[]>([]);
  const [summaryDurationSec, setSummaryDurationSec] = useState(0);
  const [summaryCompleted, setSummaryCompleted] = useState(true);
  const [summaryNewBest, setSummaryNewBest] = useState(false);
  const [postDanceReport, setPostDanceReport] = useState<AuditionPostDanceReportData | null>(null);
  const [introState, setIntroState] = useState<AuditionIntroState>({
    isIntro: false,
    remainingBeats: 0,
    countdownLabel: null,
    progress: 1,
  });
  const [introGoFlash, setIntroGoFlash] = useState(false);
  const [settingsPopoverOpen, setSettingsPopoverOpen] = useState(false);
  const [inputFocused, setInputFocused] = useState(true);

  const [lastMatchCoinsAwarded, setLastMatchCoinsAwarded] = useState<number | null>(null);
  const [lastMatchStreakBonus, setLastMatchStreakBonus] = useState(0);
  const [lastMatchStarReason, setLastMatchStarReason] = useState<string | null>(null);

  // DOM & Audio refs (high-frequency 60fps updates without triggering full React renders)
  const audioEngineRef = useRef<AuditionBeatAudioEngine | null>(null);
  if (!audioEngineRef.current) {
    audioEngineRef.current = new AuditionBeatAudioEngine();
  }
  const orbRef = useRef<HTMLDivElement | null>(null);
  const orbFillRef = useRef<HTMLDivElement | null>(null);
  const beatCountBadgeRef = useRef<HTMLSpanElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const gameContainerRef = useRef<HTMLDivElement | null>(null);
  const settingsPopoverRef = useRef<HTMLDivElement | null>(null);

  // ONE persistent WebGL stage for the whole session: its DOM host is physically moved between
  // the lobby slot and the playing slot, so dancers are never re-created when the phase changes.
  const stageHostRef = useRef<HTMLDivElement | null>(null);
  if (!stageHostRef.current && typeof document !== 'undefined') {
    const host = document.createElement('div');
    host.className = 'w-full h-full';
    host.dataset.auditionStageHost = 'true';
    stageHostRef.current = host;
  }
  const [lobbySlot, setLobbySlot] = useState<HTMLDivElement | null>(null);
  const [playSlot, setPlaySlot] = useState<HTMLDivElement | null>(null);
  const [stageReady, setStageReady] = useState(false);
  const nativeFullscreenActiveRef = useRef(false);
  const wrongFlashTimerRef = useRef<number | null>(null);
  const wrongHintTimerRef = useRef<number | null>(null);
  const orbInHitZoneRef = useRef(false);
  const introGoTimerRef = useRef<number | null>(null);
  const turnAdvanceTimerRef = useRef<number | null>(null);
  const outroTimerRef = useRef<number | null>(null);
  const isComposingRef = useRef(false);

  const isIntroRef = useRef(false);
  const isOutroRef = useRef(false);
  const lastIntroCountdownRef = useRef<'3' | '2' | '1' | 'GO!' | null>(null);
  const turnStartBeatRef = useRef(0);
  const beatProgressRef = useRef(0);
  const turnResolvedRef = useRef(false);
  const isStartingRef = useRef(false);
  const pronUrlMapRef = useRef<Map<string, string>>(new Map());
  const wasTypedExactMatchRef = useRef(false);
  const sessionStartMsRef = useRef(Date.now());
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  const directorRef = useRef<AuditionDirectorState | null>(null);
  const turnWrongKeysRef = useRef<string[]>([]);
  const attemptLogsRef = useRef<AuditionTurnAttemptLog[]>([]);
  const songClockSyncAtRef = useRef(0);

  // Refs synced for timer/RAF turn expiry callback
  const stateRef = useRef({
    phase,
    turnNumber,
    activeCard,
    activeTurnPlan,
    activeBudget,
    score,
    rivalScore,
    combo,
    maxCombo,
    perfectChain,
    maxPerfectChain,
    battleMode,
    paceMode,
    promptMode,
    progressiveEnabled,
    sessionSeed,
    gradeCounts,
    missedWords,
  });
  stateRef.current = {
    phase,
    turnNumber,
    activeCard,
    activeTurnPlan,
    activeBudget,
    score,
    rivalScore,
    combo,
    maxCombo,
    perfectChain,
    maxPerfectChain,
    battleMode,
    paceMode,
    promptMode,
    progressiveEnabled,
    sessionSeed,
    gradeCounts,
    missedWords,
  };

  return { activeCard, activeTurnPlan, activeBudget, typedInput, wasTypedExactMatchRef, turnResolvedRef,
    audioEngineRef, wrongFlashOrderIdx, combo, wrongFlashTimerRef, wrongHintTimerRef,
    introGoTimerRef, turnAdvanceTimerRef, outroTimerRef, pronUrlMapRef, gameContainerRef,
    nativeFullscreenActiveRef, isOutroRef, setIsOutro, setPaused, setExitConfirmOpen,
    sessionStartMsRef, attemptLogsRef, stateRef, setSummaryDurationSec, setSummaryCompleted,
    setSummaryNewBest, setLastMatchCoinsAwarded, setLastMatchStreakBonus, setLastMatchStarReason,
    setPostDanceReport, setPlayerDanceState, setRivalDanceState, setHitBurstNonce, directorRef,
    turnStartBeatRef, beatProgressRef, orbInHitZoneRef, turnWrongKeysRef, setActiveCard,
    setActiveTurnPlan, setActiveBudget, setTurnNumber, setTypedInput, setWrongFlashOrderIdx,
    setWrongKeyFeedback, setOrbInHitZone, setLastCallout, inputRef, isIntroRef, setScore, setCombo,
    setMaxCombo, setPerfectChain, setMaxPerfectChain, setGradeCounts, setMissedWords, setRivalScore,
    settingsPopoverOpen, settingsPopoverRef, setSettingsPopoverOpen, paused, exitConfirmOpen,
    setPauseElapsedSec, pausedRef, songClockSyncAtRef, setSongClock, orbRef, orbFillRef,
    lastIntroCountdownRef, setIntroState, setIntroGoFlash, beatCountBadgeRef, isStartingRef,
    postDanceReport, summaryDurationSec, score, rivalScore, maxCombo, maxPerfectChain,
    summaryCompleted, summaryNewBest, lastMatchCoinsAwarded, lastMatchStreakBonus,
    lastMatchStarReason, stageHostRef, lobbySlot, playSlot, setStageReady, orbInHitZone,
    playerDanceState, rivalDanceState, songClock, turnNumber, introState, isOutro, hitBurstNonce,
    lastCallout, stageReady, setPlaySlot, introGoFlash, wrongKeyFeedback, setInputFocused,
    isComposingRef, inputFocused, pauseElapsedSec, setLobbySlot };
}

export type AuditionRound = ReturnType<typeof useAuditionRound>;
