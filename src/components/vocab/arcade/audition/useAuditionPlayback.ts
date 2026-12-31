import type { AuditionRound } from './useAuditionRound';
import type { AuditionPreferences } from './useAuditionPreferences';
import React, { useCallback } from 'react';
import type { VocabCardRecord } from '../../../../types';
import { AUDITION_INTRO_BEATS, type AuditionTrackSpec } from '../../../../utils/vocabAuditionEngine';
import { createAuditionDirectorState, pickNextAuditionTurn } from '../../../../utils/auditionSmartDirector';
import { disablePronunciationClipsForSession, prefetchPronunciationClipUrls } from '../../../../utils/wordPronunciation';

interface Options {
  round: AuditionRound;
  prefs: AuditionPreferences;
  poolCards: VocabCardRecord[];
  track: AuditionTrackSpec;
  setLobbySettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShopOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShopPreviewItemId: React.Dispatch<React.SetStateAction<string | null>>;
  setPhase: React.Dispatch<React.SetStateAction<"summary" | "setup" | "playing">>;
}

export function useAuditionPlayback({ round, prefs, poolCards, track, setLobbySettingsOpen, setShopOpen, setShopPreviewItemId,
  setPhase }: Options) {
  const { previewingTrackId, setPreviewingTrackId, setTrackId, paceMode, offsetMs, musicMuted,
    setMusicLoadFraction, auditionHistory, setLiveTrackBpm, promptMode, progressiveEnabled,
    setSessionSeed } = prefs;
  const { audioEngineRef, isStartingRef, pronUrlMapRef, directorRef, turnWrongKeysRef, attemptLogsRef,
    turnAdvanceTimerRef, outroTimerRef, setActiveCard, setActiveTurnPlan, setActiveBudget,
    setTurnNumber, setSongClock, setTypedInput, setWrongFlashOrderIdx, setWrongKeyFeedback,
    orbInHitZoneRef, setOrbInHitZone, setScore, setRivalScore, setCombo, setMaxCombo,
    setPerfectChain, setMaxPerfectChain, setPlayerDanceState, setRivalDanceState,
    setLastCallout, setPostDanceReport, setSummaryCompleted, setSummaryNewBest, setGradeCounts,
    setMissedWords, setPaused, setPauseElapsedSec, setExitConfirmOpen, setIsOutro, isOutroRef,
    turnResolvedRef, beatProgressRef, turnStartBeatRef, isIntroRef, lastIntroCountdownRef,
    introGoTimerRef, setIntroGoFlash, setIntroState, wasTypedExactMatchRef, sessionStartMsRef,
    songClockSyncAtRef, setSettingsPopoverOpen, inputRef } = round;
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

  return { handleStartGame, handleToggleTrackPreview };
}
