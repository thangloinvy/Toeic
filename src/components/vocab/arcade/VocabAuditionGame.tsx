import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Flame,
  Gamepad2,
  Headphones,
  Layers,
  Music2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Upload,
  UserCheck,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { dataService } from '../../../services/dataService';
import type { AuditionSongRecord, VocabCardRecord } from '../../../types';
import {
  AUDITION_RIVAL_PROFILES,
  AUDITION_SPEED_PROFILES,
  AUDITION_SWEET_SPOT,
  AUDITION_TRACKS,
  AuditionBeatAudioEngine,
  buildAuditionCharSlots,
  buildProgressiveAuditionDeck,
  buildTeacherAuditionTrackSpec,
  checkAuditionTurnInput,
  computeAuditionTurnPlan,
  computeEffectiveAuditionBpm,
  computeProgressiveTurnBeatBudget,
  gradeAuditionTiming,
  shouldSpaceTriggerBeat,
  simulateRivalBotTurn,
  type AuditionBattleMode,
  type AuditionDanceState,
  type AuditionGrade,
  type AuditionGraphicsQuality,
  type AuditionPaceMode,
  type AuditionPromptMode,
  type AuditionTrackId,
  type AuditionTrackSpec,
} from '../../../utils/vocabAuditionEngine';
import { shuffleArray } from '../../../utils/vocabGames';
import {
  maskKeywordInSentence,
  speakEnglishWord,
} from '../../../utils/vocabStudy';
import {
  AUDITION_AVATAR_PRESETS,
  pickRivalAvatarPreset,
  type AuditionAvatarId,
} from '../../../utils/vrmDanceChoreography';
import { inferAuditionDanceSlotFromFilename } from '../../../utils/mixamoVrmRetarget';
import { Audition3DStage } from './Audition3DStage';
import { GameSummaryCard } from './GameSummaryCard';

interface VocabAuditionGameProps {
  poolCards: VocabCardRecord[];
  allCards: VocabCardRecord[];
  pin?: string;
  soundEnabled: boolean;
  bestScore?: number | null;
  studentName?: string;
  onCompleteSession: (result: {
    score: number;
    durationSeconds: number;
    accuracy: number;
    missedWords: string[];
  }) => void;
  onReviewMissedInFlashcard?: (words: string[]) => void;
  onBackToArcade: () => void;
}

const QUALITY_OPTIONS: ReadonlyArray<{
  id: AuditionGraphicsQuality;
  label: string;
  hint: string;
}> = [
  { id: 'high', label: '3D Cao', hint: 'Đèn sân khấu + bóng + hạt 3D' },
  { id: 'medium', label: '3D Vừa', hint: 'Nhẹ cho laptop/tablet thường' },
  { id: 'lite_2d', label: '2D Nhẹ', hint: '60 FPS cho điện thoại yếu' },
];

const GRADE_STYLE: Record<AuditionGrade, string> = {
  PERFECT: 'from-amber-300 via-yellow-200 to-amber-400 text-amber-950 shadow-[0_0_32px_rgba(251,191,36,0.9)]',
  GREAT: 'from-cyan-300 to-sky-400 text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.8)]',
  COOL: 'from-emerald-300 to-teal-400 text-slate-950 shadow-[0_0_20px_rgba(52,211,153,0.7)]',
  BAD: 'from-slate-300 to-slate-400 text-slate-900',
  MISS: 'from-rose-500 to-red-600 text-white shadow-[0_0_24px_rgba(244,63,94,0.7)]',
};

export const VocabAuditionGame: React.FC<VocabAuditionGameProps> = ({
  poolCards,
  allCards,
  pin,
  soundEnabled,
  bestScore,
  studentName = 'Bạn',
  onCompleteSession,
  onReviewMissedInFlashcard,
  onBackToArcade,
}) => {
  const [phase, setPhase] = useState<'setup' | 'playing' | 'summary'>('setup');
  const [trackId, setTrackId] = useState<AuditionTrackId>('seoul_pop');
  const [teacherSongs, setTeacherSongs] = useState<AuditionSongRecord[]>([]);
  const [previewingTrackId, setPreviewingTrackId] = useState<string | null>(null);
  const [progressiveEnabled, setProgressiveEnabled] = useState(true);
  const [metronomeOnCustomAudio, setMetronomeOnCustomAudio] = useState(true);
  const [battleMode, setBattleMode] = useState<AuditionBattleMode>('rival_dancer');
  const [promptMode, setPromptMode] = useState<AuditionPromptMode>('full_visible');
  const [paceMode, setPaceMode] = useState<AuditionPaceMode>('normal');
  const [graphicsQuality, setGraphicsQuality] = useState<AuditionGraphicsQuality>('high');
  const [roundLimit, setRoundLimit] = useState<8 | 12 | 16>(12);
  const [offsetMs, setOffsetMs] = useState<number>(0);
  const [musicMuted, setMusicMuted] = useState(false);
  const [avatarId, setAvatarId] = useState<AuditionAvatarId>('vita');

  // Optional local VRoid Studio / Adobe Mixamo .glb avatar + .fbx dance clips
  const [customAvatarUrl, setCustomAvatarUrl] = useState<string | null>(null);
  const [customAvatarName, setCustomAvatarName] = useState<string>('');
  const [customAvatarNotice, setCustomAvatarNotice] = useState<{
    msg: string;
    isError?: boolean;
  } | null>(null);
  const [customDanceClips, setCustomDanceClips] = useState<
    Partial<Record<AuditionDanceState, string>>
  >({});
  const [mixamoClipLabels, setMixamoClipLabels] = useState<string[]>([]);
  const [loadedMixamoSlots, setLoadedMixamoSlots] = useState<AuditionDanceState[]>([]);
  const [lobbyPreviewState, setLobbyPreviewState] = useState<AuditionDanceState>('groove');
  const customDanceUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      for (const u of customDanceUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
      customDanceUrlsRef.current = [];
    };
  }, []);

  // Live session state
  const [paused, setPaused] = useState(false);
  const [deck, setDeck] = useState<VocabCardRecord[]>([]);
  const [turnIndex, setTurnIndex] = useState(0);
  const [typedInput, setTypedInput] = useState('');
  const [score, setScore] = useState(0);
  const [rivalScore, setRivalScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [perfectChain, setPerfectChain] = useState(0);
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

  // DOM & Audio refs (high-frequency 60fps updates without triggering full React renders)
  const audioEngineRef = useRef<AuditionBeatAudioEngine | null>(null);
  if (!audioEngineRef.current) {
    audioEngineRef.current = new AuditionBeatAudioEngine();
  }
  const orbRef = useRef<HTMLDivElement | null>(null);
  const orbFillRef = useRef<HTMLDivElement | null>(null);
  const measureBadgeRef = useRef<HTMLSpanElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const turnStartBeatRef = useRef(0);
  const beatProgressRef = useRef(0);
  const turnResolvedRef = useRef(false);
  const lastCountdownTickRef = useRef(-1);
  const wasTypedExactMatchRef = useRef(false);
  const sessionStartMsRef = useRef(Date.now());
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  // Refs synced for timer/RAF turn expiry callback
  const stateRef = useRef({
    phase,
    turnIndex,
    deck,
    score,
    rivalScore,
    combo,
    perfectChain,
    battleMode,
    paceMode,
    progressiveEnabled,
    gradeCounts,
    missedWords,
  });
  stateRef.current = {
    phase,
    turnIndex,
    deck,
    score,
    rivalScore,
    combo,
    perfectChain,
    battleMode,
    paceMode,
    progressiveEnabled,
    gradeCounts,
    missedWords,
  };

  useEffect(() => {
    let active = true;
    void dataService
      .getStudentAuditionSongs(pin)
      .then((rows) => {
        if (!active) return;
        setTeacherSongs(rows);
        if (rows.length > 0) {
          setTrackId((prev) =>
            prev === 'seoul_pop' ? `teacher:${rows[0].id}` : prev
          );
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [pin]);

  const teacherTracks = useMemo<AuditionTrackSpec[]>(
    () => teacherSongs.map((s) => buildTeacherAuditionTrackSpec(s)),
    [teacherSongs]
  );

  const allTracks = useMemo<AuditionTrackSpec[]>(
    () => [...teacherTracks, ...AUDITION_TRACKS],
    [teacherTracks]
  );

  const track = useMemo(
    () => allTracks.find((t) => t.id === trackId) ?? AUDITION_TRACKS[0],
    [allTracks, trackId]
  );

  const speedProfile = AUDITION_SPEED_PROFILES[paceMode] ?? AUDITION_SPEED_PROFILES.normal;
  const effectiveBpm = computeEffectiveAuditionBpm(track.bpm, paceMode);

  const rivalProfile =
    battleMode === 'solo' ? null : AUDITION_RIVAL_PROFILES[battleMode];

  const selectedAvatar = useMemo(
    () =>
      AUDITION_AVATAR_PRESETS.find((p) => p.id === avatarId) ??
      AUDITION_AVATAR_PRESETS[0],
    [avatarId]
  );
  const rivalAvatar = useMemo(
    () => (rivalProfile ? pickRivalAvatarPreset(avatarId) : null),
    [avatarId, rivalProfile]
  );
  const activePlayerAvatarUrl = customAvatarUrl ?? selectedAvatar.modelUrl;
  const activeRivalAvatarUrl = rivalAvatar?.modelUrl ?? null;

  const currentCard = deck[turnIndex] ?? null;
  const currentTurnPlan = useMemo(
    () =>
      currentCard
        ? computeAuditionTurnPlan({
            word: currentCard.word,
            turnIndex,
            totalTurns: deck.length,
            progressiveEnabled,
          })
        : {
            stageLevel: 1,
            requiredLetters: 1,
            totalLetters: 1,
            activeTargetSlice: '',
            isFullWord: true,
            isFinishMove: false,
          },
    [currentCard, deck.length, progressiveEnabled, turnIndex]
  );

  const currentBudget = useMemo(
    () =>
      currentCard
        ? computeProgressiveTurnBeatBudget({
            word: currentCard.word,
            requiredLetters: currentTurnPlan.requiredLetters,
            bpm: track.bpm,
            pace: paceMode,
            isFinishMove: currentTurnPlan.isFinishMove,
          })
        : { measures: 2, totalBeats: 8, isFinishMove: false, durationSec: 4.5 },
    [currentCard, currentTurnPlan.isFinishMove, currentTurnPlan.requiredLetters, paceMode, track.bpm]
  );

  const isTypedExactMatch = useMemo(
    () =>
      currentCard
        ? checkAuditionTurnInput(
            typedInput,
            currentTurnPlan.activeTargetSlice,
            currentCard.word
          )
        : false,
    [currentCard, currentTurnPlan.activeTargetSlice, typedInput]
  );

  useEffect(() => {
    if (
      phase === 'playing' &&
      isTypedExactMatch &&
      !wasTypedExactMatchRef.current &&
      !turnResolvedRef.current
    ) {
      audioEngineRef.current?.playWordReadyCue();
    }
    wasTypedExactMatchRef.current = isTypedExactMatch;
  }, [isTypedExactMatch, phase]);

  const charSlots = useMemo(
    () =>
      currentCard
        ? buildAuditionCharSlots(
            currentCard.word,
            typedInput,
            promptMode,
            currentTurnPlan.requiredLetters
          )
        : [],
    [currentCard, currentTurnPlan.requiredLetters, promptMode, typedInput]
  );

  const isFever = combo >= 4;

  // Clean up Web Audio & local object URLs on unmount
  useEffect(() => {
    const engine = audioEngineRef.current;
    return () => {
      engine?.stop();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (customAvatarUrl) {
        URL.revokeObjectURL(customAvatarUrl);
      }
    };
  }, [customAvatarUrl]);

  useEffect(() => {
    audioEngineRef.current?.setMuted(musicMuted);
  }, [musicMuted]);

  useEffect(() => {
    audioEngineRef.current?.setOffsetMs(offsetMs);
  }, [offsetMs]);

  const finishGame = useCallback(
    (
      finalScore: number,
      finalGradeCounts: Record<AuditionGrade, number>,
      finalMissedWords: string[]
    ) => {
      audioEngineRef.current?.stop();
      const durationSeconds = Math.max(
        5,
        Math.round((Date.now() - sessionStartMsRef.current) / 1000)
      );
      const totalHits =
        finalGradeCounts.PERFECT +
        finalGradeCounts.GREAT +
        finalGradeCounts.COOL +
        finalGradeCounts.BAD;
      const totalTurns = totalHits + finalGradeCounts.MISS;
      const accuracy =
        totalTurns > 0 ? Math.round((totalHits / totalTurns) * 100) : 0;

      setSummaryDurationSec(durationSeconds);
      setPhase('summary');
      const finalDidWin =
        stateRef.current.battleMode === 'solo' ||
        finalScore >= stateRef.current.rivalScore;
      audioEngineRef.current?.playMatchFinishSfx(finalDidWin);
      onCompleteSession({
        score: finalScore,
        durationSeconds,
        accuracy,
        missedWords: Array.from(new Set(finalMissedWords)),
      });
    },
    [onCompleteSession]
  );

  const advanceOrFinishTurn = useCallback(
    (
      nextIdx: number,
      finalScore: number,
      finalCounts: Record<AuditionGrade, number>,
      finalMissed: string[]
    ) => {
      const currentDeck = stateRef.current.deck;
      if (nextIdx >= currentDeck.length) {
        finishGame(finalScore, finalCounts, finalMissed);
        return;
      }
      const prevPlan = computeAuditionTurnPlan({
        word: currentDeck[nextIdx - 1]?.word ?? '',
        turnIndex: Math.max(0, nextIdx - 1),
        totalTurns: currentDeck.length,
        progressiveEnabled: stateRef.current.progressiveEnabled,
      });
      const nextPlan = computeAuditionTurnPlan({
        word: currentDeck[nextIdx]?.word ?? '',
        turnIndex: nextIdx,
        totalTurns: currentDeck.length,
        progressiveEnabled: stateRef.current.progressiveEnabled,
      });
      if (nextPlan.isFinishMove && !prevPlan.isFinishMove) {
        audioEngineRef.current?.playFinishMoveAlertSfx();
      } else if (nextPlan.requiredLetters > prevPlan.requiredLetters) {
        audioEngineRef.current?.playLevelUpSfx(nextPlan.stageLevel);
      }

      turnStartBeatRef.current = audioEngineRef.current?.getCurrentBeatFloat() ?? 0;
      beatProgressRef.current = 0;
      turnResolvedRef.current = false;
      lastCountdownTickRef.current = -1;
      wasTypedExactMatchRef.current = false;
      setTurnIndex(nextIdx);
      setTypedInput('');
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
    },
    [finishGame]
  );

  const resolveTurn = useCallback(
    (reason: 'space' | 'timeout') => {
      if (turnResolvedRef.current) return;
      const snap = stateRef.current;
      const card = snap.deck[snap.turnIndex];
      if (!card || snap.phase !== 'playing') return;

      turnResolvedRef.current = true;
      const plan = computeAuditionTurnPlan({
        word: card.word,
        turnIndex: snap.turnIndex,
        totalTurns: snap.deck.length,
        progressiveEnabled: snap.progressiveEnabled,
      });
      const budget = computeProgressiveTurnBeatBudget({
        word: card.word,
        requiredLetters: plan.requiredLetters,
        bpm: track.bpm,
        pace: snap.paceMode,
        isFinishMove: plan.isFinishMove,
      });
      const progress = reason === 'timeout' ? 1.15 : beatProgressRef.current;
      const typedOk =
        reason === 'space' &&
        checkAuditionTurnInput(typedInput, plan.activeTargetSlice, card.word);

      const timing = gradeAuditionTiming({
        beatProgress: progress,
        typedCorrect: typedOk,
        combo: snap.combo,
        perfectChain: snap.perfectChain,
        isFinishMove: budget.isFinishMove,
        isFever: snap.combo >= 4,
        paceMode: snap.paceMode,
      });

      audioEngineRef.current?.playHitSfx(timing.grade, {
        perfectChain: timing.nextPerfectChain,
        isFinishMove: budget.isFinishMove,
        isFever: timing.nextCombo >= 4,
      });
      if (snap.combo < 4 && timing.nextCombo >= 4) {
        audioEngineRef.current?.playFeverStartSfx();
      }
      if (soundEnabled && timing.grade !== 'MISS') {
        speakEnglishWord(card.word);
      }

      const nextScore = snap.score + timing.points;
      const nextCounts = {
        ...snap.gradeCounts,
        [timing.grade]: snap.gradeCounts[timing.grade] + 1,
      };
      const nextMissed =
        timing.grade === 'MISS' ? [...snap.missedWords, card.word] : snap.missedWords;

      setScore(nextScore);
      setCombo(timing.nextCombo);
      setMaxCombo((prev) => Math.max(prev, timing.nextCombo));
      setPerfectChain(timing.nextPerfectChain);
      setPlayerDanceState(timing.danceState);
      setGradeCounts(nextCounts);
      setMissedWords(nextMissed);

      if (timing.grade !== 'MISS') {
        setHitBurstNonce((n) => n + 1);
      }

      if (snap.battleMode !== 'solo') {
        const botRes = simulateRivalBotTurn(
          snap.battleMode,
          snap.turnIndex,
          budget.isFinishMove
        );
        setRivalScore((prev) => prev + botRes.points);
        setRivalDanceState(botRes.danceState);
      }

      setLastCallout({
        id: Date.now(),
        grade: timing.grade,
        points: timing.points,
        perfectChain: timing.nextPerfectChain,
        isFinishMove: budget.isFinishMove,
        revealedWord: timing.grade === 'MISS' ? card.word : undefined,
      });

      // Brief beat-recovery window before loading next word
      window.setTimeout(() => {
        if (stateRef.current.phase !== 'playing') return;
        advanceOrFinishTurn(snap.turnIndex + 1, nextScore, nextCounts, nextMissed);
      }, timing.grade === 'MISS' ? 950 : 480);
    },
    [advanceOrFinishTurn, soundEnabled, track.bpm, typedInput]
  );

  const resolveTurnRef = useRef(resolveTurn);
  resolveTurnRef.current = resolveTurn;

  // 60 FPS Looping 4-Beat Audition Bar Orb & Multi-Measure Turn Expiry Loop
  useEffect(() => {
    if (phase !== 'playing' || !currentCard) return;

    let rafId = 0;
    const tick = () => {
      if (!pausedRef.current && audioEngineRef.current) {
        const beatNow = audioEngineRef.current.getCurrentBeatFloat();
        const elapsedBeats = Math.max(0, beatNow - turnStartBeatRef.current);
        const totalBeats = currentBudget.totalBeats;
        const cycleProgress =
          elapsedBeats >= totalBeats
            ? Math.min(1.03, 1 + (elapsedBeats - totalBeats) / 4)
            : (elapsedBeats % 4) / 4;
        beatProgressRef.current = cycleProgress;

        const pct = Math.min(100, Math.max(0, cycleProgress * 100));
        if (orbRef.current) {
          orbRef.current.style.left = `${pct}%`;
        }
        if (orbFillRef.current) {
          orbFillRef.current.style.width = `${pct}%`;
        }
        if (measureBadgeRef.current) {
          const curMeasure = Math.min(
            currentBudget.measures,
            Math.floor(elapsedBeats / 4) + 1
          );
          measureBadgeRef.current.textContent = `Ô nhịp ${curMeasure}/${currentBudget.measures}`;
        }

        // Audition 4-beat countdown ticks during the final measure before timeout
        const inFinalMeasure = elapsedBeats >= Math.max(0, totalBeats - 4) && elapsedBeats < totalBeats;
        if (inFinalMeasure && !turnResolvedRef.current) {
          const intBeat = Math.floor(elapsedBeats);
          if (intBeat !== lastCountdownTickRef.current) {
            lastCountdownTickRef.current = intBeat;
            const beatInBar = ((intBeat % 4) + 1) as 1 | 2 | 3 | 4;
            audioEngineRef.current?.playBeatCountdownTick(beatInBar);
          }
        }

        if (!turnResolvedRef.current && elapsedBeats >= totalBeats + 0.12) {
          resolveTurnRef.current('timeout');
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [phase, currentCard, currentBudget.measures, currentBudget.totalBeats]);

  const handleToggleTrackPreview = useCallback(
    (targetTrack: AuditionTrackSpec) => {
      const engine = audioEngineRef.current;
      if (!engine) return;
      if (previewingTrackId === targetTrack.id) {
        engine.stop();
        setPreviewingTrackId(null);
        return;
      }
      setTrackId(targetTrack.id);
      setPreviewingTrackId(targetTrack.id);
      if (targetTrack.audioUrl) {
        engine.previewUrl(targetTrack.audioUrl, paceMode);
      } else {
        engine.start(targetTrack, offsetMs, { paceMode });
      }
      engine.setMuted(musicMuted);
    },
    [musicMuted, offsetMs, paceMode, previewingTrackId]
  );

  const handleStartGame = useCallback(() => {
    const picked = progressiveEnabled
      ? buildProgressiveAuditionDeck(poolCards, roundLimit, shuffleArray)
      : shuffleArray(poolCards).slice(0, roundLimit);
    if (picked.length === 0) return;

    setPreviewingTrackId(null);
    setDeck(picked);
    setTurnIndex(0);
    setTypedInput('');
    setScore(0);
    setRivalScore(0);
    setCombo(0);
    setMaxCombo(0);
    setPerfectChain(0);
    setPlayerDanceState('groove');
    setRivalDanceState('groove');
    setLastCallout(null);
    setGradeCounts({
      PERFECT: 0,
      GREAT: 0,
      COOL: 0,
      BAD: 0,
      MISS: 0,
    });
    setMissedWords([]);
    setPaused(false);

    turnResolvedRef.current = false;
    beatProgressRef.current = 0;
    turnStartBeatRef.current = 0;
    lastCountdownTickRef.current = -1;
    wasTypedExactMatchRef.current = false;
    sessionStartMsRef.current = Date.now();

    audioEngineRef.current?.start(track, offsetMs, {
      paceMode,
      metronomeOnCustomAudio,
    });
    audioEngineRef.current?.setMuted(musicMuted);
    setPhase('playing');
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
  }, [
    metronomeOnCustomAudio,
    musicMuted,
    offsetMs,
    paceMode,
    poolCards,
    progressiveEnabled,
    roundLimit,
    track,
  ]);

  const handleTogglePause = () => {
    if (paused) {
      audioEngineRef.current?.resume();
      setPaused(false);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    } else {
      audioEngineRef.current?.pause();
      setPaused(true);
    }
  };

  const handleSelectCustomGlb = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/\.(glb|vrm)$/i.test(file.name)) {
      setCustomAvatarNotice({
        msg: 'Chỉ hỗ trợ file 3D định dạng .glb (xuất từ VRoid Studio / Mixamo / Blender).',
        isError: true,
      });
      return;
    }
    if (customAvatarUrl) {
      URL.revokeObjectURL(customAvatarUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    setCustomAvatarUrl(nextUrl);
    setCustomAvatarName(file.name);
    setCustomAvatarNotice({
      msg: `Đang nạp "${file.name}" lên sân khấu 3D...`,
      isError: false,
    });
  };

  const handleSelectMixamoFbxFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    const validClips = files.filter((f) => /\.(fbx|vrma)$/i.test(f.name));
    if (validClips.length === 0) {
      setCustomAvatarNotice({
        msg: 'Vui lòng chọn file động tác nhảy định dạng .vrma hoặc Mixamo .fbx (Without Skin, 30fps).',
        isError: true,
      });
      return;
    }

    for (const oldUrl of customDanceUrlsRef.current) {
      URL.revokeObjectURL(oldUrl);
    }
    const createdUrls: string[] = [];
    const nextMap: Partial<Record<AuditionDanceState, string>> = {};
    const labels: string[] = [];

    if (validClips.length === 1) {
      const f = validClips[0];
      const url = URL.createObjectURL(f);
      createdUrls.push(url);
      const inferred = inferAuditionDanceSlotFromFilename(f.name);
      if (inferred === 'miss' || inferred === 'idle') {
        nextMap[inferred] = url;
      } else {
        // Apply single dance clip across primary dance states so user immediately sees it play live
        nextMap.groove = url;
        nextMap.great = url;
        nextMap.perfect = url;
        nextMap.fever = url;
      }
      labels.push(f.name);
    } else {
      const fallbackQueue: AuditionDanceState[] = ['groove', 'perfect', 'fever', 'idle', 'great', 'miss'];
      for (const f of validClips) {
        const url = URL.createObjectURL(f);
        createdUrls.push(url);
        const inferred =
          inferAuditionDanceSlotFromFilename(f.name) ??
          fallbackQueue.find((slot) => !nextMap[slot]) ??
          'groove';
        nextMap[inferred] = url;
        labels.push(`${f.name} → ${inferred}`);
      }
    }

    customDanceUrlsRef.current = createdUrls;
    setCustomDanceClips(nextMap);
    setMixamoClipLabels(labels);
    setCustomAvatarNotice({
      msg: `Đã nạp ${validClips.length} file MoCap (.vrma / .fbx). Vũ công 3D sẽ chuyển động theo MoCap thật!`,
      isError: false,
    });
  };

  const handleClearCustomDanceClips = () => {
    for (const oldUrl of customDanceUrlsRef.current) {
      URL.revokeObjectURL(oldUrl);
    }
    customDanceUrlsRef.current = [];
    setCustomDanceClips({});
    setMixamoClipLabels([]);
    setLoadedMixamoSlots([]);
  };

  const getBeatFloat = useCallback(
    () => audioEngineRef.current?.getCurrentBeatFloat() ?? performance.now() / 600,
    []
  );
  const getBeatPulse = useCallback(
    () => audioEngineRef.current?.getBeatPulse() ?? 0.3,
    []
  );

  // ============================================================================
  // SUMMARY PHASE
  // ============================================================================
  if (phase === 'summary') {
    const totalHits =
      gradeCounts.PERFECT + gradeCounts.GREAT + gradeCounts.COOL + gradeCounts.BAD;
    const totalTurns = totalHits + gradeCounts.MISS;
    const accuracy = totalTurns > 0 ? Math.round((totalHits / totalTurns) * 100) : 0;
    const durationMin = Math.floor(summaryDurationSec / 60);
    const durationRemSec = summaryDurationSec % 60;
    const durationLabel =
      durationMin > 0 ? `${durationMin}p ${durationRemSec}s` : `${durationRemSec}s`;

    return (
      <div className="space-y-4">
        <div className="rounded-2xl bg-gradient-to-br from-[#0b1028] via-[#1a1548] to-[#0f172a] border border-indigo-500/30 text-white p-5 sm:p-6 shadow-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300">
                Audition 3D · {track.title} ({track.bpm} BPM)
              </div>
              <h3 className="text-xl font-extrabold mt-0.5">
                {rivalProfile
                  ? score > rivalScore
                    ? `🏆 Chiến thắng ${rivalProfile.name}!`
                    : score === rivalScore
                      ? `🤝 Hòa điểm cùng ${rivalProfile.name}!`
                      : `🔥 Chưa vượt qua ${rivalProfile.name} — Thử lại ngay!`
                  : '✨ Hoàn thành sàn diễn Từ vựng 3D!'}
              </h3>
            </div>
            {rivalProfile ? (
              <div className="flex items-center gap-3 rounded-xl bg-white/10 border border-white/15 px-4 py-2 text-xs font-bold tabular-nums">
                <span className="text-amber-300">
                  {studentName}: {score.toLocaleString('vi-VN')}
                </span>
                <span className="text-white/40">vs</span>
                <span className="text-pink-300">
                  {rivalProfile.name}: {rivalScore.toLocaleString('vi-VN')}
                </span>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-xs tabular-nums">
            <div className="rounded-xl bg-amber-400/15 border border-amber-300/30 p-2.5">
              <div className="text-[10px] font-bold text-amber-200">PERFECT</div>
              <div className="text-lg font-black text-amber-300">{gradeCounts.PERFECT}</div>
            </div>
            <div className="rounded-xl bg-cyan-400/15 border border-cyan-300/30 p-2.5">
              <div className="text-[10px] font-bold text-cyan-200">GREAT</div>
              <div className="text-lg font-black text-cyan-300">{gradeCounts.GREAT}</div>
            </div>
            <div className="rounded-xl bg-emerald-400/15 border border-emerald-300/30 p-2.5">
              <div className="text-[10px] font-bold text-emerald-200">COOL</div>
              <div className="text-lg font-black text-emerald-300">{gradeCounts.COOL}</div>
            </div>
            <div className="rounded-xl bg-slate-400/15 border border-slate-300/30 p-2.5">
              <div className="text-[10px] font-bold text-slate-200">BAD</div>
              <div className="text-lg font-black text-slate-200">{gradeCounts.BAD}</div>
            </div>
            <div className="rounded-xl bg-rose-500/20 border border-rose-400/30 p-2.5">
              <div className="text-[10px] font-bold text-rose-200">MISS</div>
              <div className="text-lg font-black text-rose-300">{gradeCounts.MISS}</div>
            </div>
            <div className="rounded-xl bg-violet-500/20 border border-violet-400/30 p-2.5">
              <div className="text-[10px] font-bold text-violet-200">MAX COMBO</div>
              <div className="text-lg font-black text-violet-200">x{maxCombo}</div>
            </div>
          </div>
        </div>

        <GameSummaryCard
          gameTitle="Vocab Audition 3D"
          score={score}
          durationLabel={durationLabel}
          accuracy={accuracy}
          isNewPersonalBest={bestScore == null || score > bestScore}
          missedWords={missedWords}
          allCards={allCards}
          onPlayAgain={() => setPhase('setup')}
          onReviewMissedInFlashcard={onReviewMissedInFlashcard}
          onBackToArcade={onBackToArcade}
        />
      </div>
    );
  }

  // ============================================================================
  // PLAYING PHASE (60/40 SPLIT: 3D STAGE TOP + BEAT TYPING DECK BOTTOM)
  // ============================================================================
  if (phase === 'playing' && currentCard) {
    const contextSentence = currentCard.example_sentence
      ? maskKeywordInSentence(currentCard.example_sentence, currentCard.word)
      : '';

    return (
      <div className="rounded-3xl overflow-hidden border border-indigo-500/30 bg-[#070b1d] text-white shadow-2xl">
        {/* TOP 60%: 3D AUDITION STAGE + FLOATING HUD */}
        <div className="relative h-[340px] sm:h-[400px] lg:h-[440px] w-full p-2">
          <Audition3DStage
            quality={graphicsQuality}
            accentHex={track.accentHex}
            secondaryHex={track.secondaryHex}
            playerName={studentName}
            playerAvatarUrl={activePlayerAvatarUrl}
            rivalName={rivalProfile?.name ?? null}
            rivalAvatarUrl={activeRivalAvatarUrl}
            playerDanceState={playerDanceState}
            rivalDanceState={rivalDanceState}
            isFever={isFever}
            combo={combo}
            bpm={effectiveBpm}
            paceMode={paceMode}
            getBeatFloat={getBeatFloat}
            getBeatPulse={getBeatPulse}
            hitBurstNonce={hitBurstNonce}
            lastGrade={lastCallout?.grade ?? null}
            isCustomUpload={Boolean(customAvatarUrl)}
            customDanceClips={customDanceClips}
            onCustomAvatarStatus={(msg, isError) => setCustomAvatarNotice({ msg, isError })}
            onMixamoStatusChange={setLoadedMixamoSlots}
          />

          {/* Top Left Floating Scoreboard */}
          <div className="absolute top-4 left-4 right-4 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
            <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
              <div className="rounded-2xl bg-slate-950/75 backdrop-blur-md border border-white/15 px-3.5 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                  {studentName} · {turnIndex + 1}/{deck.length}
                </div>
                <div className="text-xl font-black text-white tabular-nums">
                  {score.toLocaleString('vi-VN')}
                </div>
              </div>

              {rivalProfile ? (
                <div className="rounded-2xl bg-slate-950/75 backdrop-blur-md border border-pink-400/30 px-3.5 py-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-pink-300">
                    VS {rivalProfile.name}
                  </div>
                  <div className="text-xl font-black text-pink-200 tabular-nums">
                    {rivalScore.toLocaleString('vi-VN')}
                  </div>
                </div>
              ) : null}

              {combo > 0 ? (
                <div
                  className={`rounded-2xl px-3 py-2 border font-extrabold text-xs flex items-center gap-1.5 backdrop-blur-md ${
                    isFever
                      ? 'bg-amber-400/25 border-amber-300 text-amber-200'
                      : 'bg-indigo-500/25 border-indigo-300/40 text-indigo-100'
                  }`}
                >
                  <Flame className="w-4 h-4 text-amber-300" />
                  <span>
                    {combo} COMBO{isFever ? ' · FEVER x1.5!' : ''}
                  </span>
                </div>
              ) : null}
            </div>

            {/* Top Right Stage Controls */}
            <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
              <div className="hidden sm:inline-flex items-center rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 p-0.5 text-[11px] font-bold">
                {QUALITY_OPTIONS.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setGraphicsQuality(q.id)}
                    className={`px-2 py-1 rounded-lg transition-colors ${
                      graphicsQuality === q.id
                        ? 'bg-white text-slate-950'
                        : 'text-white/75 hover:text-white'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setMusicMuted((m) => !m)}
                aria-label={musicMuted ? 'Bật nhạc nền' : 'Tắt nhạc nền'}
                className="p-2 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-white/85 hover:text-white"
              >
                {musicMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={handleTogglePause}
                aria-label={paused ? 'Tiếp tục' : 'Tạm dừng'}
                className="p-2 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-white/85 hover:text-white"
              >
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  audioEngineRef.current?.stop();
                  setPhase('setup');
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-xs font-bold text-white/85 hover:text-white"
              >
                Thoát sàn
              </button>
            </div>
          </div>

          {/* Center Audition Judgment Callout */}
          {lastCallout ? (
            <div
              key={lastCallout.id}
              className="pointer-events-none absolute inset-x-0 bottom-4 flex flex-col items-center justify-center gap-1"
            >
              <div
                className={`px-5 py-1.5 rounded-full bg-gradient-to-r text-base sm:text-xl font-black tracking-wider uppercase animate-bounce ${GRADE_STYLE[lastCallout.grade]}`}
              >
                {lastCallout.grade}
                {lastCallout.grade === 'PERFECT' && lastCallout.perfectChain > 1
                  ? ` x${lastCallout.perfectChain}!`
                  : ''}
                {lastCallout.points > 0 ? ` +${lastCallout.points}` : ''}
              </div>
              {lastCallout.revealedWord ? (
                <div className="px-3 py-1 rounded-full bg-rose-950/90 border border-rose-400/50 text-xs font-bold text-rose-100">
                  Đáp án đúng: <span className="text-amber-300">{lastCallout.revealedWord}</span>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* BOTTOM 40%: GLASSMORPHISM BEAT BAR + TYPING ARENA */}
        <div className="bg-slate-950/95 border-t border-white/15 p-4 sm:p-5 space-y-4">
          {/* Prompt Meaning + Finish Move Tag */}
          <div className="flex flex-col items-center text-center gap-1.5">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-cyan-200 tabular-nums">
                {track.title} · {effectiveBpm} BPM ({speedProfile.shortLabel}) ·{' '}
                <span ref={measureBadgeRef}>Ô nhịp 1/{currentBudget.measures}</span>
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wide ${
                  currentTurnPlan.isFinishMove
                    ? 'bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950'
                    : 'bg-pink-500/25 border border-pink-400/40 text-pink-200'
                }`}
              >
                {currentTurnPlan.isFinishMove
                  ? '⚡ Finish Move · Full từ x2 Điểm'
                  : currentTurnPlan.isFullWord
                    ? `Lv.${currentTurnPlan.stageLevel} · Full từ`
                    : `Lv.${currentTurnPlan.stageLevel} · Gõ ${currentTurnPlan.requiredLetters}/${currentTurnPlan.totalLetters} phím`}
              </span>
              {currentCard.part_of_speech ? (
                <span className="px-2 py-0.5 rounded-full bg-indigo-500/25 border border-indigo-400/30 text-[11px] font-semibold text-indigo-200">
                  {currentCard.part_of_speech}
                </span>
              ) : null}
            </div>

            <div className="text-base sm:text-xl font-extrabold text-white max-w-2xl leading-snug">
              {currentCard.toeic_meaning}
            </div>
            {!currentTurnPlan.isFullWord ? (
              <div className="text-[11px] font-bold text-amber-300">
                Lượt làm nóng: chỉ cần gõ {currentTurnPlan.requiredLetters} chữ cái phát sáng đầu tiên rồi nhấn Space!
              </div>
            ) : null}
            {contextSentence ? (
              <p className="text-xs text-slate-300 max-w-2xl italic">{contextSentence}</p>
            ) : null}
          </div>

          {/* Live Per-Character Slots */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {charSlots.map((slot, idx) => {
              if (slot.char === ' ') {
                return <div key={idx} className="w-3" aria-hidden="true" />;
              }
              const letter =
                slot.typedChar !== null
                  ? slot.typedChar
                  : slot.hintChar !== null
                    ? slot.hintChar
                    : '•';
              return (
                <span
                  key={idx}
                  className={`w-7 h-9 sm:w-8 sm:h-10 rounded-lg border flex items-center justify-center font-mono text-sm sm:text-base font-extrabold transition-all ${
                    slot.status === 'auto'
                      ? 'bg-white/[0.04] border-white/10 text-slate-500/75 opacity-60'
                      : slot.status === 'correct'
                        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.45)]'
                        : slot.status === 'wrong'
                          ? 'bg-rose-500/30 border-rose-400 text-rose-100'
                          : slot.isNextCursor && slot.hintChar !== null
                            ? 'bg-cyan-500/25 border-cyan-300 ring-2 ring-cyan-400/50 text-white scale-105'
                            : slot.hintChar !== null
                              ? promptMode === 'full_visible'
                                ? 'bg-white/15 border-cyan-300/40 text-white shadow-[0_0_10px_rgba(34,211,238,0.18)]'
                                : 'bg-white/10 border-white/25 text-cyan-200/80'
                              : slot.isNextCursor
                                ? 'bg-cyan-500/15 border-cyan-300/70 text-cyan-200'
                                : 'bg-white/5 border-white/15 text-slate-500'
                  }`}
                >
                  {letter}
                </span>
              );
            })}
          </div>

          {/* Audition Beat Bar */}
          <div className="max-w-2xl mx-auto space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className={isTypedExactMatch ? 'text-amber-300 animate-pulse' : 'text-slate-400'}>
                {isTypedExactMatch
                  ? '✨ ĐỦ PHÍM RỒI! Chờ bi vào vùng vàng rồi nhấn SPACE!'
                  : currentTurnPlan.isFullWord
                    ? 'Gõ đúng từ tiếng Anh trước khi bi hết thanh nhịp...'
                    : `Gõ ${currentTurnPlan.requiredLetters} chữ cái đầu tiên trước khi bi hết thanh nhịp...`}
              </span>
              <span className="text-cyan-300 tabular-nums">Nhịp chuẩn: 78%</span>
            </div>

            <div className="relative h-8 rounded-full bg-slate-900 border border-white/15 overflow-visible flex items-center px-1">
              {/* Outer GOOD zone (48% .. 98%) */}
              <div
                className="absolute top-1 bottom-1 rounded-full bg-cyan-400/20 border border-cyan-300/30"
                style={{ left: '48%', width: '50%' }}
              />
              {/* Golden PERFECT sweet spot (71% .. 85%) */}
              <div
                className="absolute top-0.5 bottom-0.5 rounded-full bg-gradient-to-r from-amber-300/60 via-yellow-200/80 to-amber-300/60 border border-amber-200 shadow-[0_0_18px_rgba(251,191,36,0.75)]"
                style={{ left: `${(AUDITION_SWEET_SPOT - 0.07) * 100}%`, width: '14%' }}
              />
              {/* Beat progress trail */}
              <div
                ref={orbFillRef}
                className="absolute left-0 top-2 bottom-2 rounded-full opacity-55"
                style={{
                  width: '0%',
                  background: `linear-gradient(90deg, ${track.secondaryHex}, ${track.accentHex})`,
                }}
              />
              {/* Gliding Audition Beat Orb */}
              <div
                ref={orbRef}
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-6 h-6 rounded-full border-2 border-white transition-colors ${
                  isTypedExactMatch
                    ? 'bg-amber-300 shadow-[0_0_22px_#fde047]'
                    : 'bg-cyan-300 shadow-[0_0_16px_#22d3ee]'
                }`}
                style={{ left: '0%' }}
              />
            </div>
          </div>

          {/* Typing Input + Mobile Beat Button */}
          <div className="max-w-2xl mx-auto flex flex-col sm:flex-row items-stretch gap-2.5">
            <input
              ref={inputRef}
              type="text"
              value={typedInput}
              disabled={paused}
              autoFocus
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-label="Gõ từ tiếng Anh tương ứng"
              placeholder={
                !currentTurnPlan.isFullWord
                  ? `Gõ ${currentTurnPlan.requiredLetters} chữ đầu (${currentTurnPlan.activeTargetSlice}) rồi nhấn Space...`
                  : currentCard.word.includes(' ')
                    ? 'Gõ cụm từ tiếng Anh rồi nhấn Space/Enter...'
                    : 'Gõ từ tiếng Anh rồi nhấn Space đúng nhịp...'
              }
              onChange={(e) => {
                const nextVal = e.target.value;
                setTypedInput(nextVal);
                if (soundEnabled && nextVal.length > typedInput.length) {
                  const lastIdx = nextVal.length - 1;
                  const expected = currentTurnPlan.activeTargetSlice[lastIdx]?.toLowerCase() ?? currentCard.word[lastIdx]?.toLowerCase();
                  const typed = nextVal[lastIdx]?.toLowerCase();
                  audioEngineRef.current?.playKeyTick(expected === typed, lastIdx);
                }
              }}
              onKeyDown={(e) => {
                if (paused) return;
                if (e.code === 'Space' || e.key === ' ') {
                  if (
                    shouldSpaceTriggerBeat(typedInput, currentTurnPlan.activeTargetSlice) ||
                    shouldSpaceTriggerBeat(typedInput, currentCard.word)
                  ) {
                    e.preventDefault();
                    resolveTurn('space');
                  }
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  resolveTurn('space');
                }
              }}
              className={`flex-1 px-4 py-3 rounded-2xl bg-slate-900 border-2 text-base font-bold tracking-wide text-white placeholder:text-slate-500 focus:outline-none ${
                isTypedExactMatch
                  ? 'border-amber-300 ring-2 ring-amber-400/40'
                  : 'border-white/20 focus:border-cyan-400'
              }`}
            />

            <button
              type="button"
              disabled={paused}
              onClick={() => resolveTurn('space')}
              className={`min-h-[48px] px-6 py-3 rounded-2xl font-black text-sm uppercase tracking-wide inline-flex items-center justify-center gap-2 transition-all shrink-0 ${
                isTypedExactMatch
                  ? 'bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950 shadow-[0_0_24px_rgba(251,191,36,0.7)] scale-[1.02]'
                  : 'bg-white/15 hover:bg-white/25 text-white border border-white/20'
              }`}
            >
              <Zap className="w-4 h-4" />
              <span>BEAT (SPACE)</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // SETUP LOBBY (LIVE 3D PREVIEW + SETTINGS + CUSTOM .GLB LOADER)
  // ============================================================================
  return (
    <div className="space-y-4">
      <div className="rounded-3xl overflow-hidden border border-indigo-500/30 bg-gradient-to-b from-[#070b1d] to-[#0f172a] text-white shadow-xl">
        {/* Live 3D Stage Preview Header */}
        <div className="relative h-[280px] sm:h-[330px] w-full p-2">
          <Audition3DStage
            quality={graphicsQuality}
            accentHex={track.accentHex}
            secondaryHex={track.secondaryHex}
            playerName={studentName}
            playerAvatarUrl={activePlayerAvatarUrl}
            rivalName={rivalProfile?.name ?? null}
            rivalAvatarUrl={activeRivalAvatarUrl}
            playerDanceState={lobbyPreviewState}
            rivalDanceState={lobbyPreviewState === 'miss' ? 'groove' : lobbyPreviewState}
            isFever={lobbyPreviewState === 'fever'}
            combo={lobbyPreviewState === 'miss' ? 0 : 4}
            bpm={effectiveBpm}
            paceMode={paceMode}
            getBeatFloat={() =>
              previewingTrackId && audioEngineRef.current
                ? audioEngineRef.current.getCurrentBeatFloat()
                : (performance.now() / 1000) * (effectiveBpm / 60)
            }
            getBeatPulse={() => {
              const b =
                previewingTrackId && audioEngineRef.current
                  ? audioEngineRef.current.getCurrentBeatFloat()
                  : (performance.now() / 1000) * (effectiveBpm / 60);
              return Math.max(0, 1 - (b - Math.floor(b)) * 2.2);
            }}
            hitBurstNonce={0}
            lastGrade={null}
            isCustomUpload={Boolean(customAvatarUrl)}
            customDanceClips={customDanceClips}
            onCustomAvatarStatus={(msg, isError) => setCustomAvatarNotice({ msg, isError })}
            onMixamoStatusChange={setLoadedMixamoSlots}
          />
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center gap-1 rounded-full bg-slate-950/80 backdrop-blur-md border border-white/15 px-2 py-1">
            {(
              [
                { id: 'groove', label: 'Nhảy Groove' },
                { id: 'great', label: 'Salsa Great' },
                { id: 'perfect', label: 'Spin Perfect' },
                { id: 'fever', label: 'Breakdance Fever' },
                { id: 'miss', label: 'Trượt Miss' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setLobbyPreviewState(btn.id)}
                className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold transition-colors ${
                  lobbyPreviewState === btn.id
                    ? 'bg-pink-500 text-white shadow-[0_0_12px_rgba(236,72,153,0.5)]'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
          <div className="absolute top-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <div className="rounded-2xl bg-slate-950/80 backdrop-blur-md border border-white/15 px-3.5 py-2 pointer-events-auto">
              <div className="flex items-center gap-2">
                <Music2 className="w-4 h-4 text-pink-400" />
                <span className="text-sm font-extrabold">Vocab Audition 3D (Prototype)</span>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Nghe nhịp nhạc · Gõ từ vựng tiếng Anh · Nhấn Space đúng vùng sáng để nhảy &amp; thi đấu!
              </p>
            </div>
            {bestScore != null ? (
              <div className="rounded-xl bg-amber-400/20 border border-amber-300/40 px-3 py-1.5 text-xs font-extrabold text-amber-200 inline-flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5" />
                <span>Kỷ lục: {bestScore.toLocaleString('vi-VN')} đ</span>
              </div>
            ) : null}
          </div>
        </div>

        {/* Setup Controls */}
        <div className="p-5 sm:p-6 space-y-5 bg-slate-950/75 border-t border-white/10">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Left: Song BPM & Prompt Mode */}
            <div className="space-y-4">
              <div className="space-y-2.5">
                <label className="text-xs font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                  <Headphones className="w-3.5 h-3.5" />
                  <span>1. Chọn bài hát ({teacherTracks.length > 0 ? 'Nhạc GV gửi & Synth' : 'Web Audio Synth'})</span>
                </label>

                {teacherTracks.length > 0 ? (
                  <div className="space-y-1.5 rounded-2xl bg-pink-500/10 border border-pink-400/35 p-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold text-pink-200">
                      <span>🎵 Nhạc Giáo viên gửi cho em ({teacherTracks.length})</span>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-[10.5px] font-semibold text-pink-100">
                        <input
                          type="checkbox"
                          checked={metronomeOnCustomAudio}
                          onChange={(e) => setMetronomeOnCustomAudio(e.target.checked)}
                          className="accent-pink-400"
                        />
                        <span>Gõ phách dẫn nhịp</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {teacherTracks.map((t) => {
                        const selected = t.id === trackId;
                        const isPreviewing = previewingTrackId === t.id;
                        return (
                          <div
                            key={t.id}
                            className={`p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                              selected
                                ? 'bg-pink-500/20 border-pink-300 shadow-[0_0_16px_rgba(236,72,153,0.3)]'
                                : 'bg-white/5 border-white/10 hover:bg-white/10'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setTrackId(t.id)}
                              className="text-left min-w-0 flex-1"
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-extrabold text-white truncate">
                                  {t.title}
                                </span>
                                <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-black text-slate-950 shrink-0 bg-pink-300">
                                  {t.bpm} BPM
                                </span>
                              </div>
                              <div className="text-[10.5px] text-pink-100/80 truncate mt-0.5">
                                {t.vibe} · Nhạc MP3 thật
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleTrackPreview(t)}
                              aria-label={isPreviewing ? `Dừng nghe thử ${t.title}` : `Nghe thử ${t.title}`}
                              className={`p-2 rounded-lg shrink-0 transition-colors ${
                                isPreviewing
                                  ? 'bg-pink-400 text-slate-950'
                                  : 'bg-white/10 hover:bg-white/20 text-white'
                              }`}
                            >
                              {isPreviewing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {AUDITION_TRACKS.map((t) => {
                    const selected = t.id === trackId;
                    const isPreviewing = previewingTrackId === t.id;
                    return (
                      <div
                        key={t.id}
                        className={`p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                          selected
                            ? 'bg-white/15 border-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.25)]'
                            : 'bg-white/5 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setTrackId(t.id)}
                          className="text-left min-w-0 flex-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-white truncate">{t.title}</span>
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-black text-slate-950 shrink-0"
                              style={{ backgroundColor: t.accentHex }}
                            >
                              {t.bpm} BPM
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300 mt-0.5 truncate">
                            {t.vibe} · {t.difficultyLabel}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleTrackPreview(t)}
                          aria-label={isPreviewing ? `Dừng nghe thử ${t.title}` : `Nghe thử ${t.title}`}
                          className={`p-1.5 rounded-lg shrink-0 transition-colors ${
                            isPreviewing
                              ? 'bg-cyan-300 text-slate-950'
                              : 'bg-white/10 hover:bg-white/20 text-white'
                          }`}
                        >
                          {isPreviewing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>2. Chế độ hiển thị chữ cái</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPromptMode('full_visible')}
                    className={`text-left p-2.5 rounded-xl border text-xs transition-all ${
                      promptMode === 'full_visible'
                        ? 'bg-cyan-500/20 border-cyan-300 text-white shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                        : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <div className="font-extrabold">Nhìn chữ &amp; Gõ theo</div>
                    <div className="text-[10.5px] text-slate-300 mt-0.5">
                      Hiện 100% chữ tiếng Anh để nhìn gõ theo nhạc.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPromptMode('warmup_hint')}
                    className={`text-left p-2.5 rounded-xl border text-xs transition-all ${
                      promptMode === 'warmup_hint'
                        ? 'bg-emerald-500/20 border-emerald-300 text-white'
                        : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <div className="font-extrabold">Gợi ý khung chữ</div>
                    <div className="text-[10.5px] text-slate-300 mt-0.5">
                      Hiện chữ đầu/cuối giúp vừa nhớ vừa gõ.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPromptMode('battle_recall')}
                    className={`text-left p-2.5 rounded-xl border text-xs transition-all ${
                      promptMode === 'battle_recall'
                        ? 'bg-amber-500/20 border-amber-300 text-white'
                        : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <div className="font-extrabold">Đấu trường · Ẩn chữ</div>
                    <div className="text-[10.5px] text-slate-300 mt-0.5">
                      Ẩn hoàn toàn chữ tiếng Anh — tự nhớ chính tả!
                    </div>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-slate-300">
                    Tốc độ nhảy &amp; nhạc nền (khác biệt rõ rệt cả âm thanh lẫn 3D)
                  </label>
                  <span className="text-[11px] font-extrabold text-emerald-300 tabular-nums">
                    {effectiveBpm} BPM · Điểm x{speedProfile.scoreMultiplier}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 rounded-xl bg-white/5 border border-white/10 p-1 gap-1">
                  {(['relaxed', 'normal', 'fast', 'crazy'] as const).map((pid) => {
                    const prof = AUDITION_SPEED_PROFILES[pid];
                    const active = paceMode === pid;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => setPaceMode(pid)}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all text-center ${
                          active
                            ? pid === 'crazy'
                              ? 'bg-gradient-to-r from-rose-500 to-amber-400 text-slate-950 shadow-[0_0_14px_rgba(244,63,94,0.45)]'
                              : pid === 'fast'
                                ? 'bg-cyan-400 text-slate-950'
                                : 'bg-emerald-400 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <div>{prof.label.split(' · ')[0]} · {prof.shortLabel}</div>
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-300">
                  <span>{speedProfile.orbHint}</span>
                  <button
                    type="button"
                    onClick={() => setProgressiveEnabled((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg border font-bold transition-colors ${
                      progressiveEnabled
                        ? 'bg-amber-400/20 border-amber-300/60 text-amber-200'
                        : 'bg-white/5 border-white/15 text-slate-300'
                    }`}
                  >
                    {progressiveEnabled
                      ? '⚡ Tăng dần từ 1 chữ → Full từ (BẬT)'
                      : 'Gõ cả từ ngay từ lượt 1'}
                  </button>
                </div>
              </div>
            </div>

            {/* Right: Rival 1v1, Graphics Tier, Rounds & Custom VRoid/Mixamo .glb */}
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-extrabold uppercase tracking-wider text-pink-300 flex items-center gap-1.5">
                  <Swords className="w-3.5 h-3.5" />
                  <span>3. Chế độ sân khấu (Solo / Thi đấu 1v1)</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {(
                    [
                      { id: 'solo', label: 'Solo 1 mình', sub: 'Luyện tập tự do' },
                      { id: 'rival_rookie', label: 'VS Minji', sub: 'Tân binh (Dễ)' },
                      { id: 'rival_dancer', label: 'VS Kai', sub: 'Vũ công (Vừa)' },
                      { id: 'rival_idol', label: 'VS Sora', sub: 'Thần tượng (Khó)' },
                    ] as const
                  ).map((bm) => (
                    <button
                      key={bm.id}
                      type="button"
                      onClick={() => setBattleMode(bm.id)}
                      className={`p-2.5 rounded-xl border text-left transition-all ${
                        battleMode === bm.id
                          ? 'bg-pink-500/20 border-pink-300 text-white'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <div className="font-extrabold truncate">{bm.label}</div>
                      <div className="text-[10px] text-slate-300 truncate">{bm.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Chất lượng đồ họa</span>
                  </label>
                  <div className="flex rounded-xl bg-white/5 border border-white/10 p-1 gap-1">
                    {QUALITY_OPTIONS.map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setGraphicsQuality(q.id)}
                        title={q.hint}
                        className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                          graphicsQuality === q.id
                            ? 'bg-cyan-400 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-300">
                    Số lượt từ ({poolCards.length} từ sẵn sàng)
                  </label>
                  <div className="flex rounded-xl bg-white/5 border border-white/10 p-1 gap-1">
                    {([8, 12, 16] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setRoundLimit(n)}
                        className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                          roundLimit === n
                            ? 'bg-indigo-400 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {n} lượt
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Bluetooth Audio Offset + Optional VRoid/Mixamo .glb Avatar */}
              <div className="rounded-2xl bg-white/5 border border-white/10 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-amber-300" />
                    <span>Bù trễ tai nghe Bluetooth: {offsetMs >= 0 ? `+${offsetMs}` : offsetMs} ms</span>
                  </span>
                  <input
                    type="range"
                    min={-200}
                    max={200}
                    step={20}
                    value={offsetMs}
                    onChange={(e) => setOffsetMs(Number(e.target.value))}
                    aria-label="Chỉnh độ trễ âm thanh Bluetooth"
                    className="w-36 accent-cyan-400"
                  />
                </div>

                <div className="space-y-2 pt-2 border-t border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-200 inline-flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-pink-300" />
                      <span>Chọn Idol 3D Anime mặc định:</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <label className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-white">
                        <Upload className="w-3 h-3 text-cyan-300" />
                        <span>{customAvatarName ? customAvatarName : 'Nạp .vrm / .glb riêng'}</span>
                        <input
                          type="file"
                          accept=".glb,.vrm"
                          onChange={handleSelectCustomGlb}
                          className="sr-only"
                        />
                      </label>
                      {customAvatarUrl ? (
                        <button
                          type="button"
                          onClick={() => {
                            setCustomAvatarUrl(null);
                            setCustomAvatarName('');
                            setCustomAvatarNotice(null);
                          }}
                          aria-label="Khôi phục nhân vật mặc định"
                          className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {AUDITION_AVATAR_PRESETS.map((preset) => {
                      const active = !customAvatarUrl && avatarId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            if (customAvatarUrl) {
                              setCustomAvatarUrl(null);
                              setCustomAvatarName('');
                              setCustomAvatarNotice(null);
                            }
                            setAvatarId(preset.id);
                          }}
                          className={`p-2 rounded-xl border text-left transition-all ${
                            active
                              ? 'bg-pink-500/20 border-pink-300 text-white shadow-[0_0_12px_rgba(236,72,153,0.28)]'
                              : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 text-xs font-extrabold">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: preset.themeColor }}
                            />
                            <span className="truncate">{preset.name}</span>
                          </div>
                          <div className="text-[10px] text-slate-300 truncate mt-0.5">
                            {preset.subtitle.replace(' (CC0)', '')}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                  <div className="text-[11px] font-bold text-slate-200 inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      Điệu nhảy MoCap (.vrma / Mixamo .fbx):{' '}
                      {mixamoClipLabels.length > 0
                        ? `${mixamoClipLabels.length} file đã nạp`
                        : loadedMixamoSlots.length > 0
                          ? `${loadedMixamoSlots.length} điệu MoCap (.vrma) sẵn sàng`
                          : '4 tổ hợp Idol tích hợp sẵn'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/40 border border-indigo-300/35 text-[11px] font-bold text-indigo-100">
                      <Upload className="w-3 h-3 text-amber-300" />
                      <span>Nạp điệu nhảy (.vrma / .fbx)</span>
                      <input
                        type="file"
                        accept=".fbx,.vrma"
                        multiple
                        onChange={handleSelectMixamoFbxFiles}
                        className="sr-only"
                      />
                    </label>
                    {mixamoClipLabels.length > 0 ? (
                      <button
                        type="button"
                        onClick={handleClearCustomDanceClips}
                        aria-label="Khôi phục vũ đạo mặc định"
                        className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    ) : null}
                  </div>
                </div>
                {customAvatarNotice ? (
                  <div
                    className={`text-[11px] font-semibold ${
                      customAvatarNotice.isError ? 'text-rose-300' : 'text-emerald-300'
                    }`}
                  >
                    {customAvatarNotice.msg}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={onBackToArcade}
              className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white"
            >
              Quay lại Kho Game
            </button>

            <button
              type="button"
              onClick={handleStartGame}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-pink-500 via-violet-500 to-cyan-400 hover:brightness-110 text-white text-sm font-black shadow-[0_0_28px_rgba(236,72,153,0.45)] transition-all"
            >
              <Gamepad2 className="w-4 h-4" />
              <span>Bắt đầu lên sàn nhảy!</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
