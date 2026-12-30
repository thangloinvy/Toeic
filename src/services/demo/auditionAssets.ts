import { loadDemoSnapshot, saveDemoSnapshot, makeId } from './storage';
import { ensureDemoPin5678Student } from './studentHub';
import { DEMO_TEACHER_ACCOUNT } from '../../data/demoSeed';
import { isDemoUnlockPin } from '../../utils/vocabGames';
import { AuditionAvatarAssetRecord, AuditionDanceClipRecord, AuditionSongRecord, StudentAuditionAssetsPayload } from '../../types';

export function demoListTeacherAuditionSongs(): AuditionSongRecord[] {
  const snap = loadDemoSnapshot();
  return [...(snap.auditionSongs ?? [])].sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '')
  );
}

export function demoUpsertAuditionSong(
  song: Omit<AuditionSongRecord, 'id' | 'created_at' | 'teacher_id'> & { id?: string }
): AuditionSongRecord {
  const snap = loadDemoSnapshot();
  const list = [...(snap.auditionSongs ?? [])];
  const nowIso = new Date().toISOString();
  if (song.id) {
    let updated: AuditionSongRecord | null = null;
    snap.auditionSongs = list.map((item) => {
      if (item.id === song.id) {
        updated = { ...item, ...song };
        return updated;
      }
      return item;
    });
    if (updated) {
      saveDemoSnapshot(snap);
      return updated;
    }
  }
  const created: AuditionSongRecord = {
    ...song,
    id: makeId('audsong'),
    teacher_id: DEMO_TEACHER_ACCOUNT.id,
    created_at: nowIso,
  };
  snap.auditionSongs = [created, ...list];
  saveDemoSnapshot(snap);
  return created;
}

export function demoDeleteAuditionSong(songId: string): void {
  const snap = loadDemoSnapshot();
  snap.auditionSongs = (snap.auditionSongs ?? []).filter((s) => s.id !== songId);
  saveDemoSnapshot(snap);
}

export function demoListStudentAuditionSongs(pin?: string | null): AuditionSongRecord[] {
  const snap = loadDemoSnapshot();
  const cleanPin = String(pin ?? '').trim().toUpperCase();
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = cleanPin
    ? snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin)
    : null;
  return (snap.auditionSongs ?? [])
    .filter((s) => {
      if (s.is_active === false) return false;
      const targets = s.target_student_ids ?? [];
      if (targets.length === 0) return true;
      return student ? targets.includes(student.id) : true;
    })
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
}

export function demoListTeacherAuditionAvatars(): AuditionAvatarAssetRecord[] {
  const snap = loadDemoSnapshot();
  return [...(snap.auditionAvatars ?? [])].sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '')
  );
}

export function demoUpsertAuditionAvatar(
  avatar: Omit<AuditionAvatarAssetRecord, 'id' | 'created_at' | 'teacher_id'> & {
    id?: string;
    model_url: string;
  }
): AuditionAvatarAssetRecord {
  const snap = loadDemoSnapshot();
  const list = [...(snap.auditionAvatars ?? [])];
  const nowIso = new Date().toISOString();
  if (avatar.id) {
    let updated: AuditionAvatarAssetRecord | null = null;
    snap.auditionAvatars = list.map((item) => {
      if (item.id === avatar.id) {
        updated = { ...item, ...avatar };
        return updated;
      }
      return item;
    });
    if (updated) {
      saveDemoSnapshot(snap);
      return updated;
    }
  }
  const created: AuditionAvatarAssetRecord = {
    ...avatar,
    id: makeId('audav'),
    teacher_id: DEMO_TEACHER_ACCOUNT.id,
    created_at: nowIso,
  };
  snap.auditionAvatars = [created, ...list];
  saveDemoSnapshot(snap);
  return created;
}

export function demoDeleteAuditionAvatar(avatarId: string): void {
  const snap = loadDemoSnapshot();
  snap.auditionAvatars = (snap.auditionAvatars ?? []).filter((a) => a.id !== avatarId);
  saveDemoSnapshot(snap);
}

export function demoListTeacherAuditionDanceClips(): AuditionDanceClipRecord[] {
  const snap = loadDemoSnapshot();
  return [...(snap.auditionDanceClips ?? [])].sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '')
  );
}

export function demoUpsertAuditionDanceClip(
  clip: Omit<AuditionDanceClipRecord, 'id' | 'created_at' | 'teacher_id'> & { id?: string }
): AuditionDanceClipRecord {
  const snap = loadDemoSnapshot();
  const list = [...(snap.auditionDanceClips ?? [])];
  const nowIso = new Date().toISOString();
  if (clip.id) {
    let updated: AuditionDanceClipRecord | null = null;
    snap.auditionDanceClips = list.map((item) => {
      if (item.id === clip.id) {
        updated = { ...item, ...clip };
        return updated;
      }
      return item;
    });
    if (updated) {
      saveDemoSnapshot(snap);
      return updated;
    }
  }
  const created: AuditionDanceClipRecord = {
    ...clip,
    id: makeId('auddc'),
    teacher_id: DEMO_TEACHER_ACCOUNT.id,
    created_at: nowIso,
  };
  snap.auditionDanceClips = [created, ...list];
  saveDemoSnapshot(snap);
  return created;
}

export function demoDeleteAuditionDanceClip(clipId: string): void {
  const snap = loadDemoSnapshot();
  snap.auditionDanceClips = (snap.auditionDanceClips ?? []).filter((c) => c.id !== clipId);
  saveDemoSnapshot(snap);
}

export function demoGetStudentAuditionAssets(pin?: string | null): StudentAuditionAssetsPayload {
  const snap = loadDemoSnapshot();
  const cleanPin = String(pin ?? '').trim().toUpperCase();
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = cleanPin
    ? snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin)
    : null;

  const avatars = (snap.auditionAvatars ?? [])
    .filter((av) => av.is_active !== false)
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
    .map((av) => {
      const unlocked =
        av.tier === 'basic' ||
        (student ? (av.unlocked_student_ids ?? []).includes(student.id) : false);
      return {
        ...av,
        is_unlocked: unlocked,
        model_url: unlocked ? av.model_url : null,
      };
    });

  const dance_clips = (snap.auditionDanceClips ?? [])
    .filter((dc) => dc.is_active !== false)
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

  return { avatars, dance_clips };
}
