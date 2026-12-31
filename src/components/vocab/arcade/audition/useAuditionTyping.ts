import type { AuditionRound } from './useAuditionRound';
import React, { useCallback, useEffect } from 'react';
import type { VocabCardRecord } from '../../../../types';
import { applyAuditionKeystroke, type AuditionTurnPlan } from '../../../../utils/vocabAuditionEngine';

interface Options {
  round: AuditionRound;
  currentCard: VocabCardRecord | null;
  currentTurnPlan: AuditionTurnPlan;
  soundEnabled: boolean;
  lobbySettingsOpen: boolean;
  setLobbySettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  phase: "summary" | "setup" | "playing";
  resolveTurnRef: React.RefObject<(reason: "space" | "timeout") => void>;
}

export function useAuditionTyping({ round, currentCard, currentTurnPlan, soundEnabled, lobbySettingsOpen, setLobbySettingsOpen,
  phase, resolveTurnRef }: Options) {
  const { turnResolvedRef, isIntroRef, isOutroRef, turnWrongKeysRef, setTypedInput,
    setWrongKeyFeedback, wrongHintTimerRef, setWrongFlashOrderIdx, wrongFlashTimerRef,
    audioEngineRef, settingsPopoverOpen, settingsPopoverRef, setSettingsPopoverOpen, inputRef,
    paused, typedInput } = round;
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

  return { processAuditionSequence };
}
