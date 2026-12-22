import { sceneForTitle } from './policy';
import harbor from './harbor.glb?url';
import forest from './forest.glb?url';
import mountains from './mountains.glb?url';

export type BookSceneKind = keyof typeof BOOK_MODEL_URLS;

export const BOOK_MODEL_URLS = {
  harbor,
  forest,
  mountains,
} as const;

const modelBytesCache = new Map<BookSceneKind, Promise<ArrayBuffer>>();

export function getBookModelUrl(title: string): string {
  return BOOK_MODEL_URLS[sceneForTitle(title)];
}

/**
 * Fetch and memoize a book's GLB binary without importing Three.js so model
 * download runs truly in parallel with the lazy `renderBook` chunk import.
 */
export function prefetchBookModel(title: string): Promise<ArrayBuffer> {
  const kind = sceneForTitle(title);
  const cached = modelBytesCache.get(kind);
  if (cached) return cached;

  const url = BOOK_MODEL_URLS[kind];
  const pending = fetch(url).then((response) => {
    if (!response.ok) throw new Error('Missing popup');
    return response.arrayBuffer();
  });

  // Never poison the cache with a transient network failure.
  pending.catch(() => {
    if (modelBytesCache.get(kind) === pending) {
      modelBytesCache.delete(kind);
    }
  });

  modelBytesCache.set(kind, pending);
  return pending;
}
