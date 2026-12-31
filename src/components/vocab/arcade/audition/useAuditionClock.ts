import type { AuditionRound } from './useAuditionRound';
import React, { useEffect } from 'react';
import type { VocabCardRecord } from '../../../../types';
import { AUDITION_SWEET_SPOT, computeAuditionIntroState, type TurnBeatBudget } from '../../../../utils/vocabAuditionEngine';
import type { AuditionSpeedProfile } from '../../../../utils/vocabAuditionEngine';

interface Options {
  round: AuditionRound;
  phase: "summary" | "setup" | "playing";
  currentCard: VocabCardRecord | null;
  speedProfile: AuditionSpeedProfile;
  currentBudget: TurnBeatBudget;
  resolveTurnRef: React.RefObject<(reason: "space" | "timeout") => void>;
}

export function useAuditionClock({ round, phase, currentCard, speedProfile, currentBudget, resolveTurnRef }: Options) {
  const { paused, exitConfirmOpen, setPauseElapsedSec, pausedRef, audioEngineRef, songClockSyncAtRef,
    setSongClock, isIntroRef, turnStartBeatRef, beatProgressRef, orbInHitZoneRef,
    setOrbInHitZone, orbRef, orbFillRef, lastIntroCountdownRef, setIntroState, introGoTimerRef,
    setIntroGoFlash, inputRef, beatCountBadgeRef, turnResolvedRef, isOutroRef } = round;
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
}
