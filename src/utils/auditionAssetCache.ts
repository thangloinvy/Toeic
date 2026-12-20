/**
 * Shared, bounded in-memory cache for heavy Audition 3D binary assets (.vrm / .vrma / .fbx).
 *
 * - De-duplicates concurrent + repeated downloads (same URL => one network request).
 * - Streams the body so callers can render a real byte-level progress bar.
 * - Bounded by an LRU byte budget so long sessions never hoard memory.
 */

export interface AssetLoadProgress {
  loaded: number;
  total: number;
  /** 0..1 (never reaches 1 until the download is fully complete). */
  fraction: number;
}

export type AssetProgressListener = (progress: AssetLoadProgress) => void;

interface CacheEntry {
  promise: Promise<ArrayBuffer>;
  loaded: number;
  total: number;
  sizeHint: number;
  bytes: number;
  lastUsed: number;
  done: boolean;
  listeners: Set<AssetProgressListener>;
}

/** ~6 avatar-sized files; plenty for the 3 built-in VRMs plus a few teacher uploads. */
export const AUDITION_ASSET_CACHE_MAX_BYTES = 48 * 1024 * 1024;
export const AUDITION_DEFAULT_VRM_SIZE_HINT = 7 * 1024 * 1024;

const cache = new Map<string, CacheEntry>();

function snapshotProgress(entry: CacheEntry): AssetLoadProgress {
  if (entry.done) {
    return { loaded: entry.bytes, total: entry.bytes, fraction: 1 };
  }
  const denom = entry.total > 0 ? entry.total : entry.sizeHint;
  const raw = denom > 0 ? entry.loaded / denom : 0;
  return {
    loaded: entry.loaded,
    total: denom,
    fraction: Math.max(0, Math.min(0.98, raw)),
  };
}

function emitProgress(entry: CacheEntry): void {
  if (entry.listeners.size === 0) return;
  const snap = snapshotProgress(entry);
  entry.listeners.forEach((listener) => {
    try {
      listener(snap);
    } catch {
      // listener errors must never break downloads
    }
  });
}

const APPROVED_AUDITION_RELEASE_EXTS = new Set([
  '.vrm',
  '.glb',
  '.vrma',
  '.fbx',
  '.mp3',
  '.m4a',
  '.wav',
  '.ogg',
  '.webp',
  '.png',
  '.json',
]);

/**
 * Automatically routes approved `thangloinvy` GitHub Release URLs through the
 * CORS-enabled Vercel proxy (`/api/audition-asset`) so `fetch()` / `<audio>`
 * downloads never fail with CORS errors from `objects.githubusercontent.com`.
 * Local `/models/...`, Supabase Storage, and blob URLs pass through unchanged.
 */
export function resolveAuditionAssetFetchUrl(rawUrl: string): string {
  const trimmed = String(rawUrl ?? '').trim();
  const match = trimmed.match(
    /^https:\/\/github\.com\/thangloinvy\/([a-z0-9._-]+)\/releases\/download\/([^/?#]+)\/([^/?#]+)$/i
  );
  if (!match) return rawUrl;

  const repo = match[1];
  if (!repo || repo === '.' || repo === '..' || !/^[a-z0-9._-]+$/i.test(repo)) {
    return rawUrl;
  }

  let tag: string;
  let file: string;
  try {
    tag = decodeURIComponent(match[2]);
    file = decodeURIComponent(match[3]);
  } catch {
    return rawUrl;
  }

  if (
    !tag ||
    !file ||
    /[\p{Cc}\s\\%?#]/u.test(tag) ||
    /[\p{Cc}/\\%?#]/u.test(file) ||
    tag.split('/').some((part) => !part || part === '.' || part === '..')
  ) {
    return rawUrl;
  }

  const dotIdx = file.lastIndexOf('.');
  const ext = dotIdx > 0 ? file.slice(dotIdx).toLowerCase() : '';
  if (!APPROVED_AUDITION_RELEASE_EXTS.has(ext)) {
    return rawUrl;
  }

  const canonical = `https://github.com/thangloinvy/${repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(file)}`;
  return `/api/audition-asset?url=${encodeURIComponent(canonical)}`;
}

async function downloadWithProgress(url: string, entry: CacheEntry): Promise<ArrayBuffer> {
  const res = await fetch(resolveAuditionAssetFetchUrl(url));
  if (!res.ok) {
    throw new Error(`Audition asset HTTP ${res.status}: ${url}`);
  }
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('text/html')) {
    throw new Error(`Audition asset returned HTML instead of binary: ${url}`);
  }
  const contentLength = Number(res.headers.get('content-length') ?? 0);
  if (Number.isFinite(contentLength) && contentLength > 0) {
    entry.total = contentLength;
  }

  if (!res.body || typeof res.body.getReader !== 'function') {
    const whole = await res.arrayBuffer();
    entry.loaded = whole.byteLength;
    return whole;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      entry.loaded = received;
      emitProgress(entry);
    }
  }
  const merged = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged.buffer as ArrayBuffer;
}

function enforceBudget(keepUrl: string): void {
  let total = 0;
  cache.forEach((entry) => {
    if (entry.done) total += entry.bytes;
  });
  if (total <= AUDITION_ASSET_CACHE_MAX_BYTES) return;

  const evictable = Array.from(cache.entries())
    .filter(([url, entry]) => entry.done && url !== keepUrl)
    .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
  for (const [url, entry] of evictable) {
    if (total <= AUDITION_ASSET_CACHE_MAX_BYTES) break;
    cache.delete(url);
    total -= entry.bytes;
  }
}

/**
 * Fetches a binary asset once and serves it from memory afterwards.
 * Returned buffer is shared: callers that may mutate it must `slice(0)` first.
 */
export function fetchAssetBuffer(
  url: string,
  options?: { onProgress?: AssetProgressListener; sizeHint?: number }
): Promise<ArrayBuffer> {
  let entry = cache.get(url);
  if (!entry) {
    const created: CacheEntry = {
      promise: Promise.resolve(new ArrayBuffer(0)),
      loaded: 0,
      total: 0,
      sizeHint: options?.sizeHint ?? 0,
      bytes: 0,
      lastUsed: Date.now(),
      done: false,
      listeners: new Set(),
    };
    created.promise = downloadWithProgress(url, created)
      .then((buffer) => {
        created.done = true;
        created.bytes = buffer.byteLength;
        created.loaded = buffer.byteLength;
        created.total = buffer.byteLength;
        emitProgress(created);
        created.listeners.clear();
        enforceBudget(url);
        return buffer;
      })
      .catch((error) => {
        if (cache.get(url) === created) cache.delete(url);
        throw error;
      });
    cache.set(url, created);
    entry = created;
  }

  entry.lastUsed = Date.now();
  if (entry.sizeHint === 0 && options?.sizeHint) {
    entry.sizeHint = options.sizeHint;
  }

  const onProgress = options?.onProgress;
  if (onProgress) {
    if (entry.done) {
      onProgress(snapshotProgress(entry));
    } else {
      entry.listeners.add(onProgress);
      onProgress(snapshotProgress(entry));
    }
  }
  return entry.promise;
}

export function isAssetCached(url: string): boolean {
  return Boolean(cache.get(url)?.done);
}

/** Frees every cached binary (e.g. when leaving the arcade for a long time or on low memory). */
export function clearAuditionAssetCache(): void {
  cache.clear();
}

export function getAuditionAssetCacheStats(): { entries: number; bytes: number } {
  let bytes = 0;
  cache.forEach((entry) => {
    if (entry.done) bytes += entry.bytes;
  });
  return { entries: cache.size, bytes };
}
