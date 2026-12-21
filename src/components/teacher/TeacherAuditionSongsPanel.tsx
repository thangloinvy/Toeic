import { MascotLoadingWait } from '../mascots/MascotLoadingWait';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  CheckCircle2,
  Coins,
  Disc3,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Music2,
  Pause,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import type {
  AuditionAvatarAssetRecord,
  AuditionAvatarTier,
  AuditionDanceClipRecord,
  AuditionDanceSlot,
  AuditionSongRecord,
  StudentRecord,
} from '../../types';
import {
  analyzeAuditionAudioFile,
  analyzeAuditionAudioUrl,
} from '../../utils/auditionAutoBeat';
import type { AutoBeatGridResult } from '../../utils/auditionMusicMath';
import {
  fetchAuditionAnimationManifestPack,
  inferAuditionDanceSlotFromFilename,
  type AuditionAnimationManifestPack,
} from '../../utils/mixamoVrmRetarget';
import {
  DEFAULT_AUDITION_MANIFEST_PACK,
  buildAuditionDanceCatalogReport,
} from '../../utils/auditionDanceReport';
import { AUDITION_MODELS_RELEASE_BASE } from '../../utils/vrmDanceChoreography';
import { AuditionBeatSyncStudio } from './AuditionBeatSyncStudio';
import { TeacherAuditionAnalyticsPanel } from './TeacherAuditionAnalyticsPanel';
import { TeacherAuditionDanceReport } from './TeacherAuditionDanceReport';

interface TeacherAuditionSongsPanelProps {
  teacherId: string;
  students: StudentRecord[];
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const STAGE_THEME_PRESETS = [
  {
    id: 'midnight_stage',
    label: 'Tím Điện · Cyan (Mặc định)',
    accent: '#7357FF',
    secondary: '#30E6FF',
  },
  {
    id: 'neon_pop',
    label: 'Hồng · Cyan Pop',
    accent: '#FF6B9D',
    secondary: '#30E6FF',
  },
  {
    id: 'club_gold',
    label: 'Vàng · Tím Điện',
    accent: '#FFD166',
    secondary: '#7357FF',
  },
  {
    id: 'emerald_stage',
    label: 'Ngọc · Fresh Idol',
    accent: '#10b981',
    secondary: '#7357FF',
  },
] as const;

const QUICK_BPM_VALUES = [90, 105, 120, 135, 150] as const;

type AuditionStudioSubTab = 'songs' | 'avatars' | 'dances' | 'analytics';

const DANCE_SLOT_OPTIONS: ReadonlyArray<{
  slot: AuditionDanceSlot;
  label: string;
  hint: string;
}> = [
  { slot: 'groove', label: 'Nhảy Groove (Mặc định / Cool)', hint: 'Nhảy nền xuyên suốt trận đấu' },
  { slot: 'great', label: 'Salsa Great (Gõ chuẩn)', hint: 'Khi đạt GREAT / COOL' },
  { slot: 'perfect', label: 'Spin Perfect (Gõ hoàn hảo)', hint: 'Khi đạt PERFECT & Finish Move' },
  { slot: 'fever', label: 'Breakdance Fever (Combo >= 4)', hint: 'Bùng nổ khi vào chế độ Fever' },
  { slot: 'idle', label: 'Đứng nhịp chờ (Idle)', hint: 'Đứng nhún trước khi bắt đầu' },
  { slot: 'miss', label: 'Trượt Miss (Trượt nhịp)', hint: 'Động tác hụt khi gõ sai / hết giờ' },
];

const AVATAR_COLOR_SWATCHES = ['#38bdf8', '#94a3b8', '#ec4899', '#a855f7', '#f59e0b', '#10b981'] as const;

export const TeacherAuditionSongsPanel: React.FC<TeacherAuditionSongsPanelProps> = ({
  teacherId,
  students,
  onNotify,
}) => {
  const [studioTab, setStudioTab] = useState<AuditionStudioSubTab>('songs');
  const [songs, setSongs] = useState<AuditionSongRecord[]>([]);
  const [avatars, setAvatars] = useState<AuditionAvatarAssetRecord[]>([]);
  const [danceClips, setDanceClips] = useState<AuditionDanceClipRecord[]>([]);
  const [manifestPack, setManifestPack] = useState<AuditionAnimationManifestPack>(
    DEFAULT_AUDITION_MANIFEST_PACK
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Song form state
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [vibe, setVibe] = useState('K-Pop / Nhạc sàn giáo viên chọn');
  const [audioUrl, setAudioUrl] = useState('');
  const [storagePath, setStoragePath] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [bpm, setBpm] = useState<number>(112);
  const [firstBeatMs, setFirstBeatMs] = useState<number>(0);
  const [previewStartSec, setPreviewStartSec] = useState<number>(0);
  const [playEndSec, setPlayEndSec] = useState<number | null>(null);
  const [autoSyncStatus, setAutoSyncStatus] = useState<'idle' | 'analyzing' | 'ready' | 'fallback'>('idle');
  const [autoSyncConfidence, setAutoSyncConfidence] = useState<number>(0);
  const [showAdvancedSync, setShowAdvancedSync] = useState(false);
  const autoSyncPromiseRef = useRef<Promise<AutoBeatGridResult | null> | null>(null);
  const autoSyncNonceRef = useRef(0);
  // Tinh chỉnh nhịp nâng cao cho bài đã đăng (tùy chọn, không bắt buộc)
  const [syncSongId, setSyncSongId] = useState<string | null>(null);
  const [syncBpm, setSyncBpm] = useState<number>(110);
  const [syncFirstBeatMs, setSyncFirstBeatMs] = useState<number>(0);
  const [syncPreviewSec, setSyncPreviewSec] = useState<number>(0);
  const [syncPlayEndSec, setSyncPlayEndSec] = useState<number | null>(null);
  const [syncSaving, setSyncSaving] = useState(false);
  const [themeId, setThemeId] = useState<string>(STAGE_THEME_PRESETS[0].id);
  const [targetAll, setTargetAll] = useState(true);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);

  // Avatar form state
  const [avName, setAvName] = useState('');
  const [avSubtitle, setAvSubtitle] = useState('');
  const [avModelUrl, setAvModelUrl] = useState('');
  const [avStoragePath, setAvStoragePath] = useState<string | null>(null);
  const [avFileName, setAvFileName] = useState('');
  const [avThemeColor, setAvThemeColor] = useState<string>('#22d3ee');
  const [avTier, setAvTier] = useState<AuditionAvatarTier>('shop_premium');
  const [avPriceCoins, setAvPriceCoins] = useState<number>(500);
  const [avUnlockedStudentIds, setAvUnlockedStudentIds] = useState<string[]>([]);
  const [avUploading, setAvUploading] = useState(false);
  const [avSaving, setAvSaving] = useState(false);

  // Dance clip form state
  const [dcTitle, setDcTitle] = useState('');
  const [dcSlot, setDcSlot] = useState<AuditionDanceSlot>('groove');
  const [dcClipUrl, setDcClipUrl] = useState('');
  const [dcStoragePath, setDcStoragePath] = useState<string | null>(null);
  const [dcFileName, setDcFileName] = useState('');
  const [dcUploading, setDcUploading] = useState(false);
  const [dcSaving, setDcSaving] = useState(false);

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [playingSongId, setPlayingSongId] = useState<string | null>(null);

  const loadAllAssets = async () => {
    setLoading(true);
    try {
      const [songList, avatarList, clipList, liveManifest] = await Promise.all([
        dataService.listTeacherAuditionSongs(teacherId),
        dataService.listTeacherAuditionAvatars(teacherId),
        dataService.listTeacherAuditionDanceClips(teacherId),
        fetchAuditionAnimationManifestPack(),
      ]);
      setSongs(songList);
      setAvatars(avatarList);
      setDanceClips(clipList);
      if (
        Object.keys(liveManifest.clips).length > 0 ||
        Object.keys(liveManifest.variants).length > 0
      ) {
        setManifestPack(liveManifest);
      }
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không tải được dữ liệu Sàn Audition 3D.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAllAssets();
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

  const applyAutoBeatResult = (res: AutoBeatGridResult) => {
    if (res.method === 'auto') {
      setBpm(res.bpm);
      // Floor at 1ms so DB rows cleanly mark themselves as auto-synced with zero schema changes
      setFirstBeatMs(Math.max(1, Math.round(res.firstBeatSec * 1000)));
      setPreviewStartSec(Math.round(res.previewStartSec * 100) / 100);
      setAutoSyncConfidence(res.confidence);
      setAutoSyncStatus('ready');
    } else {
      setAutoSyncConfidence(0);
      setAutoSyncStatus('fallback');
    }
  };

  // Auto-analyze pasted remote URLs in the background without requiring manual interaction
  useEffect(() => {
    const trimmed = audioUrl.trim();
    if (!trimmed || uploadedFileName || !/^https?:\/\//i.test(trimmed)) return;
    const nonce = ++autoSyncNonceRef.current;
    const timer = window.setTimeout(() => {
      setAutoSyncStatus('analyzing');
      const promise = analyzeAuditionAudioUrl(trimmed)
        .then((res) => {
          if (autoSyncNonceRef.current === nonce) {
            applyAutoBeatResult(res);
          }
          return res;
        })
        .catch(() => {
          if (autoSyncNonceRef.current === nonce) {
            setAutoSyncStatus('fallback');
          }
          return null;
        });
      autoSyncPromiseRef.current = promise;
    }, 500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUrl, uploadedFileName]);

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const nonce = ++autoSyncNonceRef.current;
    setUploading(true);
    setAutoSyncStatus('analyzing');
    setAutoSyncConfidence(0);
    setShowAdvancedSync(false);

    // Run audio upload and automatic beat/chorus analysis in parallel
    const analysisPromise = analyzeAuditionAudioFile(file)
      .then((res) => {
        if (autoSyncNonceRef.current === nonce) {
          applyAutoBeatResult(res);
        }
        return res;
      })
      .catch(() => {
        if (autoSyncNonceRef.current === nonce) {
          setAutoSyncStatus('fallback');
        }
        return null;
      });
    autoSyncPromiseRef.current = analysisPromise;

    try {
      const [uploadRes, autoRes] = await Promise.all([
        dataService.uploadAuditionSongAudio(teacherId, file),
        analysisPromise,
      ]);
      setAudioUrl(uploadRes.audioUrl);
      setStoragePath(uploadRes.storagePath);
      setUploadedFileName(file.name);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
      }
      if (autoRes && autoRes.method === 'auto') {
        onNotify?.(
          `Đã nạp "${file.name}" & tự động căn nhịp (${autoRes.bpm} BPM).`,
          'success'
        );
      } else {
        onNotify?.(
          `Đã nạp "${file.name}" sẵn sàng gửi học sinh (hệ thống tự đồng bộ khi phát).`,
          'success'
        );
      }
    } catch (err) {
      if (autoSyncNonceRef.current === nonce) {
        setAutoSyncStatus('idle');
      }
      onNotify?.(
        err instanceof Error ? err.message : 'Tải file nhạc lên thất bại.',
        'error'
      );
    } finally {
      setUploading(false);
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
      let effectiveBpm = bpm;
      let effectiveFirstBeatMs = firstBeatMs;
      let effectivePreviewSec = previewStartSec;

      if (autoSyncPromiseRef.current) {
        const pendingRes = await Promise.race([
          autoSyncPromiseRef.current,
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
        ]);
        if (pendingRes && pendingRes.method === 'auto') {
          effectiveBpm = pendingRes.bpm;
          effectiveFirstBeatMs = Math.max(1, Math.round(pendingRes.firstBeatSec * 1000));
          effectivePreviewSec = Math.round(pendingRes.previewStartSec * 100) / 100;
        }
      }

      const saved = await dataService.upsertAuditionSong(teacherId, {
        title: title.trim(),
        artist: artist.trim(),
        vibe: vibe.trim() || 'Nhạc giáo viên gửi',
        audio_url: audioUrl.trim(),
        storage_path: storagePath,
        bpm: effectiveBpm,
        first_beat_offset_ms: effectiveFirstBeatMs,
        preview_start_sec: effectivePreviewSec,
        play_end_sec: playEndSec,
        accent_hex: theme.accent,
        secondary_hex: theme.secondary,
        target_student_ids: targetAll ? [] : selectedStudentIds,
        is_active: true,
      });
      autoSyncNonceRef.current += 1;
      autoSyncPromiseRef.current = null;
      setSongs((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
      setTitle('');
      setArtist('');
      setAudioUrl('');
      setStoragePath(null);
      setUploadedFileName('');
      setBpm(112);
      setFirstBeatMs(0);
      setPreviewStartSec(0);
      setPlayEndSec(null);
      setAutoSyncStatus('idle');
      setAutoSyncConfidence(0);
      setShowAdvancedSync(false);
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
        first_beat_offset_ms: song.first_beat_offset_ms ?? 0,
        preview_start_sec: song.preview_start_sec ?? 0,
        play_end_sec: song.play_end_sec ?? null,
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

  const openSongSync = (song: AuditionSongRecord) => {
    stopPreviewAudio();
    setSyncSongId(song.id);
    setSyncBpm(Number(song.bpm) || 110);
    setSyncFirstBeatMs(song.first_beat_offset_ms ?? 0);
    setSyncPreviewSec(song.preview_start_sec ?? 0);
    setSyncPlayEndSec(song.play_end_sec ?? null);
  };

  const handleSaveSongSync = async (song: AuditionSongRecord) => {
    setSyncSaving(true);
    try {
      const updated = await dataService.upsertAuditionSong(teacherId, {
        id: song.id,
        title: song.title,
        artist: song.artist,
        vibe: song.vibe,
        audio_url: song.audio_url,
        storage_path: song.storage_path,
        bpm: syncBpm,
        first_beat_offset_ms: syncFirstBeatMs,
        preview_start_sec: syncPreviewSec,
        play_end_sec: syncPlayEndSec,
        accent_hex: song.accent_hex,
        secondary_hex: song.secondary_hex,
        target_student_ids: song.target_student_ids ?? [],
        is_active: song.is_active !== false,
      });
      setSongs((prev) => prev.map((s) => (s.id === song.id ? updated : s)));
      setSyncSongId(null);
      onNotify?.(`Đã lưu căn nhịp cho bài "${updated.title}".`, 'success');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không lưu được căn nhịp bài hát.',
        'error'
      );
    } finally {
      setSyncSaving(false);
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

  // --- Avatar Handlers ---
  const handleUploadAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvUploading(true);
    try {
      const res = await dataService.uploadAuditionAvatarFile(teacherId, file);
      setAvModelUrl(res.modelUrl);
      setAvStoragePath(res.storagePath);
      setAvFileName(file.name);
      if (!avName.trim()) {
        setAvName(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
      }
      onNotify?.(`Đã nạp model 3D "${file.name}".`, 'success');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Tải model nhân vật lên thất bại.',
        'error'
      );
    } finally {
      setAvUploading(false);
    }
  };

  const handleSaveAvatar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!avName.trim()) {
      onNotify?.('Vui lòng nhập tên nhân vật / bộ trang phục.', 'error');
      return;
    }
    if (!avModelUrl.trim()) {
      onNotify?.('Vui lòng tải file .vrm/.glb hoặc dán URL model 3D.', 'error');
      return;
    }
    setAvSaving(true);
    try {
      const saved = await dataService.upsertAuditionAvatar(teacherId, {
        name: avName.trim(),
        subtitle:
          avSubtitle.trim() ||
          (avTier === 'basic'
            ? 'Trang phục cơ bản lớp học'
            : 'Đồ đẹp VIP · Bán cho học sinh'),
        model_url: avModelUrl.trim(),
        storage_path: avStoragePath,
        theme_color: avThemeColor,
        tier: avTier,
        price_coins: avTier === 'shop_premium' ? avPriceCoins : 0,
        unlocked_student_ids: avUnlockedStudentIds,
        is_active: true,
      });
      setAvatars((prev) => [saved, ...prev.filter((a) => a.id !== saved.id)]);
      setAvName('');
      setAvSubtitle('');
      setAvModelUrl('');
      setAvStoragePath(null);
      setAvFileName('');
      setAvUnlockedStudentIds([]);
      onNotify?.(`Đã lưu nhân vật "${saved.name}" vào Sàn Audition 3D!`, 'success');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không lưu được nhân vật 3D.',
        'error'
      );
    } finally {
      setAvSaving(false);
    }
  };

  const handleToggleAvatarUnlockStudent = async (
    av: AuditionAvatarAssetRecord,
    studentId: string
  ) => {
    if (!av.model_url) return;
    const prevIds = av.unlocked_student_ids ?? [];
    const nextIds = prevIds.includes(studentId)
      ? prevIds.filter((id) => id !== studentId)
      : [...prevIds, studentId];
    try {
      const updated = await dataService.upsertAuditionAvatar(teacherId, {
        id: av.id,
        name: av.name,
        subtitle: av.subtitle,
        model_url: av.model_url,
        storage_path: av.storage_path,
        theme_color: av.theme_color,
        tier: av.tier,
        price_coins: av.price_coins,
        unlocked_student_ids: nextIds,
        is_active: av.is_active !== false,
      });
      setAvatars((prev) => prev.map((a) => (a.id === av.id ? updated : a)));
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không cập nhật được quyền mở khóa đồ VIP.',
        'error'
      );
    }
  };

  const handleToggleAvatarActive = async (av: AuditionAvatarAssetRecord) => {
    if (!av.model_url) return;
    try {
      const updated = await dataService.upsertAuditionAvatar(teacherId, {
        id: av.id,
        name: av.name,
        subtitle: av.subtitle,
        model_url: av.model_url,
        storage_path: av.storage_path,
        theme_color: av.theme_color,
        tier: av.tier,
        price_coins: av.price_coins,
        unlocked_student_ids: av.unlocked_student_ids ?? [],
        is_active: av.is_active === false,
      });
      setAvatars((prev) => prev.map((a) => (a.id === av.id ? updated : a)));
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không cập nhật được trạng thái nhân vật.',
        'error'
      );
    }
  };

  const handleDeleteAvatar = async (av: AuditionAvatarAssetRecord) => {
    try {
      await dataService.deleteAuditionAvatar(av.id, av.storage_path);
      setAvatars((prev) => prev.filter((a) => a.id !== av.id));
      onNotify?.(`Đã xóa nhân vật "${av.name}".`, 'info');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không xóa được nhân vật.',
        'error'
      );
    }
  };

  // --- Dance Clip Handlers ---
  const handleUploadDanceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDcUploading(true);
    try {
      const res = await dataService.uploadAuditionDanceClipFile(teacherId, file);
      setDcClipUrl(res.clipUrl);
      setDcStoragePath(res.storagePath);
      setDcFileName(file.name);
      if (!dcTitle.trim()) {
        setDcTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
      }
      const inferred = inferAuditionDanceSlotFromFilename(file.name);
      if (inferred) {
        setDcSlot(inferred);
      }
      onNotify?.(`Đã nạp file MoCap "${file.name}".`, 'success');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Tải file điệu nhảy lên thất bại.',
        'error'
      );
    } finally {
      setDcUploading(false);
    }
  };

  const handleSaveDanceClip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dcTitle.trim()) {
      onNotify?.('Vui lòng nhập tên điệu nhảy.', 'error');
      return;
    }
    if (!dcClipUrl.trim()) {
      onNotify?.('Vui lòng tải file .vrma/.fbx hoặc dán URL điệu nhảy.', 'error');
      return;
    }
    setDcSaving(true);
    try {
      const saved = await dataService.upsertAuditionDanceClip(teacherId, {
        title: dcTitle.trim(),
        slot: dcSlot,
        clip_url: dcClipUrl.trim(),
        storage_path: dcStoragePath,
        is_active: true,
      });
      setDanceClips((prev) => [saved, ...prev.filter((d) => d.id !== saved.id)]);
      setDcTitle('');
      setDcClipUrl('');
      setDcStoragePath(null);
      setDcFileName('');
      onNotify?.(`Đã gán điệu nhảy "${saved.title}" cho slot "${saved.slot}"!`, 'success');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không lưu được điệu nhảy.',
        'error'
      );
    } finally {
      setDcSaving(false);
    }
  };

  const handleToggleDanceActive = async (clip: AuditionDanceClipRecord) => {
    try {
      const updated = await dataService.upsertAuditionDanceClip(teacherId, {
        id: clip.id,
        title: clip.title,
        slot: clip.slot,
        clip_url: clip.clip_url,
        storage_path: clip.storage_path,
        is_active: clip.is_active === false,
      });
      setDanceClips((prev) => prev.map((c) => (c.id === clip.id ? updated : c)));
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không cập nhật được trạng thái điệu nhảy.',
        'error'
      );
    }
  };

  const handleDeleteDanceClip = async (clip: AuditionDanceClipRecord) => {
    try {
      await dataService.deleteAuditionDanceClip(clip.id, clip.storage_path);
      setDanceClips((prev) => prev.filter((c) => c.id !== clip.id));
      onNotify?.(`Đã xóa điệu nhảy "${clip.title}".`, 'info');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không xóa được điệu nhảy.',
        'error'
      );
    }
  };

  const danceReport = useMemo(
    () =>
      buildAuditionDanceCatalogReport({
        manifestPack,
        teacherClips: danceClips,
        teacherSongs: songs,
      }),
    [manifestPack, danceClips, songs]
  );

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-indigo-950 via-purple-950 to-slate-900 border border-indigo-400/25 rounded-2xl p-4 sm:p-5 text-white space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-pink-300">
              <Disc3 className="w-4 h-4" />
              <span>Studio Sàn Nhảy Audition 3D (Chỉ Giáo viên quản lý)</span>
            </div>
            <h3 className="text-base sm:text-lg font-extrabold">
              Quản lý Nhạc sàn · Trang phục &amp; Cửa hàng VIP · Điệu nhảy MoCap
            </h3>
            <p className="text-xs text-slate-300 max-w-2xl">
              Học sinh mặc định dùng trang phục cơ bản và được tự chọn nhạc để nhảy. Chỉ giáo viên mới tải lên được nhân vật 3D (.vrm/.glb), mở bán đồ đẹp / cánh, và thiết lập điệu nhảy MoCap (.vrma/.fbx).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold tabular-nums">
            <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15">
              {songs.length} nhạc
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15">
              {avatars.length} nhân vật
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15">
              {danceReport.totals.totalActiveMoves} điệu nhảy
            </span>
          </div>
        </div>

        {/* 3 Studio Sub-tabs */}
        <div className="inline-flex flex-wrap gap-1.5 rounded-xl bg-black/30 p-1 border border-white/10">
          <button
            type="button"
            onClick={() => setStudioTab('songs')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
              studioTab === 'songs'
                ? 'bg-pink-500 text-white shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-white/10'
            }`}
          >
            <Music2 className="w-3.5 h-3.5" />
            <span>Nhạc sàn (MP3/URL)</span>
          </button>
          <button
            type="button"
            onClick={() => setStudioTab('avatars')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
              studioTab === 'avatars'
                ? 'bg-cyan-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-white/10'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Nhân vật &amp; Đồ bán (.vrm/.glb)</span>
          </button>
          <button
            type="button"
            onClick={() => setStudioTab('dances')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
              studioTab === 'dances'
                ? 'bg-amber-400 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-white/10'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Điệu nhảy MoCap (.vrma/.fbx)</span>
          </button>
          <button
            type="button"
            onClick={() => setStudioTab('analytics')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
              studioTab === 'analytics'
                ? 'bg-emerald-400 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-white/10'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Thống kê Audition</span>
          </button>
        </div>
      </div>

      {studioTab === 'songs' ? (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Form gửi bài nhạc */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--fc-ui-text)]">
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
                className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--fc-ui-divider)] focus:outline-none focus:border-indigo-500"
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
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[var(--fc-ui-divider)] focus:outline-none focus:border-indigo-500"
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
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[var(--fc-ui-divider)] focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Dual Upload or URL */}
            <div className="rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Nguồn âm thanh <span className="text-rose-500">*</span>
                </span>
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold transition-colors">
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

              <MascotLoadingWait pending={uploading} label="Đang tải tệp âm thanh lên." />

              {uploadedFileName ? (
                <div className="text-[11px] font-semibold text-[var(--fc-study-success-ink)] bg-[var(--fc-study-success-bg)] border border-[#168260]/25 rounded-lg px-2.5 py-1.5">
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
                className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--fc-ui-divider)] bg-white focus:outline-none focus:border-indigo-500"
              />

            </div>

            {/* Tự động nhận diện nhịp & điệp khúc (không yêu cầu căn nhịp thủ công) */}
            <div className="space-y-2">
              <div
                data-audition-auto-sync-status={autoSyncStatus}
                className={`rounded-xl border px-3 py-2.5 text-xs flex items-start gap-2 transition-colors ${
                  autoSyncStatus === 'ready'
                    ? 'bg-[var(--fc-study-success-bg)] border-[#168260]/25 text-[var(--fc-study-success-ink)]'
                    : autoSyncStatus === 'analyzing'
                      ? 'bg-[var(--fc-study-selected)] border-[var(--fc-study-selected-border)] text-[var(--fc-ui-text)]'
                      : 'bg-[var(--fc-study-workspace)] border-[var(--fc-ui-divider)] text-slate-600'
                }`}
              >
                {autoSyncStatus === 'analyzing' ? (
                  <Loader2 className="w-4 h-4 text-[var(--fc-study-primary)] animate-spin shrink-0 mt-0.5" />
                ) : autoSyncStatus === 'ready' ? (
                  <CheckCircle2 className="w-4 h-4 text-[var(--fc-study-success)] shrink-0 mt-0.5" />
                ) : (
                  <Sparkles className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 leading-snug">
                  {autoSyncStatus === 'analyzing' ? (
                    <span className="font-bold">Đang tự động phân tích nhịp nhạc...</span>
                  ) : autoSyncStatus === 'ready' ? (
                    <span>
                      <b className="text-[var(--fc-study-success-ink)]">Đã tự động căn nhịp:</b>{' '}
                      <span className="tabular-nums font-bold">{bpm} BPM</span> · Nhịp đầu{' '}
                      <span className="tabular-nums font-bold">
                        {(firstBeatMs / 1000).toFixed(2)}s
                      </span>
                      {previewStartSec > 0 ? (
                        <>
                          {' '}· Nghe thử{' '}
                          <span className="tabular-nums font-bold">
                            {Math.round(previewStartSec)}s
                          </span>
                        </>
                      ) : null}
                      {autoSyncConfidence > 0 ? (
                        <span className="text-[10.5px] text-[var(--fc-study-success-ink)]/80 ml-1">
                          ({Math.round(autoSyncConfidence * 100)}% ổn định)
                        </span>
                      ) : null}
                    </span>
                  ) : autoSyncStatus === 'fallback' ? (
                    <span>
                      Bài nhạc đã sẵn sàng — hệ thống sẽ <b>tự đồng bộ nhịp khi phát</b>.
                    </span>
                  ) : (
                    <span>
                      Hệ thống tự động nhận diện nhịp &amp; điệp khúc ngay khi tải bài hát — giáo viên không cần căn nhịp thủ công.
                    </span>
                  )}
                </div>
              </div>

              {audioUrl.trim() ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    data-audition-advanced-sync-toggle="true"
                    onClick={() => setShowAdvancedSync((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-[var(--fc-study-primary)] transition-colors"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>
                      {showAdvancedSync
                        ? 'Ẩn tinh chỉnh nhịp nâng cao'
                        : 'Tinh chỉnh nhịp nâng cao (không bắt buộc)'}
                    </span>
                  </button>

                  {showAdvancedSync ? (
                    <AuditionBeatSyncStudio
                      audioUrl={audioUrl}
                      bpm={bpm}
                      onBpmChange={setBpm}
                      firstBeatMs={firstBeatMs}
                      onFirstBeatMsChange={setFirstBeatMs}
                      previewStartSec={previewStartSec}
                      onPreviewStartSecChange={setPreviewStartSec}
                      playEndSec={playEndSec}
                      onPlayEndSecChange={setPlayEndSec}
                      quickBpmValues={QUICK_BPM_VALUES}
                    />
                  ) : null}
                </div>
              ) : null}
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
                        ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-ui-text)]'
                        : 'border-[var(--fc-ui-divider)] bg-white text-slate-700 hover:bg-[var(--fc-study-workspace)]'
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
                  <Users className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                  <span>Gửi tới học sinh</span>
                </span>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setTargetAll(true)}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      targetAll ? 'bg-white text-[var(--fc-study-primary)] shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Tất cả lớp
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetAll(false)}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      !targetAll ? 'bg-white text-[var(--fc-study-primary)] shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Chọn riêng ({selectedStudentIds.length})
                  </button>
                </div>
              </div>

              {!targetAll ? (
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
                  {students.map((st) => {
                    const checked = selectedStudentIds.includes(st.id);
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => toggleStudentTarget(st.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                          checked
                            ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                            : 'bg-white text-slate-700 border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-primary)]/45'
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
        <div className="lg:col-span-7 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-extrabold text-[var(--fc-ui-text)]">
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
            <div className="py-10 px-4 text-center rounded-xl border border-dashed border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/70 space-y-1.5">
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
                        ? 'bg-white border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-selected-border)]'
                        : 'bg-[var(--fc-study-workspace)] border-[var(--fc-ui-divider)]/80 opacity-65'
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
                          <span className="text-sm font-extrabold text-[var(--fc-ui-text)] truncate">
                            {song.title}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-[10.5px] font-extrabold tabular-nums">
                            {Number(song.bpm)} BPM
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold border bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[#168260]/25 tabular-nums">
                            {(song.first_beat_offset_ms ?? 0) > 0
                              ? `Nhịp tự động · ${(Number(song.first_beat_offset_ms ?? 0) / 1000).toFixed(2)}s`
                              : 'Tự động nhịp'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10.5px] font-semibold">
                            {targetCount === 0
                              ? 'Tất cả HS'
                              : `${targetCount} HS được chọn`}
                          </span>
                          {song.play_end_sec != null && song.play_end_sec >= 30 ? (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[#85520A]/25 text-[10.5px] font-bold tabular-nums">
                              Kết thúc @ {Math.round(song.play_end_sec)}s
                            </span>
                          ) : null}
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
                        onClick={() => (syncSongId === song.id ? setSyncSongId(null) : openSongSync(song))}
                        title="Tinh chỉnh nhịp nâng cao (không bắt buộc)"
                        aria-label="Tinh chỉnh nhịp nâng cao"
                        className={`p-2 rounded-lg border transition-colors ${
                          syncSongId === song.id
                            ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                            : 'bg-[var(--fc-study-workspace)] text-slate-500 border-[var(--fc-ui-divider)] hover:text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]'
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(song)}
                        title={isActive ? 'Tạm ẩn khỏi học sinh' : 'Hiện lại cho học sinh'}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                          isActive
                            ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[#168260]/25 hover:bg-[var(--fc-study-success-bg)]'
                            : 'bg-slate-100 text-slate-600 border-[var(--fc-ui-divider)] hover:bg-slate-200'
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
                        className="p-2 rounded-lg text-slate-400 hover:text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)] transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {syncSongId === song.id ? (
                      <div className="basis-full w-full space-y-2.5 pt-1">
                        <AuditionBeatSyncStudio
                          audioUrl={song.audio_url}
                          bpm={syncBpm}
                          onBpmChange={setSyncBpm}
                          firstBeatMs={syncFirstBeatMs}
                          onFirstBeatMsChange={setSyncFirstBeatMs}
                          previewStartSec={syncPreviewSec}
                          onPreviewStartSecChange={setSyncPreviewSec}
                          playEndSec={syncPlayEndSec}
                          onPlayEndSecChange={setSyncPlayEndSec}
                          quickBpmValues={QUICK_BPM_VALUES}
                        />
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setSyncSongId(null)}
                            className="px-3 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white text-xs font-bold text-slate-600 hover:bg-[var(--fc-study-workspace)]"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={syncSaving}
                            onClick={() => void handleSaveSongSync(song)}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-60 text-white text-xs font-extrabold"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{syncSaving ? 'Đang lưu...' : 'Lưu căn nhịp'}</span>
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      ) : null}

      {studioTab === 'avatars' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Form thêm Nhân vật / Trang phục (.vrm/.glb) */}
          <form
            onSubmit={handleSaveAvatar}
            className="lg:col-span-5 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--fc-ui-text)]">
                <Plus className="w-4 h-4 text-cyan-600" />
                <span>Tải Nhân vật / Trang phục 3D</span>
              </div>
              <span className="text-[11px] font-bold text-slate-500">.vrm / .glb ≤ 25 MB</span>
            </div>

            {/* Quick-fill 2 bộ VIP có sẵn để giáo viên mở bán cho HS */}
            <div className="rounded-xl bg-[var(--fc-study-pending-bg)] border border-[#85520A]/25 p-2.5 space-y-1.5">
              <div className="text-[11px] font-extrabold text-[var(--fc-study-pending)]">
                Mở bán nhanh bộ VIP tích hợp sẵn (nếu muốn mở khóa cho HS):
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAvName('Vita · Cyber Idol');
                    setAvSubtitle('Đồ đẹp VIP · Mở bán tại Shop');
                    setAvModelUrl(`${AUDITION_MODELS_RELEASE_BASE}/vita.vrm`);
                    setAvStoragePath(null);
                    setAvThemeColor('#ec4899');
                    setAvTier('shop_premium');
                    setAvPriceCoins(500);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#85520A]/30 text-[11px] font-bold text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)]"
                >
                  + Vita Cyber VIP (2.000 ★)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAvName('Victoria · Pop Star');
                    setAvSubtitle('Đồ đẹp VIP · Mở bán tại Shop');
                    setAvModelUrl(`${AUDITION_MODELS_RELEASE_BASE}/victoria.vrm`);
                    setAvStoragePath(null);
                    setAvThemeColor('#a855f7');
                    setAvTier('shop_premium');
                    setAvPriceCoins(600);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#85520A]/30 text-[11px] font-bold text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)]"
                >
                  + Victoria Pop Star (2.400 ★)
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tên nhân vật / bộ đồ <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={avName}
                  onChange={(e) => setAvName(e.target.value)}
                  placeholder="Ví dụ: Áo khoác Idol hoặc Bộ Cánh Hoàng Gia"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--fc-ui-divider)] focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mô tả ngắn
                </label>
                <input
                  type="text"
                  value={avSubtitle}
                  onChange={(e) => setAvSubtitle(e.target.value)}
                  placeholder="Đồ cơ bản lớp học hoặc Đồ VIP có cánh..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[var(--fc-ui-divider)] focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    File 3D (.vrm / .glb) <span className="text-rose-500">*</span>
                  </span>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-bold transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{avUploading ? 'Đang tải...' : 'Tải file .vrm / .glb'}</span>
                    <input
                      type="file"
                      accept=".vrm,.glb"
                      onChange={handleUploadAvatarFile}
                      disabled={avUploading}
                      className="sr-only"
                    />
                  </label>
                </div>
                {avFileName ? (
                  <div className="text-[11px] font-semibold text-[var(--fc-study-success-ink)] bg-[var(--fc-study-success-bg)] border border-[#168260]/25 rounded-lg px-2.5 py-1">
                    Đã nạp: {avFileName}
                  </div>
                ) : null}
                <input
                  type="text"
                  value={avModelUrl}
                  onChange={(e) => {
                    setAvModelUrl(e.target.value);
                    setAvStoragePath(null);
                    setAvFileName('');
                  }}
                  placeholder="Hoặc dán URL .vrm/.glb (hỗ trợ GitHub Release https://github.com/thangloinvy/.../releases/download/...)"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--fc-ui-divider)] bg-white focus:outline-none focus:border-cyan-500"
                />
                <p className="text-[11px] text-slate-500">
                  Mẹo nhẹ máy: có thể upload .vrm / .glb / .vrma / .mp3 lên GitHub Release rồi dán link vào đây — web tự động đi qua proxy chống lỗi CORS và cache CDN 1 năm.
                </p>
              </div>

              {/* Phân loại Cơ bản vs Đồ đẹp / Bán Shop */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  Phân loại trang phục
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAvTier('basic')}
                    className={`p-2.5 rounded-xl border text-left text-xs transition-all ${
                      avTier === 'basic'
                        ? 'border-emerald-500 bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] font-bold'
                        : 'border-[var(--fc-ui-divider)] bg-white text-slate-600'
                    }`}
                  >
                    <div className="font-extrabold">Cơ bản · Miễn phí</div>
                    <div className="text-[10.5px] opacity-80">Mọi HS dùng ngay</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvTier('shop_premium')}
                    className={`p-2.5 rounded-xl border text-left text-xs transition-all ${
                      avTier === 'shop_premium'
                        ? 'border-amber-500 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] font-bold'
                        : 'border-[var(--fc-ui-divider)] bg-white text-slate-600'
                    }`}
                  >
                    <div className="font-extrabold">Đồ VIP / Cánh · Bán</div>
                    <div className="text-[10.5px] opacity-80">Khóa chờ mở bán</div>
                  </button>
                </div>
              </div>

              {avTier === 'shop_premium' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Giá bán tham khảo (Xu)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      step={50}
                      value={avPriceCoins}
                      onChange={(e) => setAvPriceCoins(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-[var(--fc-ui-divider)] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Màu nhận diện
                    </label>
                    <div className="flex items-center gap-1.5 pt-1">
                      {AVATAR_COLOR_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setAvThemeColor(hex)}
                          className={`w-6 h-6 rounded-full border-2 ${
                            avThemeColor === hex ? 'border-slate-900 scale-110' : 'border-white'
                          }`}
                          style={{ backgroundColor: hex }}
                          aria-label={`Chọn màu ${hex}`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}

              {avTier === 'shop_premium' && students.length > 0 ? (
                <div className="space-y-1.5 pt-1 border-t border-slate-100">
                  <div className="text-xs font-bold text-slate-700">
                    Mở khóa sẵn cho học sinh đã mua ({avUnlockedStudentIds.length}):
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
                    {students.map((st) => {
                      const checked = avUnlockedStudentIds.includes(st.id);
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() =>
                            setAvUnlockedStudentIds((prev) =>
                              prev.includes(st.id)
                                ? prev.filter((id) => id !== st.id)
                                : [...prev, st.id]
                            )
                          }
                          className={`px-2 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                            checked
                              ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                              : 'bg-white text-slate-700 border-[var(--fc-ui-divider)]'
                          }`}
                        >
                          {st.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={avSaving || avUploading}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 hover:brightness-110 disabled:opacity-60 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              <UserCheck className="w-4 h-4" />
              <span>{avSaving ? 'Đang lưu...' : 'Lưu nhân vật lên Sàn Audition'}</span>
            </button>
          </form>

          {/* Danh sách nhân vật & Mở khóa đồ bán cho HS */}
          <div className="lg:col-span-7 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-extrabold text-[var(--fc-ui-text)]">
                Kho Nhân vật &amp; Đồ VIP của Giáo viên ({avatars.length})
              </h4>
              <span className="text-[11px] text-slate-500">
                Mặc định HS chỉ mặc Shibu cơ bản (không cánh)
              </span>
            </div>

            {loading ? (
              <div className="py-10 text-center text-xs text-slate-500">Đang tải...</div>
            ) : avatars.length === 0 ? (
              <div className="py-10 px-4 text-center rounded-xl border border-dashed border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/70 space-y-1.5">
                <UserCheck className="w-7 h-7 text-slate-400 mx-auto" />
                <div className="text-xs font-bold text-slate-700">
                  Chưa có nhân vật riêng nào từ Giáo viên
                </div>
                <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                  Học sinh hiện chỉ thấy 2 lựa chọn đồ cơ bản Shibu và 2 bộ VIP bị khóa (Vita, Victoria). Giáo viên có thể tải model .vrm/.glb mới hoặc mở bán Vita/Victoria ở khung bên trái.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {avatars.map((av) => {
                  const isActive = av.is_active !== false;
                  const unlockedIds = av.unlocked_student_ids ?? [];
                  return (
                    <div
                      key={av.id}
                      className={`rounded-xl border p-3.5 space-y-2.5 ${
                        isActive ? 'bg-white border-[var(--fc-ui-divider)]' : 'bg-[var(--fc-study-workspace)] border-[var(--fc-ui-divider)]/80 opacity-65'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-4 h-4 rounded-full shrink-0 border border-slate-300"
                            style={{ backgroundColor: av.theme_color }}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-extrabold text-[var(--fc-ui-text)] truncate">
                                {av.name}
                              </span>
                              {av.tier === 'basic' ? (
                                <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[#168260]/25 text-[10.5px] font-bold">
                                  Cơ bản · Miễn phí
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[#85520A]/25 text-[10.5px] font-bold">
                                  <Coins className="w-3 h-3" />
                                  <span>Đồ bán · {av.price_coins.toLocaleString('vi-VN')} ★</span>
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 truncate">{av.subtitle}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleToggleAvatarActive(av)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold ${
                              isActive
                                ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[#168260]/25'
                                : 'bg-slate-100 text-slate-600 border-[var(--fc-ui-divider)]'
                            }`}
                          >
                            {isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                            <span>{isActive ? 'Đang mở' : 'Đang ẩn'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteAvatar(av)}
                            aria-label={`Xóa nhân vật ${av.name}`}
                            className="p-2 rounded-lg text-slate-400 hover:text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {av.tier === 'shop_premium' && students.length > 0 ? (
                        <div className="pt-2 border-t border-slate-100 space-y-1.5">
                          <div className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                            <Lock className="w-3 h-3 text-[var(--fc-study-pending)]" />
                            <span>Bấm tên học sinh để Mở khóa / Thu hồi sau khi HS mua ({unlockedIds.length} HS đã mở):</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {students.map((st) => {
                              const unlocked = unlockedIds.includes(st.id);
                              return (
                                <button
                                  key={st.id}
                                  type="button"
                                  onClick={() => void handleToggleAvatarUnlockStudent(av, st.id)}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border transition-colors ${
                                    unlocked
                                      ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                                      : 'bg-[var(--fc-study-workspace)] text-slate-600 border-[var(--fc-ui-divider)] hover:border-[#85520A]/30'
                                  }`}
                                >
                                  {unlocked ? <Unlock className="w-3 h-3" /> : <Check className="w-3 h-3 opacity-30" />}
                                  <span>{st.name}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {studioTab === 'dances' ? (
        <div className="space-y-5">
          <TeacherAuditionDanceReport report={danceReport} />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Form thêm Điệu nhảy MoCap (.vrma/.fbx) */}
          <form
            onSubmit={handleSaveDanceClip}
            className="lg:col-span-5 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--fc-ui-text)]">
                <Plus className="w-4 h-4 text-[var(--fc-study-pending)]" />
                <span>Tải Điệu nhảy MoCap (.vrma / .fbx)</span>
              </div>
              <span className="text-[11px] font-bold text-slate-500">≤ 15 MB</span>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tên điệu nhảy <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={dcTitle}
                  onChange={(e) => setDcTitle(e.target.value)}
                  placeholder="Ví dụ: HipHop Wave K-Pop"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--fc-ui-divider)] focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Gán vào trạng thái nhảy (Slot)
                </label>
                <select
                  value={dcSlot}
                  onChange={(e) => setDcSlot(e.target.value as AuditionDanceSlot)}
                  className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-[var(--fc-ui-divider)] bg-white focus:outline-none focus:border-amber-500"
                >
                  {DANCE_SLOT_OPTIONS.map((opt) => (
                    <option key={opt.slot} value={opt.slot}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  {DANCE_SLOT_OPTIONS.find((o) => o.slot === dcSlot)?.hint}
                </p>
              </div>

              <div className="rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    File MoCap (.vrma / Mixamo .fbx) <span className="text-rose-500">*</span>
                  </span>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending)] text-white text-xs font-extrabold transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{dcUploading ? 'Đang tải...' : 'Tải .vrma / .fbx'}</span>
                    <input
                      type="file"
                      accept=".vrma,.fbx"
                      onChange={handleUploadDanceFile}
                      disabled={dcUploading}
                      className="sr-only"
                    />
                  </label>
                </div>
                {dcFileName ? (
                  <div className="text-[11px] font-semibold text-[var(--fc-study-success-ink)] bg-[var(--fc-study-success-bg)] border border-[#168260]/25 rounded-lg px-2.5 py-1">
                    Đã nạp: {dcFileName}
                  </div>
                ) : null}
                <input
                  type="url"
                  value={dcClipUrl}
                  onChange={(e) => {
                    setDcClipUrl(e.target.value);
                    setDcStoragePath(null);
                    setDcFileName('');
                  }}
                  placeholder="Hoặc dán URL .vrma/.fbx (https://...)"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--fc-ui-divider)] bg-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={dcSaving || dcUploading}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-pink-600 hover:brightness-110 disabled:opacity-60 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              <Sparkles className="w-4 h-4" />
              <span>{dcSaving ? 'Đang lưu...' : 'Áp dụng điệu nhảy cho cả lớp'}</span>
            </button>
          </form>

          {/* Danh sách Điệu nhảy MoCap giáo viên quản lý */}
          <div className="lg:col-span-7 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-extrabold text-[var(--fc-ui-text)]">
                Điệu nhảy MoCap đang cấu hình ({danceClips.length})
              </h4>
              <span className="text-[11px] text-slate-500">
                Tự động ghi đè lên 6 điệu mặc định của sàn nhảy
              </span>
            </div>

            {loading ? (
              <div className="py-10 text-center text-xs text-slate-500">Đang tải...</div>
            ) : danceClips.length === 0 ? (
              <div className="py-10 px-4 text-center rounded-xl border border-dashed border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/70 space-y-1.5">
                <Sparkles className="w-7 h-7 text-slate-400 mx-auto" />
                <div className="text-xs font-bold text-slate-700">
                  Đang chạy trọn bộ 14 điệu MoCap (.vrma) tích hợp sẵn (6 cơ bản + 8 điệu mới trên GitHub Release)
                </div>
                <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                  Học sinh không thể tự tải điệu nhảy lên. Giáo viên chỉ cần tải file .vrma hoặc Mixamo .fbx ở khung bên trái nếu muốn ghi đè riêng một slot cụ thể.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {danceClips.map((clip) => {
                  const isActive = clip.is_active !== false;
                  const slotMeta = DANCE_SLOT_OPTIONS.find((o) => o.slot === clip.slot);
                  return (
                    <div
                      key={clip.id}
                      className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                        isActive ? 'bg-white border-[var(--fc-ui-divider)]' : 'bg-[var(--fc-study-workspace)] border-[var(--fc-ui-divider)]/80 opacity-65'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-extrabold text-[var(--fc-ui-text)] truncate">
                            {clip.title}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[#85520A]/25 text-[10.5px] font-extrabold uppercase">
                            {clip.slot}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {slotMeta?.label ?? clip.slot}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleDanceActive(clip)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold ${
                            isActive
                              ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[#168260]/25'
                              : 'bg-slate-100 text-slate-600 border-[var(--fc-ui-divider)]'
                          }`}
                        >
                          {isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          <span>{isActive ? 'Đang áp dụng' : 'Tạm tắt'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteDanceClip(clip)}
                          aria-label={`Xóa điệu nhảy ${clip.title}`}
                          className="p-2 rounded-lg text-slate-400 hover:text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]"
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
      ) : null}

      {studioTab === 'analytics' ? (
        <TeacherAuditionAnalyticsPanel students={students} />
      ) : null}
    </div>
  );
};
