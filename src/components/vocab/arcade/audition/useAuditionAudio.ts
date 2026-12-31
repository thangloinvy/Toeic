import type { AuditionRound } from './useAuditionRound';
import type { AuditionPreferences } from './useAuditionPreferences';
import { useCallback, useEffect } from 'react';
import { type AuditionTrackSpec } from '../../../../utils/vocabAuditionEngine';
import { AUDITION_DUCK_LEVEL } from '../../../../utils/auditionMusicMath';
import {
  arePronunciationClipsEnabled,
  disablePronunciationClipsForSession,
  normalizePronunciationWord,
} from '../../../../utils/wordPronunciation';
import { speakEnglishWord } from '../../../../utils/vocabStudy';

interface Options {
  round: AuditionRound;
  prefs: AuditionPreferences;
  phase: "summary" | "setup" | "playing";
  track: AuditionTrackSpec;
}

export function useAuditionAudio({ round, prefs, phase, track }: Options) {
  const { musicMuted, offsetMs, musicVolume, sfxVolume, ttsVolume, setLobbyDecodedDurationSec } = prefs;
  const { audioEngineRef, wrongFlashTimerRef, wrongHintTimerRef, introGoTimerRef, turnAdvanceTimerRef,
    outroTimerRef, pronUrlMapRef } = round;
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

  return { speakVocabWord };
}
