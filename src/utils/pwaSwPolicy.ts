export type SwCacheStrategy =
  | 'BYPASS'
  | 'NETWORK_FIRST'
  | 'CACHE_FIRST'
  | 'STALE_WHILE_REVALIDATE';

export interface SwRequestDescriptor {
  url: string;
  method: string;
  selfOrigin: string;
  mode?: string;
  destination?: string;
  hasRangeHeader?: boolean;
  hasAuthOrStudentToken?: boolean;
}

const NEVER_CACHE_PATH_PREFIXES = [
  '/rest/v1/',
  '/auth/v1/',
  '/functions/v1/',
  '/storage/v1/',
  '/realtime/',
  '/api/',
] as const;

const STREAMING_MEDIA_EXTENSION_RE = /\.(mp3|wav|m4a|ogg|aac|webm|mp4)$/i;

export function isBypassedApiOrMediaUrl(
  pathname: string,
  hasRangeHeader = false,
  hasAuthOrStudentToken = false,
): boolean {
  if (hasRangeHeader || hasAuthOrStudentToken) return true;
  if (pathname === '/sw.js' || pathname.endsWith('/sw.js')) return true;
  if (NEVER_CACHE_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return true;
  }
  if (!pathname.startsWith('/assets/') && STREAMING_MEDIA_EXTENSION_RE.test(pathname)) {
    return true;
  }
  return false;
}

/**
 * Pure request routing policy mirrored by `public/sw.js` so unit tests can verify
 * security and freshness invariants deterministically.
 */
export function classifySwRequest(desc: SwRequestDescriptor): SwCacheStrategy {
  if (desc.method.toUpperCase() !== 'GET') {
    return 'BYPASS';
  }

  let parsed: URL;
  try {
    parsed = new URL(desc.url, desc.selfOrigin);
  } catch {
    return 'BYPASS';
  }

  if (parsed.origin !== desc.selfOrigin) {
    return 'BYPASS';
  }

  if (
    isBypassedApiOrMediaUrl(
      parsed.pathname,
      Boolean(desc.hasRangeHeader),
      Boolean(desc.hasAuthOrStudentToken),
    )
  ) {
    return 'BYPASS';
  }

  if (
    desc.mode === 'navigate' ||
    desc.destination === 'document' ||
    parsed.pathname === '/' ||
    parsed.pathname === '/index.html'
  ) {
    return 'NETWORK_FIRST';
  }

  if (parsed.pathname.startsWith('/assets/')) {
    return 'CACHE_FIRST';
  }

  if (
    parsed.pathname.startsWith('/icons/') ||
    parsed.pathname === '/manifest.webmanifest'
  ) {
    return 'STALE_WHILE_REVALIDATE';
  }

  // SPA fallback route navigations or dynamic requests default to network-first
  if (!parsed.pathname.includes('.')) {
    return 'NETWORK_FIRST';
  }

  return 'BYPASS';
}
