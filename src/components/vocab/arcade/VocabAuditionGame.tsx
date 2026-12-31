import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock, RotateCw, VolumeX } from 'lucide-react';
import type {
  AuditionAvatarAssetRecord,
  AuditionDanceClipRecord,
  VocabCardRecord,
  VocabGameSessionRecord,
} from '../../../types';
import {
  AUDITION_RIVAL_PROFILES,
  AUDITION_SPEED_PROFILES,
  AUDITION_SWEET_SPOT,
  AUDITION_TRACKS,
  buildAuditionCharSlots,
  buildTeacherAuditionTrackSpec,
  checkAuditionTurnInput,
  computeAuditionTurnPromptState,
  type AuditionAudioHealthStatus,
  type AuditionCharSlot,
  type AuditionDanceState,
  type AuditionGraphicsQuality,
  type AuditionTrackSpec,
} from '../../../utils/vocabAuditionEngine';
import {
  AUDITION_FINISH_MOVE_RATIO,
  computeAuditionWordWeakness,
  computeEffectiveSongDurationSec,
  formatAuditionDurationClock,
} from '../../../utils/auditionSmartDirector';
import { computeAuditionDuelGauge } from '../../../utils/auditionChoreographyDirector';
import {
  createEmptyVocabStarWalletState,
  type AuditionShopCameraFocus,
  type AuditionShopTab,
  type StudentAuditionShopState,
} from '../../../utils/auditionShopCatalog';
import { maskKeywordInSentence } from '../../../utils/vocabStudy';
import {
  loadStudentDisplayPrefs,
  saveStudentDisplayPrefs,
  shouldReduceMotion,
  subscribeStudentDisplayPrefs,
} from '../../../utils/studentDisplayPrefs';
import { Audition3DStage } from './Audition3DStage';
import { AuditionPostDanceReport } from './AuditionPostDanceReport';
import { useAuditionPreferences } from './audition/useAuditionPreferences';
import { useAuditionAssets } from './audition/useAuditionAssets';
import { useAuditionShop } from './audition/useAuditionShop';
import { useAuditionAudio } from './audition/useAuditionAudio';
import { useAuditionFullscreen } from './audition/useAuditionFullscreen';
import { useAuditionResults } from './audition/useAuditionResults';
import { useAuditionTurns } from './audition/useAuditionTurns';
import { useAuditionTyping } from './audition/useAuditionTyping';
import { useAuditionClock } from './audition/useAuditionClock';
import { useAuditionPlayback } from './audition/useAuditionPlayback';
import { useAuditionPause } from './audition/useAuditionPause';
import { AuditionPlayHeader } from './audition/AuditionPlayHeader';
import { AuditionLearningDeck } from './audition/AuditionLearningDeck';
import { AuditionLobbyStage } from './audition/AuditionLobbyStage';
import { AuditionShopPanel } from './audition/AuditionShopPanel';
import { AuditionSongSetup } from './audition/AuditionSongSetup';
import { AuditionLobbySettings } from './audition/AuditionLobbySettings';
import { useAuditionRound } from './audition/useAuditionRound';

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
  const prefs = useAuditionPreferences({ pin });
  const { battleMode, paceMode, promptMode, progressiveEnabled, sessionSeed, setTrackId,
    hasExplicitTrackPrefRef, teacherSongs, trackId, liveTrackBpm, lobbyDecodedDurationSec,
    auditionHistory, musicMuted, offsetMs, musicVolume, sfxVolume, ttsVolume, isFullscreen,
    previewingTrackId, graphicsQuality, setGraphicsQuality, setMusicMuted, setMusicVolume,
    setSfxVolume, setTtsVolume, musicLoadFraction, setPromptMode, setPaceMode, setBattleMode,
    setOffsetMs, setProgressiveEnabled } = prefs;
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

  const round = useAuditionRound({ phase, battleMode, paceMode, promptMode, progressiveEnabled, sessionSeed });
  const { activeCard, activeTurnPlan, activeBudget, typedInput, wasTypedExactMatchRef,
    turnResolvedRef, audioEngineRef, wrongFlashOrderIdx, combo, gameContainerRef, isOutroRef,
    attemptLogsRef, setTypedInput, inputRef, isIntroRef, settingsPopoverOpen,
    settingsPopoverRef, setSettingsPopoverOpen, paused, exitConfirmOpen, orbRef, orbFillRef,
    beatCountBadgeRef, postDanceReport, summaryDurationSec, score, rivalScore, maxCombo,
    maxPerfectChain, summaryCompleted, summaryNewBest, lastMatchCoinsAwarded,
    lastMatchStreakBonus, lastMatchStarReason, stageHostRef, lobbySlot, playSlot, setStageReady,
    orbInHitZone, playerDanceState, rivalDanceState, songClock, turnNumber, introState, isOutro,
    hitBurstNonce, lastCallout, stageReady, setPlaySlot, introGoFlash, wrongKeyFeedback,
    setInputFocused, isComposingRef, inputFocused, pauseElapsedSec, setLobbySlot } = round;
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

  useAuditionAssets({ prefs, pin, setTeacherAvatars, setTeacherDanceClips, setShopState });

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

  const { activePlayerAvatarUrl, activePlayerOutfitTint, activePlayerAccessories, activeRivalAvatarUrl,
    rivalAvatar, activeShopCameraFocus, handleShopOrbitDelta, handleCloseShop, allShopEntries,
    activePlayerAvatar, selectedShopEntry, handleSwitchShopTab, currentTabEntries,
    handleSelectShopEntry, previewShopItem, handleBuyShopItem, handleEquipAvatarOption,
    handleToggleEquipShopItem } = useAuditionShop({ prefs, teacherAvatars, shopState, avatarSnapshots, phase, shopPreviewItemId, shopCategory,
    selectedShopEntryKey, shopCameraFocusOverride, setSelectedShopEntryKey,
    setShopCameraFocusOverride, setShopOrbitYaw, setShopZoomFactor, setShopFeedback,
    setShopLockHint, setShopPreviewItemId, setShopCategory, setShopOpen, setShopDancePreview,
    shopOpen, rivalProfile, shopBusyItemId, setShopBusyItemId, pin, setShopState });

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

  const { speakVocabWord } = useAuditionAudio({ round, prefs, phase, track });

  const { exitFullscreen, toggleFullscreen, enterFullscreen } = useAuditionFullscreen({ round, prefs, phase });

  const { finishGame } = useAuditionResults({ round, prefs, track, rivalProfile, bestScore, setPhase, pin, setShopState,
    onAuditionSessionSaved, onCompleteSession });

  const { resolveTurnRef, resolveTurn } = useAuditionTurns({ round, prefs, finishGame, track, soundEnabled, speakVocabWord });

  const { processAuditionSequence } = useAuditionTyping({ round, currentCard, currentTurnPlan, soundEnabled, lobbySettingsOpen, setLobbySettingsOpen,
    phase, resolveTurnRef });

  useAuditionClock({ round, phase, currentCard, speedProfile, currentBudget, resolveTurnRef });

  const { handleStartGame, handleToggleTrackPreview } = useAuditionPlayback({ round, prefs, poolCards, track, setLobbySettingsOpen, setShopOpen, setShopPreviewItemId,
    setPhase });

  const { handleExitGame, handleTogglePause, handleRequestExitMidSong, handleSkipIntro,
    handleResumeFromPause, handleCancelMidSongExit, handleConfirmMidSongExit } = useAuditionPause({ round, setLobbySettingsOpen, exitFullscreen, setPhase, finishGame, onBackToArcade });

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
              <AuditionPlayHeader {...{
                setPlaySlot, settingsPopoverOpen, inputRef, rivalProfile, duelGauge, studentName,
                score, isFever, combo, isFinalWindow, rivalScore, turnNumber, songClock,
                settingsPopoverRef, setSettingsPopoverOpen, QUALITY_OPTIONS, setGraphicsQuality,
                graphicsQuality, appReduceMotion, handleToggleReduceMotion, setMusicMuted,
                musicMuted, musicVolume, setMusicVolume, sfxVolume, setSfxVolume, ttsVolume,
                setTtsVolume, isOutro, handleTogglePause, paused, toggleFullscreen, isFullscreen,
                handleRequestExitMidSong }} />

              {/* ROW 2 (38%): DEDICATED LEARNING & RHYTHM DECK (Zero character occlusion, zero scroll) */}
              <AuditionLearningDeck {...{
                settingsPopoverOpen, inputRef, audioFallbackBanner, introState, handleSkipIntro,
                introGoFlash, isOutro, lastCallout, turnPromptState, wrongKeyFeedback,
                currentTurnPlan, stageBpm, turnNumber, currentBudget, beatCountBadgeRef, currentCard,
                contextSentence, charSlots, renderKeycap, goldenZoneStartPct, goldenZoneWidthPct,
                orbFillRef, orbRef, paused, resolveTurn, typedInput, setInputFocused, isComposingRef,
                isIntroRef, processAuditionSequence, setTypedInput, isOutroRef, inputFocused }} />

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
        <AuditionLobbyStage {...{
          shopOpen, setLobbySlot, handleCloseShop, shopState, bestScore, setShopOpen,
          setShopFeedback, setShopLockHint, setShopOrbitYaw, setShopZoomFactor,
          setShopCameraFocusOverride, setShopDancePreview, allShopEntries, shopCategory,
          setSelectedShopEntryKey, setShopPreviewItemId, setShopCategory, activePlayerAvatar,
          setLobbySettingsOpen, toggleFullscreen, isFullscreen, handleExitGame,
          activeShopCameraFocus, handleShopOrbitDelta, selectedShopEntry, setAllowDanceOverride,
          shopDancePreview, setLobbyPreviewState, lobbyPreviewState, appReduceMotion,
          allowDanceOverride }} />

        {/* RIGHT 40%: COMPACT PLAY SETUP OR 4-TAB 3D DRESSING ROOM SHOP */}
        <div className="flex flex-col min-h-0 bg-[var(--fc-audition-surface)] border-t lg:border-t-0 lg:border-l border-white/[0.08]">
          {shopOpen ? (
            <AuditionShopPanel {...{
              handleCloseShop, shopState, shopCategory, handleSwitchShopTab, shopFeedback,
              shopLockHint, currentTabEntries, selectedShopEntry, handleSelectShopEntry,
              previewShopItem, setShopPreviewItemId, shopBusyItemId, handleBuyShopItem,
              setShopLockHint, handleEquipAvatarOption, handleToggleEquipShopItem, musicLoadFraction,
              handleStartGame }} />
          ) : (
            <AuditionSongSetup {...{
              audioFallbackBanner, allTracks, teacherTracks, trackId, previewingTrackId,
              hasExplicitTrackPrefRef, setTrackId, handleToggleTrackPreview, setPromptMode,
              promptMode, speedProfile, paceMode, setPaceMode, battleMode, setBattleMode,
              rivalAvatar, rivalProfile, track, lobbySongPlan, weakReadyCount, poolCards,
              musicLoadFraction, handleStartGame, isFullscreen, enterFullscreen }} />
          )}
        </div>

        {/* LOBBY SETTINGS MODAL (Audio, Bluetooth Offset, Graphics Quality & Vocab Pool) */}
        <AuditionLobbySettings {...{
          lobbySettingsOpen, setLobbySettingsOpen, QUALITY_OPTIONS, setGraphicsQuality,
          graphicsQuality, ttsVolume, setTtsVolume, musicVolume, setMusicVolume, sfxVolume,
          setSfxVolume, offsetMs, setOffsetMs, onChangeSourceMode, sourceMode, dueOrWeakCount,
          appReduceMotion, handleToggleReduceMotion, setProgressiveEnabled, progressiveEnabled }} />
      </div>
      ) : null}
    </div>
  );
};
