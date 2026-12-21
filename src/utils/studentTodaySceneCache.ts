import type { StorySceneLayers } from '../types/reading';
import { normalizeCoverUrl, normalizeStorySceneLayers } from './readingCoverHelpers';

export interface CachedTodayScene {
  baseUrl: string | null;
  storySceneUrl: string | null;
  coverUrl: string | null;
  updatedAt: number;
}

const CACHE_KEY_PREFIX = 'fc:today-scene-cache:v1:';
const MAX_PRELOAD_LINKS = 2;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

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
    const baseUrl = toPreloadableUrl(parsed.baseUrl);
    const storySceneUrl = toPreloadableUrl(parsed.storySceneUrl);
    const coverUrl = toPreloadableUrl(parsed.coverUrl);
    if (!baseUrl && !storySceneUrl && !coverUrl) return null;
    return {
      baseUrl,
      storySceneUrl,
      coverUrl,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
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
  },
  storage: StorageLike | undefined = getDefaultStorage()
): void {
  const id = String(studentId ?? '').trim();
  if (!id || !storage) return;
  const layers = normalizeStorySceneLayers(input.storySceneLayers);
  const baseUrl = toPreloadableUrl(layers?.base_url);
  const storySceneUrl = toPreloadableUrl(input.storySceneUrl);
  const coverUrl = toPreloadableUrl(input.coverUrl);
  if (!baseUrl && !storySceneUrl && !coverUrl) return;
  try {
    const payload: CachedTodayScene = {
      baseUrl,
      storySceneUrl,
      coverUrl,
      updatedAt: Date.now(),
    };
    storage.setItem(`${CACHE_KEY_PREFIX}${id}`, JSON.stringify(payload));
  } catch {
    // Ignore quota or privacy-mode storage errors.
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

/** Inject deduplicated `<link rel="preload" as="image">` tags into `<head>`. */
export function preloadTodaySceneImages(urls: readonly string[]): void {
  if (typeof document === 'undefined' || !document.head) return;
  const existing = new Set(
    Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[data-fc-scene-preload]')).map(
      (el) => el.getAttribute('href') || ''
    )
  );
  for (const url of urls.slice(0, MAX_PRELOAD_LINKS)) {
    if (!url || url.startsWith('data:') || existing.has(url)) continue;
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.href = url;
    link.setAttribute('fetchpriority', 'high');
    link.setAttribute('data-fc-scene-preload', 'true');
    document.head.appendChild(link);
    existing.add(url);
  }
}
