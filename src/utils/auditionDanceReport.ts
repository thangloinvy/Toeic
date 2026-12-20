import type {
  AuditionDanceClipRecord,
  AuditionSongRecord,
} from '../types';
import type { AuditionSongArcPhase } from './auditionChoreographyDirector';
import type { AuditionAnimationManifestPack } from './mixamoVrmRetarget';
import {
  AUDITION_TRACKS,
  type AuditionDanceState,
} from './vocabAuditionEngine';

const RELEASE_DANCES_BASE =
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/audition-dances-v1';

/**
 * Synchronous mirror of `public/models/audition/animations/manifest.json`
 * so the teacher report renders immediately even before the manifest fetch resolves.
 */
export const DEFAULT_AUDITION_MANIFEST_PACK: AuditionAnimationManifestPack = {
  clips: {
    idle: '/models/audition/animations/idle.vrma',
    groove: '/models/audition/animations/groove.vrma',
    great: '/models/audition/animations/great.vrma',
    perfect: '/models/audition/animations/perfect.vrma',
    fever: '/models/audition/animations/fever.vrma',
    miss: '/models/audition/animations/miss.vrma',
  },
  variants: {
    groove: [
      `${RELEASE_DANCES_BASE}/charleston.vrma`,
      `${RELEASE_DANCES_BASE}/lindy_hop.vrma`,
    ],
    great: [
      `${RELEASE_DANCES_BASE}/dance_twist.vrma`,
      `${RELEASE_DANCES_BASE}/macarena.vrma`,
    ],
    perfect: [
      `${RELEASE_DANCES_BASE}/pirouette.vrma`,
      `${RELEASE_DANCES_BASE}/salsa_spin.vrma`,
    ],
    fever: [
      `${RELEASE_DANCES_BASE}/breakdance.vrma`,
      `${RELEASE_DANCES_BASE}/jump_twist.vrma`,
    ],
  },
};

export interface AuditionDanceSlotMeta {
  slot: AuditionDanceState;
  label: string;
  triggerRule: string;
  energyTier: 'low' | 'mid' | 'high' | 'peak' | 'recover';
}

export const AUDITION_DANCE_SLOT_META: readonly AuditionDanceSlotMeta[] = [
  {
    slot: 'idle',
    label: 'Chờ nhịp (Idle)',
    triggerRule: 'Nhạc chờ đầu game (Intro 4 nhịp đầu) & phòng thử đồ',
    energyTier: 'low',
  },
  {
    slot: 'groove',
    label: 'Groove (Nền)',
    triggerRule: 'Nhảy nền xuyên suốt bài, Intro sau nhịp 4 & khi mới vào Verse',
    energyTier: 'mid',
  },
  {
    slot: 'great',
    label: 'Great (Chuẩn)',
    triggerRule: 'Khi đạt COOL / GREAT hoặc Groove kèm Combo ≥ 2 ở Điệp khúc',
    energyTier: 'high',
  },
  {
    slot: 'perfect',
    label: 'Perfect (Hoàn hảo)',
    triggerRule: 'Khi đạt PERFECT, Outro ăn mừng (Combo < 3) & Great ở Finish Move',
    energyTier: 'peak',
  },
  {
    slot: 'fever',
    label: 'Fever (Bùng nổ)',
    triggerRule: 'Khi Combo ≥ 4 (FEVER), Perfect trong Điệp khúc/Finish Move & Outro',
    energyTier: 'peak',
  },
  {
    slot: 'miss',
    label: 'Miss (Trượt nhịp)',
    triggerRule: 'Động tác hụt nhịp khi gõ sai phím hoặc quá giờ',
    energyTier: 'recover',
  },
] as const;

const AUDITION_DANCE_FILE_META: Readonly<
  Record<string, { name: string; styleNote: string }>
> = {
  'idle.vrma': { name: 'Đứng nhún chờ nhịp', styleNote: 'Khởi động nhẹ nhàng đầu bài & sảnh chờ' },
  'groove.vrma': { name: 'Groove Cơ bản', styleNote: 'Nhún nhịp đều đặn theo BPM bài hát' },
  'charleston.vrma': { name: 'Charleston', styleNote: 'Bước chân xoay sôi động cổ điển' },
  'lindy_hop.vrma': { name: 'Lindy Hop', styleNote: 'Swing tung chân giàu năng lượng' },
  'great.vrma': { name: 'Great Cơ bản', styleNote: 'Nhịp bật hông vui nhộn khi gõ chuẩn' },
  'dance_twist.vrma': { name: 'Dance Twist', styleNote: 'Xoắn hông & vai nhanh theo phách' },
  'macarena.vrma': { name: 'Macarena', styleNote: 'Chuỗi động tác tay vui nhộn, dễ nhớ' },
  'perfect.vrma': { name: 'Perfect Cơ bản', styleNote: 'Xoay người tự tin khi trúng vạch vàng' },
  'pirouette.vrma': { name: 'Pirouette', styleNote: 'Xoay trục nghệ thuật mượt mà' },
  'salsa_spin.vrma': { name: 'Salsa Spin', styleNote: 'Xoay Salsa Latin tốc độ cao' },
  'fever.vrma': { name: 'Fever Cơ bản', styleNote: 'Bùng nổ sân khấu khi giữ chuỗi Combo' },
  'breakdance.vrma': { name: 'Breakdance', styleNote: 'Vũ đạo sàn nhảy đỉnh cao, mãn nhãn' },
  'jump_twist.vrma': { name: 'Jump Twist', styleNote: 'Bật nhảy xoay trên không đầy năng lượng' },
  'miss.vrma': { name: 'Trượt nhịp (Miss)', styleNote: 'Động tác hụt nhẹ để phản hồi trực quan' },
};

export interface AuditionDanceMoveItem {
  id: string;
  name: string;
  filename: string;
  url: string;
  source: 'builtin_local' | 'github_release' | 'teacher_custom';
  sourceLabel: string;
  role: 'primary' | 'variant' | 'teacher_override';
  status: 'active' | 'shadowed';
  styleNote: string;
}

export interface AuditionDanceSlotReport {
  slot: AuditionDanceState;
  label: string;
  triggerRule: string;
  energyTier: AuditionDanceSlotMeta['energyTier'];
  overriddenByTeacher: boolean;
  activeMoves: AuditionDanceMoveItem[];
  shadowedMoves: AuditionDanceMoveItem[];
}

export interface AuditionSongArcGuideItem {
  phase: AuditionSongArcPhase;
  title: string;
  windowLabel: string;
  slotsUsed: AuditionDanceState[];
  behaviorSummary: string;
  featuredMoves: string[];
}

export interface AuditionSongDanceUsageRow {
  id: string;
  title: string;
  sourceType: 'teacher' | 'builtin';
  bpm: number;
  isActive: boolean;
  danceTimeScaleNormal: number;
  tempoBandLabel: string;
  activeMoveCount: number;
  rotationSummary: string;
  featuredMoves: string[];
}

export interface AuditionDanceCatalogReport {
  totals: {
    totalActiveMoves: number;
    builtInCoreCount: number;
    githubReleaseCount: number;
    teacherCustomCount: number;
    overriddenSlotCount: number;
    coveredSlotCount: number;
    totalSongsCount: number;
    teacherSongsCount: number;
    builtInSongsCount: number;
  };
  slots: AuditionDanceSlotReport[];
  arcGuide: AuditionSongArcGuideItem[];
  songUsages: AuditionSongDanceUsageRow[];
}

function extractFilename(url: string): string {
  const clean = url.split('?')[0].split('#')[0];
  const last = clean.split('/').pop() ?? clean;
  try {
    return decodeURIComponent(last).trim();
  } catch {
    return last.trim();
  }
}

function humanizeDanceFilename(filename: string): string {
  return filename
    .replace(/\.(vrma|fbx)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function describeBuiltInMove(
  url: string,
  slot: AuditionDanceState,
  role: 'primary' | 'variant',
  status: 'active' | 'shadowed',
  idx: number
): AuditionDanceMoveItem {
  const filename = extractFilename(url);
  const lower = filename.toLowerCase();
  const isRelease = /^https?:\/\//i.test(url) && url.includes('github.com');
  const meta = AUDITION_DANCE_FILE_META[lower];
  return {
    id: `${slot}:${role}:${idx}:${lower}`,
    name: meta?.name ?? humanizeDanceFilename(filename),
    filename,
    url,
    source: isRelease ? 'github_release' : 'builtin_local',
    sourceLabel: isRelease ? 'GitHub Release (mới)' : 'Cơ bản nội bộ',
    role,
    status,
    styleNote: meta?.styleNote ?? 'Điệu nhảy tích hợp sẵn trên sân khấu 3D',
  };
}

function getTempoBandLabel(bpm: number): string {
  if (bpm < 90) return 'Chậm rãi';
  if (bpm <= 109) return 'Vừa nhịp Pop';
  if (bpm <= 125) return 'Sôi động';
  return 'Cực nhanh Club';
}

export function buildAuditionDanceCatalogReport(params: {
  manifestPack?: AuditionAnimationManifestPack | null;
  teacherClips?: readonly AuditionDanceClipRecord[];
  teacherSongs?: readonly AuditionSongRecord[];
}): AuditionDanceCatalogReport {
  const hasLivePack =
    params.manifestPack &&
    (Object.keys(params.manifestPack.clips ?? {}).length > 0 ||
      Object.keys(params.manifestPack.variants ?? {}).length > 0);
  const pack = hasLivePack ? params.manifestPack! : DEFAULT_AUDITION_MANIFEST_PACK;

  const activeTeacherBySlot = new Map<AuditionDanceState, AuditionDanceClipRecord[]>();
  for (const clip of params.teacherClips ?? []) {
    if (clip.is_active === false || !clip.clip_url) continue;
    const list = activeTeacherBySlot.get(clip.slot) ?? [];
    list.push(clip);
    activeTeacherBySlot.set(clip.slot, list);
  }

  let builtInCoreCount = 0;
  let githubReleaseCount = 0;
  let teacherCustomCount = 0;
  let overriddenSlotCount = 0;
  let coveredSlotCount = 0;

  const slots: AuditionDanceSlotReport[] = AUDITION_DANCE_SLOT_META.map((meta) => {
    const builtInCandidates: Array<{ url: string; role: 'primary' | 'variant' }> = [];
    const primaryUrl = pack.clips?.[meta.slot];
    if (primaryUrl) {
      builtInCandidates.push({ url: primaryUrl, role: 'primary' });
    }
    for (const vUrl of pack.variants?.[meta.slot] ?? []) {
      if (vUrl && !builtInCandidates.some((c) => c.url === vUrl)) {
        builtInCandidates.push({ url: vUrl, role: 'variant' });
      }
    }

    const teacherOverrides = activeTeacherBySlot.get(meta.slot) ?? [];
    const overriddenByTeacher = teacherOverrides.length > 0;
    const activeMoves: AuditionDanceMoveItem[] = [];
    const shadowedMoves: AuditionDanceMoveItem[] = [];

    if (overriddenByTeacher) {
      overriddenSlotCount += 1;
      // Mirrors Audition3DStage.tsx: active teacher clip overrides primary + variants for that slot
      teacherOverrides.forEach((clip, idx) => {
        const filename = extractFilename(clip.clip_url);
        activeMoves.push({
          id: `teacher:${clip.id}:${idx}`,
          name: clip.title.trim() || humanizeDanceFilename(filename),
          filename,
          url: clip.clip_url,
          source: 'teacher_custom',
          sourceLabel: 'GV tải lên (ghi đè)',
          role: 'teacher_override',
          status: 'active',
          styleNote: `Điệu tùy chỉnh do giáo viên gán cho slot ${meta.slot.toUpperCase()}`,
        });
        teacherCustomCount += 1;
      });
      builtInCandidates.forEach((c, idx) => {
        shadowedMoves.push(describeBuiltInMove(c.url, meta.slot, c.role, 'shadowed', idx));
      });
    } else {
      builtInCandidates.forEach((c, idx) => {
        const item = describeBuiltInMove(c.url, meta.slot, c.role, 'active', idx);
        activeMoves.push(item);
        if (item.source === 'github_release') githubReleaseCount += 1;
        else builtInCoreCount += 1;
      });
    }

    if (activeMoves.length > 0) coveredSlotCount += 1;

    return {
      slot: meta.slot,
      label: meta.label,
      triggerRule: meta.triggerRule,
      energyTier: meta.energyTier,
      overriddenByTeacher,
      activeMoves,
      shadowedMoves,
    };
  });

  const totalActiveMoves = builtInCoreCount + githubReleaseCount + teacherCustomCount;
  const movesBySlot = (slot: AuditionDanceState): string[] =>
    (slots.find((s) => s.slot === slot)?.activeMoves ?? []).map((m) => m.name);

  const arcGuide: AuditionSongArcGuideItem[] = [
    {
      phase: 'intro',
      title: '1. Intro (Mở màn)',
      windowLabel: '8 phách đầu',
      slotsUsed: ['idle', 'groove'],
      behaviorSummary: 'Nhân vật nhìn nhau chào rồi xoay về camera, khởi động từ Idle sang Groove.',
      featuredMoves: [...movesBySlot('idle').slice(0, 1), ...movesBySlot('groove').slice(0, 2)],
    },
    {
      phase: 'verse',
      title: '2. Verse (Dẫn nhịp)',
      windowLabel: '0% – 26% bài',
      slotsUsed: ['groove', 'great', 'perfect'],
      behaviorSummary: 'Xoay vòng đều giữa các biến thể Groove/Great theo từng lượt gõ để tránh lặp.',
      featuredMoves: [...movesBySlot('groove'), ...movesBySlot('great')].slice(0, 4),
    },
    {
      phase: 'buildup',
      title: '3. Buildup (Tăng tốc)',
      windowLabel: '26% – 34% bài',
      slotsUsed: ['groove', 'great', 'perfect'],
      behaviorSummary: 'Đẩy năng lượng đèn sân khấu và chuẩn bị chuyển sang cao trào Điệp khúc.',
      featuredMoves: movesBySlot('great').slice(0, 3),
    },
    {
      phase: 'chorus',
      title: '4. Chorus (Điệp khúc)',
      windowLabel: '34%–58% & 68%–85%',
      slotsUsed: ['great', 'perfect', 'fever'],
      behaviorSummary: 'Tự nâng cấp bậc động tác khi giữ Combo ≥ 2; kích hoạt Unison đồng bộ với đối thủ khi Combo ≥ 3 hoặc Fever.',
      featuredMoves: [...movesBySlot('perfect'), ...movesBySlot('fever')].slice(0, 4),
    },
    {
      phase: 'finish_move',
      title: '5. Finish Move (Cao trào)',
      windowLabel: '15% cuối bài',
      slotsUsed: ['perfect', 'fever'],
      behaviorSummary: 'Ưu tiên biến thể biểu diễn nhào lộn / xoay trục (Pirouette, Salsa Spin, Breakdance, Jump Twist).',
      featuredMoves: [...movesBySlot('perfect').slice(-2), ...movesBySlot('fever').slice(-2)],
    },
    {
      phase: 'outro',
      title: '6. Outro (Kết màn)',
      windowLabel: 'Kết thúc bài',
      slotsUsed: ['perfect', 'fever'],
      behaviorSummary: 'Cả hai nhân vật đồng bộ động tác chào kết và giữ tư thế ăn mừng trọn bài.',
      featuredMoves: [...movesBySlot('perfect').slice(0, 1), ...movesBySlot('fever').slice(0, 1)],
    },
  ];

  const showcaseMoves = Array.from(
    new Set([
      ...movesBySlot('groove').slice(-1),
      ...movesBySlot('great').slice(-1),
      ...movesBySlot('perfect').slice(-1),
      ...movesBySlot('fever').slice(-2),
    ])
  ).filter(Boolean);

  const rotationSummary =
    overriddenSlotCount > 0
      ? `Tự động xoay vòng ${totalActiveMoves} điệu (${overriddenSlotCount} slot dùng điệu GV tùy chỉnh)`
      : `Tự động xoay vòng ${totalActiveMoves} điệu · CrossFade mượt & Unison ở Điệp khúc`;

  const teacherSongRows: AuditionSongDanceUsageRow[] = (params.teacherSongs ?? []).map((song) => {
    const safeBpm = Math.round(Math.max(58, Math.min(200, Number(song.bpm) || 110)) * 100) / 100;
    return {
      id: `teacher:${song.id}`,
      title: song.title,
      sourceType: 'teacher',
      bpm: safeBpm,
      isActive: song.is_active !== false,
      danceTimeScaleNormal: Math.round(Math.min(2.25, Math.max(0.45, safeBpm / 100)) * 100) / 100,
      tempoBandLabel: getTempoBandLabel(safeBpm),
      activeMoveCount: totalActiveMoves,
      rotationSummary,
      featuredMoves: showcaseMoves,
    };
  });

  const builtInSongRows: AuditionSongDanceUsageRow[] = AUDITION_TRACKS.map((track) => ({
    id: track.id,
    title: track.title,
    sourceType: 'builtin',
    bpm: track.bpm,
    isActive: true,
    danceTimeScaleNormal: Math.round(Math.min(2.25, Math.max(0.45, track.bpm / 100)) * 100) / 100,
    tempoBandLabel: getTempoBandLabel(track.bpm),
    activeMoveCount: totalActiveMoves,
    rotationSummary,
    featuredMoves: showcaseMoves,
  }));

  const songUsages = [...teacherSongRows, ...builtInSongRows];

  return {
    totals: {
      totalActiveMoves,
      builtInCoreCount,
      githubReleaseCount,
      teacherCustomCount,
      overriddenSlotCount,
      coveredSlotCount,
      totalSongsCount: songUsages.length,
      teacherSongsCount: teacherSongRows.length,
      builtInSongsCount: builtInSongRows.length,
    },
    slots,
    arcGuide,
    songUsages,
  };
}
