import { getSupabaseConfig } from '../services/supabaseClient';

export interface AudioRecoveryOutcome {
  src: string;
  stage: 1 | 2 | 3;
  kind: 'same_origin_proxy' | 'lfs_media' | 'client_blob' | 'edge_proxy' | 'direct_fallback';
  isObjectUrl: boolean;
}

const AUDIO_OWNER = 'thangloinvy';
const APPROVED_RELEASE_AUDIO_EXTS = new Set([
  '.mp3',
  '.m4a',
  '.aac',
  '.wav',
  '.ogg',
  '.webm',
]);

const AUDIO_MAGIC_EXT_MIME: Array<[RegExp, string]> = [
  [/\.mp3(?:$|[?#])/i, 'audio/mpeg'],
  [/\.m4a(?:$|[?#])/i, 'audio/mp4'],
  [/\.aac(?:$|[?#])/i, 'audio/aac'],
  [/\.wav(?:$|[?#])/i, 'audio/wav'],
  [/\.ogg(?:$|[?#])/i, 'audio/ogg'],
  [/\.webm(?:$|[?#])/i, 'audio/webm'],
];

export function inferAudioMimeTypeFromUrl(
  url: string,
  upstreamContentType?: string | null
): string {
  const ct = String(upstreamContentType ?? '').split(';')[0].trim().toLowerCase();
  if (ct.startsWith('audio/')) {
    return ct === 'audio/mp3' ? 'audio/mpeg' : ct;
  }
  for (const [re, mime] of AUDIO_MAGIC_EXT_MIME) {
    if (re.test(url)) return mime;
  }
  return 'audio/mpeg';
}

export function normalizeApprovedGitHubReleaseAudioUrl(
  rawUrl?: string | null
): string | null {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return null;
  const match = trimmed.match(
    /^https:\/\/github\.com\/thangloinvy\/([a-z0-9._-]+)\/releases\/download\/([^/?#]+)\/([^/?#]+)$/i
  );
  if (!match) return null;

  const repo = match[1];
  if (!repo || repo === '.' || repo === '..' || !/^[a-z0-9._-]+$/i.test(repo)) {
    return null;
  }

  let tag: string;
  let file: string;
  try {
    tag = decodeURIComponent(match[2]);
    file = decodeURIComponent(match[3]);
  } catch {
    return null;
  }

  if (
    !tag ||
    !file ||
    /[\p{Cc}\s\\%?#]/u.test(tag) ||
    /[\p{Cc}/\\%?#]/u.test(file) ||
    tag.split('/').some((part) => !part || part === '.' || part === '..')
  ) {
    return null;
  }

  const dotIdx = file.lastIndexOf('.');
  const ext = dotIdx > 0 ? file.slice(dotIdx).toLowerCase() : '';
  if (!APPROVED_RELEASE_AUDIO_EXTS.has(ext)) {
    return null;
  }

  return `https://github.com/${AUDIO_OWNER}/${repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(file)}`;
}

export function isGitHubReleaseDownloadUrl(rawUrl?: string | null): boolean {
  return /^https?:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\//i.test(
    String(rawUrl ?? '').trim()
  );
}

/**
 * Builds the fast same-origin Vercel audio streaming proxy URL (/api/audition-asset)
 * when running on an HTTPS deployment. Ensures explicit audio/* Content-Type,
 * Content-Disposition: inline, Range/206 support, and signed-URL caching in sin1
 * so Safari/iOS WebKit, Zalo WebView, and Chrome never reject GitHub's
 * application/octet-stream + attachment + nosniff redirect.
 */
export function buildSameOriginAudioProxyUrl(
  originalUrl?: string | null,
  originOverride?: string | null
): string | null {
  const canonical = normalizeApprovedGitHubReleaseAudioUrl(originalUrl);
  if (!canonical) return null;

  const rawOrigin =
    originOverride !== undefined
      ? originOverride
      : typeof window !== 'undefined'
        ? window.location?.origin
        : '';
  const origin = String(rawOrigin ?? '').trim().replace(/\/+$/, '');
  if (!origin || !/^https:\/\//i.test(origin)) return null;
  return `${origin}/api/audition-asset?url=${encodeURIComponent(canonical)}`;
}

export function rewriteRawGitHubToMediaLfsUrl(url: string): string | null {
  const m = String(url ?? '')
    .trim()
    .match(/^https?:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^?#]+)/i);
  if (!m) return null;
  return `https://media.githubusercontent.com/media/${m[1]}/${m[2]}/${m[3]}`;
}

export function isProbablyGitLfsPointerText(text: string): boolean {
  return /^\s*version\s+https:\/\/git-lfs\.github\.com\/spec\/v1\b/i.test(text);
}

export function hasAudioFileMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4) return false;
  // ID3 tag ("ID3")
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return true;
  // MPEG frame sync (0xFF 0xE0..0xFF)
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return true;
  // WAV / RIFF ("RIFF")
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46
  ) {
    return true;
  }
  // Ogg ("OggS")
  if (
    bytes[0] === 0x4f &&
    bytes[1] === 0x67 &&
    bytes[2] === 0x67 &&
    bytes[3] === 0x53
  ) {
    return true;
  }
  // WebM / Matroska (0x1A 0x45 0xDF 0xA3)
  if (
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return true;
  }
  // MP4 / M4A ("ftyp" at offset 4)
  if (
    bytes.byteLength >= 8 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return true;
  }
  // ADTS AAC sync (0xFF 0xF0..0xF9)
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return true;
  return false;
}

export function buildEdgeAudioProxyUrl(
  originalUrl?: string | null,
  supabaseUrlOverride?: string | null
): string | null {
  const clean = String(originalUrl ?? '').trim();
  if (!/^https?:\/\//i.test(clean)) return null;
  try {
    const base =
      supabaseUrlOverride !== undefined
        ? String(supabaseUrlOverride ?? '').trim().replace(/\/+$/, '')
        : (getSupabaseConfig().url?.trim().replace(/\/+$/, '') ?? '');
    if (!base) return null;
    if (
      clean.startsWith(`${base}/functions/v1/resolve-media-url`) ||
      /\/api\/audition-asset\?/i.test(clean)
    ) {
      return null;
    }
    return `${base}/functions/v1/resolve-media-url?mode=audio&url=${encodeURIComponent(clean)}`;
  } catch {
    return null;
  }
}

export interface AudioPlaybackCandidateOptions {
  originOverride?: string | null;
  supabaseUrlOverride?: string | null;
}

/**
 * Returns an ordered, deduplicated list of playback URLs for an audio asset.
 * Approved `thangloinvy` GitHub Release audio files are routed through streaming
 * proxies first so browsers always receive explicit audio/* MIME + inline headers.
 * Other URLs (signed links, Supabase Storage, tts://, blob:) stay untouched.
 */
export function buildAudioPlaybackCandidates(
  rawUrl?: string | null,
  options?: AudioPlaybackCandidateOptions
): string[] {
  const clean = String(rawUrl ?? '').trim();
  if (!clean) return [];
  if (
    clean.startsWith('tts://') ||
    clean.startsWith('blob:') ||
    clean.startsWith('data:') ||
    /\/api\/audition-asset\?/i.test(clean) ||
    /\/functions\/v1\/resolve-media-url\?/i.test(clean)
  ) {
    return [clean];
  }

  const canonicalGhRelease = normalizeApprovedGitHubReleaseAudioUrl(clean);
  if (canonicalGhRelease) {
    const candidates: string[] = [];
    const sameOrigin = buildSameOriginAudioProxyUrl(
      canonicalGhRelease,
      options?.originOverride
    );
    if (sameOrigin) candidates.push(sameOrigin);

    const edgeProxy = buildEdgeAudioProxyUrl(
      canonicalGhRelease,
      options?.supabaseUrlOverride
    );
    if (edgeProxy) candidates.push(edgeProxy);

    candidates.push(canonicalGhRelease);
    return Array.from(new Set(candidates));
  }

  return [clean];
}

export function getInitialPlayableAudioUrl(
  rawUrl?: string | null,
  options?: AudioPlaybackCandidateOptions
): string {
  const clean = String(rawUrl ?? '').trim();
  if (!clean) return '';
  return buildAudioPlaybackCandidates(clean, options)[0] ?? clean;
}

/**
 * Tự động khôi phục nguồn phát audio trong trình duyệt khi thẻ <audio> báo lỗi
 * (GitHub Releases trả application/octet-stream + attachment + nosniff và không có CORS,
 * Git LFS pointer trên raw.githubusercontent.com, hoặc redirect chậm).
 * KHÔNG bao giờ trả về link tải file về máy học sinh.
 */
export async function recoverPlayableAudioSrc(
  originalUrl: string,
  currentStage: number,
  options?: AudioPlaybackCandidateOptions
): Promise<AudioRecoveryOutcome | null> {
  const clean = String(originalUrl ?? '').trim();
  if (!clean || !/^https?:\/\//i.test(clean)) return null;

  // Fast path for GitHub Releases: never waste time on a direct CORS fetch that is
  // guaranteed to fail (release-assets.githubusercontent.com sends no ACAO header).
  if (isGitHubReleaseDownloadUrl(clean)) {
    const sameOrigin = buildSameOriginAudioProxyUrl(clean, options?.originOverride);
    const edgeProxy = buildEdgeAudioProxyUrl(clean, options?.supabaseUrlOverride);

    if (currentStage < 1 && sameOrigin) {
      return {
        src: sameOrigin,
        stage: 1,
        kind: 'same_origin_proxy',
        isObjectUrl: false,
      };
    }
    if (currentStage < 2 && edgeProxy) {
      return {
        src: edgeProxy,
        stage: 2,
        kind: 'edge_proxy',
        isObjectUrl: false,
      };
    }
    if (currentStage < 3) {
      const canonical = normalizeApprovedGitHubReleaseAudioUrl(clean) ?? clean;
      return {
        src: canonical,
        stage: 3,
        kind: 'direct_fallback',
        isObjectUrl: false,
      };
    }
    return null;
  }

  // Stage 1: Try client CORS fetch to detect Git LFS pointers or re-wrap octet-stream as audio/* Blob
  if (currentStage < 1) {
    try {
      const res = await fetch(clean, {
        method: 'GET',
        signal: AbortSignal.timeout(12_000),
      });
      if (res.ok) {
        const ct = (res.headers.get('content-type') ?? '').toLowerCase();
        const declaredLen = Number(res.headers.get('content-length') ?? '0');

        // Detect GitHub LFS pointer text served on raw.githubusercontent.com
        if (
          ct.startsWith('text/plain') ||
          (declaredLen > 0 && declaredLen < 512)
        ) {
          const text = await res.text();
          if (isProbablyGitLfsPointerText(text)) {
            const lfsMediaUrl = rewriteRawGitHubToMediaLfsUrl(clean);
            if (lfsMediaUrl) {
              return {
                src: lfsMediaUrl,
                stage: 1,
                kind: 'lfs_media',
                isObjectUrl: false,
              };
            }
          }
        } else if (!ct.includes('text/html') && !ct.includes('application/json')) {
          const buf = await res.arrayBuffer();
          const bytes = new Uint8Array(buf);
          const mime = inferAudioMimeTypeFromUrl(clean, ct);
          if (
            (ct.startsWith('audio/') || hasAudioFileMagicBytes(bytes)) &&
            typeof URL !== 'undefined' &&
            typeof URL.createObjectURL === 'function'
          ) {
            const blobUrl = URL.createObjectURL(new Blob([buf], { type: mime }));
            return {
              src: blobUrl,
              stage: 1,
              kind: 'client_blob',
              isObjectUrl: true,
            };
          }
        }
      }
    } catch {
      // CORS / network error — proceed cleanly to Stage 2 Edge audio stream proxy
    }

    // Also try LFS rewrite proactively if URL is raw.githubusercontent.com
    const lfsCandidate = rewriteRawGitHubToMediaLfsUrl(clean);
    if (lfsCandidate && lfsCandidate !== clean) {
      return {
        src: lfsCandidate,
        stage: 1,
        kind: 'lfs_media',
        isObjectUrl: false,
      };
    }
  }

  // Stage 2: Stream via Edge Function (handles Range requests, 302 redirects, Drive confirm & audio/* Content-Type)
  if (currentStage < 2) {
    const proxyUrl = buildEdgeAudioProxyUrl(clean, options?.supabaseUrlOverride);
    if (proxyUrl) {
      return {
        src: proxyUrl,
        stage: 2,
        kind: 'edge_proxy',
        isObjectUrl: false,
      };
    }
  }

  return null;
}
