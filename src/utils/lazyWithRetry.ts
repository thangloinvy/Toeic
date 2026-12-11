import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const CHUNK_RETRY_STORAGE_KEY = 'toeic_chunk_reload_at';
const CHUNK_RETRY_COOLDOWN_MS = 15_000;

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  const normalized = message.toLowerCase();
  return (
    normalized.includes('failed to fetch dynamically imported module') ||
    normalized.includes('importing a module script failed') ||
    normalized.includes('error loading dynamically imported module') ||
    normalized.includes('failed to load module script') ||
    normalized.includes('fetch api cannot load') ||
    normalized.includes('valid javascript mime type') ||
    normalized.includes('chunkloaderror') ||
    normalized.includes('loading chunk') ||
    normalized.includes('unable to preload css') ||
    normalized.includes("unexpected token '<'") ||
    normalized.includes('unexpected token "<"') ||
    normalized.includes('load failed')
  );
}

/**
 * Best-effort purge of app PWA caches before forcing a fresh reload after a
 * stale chunk or deploy-skew error.
 */
export async function purgePwaCaches(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith('toeic-coach-'))
        .map((k) => window.caches.delete(k)),
    );
  } catch {
    // Ignore CacheStorage restrictions (e.g. strict Safari privacy mode)
  }
}

/**
 * Wraps `React.lazy` with automatic retry + safe one-shot page reload when a stale
 * chunk hash 404s right after a new Vercel deployment.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  chunkName?: string,
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await importer();
    } catch (firstError) {
      if (!isChunkLoadError(firstError) || typeof window === 'undefined') {
        throw firstError;
      }

      // Brief retry in case of transient mobile network hiccup before forcing reload
      try {
        return await importer();
      } catch (retryError) {
        try {
          const now = Date.now();
          const lastReloadRaw = window.sessionStorage.getItem(CHUNK_RETRY_STORAGE_KEY);
          const lastReloadAt = lastReloadRaw ? Number(lastReloadRaw) : 0;
          if (!Number.isFinite(lastReloadAt) || now - lastReloadAt > CHUNK_RETRY_COOLDOWN_MS) {
            window.sessionStorage.setItem(CHUNK_RETRY_STORAGE_KEY, String(now));
            void purgePwaCaches().finally(() => {
              window.location.reload();
            });
            return new Promise<{ default: T }>(() => {
              // Keep Suspense fallback visible while browser reloads fresh HTML
            });
          }
        } catch {
          // sessionStorage blocked (e.g. strict privacy mode); surface original error
        }

        if (chunkName && retryError instanceof Error) {
          retryError.message = `[${chunkName}] ${retryError.message}`;
        }
        throw retryError;
      }
    }
  });
}
