import type { AuditionRound } from './useAuditionRound';
import type { AuditionPreferences } from './useAuditionPreferences';
import React, { useCallback } from 'react';
import { dataService } from '../../../../services/dataService';
import type { VocabGameSessionRecord } from '../../../../types';
import { type AuditionGrade, type AuditionTrackSpec } from '../../../../utils/vocabAuditionEngine';
import { buildAuditionPostDanceReport } from '../../../../utils/auditionSmartDirector';
import { type StudentAuditionShopState } from '../../../../utils/auditionShopCatalog';

interface Options {
  round: AuditionRound;
  prefs: AuditionPreferences;
  track: AuditionTrackSpec;
  rivalProfile: { name: string; title: string; perfectProb: number; greatProb: number; coolProb: number; } | null;
  bestScore: number | null | undefined;
  setPhase: React.Dispatch<React.SetStateAction<"summary" | "setup" | "playing">>;
  pin: string | undefined;
  setShopState: React.Dispatch<React.SetStateAction<StudentAuditionShopState>>;
  onAuditionSessionSaved: ((session: VocabGameSessionRecord) => void) | undefined;
  onCompleteSession: (result: { score: number; durationSeconds: number; accuracy: number; missedWords: string[]; }) => void;
}

export function useAuditionResults({ round, prefs, track, rivalProfile, bestScore, setPhase, pin, setShopState,
  onAuditionSessionSaved, onCompleteSession }: Options) {
  const { auditionHistory, setAuditionHistory } = prefs;
  const { turnAdvanceTimerRef, outroTimerRef, isOutroRef, setIsOutro, setPaused, setExitConfirmOpen,
    audioEngineRef, sessionStartMsRef, attemptLogsRef, stateRef, setSummaryDurationSec,
    setSummaryCompleted, setSummaryNewBest, setLastMatchCoinsAwarded, setLastMatchStreakBonus,
    setLastMatchStarReason, setPostDanceReport } = round;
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

  return { finishGame };
}
