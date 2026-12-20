/* eslint-disable no-restricted-globals */
// Fluency Coach Service Worker (Sprint 2 PWA Packaging)
// STRICT SECURITY INVARIANT:
// NEVER cache Supabase REST, RPC, Auth, Edge Functions, Storage, Realtime, Range/audio, or x-student-token requests.

const CACHE_VERSION = 'v2026-12-20-design-v4-r1';
const SHELL_CACHE = `toeic-coach-shell-${CACHE_VERSION}`;
const ASSETS_CACHE = `toeic-coach-assets-${CACHE_VERSION}`;
const STATIC_ICON_CACHE = `toeic-coach-icons-${CACHE_VERSION}`;

const APP_SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/favicon.svg?v=mam-bat-1',
  '/icons/apple-touch-icon.png?v=mam-bat-1',
  '/icons/icon-192.png?v=mam-bat-1',
  '/icons/icon-512.png?v=mam-bat-1',
  '/icons/icon-maskable-512.png?v=mam-bat-1',
];

const NEVER_CACHE_PATH_PREFIXES = [
  '/rest/v1/',
  '/auth/v1/',
  '/functions/v1/',
  '/storage/v1/',
  '/realtime/',
  '/api/',
];

const STREAMING_MEDIA_RE = /\.(mp3|wav|m4a|ogg|aac|webm|mp4)$/i;

function classifyRequest(request) {
  if (!request || request.method !== 'GET') return 'BYPASS';

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return 'BYPASS';
  }

  if (url.origin !== self.location.origin) return 'BYPASS';

  if (
    request.headers.has('range') ||
    request.headers.has('x-student-token') ||
    request.headers.has('authorization')
  ) {
    return 'BYPASS';
  }

  if (url.pathname === '/sw.js' || url.pathname.endsWith('/sw.js')) {
    return 'BYPASS';
  }

  for (const prefix of NEVER_CACHE_PATH_PREFIXES) {
    if (url.pathname.startsWith(prefix)) return 'BYPASS';
  }

  if (!url.pathname.startsWith('/assets/') && STREAMING_MEDIA_RE.test(url.pathname)) {
    return 'BYPASS';
  }

  if (
    request.mode === 'navigate' ||
    request.destination === 'document' ||
    url.pathname === '/' ||
    url.pathname === '/index.html' ||
    !url.pathname.includes('.')
  ) {
    return 'NETWORK_FIRST';
  }

  if (url.pathname.startsWith('/assets/')) {
    return 'CACHE_FIRST';
  }

  if (url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest') {
    return 'STALE_WHILE_REVALIDATE';
  }

  return 'BYPASS';
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.allSettled(
          APP_SHELL_URLS.map((assetUrl) =>
            fetch(assetUrl, { cache: 'no-cache' }).then((res) => {
              if (res && res.ok) {
                return cache.put(assetUrl, res);
              }
              return undefined;
            }),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const keep = new Set([SHELL_CACHE, ASSETS_CACHE, STATIC_ICON_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('toeic-coach-') && !keep.has(k))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const strategy = classifyRequest(event.request);
  if (strategy === 'BYPASS') return;

  if (strategy === 'CACHE_FIRST') {
    event.respondWith(
      caches.open(ASSETS_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) {
          const cachedType = (cached.headers.get('content-type') || '').toLowerCase();
          if (!cachedType.includes('text/html')) {
            return cached;
          }
          // Self-heal if an earlier SPA HTML fallback ever polluted ASSETS_CACHE
          void cache.delete(event.request);
        }
        const response = await fetch(event.request);
        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        if (response && response.ok && contentType.includes('text/html')) {
          return new Response('Stale asset not found', {
            status: 404,
            statusText: 'Not Found',
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }
        if (response && response.ok && response.type === 'basic') {
          void cache.put(event.request, response.clone());
        }
        return response;
      }),
    );
    return;
  }

  if (strategy === 'STALE_WHILE_REVALIDATE') {
    event.respondWith(
      caches.open(STATIC_ICON_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        const networkPromise = fetch(event.request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              void cache.put(event.request, response.clone());
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkPromise;
      }),
    );
    return;
  }

  // NETWORK_FIRST for HTML / SPA route navigations
  event.respondWith(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const networkResponse = await fetch(event.request, { cache: 'no-store' });
        if (
          networkResponse &&
          networkResponse.ok &&
          networkResponse.type === 'basic' &&
          (networkResponse.headers.get('content-type') || '').includes('text/html')
        ) {
          void cache.put('/index.html', networkResponse.clone());
        }
        return networkResponse;
      } catch {
        const cachedDoc = (await cache.match(event.request)) || (await cache.match('/index.html')) || (await cache.match('/'));
        if (cachedDoc) return cachedDoc;
        return new Response(
          '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Ngoại tuyến</title></head><body style="font-family:sans-serif;padding:24px"><h2>Không có kết nối mạng</h2><p>Vui lòng kiểm tra Wi-Fi hoặc 4G rồi tải lại trang.</p></body></html>',
          { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
        );
      }
    })(),
  );
});
