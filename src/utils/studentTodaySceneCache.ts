import type { StorySceneLayers } from '../types/reading';
import { normalizeCoverUrl, normalizeStorySceneLayers } from './readingCoverHelpers';
import {
  BOOK_COVER_SIZES,
  STORY_SCENE_SIZES,
  sceneCrossOrigin,
  buildResponsiveSrcSet,
} from './responsiveWebp';
import {
  getSavedStudentSessionSync,
  hasActiveStudentSession,
} from './studentSessionStorage';

export interface CachedTodayScene {
  baseUrl: string | null;
  storySceneUrl: string | null;
  coverUrl: string | null;
  updatedAt: number;
  bookId?: string | null;
  title?: string | null;
  author?: string | null;
  level?: string | null;
  storySceneLayers?: StorySceneLayers | null;
  completedSections?: number;
  totalSections?: number;
  nextSectionTitle?: string | null;
}

export interface TodayScenePreloadEntry {
  url: string;
  srcSet?: string;
  sizes?: string;
}

const CACHE_KEY_PREFIX = 'fc:today-scene-cache:v1:';
const MAX_PRELOAD_LINKS = 2;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'> & {
  removeItem?: (key: string) => void;
};

function getDefaultStorage(): StorageLike | undefined {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}

function toPreloadableUrl(raw: string | null | undefined): string | null {
  const normalized = normalizeCoverUrl(raw);
  if (!normalized || normalized.startsWith('data:')) return null;
  return normalized;
}

function sanitizeOptionalText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

export function readTodaySceneCache(
  studentId: string | null | undefined,
  storage: StorageLike | undefined = getDefaultStorage()
): CachedTodayScene | null {
  const id = String(studentId ?? '').trim();
  if (!id || !storage) return null;
  try {
    const raw = storage.getItem(`${CACHE_KEY_PREFIX}${id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedTodayScene> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const layers = normalizeStorySceneLayers(parsed.storySceneLayers);
    const baseUrl = toPreloadableUrl(parsed.baseUrl ?? layers?.base_url);
    const storySceneUrl = toPreloadableUrl(parsed.storySceneUrl);
    const coverUrl = toPreloadableUrl(parsed.coverUrl);
    const title = sanitizeOptionalText(parsed.title);
    if (!baseUrl && !storySceneUrl && !coverUrl && !title) return null;
    const result: CachedTodayScene = {
      baseUrl,
      storySceneUrl,
      coverUrl,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
    const bookId = sanitizeOptionalText(parsed.bookId);
    const author = sanitizeOptionalText(parsed.author);
    const level = sanitizeOptionalText(parsed.level);
    const nextSectionTitle = sanitizeOptionalText(parsed.nextSectionTitle);
    if (bookId) result.bookId = bookId;
    if (title) result.title = title;
    if (author) result.author = author;
    if (level) result.level = level;
    if (layers) result.storySceneLayers = layers;
    if (typeof parsed.completedSections === 'number' && Number.isFinite(parsed.completedSections)) {
      result.completedSections = Math.max(0, Math.round(parsed.completedSections));
    }
    if (typeof parsed.totalSections === 'number' && Number.isFinite(parsed.totalSections)) {
      result.totalSections = Math.max(0, Math.round(parsed.totalSections));
    }
    if (nextSectionTitle) result.nextSectionTitle = nextSectionTitle;
    return result;
  } catch {
    return null;
  }
}

export function writeTodaySceneCache(
  studentId: string | null | undefined,
  input: {
    storySceneUrl?: string | null;
    storySceneLayers?: StorySceneLayers | null;
    coverUrl?: string | null;
    bookId?: string | null;
    title?: string | null;
    author?: string | null;
    level?: string | null;
    completedSections?: number;
    totalSections?: number;
    nextSectionTitle?: string | null;
  },
  storage: StorageLike | undefined = getDefaultStorage()
): void {
  const id = String(studentId ?? '').trim();
  if (!id || !storage) return;
  const layers = normalizeStorySceneLayers(input.storySceneLayers);
  const baseUrl = toPreloadableUrl(layers?.base_url);
  const storySceneUrl = toPreloadableUrl(input.storySceneUrl);
  const coverUrl = toPreloadableUrl(input.coverUrl);
  const title = sanitizeOptionalText(input.title);
  if (!baseUrl && !storySceneUrl && !coverUrl && !title) return;
  try {
    const payload: CachedTodayScene = {
      baseUrl,
      storySceneUrl,
      coverUrl,
      updatedAt: Date.now(),
    };
    const bookId = sanitizeOptionalText(input.bookId);
    const author = sanitizeOptionalText(input.author);
    const level = sanitizeOptionalText(input.level);
    const nextSectionTitle = sanitizeOptionalText(input.nextSectionTitle);
    if (bookId) payload.bookId = bookId;
    if (title) payload.title = title;
    if (author) payload.author = author;
    if (level) payload.level = level;
    if (layers) payload.storySceneLayers = layers;
    if (typeof input.completedSections === 'number' && Number.isFinite(input.completedSections)) {
      payload.completedSections = Math.max(0, Math.round(input.completedSections));
    }
    if (typeof input.totalSections === 'number' && Number.isFinite(input.totalSections)) {
      payload.totalSections = Math.max(0, Math.round(input.totalSections));
    }
    if (nextSectionTitle) payload.nextSectionTitle = nextSectionTitle;
    storage.setItem(`${CACHE_KEY_PREFIX}${id}`, JSON.stringify(payload));
  } catch {
    // Ignore quota or privacy-mode storage errors.
  }
}

export function clearTodaySceneCache(
  studentId: string | null | undefined,
  storage: StorageLike | undefined = getDefaultStorage()
): void {
  const id = String(studentId ?? '').trim();
  if (!id || !storage?.removeItem) return;
  try {
    storage.removeItem(`${CACHE_KEY_PREFIX}${id}`);
  } catch {
    // Ignore storage removal errors.
  }
}

/** Pick up to 2 highest-priority image URLs to preload on Today page entry. */
export function pickTodayScenePreloadUrls(cache: CachedTodayScene | null): string[] {
  if (!cache) return [];
  const candidates = [cache.baseUrl, cache.storySceneUrl, cache.coverUrl].filter(
    (u): u is string => Boolean(u && !u.startsWith('data:'))
  );
  return [...new Set(candidates)].slice(0, MAX_PRELOAD_LINKS);
}

/** Pick up to 2 priority preload entries with optional responsive WebP `srcSet`/`sizes`. */
export function pickTodayScenePreloadEntries(
  cache: CachedTodayScene | null
): TodayScenePreloadEntry[] {
  if (!cache) return [];
  const variants = cache.storySceneLayers?.variants;
  const raw: TodayScenePreloadEntry[] = [];
  if (cache.baseUrl && !cache.baseUrl.startsWith('data:')) {
    const srcSet = buildResponsiveSrcSet(variants?.base);
    raw.push({
      url: cache.baseUrl,
      ...(srcSet ? { srcSet, sizes: STORY_SCENE_SIZES } : {}),
    });
  }
  if (cache.storySceneUrl && !cache.storySceneUrl.startsWith('data:')) {
    const srcSet = buildResponsiveSrcSet(variants?.scene);
    raw.push({
      url: cache.storySceneUrl,
      ...(srcSet ? { srcSet, sizes: STORY_SCENE_SIZES } : {}),
    });
  }
  if (cache.coverUrl && !cache.coverUrl.startsWith('data:')) {
    raw.push({
      url: cache.coverUrl,
      sizes: BOOK_COVER_SIZES,
    });
  }
  const seen = new Set<string>();
  const out: TodayScenePreloadEntry[] = [];
  for (const item of raw) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    out.push(item);
    if (out.length >= MAX_PRELOAD_LINKS) break;
  }
  return out;
}

function extractCrossOrigin(rawUrl: string): string | null {
  try {
    const base =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : undefined;
    const parsed = base ? new URL(rawUrl, base) : new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (base && parsed.origin === base) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

/** Inject deduplicated cross-origin preconnect + `<link rel="preload" as="image">` tags into `<head>`. */
export function preloadTodaySceneImages(
  items: readonly (string | TodayScenePreloadEntry)[]
): void {
  if (typeof document === 'undefined' || !document.head) return;
  const existingPreconnects = new Set(
    Array.from(
      document.head.querySelectorAll<HTMLLinkElement>('link[data-fc-scene-preconnect]')
    ).map((el) => `${el.rel}:${el.getAttribute('href') || ''}`)
  );
  const existing = new Set(
    Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[data-fc-scene-preload]')).map(
      (el) => el.getAttribute('href') || ''
    )
  );
  for (const rawItem of items.slice(0, MAX_PRELOAD_LINKS)) {
    const entry: TodayScenePreloadEntry =
      typeof rawItem === 'string' ? { url: rawItem } : rawItem;
    if (!entry.url || entry.url.startsWith('data:') || existing.has(entry.url)) continue;

    const origin = extractCrossOrigin(entry.url);
    if (origin) {
      if (!existingPreconnects.has(`preconnect:${origin}`)) {
        const preconnect = document.createElement('link');
        preconnect.rel = 'preconnect';
        preconnect.href = origin;
        preconnect.setAttribute('data-fc-scene-preconnect', 'true');
        document.head.appendChild(preconnect);
        existingPreconnects.add(`preconnect:${origin}`);
      }
      if (!existingPreconnects.has(`dns-prefetch:${origin}`)) {
        const dnsPrefetch = document.createElement('link');
        dnsPrefetch.rel = 'dns-prefetch';
        dnsPrefetch.href = origin;
        dnsPrefetch.setAttribute('data-fc-scene-preconnect', 'true');
        document.head.appendChild(dnsPrefetch);
        existingPreconnects.add(`dns-prefetch:${origin}`);
      }
    }

    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    if (sceneCrossOrigin(entry.url)) link.crossOrigin = 'anonymous';
    link.href = entry.url;
    if (entry.srcSet) {
      link.setAttribute('imagesrcset', entry.srcSet);
      if (entry.sizes) link.setAttribute('imagesizes', entry.sizes);
    }
    link.setAttribute('fetchpriority', 'high');
    link.setAttribute('data-fc-scene-preload', 'true');
    document.head.appendChild(link);
    existing.add(entry.url);
  }
}

/**
 * Synchronously kick off preconnect + priority hero image preload on `/student`
 * before React renders so returning students start fetching artwork at T≈0ms.
 */
export function warmTodayScenePreloadFromStorage(): void {
  if (typeof window === 'undefined') return;
  const pathname = window.location?.pathname || '';
  if (pathname !== '/student' && !pathname.startsWith('/student/')) return;
  const saved = getSavedStudentSessionSync();
  if (!hasActiveStudentSession(saved) || !saved?.studentId) return;
  const cache = readTodaySceneCache(saved.studentId);
  preloadTodaySceneImages(pickTodayScenePreloadEntries(cache));
}

/**
 * Convert a verified student's cached StoryScene entry into a minimal immediate preview
 * object rendered while the reading-books request resolves in the background.
 */
export function toCachedShelfBookPreview(cache: CachedTodayScene | null) {
  if (!cache) return null;
  if (!cache.baseUrl && !cache.storySceneUrl && !cache.coverUrl && !cache.title) return null;
  return {
    bookId: cache.bookId ?? 'cached-preview',
    title: cache.title ?? '',
    author: cache.author ?? null,
    level: cache.level ?? null,
    coverUrl: cache.coverUrl ?? null,
    storySceneUrl: cache.storySceneUrl ?? null,
    storySceneLayers: cache.storySceneLayers ?? null,
    completedSections: cache.completedSections ?? 0,
    totalSections: cache.totalSections ?? 0,
    nextSectionTitle: cache.nextSectionTitle ?? null,
  };
}
