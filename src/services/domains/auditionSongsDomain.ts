import type { AuditionSongRecord } from '../../types';
import { getSupabaseClient } from '../supabaseClient';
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
    const cleanBpm = Math.max(60, Math.min(200, Math.round(Number(song.bpm) || 110)));
    const payload = {
      title: song.title.trim(),
      artist: (song.artist ?? '').trim(),
      vibe: (song.vibe ?? 'Nhạc giáo viên gửi').trim() || 'Nhạc giáo viên gửi',
      audio_url: song.audio_url.trim(),
      storage_path: song.storage_path ?? null,
      bpm: cleanBpm,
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
};
