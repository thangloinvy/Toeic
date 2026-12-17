import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  Flame,
  Gamepad2,
  Headphones,
  Layers,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Music2,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
  Swords,
  UserCheck,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { dataService } from '../../../services/dataService';
import type {
  AuditionAvatarAssetRecord,
  AuditionDanceClipRecord,
  AuditionSongRecord,
  VocabCardRecord,
} from '../../../types';
import {
  AUDITION_INTRO_BEATS,
  AUDITION_RIVAL_PROFILES,
  AUDITION_SPEED_PROFILES,
  AUDITION_SWEET_SPOT,
  AUDITION_TRACKS,
  AuditionBeatAudioEngine,
  applyAuditionKeystroke,
  buildAuditionCharSlots,
  buildProgressiveAuditionDeck,
  buildTeacherAuditionTrackSpec,
  checkAuditionTurnInput,
  computeAuditionIntroState,
  computeAuditionTurnPlan,
  computeProgressiveTurnBeatBudget,
  gradeAuditionTiming,
  simulateRivalBotTurn,
  type AuditionBattleMode,
  type AuditionCharSlot,
  type AuditionDanceState,
  type AuditionGrade,
  type AuditionGraphicsQuality,
  type AuditionIntroState,
  type AuditionPaceMode,
  type AuditionPromptMode,
  type AuditionTrackId,
  type AuditionTrackSpec,
} from '../../../utils/vocabAuditionEngine';
import { AUDITION_DUCK_LEVEL } from '../../../utils/auditionMusicMath';
import { AUDITION_CHUNK_LABELS, type AuditionChunkKind } from '../../../utils/auditionWordChunks';
import {
  arePronunciationClipsEnabled,
  disablePronunciationClipsForSession,
  normalizePronunciationWord,
  prefetchPronunciationClipUrls,
} from '../../../utils/wordPronunciation';
import { shuffleArray } from '../../../utils/vocabGames';
import {
  maskKeywordInSentence,
  speakEnglishWord,
} from '../../../utils/vocabStudy';
import {
  AUDITION_AVATAR_PRESETS,
  pickRivalAvatarPreset,
  type AuditionAvatarOutfitTint,
  type AuditionPresetTier,
} from '../../../utils/vrmDanceChoreography';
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

const CHUNK_STYLE: Record<AuditionChunkKind, { target: string; label: string }> = {
  prefix: { target: 'border-violet-300/60 bg-violet-400/10', label: 'text-violet-300' },
  root: { target: 'border-sky-300/60 bg-sky-400/10', label: 'text-sky-300' },
  suffix: { target: 'border-fuchsia-300/60 bg-fuchsia-400/10', label: 'text-fuchsia-300' },
  syllable: { target: 'border-teal-300/60 bg-teal-400/10', label: 'text-teal-300' },
  word: { target: 'border-cyan-300/40 bg-cyan-400/5', label: 'text-cyan-300' },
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
  const [battleMode, setBattleMode] = useState<AuditionBattleMode>('rival_dancer');
  const [promptMode, setPromptMode] = useState<AuditionPromptMode>('full_visible');
  const [paceMode, setPaceMode] = useState<AuditionPaceMode>('normal');
  const [graphicsQuality, setGraphicsQuality] = useState<AuditionGraphicsQuality>('high');
  const [roundLimit, setRoundLimit] = useState<8 | 12 | 16>(12);
  const [offsetMs, setOffsetMs] = useState<number>(0);
  const [musicMuted, setMusicMuted] = useState(false);
  const [ttsVolume, setTtsVolume] = useState<number>(0.35);
  const [musicVolume, setMusicVolume] = useState<number>(1);
  const [sfxVolume, setSfxVolume] = useState<number>(1);
  const [musicLoadFraction, setMusicLoadFraction] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sessionSeed, setSessionSeed] = useState<number>(1337);
  const [selectedAvatarKey, setSelectedAvatarKey] = useState<string>('shibu');
  const [teacherAvatars, setTeacherAvatars] = useState<AuditionAvatarAssetRecord[]>([]);
  const [teacherDanceClips, setTeacherDanceClips] = useState<AuditionDanceClipRecord[]>([]);
  const [shopLockHint, setShopLockHint] = useState<string | null>(null);
  const [loadedMixamoSlots, setLoadedMixamoSlots] = useState<AuditionDanceState[]>([]);
  const [lobbyPreviewState, setLobbyPreviewState] = useState<AuditionDanceState>('groove');

  // Live session state
  const [paused, setPaused] = useState(false);
  const [deck, setDeck] = useState<VocabCardRecord[]>([]);
  const [turnIndex, setTurnIndex] = useState(0);
  const [typedInput, setTypedInput] = useState('');
  const [wrongFlashOrderIdx, setWrongFlashOrderIdx] = useState<number | null>(null);
  const [wrongResetHint, setWrongResetHint] = useState(false);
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
  const [introState, setIntroState] = useState<AuditionIntroState>({
    isIntro: false,
    remainingBeats: 0,
    countdownLabel: null,
    progress: 1,
  });
  const [introGoFlash, setIntroGoFlash] = useState(false);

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
  const introGoTimerRef = useRef<number | null>(null);
  const isComposingRef = useRef(false);

  const isIntroRef = useRef(false);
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
    promptMode,
    progressiveEnabled,
    sessionSeed,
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
    promptMode,
    progressiveEnabled,
    sessionSeed,
    gradeCounts,
    missedWords,
  };

  useEffect(() => {
    let active = true;
    void Promise.all([
      dataService.getStudentAuditionSongs(pin),
      dataService.getStudentAuditionAssets(pin),
    ])
      .then(([songRows, assetsPayload]) => {
        if (!active) return;
        setTeacherSongs(songRows);
        if (songRows.length > 0) {
          setTrackId((prev) =>
            prev === 'seoul_pop' ? `teacher:${songRows[0].id}` : prev
          );
        }
        setTeacherAvatars(assetsPayload.avatars ?? []);
        setTeacherDanceClips(assetsPayload.dance_clips ?? []);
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
  const stageBpm = track.bpm;

  const rivalProfile =
    battleMode === 'solo' ? null : AUDITION_RIVAL_PROFILES[battleMode];

  const teacherDanceClipMap = useMemo<Partial<Record<AuditionDanceState, string>>>(() => {
    const map: Partial<Record<AuditionDanceState, string>> = {};
    for (const clip of teacherDanceClips) {
      if (!clip.clip_url) continue;
      if (!map[clip.slot]) {
        map[clip.slot] = clip.clip_url;
      }
    }
    return map;
  }, [teacherDanceClips]);

  interface StudentAvatarOption {
    key: string;
    name: string;
    subtitle: string;
    modelUrl: string | null;
    themeColor: string;
    tier: AuditionPresetTier;
    priceCoins: number;
    unlocked: boolean;
    outfitTint?: AuditionAvatarOutfitTint | null;
    isTeacherAsset?: boolean;
  }

  const avatarCatalog = useMemo<StudentAvatarOption[]>(() => {
    const presetUrls = new Set(AUDITION_AVATAR_PRESETS.map((p) => p.modelUrl));
    const unlockedTeacherUrls = new Set(
      teacherAvatars
        .filter((a) => a.is_unlocked && a.model_url)
        .map((a) => a.model_url as string)
    );

    const builtins: StudentAvatarOption[] = AUDITION_AVATAR_PRESETS.map((preset) => {
      const unlocked =
        preset.tier === 'basic' || unlockedTeacherUrls.has(preset.modelUrl);
      return {
        key: preset.id,
        name: preset.name,
        subtitle: preset.subtitle.replace(' (CC0)', ''),
        modelUrl: unlocked ? preset.modelUrl : null,
        themeColor: preset.themeColor,
        tier: preset.tier,
        priceCoins: preset.priceCoins,
        unlocked,
        outfitTint: preset.outfitTint ?? null,
      };
    });

    const extras: StudentAvatarOption[] = teacherAvatars
      .filter((av) => !av.model_url || !presetUrls.has(av.model_url))
      .map((av) => {
        const unlocked = av.tier === 'basic' || Boolean(av.is_unlocked && av.model_url);
        return {
          key: `teacher:${av.id}`,
          name: av.name,
          subtitle:
            av.subtitle ||
            (av.tier === 'basic' ? 'Đồ cơ bản lớp học' : 'Trang phục VIP · Mở bán tại Shop'),
          modelUrl: unlocked ? av.model_url : null,
          themeColor: av.theme_color || '#22d3ee',
          tier: av.tier,
          priceCoins: av.price_coins,
          unlocked,
          outfitTint: null,
          isTeacherAsset: true,
        };
      });

    return [...builtins, ...extras];
  }, [teacherAvatars]);

  const activePlayerAvatar = useMemo(
    () =>
      avatarCatalog.find((a) => a.key === selectedAvatarKey && a.unlocked && a.modelUrl) ??
      avatarCatalog.find((a) => a.unlocked && a.modelUrl) ?? {
        key: AUDITION_AVATAR_PRESETS[0].id,
        name: AUDITION_AVATAR_PRESETS[0].name,
        subtitle: AUDITION_AVATAR_PRESETS[0].subtitle,
        modelUrl: AUDITION_AVATAR_PRESETS[0].modelUrl,
        themeColor: AUDITION_AVATAR_PRESETS[0].themeColor,
        tier: AUDITION_AVATAR_PRESETS[0].tier,
        priceCoins: AUDITION_AVATAR_PRESETS[0].priceCoins,
        unlocked: true,
        outfitTint: AUDITION_AVATAR_PRESETS[0].outfitTint ?? null,
      },
    [avatarCatalog, selectedAvatarKey]
  );

  const rivalAvatar = useMemo(
    () => (rivalProfile ? pickRivalAvatarPreset(activePlayerAvatar.key) : null),
    [activePlayerAvatar.key, rivalProfile]
  );
  const activePlayerAvatarUrl =
    activePlayerAvatar.modelUrl ?? AUDITION_AVATAR_PRESETS[0].modelUrl;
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
            promptMode,
            seed: sessionSeed,
          })
        : {
            stageLevel: 1,
            requiredLetters: 1,
            totalLetters: 1,
            targetIndices: [0],
            activeTargetSlice: '',
            isFullWord: true,
            isFinishMove: false,
          },
    [currentCard, deck.length, progressiveEnabled, promptMode, sessionSeed, turnIndex]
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
        ? buildAuditionCharSlots(currentCard.word, typedInput, promptMode, {
            targetIndices: currentTurnPlan.targetIndices,
            wrongFlashOrderIndex: wrongFlashOrderIdx,
            chunks: currentTurnPlan.chunks,
          })
        : [],
    [
      currentCard,
      currentTurnPlan.chunks,
      currentTurnPlan.targetIndices,
      promptMode,
      typedInput,
      wrongFlashOrderIdx,
    ]
  );

  const isFever = combo >= 4;

  // Clean up Web Audio & flash timers on unmount
  useEffect(() => {
    const engine = audioEngineRef.current;
    return () => {
      engine?.dispose();
      if (wrongFlashTimerRef.current !== null) {
        window.clearTimeout(wrongFlashTimerRef.current);
      }
      if (introGoTimerRef.current !== null) {
        window.clearTimeout(introGoTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    audioEngineRef.current?.setMuted(musicMuted);
  }, [musicMuted]);

  useEffect(() => {
    audioEngineRef.current?.setOffsetMs(offsetMs);
  }, [offsetMs]);

  useEffect(() => {
    audioEngineRef.current?.setMusicVolume(musicVolume);
  }, [musicVolume]);

  useEffect(() => {
    audioEngineRef.current?.setSfxVolume(sfxVolume);
  }, [sfxVolume]);

  useEffect(() => {
    audioEngineRef.current?.setVoiceVolume(ttsVolume);
  }, [ttsVolume]);

  // Decode the selected song in the lobby so pressing Start is instant
  useEffect(() => {
    if (phase !== 'setup' || !track.audioUrl) return;
    void audioEngineRef.current?.prepareTrack(track);
  }, [phase, track]);

  const enterFullscreen = useCallback(() => {
    setIsFullscreen(true);
    const el = gameContainerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!el) return;
    try {
      const req = el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.();
      if (req && typeof (req as Promise<void>).then === 'function') {
        void (req as Promise<void>).catch(() => undefined);
      }
    } catch {
      // Fallback to CSS fixed full-viewport mode
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    nativeFullscreenActiveRef.current = false;
    setIsFullscreen(false);
    if (typeof document === 'undefined') return;
    const docWithWebkit = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const fsEl = docWithWebkit.fullscreenElement ?? docWithWebkit.webkitFullscreenElement;
    if (fsEl) {
      try {
        const res = docWithWebkit.exitFullscreen?.() ?? docWithWebkit.webkitExitFullscreen?.();
        if (res && typeof (res as Promise<void>).catch === 'function') {
          void (res as Promise<void>).catch(() => undefined);
        }
      } catch {
        // Ignore fullscreen exit errors
      }
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen) {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  }, [enterFullscreen, exitFullscreen, isFullscreen]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFsChange = () => {
      const docWithWebkit = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      const fsEl = docWithWebkit.fullscreenElement ?? docWithWebkit.webkitFullscreenElement;
      if (fsEl === gameContainerRef.current) {
        nativeFullscreenActiveRef.current = true;
        setIsFullscreen(true);
      } else if (nativeFullscreenActiveRef.current && !fsEl) {
        nativeFullscreenActiveRef.current = false;
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  useEffect(() => {
    if (!isFullscreen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        exitFullscreen();
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onEscape);
    };
  }, [exitFullscreen, isFullscreen]);

  /** Recorded clip when available (routed through the mixer + auto-ducking), else the best device voice. */
  const speakVocabWord = useCallback(
    (word: string) => {
      const engine = audioEngineRef.current;
      if (!engine) return;
      const fallback = () => {
        engine.duckMusic(AUDITION_DUCK_LEVEL, 1700);
        speakEnglishWord(word, 0.95, ttsVolume, { onEnd: () => engine.releaseDuck() });
      };
      const key = normalizePronunciationWord(word);
      const clipUrl = key ? pronUrlMapRef.current.get(key) : undefined;
      if (clipUrl && arePronunciationClipsEnabled()) {
        void engine.playVoiceClip(clipUrl).then((ok) => {
          if (!ok) {
            disablePronunciationClipsForSession();
            fallback();
          }
        });
        return;
      }
      fallback();
    },
    [ttsVolume]
  );

  const finishGame = useCallback(
    (
      finalScore: number,
      finalGradeCounts: Record<AuditionGrade, number>,
      finalMissedWords: string[]
    ) => {
      audioEngineRef.current?.stop(750);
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
        promptMode: stateRef.current.promptMode,
        seed: stateRef.current.sessionSeed,
      });
      const nextPlan = computeAuditionTurnPlan({
        word: currentDeck[nextIdx]?.word ?? '',
        turnIndex: nextIdx,
        totalTurns: currentDeck.length,
        progressiveEnabled: stateRef.current.progressiveEnabled,
        promptMode: stateRef.current.promptMode,
        seed: stateRef.current.sessionSeed,
      });
      if (nextPlan.isFinishMove && !prevPlan.isFinishMove) {
        audioEngineRef.current?.playFinishMoveAlertSfx();
      } else if (nextPlan.requiredLetters > prevPlan.requiredLetters) {
        audioEngineRef.current?.playLevelUpSfx(nextPlan.stageLevel);
      }

      if (wrongFlashTimerRef.current !== null) {
        window.clearTimeout(wrongFlashTimerRef.current);
        wrongFlashTimerRef.current = null;
      }
      turnStartBeatRef.current = audioEngineRef.current?.getCurrentBeatFloat() ?? 0;
      beatProgressRef.current = 0;
      turnResolvedRef.current = false;
      wasTypedExactMatchRef.current = false;
      setTurnIndex(nextIdx);
      setTypedInput('');
      setWrongFlashOrderIdx(null);
      setWrongResetHint(false);
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
    },
    [finishGame]
  );

  const resolveTurn = useCallback(
    (reason: 'space' | 'timeout') => {
      if (turnResolvedRef.current || isIntroRef.current) return;
      const snap = stateRef.current;
      const card = snap.deck[snap.turnIndex];
      if (!card || snap.phase !== 'playing') return;

      turnResolvedRef.current = true;
      const plan = computeAuditionTurnPlan({
        word: card.word,
        turnIndex: snap.turnIndex,
        totalTurns: snap.deck.length,
        progressiveEnabled: snap.progressiveEnabled,
        promptMode: snap.promptMode,
        seed: snap.sessionSeed,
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
        triggeredBySpace: reason === 'space',
      });
      if (snap.combo < 4 && timing.nextCombo >= 4) {
        audioEngineRef.current?.playFeverStartSfx();
      }
      if (soundEnabled && ttsVolume > 0.01 && timing.grade !== 'MISS') {
        speakVocabWord(card.word);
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
    [advanceOrFinishTurn, soundEnabled, speakVocabWord, track.bpm, ttsVolume, typedInput]
  );

  const resolveTurnRef = useRef(resolveTurn);
  resolveTurnRef.current = resolveTurn;

  const processAuditionSequence = useCallback(
    (rawChars: string, startingTyped: string) => {
      if (turnResolvedRef.current || isIntroRef.current || !currentCard) return;
      let running = startingTyped;
      for (const ch of Array.from(rawChars)) {
        const res = applyAuditionKeystroke({
          currentTyped: running,
          keyChar: ch,
          activeTargetSlice: currentTurnPlan.activeTargetSlice,
        });
        if (res.outcome === 'ignored') continue;
        if (res.outcome === 'wrong_reset') {
          running = '';
          setTypedInput('');
          setWrongResetHint(true);
          setWrongFlashOrderIdx(res.keyOrderIndex);
          if (wrongFlashTimerRef.current !== null) {
            window.clearTimeout(wrongFlashTimerRef.current);
          }
          wrongFlashTimerRef.current = window.setTimeout(() => {
            setWrongFlashOrderIdx(null);
            wrongFlashTimerRef.current = null;
          }, 340);
          if (soundEnabled) {
            audioEngineRef.current?.playKeyTick(false, res.keyOrderIndex);
          }
          return;
        }
        running = res.nextTyped;
        setWrongFlashOrderIdx(null);
        setWrongResetHint(false);
        if (soundEnabled) {
          audioEngineRef.current?.playKeyTick(true, res.keyOrderIndex);
        }
      }
      setTypedInput(running);
    },
    [currentCard, currentTurnPlan.activeTargetSlice, soundEnabled]
  );

  // Desktop convenience: capture typing even if focus slipped off the input box
  useEffect(() => {
    if (phase !== 'playing' || paused) return;
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (isIntroRef.current) {
        if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
        }
        return;
      }
      if (e.target === inputRef.current) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        resolveTurnRef.current('space');
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        resolveTurnRef.current('space');
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        setTypedInput((prev) => prev.slice(0, -1));
        return;
      }
      if (e.key.length === 1 && !/\s/.test(e.key)) {
        e.preventDefault();
        inputRef.current?.focus();
        processAuditionSequence(e.key, typedInput);
      }
    };
    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, [paused, phase, processAuditionSequence, typedInput]);

  // 60 FPS Single Continuous Audition Beat Bar Sweep (No Looping)
  useEffect(() => {
    if (phase !== 'playing' || !currentCard) return;

    let rafId = 0;
    const tick = () => {
      if (!pausedRef.current && audioEngineRef.current) {
        const beatNow = audioEngineRef.current.getCurrentBeatFloat();
        if (isIntroRef.current) {
          const nextIntro = computeAuditionIntroState(beatNow, turnStartBeatRef.current);
          beatProgressRef.current = 0;
          if (orbRef.current) {
            orbRef.current.style.left = '0%';
          }
          if (orbFillRef.current) {
            orbFillRef.current.style.width = '0%';
          }
          if (nextIntro.isIntro) {
            if (nextIntro.countdownLabel === 'READY') {
              lastIntroCountdownRef.current = null;
            } else if (
              nextIntro.countdownLabel &&
              nextIntro.countdownLabel !== lastIntroCountdownRef.current
            ) {
              lastIntroCountdownRef.current = nextIntro.countdownLabel;
              audioEngineRef.current?.playIntroCountdownTick(nextIntro.countdownLabel);
            }
            setIntroState((prev) =>
              prev.isIntro &&
              prev.countdownLabel === nextIntro.countdownLabel &&
              Math.ceil(prev.remainingBeats) === Math.ceil(nextIntro.remainingBeats)
                ? prev
                : nextIntro
            );
            rafId = window.requestAnimationFrame(tick);
            return;
          }

          isIntroRef.current = false;
          if (lastIntroCountdownRef.current !== 'GO!') {
            lastIntroCountdownRef.current = 'GO!';
            audioEngineRef.current?.playIntroCountdownTick('GO!');
          }
          setIntroState({
            isIntro: false,
            remainingBeats: 0,
            countdownLabel: null,
            progress: 1,
          });
          if (introGoTimerRef.current !== null) {
            window.clearTimeout(introGoTimerRef.current);
          }
          setIntroGoFlash(true);
          introGoTimerRef.current = window.setTimeout(() => {
            setIntroGoFlash(false);
            introGoTimerRef.current = null;
          }, 480);
          window.setTimeout(() => inputRef.current?.focus(), 20);
        }

        const elapsedBeats = Math.max(0, beatNow - turnStartBeatRef.current);
        const totalBeats = currentBudget.totalBeats;
        const cycleProgress = Math.min(1.04, elapsedBeats / Math.max(1, totalBeats));
        beatProgressRef.current = cycleProgress;

        const pct = Math.min(100, Math.max(0, cycleProgress * 100));
        if (orbRef.current) {
          orbRef.current.style.left = `${pct}%`;
        }
        if (orbFillRef.current) {
          orbFillRef.current.style.width = `${pct}%`;
        }
        if (beatCountBadgeRef.current) {
          const curBeat = Math.min(totalBeats, Math.floor(elapsedBeats) + 1);
          beatCountBadgeRef.current.textContent = `1 thanh · Phách ${curBeat}/${totalBeats}`;
        }

        if (!turnResolvedRef.current && elapsedBeats >= totalBeats * 1.03) {
          resolveTurnRef.current('timeout');
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [phase, currentCard, currentBudget.totalBeats]);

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
        engine.previewUrl(targetTrack.audioUrl, paceMode, targetTrack.previewStartSec ?? 0);
      } else {
        engine.start(targetTrack, offsetMs, { paceMode });
      }
      engine.setMuted(musicMuted);
    },
    [musicMuted, offsetMs, paceMode, previewingTrackId]
  );

  const handleStartGame = useCallback(async () => {
    if (isStartingRef.current) return;
    const picked = progressiveEnabled
      ? buildProgressiveAuditionDeck(poolCards, roundLimit, shuffleArray)
      : shuffleArray(poolCards).slice(0, roundLimit);
    if (picked.length === 0) return;
    const engine = audioEngineRef.current;
    if (!engine) return;

    isStartingRef.current = true;
    // Unlock audio synchronously inside the click (iOS/Safari), then load + decode the song before the countdown
    engine.unlockAudio();
    engine.stopPreview(200);
    setPreviewingTrackId(null);
    void prefetchPronunciationClipUrls(
      picked.map((card) => card.word),
      (url) => engine.probeVoiceClip(url)
    ).then((urlMap) => {
      urlMap.forEach((url, word) => pronUrlMapRef.current.set(word, url));
      void engine.prefetchVoiceClips(Array.from(urlMap.values())).then((ok) => {
        if (!ok) disablePronunciationClipsForSession();
      });
    });
    if (track.audioUrl) {
      setMusicLoadFraction(0);
    }
    try {
      await engine.prepareTrack(track, (fraction) => setMusicLoadFraction(fraction));
    } finally {
      setMusicLoadFraction(null);
    }
    setSessionSeed(Math.floor(Math.random() * 1_000_000) + 1);
    setDeck(picked);
    setTurnIndex(0);
    setTypedInput('');
    setWrongFlashOrderIdx(null);
    setWrongResetHint(false);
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
    turnStartBeatRef.current = AUDITION_INTRO_BEATS;
    isIntroRef.current = true;
    lastIntroCountdownRef.current = null;
    if (introGoTimerRef.current !== null) {
      window.clearTimeout(introGoTimerRef.current);
      introGoTimerRef.current = null;
    }
    setIntroGoFlash(false);
    setIntroState({
      isIntro: true,
      remainingBeats: AUDITION_INTRO_BEATS,
      countdownLabel: 'READY',
      progress: 0,
    });
    wasTypedExactMatchRef.current = false;
    sessionStartMsRef.current = Date.now();

    engine.start(track, offsetMs, { paceMode });
    engine.setMuted(musicMuted);
    setPhase('playing');
    isStartingRef.current = false;
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
  }, [
    musicMuted,
    offsetMs,
    paceMode,
    poolCards,
    progressiveEnabled,
    roundLimit,
    track,
  ]);

  const handleSkipIntro = useCallback(() => {
    if (!isIntroRef.current) return;
    const beatNow = audioEngineRef.current?.getCurrentBeatFloat() ?? 0;
    turnStartBeatRef.current = beatNow;
    isIntroRef.current = false;
    lastIntroCountdownRef.current = 'GO!';
    setIntroState({
      isIntro: false,
      remainingBeats: 0,
      countdownLabel: null,
      progress: 1,
    });
    audioEngineRef.current?.playIntroCountdownTick('GO!');
    if (introGoTimerRef.current !== null) {
      window.clearTimeout(introGoTimerRef.current);
    }
    setIntroGoFlash(true);
    introGoTimerRef.current = window.setTimeout(() => {
      setIntroGoFlash(false);
      introGoTimerRef.current = null;
    }, 450);
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
  }, []);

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

  const handleExitStage = useCallback(() => {
    audioEngineRef.current?.stop();
    isIntroRef.current = false;
    lastIntroCountdownRef.current = null;
    if (introGoTimerRef.current !== null) {
      window.clearTimeout(introGoTimerRef.current);
      introGoTimerRef.current = null;
    }
    setIntroGoFlash(false);
    setIntroState({
      isIntro: false,
      remainingBeats: 0,
      countdownLabel: null,
      progress: 1,
    });
    setPaused(false);
    exitFullscreen();
    setPhase('setup');
  }, [exitFullscreen]);

  const handleExitGame = useCallback(() => {
    audioEngineRef.current?.stop();
    isIntroRef.current = false;
    lastIntroCountdownRef.current = null;
    if (introGoTimerRef.current !== null) {
      window.clearTimeout(introGoTimerRef.current);
      introGoTimerRef.current = null;
    }
    setIntroGoFlash(false);
    setIntroState({
      isIntro: false,
      remainingBeats: 0,
      countdownLabel: null,
      progress: 1,
    });
    setPaused(false);
    exitFullscreen();
    onBackToArcade();
  }, [exitFullscreen, onBackToArcade]);

  const getBeatFloat = useCallback(
    () => audioEngineRef.current?.getCurrentBeatFloat() ?? performance.now() / 600,
    []
  );
  const getBeatPulse = useCallback(
    () => audioEngineRef.current?.getBeatPulse() ?? 0.3,
    []
  );

  const rootContainerClass = isFullscreen
    ? phase === 'playing'
      ? 'fixed inset-0 z-[120] h-[100dvh] w-screen bg-[#050816] text-white flex flex-col overflow-hidden'
      : 'fixed inset-0 z-[120] h-[100dvh] w-screen bg-[#050816] text-white overflow-y-auto p-3 sm:p-5'
    : 'space-y-4';

  const summaryStatsCard =
    phase === 'summary'
      ? (() => {
          const totalHits =
            gradeCounts.PERFECT + gradeCounts.GREAT + gradeCounts.COOL + gradeCounts.BAD;
          const totalTurns = totalHits + gradeCounts.MISS;
          const accuracy = totalTurns > 0 ? Math.round((totalHits / totalTurns) * 100) : 0;
          const durationMin = Math.floor(summaryDurationSec / 60);
          const durationRemSec = summaryDurationSec % 60;
          const durationLabel =
            durationMin > 0 ? `${durationMin}p ${durationRemSec}s` : `${durationRemSec}s`;

          return (
            <div className={isFullscreen ? 'max-w-5xl mx-auto w-full space-y-4' : 'space-y-4'}>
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

                  <div className="flex flex-wrap items-center gap-2">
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
                    {isFullscreen ? (
                      <button
                        type="button"
                        onClick={exitFullscreen}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white"
                      >
                        <Minimize2 className="w-3.5 h-3.5" />
                        <span>Thu nhỏ</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={handleExitGame}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/35 text-xs font-bold text-rose-100"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Thoát</span>
                    </button>
                  </div>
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
                onReviewMissedInFlashcard={(words) => {
                  exitFullscreen();
                  onReviewMissedInFlashcard?.(words);
                }}
                onBackToArcade={handleExitGame}
              />
            </div>
          );
        })()
      : null;

  useLayoutEffect(() => {
    const host = stageHostRef.current;
    if (!host) return;
    const target = phase === 'setup' ? lobbySlot : phase === 'playing' ? playSlot : null;
    if (target) {
      if (host.parentElement !== target) target.appendChild(host);
      setStageReady(true);
    } else if (host.parentElement) {
      host.parentElement.removeChild(host);
    }
  }, [phase, lobbySlot, playSlot]);

  // Detach the host on unmount so the stage (and its GPU resources) is disposed cleanly
  useEffect(() => {
    const host = stageHostRef.current;
    return () => {
      host?.parentElement?.removeChild(host);
    };
  }, []);

  const isLobbyStage = phase === 'setup';
  const lobbyBeatFloat = () =>
    previewingTrackId && audioEngineRef.current
      ? audioEngineRef.current.getCurrentBeatFloat()
      : (performance.now() / 1000) * (stageBpm / 60);
  const lobbyBeatPulse = () => {
    const b = lobbyBeatFloat();
    return Math.max(0, 1 - (b - Math.floor(b)) * 2.2);
  };

  const stageElement = (
    <Audition3DStage
      quality={graphicsQuality}
      accentHex={track.accentHex}
      secondaryHex={track.secondaryHex}
      playerName={studentName}
      playerAvatarUrl={activePlayerAvatarUrl}
      playerOutfitTint={activePlayerAvatar.outfitTint ?? null}
      rivalName={rivalProfile?.name ?? null}
      rivalAvatarUrl={activeRivalAvatarUrl}
      rivalOutfitTint={rivalAvatar?.outfitTint ?? null}
      playerDanceState={isLobbyStage ? lobbyPreviewState : playerDanceState}
      rivalDanceState={
        isLobbyStage
          ? lobbyPreviewState === 'miss'
            ? 'groove'
            : lobbyPreviewState
          : rivalDanceState
      }
      isFever={isLobbyStage ? lobbyPreviewState === 'fever' : isFever}
      combo={isLobbyStage ? (lobbyPreviewState === 'miss' ? 0 : 4) : combo}
      bpm={stageBpm}
      paceMode={paceMode}
      getBeatFloat={isLobbyStage ? lobbyBeatFloat : getBeatFloat}
      getBeatPulse={isLobbyStage ? lobbyBeatPulse : getBeatPulse}
      hitBurstNonce={isLobbyStage ? 0 : hitBurstNonce}
      lastGrade={isLobbyStage ? null : (lastCallout?.grade ?? null)}
      isFullscreen={!isLobbyStage && isFullscreen}
      customDanceClips={teacherDanceClipMap}
      onMixamoStatusChange={setLoadedMixamoSlots}
      active={phase !== 'summary'}
    />
  );

  return (
    <div
      ref={gameContainerRef}
      data-audition-fullscreen={isFullscreen ? 'true' : 'false'}
      className={rootContainerClass}
    >
      {phase === 'summary' ? summaryStatsCard : null}

      {stageReady && stageHostRef.current
        ? createPortal(stageElement, stageHostRef.current)
        : null}

      {phase === 'playing' && currentCard ? (
        (() => {
          const contextSentence = currentCard.example_sentence
            ? maskKeywordInSentence(currentCard.example_sentence, currentCard.word)
            : '';

          const renderKeycap = (slot: AuditionCharSlot, idx: number) => {
              if (slot.char === ' ') {
                return <div key={idx} className="w-3" aria-hidden="true" />;
              }
              const letter =
                slot.typedChar !== null
                  ? slot.typedChar
                  : slot.hintChar !== null
                    ? slot.hintChar
                    : slot.isTargetKey
                      ? '?'
                      : '•';

              let keycapClass =
                'bg-white/[0.04] border-white/10 text-slate-400/80 shadow-inner';
              if (slot.status === 'correct') {
                keycapClass =
                  'bg-gradient-to-b from-emerald-300 via-green-500 to-emerald-700 border-emerald-200 text-white shadow-[0_0_16px_rgba(16,185,129,0.75)] scale-105';
              } else if (slot.status === 'wrong') {
                keycapClass =
                  'bg-gradient-to-b from-rose-400 via-red-600 to-rose-800 border-rose-200 text-white shadow-[0_0_18px_rgba(244,63,94,0.88)] scale-110 -translate-y-0.5';
              } else if (slot.isTargetKey) {
                if (currentTurnPlan.isFinishMove) {
                  keycapClass = slot.isNextCursor
                    ? 'bg-gradient-to-b from-amber-300 via-orange-500 to-rose-600 border-amber-100 text-slate-950 ring-2 ring-amber-300/80 shadow-[0_0_20px_rgba(245,158,11,0.8)] scale-110 -translate-y-0.5'
                    : 'bg-gradient-to-b from-amber-300/95 via-orange-500/95 to-rose-600/95 border-amber-200/80 text-slate-950 shadow-[0_3px_12px_rgba(244,63,94,0.45)] -translate-y-0.5';
                } else {
                  keycapClass = slot.isNextCursor
                    ? 'bg-gradient-to-b from-sky-300 via-blue-500 to-blue-700 border-white text-white ring-2 ring-cyan-300/90 shadow-[0_0_18px_rgba(56,189,248,0.8)] scale-110 -translate-y-0.5'
                    : 'bg-gradient-to-b from-sky-400 via-blue-500 to-blue-700 border-sky-200/80 text-white shadow-[0_3px_12px_rgba(37,99,235,0.55)] -translate-y-0.5';
                }
              }

              return (
                <span
                  key={idx}
                  data-keycap-status={slot.isTargetKey ? slot.status : 'context'}
                  className={`relative w-8 h-10 sm:w-9 sm:h-11 rounded-xl border flex items-center justify-center font-mono text-sm sm:text-base font-black transition-all select-none ${keycapClass}`}
                >
                  {slot.isTargetKey ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-1 top-0.5 h-1.5 rounded-full bg-white/35"
                    />
                  ) : null}
                  <span>{letter}</span>
                </span>
              )
          };


          return (
            <div
              className={
                isFullscreen
                  ? 'flex flex-col flex-1 min-h-0 w-full bg-[#070b1d] text-white'
                  : 'rounded-3xl overflow-hidden border border-indigo-500/30 bg-[#070b1d] text-white shadow-2xl flex flex-col h-[min(calc(100dvh-130px),740px)] min-h-[540px]'
              }
            >
              {/* TOP STAGE: FLEXIBLE FULL-HEIGHT 3D AUDITION STAGE + FLOATING HUD */}
              <div
                className={
                  isFullscreen
                    ? 'relative flex-1 min-h-0 w-full'
                    : 'relative flex-1 min-h-[250px] w-full p-2'
                }
              >
                <div ref={setPlaySlot} className="w-full h-full" data-audition-stage-slot="playing" />

                {/* Top Left Floating Scoreboard */}
                <div className="absolute top-3 left-3 right-3 sm:top-4 sm:left-4 sm:right-4 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
                  <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
                    <div className="rounded-2xl bg-slate-950/75 backdrop-blur-md border border-white/15 px-3 py-1.5 sm:px-3.5 sm:py-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                        {studentName} · {turnIndex + 1}/{deck.length}
                      </div>
                      <div className="text-lg sm:text-xl font-black text-white tabular-nums">
                        {score.toLocaleString('vi-VN')}
                      </div>
                    </div>

                    {rivalProfile ? (
                      <div className="rounded-2xl bg-slate-950/75 backdrop-blur-md border border-pink-400/30 px-3 py-1.5 sm:px-3.5 sm:py-2">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-pink-300">
                          VS {rivalProfile.name}
                        </div>
                        <div className="text-lg sm:text-xl font-black text-pink-200 tabular-nums">
                          {rivalScore.toLocaleString('vi-VN')}
                        </div>
                      </div>
                    ) : null}

                    {combo > 0 ? (
                      <div
                        className={`rounded-2xl px-3 py-1.5 sm:py-2 border font-extrabold text-xs flex items-center gap-1.5 backdrop-blur-md ${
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
                    <div className="hidden lg:inline-flex items-center rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 p-0.5 text-[11px] font-bold">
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

                    <div className="hidden xl:flex items-center gap-1.5 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 px-2.5 py-1 text-[10.5px] font-bold text-slate-200">
                      <span>Nhạc {Math.round(musicVolume * 100)}%</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={Math.round(musicVolume * 100)}
                        onChange={(e) => setMusicVolume(Number(e.target.value) / 100)}
                        aria-label="Âm lượng nhạc nền"
                        className="w-14 accent-pink-400"
                      />
                      <span>Hiệu ứng {Math.round(sfxVolume * 100)}%</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={Math.round(sfxVolume * 100)}
                        onChange={(e) => setSfxVolume(Number(e.target.value) / 100)}
                        aria-label="Âm lượng hiệu ứng"
                        className="w-14 accent-amber-400"
                      />
                    </div>

                    <div className="hidden md:flex items-center gap-1.5 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 px-2.5 py-1 text-[10.5px] font-bold text-slate-200">
                      <span>Đọc từ {Math.round(ttsVolume * 100)}%</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={Math.round(ttsVolume * 100)}
                        onChange={(e) => setTtsVolume(Number(e.target.value) / 100)}
                        aria-label="Âm lượng giọng đọc từ vựng"
                        className="w-16 accent-amber-300"
                      />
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
                      onClick={toggleFullscreen}
                      aria-label={isFullscreen ? 'Thu nhỏ màn hình' : 'Toàn màn hình'}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-cyan-500/25 hover:bg-cyan-500/40 backdrop-blur-md border border-cyan-300/40 text-xs font-bold text-cyan-100 transition-colors"
                    >
                      {isFullscreen ? (
                        <>
                          <Minimize2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Thu nhỏ</span>
                        </>
                      ) : (
                        <>
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Toàn màn hình</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleExitStage}
                      aria-label="Thoát về sảnh chờ"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/25 hover:bg-rose-500/40 backdrop-blur-md border border-rose-400/40 text-xs font-bold text-rose-100 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Thoát</span>
                    </button>
                  </div>
                </div>

                {/* Bottom-Center Audition Intro Warm-up Countdown Overlay (keeps 3D dancers unobstructed) */}
                {introState.isIntro ? (
                  <div
                    data-audition-intro="active"
                    className="pointer-events-none absolute inset-x-0 bottom-3 flex flex-col items-center justify-end gap-2 px-4"
                  >
                    <div className="pointer-events-auto flex flex-col items-center gap-1.5 rounded-2xl bg-slate-950/55 backdrop-blur-md border border-cyan-300/35 px-5 py-2.5 shadow-[0_0_32px_rgba(34,211,238,0.25)]">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-300/40 text-[10.5px] font-black uppercase tracking-wider text-cyan-200">
                        <Music2 className="w-3 h-3 animate-pulse" />
                        <span>NHẠC CHỜ · CẢM NHẬN NHỊP NHẠC</span>
                      </div>

                      {introState.countdownLabel === 'READY' ? (
                        <div className="text-center space-y-0.5">
                          <div className="text-xl sm:text-3xl font-black tracking-widest uppercase bg-gradient-to-r from-cyan-200 via-white to-amber-200 bg-clip-text text-transparent">
                            READY!
                          </div>
                          <div className="text-[11px] font-bold text-slate-200">
                            Sắp vào Lượt 1 · Đặt tay lên bàn phím ({Math.max(1, Math.ceil(introState.remainingBeats))} phách)
                          </div>
                        </div>
                      ) : (
                        <div className="text-center space-y-0.5">
                          <div
                            key={introState.countdownLabel ?? 'cnt'}
                            className={`text-4xl sm:text-5xl font-black tracking-widest uppercase drop-shadow-[0_0_24px_rgba(251,191,36,0.85)] ${
                              introState.countdownLabel === 'GO!'
                                ? 'bg-gradient-to-r from-amber-300 via-yellow-200 to-emerald-300 bg-clip-text text-transparent animate-bounce'
                                : 'bg-gradient-to-b from-white via-cyan-200 to-sky-400 bg-clip-text text-transparent animate-pulse'
                            }`}
                          >
                            {introState.countdownLabel}
                          </div>
                          <div className="text-[11px] font-bold text-cyan-100/90">
                            {introState.countdownLabel === 'GO!'
                              ? 'Bắt đầu gõ từ vựng!'
                              : 'Chuẩn bị gõ từ đầu tiên...'}
                          </div>
                        </div>
                      )}

                      {introState.countdownLabel !== 'GO!' ? (
                        <button
                          type="button"
                          onClick={handleSkipIntro}
                          className="mt-0.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-[11px] font-extrabold text-white transition-colors"
                        >
                          <span>Bỏ qua nhạc chờ →</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {/* Brief GO! flash when intro completes */}
                {!introState.isIntro && introGoFlash ? (
                  <div className="pointer-events-none absolute inset-x-0 bottom-3 flex items-center justify-center">
                    <div className="px-6 py-1.5 rounded-full bg-gradient-to-r from-emerald-300 via-cyan-300 to-amber-300 text-slate-950 text-base sm:text-xl font-black tracking-widest uppercase shadow-[0_0_28px_rgba(34,211,238,0.85)] animate-bounce">
                      GO! LÊN NHẠC!
                    </div>
                  </div>
                ) : null}

                {/* Center Audition Judgment Callout */}
                {lastCallout ? (
                  <div
                    key={lastCallout.id}
                    className="pointer-events-none absolute inset-x-0 bottom-3 flex flex-col items-center justify-center gap-1"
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

              {/* BOTTOM DECK: COMPACT ZERO-SCROLL BEAT BAR + TYPING ARENA */}
              <div className="shrink-0 bg-slate-950/95 backdrop-blur-xl border-t border-white/15 px-3.5 py-2.5 sm:px-5 sm:py-3.5 space-y-2.5">
          {/* Prompt Meaning + Finish Move Tag */}
          <div className="flex flex-col items-center text-center gap-1.5">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-cyan-200 tabular-nums">
                {track.title} · {track.audioUrl ? `Nhạc gốc 1.0x (${track.bpm} BPM)` : `${stageBpm} BPM`} ·{' '}
                {introState.isIntro ? (
                  <span>
                    🎵 Nhạc chờ · Còn {Math.max(1, Math.ceil(introState.remainingBeats))} phách
                  </span>
                ) : (
                  <>
                    <span key={`beat-badge-${turnIndex}-${currentBudget.totalBeats}`} ref={beatCountBadgeRef}>
                      1 thanh · Phách 1/{currentBudget.totalBeats}
                    </span>{' '}
                    (~{currentBudget.durationSec.toFixed(1)}s)
                  </>
                )}
              </span>
              {introState.isIntro ? (
                <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/25 border border-cyan-300/50 text-[11px] font-black uppercase tracking-wide text-cyan-100">
                  🎵 Intro Khởi Động · Sẵn Sàng Lượt 1
                </span>
              ) : (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wide ${
                    currentTurnPlan.isFinishMove
                      ? 'bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950'
                      : 'bg-sky-500/25 border border-sky-400/50 text-sky-200'
                  }`}
                >
                  {currentTurnPlan.isFinishMove
                    ? '⚡ Finish Move · Full từ x2 Điểm'
                    : currentTurnPlan.isFullWord
                      ? `Lv.${currentTurnPlan.stageLevel} · Full từ`
                      : currentTurnPlan.isChunked
                        ? `Lv.${currentTurnPlan.stageLevel} · Gõ cụm ${currentTurnPlan.chunkSummary} (${currentTurnPlan.requiredLetters}/${currentTurnPlan.totalLetters} chữ)`
                        : `Lv.${currentTurnPlan.stageLevel} · Gõ ${currentTurnPlan.requiredLetters}/${currentTurnPlan.totalLetters} phím ngẫu nhiên`}
                </span>
              )}
              {!introState.isIntro && currentCard.part_of_speech ? (
                <span className="px-2 py-0.5 rounded-full bg-indigo-500/25 border border-indigo-400/30 text-[11px] font-semibold text-indigo-200">
                  {currentCard.part_of_speech}
                </span>
              ) : null}
            </div>

            {introState.isIntro ? (
              <div className="text-base sm:text-xl font-extrabold text-cyan-100 max-w-2xl leading-snug">
                Đang phát nhạc chờ... Cảm nhận nhịp trống trước khi bắt đầu nhé!
              </div>
            ) : (
              <>
                <div className="text-base sm:text-xl font-extrabold text-white max-w-2xl leading-snug">
                  {currentCard.toeic_meaning}
                </div>
                {wrongResetHint ? (
                  <div className="text-[11px] font-extrabold text-rose-300 animate-pulse">
                    Gõ nhầm phím — đã reset, gõ lại từ đầu dãy phím xanh nhé!
                  </div>
                ) : !currentTurnPlan.isFullWord ? (
                  <div className="text-[11px] font-bold text-sky-300">
                    {currentTurnPlan.isChunked
                      ? promptMode === 'warmup_hint'
                        ? `Điền cụm ${currentTurnPlan.chunkSummary} (${currentTurnPlan.requiredLetters} dấu ?) từ trái → phải rồi nhấn SPACE!`
                        : `Gõ cụm ${currentTurnPlan.chunkSummary} “${currentTurnPlan.activeTargetSlice}” (${currentTurnPlan.requiredLetters} chữ) rồi nhấn SPACE!`
                      : promptMode === 'warmup_hint'
                        ? `Điền ${currentTurnPlan.requiredLetters} dấu ? màu xanh dương rồi nhấn SPACE!`
                        : `Chỉ cần gõ ${currentTurnPlan.requiredLetters} chữ màu xanh dương rồi nhấn SPACE!`}
                  </div>
                ) : null}
                {contextSentence ? (
                  <p className="text-xs text-slate-300 max-w-2xl italic">{contextSentence}</p>
                ) : null}
              </>
            )}
          </div>

          {/* Audition Classic Glossy 3D Character Keycaps (or Warm-up Pulse Dots during Intro) */}
          {introState.isIntro ? (
            <div className="flex flex-wrap items-center justify-center gap-2">
              {(['READY', '3', '2', '1'] as const).map((stepLabel, idx) => {
                const isActiveStep = introState.countdownLabel === stepLabel;
                return (
                  <span
                    key={stepLabel}
                    className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center font-mono text-xs sm:text-sm font-black transition-all select-none ${
                      isActiveStep
                        ? 'bg-gradient-to-b from-amber-300 via-yellow-400 to-amber-500 border-white text-slate-950 shadow-[0_0_18px_rgba(251,191,36,0.85)] scale-110'
                        : idx === 0
                          ? 'bg-cyan-500/20 border-cyan-300/40 text-cyan-200'
                          : 'bg-white/[0.06] border-white/15 text-slate-300'
                    }`}
                  >
                    {idx === 0 ? '♪' : stepLabel}
                  </span>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap items-end justify-center gap-x-2 gap-y-1.5">
            {(() => {
              const chunks = currentTurnPlan.chunks ?? [];
              const useGroups =
                chunks.length > 1 && (currentTurnPlan.isChunked || currentTurnPlan.isFullWord);
              if (!useGroups) {
                return charSlots.map((slot, idx) =>
                  slot.char === ' ' ? <div key={idx} className="w-3" aria-hidden="true" /> : renderKeycap(slot, idx)
                );
              }
              const targetSet = new Set(currentTurnPlan.targetChunkIndices ?? []);
              return chunks.map((chunk, ci) => {
                const inChunk = charSlots
                  .map((slot, idx) => ({ slot, idx }))
                  .filter(({ slot }) => slot.chunkIndex === ci && slot.char !== ' ');
                if (inChunk.length === 0) return null;
                const isTargetChunk = targetSet.has(ci);
                const style = CHUNK_STYLE[chunk.kind];
                return (
                  <div
                    key={`chunk-${ci}`}
                    data-chunk-kind={chunk.kind}
                    data-chunk-target={isTargetChunk ? 'true' : 'false'}
                    className={`flex flex-col items-center gap-0.5 rounded-2xl border px-1.5 pt-0.5 pb-1.5 ${
                      isTargetChunk ? style.target : 'border-transparent opacity-75'
                    }`}
                  >
                    <span
                      className={`text-[9px] font-extrabold uppercase tracking-wider ${
                        chunk.kind === 'word' ? 'invisible' : style.label
                      }`}
                    >
                      {AUDITION_CHUNK_LABELS[chunk.kind]}
                    </span>
                    <div className="flex items-center gap-1">
                      {inChunk.map(({ slot, idx }) => renderKeycap(slot, idx))}
                    </div>
                  </div>
                );
              });
            })()}
            </div>
          )}

          {/* Single Audition Beat Bar */}
          <div className="max-w-2xl mx-auto space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span
                className={
                  introState.isIntro
                    ? 'text-cyan-300'
                    : isTypedExactMatch
                      ? 'text-amber-300 animate-pulse'
                      : 'text-slate-400'
                }
              >
                {introState.isIntro
                  ? '🎵 Đang vào nhạc chờ... Bi nhịp sẽ chạy ngay khi đếm xong 3 · 2 · 1 · GO!'
                  : isTypedExactMatch
                    ? '✨ ĐỦ PHÍM XANH RỒI! Chờ bi vào vùng vàng rồi nhấn SPACE!'
                    : currentTurnPlan.isFullWord
                      ? 'Gõ đúng lần lượt các phím xanh dương trước khi bi hết thanh nhịp...'
                      : `Gõ đúng ${currentTurnPlan.requiredLetters} phím màu xanh dương (trái → phải) rồi nhấn SPACE...`}
              </span>
              <span className="text-cyan-300 tabular-nums">Nhịp chuẩn: 78%</span>
            </div>

            <div className="relative h-8 rounded-full bg-slate-900 border border-white/15 overflow-visible flex items-center px-1">
              {/* Beat division ticks along single sweep */}
              {Array.from({ length: Math.min(12, currentBudget.measures) }).map((_, idx) => {
                const count = Math.min(12, currentBudget.measures);
                if (idx === 0) return null;
                return (
                  <div
                    key={idx}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2 bottom-2 w-px bg-white/10"
                    style={{ left: `${(idx / count) * 100}%` }}
                  />
                );
              })}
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
              disabled={paused || introState.isIntro}
              autoFocus
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-label="Gõ các phím xanh dương theo thứ tự"
              placeholder={
                introState.isIntro
                  ? 'Đang vào nhạc chờ... Chờ GO! để bắt đầu gõ'
                  : isTypedExactMatch
                    ? 'Đủ phím rồi — nhấn SPACE khi bi vào vùng vàng!'
                    : `Gõ lần lượt ${currentTurnPlan.requiredLetters} phím màu xanh (tắt Unikey để gõ chuẩn)...`
              }
              onCompositionStart={() => {
                isComposingRef.current = true;
              }}
              onCompositionEnd={(e) => {
                isComposingRef.current = false;
                if (isIntroRef.current) return;
                const val = e.currentTarget.value;
                if (val.length > typedInput.length) {
                  processAuditionSequence(val.slice(typedInput.length), typedInput);
                }
              }}
              onChange={(e) => {
                if (isIntroRef.current) return;
                const nextVal = e.target.value;
                if (isComposingRef.current) {
                  setTypedInput(nextVal);
                  return;
                }
                if (nextVal.length < typedInput.length) {
                  setTypedInput(nextVal);
                  return;
                }
                const added = nextVal.startsWith(typedInput)
                  ? nextVal.slice(typedInput.length)
                  : nextVal;
                processAuditionSequence(added, typedInput);
              }}
              onKeyDown={(e) => {
                if (paused || isIntroRef.current) {
                  if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                  }
                  return;
                }
                if (e.code === 'Space' || e.key === ' ') {
                  e.preventDefault();
                  resolveTurn('space');
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  resolveTurn('space');
                }
              }}
              className={`flex-1 px-4 py-3 rounded-2xl bg-slate-900 border-2 text-base font-bold tracking-wide text-white placeholder:text-slate-500 focus:outline-none disabled:opacity-60 ${
                isTypedExactMatch
                  ? 'border-amber-300 ring-2 ring-amber-400/40'
                  : 'border-white/20 focus:border-cyan-400'
              }`}
            />

            <button
              type="button"
              disabled={paused || introState.isIntro}
              onClick={() => resolveTurn('space')}
              className={`min-h-[48px] px-6 py-3 rounded-2xl font-black text-sm uppercase tracking-wide inline-flex items-center justify-center gap-2 transition-all shrink-0 disabled:opacity-50 ${
                isTypedExactMatch
                  ? 'bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950 shadow-[0_0_24px_rgba(251,191,36,0.7)] scale-[1.02]'
                  : 'bg-white/15 hover:bg-white/25 text-white border border-white/20'
              }`}
            >
              <Zap className="w-4 h-4" />
              <span>{introState.isIntro ? 'CHỜ NHẠC...' : 'BEAT (SPACE)'}</span>
            </button>
          </div>
        </div>
      </div>
          );
        })()
      ) : null}

      {/* SETUP LOBBY (LIVE 3D PREVIEW + SONG SELECTION + STARTER OUTFITS) */}
      {phase === 'setup' ? (
      <div
        className={`rounded-3xl overflow-hidden border border-indigo-500/30 bg-gradient-to-b from-[#070b1d] to-[#0f172a] text-white shadow-xl ${
          isFullscreen ? 'max-w-6xl mx-auto w-full' : ''
        }`}
      >
        {/* Live 3D Stage Preview Header */}
        <div
          className={
            isFullscreen
              ? 'relative h-[300px] sm:h-[360px] w-full p-2'
              : 'relative h-[280px] sm:h-[330px] w-full p-2'
          }
        >
          <div ref={setLobbySlot} className="w-full h-full" data-audition-stage-slot="lobby" />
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

            <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
              {bestScore != null ? (
                <div className="rounded-xl bg-amber-400/20 border border-amber-300/40 px-3 py-1.5 text-xs font-extrabold text-amber-200 inline-flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5" />
                  <span>Kỷ lục: {bestScore.toLocaleString('vi-VN')} đ</span>
                </div>
              ) : null}

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Thu nhỏ màn hình' : 'Toàn màn hình'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/25 hover:bg-cyan-500/40 backdrop-blur-md border border-cyan-300/40 text-xs font-bold text-cyan-100 transition-colors"
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>Thu nhỏ</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Toàn màn hình</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleExitGame}
                aria-label="Thoát về Kho Game"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/25 hover:bg-rose-500/40 backdrop-blur-md border border-rose-400/40 text-xs font-bold text-rose-100 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Thoát</span>
              </button>
            </div>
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
                      Hiện cả từ · Chỉ gõ các phím xanh dương sáng nổi bật.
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
                      Hiện chữ nền, giấu phím xanh thành dấu ? để tự nhớ điền.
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
                      Ẩn hoàn toàn chữ tiếng Anh — tự nhớ gõ cả từ!
                    </div>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-slate-300">
                    Độ dài thanh nhịp &amp; vũ công (Nhạc GV luôn giữ tốc độ gốc 1.0x)
                  </label>
                  <span className="text-[11px] font-extrabold text-emerald-300 tabular-nums">
                    {stageBpm} BPM · Điểm x{speedProfile.scoreMultiplier}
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
                      ? '⚡ Tăng dần: 1 chữ → cụm (tiền tố · gốc từ · hậu tố) → Full từ (BẬT)'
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

              {/* Bluetooth Audio Offset + Basic / Unlocked Outfits */}
              <div className="rounded-2xl bg-white/5 border border-white/10 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                    <Volume2 className="w-3.5 h-3.5 text-emerald-300" />
                    <span>Âm lượng giọng đọc từ: {Math.round(ttsVolume * 100)}%</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTtsVolume((v) => (v > 0.01 ? 0 : 0.35))}
                      className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
                        ttsVolume > 0.01
                          ? 'bg-emerald-400/20 border-emerald-300/40 text-emerald-200'
                          : 'bg-white/5 border-white/15 text-slate-400'
                      }`}
                    >
                      {ttsVolume > 0.01 ? 'BẬT' : 'TẮT'}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(ttsVolume * 100)}
                      onChange={(e) => setTtsVolume(Number(e.target.value) / 100)}
                      aria-label="Chỉnh âm lượng giọng đọc từ"
                      className="w-28 accent-emerald-400"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-white/10">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                    <Music2 className="w-3.5 h-3.5 text-pink-300" />
                    <span>Âm lượng nhạc nền: {Math.round(musicVolume * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(musicVolume * 100)}
                    onChange={(e) => setMusicVolume(Number(e.target.value) / 100)}
                    aria-label="Chỉnh âm lượng nhạc nền"
                    className="w-40 accent-pink-400"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-white/10">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                    <Zap className="w-3.5 h-3.5 text-amber-300" />
                    <span>Âm lượng hiệu ứng (Space, chuông): {Math.round(sfxVolume * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(sfxVolume * 100)}
                    onChange={(e) => setSfxVolume(Number(e.target.value) / 100)}
                    aria-label="Chỉnh âm lượng hiệu ứng"
                    className="w-40 accent-amber-400"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-white/10">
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
                      <span>Trang phục nhân vật (Mặc định đồ cơ bản · Đồ VIP bán tại Shop):</span>
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400">
                      Do Giáo viên quản lý
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-2 gap-1.5">
                    {avatarCatalog.map((preset) => {
                      const active = activePlayerAvatar.key === preset.key;
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          onClick={() => {
                            if (!preset.unlocked) {
                              setShopLockHint(
                                `"${preset.name}" là trang phục đẹp / phụ kiện mở bán (${preset.priceCoins} xu) — hãy chờ Shop mở bán hoặc liên hệ Giáo viên mở khóa!`
                              );
                              return;
                            }
                            setShopLockHint(null);
                            setSelectedAvatarKey(preset.key);
                          }}
                          className={`p-2 rounded-xl border text-left transition-all ${
                            !preset.unlocked
                              ? 'bg-white/[0.03] border-white/10 text-slate-400 opacity-75 hover:border-amber-400/40'
                              : active
                                ? 'bg-pink-500/20 border-pink-300 text-white shadow-[0_0_12px_rgba(236,72,153,0.28)]'
                                : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5 text-xs font-extrabold">
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: preset.themeColor }}
                              />
                              <span className="truncate">{preset.name}</span>
                            </span>
                            {!preset.unlocked ? (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/35 text-[9.5px] font-black text-amber-200 shrink-0">
                                <Lock className="w-2.5 h-2.5" />
                                <span>{preset.priceCoins > 0 ? `${preset.priceCoins} xu` : 'Shop'}</span>
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded-full bg-emerald-400/15 text-[9.5px] font-bold text-emerald-200 shrink-0">
                                {preset.tier === 'basic' ? 'Cơ bản' : 'Đã sở hữu'}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-300 truncate mt-0.5">
                            {preset.unlocked
                              ? preset.subtitle
                              : `Đồ đẹp / Cánh sắp mở bán · Nhờ GV mở khóa`}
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
                      Điệu nhảy MoCap do Giáo viên thiết lập:{' '}
                      {Object.keys(teacherDanceClipMap).length > 0
                        ? `${Object.keys(teacherDanceClipMap).length} điệu GV + ${loadedMixamoSlots.length} tổ hợp 3D`
                        : `${loadedMixamoSlots.length || 6} điệu MoCap (.vrma) sẵn sàng`}
                    </span>
                  </div>
                </div>
                {shopLockHint ? (
                  <div className="text-[11px] font-semibold text-amber-300">
                    {shopLockHint}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={handleExitGame}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Thoát về Kho Game</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {!isFullscreen ? (
                <button
                  type="button"
                  disabled={musicLoadFraction !== null}
                  onClick={() => {
                    enterFullscreen();
                    void handleStartGame();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-300/45 text-cyan-100 text-xs sm:text-sm font-extrabold transition-all disabled:opacity-50"
                >
                  <Maximize2 className="w-4 h-4" />
                  <span>Chơi Toàn màn hình</span>
                </button>
              ) : null}

              <button
                type="button"
                disabled={musicLoadFraction !== null}
                onClick={() => void handleStartGame()}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-pink-500 via-violet-500 to-cyan-400 hover:brightness-110 text-white text-sm font-black shadow-[0_0_28px_rgba(236,72,153,0.45)] transition-all disabled:opacity-70 disabled:cursor-wait"
              >
                <Gamepad2 className="w-4 h-4" />
                <span>
                  {musicLoadFraction !== null
                    ? `Đang tải nhạc ${Math.round(musicLoadFraction * 100)}%...`
                    : 'Bắt đầu lên sàn nhảy!'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
      ) : null}
    </div>
  );
};
