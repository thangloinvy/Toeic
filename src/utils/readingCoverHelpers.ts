import type {
  ReadingSectionRecord,
  StorySceneLayerVariants,
  StorySceneLayers,
  StorySceneVariantSlot,
} from '../types';
import { normalizeResponsiveVariants } from './responsiveWebp';

export interface BookCoverCandidate {
  url: string;
  sectionTitle: string;
}

export interface BookCoverFallbackPalette {
  gradientClass: string;
  accentBarClass: string;
  labelClass: string;
}

const BOOK_COVER_PALETTES: readonly BookCoverFallbackPalette[] = [
  {
    gradientClass: 'from-indigo-700 via-indigo-800 to-slate-900',
    accentBarClass: 'bg-indigo-300/70',
    labelClass: 'text-indigo-200',
  },
  {
    gradientClass: 'from-emerald-700 via-teal-800 to-slate-900',
    accentBarClass: 'bg-emerald-300/70',
    labelClass: 'text-emerald-200',
  },
  {
    gradientClass: 'from-amber-700 via-orange-800 to-stone-900',
    accentBarClass: 'bg-amber-300/70',
    labelClass: 'text-amber-200',
  },
  {
    gradientClass: 'from-rose-700 via-purple-900 to-slate-950',
    accentBarClass: 'bg-rose-300/70',
    labelClass: 'text-rose-200',
  },
  {
    gradientClass: 'from-cyan-700 via-sky-800 to-slate-900',
    accentBarClass: 'bg-cyan-300/70',
    labelClass: 'text-cyan-200',
  },
  {
    gradientClass: 'from-violet-700 via-slate-800 to-slate-950',
    accentBarClass: 'bg-violet-300/70',
    labelClass: 'text-violet-200',
  },
];

/**
 * Chuẩn hóa URL ảnh bìa sách; trả về null nếu chuỗi rỗng hoặc không phải http(s)/root-relative/data:image.
 */
export function normalizeCoverUrl(raw: string | null | undefined): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  ) {
    return trimmed;
  }
  return null;
}

/**
 * Chọn bảng màu gradient ổn định theo tên sách để mọi sách chưa có ảnh bìa đều có diện mạo riêng rõ nét.
 */
export function pickBookCoverFallbackPalette(
  title: string
): BookCoverFallbackPalette {
  const key = String(title ?? '').trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return BOOK_COVER_PALETTES[hash % BOOK_COVER_PALETTES.length];
}

/**
 * Quét toàn bộ ảnh hợp lệ (Markdown `![...](url)` và HTML `<img src="url">`) theo thứ tự mục từ đầu sách
 * để gợi ý cho giáo viên chọn nhanh làm ảnh bìa chỉ bằng 1 chạm.
 */
export function extractBookCoverCandidatesFromSections(
  sections: readonly Pick<
    ReadingSectionRecord,
    'title' | 'sort_order' | 'content_markdown'
  >[],
  maxCandidates = 12
): BookCoverCandidate[] {
  const ordered = [...sections].sort((a, b) => a.sort_order - b.sort_order);
  const seenUrls = new Set<string>();
  const results: BookCoverCandidate[] = [];

  const pushCandidate = (rawUrl: string, sectionTitle: string) => {
    if (results.length >= maxCandidates) return;
    const normalized = normalizeCoverUrl(rawUrl);
    if (!normalized || normalized.startsWith('/')) return;
    if (seenUrls.has(normalized)) return;
    seenUrls.add(normalized);
    results.push({
      url: normalized,
      sectionTitle: sectionTitle.trim() || 'Mục đọc',
    });
  };

  for (const sec of ordered) {
    const md = sec.content_markdown ?? '';
    if (!md) continue;

    // 1. Markdown images: ![alt](url "optional title") or ![alt](<url>)
    const mdImgRegex = /!\[[^\]]*\]\(\s*<?([^\s)>"]+)>?(?:\s+"[^"]*")?\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = mdImgRegex.exec(md)) !== null) {
      pushCandidate(m[1], sec.title);
      if (results.length >= maxCandidates) return results;
    }

    // 2. HTML <img> tags
    const htmlImgRegex = /<img\b[^>]*?\bsrc=["']([^"']+)["'][^>]*>/gi;
    while ((m = htmlImgRegex.exec(md)) !== null) {
      pushCandidate(m[1], sec.title);
      if (results.length >= maxCandidates) return results;
    }
  }

  return results;
}

/**
 * Sanitize optional Banana 3 / Motion v4.3 StoryScene layer URLs.
 * Mode shares the existing JSONB column. A mode alone is valid without custom art.
 */
export function normalizeStorySceneLayers(
  raw: StorySceneLayers | null | undefined
): StorySceneLayers | null {
  if (!raw || typeof raw !== 'object') return null;
  const base_url = normalizeCoverUrl(raw.base_url);
  const midground_url = normalizeCoverUrl(raw.midground_url);
  const clouds_url = normalizeCoverUrl(raw.clouds_url);
  const foreground_url = normalizeCoverUrl(raw.foreground_url);
  const light_url = normalizeCoverUrl(raw.light_url);
  const mode = raw.mode === 'static' || raw.mode === 'layered' ||
    raw.mode === 'book3d' || raw.mode === 'hybrid' ? raw.mode : undefined;
  let variants: StorySceneLayerVariants | undefined;
  if (raw.variants && typeof raw.variants === 'object') {
    const slots: StorySceneVariantSlot[] = [
      'scene',
      'base',
      'midground',
      'clouds',
      'foreground',
      'light',
    ];
    const next: StorySceneLayerVariants = {};
    for (const slot of slots) {
      const normalized = normalizeResponsiveVariants(raw.variants[slot], normalizeCoverUrl);
      if (normalized) next[slot] = normalized;
    }
    if (Object.keys(next).length > 0) variants = next;
  }
  if (
    !mode &&
    !base_url &&
    !midground_url &&
    !clouds_url &&
    !foreground_url &&
    !light_url &&
    !variants
  ) {
    return null;
  }
  return {
    ...(mode && { mode }),
    base_url,
    midground_url,
    clouds_url,
    foreground_url,
    light_url,
    ...(variants && { variants }),
  };
}

/**
 * Resolve dynamic Explore pop-up artwork for the student's current book:
 * teacher-supplied `storySceneUrl` -> Ellis Island pop-up -> provided fallback art.
 */
export function resolveBookExploreSceneUrl(
  bookTitle: string,
  storySceneUrl?: string | null,
  ellisPopupUrl?: string | null,
  fallbackArt?: string | null
): string | null {
  const customScene = normalizeCoverUrl(storySceneUrl);
  if (customScene) return customScene;
  if (/ellis island|red sketchbook/i.test(String(bookTitle ?? '').trim()) && ellisPopupUrl) {
    return ellisPopupUrl;
  }
  return fallbackArt ?? null;
}
