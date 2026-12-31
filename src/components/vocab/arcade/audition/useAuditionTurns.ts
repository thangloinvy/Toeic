import type { AuditionRound } from './useAuditionRound';
import type { AuditionPreferences } from './useAuditionPreferences';
import { useCallback, useRef } from 'react';
import {
  AUDITION_SWEET_SPOT,
  checkAuditionTurnInput,
  classifyAuditionFailureReason,
  gradeAuditionTiming,
  simulateRivalBotTurn,
  type AuditionGrade,
  type AuditionTrackSpec,
} from '../../../../utils/vocabAuditionEngine';
import { computeAuditionTimingOffsetMs, pickNextAuditionTurn, recordAuditionTurnOutcome } from '../../../../utils/auditionSmartDirector';
import { type AuditionChunkKind } from '../../../../utils/auditionWordChunks';

interface Options {
  round: AuditionRound;
  prefs: AuditionPreferences;
  finishGame: (finalScore: number, _finalGradeCounts: Record<AuditionGrade, number>, finalMissedWords: string[], finalMaxCombo: number, finalMaxPerfectChain: number, isCompleted: boolean) => void;
  track: AuditionTrackSpec;
  soundEnabled: boolean;
  speakVocabWord: (word: string) => void;
}

export function useAuditionTurns({ round, prefs, finishGame, track, soundEnabled, speakVocabWord }: Options) {
  const { ttsVolume } = prefs;
  const { isOutroRef, stateRef, turnResolvedRef, setIsOutro, setPlayerDanceState, setRivalDanceState,
    setHitBurstNonce, audioEngineRef, outroTimerRef, directorRef, wrongFlashTimerRef,
    wrongHintTimerRef, turnStartBeatRef, beatProgressRef, orbInHitZoneRef,
    wasTypedExactMatchRef, turnWrongKeysRef, setActiveCard, setActiveTurnPlan, setActiveBudget,
    setTurnNumber, setTypedInput, setWrongFlashOrderIdx, setWrongKeyFeedback, setOrbInHitZone,
    setLastCallout, inputRef, isIntroRef, typedInput, attemptLogsRef, setScore, setCombo,
    setMaxCombo, setPerfectChain, setMaxPerfectChain, setGradeCounts, setMissedWords,
    setRivalScore, turnAdvanceTimerRef } = round;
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

  return { resolveTurnRef, resolveTurn };
}
