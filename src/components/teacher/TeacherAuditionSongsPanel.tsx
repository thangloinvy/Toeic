import React, { useEffect, useRef, useState } from 'react';
import {
  Disc3,
  Eye,
  EyeOff,
  Music2,
  Pause,
  Play,
  Plus,
  Radio,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import type { AuditionSongRecord, StudentRecord } from '../../types';

interface TeacherAuditionSongsPanelProps {
  teacherId: string;
  students: StudentRecord[];
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const STAGE_THEME_PRESETS = [
  {
    id: 'neon_pop',
    label: 'Hồng · Cyan Pop',
    accent: '#ec4899',
    secondary: '#22d3ee',
  },
  {
    id: 'cyber_violet',
    label: 'Tím · Điện tử',
    accent: '#d946ef',
    secondary: '#06b6d4',
  },
  {
    id: 'club_gold',
    label: 'Vàng · Fever Club',
    accent: '#f59e0b',
    secondary: '#f43f5e',
  },
  {
    id: 'emerald_stage',
    label: 'Ngọc · Fresh Idol',
    accent: '#10b981',
    secondary: '#6366f1',
  },
] as const;

const QUICK_BPM_VALUES = [90, 105, 120, 135, 150] as const;

export const TeacherAuditionSongsPanel: React.FC<TeacherAuditionSongsPanelProps> = ({
  teacherId,
  students,
  onNotify,
}) => {
  const [songs, setSongs] = useState<AuditionSongRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [vibe, setVibe] = useState('K-Pop / Nhạc sàn giáo viên chọn');
  const [audioUrl, setAudioUrl] = useState('');
  const [storagePath, setStoragePath] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [bpm, setBpm] = useState<number>(115);
  const [themeId, setThemeId] = useState<string>(STAGE_THEME_PRESETS[0].id);
  const [targetAll, setTargetAll] = useState(true);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);

  const tapTimestampsRef = useRef<number[]>([]);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [playingSongId, setPlayingSongId] = useState<string | null>(null);

  const loadSongs = async () => {
    setLoading(true);
    try {
      const list = await dataService.listTeacherAuditionSongs(teacherId);
      setSongs(list);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không tải được danh sách bài nhạc Audition.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSongs();
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.src = '';
        previewAudioRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacherId]);

  const stopPreviewAudio = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.src = '';
      previewAudioRef.current = null;
    }
    setPlayingSongId(null);
  };

  const togglePreviewSong = (song: AuditionSongRecord) => {
    if (playingSongId === song.id) {
      stopPreviewAudio();
      return;
    }
    stopPreviewAudio();
    const audio = new Audio(song.audio_url);
    audio.onended = () => setPlayingSongId(null);
    audio.onerror = () => {
      setPlayingSongId(null);
      onNotify?.('Không phát thử được liên kết nhạc này trên trình duyệt.', 'error');
    };
    previewAudioRef.current = audio;
    setPlayingSongId(song.id);
    void audio.play().catch(() => {
      setPlayingSongId(null);
      onNotify?.('Trình duyệt chặn tự phát âm thanh — hãy thử bấm lại.', 'error');
    });
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    try {
      const res = await dataService.uploadAuditionSongAudio(teacherId, file);
      setAudioUrl(res.audioUrl);
      setStoragePath(res.storagePath);
      setUploadedFileName(file.name);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
      }
      onNotify?.(`Đã nạp file "${file.name}" sẵn sàng gửi học sinh.`, 'success');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Tải file nhạc lên thất bại.',
        'error'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleTapBpm = () => {
    const now = performance.now();
    const list = tapTimestampsRef.current;
    if (list.length > 0 && now - list[list.length - 1] > 2200) {
      tapTimestampsRef.current = [now];
      return;
    }
    const next = [...list, now].slice(-6);
    tapTimestampsRef.current = next;
    if (next.length >= 2) {
      let sum = 0;
      for (let i = 1; i < next.length; i++) {
        sum += next[i] - next[i - 1];
      }
      const avgMs = sum / (next.length - 1);
      if (avgMs > 150) {
        const estimated = Math.max(60, Math.min(200, Math.round(60000 / avgMs)));
        setBpm(estimated);
      }
    }
  };

  const toggleStudentTarget = (id: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      onNotify?.('Vui lòng nhập tên bài hát.', 'error');
      return;
    }
    if (!audioUrl.trim()) {
      onNotify?.('Vui lòng tải file âm thanh hoặc dán liên kết URL bài nhạc.', 'error');
      return;
    }
    if (!targetAll && selectedStudentIds.length === 0) {
      onNotify?.('Hãy chọn ít nhất 1 học sinh hoặc chuyển sang gửi Tất cả học sinh.', 'error');
      return;
    }

    const theme =
      STAGE_THEME_PRESETS.find((t) => t.id === themeId) ?? STAGE_THEME_PRESETS[0];

    setSaving(true);
    try {
      const saved = await dataService.upsertAuditionSong(teacherId, {
        title: title.trim(),
        artist: artist.trim(),
        vibe: vibe.trim() || 'Nhạc giáo viên gửi',
        audio_url: audioUrl.trim(),
        storage_path: storagePath,
        bpm,
        accent_hex: theme.accent,
        secondary_hex: theme.secondary,
        target_student_ids: targetAll ? [] : selectedStudentIds,
        is_active: true,
      });
      setSongs((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
      setTitle('');
      setArtist('');
      setAudioUrl('');
      setStoragePath(null);
      setUploadedFileName('');
      tapTimestampsRef.current = [];
      onNotify?.(`Đã gửi bài "${saved.title}" lên sàn Audition cho học sinh!`, 'success');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không lưu được bài hát Audition.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (song: AuditionSongRecord) => {
    try {
      const updated = await dataService.upsertAuditionSong(teacherId, {
        id: song.id,
        title: song.title,
        artist: song.artist,
        vibe: song.vibe,
        audio_url: song.audio_url,
        storage_path: song.storage_path,
        bpm: song.bpm,
        accent_hex: song.accent_hex,
        secondary_hex: song.secondary_hex,
        target_student_ids: song.target_student_ids ?? [],
        is_active: song.is_active === false,
      });
      setSongs((prev) => prev.map((s) => (s.id === song.id ? updated : s)));
      onNotify?.(
        updated.is_active === false
          ? `Đã tạm ẩn bài "${updated.title}".`
          : `Đã mở lại bài "${updated.title}" cho học sinh chọn.`,
        'info'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không cập nhật được trạng thái bài hát.',
        'error'
      );
    }
  };

  const handleDeleteSong = async (song: AuditionSongRecord) => {
    if (playingSongId === song.id) {
      stopPreviewAudio();
    }
    try {
      await dataService.deleteAuditionSong(song.id, song.storage_path);
      setSongs((prev) => prev.filter((s) => s.id !== song.id));
      onNotify?.(`Đã xóa bài "${song.title}".`, 'info');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không xóa được bài hát.',
        'error'
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-indigo-950 via-purple-950 to-slate-900 border border-indigo-400/25 rounded-2xl p-4 sm:p-5 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-pink-300">
            <Disc3 className="w-4 h-4" />
            <span>Kho Nhạc Sàn Audition 3D</span>
          </div>
          <h3 className="text-base sm:text-lg font-extrabold">
            Gửi bài hát MP3/M4A thật để học sinh tự chọn &amp; nhảy theo nhịp
          </h3>
          <p className="text-xs text-slate-300 max-w-2xl">
            Tải file nhạc lên hoặc dán URL trực tiếp, đo BPM bằng nút Gõ nhịp (Tap BPM) và chọn học sinh được nhận bài. Học sinh sẽ thấy ngay trong sảnh chờ <b>Audition 3D</b>.
          </p>
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-bold tabular-nums">
          {songs.length} bài đã gửi
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Form gửi bài nhạc */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Plus className="w-4 h-4 text-pink-600" />
            <span>Thêm bài nhạc gửi Học sinh</span>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tên bài hát <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: APT. · ROSÉ & Bruno Mars"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ca sĩ / Ghi chú
                </label>
                <input
                  type="text"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  placeholder="Ví dụ: Nhạc luyện phản xạ tuần 4"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Phong cách sân khấu
                </label>
                <input
                  type="text"
                  value={vibe}
                  onChange={(e) => setVibe(e.target.value)}
                  placeholder="K-Pop Dance / EDM"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Dual Upload or URL */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Nguồn âm thanh <span className="text-rose-500">*</span>
                </span>
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {uploading ? 'Đang tải lên...' : 'Tải file .mp3 / .m4a / .wav'}
                  </span>
                  <input
                    type="file"
                    accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac"
                    onChange={handleUploadFile}
                    disabled={uploading}
                    className="sr-only"
                  />
                </label>
              </div>

              {uploadedFileName ? (
                <div className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                  Đã chọn file: {uploadedFileName}
                </div>
              ) : null}

              <input
                type="url"
                value={audioUrl}
                onChange={(e) => {
                  setAudioUrl(e.target.value);
                  setStoragePath(null);
                  setUploadedFileName('');
                }}
                placeholder="Hoặc dán URL audio trực tiếp (https://.../song.mp3)"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-indigo-500"
              />

              {audioUrl.trim() ? (
                <audio
                  controls
                  src={audioUrl}
                  className="w-full h-9"
                  preload="metadata"
                />
              ) : null}
            </div>

            {/* BPM + Tap BPM Helper */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800">
                  Tốc độ gốc bài hát (BPM): <span className="text-indigo-700">{bpm}</span>
                </label>
                <button
                  type="button"
                  onClick={handleTapBpm}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-pink-600 hover:bg-pink-700 active:scale-95 text-white text-[11px] font-extrabold transition-all"
                >
                  <Radio className="w-3 h-3" />
                  <span>Gõ theo nhịp (Tap BPM)</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={60}
                  max={200}
                  value={bpm}
                  onChange={(e) =>
                    setBpm(Math.max(60, Math.min(200, Number(e.target.value) || 110)))
                  }
                  className="w-20 px-2.5 py-1 text-xs font-bold rounded-lg border border-slate-200 bg-white tabular-nums"
                />
                <div className="flex flex-wrap items-center gap-1">
                  {QUICK_BPM_VALUES.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setBpm(val)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                        bpm === val
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Stage Theme Colors */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Màu đèn sân khấu 3D
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {STAGE_THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setThemeId(preset.id)}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-all ${
                      themeId === preset.id
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center -space-x-1">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white"
                        style={{ backgroundColor: preset.accent }}
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white"
                        style={{ backgroundColor: preset.secondary }}
                      />
                    </span>
                    <span className="truncate">{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Target Students */}
            <div className="space-y-2 pt-1 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Gửi tới học sinh</span>
                </span>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setTargetAll(true)}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      targetAll ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Tất cả lớp
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetAll(false)}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      !targetAll ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Chọn riêng ({selectedStudentIds.length})
                  </button>
                </div>
              </div>

              {!targetAll ? (
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 rounded-xl bg-slate-50 border border-slate-200">
                  {students.map((st) => {
                    const checked = selectedStudentIds.includes(st.id);
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => toggleStudentTarget(st.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                          checked
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                        }`}
                      >
                        {st.name} ({st.pin_code})
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || uploading}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-pink-600 to-indigo-600 hover:brightness-110 disabled:opacity-60 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm transition-all"
          >
            <Music2 className="w-4 h-4" />
            <span>{saving ? 'Đang gửi lên sàn...' : 'Gửi bài nhạc lên sàn Audition'}</span>
          </button>
        </form>

        {/* Right: Danh sách bài nhạc đã gửi */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-extrabold text-slate-900">
              Danh sách bài hát đang phát ({songs.length})
            </h4>
            <span className="text-[11px] text-slate-500">
              Học sinh mở Audition 3D là chọn nhảy được ngay
            </span>
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Đang tải thư viện nhạc Audition...
            </div>
          ) : songs.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 space-y-1.5">
              <Music2 className="w-7 h-7 text-slate-400 mx-auto" />
              <div className="text-xs font-bold text-slate-700">
                Chưa có bài nhạc riêng nào được gửi
              </div>
              <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
                Hãy tải lên 1 bài hát (.mp3/.m4a) hoặc dán URL ở khung bên trái để học sinh có thể chọn nhảy trong Audition 3D.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {songs.map((song) => {
                const isPlaying = playingSongId === song.id;
                const isActive = song.is_active !== false;
                const targetCount = song.target_student_ids?.length ?? 0;

                return (
                  <div
                    key={song.id}
                    className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                      isActive
                        ? 'bg-white border-slate-200 hover:border-indigo-200'
                        : 'bg-slate-50 border-slate-200/80 opacity-65'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => togglePreviewSong(song)}
                        aria-label={isPlaying ? 'Dừng nghe thử' : 'Nghe thử bài hát'}
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 shadow-xs transition-transform active:scale-95"
                        style={{
                          background: `linear-gradient(135deg, ${song.accent_hex}, ${song.secondary_hex})`,
                        }}
                      >
                        {isPlaying ? (
                          <Pause className="w-4 h-4" />
                        ) : (
                          <Play className="w-4 h-4 ml-0.5" />
                        )}
                      </button>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-extrabold text-slate-900 truncate">
                            {song.title}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10.5px] font-extrabold tabular-nums">
                            {song.bpm} BPM
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10.5px] font-semibold">
                            {targetCount === 0
                              ? 'Tất cả HS'
                              : `${targetCount} HS được chọn`}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {[song.artist, song.vibe].filter(Boolean).join(' · ') ||
                            'Nhạc sàn giáo viên gửi'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(song)}
                        title={isActive ? 'Tạm ẩn khỏi học sinh' : 'Hiện lại cho học sinh'}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {isActive ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Đang mở</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Đang ẩn</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteSong(song)}
                        aria-label={`Xóa bài ${song.title}`}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
