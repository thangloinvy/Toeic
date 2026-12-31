import type { AuditionRound } from './useAuditionRound';
import React, { useCallback } from 'react';
import { type AuditionGrade } from '../../../../utils/vocabAuditionEngine';

interface Options {
  round: AuditionRound;
  setLobbySettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  exitFullscreen: () => void;
  setPhase: React.Dispatch<React.SetStateAction<"summary" | "setup" | "playing">>;
  finishGame: (finalScore: number, _finalGradeCounts: Record<AuditionGrade, number>, finalMissedWords: string[], finalMaxCombo: number, finalMaxPerfectChain: number, isCompleted: boolean) => void;
  onBackToArcade: () => void;
}

export function useAuditionPause({ round, setLobbySettingsOpen, exitFullscreen, setPhase, finishGame, onBackToArcade }: Options) {
  const { isIntroRef, audioEngineRef, turnStartBeatRef, lastIntroCountdownRef, setIntroState,
    introGoTimerRef, setIntroGoFlash, inputRef, setPaused, setPauseElapsedSec, isOutroRef,
    paused, turnAdvanceTimerRef, outroTimerRef, setIsOutro, setExitConfirmOpen,
    setSettingsPopoverOpen, setWrongKeyFeedback, orbInHitZoneRef, setOrbInHitZone, pausedRef,
    attemptLogsRef, stateRef } = round;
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

  return { handleExitGame, handleTogglePause, handleRequestExitMidSong, handleSkipIntro,
    handleResumeFromPause, handleCancelMidSongExit, handleConfirmMidSongExit };
}
