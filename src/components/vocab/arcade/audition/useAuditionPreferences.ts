import { useEffect, useRef, useState } from 'react';
import type { AuditionSongRecord, StudentAuditionHistoryPayload } from '../../../../types';
import {
  type AuditionBattleMode,
  type AuditionGraphicsQuality,
  type AuditionPaceMode,
  type AuditionPromptMode,
  type AuditionTrackId,
} from '../../../../utils/vocabAuditionEngine';
import { applyStudentDisplayPrefsToDocument, loadStudentDisplayPrefs } from '../../../../utils/studentDisplayPrefs';
import { loadAuditionStudentPrefs, saveAuditionStudentPrefs } from '../../../../utils/auditionStudentPrefs';

interface Options {
  pin: string | undefined;
}

export function useAuditionPreferences({ pin }: Options) {
  const [initialPrefs] = useState(() => loadAuditionStudentPrefs(pin));
  const hasExplicitTrackPrefRef = useRef(Boolean(initialPrefs.trackId));
  const [loadedPin, setLoadedPin] = useState(pin ?? '');
  const [trackId, setTrackId] = useState<AuditionTrackId>(
    () => initialPrefs.trackId ?? 'seoul_pop'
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
    () => initialPrefs.progressiveEnabled
  );
  const [battleMode, setBattleMode] = useState<AuditionBattleMode>(
    () => initialPrefs.battleMode
  );
  const [promptMode, setPromptMode] = useState<AuditionPromptMode>(
    () => initialPrefs.promptMode
  );
  const [paceMode, setPaceMode] = useState<AuditionPaceMode>(
    () => initialPrefs.paceMode
  );
  const [graphicsQuality, setGraphicsQuality] = useState<AuditionGraphicsQuality>(
    () => initialPrefs.graphicsQuality
  );
  const [lobbyDecodedDurationSec, setLobbyDecodedDurationSec] = useState<number | null>(null);
  const [offsetMs, setOffsetMs] = useState<number>(() => initialPrefs.offsetMs);
  const [musicMuted, setMusicMuted] = useState<boolean>(() => initialPrefs.musicMuted);
  const [ttsVolume, setTtsVolume] = useState<number>(() => initialPrefs.ttsVolume);
  const [musicVolume, setMusicVolume] = useState<number>(() => initialPrefs.musicVolume);
  const [sfxVolume, setSfxVolume] = useState<number>(() => initialPrefs.sfxVolume);
  const [musicLoadFraction, setMusicLoadFraction] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sessionSeed, setSessionSeed] = useState<number>(1337);
  const [selectedAvatarKey, setSelectedAvatarKey] = useState<string>(
    () => initialPrefs.avatarKey ?? 'shibu'
  );

  useEffect(() => {
    // Ensure saved display prefs (e.g. fc-reduce-motion) are applied even on direct /vocab/:studentId entry
    applyStudentDisplayPrefsToDocument(loadStudentDisplayPrefs());
  }, []);

  useEffect(() => {
    const nextPin = pin ?? '';
    if (loadedPin === nextPin) return;
    setLoadedPin(nextPin);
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
  }, [pin, loadedPin]);

  useEffect(() => {
    // A PIN change loads the new settings in the next render. Never write the previous student's values.
    if (loadedPin !== (pin ?? '')) return;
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
    loadedPin,
    progressiveEnabled,
    promptMode,
    selectedAvatarKey,
    sfxVolume,
    trackId,
    ttsVolume,
  ]);

  return { battleMode, paceMode, promptMode, progressiveEnabled, sessionSeed, setTeacherSongs, setTrackId,
    hasExplicitTrackPrefRef, setAuditionHistory, setSelectedAvatarKey, teacherSongs, trackId,
    liveTrackBpm, selectedAvatarKey, lobbyDecodedDurationSec, auditionHistory, musicMuted, offsetMs,
    musicVolume, sfxVolume, ttsVolume, setLobbyDecodedDurationSec, setIsFullscreen, isFullscreen,
    previewingTrackId, setPreviewingTrackId, setMusicLoadFraction, setLiveTrackBpm, setSessionSeed,
    graphicsQuality, setGraphicsQuality, setMusicMuted, setMusicVolume, setSfxVolume, setTtsVolume,
    musicLoadFraction, setPromptMode, setPaceMode, setBattleMode, setOffsetMs, setProgressiveEnabled };
}

export type AuditionPreferences = ReturnType<typeof useAuditionPreferences>;
