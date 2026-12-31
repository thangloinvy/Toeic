import type { AuditionPreferences } from './useAuditionPreferences';
import React, { useEffect } from 'react';
import { dataService } from '../../../../services/dataService';
import type { AuditionAvatarAssetRecord, AuditionDanceClipRecord } from '../../../../types';
import { mapShopAvatarIdToPresetId, type StudentAuditionShopState } from '../../../../utils/auditionShopCatalog';
import { AUDITION_AVATAR_PRESETS } from '../../../../utils/vrmDanceChoreography';

interface Options {
  prefs: AuditionPreferences;
  pin: string | undefined;
  setTeacherAvatars: React.Dispatch<React.SetStateAction<AuditionAvatarAssetRecord[]>>;
  setTeacherDanceClips: React.Dispatch<React.SetStateAction<AuditionDanceClipRecord[]>>;
  setShopState: React.Dispatch<React.SetStateAction<StudentAuditionShopState>>;
}

export function useAuditionAssets({ prefs, pin, setTeacherAvatars, setTeacherDanceClips, setShopState }: Options) {
  const { setTeacherSongs, setTrackId, hasExplicitTrackPrefRef, setAuditionHistory,
    setSelectedAvatarKey } = prefs;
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
}
