import type {
  AuditionAvatarAssetRecord,
  AuditionChunkErrorStat,
  AuditionDanceClipRecord,
  AuditionSessionSummary,
  AuditionSongRecord,
  AuditionWordAttemptPayload,
  AuditionWordHistoryStat,
  StudentAuditionAssetsPayload,
  StudentAuditionHistoryPayload,
  TeacherAuditionAnalyticsPayload,
  VocabGameSessionRecord,
} from '../../types';
import type { Json } from '../../types/supabaseDatabase';
import {
  DAILY_GAME_STAR_CAP,
  DAILY_SRS_STAR_CAP,
  createEmptyVocabStarWalletState,
  getVietnamDateKey,
  type AuditionEquippedAccessoriesMap,
  type AuditionPromptRecallMode,
  type StudentAuditionShopState,
  type VocabArcadeNonAuditionGame,
  type VocabSrsGradeChoice,
  type VocabStarAwardResult,
} from '../../utils/auditionShopCatalog';
import { getSupabaseClient } from '../supabaseClient';

function parseShopWalletState(raw: unknown): StudentAuditionShopState {
  const obj = (raw && typeof raw === 'object' && !Array.isArray(raw)
    ? raw
    : {}) as Record<string, unknown>;
  return {
    coinsBalance: Number(obj.coins_balance ?? 0),
    lifetimeCoinsEarned: Number(obj.lifetime_coins_earned ?? 0),
    ownedItemIds: Array.isArray(obj.owned_item_ids)
      ? obj.owned_item_ids.map((id) => String(id))
      : [],
    equippedAvatarId:
      typeof obj.equipped_avatar_id === 'string' && obj.equipped_avatar_id.trim()
        ? obj.equipped_avatar_id
        : null,
    equippedAccessories:
      obj.equipped_accessories &&
      typeof obj.equipped_accessories === 'object' &&
      !Array.isArray(obj.equipped_accessories)
        ? (obj.equipped_accessories as AuditionEquippedAccessoriesMap)
        : {},
    dailyCapDate:
      typeof obj.daily_cap_date === 'string' && obj.daily_cap_date
        ? obj.daily_cap_date
        : getVietnamDateKey(),
    dailySrsEarned: Number(obj.daily_srs_earned ?? 0),
    dailySrsCap: Number(obj.daily_srs_cap ?? DAILY_SRS_STAR_CAP),
    dailyGameEarned: Number(obj.daily_game_earned ?? 0),
    dailyGameCap: Number(obj.daily_game_cap ?? DAILY_GAME_STAR_CAP),
    studyStreakDays: Number(obj.study_streak_days ?? 0),
  };
}

function emptyStarAwardResult(): VocabStarAwardResult & { coinsAwarded: number } {
  return {
    coinsAwarded: 0,
    awarded: 0,
    streakBonus: 0,
    coinsBalance: 0,
    lifetimeCoinsEarned: 0,
    dailySrsEarned: 0,
    dailySrsCap: DAILY_SRS_STAR_CAP,
    dailyGameEarned: 0,
    dailyGameCap: DAILY_GAME_STAR_CAP,
    studyStreakDays: 0,
    cappedOut: false,
    reason: null,
  };
}

function parseStarAwardResult(raw: unknown): VocabStarAwardResult {
  const obj = (raw && typeof raw === 'object' && !Array.isArray(raw)
    ? raw
    : {}) as Record<string, unknown>;
  return {
    awarded: Number(obj.coins_awarded ?? 0),
    streakBonus: Number(obj.streak_bonus ?? 0),
    coinsBalance: Number(obj.coins_balance ?? 0),
    lifetimeCoinsEarned: Number(obj.lifetime_coins_earned ?? 0),
    dailySrsEarned: Number(obj.daily_srs_earned ?? 0),
    dailySrsCap: Number(obj.daily_srs_cap ?? DAILY_SRS_STAR_CAP),
    dailyGameEarned: Number(obj.daily_game_earned ?? 0),
    dailyGameCap: Number(obj.daily_game_cap ?? DAILY_GAME_STAR_CAP),
    studyStreakDays: Number(obj.study_streak_days ?? 0),
    cappedOut: Boolean(obj.capped_out),
    reason: typeof obj.reason === 'string' ? obj.reason : null,
  };
}
import {
  isMissingRpcError,
  loadDemoStore,
  resolveEffectiveStudentPin,
  useLiveSupabase,
} from './sharedRpcHelpers';

export const auditionSongsDomain = {
  async uploadAuditionSongAudio(
    teacherId: string,
    file: File
  ): Promise<{ audioUrl: string; storagePath: string | null }> {
    const extMatch = file.name.toLowerCase().match(/\.([a-z0-9]+)$/);
    const ext = extMatch?.[1] || 'mp3';
    const isAudio =
      file.type.startsWith('audio/') ||
      ['mp3', 'm4a', 'wav', 'ogg', 'aac', 'webm'].includes(ext);
    if (!isAudio) {
      throw new Error('Chỉ hỗ trợ file âm thanh (.mp3, .m4a, .wav, .ogg, .aac).');
    }
    if (file.size > 20 * 1024 * 1024) {
      throw new Error('Dung lượng file âm thanh tối đa 20 MB.');
    }

    if (!useLiveSupabase()) {
      if (file.size <= 3.5 * 1024 * 1024) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Không đọc được file âm thanh.'));
          reader.readAsDataURL(file);
        });
        if (dataUrl) {
          return { audioUrl: dataUrl, storagePath: null };
        }
      }
      return { audioUrl: URL.createObjectURL(file), storagePath: null };
    }

    const sb = getSupabaseClient();
    if (!sb) {
      throw new Error('Chưa kết nối Supabase Storage.');
    }
    const safeName =
      file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 48) || 'track';
    const path = `${teacherId}/${Date.now()}_${safeName}.${ext}`;
    const { error } = await sb.storage
      .from('audition-audio')
      .upload(path, file, {
        contentType: file.type || 'audio/mpeg',
        upsert: true,
      });
    if (error) {
      throw new Error(`Tải nhạc lên Storage thất bại: ${error.message}`);
    }
    const { data } = sb.storage.from('audition-audio').getPublicUrl(path);
    return {
      audioUrl: data.publicUrl,
      storagePath: path,
    };
  },

  async listTeacherAuditionSongs(teacherId: string): Promise<AuditionSongRecord[]> {
    if (!useLiveSupabase()) {
      const { demoListTeacherAuditionSongs } = await loadDemoStore();
      return demoListTeacherAuditionSongs();
    }
    const sb = getSupabaseClient();
    if (!sb) return [];
    const { data, error } = await sb
      .from('audition_songs')
      .select('*')
      .eq('teacher_id', teacherId)
      .order('created_at', { ascending: false });
    if (error) {
      if (/does not exist|relation/i.test(error.message)) return [];
      throw new Error(error.message);
    }
    return (data ?? []) as AuditionSongRecord[];
  },

  async upsertAuditionSong(
    teacherId: string,
    song: Omit<AuditionSongRecord, 'id' | 'created_at' | 'teacher_id'> & { id?: string }
  ): Promise<AuditionSongRecord> {
    const cleanBpm =
      Math.round(Math.max(60, Math.min(200, Number(song.bpm) || 110)) * 100) / 100;
    const payload = {
      title: song.title.trim(),
      artist: (song.artist ?? '').trim(),
      vibe: (song.vibe ?? 'Nhạc giáo viên gửi').trim() || 'Nhạc giáo viên gửi',
      audio_url: song.audio_url.trim(),
      storage_path: song.storage_path ?? null,
      bpm: cleanBpm,
      first_beat_offset_ms: Math.max(
        0,
        Math.min(120000, Math.round(Number(song.first_beat_offset_ms) || 0))
      ),
      preview_start_sec:
        Math.round(Math.max(0, Math.min(3600, Number(song.preview_start_sec) || 0)) * 100) / 100,
      play_end_sec:
        song.play_end_sec != null &&
        Number.isFinite(Number(song.play_end_sec)) &&
        Number(song.play_end_sec) >= 30
          ? Math.round(Math.min(3600, Math.max(30, Number(song.play_end_sec))) * 100) / 100
          : null,
      accent_hex: song.accent_hex || '#ec4899',
      secondary_hex: song.secondary_hex || '#22d3ee',
      target_student_ids: Array.isArray(song.target_student_ids)
        ? song.target_student_ids
        : [],
      is_active: song.is_active ?? true,
    };

    if (!useLiveSupabase()) {
      const { demoUpsertAuditionSong } = await loadDemoStore();
      return demoUpsertAuditionSong({ ...payload, id: song.id });
    }

    const sb = getSupabaseClient()!;
    if (song.id) {
      const { data, error } = await sb
        .from('audition_songs')
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq('id', song.id)
        .eq('teacher_id', teacherId)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as AuditionSongRecord;
    }
    const { data, error } = await sb
      .from('audition_songs')
      .insert({
        ...payload,
        teacher_id: teacherId,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as AuditionSongRecord;
  },

  async deleteAuditionSong(
    songId: string,
    storagePath?: string | null
  ): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoDeleteAuditionSong } = await loadDemoStore();
      demoDeleteAuditionSong(songId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('audition_songs').delete().eq('id', songId);
    if (error) throw new Error(error.message);
    if (storagePath && storagePath.trim()) {
      try {
        await sb.storage.from('audition-audio').remove([storagePath.trim()]);
      } catch {
        // Bỏ qua lỗi dọn Storage để không chặn xóa bản ghi DB
      }
    }
  },

  async getStudentAuditionSongs(pin?: string | null): Promise<AuditionSongRecord[]> {
    const effectivePin = resolveEffectiveStudentPin(pin ?? '');
    if (!useLiveSupabase()) {
      const { demoListStudentAuditionSongs } = await loadDemoStore();
      return demoListStudentAuditionSongs(effectivePin);
    }
    const sb = getSupabaseClient();
    if (!sb) return [];
    const { data, error } = await sb.rpc('get_student_audition_songs', {
      p_pin: effectivePin || null,
    });
    if (error) {
      if (isMissingRpcError(error.message)) return [];
      console.warn('[getStudentAuditionSongs] warning:', error.message);
      return [];
    }
    return Array.isArray(data) ? (data as unknown as AuditionSongRecord[]) : [];
  },

  async uploadAuditionAvatarFile(
    teacherId: string,
    file: File
  ): Promise<{ modelUrl: string; storagePath: string | null }> {
    const extMatch = file.name.toLowerCase().match(/\.([a-z0-9]+)$/);
    const ext = extMatch?.[1] || '';
    if (!['vrm', 'glb'].includes(ext)) {
      throw new Error('Chỉ hỗ trợ file nhân vật 3D định dạng .vrm hoặc .glb.');
    }
    if (file.size > 25 * 1024 * 1024) {
      throw new Error('Dung lượng file nhân vật 3D tối đa 25 MB.');
    }

    if (!useLiveSupabase()) {
      return { modelUrl: URL.createObjectURL(file), storagePath: null };
    }

    const sb = getSupabaseClient();
    if (!sb) {
      throw new Error('Chưa kết nối Supabase Storage.');
    }
    const safeName =
      file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 48) || 'avatar';
    const path = `${teacherId}/${Date.now()}_${safeName}.${ext}`;
    const { error } = await sb.storage
      .from('audition-models')
      .upload(path, file, {
        contentType: 'application/octet-stream',
        upsert: true,
      });
    if (error) {
      throw new Error(`Tải nhân vật 3D lên Storage thất bại: ${error.message}`);
    }
    const { data } = sb.storage.from('audition-models').getPublicUrl(path);
    return {
      modelUrl: data.publicUrl,
      storagePath: path,
    };
  },

  async listTeacherAuditionAvatars(
    teacherId: string
  ): Promise<AuditionAvatarAssetRecord[]> {
    if (!useLiveSupabase()) {
      const { demoListTeacherAuditionAvatars } = await loadDemoStore();
      return demoListTeacherAuditionAvatars();
    }
    const sb = getSupabaseClient();
    if (!sb) return [];
    const { data, error } = await sb
      .from('audition_avatars')
      .select('*')
      .eq('teacher_id', teacherId)
      .order('created_at', { ascending: false });
    if (error) {
      if (/does not exist|relation/i.test(error.message)) return [];
      throw new Error(error.message);
    }
    return (data ?? []) as AuditionAvatarAssetRecord[];
  },

  async upsertAuditionAvatar(
    teacherId: string,
    avatar: Omit<AuditionAvatarAssetRecord, 'id' | 'created_at' | 'teacher_id'> & {
      id?: string;
      model_url: string;
    }
  ): Promise<AuditionAvatarAssetRecord> {
    const cleanPrice =
      avatar.tier === 'shop_premium'
        ? Math.max(0, Math.round(Number(avatar.price_coins) || 0))
        : 0;
    const payload = {
      name: avatar.name.trim(),
      subtitle: (avatar.subtitle ?? '').trim(),
      model_url: avatar.model_url.trim(),
      storage_path: avatar.storage_path ?? null,
      theme_color: avatar.theme_color || '#22d3ee',
      tier: avatar.tier,
      price_coins: cleanPrice,
      unlocked_student_ids: Array.isArray(avatar.unlocked_student_ids)
        ? avatar.unlocked_student_ids
        : [],
      is_active: avatar.is_active ?? true,
    };

    if (!useLiveSupabase()) {
      const { demoUpsertAuditionAvatar } = await loadDemoStore();
      return demoUpsertAuditionAvatar({ ...payload, id: avatar.id });
    }

    const sb = getSupabaseClient()!;
    if (avatar.id) {
      const { data, error } = await sb
        .from('audition_avatars')
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq('id', avatar.id)
        .eq('teacher_id', teacherId)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as AuditionAvatarAssetRecord;
    }
    const { data, error } = await sb
      .from('audition_avatars')
      .insert({
        ...payload,
        teacher_id: teacherId,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as AuditionAvatarAssetRecord;
  },

  async deleteAuditionAvatar(
    avatarId: string,
    storagePath?: string | null
  ): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoDeleteAuditionAvatar } = await loadDemoStore();
      demoDeleteAuditionAvatar(avatarId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('audition_avatars').delete().eq('id', avatarId);
    if (error) throw new Error(error.message);
    if (storagePath && storagePath.trim()) {
      try {
        await sb.storage.from('audition-models').remove([storagePath.trim()]);
      } catch {
        // Bỏ qua lỗi dọn Storage để không chặn xóa bản ghi DB
      }
    }
  },

  async uploadAuditionDanceClipFile(
    teacherId: string,
    file: File
  ): Promise<{ clipUrl: string; storagePath: string | null }> {
    const extMatch = file.name.toLowerCase().match(/\.([a-z0-9]+)$/);
    const ext = extMatch?.[1] || '';
    if (!['vrma', 'fbx'].includes(ext)) {
      throw new Error('Chỉ hỗ trợ file điệu nhảy MoCap định dạng .vrma hoặc Mixamo .fbx.');
    }
    if (file.size > 15 * 1024 * 1024) {
      throw new Error('Dung lượng file điệu nhảy tối đa 15 MB.');
    }

    if (!useLiveSupabase()) {
      return { clipUrl: URL.createObjectURL(file), storagePath: null };
    }

    const sb = getSupabaseClient();
    if (!sb) {
      throw new Error('Chưa kết nối Supabase Storage.');
    }
    const safeName =
      file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 48) || 'dance';
    const path = `${teacherId}/${Date.now()}_${safeName}.${ext}`;
    const { error } = await sb.storage
      .from('audition-animations')
      .upload(path, file, {
        contentType: 'application/octet-stream',
        upsert: true,
      });
    if (error) {
      throw new Error(`Tải điệu nhảy lên Storage thất bại: ${error.message}`);
    }
    const { data } = sb.storage.from('audition-animations').getPublicUrl(path);
    return {
      clipUrl: data.publicUrl,
      storagePath: path,
    };
  },

  async listTeacherAuditionDanceClips(
    teacherId: string
  ): Promise<AuditionDanceClipRecord[]> {
    if (!useLiveSupabase()) {
      const { demoListTeacherAuditionDanceClips } = await loadDemoStore();
      return demoListTeacherAuditionDanceClips();
    }
    const sb = getSupabaseClient();
    if (!sb) return [];
    const { data, error } = await sb
      .from('audition_dance_clips')
      .select('*')
      .eq('teacher_id', teacherId)
      .order('created_at', { ascending: false });
    if (error) {
      if (/does not exist|relation/i.test(error.message)) return [];
      throw new Error(error.message);
    }
    return (data ?? []) as AuditionDanceClipRecord[];
  },

  async upsertAuditionDanceClip(
    teacherId: string,
    clip: Omit<AuditionDanceClipRecord, 'id' | 'created_at' | 'teacher_id'> & {
      id?: string;
    }
  ): Promise<AuditionDanceClipRecord> {
    const payload = {
      title: clip.title.trim(),
      slot: clip.slot,
      clip_url: clip.clip_url.trim(),
      storage_path: clip.storage_path ?? null,
      is_active: clip.is_active ?? true,
    };

    if (!useLiveSupabase()) {
      const { demoUpsertAuditionDanceClip } = await loadDemoStore();
      return demoUpsertAuditionDanceClip({ ...payload, id: clip.id });
    }

    const sb = getSupabaseClient()!;
    if (clip.id) {
      const { data, error } = await sb
        .from('audition_dance_clips')
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq('id', clip.id)
        .eq('teacher_id', teacherId)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as AuditionDanceClipRecord;
    }
    const { data, error } = await sb
      .from('audition_dance_clips')
      .insert({
        ...payload,
        teacher_id: teacherId,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as AuditionDanceClipRecord;
  },

  async deleteAuditionDanceClip(
    clipId: string,
    storagePath?: string | null
  ): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoDeleteAuditionDanceClip } = await loadDemoStore();
      demoDeleteAuditionDanceClip(clipId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('audition_dance_clips')
      .delete()
      .eq('id', clipId);
    if (error) throw new Error(error.message);
    if (storagePath && storagePath.trim()) {
      try {
        await sb.storage.from('audition-animations').remove([storagePath.trim()]);
      } catch {
        // Bỏ qua lỗi dọn Storage để không chặn xóa bản ghi DB
      }
    }
  },

  async getStudentAuditionAssets(
    pin?: string | null
  ): Promise<StudentAuditionAssetsPayload> {
    const effectivePin = resolveEffectiveStudentPin(pin ?? '');
    if (!useLiveSupabase()) {
      const { demoGetStudentAuditionAssets } = await loadDemoStore();
      return demoGetStudentAuditionAssets(effectivePin);
    }
    const sb = getSupabaseClient();
    if (!sb) return { avatars: [], dance_clips: [] };
    const { data, error } = await sb.rpc('get_student_audition_assets', {
      p_pin: effectivePin || null,
    });
    if (error) {
      if (isMissingRpcError(error.message)) {
        return { avatars: [], dance_clips: [] };
      }
      console.warn('[getStudentAuditionAssets] warning:', error.message);
      return { avatars: [], dance_clips: [] };
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { avatars: [], dance_clips: [] };
    }
    const obj = data as Record<string, unknown>;
    return {
      avatars: Array.isArray(obj.avatars)
        ? (obj.avatars as unknown as AuditionAvatarAssetRecord[])
        : [],
      dance_clips: Array.isArray(obj.dance_clips)
        ? (obj.dance_clips as unknown as AuditionDanceClipRecord[])
        : [],
    };
  },

  async saveAuditionSessionAnalytics(params: {
    pin: string;
    score: number;
    durationSeconds: number;
    accuracy: number | null;
    missedWords: string[];
    isCompleted: boolean;
    summary: AuditionSessionSummary;
    wordResults: AuditionWordAttemptPayload[];
  }): Promise<VocabGameSessionRecord> {
    const effectivePin = resolveEffectiveStudentPin(params.pin);
    if (!useLiveSupabase()) {
      const { demoSaveAuditionSessionAnalytics } = await loadDemoStore();
      return demoSaveAuditionSessionAnalytics({ ...params, pin: effectivePin });
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('save_audition_session_analytics', {
      p_pin: effectivePin,
      p_score: Math.max(0, Math.round(params.score)),
      p_duration_seconds: Math.max(0, Math.round(params.durationSeconds)),
      p_accuracy:
        params.accuracy === null || Number.isNaN(params.accuracy)
          ? undefined
          : Number(params.accuracy.toFixed(2)),
      p_missed_words: Array.from(new Set(params.missedWords.filter(Boolean))),
      p_is_completed: params.isCompleted,
      p_summary: params.summary as unknown as Json,
      p_word_results: params.wordResults as unknown as Json,
    });
    if (error) throw new Error(error.message);
    const raw = data as unknown as VocabGameSessionRecord;
    return {
      ...raw,
      accuracy: raw.accuracy !== null && raw.accuracy !== undefined ? Number(raw.accuracy) : null,
      missed_words: Array.isArray(raw.missed_words) ? raw.missed_words : [],
      is_completed: raw.is_completed !== false,
    };
  },

  async getStudentAuditionHistory(
    pin?: string | null,
    limit = 20
  ): Promise<StudentAuditionHistoryPayload> {
    const effectivePin = resolveEffectiveStudentPin(pin ?? '');
    if (!useLiveSupabase()) {
      const { demoGetStudentAuditionHistory } = await loadDemoStore();
      return demoGetStudentAuditionHistory(effectivePin, limit);
    }
    const sb = getSupabaseClient();
    if (!sb) return { sessions: [], word_stats: [] };
    const { data, error } = await sb.rpc('get_student_audition_history', {
      p_pin: effectivePin || undefined,
      p_limit: limit,
    });
    if (error) {
      if (isMissingRpcError(error.message)) return { sessions: [], word_stats: [] };
      console.warn('[getStudentAuditionHistory] warning:', error.message);
      return { sessions: [], word_stats: [] };
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { sessions: [], word_stats: [] };
    }
    const obj = data as Record<string, unknown>;
    const rawSessions = Array.isArray(obj.sessions)
      ? (obj.sessions as unknown as VocabGameSessionRecord[])
      : [];
    return {
      sessions: rawSessions.map((s) => ({
        ...s,
        accuracy: s.accuracy !== null && s.accuracy !== undefined ? Number(s.accuracy) : null,
        missed_words: Array.isArray(s.missed_words) ? s.missed_words : [],
        is_completed: s.is_completed !== false,
      })),
      word_stats: Array.isArray(obj.word_stats)
        ? (obj.word_stats as unknown as AuditionWordHistoryStat[])
        : [],
    };
  },

  async getTeacherStudentAuditionAnalytics(
    studentId?: string | null,
    limit = 30
  ): Promise<TeacherAuditionAnalyticsPayload> {
    if (!useLiveSupabase()) {
      const { demoGetTeacherStudentAuditionAnalytics } = await loadDemoStore();
      return demoGetTeacherStudentAuditionAnalytics(studentId ?? null, limit);
    }
    const sb = getSupabaseClient();
    if (!sb) return { sessions: [], weak_words: [], chunk_stats: [] };
    const { data, error } = await sb.rpc('get_teacher_student_audition_analytics', {
      p_student_id: studentId || undefined,
      p_limit: limit,
    });
    if (error) {
      if (isMissingRpcError(error.message)) {
        return { sessions: [], weak_words: [], chunk_stats: [] };
      }
      throw new Error(error.message);
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { sessions: [], weak_words: [], chunk_stats: [] };
    }
    const obj = data as Record<string, unknown>;
    const rawSessions = Array.isArray(obj.sessions)
      ? (obj.sessions as unknown as VocabGameSessionRecord[])
      : [];
    return {
      sessions: rawSessions.map((s) => ({
        ...s,
        accuracy: s.accuracy !== null && s.accuracy !== undefined ? Number(s.accuracy) : null,
        missed_words: Array.isArray(s.missed_words) ? s.missed_words : [],
        is_completed: s.is_completed !== false,
      })),
      weak_words: Array.isArray(obj.weak_words)
        ? (obj.weak_words as unknown as AuditionWordHistoryStat[])
        : [],
      chunk_stats: Array.isArray(obj.chunk_stats)
        ? (obj.chunk_stats as unknown as AuditionChunkErrorStat[])
        : [],
    };
  },

  async getStudentAuditionShopState(
    pin?: string | null
  ): Promise<StudentAuditionShopState> {
    const effectivePin = resolveEffectiveStudentPin(pin ?? '');
    if (!useLiveSupabase()) {
      const { demoGetStudentAuditionShopState } = await loadDemoStore();
      return demoGetStudentAuditionShopState(effectivePin);
    }
    const sb = getSupabaseClient();
    if (!sb) return createEmptyVocabStarWalletState();
    const { data, error } = await sb.rpc('get_student_audition_shop_state', {
      p_pin: effectivePin || null,
    });
    if (error) {
      if (isMissingRpcError(error.message)) {
        return createEmptyVocabStarWalletState();
      }
      throw new Error(error.message);
    }
    return parseShopWalletState(data);
  },

  async purchaseAuditionShopItem(
    itemId: string,
    pin?: string | null
  ): Promise<{ wallet: StudentAuditionShopState; pricePaid: number; alreadyOwned?: boolean }> {
    const effectivePin = resolveEffectiveStudentPin(pin ?? '');
    if (!useLiveSupabase()) {
      const { demoPurchaseAuditionShopItem } = await loadDemoStore();
      return demoPurchaseAuditionShopItem(itemId, effectivePin);
    }
    const sb = getSupabaseClient();
    if (!sb) throw new Error('Chưa kết nối Supabase.');
    const { data, error } = await sb.rpc('purchase_audition_shop_item', {
      p_item_id: itemId,
      p_pin: effectivePin || null,
    });
    if (error) throw new Error(error.message);
    const obj = (data && typeof data === 'object' && !Array.isArray(data)
      ? data
      : {}) as Record<string, unknown>;
    return {
      alreadyOwned: Boolean(obj.already_owned),
      pricePaid: Number(obj.price_paid ?? 0),
      wallet: parseShopWalletState(obj),
    };
  },

  async equipAuditionShopItems(
    params: {
      equippedAvatarId: string | null;
      equippedAccessories: AuditionEquippedAccessoriesMap;
    },
    pin?: string | null
  ): Promise<StudentAuditionShopState> {
    const effectivePin = resolveEffectiveStudentPin(pin ?? '');
    if (!useLiveSupabase()) {
      const { demoEquipAuditionShopItems } = await loadDemoStore();
      return demoEquipAuditionShopItems(params, effectivePin);
    }
    const sb = getSupabaseClient();
    if (!sb) throw new Error('Chưa kết nối Supabase.');
    const { data, error } = await sb.rpc('equip_audition_shop_items', {
      p_equipped_avatar_id: params.equippedAvatarId || null,
      p_equipped_accessories: params.equippedAccessories as unknown as Json,
      p_pin: effectivePin || null,
    });
    if (error) throw new Error(error.message);
    return parseShopWalletState(data);
  },

  async awardAuditionMatchCoins(
    params: {
      score: number;
      accuracy: number;
      isCompleted: boolean;
      beatRival: boolean;
      maxCombo: number;
      promptMode?: AuditionPromptRecallMode;
    },
    pin?: string | null
  ): Promise<VocabStarAwardResult & { coinsAwarded: number }> {
    const effectivePin = resolveEffectiveStudentPin(pin ?? '');
    if (!useLiveSupabase()) {
      const { demoAwardAuditionMatchCoins } = await loadDemoStore();
      return demoAwardAuditionMatchCoins(params, effectivePin);
    }
    const sb = getSupabaseClient();
    if (!sb) return emptyStarAwardResult();
    const { data, error } = await sb.rpc('award_audition_match_coins', {
      p_score: Math.max(0, Math.round(params.score)),
      p_accuracy: Math.max(0, Math.min(100, Math.round(params.accuracy))),
      p_is_completed: params.isCompleted,
      p_beat_rival: params.beatRival,
      p_max_combo: Math.max(0, Math.round(params.maxCombo)),
      p_prompt_mode: params.promptMode ?? 'warmup_hint',
      p_pin: effectivePin || null,
    });
    if (error) {
      if (isMissingRpcError(error.message)) return emptyStarAwardResult();
      throw new Error(error.message);
    }
    const parsed = parseStarAwardResult(data);
    return { ...parsed, coinsAwarded: parsed.awarded };
  },

  async awardVocabSrsStars(
    params: {
      cardId: string;
      gradeChoice: VocabSrsGradeChoice;
      typedCorrect?: boolean;
    },
    pin?: string | null
  ): Promise<VocabStarAwardResult> {
    const effectivePin = resolveEffectiveStudentPin(pin ?? '');
    if (!useLiveSupabase()) {
      const { demoAwardVocabSrsStars } = await loadDemoStore();
      return demoAwardVocabSrsStars(params, effectivePin);
    }
    const sb = getSupabaseClient();
    if (!sb) return emptyStarAwardResult();
    const { data, error } = await sb.rpc('award_vocab_srs_stars', {
      p_card_id: params.cardId,
      p_grade_choice: params.gradeChoice,
      p_typed_correct: Boolean(params.typedCorrect),
      p_pin: effectivePin || null,
    });
    if (error) {
      if (isMissingRpcError(error.message)) return emptyStarAwardResult();
      throw new Error(error.message);
    }
    return parseStarAwardResult(data);
  },

  async awardVocabGameStars(
    params: {
      gameType: VocabArcadeNonAuditionGame;
      accuracy: number | null;
      durationSeconds: number;
      sourceMode?: 'due_or_weak' | 'all';
    },
    pin?: string | null
  ): Promise<VocabStarAwardResult> {
    const effectivePin = resolveEffectiveStudentPin(pin ?? '');
    if (!useLiveSupabase()) {
      const { demoAwardVocabGameStars } = await loadDemoStore();
      return demoAwardVocabGameStars(params, effectivePin);
    }
    const sb = getSupabaseClient();
    if (!sb) return emptyStarAwardResult();
    const { data, error } = await sb.rpc('award_vocab_game_stars', {
      p_game_type: params.gameType,
      p_accuracy:
        params.accuracy === null || Number.isNaN(params.accuracy)
          ? null
          : Number(params.accuracy.toFixed(2)),
      p_duration_seconds: Math.max(0, Math.round(params.durationSeconds)),
      p_source_mode: params.sourceMode ?? 'due_or_weak',
      p_pin: effectivePin || null,
    });
    if (error) {
      if (isMissingRpcError(error.message)) return emptyStarAwardResult();
      throw new Error(error.message);
    }
    return parseStarAwardResult(data);
  },
};
