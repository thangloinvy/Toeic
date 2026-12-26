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
  ArrowLeft,
  Award,
  Check,
  Clock,
  Coins,
  Flame,
  Focus,
  Gamepad2,
  Layers,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Music2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  Swords,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { dataService } from '../../../services/dataService';
import type {
  AuditionAvatarAssetRecord,
  AuditionDanceClipRecord,
  AuditionSongRecord,
  StudentAuditionHistoryPayload,
  VocabCardRecord,
  VocabGameSessionRecord,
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
  buildTeacherAuditionTrackSpec,
  checkAuditionTurnInput,
  classifyAuditionFailureReason,
  computeAuditionIntroState,
  computeAuditionTurnPromptState,
  gradeAuditionTiming,
  simulateRivalBotTurn,
  type AuditionAudioHealthStatus,
  type AuditionBattleMode,
  type AuditionCharSlot,
  type AuditionDanceState,
  type AuditionFailureFeedback,
  type AuditionGrade,
  type AuditionGraphicsQuality,
  type AuditionIntroState,
  type AuditionPaceMode,
  type AuditionPromptMode,
  type AuditionTrackId,
  type AuditionTrackSpec,
  type AuditionTurnPlan,
  type TurnBeatBudget,
} from '../../../utils/vocabAuditionEngine';
import { AUDITION_DUCK_LEVEL } from '../../../utils/auditionMusicMath';
import {
  AUDITION_FINISH_MOVE_RATIO,
  buildAuditionPostDanceReport,
  computeAuditionTimingOffsetMs,
  computeAuditionWordWeakness,
  computeEffectiveSongDurationSec,
  createAuditionDirectorState,
  formatAuditionDurationClock,
  pickNextAuditionTurn,
  recordAuditionTurnOutcome,
  type AuditionDirectorState,
  type AuditionPostDanceReportData,
  type AuditionTurnAttemptLog,
} from '../../../utils/auditionSmartDirector';
import {
  AUDITION_CHUNK_LABELS,
  type AuditionChunkKind,
} from '../../../utils/auditionWordChunks';
import { computeAuditionDuelGauge } from '../../../utils/auditionChoreographyDirector';
import { VocabStarsDailyBar } from '../VocabStarsDailyBar';
import {
  AUDITION_SHOP_CATALOG,
  createEmptyVocabStarWalletState,
  getAuditionShopItemById,
  getShopCameraFocusForItem,
  mapShopAvatarIdToPresetId,
  resolveEquippedShopAccessories,
  type AuditionShopCameraFocus,
  type AuditionShopItem,
  type AuditionShopTab,
  type StudentAuditionShopState,
} from '../../../utils/auditionShopCatalog';
import {
  arePronunciationClipsEnabled,
  disablePronunciationClipsForSession,
  normalizePronunciationWord,
  prefetchPronunciationClipUrls,
} from '../../../utils/wordPronunciation';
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
import {
  AUDITION_DANCER_IDENTITY,
  AUDITION_THEME,
} from '../../../utils/auditionThemeTokens';
import {
  applyStudentDisplayPrefsToDocument,
  loadStudentDisplayPrefs,
  saveStudentDisplayPrefs,
  shouldReduceMotion,
  subscribeStudentDisplayPrefs,
} from '../../../utils/studentDisplayPrefs';
import {
  loadAuditionStudentPrefs,
  saveAuditionStudentPrefs,
} from '../../../utils/auditionStudentPrefs';
import { Audition3DStage } from './Audition3DStage';
import { AuditionPostDanceReport } from './AuditionPostDanceReport';

interface VocabAuditionGameProps {
  poolCards: VocabCardRecord[];
  allCards: VocabCardRecord[];
  pin?: string;
  soundEnabled: boolean;
  bestScore?: number | null;
  studentName?: string;
  sourceMode?: 'due_or_weak' | 'all';
  onChangeSourceMode?: (mode: 'due_or_weak' | 'all') => void;
  dueOrWeakCount?: number;
  onCompleteSession: (result: {
    score: number;
    durationSeconds: number;
    accuracy: number;
    missedWords: string[];
  }) => void;
  onAuditionSessionSaved?: (session: VocabGameSessionRecord) => void;
  onReviewMissedInFlashcard?: (words: string[]) => void;
  onPlayingStateChange?: (playing: boolean) => void;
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
  PERFECT: 'bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)]',
  GREAT: 'bg-[var(--fc-audition-key)] text-[var(--fc-audition-bg)]',
  COOL: 'bg-[var(--fc-audition-primary)] text-white',
  BAD: 'bg-slate-600/85 text-slate-100',
  MISS: 'bg-[var(--fc-audition-error)] text-white',
};

const CHUNK_STYLE: Record<AuditionChunkKind, { target: string; label: string }> = {
  prefix: { target: 'border-transparent bg-transparent', label: 'text-slate-300/85' },
  root: { target: 'border-transparent bg-transparent', label: 'text-slate-300/85' },
  suffix: { target: 'border-transparent bg-transparent', label: 'text-slate-300/85' },
  syllable: { target: 'border-transparent bg-transparent', label: 'text-slate-300/85' },
  word: { target: 'border-transparent bg-transparent', label: 'text-slate-300/85' },
};

export const VocabAuditionGame: React.FC<VocabAuditionGameProps> = ({
  poolCards,
  allCards: _allCards,
  pin,
  soundEnabled,
  bestScore,
  studentName = 'Bạn',
  sourceMode,
  onChangeSourceMode,
  dueOrWeakCount,
  onCompleteSession,
  onAuditionSessionSaved,
  onReviewMissedInFlashcard,
  onPlayingStateChange,
  onBackToArcade,
}) => {
  const [phase, setPhase] = useState<'setup' | 'playing' | 'summary'>('setup');

  useEffect(() => {
    onPlayingStateChange?.(phase === 'playing');
  }, [onPlayingStateChange, phase]);

  useEffect(
    () => () => {
      onPlayingStateChange?.(false);
    },
    [onPlayingStateChange]
  );
  const initialPrefsRef = useRef(loadAuditionStudentPrefs(pin));
  const hasExplicitTrackPrefRef = useRef(Boolean(initialPrefsRef.current.trackId));
  const lastPrefsPinRef = useRef(pin ?? '');
  const [trackId, setTrackId] = useState<AuditionTrackId>(
    () => initialPrefsRef.current.trackId ?? 'seoul_pop'
  );
  const [liveTrackBpm, setLiveTrackBpm] = useState<number | null>(null);
  useEffect(() => {
    setLiveTrackBpm(null);
  }, [trackId]);
  const [teacherSongs, setTeacherSongs] = useState<AuditionSongRecord[]>([]);
  const [auditionHistory, setAuditionHistory] = useState<StudentAuditionHistoryPayload>({
    sessions: [],
    word_stats: [],
  });
  const [previewingTrackId, setPreviewingTrackId] = useState<string | null>(null);
  const [progressiveEnabled, setProgressiveEnabled] = useState<boolean>(
    () => initialPrefsRef.current.progressiveEnabled
  );
  const [battleMode, setBattleMode] = useState<AuditionBattleMode>(
    () => initialPrefsRef.current.battleMode
  );
  const [promptMode, setPromptMode] = useState<AuditionPromptMode>(
    () => initialPrefsRef.current.promptMode
  );
  const [paceMode, setPaceMode] = useState<AuditionPaceMode>(
    () => initialPrefsRef.current.paceMode
  );
  const [graphicsQuality, setGraphicsQuality] = useState<AuditionGraphicsQuality>(
    () => initialPrefsRef.current.graphicsQuality
  );
  const [lobbyDecodedDurationSec, setLobbyDecodedDurationSec] = useState<number | null>(null);
  const [offsetMs, setOffsetMs] = useState<number>(() => initialPrefsRef.current.offsetMs);
  const [musicMuted, setMusicMuted] = useState<boolean>(() => initialPrefsRef.current.musicMuted);
  const [ttsVolume, setTtsVolume] = useState<number>(() => initialPrefsRef.current.ttsVolume);
  const [musicVolume, setMusicVolume] = useState<number>(() => initialPrefsRef.current.musicVolume);
  const [sfxVolume, setSfxVolume] = useState<number>(() => initialPrefsRef.current.sfxVolume);
  const [musicLoadFraction, setMusicLoadFraction] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sessionSeed, setSessionSeed] = useState<number>(1337);
  const [selectedAvatarKey, setSelectedAvatarKey] = useState<string>(
    () => initialPrefsRef.current.avatarKey ?? 'shibu'
  );
  const [avatarSnapshots, setAvatarSnapshots] = useState<Record<string, string>>({});
  const handleAvatarPreviewSnapshot = useCallback((modelUrl: string, dataUrl: string) => {
    setAvatarSnapshots((prev) =>
      prev[modelUrl] === dataUrl ? prev : { ...prev, [modelUrl]: dataUrl }
    );
  }, []);
  const [teacherAvatars, setTeacherAvatars] = useState<AuditionAvatarAssetRecord[]>([]);
  const [teacherDanceClips, setTeacherDanceClips] = useState<AuditionDanceClipRecord[]>([]);
  const [shopLockHint, setShopLockHint] = useState<string | null>(null);
  const [lobbySettingsOpen, setLobbySettingsOpen] = useState(false);
  const [lobbyPreviewState, setLobbyPreviewState] = useState<AuditionDanceState>('groove');
  const [reduceMotion, setReduceMotion] = useState<boolean>(() => shouldReduceMotion());
  const [appReduceMotion, setAppReduceMotion] = useState<boolean>(
    () =>
      loadStudentDisplayPrefs().reduceMotion ||
      (typeof document !== 'undefined' &&
        document.documentElement.classList.contains('fc-reduce-motion'))
  );
  const [allowDanceOverride, setAllowDanceOverride] = useState(false);
  const [audioStatus, setAudioStatus] = useState<AuditionAudioHealthStatus>('idle');
  const [audioErrorReason, setAudioErrorReason] = useState<string | null>(null);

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
  const [shopState, setShopState] = useState<StudentAuditionShopState>(() =>
    createEmptyVocabStarWalletState()
  );
  const [shopOpen, setShopOpen] = useState(false);
  const [shopCategory, setShopCategory] = useState<AuditionShopTab>('accessories');
  const [selectedShopEntryKey, setSelectedShopEntryKey] = useState<string | null>('head_neon_headphones');
  const [shopOrbitYaw, setShopOrbitYaw] = useState(0);
  const [shopZoomFactor, setShopZoomFactor] = useState(1);
  const [shopCameraFocusOverride, setShopCameraFocusOverride] =
    useState<AuditionShopCameraFocus | null>(null);
  const [shopDancePreview, setShopDancePreview] = useState(false);
  const [shopPreviewItemId, setShopPreviewItemId] = useState<string | null>(null);
  const [shopBusyItemId, setShopBusyItemId] = useState<string | null>(null);
  const [shopFeedback, setShopFeedback] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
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

  useEffect(() => {
    // Ensure saved display prefs (e.g. fc-reduce-motion) are applied even on direct /vocab/:studentId entry
    applyStudentDisplayPrefsToDocument(loadStudentDisplayPrefs());
  }, []);

  useEffect(() => {
    const nextPin = pin ?? '';
    if (lastPrefsPinRef.current === nextPin) return;
    lastPrefsPinRef.current = nextPin;
    const saved = loadAuditionStudentPrefs(nextPin);
    hasExplicitTrackPrefRef.current = Boolean(saved.trackId);
    setTrackId(saved.trackId ?? 'seoul_pop');
    setBattleMode(saved.battleMode);
    setPromptMode(saved.promptMode);
    setPaceMode(saved.paceMode);
    setGraphicsQuality(saved.graphicsQuality);
    setOffsetMs(saved.offsetMs);
    setMusicMuted(saved.musicMuted);
    setTtsVolume(saved.ttsVolume);
    setMusicVolume(saved.musicVolume);
    setSfxVolume(saved.sfxVolume);
    setProgressiveEnabled(saved.progressiveEnabled);
    setSelectedAvatarKey(saved.avatarKey ?? 'shibu');
  }, [pin]);

  useEffect(() => {
    saveAuditionStudentPrefs(pin, {
      trackId: hasExplicitTrackPrefRef.current ? trackId : null,
      battleMode,
      promptMode,
      paceMode,
      graphicsQuality,
      offsetMs,
      musicMuted,
      ttsVolume,
      musicVolume,
      sfxVolume,
      progressiveEnabled,
      avatarKey: selectedAvatarKey,
    });
  }, [
    battleMode,
    graphicsQuality,
    musicMuted,
    musicVolume,
    offsetMs,
    paceMode,
    pin,
    progressiveEnabled,
    promptMode,
    selectedAvatarKey,
    sfxVolume,
    trackId,
    ttsVolume,
  ]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      dataService.getStudentAuditionSongs(pin),
      dataService.getStudentAuditionAssets(pin),
      dataService.getStudentAuditionHistory(pin, 20),
      dataService.getStudentAuditionShopState(pin),
    ])
      .then(([songRows, assetsPayload, historyPayload, walletState]) => {
        if (!active) return;
        setTeacherSongs(songRows);
        if (songRows.length > 0) {
          setTrackId((prev) => {
            if (!hasExplicitTrackPrefRef.current) {
              return `teacher:${songRows[0].id}`;
            }
            if (prev.startsWith('teacher:')) {
              const targetId = prev.slice('teacher:'.length);
              const exists = songRows.some((s) => s.id === targetId);
              return exists ? prev : `teacher:${songRows[0].id}`;
            }
            return prev;
          });
        } else if (hasExplicitTrackPrefRef.current) {
          setTrackId((prev) => (prev.startsWith('teacher:') ? 'seoul_pop' : prev));
        }
        setTeacherAvatars(assetsPayload.avatars ?? []);
        setTeacherDanceClips(assetsPayload.dance_clips ?? []);
        setAuditionHistory(historyPayload);
        setShopState(walletState);
        const savedAvatarId = walletState.equippedAvatarId?.trim() ?? '';
        const equippedPreset = mapShopAvatarIdToPresetId(savedAvatarId);
        const teacherAvatarRows = assetsPayload.avatars ?? [];
        if (equippedPreset) {
          const presetObj = AUDITION_AVATAR_PRESETS.find((p) => p.id === equippedPreset);
          const unlockedByTeacher = Boolean(
            presetObj &&
              teacherAvatarRows.some((a) => a.is_unlocked && a.model_url === presetObj.modelUrl)
          );
          if (walletState.ownedItemIds.includes(savedAvatarId) || unlockedByTeacher) {
            setSelectedAvatarKey(equippedPreset);
          }
        } else if (savedAvatarId === 'shibu_casual' || savedAvatarId === 'shibu') {
          setSelectedAvatarKey(savedAvatarId);
        } else if (savedAvatarId.startsWith('teacher:')) {
          const teacherAssetId = savedAvatarId.slice('teacher:'.length);
          const found = teacherAvatarRows.find(
            (a) => a.id === teacherAssetId && (a.tier === 'basic' || a.is_unlocked) && a.model_url
          );
          if (found) {
            setSelectedAvatarKey(savedAvatarId);
          }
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
  const stageBpm = liveTrackBpm ?? track.bpm;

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
    previewImageUrl: string;
    shopTab: 'characters' | 'outfits';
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
      const ownedViaShop = shopState.ownedItemIds.includes(`avatar_${preset.id}`);
      const unlocked =
        preset.tier === 'basic' ||
        ownedViaShop ||
        unlockedTeacherUrls.has(preset.modelUrl);
      return {
        key: preset.id,
        name: preset.name,
        subtitle: preset.subtitle.replace(' (CC0)', ''),
        modelUrl: unlocked ? preset.modelUrl : null,
        themeColor: preset.themeColor,
        tier: preset.tier,
        priceCoins: preset.priceCoins,
        unlocked,
        previewImageUrl: preset.previewImageUrl,
        shopTab: preset.shopTab,
        outfitTint: preset.outfitTint ?? null,
      };
    });

    const extras: StudentAvatarOption[] = teacherAvatars
      .filter((av) => !av.model_url || !presetUrls.has(av.model_url))
      .map((av) => {
        const unlocked =
          av.tier === 'basic' ||
          shopState.ownedItemIds.includes(av.id) ||
          Boolean(av.is_unlocked && av.model_url);
        return {
          key: `teacher:${av.id}`,
          name: av.name,
          subtitle:
            av.subtitle ||
            (av.tier === 'basic' ? 'Đồ cơ bản lớp học' : 'Trang phục VIP · Mở bán tại Shop'),
          modelUrl: unlocked ? av.model_url : null,
          themeColor: av.theme_color || AUDITION_THEME.targetKey,
          tier: av.tier,
          priceCoins: av.price_coins,
          unlocked,
          previewImageUrl:
            av.model_url && avatarSnapshots[av.model_url]
              ? avatarSnapshots[av.model_url]
              : '',
          shopTab: 'characters',
          outfitTint: null,
          isTeacherAsset: true,
        };
      });

    return [...builtins, ...extras];
  }, [avatarSnapshots, shopState.ownedItemIds, teacherAvatars]);

  const activePlayerAvatar = useMemo<StudentAvatarOption>(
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
        previewImageUrl: AUDITION_AVATAR_PRESETS[0].previewImageUrl,
        shopTab: AUDITION_AVATAR_PRESETS[0].shopTab,
        outfitTint: AUDITION_AVATAR_PRESETS[0].outfitTint ?? null,
      },
    [avatarCatalog, selectedAvatarKey]
  );

  const previewShopItem = useMemo(
    () => (phase === 'setup' ? getAuditionShopItemById(shopPreviewItemId) : null),
    [phase, shopPreviewItemId]
  );

  interface ShopDisplayEntry {
    key: string;
    tab: AuditionShopTab;
    name: string;
    subtitle: string;
    previewImageUrl: string;
    themeColor: string;
    priceCoins: number;
    rarity: 'basic' | 'rare' | 'epic' | 'legendary';
    cameraFocus: AuditionShopCameraFocus;
    slotLabel: string;
    unlocked: boolean;
    owned: boolean;
    equipped: boolean;
    shopItem: AuditionShopItem | null;
    avatarOption: StudentAvatarOption | null;
  }

  const allShopEntries = useMemo<ShopDisplayEntry[]>(() => {
    const shibuDefault = avatarCatalog.find((a) => a.key === 'shibu') ?? null;
    const shibuCasual = avatarCatalog.find((a) => a.key === 'shibu_casual') ?? null;

    const characterEntries: ShopDisplayEntry[] = avatarCatalog
      .filter((a) => a.shopTab === 'characters')
      .map((preset) => {
        const shopItem = getAuditionShopItemById(`avatar_${preset.key}`);
        const equipped = activePlayerAvatar.key === preset.key && preset.unlocked;
        return {
          key: shopItem?.id ?? preset.key,
          tab: 'characters',
          name: preset.name,
          subtitle: preset.subtitle,
          previewImageUrl: preset.previewImageUrl,
          themeColor: preset.themeColor,
          priceCoins: preset.priceCoins,
          rarity: shopItem?.rarity ?? (preset.tier === 'basic' ? 'basic' : 'legendary'),
          cameraFocus: 'full',
          slotLabel: 'Nhân vật',
          unlocked: preset.unlocked,
          owned: preset.unlocked,
          equipped,
          shopItem,
          avatarOption: preset,
        };
      });

    const outfitEntries: ShopDisplayEntry[] = [
      ...(shibuDefault
        ? [
            {
              key: 'outfit_shibu_white',
              tab: 'outfits' as const,
              name: 'Bộ Áo Trắng Học Đường',
              subtitle: 'Trang phục mặc định · Miễn phí',
              previewImageUrl: shibuDefault.previewImageUrl,
              themeColor: shibuDefault.themeColor,
              priceCoins: 0,
              rarity: 'basic' as const,
              cameraFocus: 'full' as const,
              slotLabel: 'Trang phục',
              unlocked: true,
              owned: true,
              equipped: activePlayerAvatar.key === 'shibu',
              shopItem: null,
              avatarOption: shibuDefault,
            },
          ]
        : []),
      ...(shibuCasual
        ? [
            {
              key: 'outfit_shibu_casual',
              tab: 'outfits' as const,
              name: 'Bộ Xám Xanh Thường Ngày',
              subtitle: 'Tông xanh trầm thanh lịch · Miễn phí',
              previewImageUrl: shibuCasual.previewImageUrl,
              themeColor: shibuCasual.themeColor,
              priceCoins: 0,
              rarity: 'basic' as const,
              cameraFocus: 'full' as const,
              slotLabel: 'Trang phục',
              unlocked: true,
              owned: true,
              equipped: activePlayerAvatar.key === 'shibu_casual',
              shopItem: null,
              avatarOption: shibuCasual,
            },
          ]
        : []),
    ];

    const accessoryAndEffectEntries: ShopDisplayEntry[] = AUDITION_SHOP_CATALOG.filter(
      (i) => i.category === 'accessory'
    ).map((item) => {
      const owned = shopState.ownedItemIds.includes(item.id);
      const equipped = Boolean(
        item.accessorySlot && shopState.equippedAccessories[item.accessorySlot] === item.id
      );
      const slotLabel =
        item.accessorySlot === 'head'
          ? 'Đầu'
          : item.accessorySlot === 'back'
            ? 'Lưng'
            : item.accessorySlot === 'hand'
              ? 'Tay'
              : 'Hào quang';
      return {
        key: item.id,
        tab: item.shopTab,
        name: item.name,
        subtitle: item.subtitle,
        previewImageUrl: item.previewImageUrl,
        themeColor: item.themeColor,
        priceCoins: item.priceCoins,
        rarity: item.rarity,
        cameraFocus: item.cameraFocus,
        slotLabel,
        unlocked: owned,
        owned,
        equipped,
        shopItem: item,
        avatarOption: null,
      };
    });

    return [...characterEntries, ...outfitEntries, ...accessoryAndEffectEntries];
  }, [activePlayerAvatar.key, avatarCatalog, shopState.equippedAccessories, shopState.ownedItemIds]);

  const currentTabEntries = useMemo(
    () => allShopEntries.filter((e) => e.tab === shopCategory),
    [allShopEntries, shopCategory]
  );

  const selectedShopEntry = useMemo(
    () =>
      allShopEntries.find((e) => e.key === selectedShopEntryKey) ??
      currentTabEntries[0] ??
      allShopEntries[0] ??
      null,
    [allShopEntries, currentTabEntries, selectedShopEntryKey]
  );

  const activeShopCameraFocus: AuditionShopCameraFocus =
    shopCameraFocusOverride ??
    selectedShopEntry?.cameraFocus ??
    getShopCameraFocusForItem(previewShopItem);

  const handleSelectShopEntry = useCallback((entry: ShopDisplayEntry) => {
    setSelectedShopEntryKey(entry.key);
    setShopCameraFocusOverride(null);
    setShopOrbitYaw(0);
    setShopZoomFactor(1);
    setShopFeedback(null);
    setShopLockHint(null);
    if (entry.shopItem && !entry.owned) {
      setShopPreviewItemId(entry.shopItem.id);
    } else if (entry.avatarOption && !entry.unlocked) {
      setShopPreviewItemId(null);
      setShopLockHint(
        `"${entry.name}" là nhân vật lớp học (${entry.priceCoins.toLocaleString('vi-VN')} ★) — liên hệ Giáo viên để mở khóa!`
      );
    } else {
      setShopPreviewItemId(null);
    }
  }, []);

  const handleSwitchShopTab = useCallback(
    (nextTab: AuditionShopTab) => {
      setShopCategory(nextTab);
      setShopCameraFocusOverride(null);
      setShopOrbitYaw(0);
      setShopZoomFactor(1);
      setShopFeedback(null);
      setShopLockHint(null);
      const firstInTab = allShopEntries.find((e) => e.tab === nextTab) ?? null;
      setSelectedShopEntryKey(firstInTab?.key ?? null);
      if (firstInTab?.shopItem && !firstInTab.owned) {
        setShopPreviewItemId(firstInTab.shopItem.id);
      } else {
        setShopPreviewItemId(null);
      }
    },
    [allShopEntries]
  );

  const handleShopOrbitDelta = useCallback(
    (delta: { yawDelta?: number; zoomDelta?: number }) => {
      if (delta.yawDelta) {
        setShopOrbitYaw((y) => y + (delta.yawDelta as number));
      }
      if (delta.zoomDelta) {
        setShopZoomFactor((z) =>
          Math.max(0.65, Math.min(1.45, z + (delta.zoomDelta as number)))
        );
      }
    },
    []
  );

  const handleCloseShop = useCallback(() => {
    setShopOpen(false);
    setShopPreviewItemId(null);
    setShopOrbitYaw(0);
    setShopZoomFactor(1);
    setShopCameraFocusOverride(null);
    setShopDancePreview(false);
    setShopFeedback(null);
    setShopLockHint(null);
  }, []);

  useEffect(() => {
    if (phase !== 'setup' || !shopOpen) return;
    const onShopKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCloseShop();
      }
    };
    window.addEventListener('keydown', onShopKeyDown);
    return () => window.removeEventListener('keydown', onShopKeyDown);
  }, [handleCloseShop, phase, shopOpen]);

  const activePlayerAccessories = useMemo<AuditionShopItem[]>(
    () =>
      resolveEquippedShopAccessories({
        equipped: shopState.equippedAccessories,
        ownedItemIds: shopState.ownedItemIds,
        previewItemId: phase === 'setup' && shopOpen ? shopPreviewItemId : null,
      }),
    [phase, shopOpen, shopPreviewItemId, shopState.equippedAccessories, shopState.ownedItemIds]
  );

  const rivalAvatar = useMemo(
    () =>
      battleMode === 'solo' || !rivalProfile
        ? null
        : pickRivalAvatarPreset(activePlayerAvatar.key, battleMode),
    [activePlayerAvatar.key, battleMode, rivalProfile]
  );
  const previewAvatarOption =
    phase === 'setup' &&
    shopOpen &&
    (selectedShopEntry?.tab === 'characters' || selectedShopEntry?.tab === 'outfits') &&
    selectedShopEntry.avatarOption?.modelUrl
      ? selectedShopEntry.avatarOption
      : null;
  const activePlayerAvatarUrl =
    phase === 'setup' && shopOpen && previewShopItem?.category === 'avatar'
      ? previewShopItem.assetUrl
      : previewAvatarOption?.modelUrl ??
        activePlayerAvatar.modelUrl ??
        AUDITION_AVATAR_PRESETS[0].modelUrl;
  const activePlayerOutfitTint =
    phase === 'setup' && shopOpen && previewShopItem?.category === 'avatar'
      ? null
      : previewAvatarOption
        ? previewAvatarOption.outfitTint ?? null
        : activePlayerAvatar.outfitTint ?? null;
  const activeRivalAvatarUrl = rivalAvatar?.modelUrl ?? null;

  const currentCard = activeCard;
  const currentTurnPlan = activeTurnPlan;
  const currentBudget = activeBudget;

  const lobbySongPlan = useMemo(
    () =>
      computeEffectiveSongDurationSec({
        isTeacherTrack: Boolean(track.isTeacherTrack),
        bpm: track.bpm,
        firstBeatSec: (track.firstBeatOffsetMs ?? 0) / 1000,
        decodedDurationSec: track.audioUrl ? lobbyDecodedDurationSec : null,
        playEndSec: track.playEndSec ?? null,
      }),
    [lobbyDecodedDurationSec, track]
  );

  const weakReadyCount = useMemo(() => {
    const histMap = new Map(
      auditionHistory.word_stats.map((w) => [w.word_key.toLowerCase(), w])
    );
    return poolCards.filter(
      (c) =>
        computeAuditionWordWeakness(c, histMap.get(c.word.trim().toLowerCase())).tier !==
        'strong'
    ).length;
  }, [auditionHistory.word_stats, poolCards]);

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

  // Clean up Web Audio & timers on unmount
  useEffect(() => {
    const engine = audioEngineRef.current;
    return () => {
      engine?.dispose();
      if (wrongFlashTimerRef.current !== null) {
        window.clearTimeout(wrongFlashTimerRef.current);
      }
      if (wrongHintTimerRef.current !== null) {
        window.clearTimeout(wrongHintTimerRef.current);
      }
      if (introGoTimerRef.current !== null) {
        window.clearTimeout(introGoTimerRef.current);
      }
      if (turnAdvanceTimerRef.current !== null) {
        window.clearTimeout(turnAdvanceTimerRef.current);
      }
      if (outroTimerRef.current !== null) {
        window.clearTimeout(outroTimerRef.current);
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

  // Decode the selected song in the lobby so pressing Start is instant & duration is known
  useEffect(() => {
    if (phase !== 'setup') return;
    if (!track.audioUrl) {
      setLobbyDecodedDurationSec(null);
      return;
    }
    let cancelled = false;
    void audioEngineRef.current?.prepareTrack(track).then(() => {
      if (!cancelled) {
        setLobbyDecodedDurationSec(audioEngineRef.current?.getDecodedDurationSec() ?? null);
      }
    });
    return () => {
      cancelled = true;
    };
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
    if ((!isFullscreen && phase !== 'playing') || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreen, phase]);

  useEffect(() => {
    if (!isFullscreen || typeof document === 'undefined') return;
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        exitFullscreen();
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => {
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
      _finalGradeCounts: Record<AuditionGrade, number>,
      finalMissedWords: string[],
      finalMaxCombo: number,
      finalMaxPerfectChain: number,
      isCompleted: boolean
    ) => {
      if (turnAdvanceTimerRef.current !== null) {
        window.clearTimeout(turnAdvanceTimerRef.current);
        turnAdvanceTimerRef.current = null;
      }
      if (outroTimerRef.current !== null) {
        window.clearTimeout(outroTimerRef.current);
        outroTimerRef.current = null;
      }
      isOutroRef.current = false;
      setIsOutro(false);
      setPaused(false);
      setExitConfirmOpen(false);
      audioEngineRef.current?.stop(750);

      const durationSeconds = Math.max(
        5,
        Math.round((Date.now() - sessionStartMsRef.current) / 1000)
      );
      const songDurationSec =
        audioEngineRef.current?.getSongPlan().activeDurationSec ?? 120;
      const activeBpm = audioEngineRef.current?.getActiveBpm() ?? track.bpm;
      const report = buildAuditionPostDanceReport({
        attempts: attemptLogsRef.current,
        score: finalScore,
        durationSeconds,
        maxCombo: finalMaxCombo,
        maxPerfectChain: finalMaxPerfectChain,
        trackId: track.id,
        trackTitle: track.title,
        bpm: activeBpm,
        paceMode: stateRef.current.paceMode,
        promptMode: stateRef.current.promptMode,
        battleMode: stateRef.current.battleMode,
        songDurationSec,
        rivalName: rivalProfile?.name ?? null,
        rivalScore: rivalProfile ? stateRef.current.rivalScore : null,
        previousSessions: auditionHistory.sessions,
        externalBestScore: bestScore ?? null,
        isCompleted,
      });

      const isNewPb = report.personalProgress.isNewPersonalBest;

      setSummaryDurationSec(durationSeconds);
      setSummaryCompleted(isCompleted);
      setSummaryNewBest(isNewPb);
      setLastMatchCoinsAwarded(null);
      setLastMatchStreakBonus(0);
      setLastMatchStarReason(null);
      setPostDanceReport(report);
      setPhase('summary');

      const finalDidWin =
        stateRef.current.battleMode === 'solo' ||
        finalScore >= stateRef.current.rivalScore;
      audioEngineRef.current?.playMatchFinishSfx(finalDidWin && isCompleted);

      if (pin) {
        void dataService
          .awardAuditionMatchCoins(
            {
              score: finalScore,
              accuracy: report.accuracy,
              isCompleted,
              beatRival: stateRef.current.battleMode !== 'solo' && finalDidWin,
              maxCombo: finalMaxCombo,
              promptMode: stateRef.current.promptMode,
            },
            pin
          )
          .then((res) => {
            setLastMatchCoinsAwarded(res.coinsAwarded);
            setLastMatchStreakBonus(res.streakBonus);
            setLastMatchStarReason(res.reason ?? null);
            setShopState((prev) => ({
              ...prev,
              coinsBalance: res.coinsBalance,
              lifetimeCoinsEarned: res.lifetimeCoinsEarned,
              dailySrsEarned: res.dailySrsEarned,
              dailySrsCap: res.dailySrsCap,
              dailyGameEarned: res.dailyGameEarned,
              dailyGameCap: res.dailyGameCap,
              studyStreakDays: res.studyStreakDays,
            }));
          })
          .catch(() => undefined);
      }

      const uniqueMissed = Array.from(new Set(finalMissedWords));
      if (pin) {
        void dataService
          .saveAuditionSessionAnalytics({
            pin,
            score: finalScore,
            durationSeconds,
            accuracy: report.accuracy,
            missedWords: uniqueMissed,
            isCompleted,
            summary: report.summaryPayload,
            wordResults: report.wordResultsPayload,
          })
          .then((saved) => {
            setAuditionHistory((prev) => ({
              ...prev,
              sessions: [saved, ...prev.sessions].slice(0, 20),
            }));
            if (onAuditionSessionSaved) {
              onAuditionSessionSaved(saved);
            } else {
              onCompleteSession({
                score: finalScore,
                durationSeconds,
                accuracy: report.accuracy,
                missedWords: uniqueMissed,
              });
            }
          })
          .catch(() => {
            onCompleteSession({
              score: finalScore,
              durationSeconds,
              accuracy: report.accuracy,
              missedWords: uniqueMissed,
            });
          });
      } else {
        onCompleteSession({
          score: finalScore,
          durationSeconds,
          accuracy: report.accuracy,
          missedWords: uniqueMissed,
        });
      }
    },
    [
      auditionHistory.sessions,
      bestScore,
      onAuditionSessionSaved,
      onCompleteSession,
      pin,
      rivalProfile,
      track.bpm,
      track.id,
      track.title,
    ]
  );

  const enterOutroPhase = useCallback(
    (
      finalScore: number,
      finalCounts: Record<AuditionGrade, number>,
      finalMissed: string[],
      finalMaxCombo: number,
      finalMaxPerfectChain: number
    ) => {
      if (isOutroRef.current || stateRef.current.phase !== 'playing') return;
      isOutroRef.current = true;
      turnResolvedRef.current = true;
      setIsOutro(true);
      setPlayerDanceState('perfect');
      if (stateRef.current.battleMode !== 'solo') {
        setRivalDanceState('perfect');
      }
      setHitBurstNonce((n) => n + 1);
      audioEngineRef.current?.beginOutro();
      const outroSec = audioEngineRef.current?.getSongPlan().outroSec ?? 2.4;
      const waitMs = Math.min(2800, Math.max(1800, Math.round(outroSec * 1000)));
      if (outroTimerRef.current !== null) {
        window.clearTimeout(outroTimerRef.current);
      }
      outroTimerRef.current = window.setTimeout(() => {
        outroTimerRef.current = null;
        if (stateRef.current.phase !== 'playing') return;
        finishGame(
          finalScore,
          finalCounts,
          finalMissed,
          finalMaxCombo,
          finalMaxPerfectChain,
          true
        );
      }, waitMs);
    },
    [finishGame]
  );

  const advanceOrFinishTurn = useCallback(
    (
      finalScore: number,
      finalCounts: Record<AuditionGrade, number>,
      finalMissed: string[],
      finalMaxCombo: number,
      finalMaxPerfectChain: number
    ) => {
      const director = directorRef.current;
      const engine = audioEngineRef.current;
      if (!director || !engine) {
        finishGame(
          finalScore,
          finalCounts,
          finalMissed,
          finalMaxCombo,
          finalMaxPerfectChain,
          true
        );
        return;
      }

      const timeline = engine.getSongTimelineInfo();
      const activeBpm = engine.getActiveBpm();
      const next = pickNextAuditionTurn(director, {
        bpm: activeBpm,
        paceMode: stateRef.current.paceMode,
        promptMode: stateRef.current.promptMode,
        progressiveEnabled: stateRef.current.progressiveEnabled,
        activeDurationSec: timeline.activeDurationSec,
        remainingActiveSec: timeline.remainingActiveSec,
        elapsedActiveSec: timeline.elapsedSec,
        isSongInOutro: timeline.isInOutro,
      });

      if (next.shouldEnterOutro || !next.entry || !next.plan || !next.budget) {
        enterOutroPhase(
          finalScore,
          finalCounts,
          finalMissed,
          finalMaxCombo,
          finalMaxPerfectChain
        );
        return;
      }

      const prevPlan = stateRef.current.activeTurnPlan;
      if (next.plan.isFinishMove && !prevPlan.isFinishMove) {
        engine.playFinishMoveAlertSfx();
      } else if (next.plan.requiredLetters > prevPlan.requiredLetters) {
        engine.playLevelUpSfx(next.plan.stageLevel);
      }

      if (wrongFlashTimerRef.current !== null) {
        window.clearTimeout(wrongFlashTimerRef.current);
        wrongFlashTimerRef.current = null;
      }
      if (wrongHintTimerRef.current !== null) {
        window.clearTimeout(wrongHintTimerRef.current);
        wrongHintTimerRef.current = null;
      }
      turnStartBeatRef.current = engine.getCurrentBeatFloat();
      beatProgressRef.current = 0;
      orbInHitZoneRef.current = false;
      turnResolvedRef.current = false;
      wasTypedExactMatchRef.current = false;
      turnWrongKeysRef.current = [];
      setActiveCard(next.entry.card);
      setActiveTurnPlan(next.plan);
      setActiveBudget(next.budget);
      setTurnNumber(director.turnIndex + 1);
      setTypedInput('');
      setWrongFlashOrderIdx(null);
      setWrongKeyFeedback(null);
      setOrbInHitZone(false);
      setLastCallout(null);
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
    },
    [enterOutroPhase, finishGame, track.bpm]
  );

  const resolveTurn = useCallback(
    (reason: 'space' | 'timeout') => {
      if (turnResolvedRef.current || isIntroRef.current || isOutroRef.current) return;
      const snap = stateRef.current;
      const card = snap.activeCard;
      if (!card || snap.phase !== 'playing') return;

      turnResolvedRef.current = true;
      const plan = snap.activeTurnPlan;
      const budget = snap.activeBudget;
      const progress = reason === 'timeout' ? 1.15 : beatProgressRef.current;
      const spellingCorrect = checkAuditionTurnInput(
        typedInput,
        plan.activeTargetSlice,
        card.word
      );
      const typedOk = reason === 'space' && spellingCorrect;

      const timing = gradeAuditionTiming({
        beatProgress: progress,
        typedCorrect: typedOk,
        combo: snap.combo,
        perfectChain: snap.perfectChain,
        isFinishMove: budget.isFinishMove,
        isFever: snap.combo >= 4,
        paceMode: snap.paceMode,
      });

      const timingOffsetMs = computeAuditionTimingOffsetMs(
        progress,
        budget.durationSec,
        reason === 'timeout'
      );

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
      const nextMaxCombo = Math.max(snap.maxCombo, timing.nextCombo);
      const nextMaxPerfectChain = Math.max(
        snap.maxPerfectChain,
        timing.nextPerfectChain
      );
      const nextCounts = {
        ...snap.gradeCounts,
        [timing.grade]: snap.gradeCounts[timing.grade] + 1,
      };
      const nextMissed = !spellingCorrect
        ? [...snap.missedWords, card.word]
        : snap.missedWords;

      const selectedChunkKinds: AuditionChunkKind[] =
        plan.chunks && plan.targetChunkIndices && plan.targetChunkIndices.length > 0
          ? plan.targetChunkIndices
              .map((idx) => plan.chunks?.[idx]?.kind)
              .filter((k): k is AuditionChunkKind => Boolean(k))
          : ['word'];

      const wrongKeysSnapshot = [...turnWrongKeysRef.current];
      const failure =
        timing.grade === 'MISS'
          ? classifyAuditionFailureReason({
              reason,
              typedCorrect: spellingCorrect,
              typedLength: typedInput.replace(/\s+/g, '').length,
              requiredLength: plan.activeTargetSlice.replace(/\s+/g, '').length,
              wrongKeyCount: wrongKeysSnapshot.length,
              beatProgress: progress,
            })
          : undefined;

      attemptLogsRef.current.push({
        turnIndex: snap.turnNumber - 1,
        word: card.word,
        meaning: card.toeic_meaning,
        partOfSpeech: card.part_of_speech,
        grade: timing.grade,
        points: timing.points,
        timingOffsetMs,
        wrongKeys: wrongKeysSnapshot,
        chunkKinds: selectedChunkKinds,
        chunkSummary: plan.chunkSummary || '',
        isFullWord: plan.isFullWord,
        isFinishMove: plan.isFinishMove,
        spellingCorrect,
        failureCategory: failure?.category ?? null,
        failureCode: failure?.code ?? null,
      });

      if (directorRef.current) {
        directorRef.current = recordAuditionTurnOutcome(directorRef.current, {
          wordKey: card.word.trim().toLowerCase(),
          grade: timing.grade,
          wrongKeyCount: wrongKeysSnapshot.length,
          requiredLetters: plan.requiredLetters,
          isFullWord: plan.isFullWord,
          isFinishMove: plan.isFinishMove,
          spellingCorrect,
        });
      }

      setScore(nextScore);
      setCombo(timing.nextCombo);
      setMaxCombo(nextMaxCombo);
      setPerfectChain(timing.nextPerfectChain);
      setMaxPerfectChain(nextMaxPerfectChain);
      setPlayerDanceState(timing.danceState);
      setGradeCounts(nextCounts);
      setMissedWords(nextMissed);

      if (timing.grade !== 'MISS') {
        setHitBurstNonce((n) => n + 1);
      }

      if (snap.battleMode !== 'solo') {
        const botRes = simulateRivalBotTurn(
          snap.battleMode,
          snap.turnNumber - 1,
          budget.isFinishMove
        );
        setRivalScore((prev) => prev + botRes.points);
        setRivalDanceState(botRes.danceState);
      }

      if (wrongHintTimerRef.current !== null) {
        window.clearTimeout(wrongHintTimerRef.current);
        wrongHintTimerRef.current = null;
      }
      setWrongKeyFeedback(null);

      const timingHint: 'Hơi sớm' | 'Hơi muộn' | undefined =
        timing.grade === 'BAD'
          ? progress < AUDITION_SWEET_SPOT
            ? 'Hơi sớm'
            : 'Hơi muộn'
          : undefined;

      setLastCallout({
        id: Date.now(),
        grade: timing.grade,
        points: timing.points,
        perfectChain: timing.nextPerfectChain,
        isFinishMove: budget.isFinishMove,
        revealedWord: failure?.category === 'spelling' ? card.word : undefined,
        failure,
        timingHint,
      });

      // Brief beat-recovery window before loading next word or entering song outro
      if (turnAdvanceTimerRef.current !== null) {
        window.clearTimeout(turnAdvanceTimerRef.current);
      }
      turnAdvanceTimerRef.current = window.setTimeout(() => {
        turnAdvanceTimerRef.current = null;
        if (stateRef.current.phase !== 'playing') return;
        advanceOrFinishTurn(
          nextScore,
          nextCounts,
          nextMissed,
          nextMaxCombo,
          nextMaxPerfectChain
        );
      }, timing.grade === 'MISS' ? 1150 : 520);
    },
    [advanceOrFinishTurn, soundEnabled, speakVocabWord, ttsVolume, typedInput]
  );

  const resolveTurnRef = useRef(resolveTurn);
  resolveTurnRef.current = resolveTurn;

  const processAuditionSequence = useCallback(
    (rawChars: string, startingTyped: string) => {
      if (turnResolvedRef.current || isIntroRef.current || isOutroRef.current || !currentCard) {
        return;
      }
      let running = startingTyped;
      for (const ch of Array.from(rawChars)) {
        const res = applyAuditionKeystroke({
          currentTyped: running,
          keyChar: ch,
          activeTargetSlice: currentTurnPlan.activeTargetSlice,
        });
        if (res.outcome === 'ignored') continue;
        if (res.outcome === 'wrong_key') {
          if (turnWrongKeysRef.current.length < 16) {
            turnWrongKeysRef.current.push(ch.toUpperCase());
          }
          setTypedInput(running);
          setWrongKeyFeedback({ keyChar: ch.toUpperCase(), nonce: Date.now() });
          if (wrongHintTimerRef.current !== null) {
            window.clearTimeout(wrongHintTimerRef.current);
          }
          wrongHintTimerRef.current = window.setTimeout(() => {
            setWrongKeyFeedback(null);
            wrongHintTimerRef.current = null;
          }, 1300);
          setWrongFlashOrderIdx(res.keyOrderIndex);
          if (wrongFlashTimerRef.current !== null) {
            window.clearTimeout(wrongFlashTimerRef.current);
          }
          wrongFlashTimerRef.current = window.setTimeout(() => {
            setWrongFlashOrderIdx(null);
            wrongFlashTimerRef.current = null;
          }, 360);
          if (soundEnabled) {
            audioEngineRef.current?.playKeyTick(false, res.keyOrderIndex);
          }
          return;
        }
        running = res.nextTyped;
        setWrongFlashOrderIdx(null);
        setWrongKeyFeedback(null);
        if (wrongHintTimerRef.current !== null) {
          window.clearTimeout(wrongHintTimerRef.current);
          wrongHintTimerRef.current = null;
        }
        if (soundEnabled) {
          audioEngineRef.current?.playKeyTick(true, res.keyOrderIndex);
        }
      }
      setTypedInput(running);
    },
    [currentCard, currentTurnPlan.activeTargetSlice, soundEnabled]
  );

  // Close Lobby Settings modal with Escape key
  useEffect(() => {
    if (!lobbySettingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setLobbySettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lobbySettingsOpen]);

  // Close Settings popover on outside click / Escape and return focus to typing input
  useEffect(() => {
    if (!settingsPopoverOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (settingsPopoverRef.current && !settingsPopoverRef.current.contains(e.target as Node)) {
        setSettingsPopoverOpen(false);
        inputRef.current?.focus({ preventScroll: true });
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSettingsPopoverOpen(false);
        inputRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [settingsPopoverOpen]);

  // Desktop convenience: capture typing even if focus slipped off the input box
  useEffect(() => {
    if (phase !== 'playing' || paused) return;
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (
        settingsPopoverOpen &&
        settingsPopoverRef.current?.contains(e.target as Node)
      ) {
        return;
      }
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
        inputRef.current?.focus({ preventScroll: true });
        processAuditionSequence(e.key, typedInput);
      }
    };
    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, [paused, phase, processAuditionSequence, settingsPopoverOpen, typedInput]);

  // Unlimited Pause: counts elapsed wait time without auto-resuming
  useEffect(() => {
    if (phase !== 'playing' || !paused || exitConfirmOpen) return;
    const timer = window.setInterval(() => {
      setPauseElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [exitConfirmOpen, paused, phase]);

  // 60 FPS Single Continuous Audition Beat Bar Sweep (No Looping)
  useEffect(() => {
    if (phase !== 'playing' || !currentCard) return;
    const hitZoneStart = Math.max(0.45, AUDITION_SWEET_SPOT - speedProfile.perfectWindow);

    let rafId = 0;
    const tick = () => {
      if (!pausedRef.current && audioEngineRef.current) {
        const engine = audioEngineRef.current;
        const beatNow = engine.getCurrentBeatFloat();
        const nowPerf = performance.now();
        if (nowPerf - songClockSyncAtRef.current >= 250) {
          songClockSyncAtRef.current = nowPerf;
          const tl = engine.getSongTimelineInfo();
          setSongClock({
            elapsedSec: tl.elapsedSec,
            activeDurationSec: tl.activeDurationSec,
            remainingActiveSec: tl.remainingActiveSec,
            progress: tl.progress,
          });
        }

        if (isIntroRef.current) {
          const nextIntro = computeAuditionIntroState(beatNow, turnStartBeatRef.current);
          beatProgressRef.current = 0;
          if (orbInHitZoneRef.current) {
            orbInHitZoneRef.current = false;
            setOrbInHitZone(false);
          }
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
              engine.playIntroCountdownTick(nextIntro.countdownLabel);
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
            engine.playIntroCountdownTick('GO!');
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
        const inHitZone = cycleProgress >= hitZoneStart;
        if (inHitZone !== orbInHitZoneRef.current) {
          orbInHitZoneRef.current = inHitZone;
          setOrbInHitZone(inHitZone);
        }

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

        if (!turnResolvedRef.current && !isOutroRef.current && elapsedBeats >= totalBeats * 1.03) {
          resolveTurnRef.current('timeout');
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [phase, currentCard, currentBudget.totalBeats, speedProfile.perfectWindow]);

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
        engine.start(targetTrack, offsetMs, { paceMode, isPreview: true });
      }
      engine.setMuted(musicMuted);
    },
    [musicMuted, offsetMs, paceMode, previewingTrackId]
  );

  const handleStartGame = useCallback(async () => {
    if (isStartingRef.current || poolCards.length === 0) return;
    const engine = audioEngineRef.current;
    if (!engine) return;

    isStartingRef.current = true;
    // Unlock audio synchronously inside the click (iOS/Safari), then load + decode the song before the countdown
    engine.unlockAudio();
    engine.stopPreview(200);
    setPreviewingTrackId(null);
    void prefetchPronunciationClipUrls(
      poolCards.slice(0, 24).map((card) => card.word),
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

    const seed = Math.floor(Math.random() * 1_000_000) + 1;
    const initialDirector = createAuditionDirectorState({
      poolCards,
      historyStats: auditionHistory.word_stats,
      seed,
    });
    if (initialDirector.cards.length === 0) {
      isStartingRef.current = false;
      return;
    }

    engine.start(track, offsetMs, { paceMode });
    engine.setMuted(musicMuted);
    const activeBpm = engine.getActiveBpm();
    setLiveTrackBpm(activeBpm);
    const planInfo = engine.getSongPlan();
    const firstTurn = pickNextAuditionTurn(initialDirector, {
      bpm: activeBpm,
      paceMode,
      promptMode,
      progressiveEnabled,
      activeDurationSec: planInfo.activeDurationSec,
      remainingActiveSec: planInfo.activeDurationSec,
      elapsedActiveSec: 0,
      isSongInOutro: false,
    });

    if (!firstTurn.entry || !firstTurn.plan || !firstTurn.budget) {
      engine.stop();
      isStartingRef.current = false;
      return;
    }

    directorRef.current = initialDirector;
    turnWrongKeysRef.current = [];
    attemptLogsRef.current = [];
    if (turnAdvanceTimerRef.current !== null) {
      window.clearTimeout(turnAdvanceTimerRef.current);
      turnAdvanceTimerRef.current = null;
    }
    if (outroTimerRef.current !== null) {
      window.clearTimeout(outroTimerRef.current);
      outroTimerRef.current = null;
    }

    setSessionSeed(seed);
    setActiveCard(firstTurn.entry.card);
    setActiveTurnPlan(firstTurn.plan);
    setActiveBudget(firstTurn.budget);
    setTurnNumber(1);
    setSongClock({
      elapsedSec: 0,
      activeDurationSec: planInfo.activeDurationSec,
      remainingActiveSec: planInfo.activeDurationSec,
      progress: 0,
    });
    setTypedInput('');
    setWrongFlashOrderIdx(null);
    setWrongKeyFeedback(null);
    orbInHitZoneRef.current = false;
    setOrbInHitZone(false);
    setScore(0);
    setRivalScore(0);
    setCombo(0);
    setMaxCombo(0);
    setPerfectChain(0);
    setMaxPerfectChain(0);
    setPlayerDanceState('groove');
    setRivalDanceState('groove');
    setLastCallout(null);
    setPostDanceReport(null);
    setSummaryCompleted(true);
    setSummaryNewBest(false);
    setGradeCounts({
      PERFECT: 0,
      GREAT: 0,
      COOL: 0,
      BAD: 0,
      MISS: 0,
    });
    setMissedWords([]);
    setPaused(false);
    setPauseElapsedSec(0);
    setExitConfirmOpen(false);
    setIsOutro(false);
    isOutroRef.current = false;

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
    songClockSyncAtRef.current = performance.now();

    setSettingsPopoverOpen(false);
    setLobbySettingsOpen(false);
    setShopOpen(false);
    setShopPreviewItemId(null);
    setPhase('playing');
    isStartingRef.current = false;
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
  }, [
    auditionHistory.word_stats,
    musicMuted,
    offsetMs,
    paceMode,
    poolCards,
    progressiveEnabled,
    promptMode,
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

  const handleResumeFromPause = useCallback(() => {
    audioEngineRef.current?.resume();
    setPaused(false);
    setPauseElapsedSec(0);
    window.setTimeout(() => inputRef.current?.focus(), 30);
  }, []);

  const handleTogglePause = () => {
    if (isOutroRef.current) return;
    if (paused) {
      handleResumeFromPause();
    } else {
      audioEngineRef.current?.pause();
      setPauseElapsedSec(0);
      setPaused(true);
    }
  };

  const handleExitStage = useCallback(() => {
    if (turnAdvanceTimerRef.current !== null) {
      window.clearTimeout(turnAdvanceTimerRef.current);
      turnAdvanceTimerRef.current = null;
    }
    if (outroTimerRef.current !== null) {
      window.clearTimeout(outroTimerRef.current);
      outroTimerRef.current = null;
    }
    audioEngineRef.current?.stop();
    isIntroRef.current = false;
    isOutroRef.current = false;
    setIsOutro(false);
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
    setExitConfirmOpen(false);
    setSettingsPopoverOpen(false);
    setLobbySettingsOpen(false);
    setWrongKeyFeedback(null);
    orbInHitZoneRef.current = false;
    setOrbInHitZone(false);
    exitFullscreen();
    setPhase('setup');
  }, [exitFullscreen]);

  const handleRequestExitMidSong = useCallback(() => {
    if (isOutroRef.current) return;
    if (!pausedRef.current) {
      audioEngineRef.current?.pause();
      setPaused(true);
    }
    setExitConfirmOpen(true);
  }, []);

  const handleCancelMidSongExit = useCallback(() => {
    setExitConfirmOpen(false);
    handleResumeFromPause();
  }, [handleResumeFromPause]);

  const handleConfirmMidSongExit = useCallback(() => {
    setExitConfirmOpen(false);
    if (attemptLogsRef.current.length === 0) {
      handleExitStage();
      return;
    }
    const snap = stateRef.current;
    finishGame(
      snap.score,
      snap.gradeCounts,
      snap.missedWords,
      snap.maxCombo,
      snap.maxPerfectChain,
      false
    );
  }, [finishGame, handleExitStage]);

  const handleExitGame = useCallback(() => {
    if (turnAdvanceTimerRef.current !== null) {
      window.clearTimeout(turnAdvanceTimerRef.current);
      turnAdvanceTimerRef.current = null;
    }
    if (outroTimerRef.current !== null) {
      window.clearTimeout(outroTimerRef.current);
      outroTimerRef.current = null;
    }
    audioEngineRef.current?.stop();
    isIntroRef.current = false;
    isOutroRef.current = false;
    setIsOutro(false);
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
    setExitConfirmOpen(false);
    setWrongKeyFeedback(null);
    orbInHitZoneRef.current = false;
    setOrbInHitZone(false);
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

  const rootContainerClass =
    phase === 'playing'
      ? 'audition-theme fixed inset-0 z-[120] h-[100dvh] w-screen bg-[var(--fc-audition-bg)] text-white flex flex-col overflow-hidden'
      : isFullscreen
        ? 'audition-theme fixed inset-0 z-[120] h-[100dvh] w-screen bg-[var(--fc-audition-bg)] text-white overflow-y-auto p-3 sm:p-5'
        : 'audition-theme space-y-4';

  const handleBuyShopItem = useCallback(
    async (item: AuditionShopItem) => {
      if (shopBusyItemId) return;
      setShopFeedback(null);
      setShopBusyItemId(item.id);
      try {
        const res = await dataService.purchaseAuditionShopItem(item.id, pin);
        const nextAccessories =
          item.category === 'accessory' && item.accessorySlot
            ? { ...res.wallet.equippedAccessories, [item.accessorySlot]: item.id }
            : res.wallet.equippedAccessories;
        const nextAvatarId =
          item.category === 'avatar' ? item.id : res.wallet.equippedAvatarId;

        const equippedWallet = await dataService.equipAuditionShopItems(
          {
            equippedAvatarId: nextAvatarId,
            equippedAccessories: nextAccessories,
          },
          pin
        );
        setShopState(equippedWallet);
        if (item.category === 'avatar' && item.avatarPresetId) {
          setSelectedAvatarKey(item.avatarPresetId);
        }
        setShopPreviewItemId(null);
        setShopFeedback({
          text: res.alreadyOwned
            ? `Đã trang bị "${item.name}"!`
            : `Đã mua & trang bị "${item.name}" (-${res.pricePaid.toLocaleString('vi-VN')} ★)!`,
          tone: 'ok',
        });
      } catch (err) {
        setShopFeedback({
          text: err instanceof Error ? err.message : 'Không thể mua vật phẩm lúc này.',
          tone: 'err',
        });
      } finally {
        setShopBusyItemId(null);
      }
    },
    [pin, shopBusyItemId]
  );

  const handleEquipAvatarOption = useCallback(
    async (option: StudentAvatarOption, shopItem: AuditionShopItem | null) => {
      if (shopBusyItemId) return;
      if (!option.unlocked || !option.modelUrl) {
        setShopFeedback({
          text: `Bạn chưa mở khóa "${option.name}".`,
          tone: 'err',
        });
        return;
      }

      const prevKey = selectedAvatarKey;
      const busyKey = shopItem?.id ?? option.key;
      const nextAvatarId = shopItem
        ? shopItem.id
        : option.key === 'shibu'
          ? null
          : option.key;

      setShopFeedback(null);
      setShopBusyItemId(busyKey);
      setSelectedAvatarKey(option.key);
      try {
        const updated = await dataService.equipAuditionShopItems(
          {
            equippedAvatarId: nextAvatarId,
            equippedAccessories: shopState.equippedAccessories,
          },
          pin
        );
        setShopState(updated);
        setShopPreviewItemId(null);
        setShopFeedback({
          text: `Đã đổi sang "${option.name}"!`,
          tone: 'ok',
        });
      } catch (err) {
        setSelectedAvatarKey(prevKey);
        setShopFeedback({
          text: err instanceof Error ? err.message : 'Không thể đổi nhân vật lúc này.',
          tone: 'err',
        });
      } finally {
        setShopBusyItemId(null);
      }
    },
    [pin, selectedAvatarKey, shopBusyItemId, shopState.equippedAccessories]
  );

  const handleToggleEquipShopItem = useCallback(
    async (item: AuditionShopItem) => {
      if (shopBusyItemId) return;
      setShopFeedback(null);
      setShopBusyItemId(item.id);
      const prevKey = selectedAvatarKey;
      try {
        let nextAvatarId = shopState.equippedAvatarId;
        const nextAccessories = { ...shopState.equippedAccessories };

        if (item.category === 'avatar') {
          const isEquipped = activePlayerAvatar.key === item.avatarPresetId;
          nextAvatarId = isEquipped ? null : item.id;
          setSelectedAvatarKey(isEquipped ? AUDITION_AVATAR_PRESETS[0].id : item.avatarPresetId ?? AUDITION_AVATAR_PRESETS[0].id);
        } else if (item.accessorySlot) {
          const currentlyEquipped = shopState.equippedAccessories[item.accessorySlot] === item.id;
          nextAccessories[item.accessorySlot] = currentlyEquipped ? null : item.id;
        }

        const updated = await dataService.equipAuditionShopItems(
          {
            equippedAvatarId: nextAvatarId,
            equippedAccessories: nextAccessories,
          },
          pin
        );
        setShopState(updated);
        setShopPreviewItemId(null);
      } catch (err) {
        if (item.category === 'avatar') {
          setSelectedAvatarKey(prevKey);
        }
        setShopFeedback({
          text: err instanceof Error ? err.message : 'Không thể đổi trang bị lúc này.',
          tone: 'err',
        });
      } finally {
        setShopBusyItemId(null);
      }
    },
    [activePlayerAvatar.key, pin, selectedAvatarKey, shopBusyItemId, shopState.equippedAccessories, shopState.equippedAvatarId]
  );

  const summaryStatsCard =
    phase === 'summary' && postDanceReport
      ? (() => {
          const durationMin = Math.floor(summaryDurationSec / 60);
          const durationRemSec = summaryDurationSec % 60;
          const durationLabel =
            durationMin > 0 ? `${durationMin}p ${durationRemSec}s` : `${durationRemSec}s`;

          return (
            <AuditionPostDanceReport
              report={postDanceReport}
              trackTitle={track.title}
              bpm={stageBpm}
              score={score}
              studentName={studentName}
              rivalName={rivalProfile?.name ?? null}
              rivalScore={rivalProfile ? rivalScore : null}
              maxCombo={maxCombo}
              maxPerfectChain={maxPerfectChain}
              durationLabel={durationLabel}
              isCompleted={summaryCompleted}
              isNewPersonalBest={summaryNewBest}
              coinsAwarded={lastMatchCoinsAwarded}
              streakBonus={lastMatchStreakBonus}
              starRewardReason={lastMatchStarReason}
              coinsBalance={shopState.coinsBalance}
              isFullscreen={isFullscreen}
              onExitFullscreen={exitFullscreen}
              onPlayAgain={() => setPhase('setup')}
              onOpenShop={() => {
                setShopOpen(true);
                setShopOrbitYaw(0);
                setShopZoomFactor(1);
                setShopCameraFocusOverride(null);
                setShopDancePreview(false);
                setPhase('setup');
              }}
              onReviewMissedInFlashcard={(words) => {
                exitFullscreen();
                onReviewMissedInFlashcard?.(words);
              }}
              onBackToArcade={handleExitGame}
            />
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

  // Sync reduced-motion preference from student display prefs + OS prefers-reduced-motion
  useEffect(() => {
    const sync = () => {
      setReduceMotion(shouldReduceMotion());
      setAppReduceMotion(
        loadStudentDisplayPrefs().reduceMotion ||
          (typeof document !== 'undefined' &&
            document.documentElement.classList.contains('fc-reduce-motion'))
      );
    };
    const unsub = subscribeStudentDisplayPrefs(sync);
    const mql =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    mql?.addEventListener?.('change', sync);
    return () => {
      unsub();
      mql?.removeEventListener?.('change', sync);
    };
  }, []);

  // Track audio playback health so UI can show visual beat fallback + retry button
  useEffect(() => {
    const engine = audioEngineRef.current;
    if (!engine) return;
    engine.setAudioStatusListener((status, reason) => {
      setAudioStatus(status);
      setAudioErrorReason(reason ?? null);
    });
    return () => {
      engine.setAudioStatusListener(null);
    };
  }, []);

  const handleToggleReduceMotion = useCallback(() => {
    const next = !appReduceMotion;
    const osReduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    setAppReduceMotion(next);
    setReduceMotion(next || osReduced);
    setAllowDanceOverride(!next);
    saveStudentDisplayPrefs({ reduceMotion: next });
  }, [appReduceMotion]);

  const handleRetryAudio = useCallback(async () => {
    const engine = audioEngineRef.current;
    if (!engine) return;
    await engine.retryTrackAudio(track, offsetMs, paceMode);
    engine.setMuted(musicMuted);
  }, [musicMuted, offsetMs, paceMode, track]);

  const audioFallbackBanner =
    audioStatus === 'fallback_visual' || audioStatus === 'retrying' ? (
      <div
        role="status"
        aria-live="polite"
        data-testid="audition-audio-fallback-banner"
        className="audition-panel-sub flex flex-wrap items-center justify-between gap-2 border-[var(--fc-audition-perfect)]/50 bg-[var(--fc-audition-perfect)]/12 px-3 py-2"
      >
        <div className="flex items-center gap-2 min-w-0">
          <VolumeX className="w-4 h-4 shrink-0 text-[var(--fc-audition-perfect)]" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--fc-audition-perfect-soft)]">
              {audioStatus === 'retrying'
                ? 'Đang thử tải lại âm thanh...'
                : 'Chế độ nhịp thị giác · Không tải được nhạc'}
            </div>
            {audioErrorReason && audioStatus === 'fallback_visual' ? (
              <div className="text-xs text-[var(--fc-audition-muted)] truncate">
                {audioErrorReason}
              </div>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          data-testid="audition-retry-audio-btn"
          disabled={audioStatus === 'retrying'}
          onClick={() => void handleRetryAudio()}
          className="audition-btn audition-btn--accent shrink-0"
        >
          <RotateCw className={`w-3.5 h-3.5 ${audioStatus === 'retrying' ? 'animate-spin' : ''}`} />
          <span>{audioStatus === 'retrying' ? 'Đang tải...' : 'Thử tải audio'}</span>
        </button>
      </div>
    ) : null;

  const isLobbyStage = phase === 'setup';
  const lobbyBeatFloat = () =>
    previewingTrackId && audioEngineRef.current
      ? audioEngineRef.current.getCurrentBeatFloat()
      : (performance.now() / 1000) * (stageBpm / 60);
  const lobbyBeatPulse = () => {
    const b = lobbyBeatFloat();
    return Math.max(0, 1 - (b - Math.floor(b)) * 2.2);
  };

  const activeTurnPromptState = computeAuditionTurnPromptState({
    isTypedComplete: isTypedExactMatch,
    beatProgress: orbInHitZone ? AUDITION_SWEET_SPOT : 0,
    paceMode,
  });

  const stageElement = (
    <Audition3DStage
      quality={graphicsQuality}
      accentHex={track.accentHex}
      secondaryHex={track.secondaryHex}
      playerName={studentName}
      playerAvatarUrl={activePlayerAvatarUrl}
      playerOutfitTint={activePlayerOutfitTint}
      playerAccessories={activePlayerAccessories}
      rivalName={phase === 'setup' && shopOpen ? null : (rivalProfile?.name ?? null)}
      rivalAvatarUrl={phase === 'setup' && shopOpen ? null : activeRivalAvatarUrl}
      rivalOutfitTint={rivalAvatar?.outfitTint ?? null}
      playerDanceState={
        isLobbyStage
          ? shopOpen
            ? shopDancePreview
              ? 'groove'
              : 'idle'
            : lobbyPreviewState
          : playerDanceState
      }
      rivalDanceState={
        isLobbyStage
          ? lobbyPreviewState === 'miss'
            ? 'groove'
            : lobbyPreviewState
          : rivalDanceState
      }
      isFever={isLobbyStage ? !shopOpen && lobbyPreviewState === 'fever' : isFever}
      combo={isLobbyStage ? (shopOpen || lobbyPreviewState === 'miss' ? 0 : 4) : combo}
      bpm={stageBpm}
      paceMode={paceMode}
      songProgress={isLobbyStage ? 0 : songClock.progress}
      turnNumber={isLobbyStage ? 1 : turnNumber}
      isIntro={isLobbyStage ? false : introState.isIntro}
      introProgress={isLobbyStage ? 0 : introState.progress}
      isOutro={isLobbyStage ? false : isOutro}
      isFinishMove={isLobbyStage ? false : currentTurnPlan.isFinishMove}
      playerScore={isLobbyStage ? 0 : score}
      rivalScore={isLobbyStage ? 0 : rivalScore}
      isPlayingHud={!isLobbyStage}
      inputFocusState={
        phase === 'playing' && !introState.isIntro && !isOutro
          ? activeTurnPromptState.phase
          : 'idle'
      }
      getBeatFloat={isLobbyStage ? lobbyBeatFloat : getBeatFloat}
      getBeatPulse={isLobbyStage ? lobbyBeatPulse : getBeatPulse}
      hitBurstNonce={isLobbyStage ? 0 : hitBurstNonce}
      lastGrade={isLobbyStage ? null : (lastCallout?.grade ?? null)}
      isFullscreen={phase === 'playing'}
      customDanceClips={teacherDanceClipMap}
      shopShowcaseMode={phase === 'setup' && shopOpen}
      shopCameraFocus={activeShopCameraFocus}
      shopOrbitYaw={shopOrbitYaw}
      shopZoomFactor={shopZoomFactor}
      onShopOrbitDelta={handleShopOrbitDelta}
      onAvatarPreviewSnapshot={handleAvatarPreviewSnapshot}
      reducedMotion={reduceMotion}
      allowDanceOverride={allowDanceOverride || !appReduceMotion}
      active={phase !== 'summary'}
    />
  );

  return (
    <div
      ref={gameContainerRef}
      data-audition-fullscreen={isFullscreen ? 'true' : 'false'}
      data-audition-theme="midnight-stage"
      data-reduced-motion={reduceMotion ? 'true' : 'false'}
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
                'bg-[var(--fc-audition-surface)]/85 border-white/[0.07] text-slate-400/75';
              if (slot.status === 'correct') {
                keycapClass =
                  'bg-emerald-400/14 border-emerald-400/40 text-emerald-200';
              } else if (slot.status === 'wrong') {
                keycapClass =
                  'bg-[var(--fc-audition-error)] border-[var(--fc-audition-error-soft)] text-white scale-[1.06] -translate-y-0.5 shadow-[0_4px_14px_rgba(255,82,119,0.35)]';
              } else if (slot.isTargetKey) {
                keycapClass = slot.isNextCursor
                  ? 'bg-[var(--fc-audition-key)] border-[var(--fc-audition-key)] text-[var(--fc-audition-bg)] ring-2 ring-[var(--fc-audition-key)]/40 scale-[1.06] -translate-y-0.5'
                  : 'bg-[var(--fc-audition-key)]/16 border-[var(--fc-audition-key)]/65 text-[var(--fc-audition-key)] -translate-y-0.5';
              }

              return (
                <span
                  key={idx}
                  data-keycap-status={slot.isTargetKey ? slot.status : 'context'}
                  className={`relative w-8 h-9 sm:w-9 sm:h-10 rounded-xl border flex items-center justify-center audition-num text-sm sm:text-base font-bold transition-all select-none ${keycapClass}`}
                >
                  {slot.isTargetKey && currentTurnPlan.isFinishMove ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-2 top-1 h-0.5 rounded-full bg-[var(--fc-audition-perfect)]"
                    />
                  ) : null}
                  <span>{letter}</span>
                </span>
              );
          };


          const duelGauge = rivalProfile ? computeAuditionDuelGauge(score, rivalScore) : null;
          const isFinalWindow =
            !isOutro &&
            songClock.remainingActiveSec <=
              Math.max(12, songClock.activeDurationSec * AUDITION_FINISH_MOVE_RATIO);
          const turnPromptState = activeTurnPromptState;
          const goldenZoneStartPct =
            Math.max(0.45, AUDITION_SWEET_SPOT - speedProfile.perfectWindow) * 100;
          const goldenZoneWidthPct = speedProfile.perfectWindow * 2 * 100;

          return (
            <div
              data-audition-playing-shell="full-viewport"
              className="relative grid grid-rows-[minmax(0,62fr)_minmax(0,38fr)] flex-1 min-h-0 h-full w-full bg-[var(--fc-audition-bg)] text-white overflow-hidden"
            >
              {/* ROW 1 (62%): EDGE-TO-EDGE UNOBSTRUCTED 3D STAGE */}
              <div className="relative min-h-0 w-full h-full overflow-hidden">
                <div
                  ref={setPlaySlot}
                  className="w-full h-full"
                  data-audition-stage-slot="playing"
                  onClick={() => {
                    if (!settingsPopoverOpen) {
                      inputRef.current?.focus({ preventScroll: true });
                    }
                  }}
                />

              {/* TOP BAR: ONE Unified VS Tug-of-War Score Card + 4 Sleek Controls */}
              <div className="absolute top-2.5 left-3 right-3 sm:top-3 sm:left-4 sm:right-4 z-20 flex items-start justify-between gap-2 pointer-events-none">
                {/* Top-Left Unified Score / VS Tug-of-War Card */}
                <div className="pointer-events-auto rounded-2xl bg-[var(--fc-audition-bg)]/80 backdrop-blur-md border border-white/[0.09] px-3 py-1.5 sm:py-2 w-[min(300px,calc(100vw-164px))] sm:w-[330px] shadow-lg overflow-hidden">
                  {rivalProfile && duelGauge ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div
                            className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider truncate max-w-[92px] sm:max-w-[110px]"
                            style={{ color: AUDITION_DANCER_IDENTITY.player.hex }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: AUDITION_DANCER_IDENTITY.player.hex }}
                            />
                            <span className="truncate">{studentName}</span>
                          </div>
                          <div className="audition-num text-base sm:text-lg font-bold text-white leading-tight">
                            {score.toLocaleString('vi-VN')}
                          </div>
                        </div>

                        <div className="flex flex-col items-center shrink-0">
                          {isFever ? (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[var(--fc-audition-perfect)]/18 border border-[var(--fc-audition-perfect)]/55 text-xs font-black uppercase text-[var(--fc-audition-perfect)] audition-num">
                              <Flame className="w-3 h-3 text-[var(--fc-audition-perfect)]" />
                              {combo}x · FEVER
                            </span>
                          ) : combo > 0 ? (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[var(--fc-audition-primary)]/22 border border-[var(--fc-audition-primary)]/45 text-xs font-black uppercase text-[var(--fc-audition-primary-soft)] audition-num">
                              <Flame className="w-3 h-3 text-[var(--fc-audition-perfect)]" />
                              {combo}x
                            </span>
                          ) : isFinalWindow ? (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--fc-audition-perfect)]/18 border border-[var(--fc-audition-perfect)]/55 text-xs font-black uppercase text-[var(--fc-audition-perfect)]">
                              ⚡ FINISH
                            </span>
                          ) : (
                            <span className="text-xs font-black uppercase tracking-widest text-white/40">
                              VS
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 text-right">
                          <div
                            className="flex items-center justify-end gap-1 text-xs font-bold uppercase tracking-wider truncate max-w-[92px] sm:max-w-[110px]"
                            style={{ color: AUDITION_DANCER_IDENTITY.rival.hex }}
                          >
                            <span className="truncate">{rivalProfile.name}</span>
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: AUDITION_DANCER_IDENTITY.rival.hex }}
                            />
                          </div>
                          <div
                            className="audition-num text-base sm:text-lg font-bold leading-tight"
                            style={{ color: 'var(--fc-audition-error-soft)' }}
                          >
                            {rivalScore.toLocaleString('vi-VN')}
                          </div>
                        </div>
                      </div>

                      {/* Sleek 6px VS Tug-of-War Gauge */}
                      <div className="mt-1.5 relative h-1.5 w-full rounded-full bg-white/10 overflow-hidden flex">
                        <div
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${duelGauge.playerPct}%`,
                            backgroundColor: AUDITION_DANCER_IDENTITY.player.hex,
                          }}
                        />
                        <div
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${duelGauge.rivalPct}%`,
                            backgroundColor: AUDITION_DANCER_IDENTITY.rival.hex,
                          }}
                        />
                        <div
                          aria-hidden="true"
                          className="absolute top-0 bottom-0 w-0.5 bg-white transition-all duration-300"
                          style={{ left: `${duelGauge.playerPct}%`, transform: 'translateX(-50%)' }}
                        />
                      </div>

                      <div className="mt-1 flex items-center justify-between text-xs font-bold text-slate-300 audition-num">
                        <span>
                          Lượt {turnNumber}
                          {isFinalWindow ? (
                            <span className="ml-1.5 text-[var(--fc-audition-perfect)]">⚡ Finish</span>
                          ) : null}
                        </span>
                        <span className="text-slate-200">
                          {formatAuditionDurationClock(songClock.elapsedSec)} /{' '}
                          {formatAuditionDurationClock(songClock.activeDurationSec)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div
                            className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider truncate"
                            style={{ color: AUDITION_DANCER_IDENTITY.player.hex }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: AUDITION_DANCER_IDENTITY.player.hex }}
                            />
                            <span className="truncate">{studentName} · Lượt {turnNumber}</span>
                          </div>
                          <div className="audition-num text-lg font-bold text-white leading-tight">
                            {score.toLocaleString('vi-VN')}
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-0.5 shrink-0">
                          {isFever ? (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[var(--fc-audition-perfect)]/18 border border-[var(--fc-audition-perfect)]/55 text-xs font-black uppercase text-[var(--fc-audition-perfect)] audition-num">
                              <Flame className="w-3 h-3 text-[var(--fc-audition-perfect)]" />
                              {combo}x · FEVER
                            </span>
                          ) : combo > 0 ? (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[var(--fc-audition-primary)]/22 border border-[var(--fc-audition-primary)]/45 text-xs font-black uppercase text-[var(--fc-audition-primary-soft)] audition-num">
                              <Flame className="w-3 h-3 text-[var(--fc-audition-perfect)]" />
                              {combo}x
                            </span>
                          ) : isFinalWindow ? (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--fc-audition-perfect)]/18 border border-[var(--fc-audition-perfect)]/55 text-xs font-black uppercase text-[var(--fc-audition-perfect)]">
                              ⚡ FINISH
                            </span>
                          ) : null}
                          <span className="text-xs font-bold text-slate-300 audition-num">
                            {formatAuditionDurationClock(songClock.elapsedSec)} /{' '}
                            {formatAuditionDurationClock(songClock.activeDurationSec)}
                          </span>
                        </div>
                      </div>
                    </>
                  )}

                  {/* Hairline 2px song progress bar along bottom edge of score card */}
                  <div className="mt-1.5 -mx-3 -mb-2 h-0.5 w-[calc(100%+1.5rem)] bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[var(--fc-audition-primary)] to-[var(--fc-audition-key)] transition-all duration-300"
                      style={{ width: `${Math.round(songClock.progress * 100)}%` }}
                    />
                  </div>
                </div>

                {/* Top-Right: 4 Sleek Controls (Settings ⚙, Pause, Fullscreen, Exit) */}
                <div className="flex items-center gap-1.5 pointer-events-auto">
                  <div ref={settingsPopoverRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setSettingsPopoverOpen((open) => !open)}
                      aria-label="Cài đặt sân khấu & âm thanh"
                      aria-expanded={settingsPopoverOpen}
                      className={`inline-flex items-center justify-center min-h-11 min-w-11 p-2 rounded-xl backdrop-blur-md border transition-colors ${
                        settingsPopoverOpen
                          ? 'bg-[var(--fc-audition-primary)]/25 border-[var(--fc-audition-primary)]/60 text-white'
                          : 'bg-[var(--fc-audition-bg)]/75 border-white/[0.10] text-slate-200 hover:bg-[var(--fc-audition-surface-2)] hover:text-white'
                      }`}
                    >
                      <Settings className="w-4 h-4" />
                    </button>

                    {settingsPopoverOpen ? (
                      <div
                        data-audition-settings-popover="true"
                        className="audition-panel absolute right-0 mt-2 w-72 shadow-2xl space-y-3 z-40"
                      >
                        <div className="space-y-1.5">
                          <div className="audition-section-title text-xs uppercase tracking-wider text-[var(--fc-audition-muted)]">
                            Đồ họa sân khấu
                          </div>
                          <div className="grid grid-cols-3 gap-1 rounded-[var(--fc-radius-option)] bg-[var(--fc-audition-bg)]/80 border border-[var(--fc-audition-border)] p-1 text-xs font-bold">
                            {QUALITY_OPTIONS.map((q) => (
                              <button
                                key={q.id}
                                type="button"
                                onClick={() => setGraphicsQuality(q.id)}
                                className={`min-h-[36px] px-2 py-1 rounded-[var(--fc-radius-button)] transition-colors ${
                                  graphicsQuality === q.id
                                    ? 'bg-[var(--fc-audition-primary)] text-[var(--fc-audition-text)]'
                                    : 'text-[var(--fc-audition-muted)] hover:text-[var(--fc-audition-text)]'
                                }`}
                              >
                                {q.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="border-t border-[var(--fc-audition-border)] pt-2.5">
                          <button
                            type="button"
                            data-testid="audition-reduce-motion-toggle"
                            aria-pressed={appReduceMotion}
                            onClick={handleToggleReduceMotion}
                            className={`audition-btn w-full justify-between ${
                              appReduceMotion ? 'audition-btn--accent' : 'audition-btn--secondary'
                            }`}
                          >
                            <span>Giảm chuyển động</span>
                            <span className="text-xs font-bold">{appReduceMotion ? 'BẬT' : 'TẮT'}</span>
                          </button>
                        </div>

                        <div className="space-y-2 border-t border-[var(--fc-audition-border)] pt-2.5 text-xs font-bold text-[var(--fc-audition-text)]">
                          <div className="flex items-center justify-between">
                            <span>Âm thanh</span>
                            <button
                              type="button"
                              onClick={() => setMusicMuted((m) => !m)}
                              aria-label={musicMuted ? 'Bật nhạc nền' : 'Tắt nhạc nền'}
                              className="audition-btn audition-btn--secondary min-h-[36px] px-2.5 text-xs"
                            >
                              {musicMuted ? (
                                <>
                                  <VolumeX className="w-3.5 h-3.5 text-[var(--fc-audition-error)]" />
                                  <span>Đã tắt</span>
                                </>
                              ) : (
                                <>
                                  <Volume2 className="w-3.5 h-3.5 text-[var(--fc-audition-key)]" />
                                  <span>Đang bật</span>
                                </>
                              )}
                            </button>
                          </div>

                          <label className="block space-y-1">
                            <div className="flex justify-between text-xs text-[var(--fc-audition-muted)]">
                              <span>Nhạc nền</span>
                              <span className="audition-num">{Math.round(musicVolume * 100)}%</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={Math.round(musicVolume * 100)}
                              onChange={(e) => setMusicVolume(Number(e.target.value) / 100)}
                              aria-label="Âm lượng nhạc nền"
                              className="w-full accent-[var(--fc-audition-primary)]"
                            />
                          </label>

                          <label className="block space-y-1">
                            <div className="flex justify-between text-xs text-[var(--fc-audition-muted)]">
                              <span>Hiệu ứng (SFX)</span>
                              <span className="audition-num">{Math.round(sfxVolume * 100)}%</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={Math.round(sfxVolume * 100)}
                              onChange={(e) => setSfxVolume(Number(e.target.value) / 100)}
                              aria-label="Âm lượng hiệu ứng"
                              className="w-full accent-[var(--fc-audition-primary)]"
                            />
                          </label>

                          <label className="block space-y-1">
                            <div className="flex justify-between text-xs text-[var(--fc-audition-muted)]">
                              <span>Đọc từ vựng</span>
                              <span className="audition-num">{Math.round(ttsVolume * 100)}%</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={Math.round(ttsVolume * 100)}
                              onChange={(e) => setTtsVolume(Number(e.target.value) / 100)}
                              aria-label="Âm lượng giọng đọc từ vựng"
                              className="w-full accent-[var(--fc-audition-primary)]"
                            />
                          </label>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    disabled={isOutro}
                    onClick={handleTogglePause}
                    aria-label={paused ? 'Tiếp tục' : 'Tạm dừng'}
                    className="min-h-11 min-w-11 justify-center inline-flex items-center p-2 rounded-xl bg-[var(--fc-audition-bg)]/75 backdrop-blur-md border border-white/[0.10] text-slate-200 hover:bg-[var(--fc-audition-surface-2)] hover:text-white disabled:opacity-45"
                  >
                    {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    aria-label={isFullscreen ? 'Thu nhỏ màn hình' : 'Toàn màn hình'}
                    className="min-h-11 min-w-11 justify-center inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[var(--fc-audition-bg)]/75 hover:bg-[var(--fc-audition-surface-2)] backdrop-blur-md border border-white/[0.10] text-xs font-bold text-slate-200 hover:text-white transition-colors"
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
                    disabled={isOutro}
                    onClick={handleRequestExitMidSong}
                    aria-label="Thoát giữa bài hát"
                    className="inline-flex min-h-11 min-w-11 justify-center items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-[var(--fc-audition-bg)]/75 hover:bg-[var(--fc-audition-error)]/20 backdrop-blur-md border border-white/[0.10] hover:border-[var(--fc-audition-error)]/50 text-xs font-bold text-slate-200 hover:text-[var(--fc-audition-error-soft)] transition-colors disabled:opacity-45"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Thoát</span>
                  </button>
                </div>
              </div>
              </div>

              {/* ROW 2 (38%): DEDICATED LEARNING & RHYTHM DECK (Zero character occlusion, zero scroll) */}
              <div
                data-audition-deck="true"
                onClick={() => {
                  if (!settingsPopoverOpen) {
                    inputRef.current?.focus({ preventScroll: true });
                  }
                }}
                className="min-h-0 h-full flex flex-col bg-[var(--fc-audition-bg)] border-t border-white/[0.08] px-3 py-1.5 sm:px-5 sm:py-2.5 overflow-y-auto"
              >
                <div className="w-full max-w-3xl mx-auto my-auto space-y-1.5 sm:space-y-2">
                {audioFallbackBanner}
                {/* Fixed-height status / callout strip (zero vertical layout shift) */}
                <div className="min-h-[26px] flex items-center justify-center">
                {introState.isIntro ? (
                  <div
                    data-audition-intro="active"
                    className="flex items-center justify-center gap-3 rounded-xl bg-[var(--fc-audition-primary)]/15 border border-[var(--fc-audition-primary)]/35 px-3 py-1"
                  >
                    <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-[var(--fc-audition-primary-soft)]">
                      <Music2 className="w-3.5 h-3.5 animate-pulse" />
                      <span>NHẠC CHỜ · {Math.max(1, Math.ceil(introState.remainingBeats))} PHÁCH</span>
                    </div>
                    <div
                      key={introState.countdownLabel ?? 'cnt'}
                      className={`audition-num text-lg font-bold tracking-widest uppercase leading-none ${
                        introState.countdownLabel === 'GO!'
                          ? 'text-[var(--fc-audition-perfect)] animate-bounce'
                          : 'text-white'
                      }`}
                    >
                      {introState.countdownLabel}
                    </div>
                    {introState.countdownLabel !== 'GO!' ? (
                      <button
                        type="button"
                        onClick={handleSkipIntro}
                        className="px-2.5 py-0.5 rounded-full bg-white/12 hover:bg-white/20 border border-white/[0.12] text-xs font-extrabold text-white transition-colors"
                      >
                        Bỏ qua nhạc chờ →
                      </button>
                    ) : null}
                  </div>
                ) : !introState.isIntro && introGoFlash ? (
                  <span className="px-4 py-0.5 rounded-full bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)] text-xs font-black tracking-widest uppercase animate-bounce">
                    GO! LÊN NHẠC!
                  </span>
                ) : isOutro ? (
                  <div
                    data-audition-outro="active"
                    className="px-4 py-0.5 rounded-full bg-[var(--fc-audition-perfect)]/18 border border-[var(--fc-audition-perfect)]/45 text-xs font-black text-[var(--fc-audition-perfect)]"
                  >
                    🎵 Đang kết bài... Đang tổng hợp thống kê...
                  </div>
                ) : lastCallout ? (
                  <div key={lastCallout.id} className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
                    <span
                      className={`audition-num px-3 py-0.5 rounded-full text-xs sm:text-sm font-bold tracking-wider uppercase ${GRADE_STYLE[lastCallout.grade]}`}
                    >
                      {lastCallout.grade}
                      {lastCallout.grade === 'PERFECT' && lastCallout.perfectChain > 1
                        ? ` x${lastCallout.perfectChain}!`
                        : ''}
                      {lastCallout.points > 0 ? ` +${lastCallout.points}` : ''}
                    </span>
                    {lastCallout.timingHint ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-audition-perfect)]/15 border border-[var(--fc-audition-perfect)]/45 text-xs font-bold text-[var(--fc-audition-perfect-soft)]">
                        {lastCallout.timingHint}
                      </span>
                    ) : null}
                    {lastCallout.failure ? (
                      <span
                        data-audition-failure-category={lastCallout.failure.category}
                        data-audition-failure-code={lastCallout.failure.code}
                        className={`px-2.5 py-0.5 rounded-full border text-xs font-extrabold ${
                          lastCallout.failure.category === 'spelling'
                            ? 'bg-[var(--fc-audition-error)]/15 border-[var(--fc-audition-error)]/50 text-[var(--fc-audition-error-soft)]'
                            : 'bg-[var(--fc-audition-perfect)]/15 border-[var(--fc-audition-perfect)]/45 text-[var(--fc-audition-perfect-soft)]'
                        }`}
                      >
                        {lastCallout.failure.categoryTag} · {lastCallout.failure.label}
                        <span className="hidden sm:inline font-semibold opacity-85">
                          {' '}· {lastCallout.failure.detail}
                        </span>
                      </span>
                    ) : null}
                    {lastCallout.revealedWord ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-audition-surface)] border border-white/[0.12] text-xs font-bold text-slate-200">
                        Đáp án: <span className="text-[var(--fc-audition-perfect)] audition-num">{lastCallout.revealedWord}</span>
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <div
                    data-audition-prompt-state={turnPromptState.phase}
                    className="flex flex-wrap items-center justify-center gap-2"
                  >
                    {turnPromptState.phase === 'hit_space' ? (
                      <span className="inline-flex items-center gap-1 px-3.5 py-0.5 rounded-full bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)] text-xs font-black tracking-wide animate-pulse">
                        <Zap className="w-3.5 h-3.5" />
                        <span>{turnPromptState.label}</span>
                      </span>
                    ) : turnPromptState.phase === 'wait_yellow' ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[var(--fc-audition-primary)]/20 border border-[var(--fc-audition-primary)]/45 text-xs font-extrabold text-[var(--fc-audition-primary-soft)]">
                        <Check className="w-3 h-3 text-[var(--fc-audition-key)]" />
                        <span>Đã gõ đủ · {turnPromptState.label}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[var(--fc-audition-surface)] border border-white/[0.09] text-xs font-bold text-slate-200">
                        <span>{turnPromptState.label}</span>
                      </span>
                    )}
                    {wrongKeyFeedback && turnPromptState.phase === 'typing' ? (
                      <span
                        key={wrongKeyFeedback.nonce}
                        className="px-2.5 py-0.5 rounded-full bg-[var(--fc-audition-error)]/15 border border-[var(--fc-audition-error)]/50 text-xs font-extrabold text-[var(--fc-audition-error-soft)]"
                      >
                        Sai phím &ldquo;{wrongKeyFeedback.keyChar}&rdquo;
                      </span>
                    ) : null}
                  </div>
                )}
                </div>

                {/* 3-ROW CONTENT */}
                <div className="space-y-1.5 sm:space-y-2">
                  {/* ROW 1: Compact inline pill + beat badge + concise Meaning */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        {introState.isIntro ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-audition-primary)]/20 border border-[var(--fc-audition-primary)]/40 font-bold uppercase tracking-wide text-[var(--fc-audition-primary-soft)]">
                            Intro Khởi Động
                          </span>
                        ) : (
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wide whitespace-nowrap ${
                              currentTurnPlan.isFinishMove
                                ? 'bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)]'
                                : 'bg-[var(--fc-audition-primary)]/18 border border-[var(--fc-audition-primary)]/35 text-[var(--fc-audition-primary-soft)]'
                            }`}
                          >
                            {currentTurnPlan.isFinishMove
                              ? '⚡ Finish Move · x2'
                              : currentTurnPlan.isFullWord
                                ? `Lv.${currentTurnPlan.stageLevel} · Full từ`
                                : currentTurnPlan.isChunked
                                  ? `Lv.${currentTurnPlan.stageLevel} · Gõ cụm ${currentTurnPlan.chunkSummary}`
                                  : `Lv.${currentTurnPlan.stageLevel} · ${currentTurnPlan.requiredLetters}/${currentTurnPlan.totalLetters} phím`}
                          </span>
                        )}
                      </div>

                      <span className="shrink-0 font-bold text-[var(--fc-audition-muted)] audition-num whitespace-nowrap text-xs sm:text-sm">
                        {Math.round(stageBpm)} BPM ·{' '}
                        {introState.isIntro ? (
                          <span>Còn {Math.max(1, Math.ceil(introState.remainingBeats))} phách</span>
                        ) : (
                          <span key={`beat-badge-${turnNumber}-${currentBudget.totalBeats}`} ref={beatCountBadgeRef}>
                            Phách 1/{currentBudget.totalBeats}
                          </span>
                        )}
                      </span>
                    </div>

                    {introState.isIntro ? (
                      <div className="text-sm sm:text-base font-extrabold text-slate-100 text-center leading-tight">
                        Cảm nhận nhịp trống — sẵn sàng gõ khi hiện GO!
                      </div>
                    ) : (
                      <>
                        <div className="text-sm sm:text-base md:text-lg font-extrabold text-white text-center leading-tight line-clamp-2">
                          {currentCard.toeic_meaning}
                        </div>
                        {wrongKeyFeedback ? (
                          <div className="text-xs font-extrabold text-[var(--fc-audition-error-soft)] text-center">
                            Sai phím &ldquo;{wrongKeyFeedback.keyChar}&rdquo; — giữ nguyên các chữ đã đúng, thử lại ô đang sáng
                          </div>
                        ) : contextSentence ? (
                          <p className="hidden [@media(min-height:680px)]:block text-xs text-slate-400 text-center truncate italic">
                            {contextSentence}
                          </p>
                        ) : null}
                      </>
                    )}
                  </div>

                  {/* ROW 2: Crisp Character Keycaps */}
                  {introState.isIntro ? (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {(['READY', '3', '2', '1'] as const).map((stepLabel, idx) => {
                        const isActiveStep = introState.countdownLabel === stepLabel;
                        return (
                          <span
                            key={stepLabel}
                            className={`w-9 h-9 rounded-xl border flex items-center justify-center audition-num text-xs font-bold transition-all select-none ${
                              isActiveStep
                                ? 'bg-[var(--fc-audition-perfect)] border-white text-[var(--fc-audition-bg)] scale-110'
                                : idx === 0
                                  ? 'bg-[var(--fc-audition-primary)]/20 border-[var(--fc-audition-primary)]/45 text-[var(--fc-audition-primary-soft)]'
                                  : 'bg-[var(--fc-audition-surface)] border-white/[0.10] text-slate-300'
                            }`}
                          >
                            {idx === 0 ? '♪' : stepLabel}
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-end justify-center gap-x-2 gap-y-1">
                      {(() => {
                        const chunks = currentTurnPlan.chunks ?? [];
                        const useGroups =
                          chunks.length > 1 && (currentTurnPlan.isChunked || currentTurnPlan.isFullWord);
                        if (!useGroups) {
                          return charSlots.map((slot, idx) =>
                            slot.char === ' ' ? (
                              <div key={idx} className="w-3" aria-hidden="true" />
                            ) : (
                              renderKeycap(slot, idx)
                            )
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
                              className={`flex flex-col items-center gap-0.5 rounded-2xl border px-1.5 pt-0.5 pb-1 ${
                                isTargetChunk ? style.target : 'border-transparent opacity-70'
                              }`}
                            >
                              <span
                                className={`text-xs font-bold uppercase tracking-wider ${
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

                  {/* ROW 3: Single Beat Bar + inline SPACE button + Smart Invisible Desktop Input */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div
                        data-testid="audition-visual-beat-cue"
                        data-beat-phase={turnPromptState.phase}
                        aria-hidden="true"
                        title="Tín hiệu nhịp thị giác"
                        className="audition-visual-beat-cue"
                      >
                        <Music2 className="w-4 h-4" />
                      </div>
                      <div className="relative flex-1 min-w-0 h-8 sm:h-9 rounded-full bg-[var(--fc-audition-surface)] border border-[var(--fc-audition-border)] overflow-visible flex items-center px-1">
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
                          className="absolute top-1 bottom-1 rounded-full bg-[var(--fc-audition-primary)]/14 border border-[var(--fc-audition-primary)]/25"
                          style={{ left: '48%', width: '50%' }}
                        />
                        {/* Golden PERFECT target zone sized to active speed profile */}
                        <div
                          className={`absolute top-0.5 bottom-0.5 rounded-full bg-[var(--fc-audition-perfect)]/28 border border-[var(--fc-audition-perfect)]/80 transition-all ${
                            turnPromptState.phase === 'hit_space'
                              ? 'brightness-115'
                              : ''
                          }`}
                          style={{
                            left: `${goldenZoneStartPct}%`,
                            width: `${goldenZoneWidthPct}%`,
                          }}
                        />
                        {/* Clean vertical target hairline (no confusing percentage text) */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute top-0 bottom-0 -translate-x-1/2 w-0.5 bg-[var(--fc-audition-perfect)]"
                          style={{ left: `${AUDITION_SWEET_SPOT * 100}%` }}
                        />
                        {/* Beat progress trail */}
                        <div
                          ref={orbFillRef}
                          className="absolute left-0 top-2 bottom-2 rounded-full opacity-60"
                          style={{
                            width: '0%',
                            background: 'linear-gradient(90deg, color-mix(in srgb, var(--fc-audition-primary) 35%, transparent), var(--fc-audition-primary))',
                          }}
                        />
                        {/* Gliding Audition Beat Orb */}
                        <div
                          ref={orbRef}
                          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-6 h-6 rounded-full border-2 border-white transition-all ${
                            turnPromptState.phase === 'hit_space'
                              ? 'bg-[var(--fc-audition-perfect)] scale-110'
                              : turnPromptState.phase === 'wait_yellow'
                                ? 'bg-emerald-300'
                                : 'bg-[var(--fc-audition-key)]'
                          }`}
                          style={{ left: '0%' }}
                        />
                      </div>

                      <button
                        type="button"
                        disabled={paused || introState.isIntro || isOutro}
                        onClick={() => resolveTurn('space')}
                        className={`min-h-[34px] sm:min-h-[38px] px-3.5 sm:px-4 rounded-xl font-black text-xs uppercase tracking-wide inline-flex items-center justify-center gap-1.5 transition-all shrink-0 disabled:opacity-50 ${
                          turnPromptState.phase === 'hit_space'
                            ? 'bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)] scale-[1.03] animate-pulse'
                            : turnPromptState.phase === 'wait_yellow'
                              ? 'bg-[var(--fc-audition-primary)]/20 border border-[var(--fc-audition-primary)]/45 text-[var(--fc-audition-primary-soft)]'
                              : 'bg-[var(--fc-audition-surface-2)] hover:bg-[var(--fc-audition-surface-hover)] text-slate-200 border border-white/[0.10]'
                        }`}
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>
                          {isOutro
                            ? 'KẾT BÀI'
                            : introState.isIntro
                              ? 'CHỜ...'
                              : turnPromptState.phase === 'hit_space'
                                ? 'SPACE!'
                                : turnPromptState.phase === 'wait_yellow'
                                  ? 'Chờ...'
                                  : 'SPACE'}
                        </span>
                      </button>
                    </div>

                    {/* Smart Invisible Input on fine-pointer desktop; compact visible input on touch screens */}
                    <input
                      ref={inputRef}
                      type="text"
                      value={typedInput}
                      disabled={paused || introState.isIntro || isOutro}
                      autoFocus
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      aria-label="Gõ các phím được tô sáng theo thứ tự"
                      placeholder={
                        introState.isIntro
                          ? 'Chờ GO! để bắt đầu gõ...'
                          : turnPromptState.label
                      }
                      onFocus={() => setInputFocused(true)}
                      onBlur={() => setInputFocused(false)}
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
                        if (paused || isIntroRef.current || isOutroRef.current) {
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
                      className="w-full px-3 py-2 rounded-xl bg-[var(--fc-audition-surface)] border border-white/[0.12] text-sm font-bold text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--fc-audition-key)] [@media(hover:hover)_and_(pointer:fine)]:sr-only"
                    />

                    {!inputFocused && !introState.isIntro && !isOutro && !paused && !settingsPopoverOpen ? (
                      <div className="hidden [@media(hover:hover)_and_(pointer:fine)]:flex justify-center">
                        <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] text-xs font-semibold text-slate-300">
                          Bấm vào đây để tiếp tục gõ bàn phím
                        </span>
                      </div>
                    ) : null}
                  </div>
                </div>
                </div>
              </div>

              {/* Unlimited Pause Overlay */}
              {paused && !exitConfirmOpen ? (
                <div
                  data-audition-pause-overlay="true"
                  className="absolute inset-0 z-30 flex items-center justify-center bg-[var(--fc-audition-bg)]/80 backdrop-blur-sm p-4"
                >
                  <div className="max-w-sm w-full rounded-2xl bg-[var(--fc-audition-surface)] border border-white/[0.10] p-5 text-center space-y-3 shadow-2xl">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--fc-audition-primary)]/20 border border-[var(--fc-audition-primary)]/45 text-xs font-black uppercase text-[var(--fc-audition-primary-soft)]">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Đang tạm dừng</span>
                    </div>
                    <div className="audition-num text-3xl font-bold text-white">
                      Đã dừng {formatAuditionDurationClock(pauseElapsedSec)}
                    </div>
                    <p className="text-xs text-slate-300">
                      Nhạc và nhịp nhảy sẽ chờ em không giới hạn thời gian. Bấm Tiếp tục khi em sẵn sàng.
                    </p>
                    <button
                      type="button"
                      onClick={handleResumeFromPause}
                      className="w-full py-2.5 px-4 rounded-xl bg-[var(--fc-audition-primary)] hover:bg-[var(--fc-audition-primary-deep)] text-white text-xs font-black uppercase tracking-wide transition-colors"
                    >
                      Tiếp tục ngay
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Full-Viewport Mid-Song Exit Confirmation Modal */}
              {exitConfirmOpen ? (
                <div
                  data-audition-exit-modal="true"
                  className="absolute inset-0 z-40 flex items-center justify-center bg-[var(--fc-audition-bg)]/85 backdrop-blur-sm p-4"
                >
                  <div className="max-w-md w-full rounded-2xl bg-[var(--fc-audition-surface)] border border-white/[0.10] p-5 space-y-3.5 shadow-2xl">
                    <div className="text-base font-black text-white">
                      Thoát giữa bài hát?
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Các từ em đã gõ trong lượt vừa rồi vẫn được lưu vào lịch sử từ yếu để ưu tiên ôn tập, nhưng điểm trận này sẽ <b>không tính vào kỷ lục</b>.
                    </p>
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleCancelMidSongExit}
                        className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white"
                      >
                        Tiếp tục nhảy
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmMidSongExit}
                        className="px-4 py-2 rounded-xl bg-[var(--fc-audition-error)] hover:bg-[var(--fc-audition-error)] text-xs font-extrabold text-white"
                      >
                        {attemptLogsRef.current.length > 0
                          ? 'Thoát & xem thống kê nhanh'
                          : 'Thoát về sảnh chờ'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })()
      ) : null}

      {/* SETUP LOBBY: 60/40 ABOVE-THE-FOLD SPLIT (LIVE 3D LEFT · SONGS/SHOP RIGHT) */}
      {phase === 'setup' ? (
      <div
        className={`relative rounded-3xl overflow-hidden border border-white/[0.09] bg-[var(--fc-audition-bg)] text-white shadow-xl grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] ${
          shopOpen
            ? 'md:grid-cols-[minmax(0,56fr)_minmax(0,44fr)] md:h-[min(calc(100dvh-150px),580px)] lg:h-[min(calc(100dvh-150px),580px)] lg:min-h-[480px]'
            : isFullscreen
              ? 'max-w-6xl mx-auto w-full h-[min(calc(100dvh-40px),680px)]'
              : 'lg:h-[min(calc(100dvh-165px),540px)] lg:min-h-[470px]'
        }`}
      >
        {/* LEFT 60%: PINNED LIVE 3D STAGE / DRESSING ROOM TURNTABLE */}
        <div
          className={`bg-[var(--fc-audition-bg)] min-h-0 ${
            shopOpen
              ? 'sticky top-0 z-20 h-[270px] sm:h-[310px] md:static md:h-full'
              : 'relative h-[300px] sm:h-[360px] lg:h-full'
          }`}
        >
          <div ref={setLobbySlot} className="w-full h-full" data-audition-stage-slot="lobby" />

          {/* Top-Left Minimal Brand, Back Button (in Shop) & Star Balance */}
          <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
              {shopOpen ? (
                <button
                  type="button"
                  data-audition-shop-stage-back="true"
                  onClick={handleCloseShop}
                  aria-label="Quay lại sảnh chính"
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--fc-audition-bg)]/88 hover:bg-[var(--fc-audition-surface-2)] backdrop-blur-md border border-white/25 text-xs font-extrabold text-white shadow-lg transition-colors"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span>Sảnh chính</span>
                </button>
              ) : null}
              <div className="inline-flex items-center gap-2 rounded-2xl bg-[var(--fc-audition-bg)]/78 backdrop-blur-md border border-white/[0.09] px-3 py-1.5">
                <Music2 className="w-4 h-4 shrink-0" style={{ color: AUDITION_THEME.primary }} />
                <div className="leading-none">
                  <div className="text-xs font-bold uppercase tracking-widest text-slate-400">
                    Fluency Coach
                  </div>
                  <div className="text-xs sm:text-sm font-black tracking-tight text-white">
                    {shopOpen ? 'Phòng thử đồ' : 'Vocab Audition 3D'}
                  </div>
                </div>
              </div>
              <div className="rounded-xl bg-[var(--fc-audition-perfect)]/14 backdrop-blur-md border border-[var(--fc-audition-perfect)]/40 px-2.5 py-1.5 text-xs font-bold text-[var(--fc-audition-perfect)] inline-flex items-center gap-1 audition-num">
                <Coins className="w-3.5 h-3.5 text-[var(--fc-audition-perfect)]" />
                <span>{shopState.coinsBalance.toLocaleString('vi-VN')} ★</span>
              </div>
              {!shopOpen && bestScore != null && bestScore > 0 ? (
                <div className="hidden sm:inline-flex items-center gap-1 rounded-xl bg-[var(--fc-audition-bg)]/78 backdrop-blur-md border border-white/[0.09] px-2.5 py-1.5 text-xs font-bold text-[var(--fc-audition-perfect)] audition-num">
                  <Award className="w-3.5 h-3.5 text-[var(--fc-audition-perfect)]" />
                  <span>{bestScore.toLocaleString('vi-VN')} đ</span>
                </div>
              ) : null}
            </div>

            {/* Top-Right Action Strip */}
            <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                data-audition-shop-toggle="true"
                onClick={() => {
                  if (shopOpen) {
                    handleCloseShop();
                    return;
                  }
                  setShopOpen(true);
                  setShopFeedback(null);
                  setShopLockHint(null);
                  setShopOrbitYaw(0);
                  setShopZoomFactor(1);
                  setShopCameraFocusOverride(null);
                  setShopDancePreview(false);
                  const firstInTab =
                    allShopEntries.find((e) => e.tab === shopCategory) ?? allShopEntries[0] ?? null;
                  setSelectedShopEntryKey(firstInTab?.key ?? null);
                  setShopPreviewItemId(
                    firstInTab?.shopItem && !firstInTab.owned ? firstInTab.shopItem.id : null
                  );
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-extrabold transition-colors backdrop-blur-md ${
                  shopOpen
                    ? 'bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)] border-[var(--fc-audition-perfect)]'
                    : 'bg-[var(--fc-audition-primary)]/22 hover:bg-[var(--fc-audition-primary)]/35 border-[var(--fc-audition-primary)]/45 text-[var(--fc-audition-primary-soft)]'
                }`}
              >
                {shopOpen ? (
                  <>
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Đóng Tủ đồ</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>Tủ đồ &amp; Shop</span>
                  </>
                )}
              </button>

              {!shopOpen ? (
                <button
                  type="button"
                  data-audition-character-shortcut="true"
                  onClick={() => {
                    setShopOpen(true);
                    setShopCategory('characters');
                    setShopFeedback(null);
                    setShopLockHint(null);
                    setShopOrbitYaw(0);
                    setShopZoomFactor(1);
                    setShopCameraFocusOverride(null);
                    setShopDancePreview(false);
                    const currentCharEntry =
                      allShopEntries.find(
                        (e) =>
                          e.tab === 'characters' &&
                          e.avatarOption?.key === activePlayerAvatar.key
                      ) ??
                      allShopEntries.find((e) => e.tab === 'characters') ??
                      null;
                    setSelectedShopEntryKey(currentCharEntry?.key ?? null);
                    setShopPreviewItemId(
                      currentCharEntry?.shopItem && !currentCharEntry.owned
                        ? currentCharEntry.shopItem.id
                        : null
                    );
                  }}
                  aria-label="Đổi nhân vật"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--fc-audition-bg)]/75 hover:bg-[var(--fc-audition-surface-2)] backdrop-blur-md border border-white/[0.10] text-xs font-bold text-slate-200 hover:text-white transition-colors"
                >
                  <span className="truncate max-w-[110px] sm:max-w-[140px]">
                    {activePlayerAvatar.name.split(' · ')[0]}
                  </span>
                </button>
              ) : null}

              {!shopOpen ? (
                <button
                  type="button"
                  data-audition-lobby-settings-toggle="true"
                  onClick={() => setLobbySettingsOpen(true)}
                  aria-label="Cài đặt âm thanh & đồ họa"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--fc-audition-bg)]/75 hover:bg-[var(--fc-audition-surface-2)] backdrop-blur-md border border-white/[0.10] text-xs font-bold text-slate-200 hover:text-white transition-colors"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Cài đặt</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Thu nhỏ màn hình' : 'Toàn màn hình'}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--fc-audition-bg)]/75 hover:bg-[var(--fc-audition-surface-2)] backdrop-blur-md border border-white/[0.10] text-xs font-bold text-slate-200 hover:text-white transition-colors"
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span className="hidden xl:inline">Thu nhỏ</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span className="hidden xl:inline">Toàn màn hình</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleExitGame}
                aria-label="Thoát về Kho Game"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--fc-audition-bg)]/75 hover:bg-[var(--fc-audition-error)]/20 backdrop-blur-md border border-white/[0.10] hover:border-[var(--fc-audition-error)]/50 text-xs font-bold text-slate-200 hover:text-[var(--fc-audition-error-soft)] transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Thoát</span>
              </button>
            </div>
          </div>

          {/* Bottom Bar: Turntable Rotate/Zoom Controls in Shop, Pose Pills in Lobby */}
          {shopOpen ? (
            <div
              data-audition-shop-controls="true"
              className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center gap-1 rounded-2xl bg-[var(--fc-audition-bg)]/80 backdrop-blur-md border border-white/[0.09] px-2 py-1.5 max-w-[calc(100%-1.5rem)]"
            >
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-lg bg-[var(--fc-audition-primary)]/22 border border-[var(--fc-audition-primary)]/40 text-xs font-bold text-[var(--fc-audition-primary-soft)]">
                {activeShopCameraFocus === 'head'
                  ? 'Cận cảnh: Đầu'
                  : activeShopCameraFocus === 'aura'
                    ? 'Cận cảnh: Hào quang'
                    : activeShopCameraFocus === 'back'
                      ? 'Cận cảnh: Lưng'
                      : activeShopCameraFocus === 'hand'
                        ? 'Cận cảnh: Tay'
                        : 'Toàn thân'}
              </span>
              <button
                type="button"
                onClick={() => handleShopOrbitDelta({ yawDelta: -Math.PI / 4 })}
                aria-label="Xoay trái"
                title="Xoay trái"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleShopOrbitDelta({ yawDelta: Math.PI / 4 })}
                aria-label="Xoay phải"
                title="Xoay phải"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white transition-colors"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleShopOrbitDelta({ zoomDelta: 0.14 })}
                aria-label="Thu nhỏ"
                title="Thu nhỏ"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white transition-colors"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleShopOrbitDelta({ zoomDelta: -0.14 })}
                aria-label="Phóng to"
                title="Phóng to"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white transition-colors"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const isFull = activeShopCameraFocus === 'full';
                  setShopCameraFocusOverride(
                    isFull ? (selectedShopEntry?.cameraFocus ?? 'head') : 'full'
                  );
                  setShopOrbitYaw(0);
                  setShopZoomFactor(1);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-100 transition-colors"
              >
                <Focus className="w-3.5 h-3.5 text-[var(--fc-audition-key)]" />
                <span>{activeShopCameraFocus === 'full' ? 'Cận cảnh' : 'Toàn thân'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setShopDancePreview((v) => {
                    const next = !v;
                    if (next) setAllowDanceOverride(true);
                    return next;
                  })
                }
                className={`px-2 py-1 rounded-lg text-xs font-bold transition-colors ${
                  shopDancePreview
                    ? 'bg-[var(--fc-audition-primary)] text-white'
                    : 'bg-white/10 hover:bg-white/15 text-slate-200'
                }`}
              >
                {shopDancePreview ? 'Đứng yên' : 'Nhảy thử'}
              </button>
            </div>
          ) : (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center gap-1 rounded-full bg-[var(--fc-audition-bg)]/80 backdrop-blur-md border border-white/[0.09] px-2 py-1 max-w-[calc(100%-1.5rem)]">
              {(
                [
                  { id: 'groove', label: 'Groove' },
                  { id: 'great', label: 'Great' },
                  { id: 'perfect', label: 'Perfect' },
                  { id: 'fever', label: 'Fever' },
                  { id: 'miss', label: 'Miss' },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setLobbyPreviewState(btn.id)}
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold transition-colors ${
                    lobbyPreviewState === btn.id
                      ? 'bg-[var(--fc-audition-primary)] text-white'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          )}

          {appReduceMotion && !allowDanceOverride ? (
            <button
              type="button"
              data-audition-enable-dance="true"
              onClick={() => setAllowDanceOverride(true)}
              className="absolute bottom-14 left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-1.5 rounded-full bg-[var(--fc-audition-bg)]/85 hover:bg-[var(--fc-audition-surface-2)] backdrop-blur-md border border-[var(--fc-audition-perfect)]/50 px-3 py-1 text-xs font-bold text-[var(--fc-audition-perfect)] transition-colors whitespace-nowrap"
            >
              <span>Đang tắt nhảy (Giảm chuyển động) · Bấm để nhân vật nhảy</span>
            </button>
          ) : null}
        </div>

        {/* RIGHT 40%: COMPACT PLAY SETUP OR 4-TAB 3D DRESSING ROOM SHOP */}
        <div className="flex flex-col min-h-0 bg-[var(--fc-audition-surface)] border-t lg:border-t-0 lg:border-l border-white/[0.08]">
          {shopOpen ? (
            <div
              data-audition-shop-panel="true"
              className="flex flex-col flex-1 min-h-0"
            >
              <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 pt-3 pb-2 border-b border-white/[0.08]">
                <h3 className="text-sm font-black text-white flex items-center gap-1.5">
                  <ShoppingBag className="w-4 h-4 text-[var(--fc-audition-perfect)]" />
                  <span>Tủ đồ &amp; Cửa hàng</span>
                </h3>
                <button
                  type="button"
                  data-audition-shop-back="true"
                  onClick={handleCloseShop}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-extrabold text-white transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Quay lại sảnh chính</span>
                </button>
              </div>

              {/* 4 Category Tabs: Nhân vật / Trang phục / Phụ kiện / Hiệu ứng */}
              <div className="shrink-0 px-3 pt-2.5 space-y-2">
                <VocabStarsDailyBar state={shopState} theme="dark" compact />
                <div
                  data-audition-shop-tabs="true"
                  className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--fc-audition-bg)]/70 border border-white/[0.08] p-1"
                >
                  {(
                    [
                      { id: 'characters', label: 'Nhân vật' },
                      { id: 'outfits', label: 'Trang phục' },
                      { id: 'accessories', label: 'Phụ kiện' },
                      { id: 'effects', label: 'Hiệu ứng' },
                    ] as const
                  ).map((tab) => {
                    const activeTab = shopCategory === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => handleSwitchShopTab(tab.id)}
                        className={`py-1.5 px-1 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap ${
                          activeTab
                            ? 'bg-[var(--fc-audition-primary)] text-white'
                            : 'text-slate-300 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scrollable Visual 2-Column Preview Card Grid */}
              <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-2">
                {shopFeedback ? (
                  <div
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold border ${
                      shopFeedback.tone === 'ok'
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                        : 'bg-[var(--fc-audition-error)]/15 border-[var(--fc-audition-error)]/45 text-[var(--fc-audition-error-soft)]'
                    }`}
                  >
                    {shopFeedback.text}
                  </div>
                ) : null}

                {shopLockHint ? (
                  <div className="rounded-xl px-3 py-1.5 text-xs font-bold border bg-[var(--fc-audition-perfect)]/14 border-[var(--fc-audition-perfect)]/40 text-[var(--fc-audition-perfect-soft)]">
                    {shopLockHint}
                  </div>
                ) : null}

                <div className="grid grid-cols-2 gap-2">
                  {currentTabEntries.map((entry) => {
                    const isSelected = selectedShopEntry?.key === entry.key;
                    const canAfford = shopState.coinsBalance >= entry.priceCoins;
                    const rarityBorder =
                      entry.rarity === 'legendary'
                        ? 'from-[var(--fc-audition-primary)]/25 via-transparent to-[var(--fc-audition-perfect)]/15'
                        : entry.rarity === 'epic'
                          ? 'from-[var(--fc-audition-primary)]/20 via-transparent to-[var(--fc-audition-key)]/15'
                          : 'from-[var(--fc-audition-surface-2)] via-transparent to-[var(--fc-audition-primary)]/10';
                    return (
                      <button
                        key={entry.key}
                        type="button"
                        onClick={() => handleSelectShopEntry(entry)}
                        data-shop-card-selected={isSelected ? 'true' : 'false'}
                        className={`group text-left rounded-2xl border overflow-hidden transition-all flex flex-col ${
                          isSelected
                            ? 'border-[var(--fc-audition-primary)] ring-1 ring-[var(--fc-audition-primary)]/60 bg-[var(--fc-audition-primary)]/14'
                            : entry.equipped
                              ? 'border-emerald-400/50 bg-emerald-500/10 hover:border-emerald-300'
                              : 'border-white/[0.08] bg-[var(--fc-audition-surface-2)]/55 hover:border-white/25'
                        }`}
                      >
                        <div className={`relative h-32 sm:h-36 w-full overflow-hidden bg-[var(--fc-audition-bg)] bg-gradient-to-b ${rarityBorder}`}>
                          {entry.previewImageUrl ? (
                            <img
                              src={entry.previewImageUrl}
                              alt={entry.name}
                              loading="lazy"
                              className="w-full h-full object-contain object-center p-1 transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div
                              data-audition-avatar-monogram="true"
                              className="w-full h-full flex flex-col items-center justify-center gap-1.5 p-2 text-center"
                              style={{
                                background: `radial-gradient(circle at 50% 42%, ${entry.themeColor}38, transparent 70%)`,
                              }}
                            >
                              <div
                                className="w-14 h-14 rounded-2xl border-2 flex items-center justify-center text-2xl font-black text-white shadow-lg"
                                style={{
                                  borderColor: entry.themeColor,
                                  backgroundColor: `${entry.themeColor}24`,
                                }}
                              >
                                {entry.name.trim().charAt(0).toUpperCase() || '?'}
                              </div>
                              <span className="text-xs font-bold text-slate-200">
                                {entry.unlocked ? 'Bấm để xem 3D' : 'Mẫu 3D riêng'}
                              </span>
                            </div>
                          )}
                          {entry.avatarOption?.isTeacherAsset && entry.previewImageUrl ? (
                            <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-[var(--fc-audition-bg)]/85 border border-white/15 text-xs font-bold text-slate-200">
                              Xem 3D
                            </span>
                          ) : null}
                          <span
                            className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md text-xs font-black uppercase tracking-wide ${
                              entry.equipped
                                ? 'bg-emerald-400 text-[var(--fc-audition-bg)]'
                                : entry.owned
                                  ? entry.priceCoins === 0
                                    ? 'bg-[var(--fc-audition-key)]/90 text-[var(--fc-audition-bg)]'
                                    : 'bg-[var(--fc-audition-primary)] text-white'
                                  : entry.rarity === 'legendary'
                                    ? 'bg-[var(--fc-audition-perfect)] text-[var(--fc-audition-bg)]'
                                    : 'bg-[var(--fc-audition-bg)]/80 text-[var(--fc-audition-perfect)] border border-white/[0.10]'
                            }`}
                          >
                            {entry.equipped
                              ? 'Đang dùng'
                              : entry.owned
                                ? entry.priceCoins === 0
                                  ? 'Miễn phí'
                                  : 'Đã có'
                                : entry.rarity === 'legendary'
                                  ? 'VIP'
                                  : entry.slotLabel}
                          </span>
                        </div>
                        <div className="p-2 space-y-0.5">
                          <div className="text-xs font-extrabold text-white truncate">
                            {entry.name}
                          </div>
                          <div className="text-xs font-bold truncate audition-num">
                            {entry.equipped ? (
                              <span className="text-emerald-300 inline-flex items-center gap-0.5">
                                <Check className="w-3 h-3" /> Đang trang bị
                              </span>
                            ) : entry.owned ? (
                              <span className="text-slate-300">
                                {entry.priceCoins === 0 ? 'Sẵn sàng dùng' : 'Đã sở hữu'}
                              </span>
                            ) : (
                              <span className={canAfford ? 'text-[var(--fc-audition-perfect)]' : 'text-[var(--fc-audition-error)]'}>
                                {entry.priceCoins.toLocaleString('vi-VN')} ★
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Pinned Selected-Item Footer: THE ONLY Highlighted Buy / Equip CTA */}
              <div
                data-audition-selected-footer="true"
                className="shrink-0 border-t border-white/[0.08] bg-[var(--fc-audition-bg)]/90 p-3 space-y-2"
              >
                {selectedShopEntry ? (
                  <div className="flex items-center gap-2.5">
                    {selectedShopEntry.previewImageUrl ? (
                      <img
                        src={selectedShopEntry.previewImageUrl}
                        alt={selectedShopEntry.name}
                        className="w-12 h-12 rounded-xl object-contain bg-[var(--fc-audition-bg)] border border-white/[0.12] shrink-0"
                      />
                    ) : (
                      <div
                        className="w-12 h-12 rounded-xl border-2 flex items-center justify-center text-lg font-black text-white shrink-0"
                        style={{
                          borderColor: selectedShopEntry.themeColor,
                          backgroundColor: `${selectedShopEntry.themeColor}28`,
                        }}
                      >
                        {selectedShopEntry.name.trim().charAt(0).toUpperCase() || '?'}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-black text-white truncate">
                        {selectedShopEntry.name}
                      </div>
                      <div className="text-xs text-slate-300 truncate">
                        {selectedShopEntry.subtitle}
                      </div>
                    </div>
                    {previewShopItem && selectedShopEntry.shopItem?.id === previewShopItem.id && !selectedShopEntry.owned ? (
                      <button
                        type="button"
                        onClick={() => setShopPreviewItemId(null)}
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-200 shrink-0"
                      >
                        Bỏ thử
                      </button>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex items-center gap-2">
                  {selectedShopEntry ? (
                    !selectedShopEntry.owned && selectedShopEntry.shopItem ? (
                      (() => {
                        const targetItem = selectedShopEntry.shopItem;
                        const canAfford = shopState.coinsBalance >= targetItem.priceCoins;
                        const shortfall = Math.max(0, targetItem.priceCoins - shopState.coinsBalance);
                        const busy = shopBusyItemId === targetItem.id;
                        return (
                          <button
                            type="button"
                            data-audition-selected-buy="true"
                            disabled={!canAfford || busy}
                            onClick={() => void handleBuyShopItem(targetItem)}
                            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-black audition-num transition-all disabled:opacity-55 ${
                              canAfford
                                ? 'bg-[var(--fc-audition-perfect)] hover:bg-[var(--fc-audition-perfect-soft)] text-[var(--fc-audition-bg)]'
                                : 'bg-[var(--fc-audition-surface-2)] border border-white/[0.10] text-slate-300'
                            }`}
                          >
                            <Coins className="w-3.5 h-3.5" />
                            <span className="truncate">
                              {busy
                                ? 'Đang mua...'
                                : canAfford
                                  ? `Mua & Đeo · ${targetItem.priceCoins.toLocaleString('vi-VN')} ★`
                                  : `Cần thêm ${shortfall.toLocaleString('vi-VN')} ★ (${targetItem.priceCoins.toLocaleString('vi-VN')} ★)`}
                            </span>
                          </button>
                        );
                      })()
                    ) : !selectedShopEntry.unlocked ? (
                      <button
                        type="button"
                        data-audition-selected-buy="true"
                        disabled
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[var(--fc-audition-perfect)]/14 border border-[var(--fc-audition-perfect)]/35 text-xs font-bold text-[var(--fc-audition-perfect-soft)] opacity-85"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Khóa · Liên hệ Giáo viên</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-audition-selected-buy="true"
                        disabled={Boolean(
                          shopBusyItemId &&
                            (shopBusyItemId === selectedShopEntry.shopItem?.id ||
                              shopBusyItemId === selectedShopEntry.avatarOption?.key)
                        )}
                        onClick={() => {
                          setShopLockHint(null);
                          setShopPreviewItemId(null);
                          if (selectedShopEntry.avatarOption) {
                            if (selectedShopEntry.equipped) return;
                            void handleEquipAvatarOption(
                              selectedShopEntry.avatarOption,
                              selectedShopEntry.shopItem
                            );
                          } else if (selectedShopEntry.shopItem) {
                            void handleToggleEquipShopItem(selectedShopEntry.shopItem);
                          }
                        }}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-black transition-all disabled:opacity-65 ${
                          selectedShopEntry.equipped && selectedShopEntry.shopItem?.category !== 'accessory'
                            ? 'bg-emerald-400/18 border border-emerald-400/45 text-emerald-200'
                            : selectedShopEntry.equipped
                              ? 'bg-[var(--fc-audition-surface-2)] hover:bg-[var(--fc-audition-surface-hover)] text-white border border-white/[0.12]'
                              : 'bg-[var(--fc-audition-key)] hover:bg-[var(--fc-audition-key)] text-[var(--fc-audition-bg)]'
                        }`}
                      >
                        {shopBusyItemId &&
                        (shopBusyItemId === selectedShopEntry.shopItem?.id ||
                          shopBusyItemId === selectedShopEntry.avatarOption?.key)
                          ? 'Đang đổi...'
                          : selectedShopEntry.equipped && selectedShopEntry.shopItem?.category !== 'accessory'
                            ? 'Đang mặc ✓'
                            : selectedShopEntry.equipped
                              ? 'Tháo ra'
                              : selectedShopEntry.tab === 'characters'
                                ? 'Chọn nhân vật'
                                : selectedShopEntry.tab === 'outfits'
                                  ? 'Mặc bộ này'
                                  : 'Đeo ngay'}
                      </button>
                    )
                  ) : null}

                  <button
                    type="button"
                    data-audition-play-now="true"
                    disabled={musicLoadFraction !== null}
                    onClick={() => void handleStartGame()}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--fc-audition-primary)] hover:bg-[var(--fc-audition-primary-deep)] text-white text-xs font-black transition-colors shrink-0 disabled:opacity-70"
                  >
                    <Gamepad2 className="w-3.5 h-3.5" />
                    <span className="audition-num">
                      {musicLoadFraction !== null ? `${Math.round(musicLoadFraction * 100)}%` : 'CHƠI NGAY'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col flex-1 min-h-0">
              {/* Scrollable Song & Difficulty Area */}
              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
                {audioFallbackBanner}
                {/* 1. Song List */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                      Chọn bài hát
                    </span>
                    <span className="text-xs font-bold text-slate-400 audition-num">
                      {allTracks.length} bài
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {teacherTracks.map((t) => {
                      const selected = t.id === trackId;
                      const isPreviewing = previewingTrackId === t.id;
                      return (
                        <div
                          key={t.id}
                          className={`px-2.5 py-2 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                            selected
                              ? 'bg-[var(--fc-audition-primary)]/18 border-[var(--fc-audition-primary)]/70'
                              : 'bg-[var(--fc-audition-surface-2)]/55 border-white/[0.07] hover:bg-[var(--fc-audition-surface-2)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              hasExplicitTrackPrefRef.current = true;
                              setTrackId(t.id);
                            }}
                            className="text-left min-w-0 flex-1"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-extrabold text-white truncate">
                                {t.title}
                              </span>
                              <span className="px-1.5 py-0.5 rounded-full text-xs font-bold shrink-0 bg-[var(--fc-audition-primary)]/25 text-[var(--fc-audition-primary-soft)] border border-[var(--fc-audition-primary)]/35">
                                Nhạc lớp
                              </span>
                            </div>
                            <div className="text-xs text-slate-300 truncate audition-num">
                              {t.vibe} · {t.bpm} BPM
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleTrackPreview(t)}
                            aria-label={isPreviewing ? `Dừng nghe thử ${t.title}` : `Nghe thử ${t.title}`}
                            className={`p-1.5 rounded-lg shrink-0 transition-colors ${
                              isPreviewing
                                ? 'bg-[var(--fc-audition-primary)] text-white'
                                : 'bg-white/[0.08] hover:bg-white/[0.14] text-slate-200'
                            }`}
                          >
                            {isPreviewing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      );
                    })}

                    {AUDITION_TRACKS.map((t) => {
                      const selected = t.id === trackId;
                      const isPreviewing = previewingTrackId === t.id;
                      return (
                        <div
                          key={t.id}
                          className={`px-2.5 py-2 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                            selected
                              ? 'bg-[var(--fc-audition-primary)]/18 border-[var(--fc-audition-primary)]/70'
                              : 'bg-[var(--fc-audition-surface-2)]/55 border-white/[0.07] hover:bg-[var(--fc-audition-surface-2)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              hasExplicitTrackPrefRef.current = true;
                              setTrackId(t.id);
                            }}
                            className="text-left min-w-0 flex-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-white truncate">
                                {t.title}
                              </span>
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xs font-bold bg-[var(--fc-audition-bg)]/75 text-slate-200 border border-white/[0.08] shrink-0 audition-num">
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: t.accentHex }}
                                />
                                {t.bpm} BPM
                              </span>
                            </div>
                            <div className="text-xs text-slate-400 truncate">
                              {t.vibe} · {t.difficultyLabel}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleTrackPreview(t)}
                            aria-label={isPreviewing ? `Dừng nghe thử ${t.title}` : `Nghe thử ${t.title}`}
                            className={`p-1.5 rounded-lg shrink-0 transition-colors ${
                              isPreviewing
                                ? 'bg-[var(--fc-audition-primary)] text-white'
                                : 'bg-white/[0.08] hover:bg-white/[0.14] text-slate-200'
                            }`}
                          >
                            {isPreviewing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Compact Word Recall Mode */}
                <div className="space-y-1.5">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                    Độ khó nhớ từ
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPromptMode('full_visible')}
                      className={`p-2 rounded-xl border text-center transition-all ${
                        promptMode === 'full_visible'
                          ? 'bg-[var(--fc-audition-primary)]/22 border-[var(--fc-audition-primary)]/75 text-white'
                          : 'bg-[var(--fc-audition-surface-2)]/55 border-white/[0.07] text-slate-300 hover:bg-[var(--fc-audition-surface-2)]'
                      }`}
                    >
                      <div className="text-xs font-extrabold leading-tight">Nhìn chữ</div>
                      <div className="text-xs font-bold text-slate-300 mt-0.5 audition-num">×0.45 ★</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPromptMode('warmup_hint')}
                      className={`p-2 rounded-xl border text-center transition-all ${
                        promptMode === 'warmup_hint'
                          ? 'bg-[var(--fc-audition-primary)]/22 border-[var(--fc-audition-primary)]/75 text-white'
                          : 'bg-[var(--fc-audition-surface-2)]/55 border-white/[0.07] text-slate-300 hover:bg-[var(--fc-audition-surface-2)]'
                      }`}
                    >
                      <div className="text-xs font-extrabold leading-tight">Gợi ý ?</div>
                      <div className="text-xs font-bold text-slate-200 mt-0.5 audition-num">×1.0 ★</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPromptMode('battle_recall')}
                      className={`p-2 rounded-xl border text-center transition-all ${
                        promptMode === 'battle_recall'
                          ? 'bg-[var(--fc-audition-primary)]/22 border-[var(--fc-audition-primary)]/75 text-white'
                          : 'bg-[var(--fc-audition-surface-2)]/55 border-white/[0.07] text-slate-300 hover:bg-[var(--fc-audition-surface-2)]'
                      }`}
                    >
                      <div className="text-xs font-extrabold leading-tight">Ẩn chữ</div>
                      <div className="text-xs font-bold text-[var(--fc-audition-perfect)] mt-0.5 audition-num">×1.5 ★</div>
                    </button>
                  </div>
                </div>

                {/* 3. Speed & Opponent */}
                <div className="grid grid-cols-1 gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-300">Tốc độ</span>
                      <span className="font-bold text-[var(--fc-audition-perfect)] audition-num">
                        Điểm x{speedProfile.scoreMultiplier}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1 rounded-xl bg-[var(--fc-audition-bg)]/70 border border-white/[0.08] p-0.5">
                      {(['ultra_slow', 'relaxed', 'normal', 'fast', 'crazy'] as const).map((pid) => {
                        const prof = AUDITION_SPEED_PROFILES[pid];
                        const active = paceMode === pid;
                        return (
                          <button
                            key={pid}
                            type="button"
                            data-audition-pace-option={pid}
                            aria-pressed={active}
                            onClick={() => setPaceMode(pid)}
                            className={`py-1.5 px-1 rounded-lg text-xs font-extrabold transition-all whitespace-nowrap ${
                              active
                                ? 'bg-[var(--fc-audition-primary)] text-white'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {prof.label.split(' · ')[0]}
                          </button>
                        );
                      })}
                    </div>
                    <div className="text-xs text-slate-300 truncate">
                      {speedProfile.orbHint}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <span className="text-xs font-bold text-slate-300 flex items-center gap-1">
                      <Swords className="w-3 h-3" style={{ color: AUDITION_DANCER_IDENTITY.rival.hex }} />
                      <span>Đối thủ</span>
                    </span>
                    <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--fc-audition-bg)]/70 border border-white/[0.08] p-0.5">
                      {(
                        [
                          { id: 'solo', label: 'Solo' },
                          { id: 'rival_rookie', label: 'Minji' },
                          { id: 'rival_dancer', label: 'Kai' },
                          { id: 'rival_idol', label: 'Sora' },
                        ] as const
                      ).map((bm) => (
                        <button
                          key={bm.id}
                          type="button"
                          aria-pressed={battleMode === bm.id}
                          data-audition-rival-option={bm.id}
                          onClick={() => setBattleMode(bm.id)}
                          className={`py-1.5 rounded-lg text-xs font-extrabold transition-all border ${
                            battleMode === bm.id
                              ? bm.id === 'solo'
                                ? 'bg-[var(--fc-audition-primary)] border-[var(--fc-audition-primary)] text-white'
                                : 'bg-[var(--fc-audition-rival)]/22 border-[var(--fc-audition-rival)]/60 text-[var(--fc-audition-error-soft)]'
                              : 'border-transparent text-slate-300 hover:text-white'
                          }`}
                        >
                          {bm.label}
                        </button>
                      ))}
                    </div>
                    <div
                      data-audition-rival-summary="true"
                      className="flex items-center gap-1.5 text-xs text-slate-300 pt-0.5 truncate"
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            rivalAvatar?.themeColor ?? AUDITION_THEME.primary,
                        }}
                      />
                      <span className="truncate">
                        {rivalProfile
                          ? `${rivalProfile.name} · ${rivalProfile.title}`
                          : 'Tự luyện một mình · Không có đối thủ'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* PINNED ABOVE-THE-FOLD PLAY NOW FOOTER */}
              <div className="shrink-0 border-t border-white/[0.08] p-3.5 bg-[var(--fc-audition-bg)]/85 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-300 audition-num">
                  <span className="truncate text-white font-sans">{track.title}</span>
                  <span className="shrink-0 inline-flex items-center gap-1 text-slate-300">
                    <Clock className="w-3 h-3" />
                    ~{formatAuditionDurationClock(lobbySongPlan.activeDurationSec)} · {weakReadyCount}/{poolCards.length} từ cần ôn
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-audition-play-now="true"
                    disabled={musicLoadFraction !== null}
                    onClick={() => void handleStartGame()}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[var(--fc-audition-primary)] hover:bg-[var(--fc-audition-primary-deep)] text-white text-sm font-black tracking-wide transition-colors disabled:opacity-70 disabled:cursor-wait"
                  >
                    <Gamepad2 className="w-4 h-4" />
                    <span>
                      {musicLoadFraction !== null
                        ? `Đang tải nhạc ${Math.round(musicLoadFraction * 100)}%...`
                        : 'CHƠI NGAY'}
                    </span>
                  </button>

                  {!isFullscreen ? (
                    <button
                      type="button"
                      disabled={musicLoadFraction !== null}
                      onClick={() => {
                        enterFullscreen();
                        void handleStartGame();
                      }}
                      title="Chơi Toàn màn hình"
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-2xl bg-[var(--fc-audition-surface-2)] hover:bg-[var(--fc-audition-surface-hover)] border border-white/[0.10] text-slate-100 text-xs font-extrabold transition-colors disabled:opacity-50 shrink-0"
                    >
                      <Maximize2 className="w-4 h-4" />
                      <span className="hidden sm:inline">Toàn màn</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* LOBBY SETTINGS MODAL (Audio, Bluetooth Offset, Graphics Quality & Vocab Pool) */}
        {lobbySettingsOpen ? (
          <div
            data-audition-lobby-settings="true"
            onClick={() => setLobbySettingsOpen(false)}
            className="absolute inset-0 z-30 flex items-center justify-center bg-[var(--fc-audition-bg)]/80 backdrop-blur-sm p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="audition-panel w-full max-w-md sm:p-5 shadow-2xl space-y-3.5 max-h-[90%] overflow-y-auto"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="audition-section-title flex items-center gap-2">
                  <Settings className="w-4 h-4 text-[var(--fc-audition-primary)]" />
                  <span>Cài đặt</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setLobbySettingsOpen(false)}
                  aria-label="Đóng cài đặt"
                  className="audition-btn audition-btn--secondary min-h-11 min-w-11 p-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Graphics Quality */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-[var(--fc-audition-primary)]" />
                  <span>Chất lượng đồ họa</span>
                </label>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--fc-audition-bg)]/70 border border-white/[0.08] p-1">
                  {QUALITY_OPTIONS.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setGraphicsQuality(q.id)}
                      title={q.hint}
                      className={`py-1.5 rounded-lg text-xs font-bold transition-colors ${
                        graphicsQuality === q.id
                          ? 'bg-[var(--fc-audition-primary)] text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Volume Sliders */}
              <div className="space-y-2.5 border-t border-white/[0.08] pt-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                    <Volume2 className="w-3.5 h-3.5 text-[var(--fc-audition-key)]" />
                    <span>Giọng đọc từ: <span className="audition-num">{Math.round(ttsVolume * 100)}%</span></span>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTtsVolume((v) => (v > 0.01 ? 0 : 0.35))}
                      className={`px-2 py-0.5 rounded-md text-xs font-bold border ${
                        ttsVolume > 0.01
                          ? 'bg-[var(--fc-audition-primary)]/22 border-[var(--fc-audition-primary)]/50 text-[var(--fc-audition-primary-soft)]'
                          : 'bg-white/5 border-white/[0.10] text-slate-400'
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
                      className="w-24 accent-[var(--fc-audition-primary)]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                    <Music2 className="w-3.5 h-3.5 text-[var(--fc-audition-primary)]" />
                    <span>Nhạc nền: <span className="audition-num">{Math.round(musicVolume * 100)}%</span></span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(musicVolume * 100)}
                    onChange={(e) => setMusicVolume(Number(e.target.value) / 100)}
                    aria-label="Chỉnh âm lượng nhạc nền"
                    className="w-36 accent-[var(--fc-audition-primary)]"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                    <Zap className="w-3.5 h-3.5 text-[var(--fc-audition-perfect)]" />
                    <span>Hiệu ứng: <span className="audition-num">{Math.round(sfxVolume * 100)}%</span></span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(sfxVolume * 100)}
                    onChange={(e) => setSfxVolume(Number(e.target.value) / 100)}
                    aria-label="Chỉnh âm lượng hiệu ứng"
                    className="w-36 accent-[var(--fc-audition-primary)]"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-slate-300" />
                    <span>Bù trễ Bluetooth: <span className="audition-num">{offsetMs >= 0 ? `+${offsetMs}` : offsetMs} ms</span></span>
                  </span>
                  <input
                    type="range"
                    min={-200}
                    max={200}
                    step={20}
                    value={offsetMs}
                    onChange={(e) => setOffsetMs(Number(e.target.value))}
                    aria-label="Chỉnh độ trễ âm thanh Bluetooth"
                    className="w-32 accent-[var(--fc-audition-primary)]"
                  />
                </div>
              </div>

              {/* Optional Vocab Source Mode */}
              {onChangeSourceMode && sourceMode ? (
                <div className="space-y-1.5 border-t border-white/[0.08] pt-3">
                  <span className="text-xs font-bold text-slate-300">Nguồn từ vựng</span>
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--fc-audition-bg)]/70 border border-white/[0.08] p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => onChangeSourceMode('due_or_weak')}
                      className={`py-1.5 rounded-lg font-bold transition-colors ${
                        sourceMode === 'due_or_weak'
                          ? 'bg-[var(--fc-audition-primary)] text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Từ cần ôn {typeof dueOrWeakCount === 'number' ? `(${dueOrWeakCount})` : ''}
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeSourceMode('all')}
                      className={`py-1.5 rounded-lg font-bold transition-colors ${
                        sourceMode === 'all'
                          ? 'bg-[var(--fc-audition-primary)] text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Tất cả từ đã học
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Progressive Word Ramp & Reduced Motion */}
              <div className="border-t border-[var(--fc-audition-border)] pt-3 space-y-2">
                <button
                  type="button"
                  data-testid="audition-lobby-reduce-motion-toggle"
                  aria-pressed={appReduceMotion}
                  onClick={handleToggleReduceMotion}
                  className={`audition-btn w-full justify-between ${
                    appReduceMotion ? 'audition-btn--accent' : 'audition-btn--secondary'
                  }`}
                >
                  <span>Giảm chuyển động (giữ tín hiệu nhịp)</span>
                  <span className="text-xs font-bold">{appReduceMotion ? 'BẬT' : 'TẮT'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setProgressiveEnabled((v) => !v)}
                  className={`audition-btn w-full justify-start text-left text-xs whitespace-normal py-2 ${
                    progressiveEnabled ? 'audition-btn--accent' : 'audition-btn--secondary'
                  }`}
                >
                  {progressiveEnabled
                    ? '⚡ Tăng dần: 1 chữ → cụm (tiền tố · gốc từ · hậu tố) → Full từ (BẬT)'
                    : 'Gõ cả từ ngay từ lượt 1 (Nhấn để bật tăng dần)'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setLobbySettingsOpen(false)}
                className="audition-btn audition-btn--primary w-full"
              >
                Xong
              </button>
            </div>
          </div>
        ) : null}
      </div>
      ) : null}
    </div>
  );
};
