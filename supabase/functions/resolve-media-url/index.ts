// Supabase Edge Function: resolve-media-url
// Bóc tách link ảnh/GIF/video nhẹ nhất (.mp4 / .webp trước .gif) từ Tenor, Imgur, GIPHY, Wikimedia

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-student-token, range, if-range',
  'Access-Control-Expose-Headers':
    'content-length, content-range, accept-ranges, content-type, etag, last-modified',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
};

const JSON_CACHED_HEADERS = {
  ...CORS_HEADERS,
  'Content-Type': 'application/json',
  'Cache-Control': 'public, max-age=86400',
};

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const ALLOWED_MEDIA_DOMAINS = [
  'tenor.com',
  'giphy.com',
  'gph.is',
  'imgur.com',
  'wikimedia.org',
] as const;

const ALLOWED_AUDIO_DOMAINS = [
  'github.com',
  'raw.githubusercontent.com',
  'media.githubusercontent.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'githubusercontent.com',
  'drive.google.com',
  'drive.usercontent.google.com',
  'docs.google.com',
  'dropbox.com',
  'dl.dropboxusercontent.com',
  'wikimedia.org',
  'supabase.co',
  'supabase.in',
] as const;

const ALLOWED_VIDEO_RELEASE_HOSTS = [
  'github.com',
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
  'githubusercontent.com',
] as const;

const VIDEO_RELEASE_BASE =
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/';

const FETCH_TIMEOUT_MS = 5000;
const AUDIO_FETCH_TIMEOUT_MS = 15000;
const VIDEO_HEADER_TIMEOUT_MS = 15000;
const MAX_REDIRECTS = 5;
const MAX_HTML_BYTES = 512 * 1024;
const MAX_OEMBED_BYTES = 64 * 1024;

class HttpStatusError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isBlockedIpOrLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return true;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // Block any literal IPv6 host
  if (host.includes('[') || host.includes(']') || host.includes(':')) {
    return true;
  }

  // Check IPv4 literals & explicitly reject private/loopback/link-local/CGNAT/reserved ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((part) => Number(part));
    if (octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) {
      return true;
    }
    const [a, b] = octets;
    if (
      a === 0 || // 0.0.0.0/8
      a === 10 || // 10.0.0.0/8
      a === 127 || // 127.0.0.0/8 loopback
      (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 CGNAT
      (a === 169 && b === 254) || // 169.254.0.0/16 link-local & cloud metadata
      (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12 private
      (a === 192 && b === 168) // 192.168.0.0/16 private
    ) {
      return true;
    }
    // Disallow raw public IPv4 literals as well (only allowlisted domains permitted)
    return true;
  }

  return false;
}

function isAllowedMediaDomain(hostname: string): boolean {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  return ALLOWED_MEDIA_DOMAINS.some(
    (domain) => clean === domain || clean.endsWith(`.${domain}`)
  );
}

function validateSafeMediaUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new HttpStatusError(400, 'URL không hợp lệ.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new HttpStatusError(400, 'Chỉ hỗ trợ URL giao thức HTTP hoặc HTTPS.');
  }

  if (parsed.username || parsed.password) {
    throw new HttpStatusError(400, 'URL không được chứa thông tin xác thực.');
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new HttpStatusError(400, 'Cổng URL không được phép.');
  }

  if (isBlockedIpOrLocalHost(parsed.hostname)) {
    throw new HttpStatusError(400, 'Host nội bộ hoặc địa chỉ IP không được phép.');
  }

  if (!isAllowedMediaDomain(parsed.hostname)) {
    throw new HttpStatusError(
      400,
      'Tên miền URL không nằm trong danh sách cho phép (Tenor, GIPHY, Imgur, Wikimedia).'
    );
  }

  return parsed;
}

function tryNormalizeSafeOutputUrl(candidate: string | null | undefined): string | null {
  if (!candidate) return null;
  try {
    return validateSafeMediaUrl(candidate).toString();
  } catch {
    return null;
  }
}

async function fetchSafeWithManualRedirects(
  initialUrl: string,
  acceptHeader: string
): Promise<{ res: Response; finalUrl: string }> {
  let currentUrl = validateSafeMediaUrl(initialUrl).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res: Response;
    try {
      res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: acceptHeader,
        },
      });
    } catch (err) {
      if (err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        throw new HttpStatusError(504, 'Hết thời gian chờ kết nối tới nguồn media (5s).');
      }
      throw err;
    }

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get('location');
      await res.body?.cancel().catch(() => undefined);
      if (!location) {
        throw new HttpStatusError(502, 'Phản hồi chuyển hướng thiếu header Location.');
      }
      if (hop === MAX_REDIRECTS) {
        throw new HttpStatusError(400, 'Vượt quá số lần chuyển hướng URL cho phép.');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = validateSafeMediaUrl(nextUrl).toString();
      continue;
    }

    return { res, finalUrl: currentUrl };
  }

  throw new HttpStatusError(400, 'Vượt quá số lần chuyển hướng URL cho phép.');
}

async function readBodyTextLimited(res: Response, maxBytes: number): Promise<string> {
  const declaredLen = Number(res.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    await res.body?.cancel().catch(() => undefined);
    throw new HttpStatusError(413, 'Nội dung phản hồi vượt quá dung lượng cho phép.');
  }

  if (!res.body) return '';

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new HttpStatusError(413, 'Nội dung phản hồi vượt quá dung lượng cho phép.');
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

function detectTypeFromUrl(url: string): 'image' | 'gif' | 'video' {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    if (/\.(mp4|webm|mov)$/i.test(pathname)) return 'video';
    if (/\.gif$/i.test(pathname)) return 'gif';
    return 'image';
  } catch {
    return 'image';
  }
}

function extractMetaContent(html: string, attrName: string, attrVal: string): string | null {
  const escaped = attrVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]*${attrName}=["']${escaped}["'][^>]*content=["']([^"']+)["'][^>]*>`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]*content=["']([^"']+)["'][^>]*${attrName}=["']${escaped}["'][^>]*>`,
    'i'
  );
  const m = html.match(re1) || html.match(re2);
  return m?.[1]?.replace(/&amp;/g, '&').trim() ?? null;
}

function isAllowedAudioDomain(hostname: string): boolean {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  return ALLOWED_AUDIO_DOMAINS.some(
    (domain) => clean === domain || clean.endsWith(`.${domain}`)
  );
}

function validateSafeAudioUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new HttpStatusError(400, 'URL audio không hợp lệ.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new HttpStatusError(400, 'Chỉ hỗ trợ URL giao thức HTTP hoặc HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new HttpStatusError(400, 'URL không được chứa thông tin xác thực.');
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new HttpStatusError(400, 'Cổng URL không được phép.');
  }
  if (isBlockedIpOrLocalHost(parsed.hostname)) {
    throw new HttpStatusError(400, 'Host nội bộ hoặc địa chỉ IP không được phép.');
  }
  if (!isAllowedAudioDomain(parsed.hostname)) {
    throw new HttpStatusError(
      400,
      'Tên miền URL audio chưa nằm trong danh sách cho phép (GitHub, Google Drive, Dropbox, Supabase Storage).'
    );
  }
  return parsed;
}

function normalizeInputAudioUrl(rawUrl: string): string {
  const val = rawUrl.trim();
  const ghMatch = val.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/([^?#]+)/i
  );
  if (ghMatch) {
    return `https://raw.githubusercontent.com/${ghMatch[1]}/${ghMatch[2]}/${ghMatch[3].replace(/ /g, '%20')}`;
  }
  const driveMatch = val.match(
    /^https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i
  );
  if (driveMatch?.[1]) {
    return `https://drive.usercontent.google.com/download?id=${driveMatch[1]}&export=download&confirm=t`;
  }
  const driveUcMatch = val.match(
    /^https?:\/\/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i
  );
  if (driveUcMatch?.[1]) {
    return `https://drive.usercontent.google.com/download?id=${driveUcMatch[1]}&export=download&confirm=t`;
  }
  if (/^https?:\/\/(?:www\.)?dropbox\.com\//i.test(val)) {
    if (/[?&]dl=[01]\b/i.test(val)) {
      return val.replace(/([?&])dl=[01]\b/i, '$1raw=1');
    }
    if (!/[?&]raw=1\b/i.test(val)) {
      return `${val}${val.includes('?') ? '&' : '?'}raw=1`;
    }
  }
  return val.replace(/ /g, '%20');
}

function inferAudioMimeForStream(url: string, upstreamCt: string): string {
  const ct = upstreamCt.split(';')[0].trim().toLowerCase();
  if (ct.startsWith('audio/')) {
    return ct === 'audio/mp3' ? 'audio/mpeg' : ct;
  }
  const clean = url.split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.m4a')) return 'audio/mp4';
  if (clean.endsWith('.aac')) return 'audio/aac';
  if (clean.endsWith('.wav')) return 'audio/wav';
  if (clean.endsWith('.ogg')) return 'audio/ogg';
  if (clean.endsWith('.webm')) return 'audio/webm';
  return 'audio/mpeg';
}

async function fetchSafeAudioWithRedirects(
  initialUrl: string,
  rangeHeader: string | null,
  extraAuthToken?: string
): Promise<{ res: Response; finalUrl: string }> {
  let currentUrl = validateSafeAudioUrl(initialUrl).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const reqHeaders: Record<string, string> = {
      'User-Agent': BROWSER_UA,
      Accept: 'audio/*,*/*;q=0.8',
    };
    if (rangeHeader) {
      reqHeaders.Range = rangeHeader;
    }
    if (
      extraAuthToken &&
      hop === 0 &&
      /^https:\/\/(?:api\.github\.com|raw\.githubusercontent\.com|github\.com)\//i.test(
        currentUrl
      )
    ) {
      reqHeaders.Authorization = `Bearer ${extraAuthToken}`;
    }

    let res: Response;
    try {
      res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(AUDIO_FETCH_TIMEOUT_MS),
        headers: reqHeaders,
      });
    } catch (err) {
      if (
        err instanceof DOMException &&
        (err.name === 'TimeoutError' || err.name === 'AbortError')
      ) {
        throw new HttpStatusError(504, 'Hết thời gian chờ kết nối tới nguồn audio.');
      }
      throw err;
    }

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get('location');
      await res.body?.cancel().catch(() => undefined);
      if (!location) {
        throw new HttpStatusError(502, 'Phản hồi chuyển hướng thiếu Location.');
      }
      if (hop === MAX_REDIRECTS) {
        throw new HttpStatusError(400, 'Vượt quá số lần chuyển hướng URL cho phép.');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = validateSafeAudioUrl(nextUrl).toString();
      continue;
    }

    return { res, finalUrl: currentUrl };
  }

  throw new HttpStatusError(400, 'Vượt quá số lần chuyển hướng URL cho phép.');
}

function isConfiguredGitHubMediaRepoUrl(rawUrl: string, configuredRepo: string): boolean {
  if (!configuredRepo) return false;
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const pathLower = parsed.pathname.toLowerCase();
    if (
      host === 'raw.githubusercontent.com' ||
      host === 'github.com' ||
      host === 'media.githubusercontent.com'
    ) {
      const normalizedPath = host === 'media.githubusercontent.com'
        ? pathLower.replace(/^\/media\//, '/')
        : pathLower;
      return normalizedPath.startsWith(`/${configuredRepo}/`);
    }
  } catch {
    return false;
  }
  return false;
}

function sanitizeAudioRangeHeader(rawRange: string | null): string | null {
  if (!rawRange) return null;
  const trimmed = rawRange.trim();
  return /^bytes=\d*-\d*$/i.test(trimmed) ? trimmed : null;
}

async function handleAudioStreamProxy(req: Request, rawTargetUrl: string): Promise<Response> {
  const normalized = normalizeInputAudioUrl(rawTargetUrl);
  const rangeHeader = sanitizeAudioRangeHeader(req.headers.get('range'));

  // Scope server GITHUB_TOKEN strictly to exact owner/repo pathname prefix
  const configuredRepo = (Deno.env.get('GITHUB_MEDIA_REPO') ?? '').trim().toLowerCase();
  const configuredToken = (Deno.env.get('GITHUB_TOKEN') ?? '').trim();

  let { res, finalUrl } = await fetchSafeAudioWithRedirects(normalized, rangeHeader);

  if (
    (res.status === 401 || res.status === 403 || res.status === 404) &&
    configuredRepo &&
    configuredToken &&
    isConfiguredGitHubMediaRepoUrl(normalized, configuredRepo)
  ) {
    await res.body?.cancel().catch(() => undefined);
    const retried = await fetchSafeAudioWithRedirects(
      normalized,
      rangeHeader,
      configuredToken
    );
    res = retried.res;
    finalUrl = retried.finalUrl;
  }

  // Handle GitHub LFS pointer text served on raw.githubusercontent.com -> media.githubusercontent.com
  const initialCt = (res.headers.get('content-type') ?? '').toLowerCase();
  const rawMatch = normalized.match(
    /^https?:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^?#]+)/i
  );
  if (
    rawMatch &&
    (initialCt.startsWith('text/plain') ||
      Number(res.headers.get('content-length') ?? '0') > 0 &&
        Number(res.headers.get('content-length') ?? '0') < 512)
  ) {
    const snippet = await readBodyTextLimited(res, 4096).catch(() => '');
    if (/^\s*version\s+https:\/\/git-lfs\.github\.com\/spec\/v1\b/i.test(snippet)) {
      const mediaUrl = `https://media.githubusercontent.com/media/${rawMatch[1]}/${rawMatch[2]}/${rawMatch[3]}`;
      const lfsFetched = await fetchSafeAudioWithRedirects(mediaUrl, rangeHeader);
      res = lfsFetched.res;
      finalUrl = lfsFetched.finalUrl;
    } else {
      throw new HttpStatusError(415, 'File trên GitHub không phải dữ liệu audio hợp lệ.');
    }
  }

  const resolvedCt = (res.headers.get('content-type') ?? '').toLowerCase();
  if (!res.ok && res.status !== 206) {
    await res.body?.cancel().catch(() => undefined);
    throw new HttpStatusError(
      res.status === 404 ? 404 : 502,
      `Không tải được audio từ nguồn gốc (HTTP ${res.status}).`
    );
  }
  if (
    resolvedCt.includes('text/html') ||
    resolvedCt.includes('application/json') ||
    resolvedCt.includes('application/zip') ||
    resolvedCt.includes('application/x-msdownload') ||
    resolvedCt.includes('application/x-executable') ||
    (resolvedCt &&
      !resolvedCt.startsWith('audio/') &&
      !resolvedCt.startsWith('video/mp4') &&
      !resolvedCt.startsWith('application/octet-stream') &&
      !resolvedCt.startsWith('binary/octet-stream'))
  ) {
    await res.body?.cancel().catch(() => undefined);
    throw new HttpStatusError(
      415,
      'Đường dẫn không trỏ tới tệp audio hợp lệ.'
    );
  }

  const outHeaders = new Headers(CORS_HEADERS);
  // Prefer the original normalized URL for extension detection because GitHub Release
  // redirects strip the file extension from finalUrl's pathname (blob UUID).
  outHeaders.set('Content-Type', inferAudioMimeForStream(normalized || finalUrl, resolvedCt));
  outHeaders.set('Content-Disposition', 'inline');
  outHeaders.set('Accept-Ranges', res.headers.get('accept-ranges') || 'bytes');
  outHeaders.set('Cache-Control', 'public, max-age=3600');
  const contentLength = res.headers.get('content-length');
  if (contentLength) outHeaders.set('Content-Length', contentLength);
  const contentRange = res.headers.get('content-range');
  if (contentRange) outHeaders.set('Content-Range', contentRange);

  if (req.method === 'HEAD') {
    await res.body?.cancel().catch(() => undefined);
    return new Response(null, {
      status: res.status === 206 ? 206 : 200,
      headers: outHeaders,
    });
  }

  return new Response(res.body, {
    status: res.status === 206 ? 206 : 200,
    headers: outHeaders,
  });
}

function isAllowedVideoReleaseHost(hostname: string): boolean {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  return ALLOWED_VIDEO_RELEASE_HOSTS.some(
    (domain) => clean === domain || clean.endsWith(`.${domain}`)
  );
}

function validateSafeVideoHopUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new HttpStatusError(400, 'URL video không hợp lệ.');
  }
  if (parsed.protocol !== 'https:') {
    throw new HttpStatusError(400, 'Chỉ hỗ trợ URL video giao thức HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new HttpStatusError(400, 'URL video không được chứa thông tin xác thực.');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new HttpStatusError(400, 'Cổng URL video không được phép.');
  }
  if (isBlockedIpOrLocalHost(parsed.hostname)) {
    throw new HttpStatusError(400, 'Host nội bộ hoặc địa chỉ IP không được phép.');
  }
  if (!isAllowedVideoReleaseHost(parsed.hostname)) {
    throw new HttpStatusError(400, 'Nguồn chuyển hướng video không nằm trong danh sách cho phép.');
  }
  return parsed;
}

function normalizeApprovedVideoReleaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const match = trimmed.match(
    /^https:\/\/github\.com\/thangloinvy\/toeic-vocabulary-gif\/releases\/download\/([^/?#]+)\/([^/?#]+)$/i
  );
  if (!match) {
    throw new HttpStatusError(400, 'Chỉ hỗ trợ phát MP4 từ kho tài nguyên học liệu đã phê duyệt.');
  }
  let tag: string;
  let file: string;
  try {
    tag = decodeURIComponent(match[1]);
    file = decodeURIComponent(match[2]);
  } catch {
    throw new HttpStatusError(400, 'Đường dẫn video MP4 chứa mã hóa không hợp lệ.');
  }
  if (
    !tag ||
    !file ||
    /[\p{Cc}\s\\%?#]/u.test(tag) ||
    /[\p{Cc}/\\%?#]/u.test(file) ||
    tag.split('/').some((part) => !part || part === '.' || part === '..') ||
    !/^.+\.mp4$/i.test(file)
  ) {
    throw new HttpStatusError(400, 'Tên file hoặc tag video MP4 không hợp lệ.');
  }
  return `${VIDEO_RELEASE_BASE}${encodeURIComponent(tag)}/${encodeURIComponent(file)}`;
}

const VIDEO_SIGNED_URL_TTL_MS = 10 * 60 * 1000;
const VIDEO_SIGNED_URL_CACHE_MAX = 64;
const signedVideoUrlCache = new Map<string, { url: string; expiresAt: number }>();

function cacheSignedVideoUrl(canonicalUrl: string, finalUrl: string): void {
  if (!finalUrl || finalUrl === canonicalUrl) return;
  if (signedVideoUrlCache.size >= VIDEO_SIGNED_URL_CACHE_MAX) {
    const oldestKey = signedVideoUrlCache.keys().next().value;
    if (oldestKey) signedVideoUrlCache.delete(oldestKey);
  }
  signedVideoUrlCache.set(canonicalUrl, {
    url: finalUrl,
    expiresAt: Date.now() + VIDEO_SIGNED_URL_TTL_MS,
  });
}

async function fetchVideoHopWithHeaderTimeout(
  targetUrl: string,
  method: 'GET' | 'HEAD',
  rangeHeader: string | null,
  ifRangeHeader: string | null,
  clientSignal?: AbortSignal
): Promise<Response> {
  const reqHeaders: Record<string, string> = {
    'User-Agent': BROWSER_UA,
    Accept: 'video/mp4,*/*;q=0.8',
  };
  if (rangeHeader) reqHeaders.Range = rangeHeader;
  if (ifRangeHeader) reqHeaders['If-Range'] = ifRangeHeader;

  // Timeout covers upstream connection + headers only so long range streams are never aborted mid-transfer.
  const hopController = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    hopController.abort();
  }, VIDEO_HEADER_TIMEOUT_MS);
  const onClientAbort = () => hopController.abort();
  if (clientSignal) {
    if (clientSignal.aborted) hopController.abort();
    else clientSignal.addEventListener('abort', onClientAbort, { once: true });
  }

  try {
    return await fetch(targetUrl, {
      method,
      redirect: 'manual',
      signal: hopController.signal,
      headers: reqHeaders,
    });
  } catch (err) {
    if (timedOut) {
      throw new HttpStatusError(504, 'Hết thời gian chờ kết nối tới nguồn video.');
    }
    if (clientSignal?.aborted) {
      throw new HttpStatusError(499, 'Trình duyệt đã ngắt kết nối luồng video.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    clientSignal?.removeEventListener('abort', onClientAbort);
  }
}

async function fetchSafeVideoWithRedirects(
  initialUrl: string,
  method: 'GET' | 'HEAD',
  rangeHeader: string | null,
  ifRangeHeader: string | null,
  clientSignal?: AbortSignal
): Promise<Response> {
  const cached = signedVideoUrlCache.get(initialUrl);
  if (cached && Date.now() < cached.expiresAt) {
    const directRes = await fetchVideoHopWithHeaderTimeout(
      cached.url,
      method,
      rangeHeader,
      ifRangeHeader,
      clientSignal
    );
    if (![301, 302, 303, 307, 308, 401, 403, 404, 410].includes(directRes.status)) {
      return directRes;
    }
    await directRes.body?.cancel().catch(() => undefined);
    signedVideoUrlCache.delete(initialUrl);
  } else if (cached) {
    signedVideoUrlCache.delete(initialUrl);
  }

  let currentUrl = validateSafeVideoHopUrl(initialUrl).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetchVideoHopWithHeaderTimeout(
      currentUrl,
      method,
      rangeHeader,
      ifRangeHeader,
      clientSignal
    );

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get('location');
      await res.body?.cancel().catch(() => undefined);
      if (!location) {
        throw new HttpStatusError(502, 'Phản hồi chuyển hướng video thiếu Location.');
      }
      if (hop === MAX_REDIRECTS) {
        throw new HttpStatusError(400, 'Vượt quá số lần chuyển hướng video cho phép.');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = validateSafeVideoHopUrl(nextUrl).toString();
      continue;
    }

    if (res.ok || res.status === 206) {
      cacheSignedVideoUrl(initialUrl, currentUrl);
    }
    return res;
  }

  throw new HttpStatusError(400, 'Vượt quá số lần chuyển hướng video cho phép.');
}

async function handleVideoStreamProxy(req: Request, rawTargetUrl: string): Promise<Response> {
  const canonicalUrl = normalizeApprovedVideoReleaseUrl(rawTargetUrl);
  const method: 'GET' | 'HEAD' = req.method === 'HEAD' ? 'HEAD' : 'GET';
  const rangeHeader = req.headers.get('range')?.trim() || null;
  const ifRangeHeader = req.headers.get('if-range');

  const res = await fetchSafeVideoWithRedirects(
    canonicalUrl,
    method,
    rangeHeader,
    ifRangeHeader,
    req.signal
  );

  if (res.status === 416) {
    await res.body?.cancel().catch(() => undefined);
    const out416 = new Headers(CORS_HEADERS);
    out416.set('Accept-Ranges', 'bytes');
    const cr416 = res.headers.get('content-range');
    if (cr416) out416.set('Content-Range', cr416);
    return new Response(null, { status: 416, headers: out416 });
  }

  const resolvedCt = (res.headers.get('content-type') ?? '').toLowerCase();
  if (!res.ok && res.status !== 206) {
    await res.body?.cancel().catch(() => undefined);
    throw new HttpStatusError(
      res.status === 404 ? 404 : 502,
      `Không tải được video từ nguồn gốc (HTTP ${res.status}).`
    );
  }
  if (resolvedCt.includes('text/html') || resolvedCt.includes('application/json')) {
    await res.body?.cancel().catch(() => undefined);
    throw new HttpStatusError(
      415,
      'Đường dẫn không trỏ tới tệp video MP4 trực tiếp.'
    );
  }

  // Safari AVFoundation refuses or stalls on application/octet-stream + attachment.
  const outHeaders = new Headers(CORS_HEADERS);
  outHeaders.set('Content-Type', 'video/mp4');
  outHeaders.set('Content-Disposition', 'inline');
  outHeaders.set('Accept-Ranges', res.headers.get('accept-ranges') || 'bytes');
  outHeaders.set('Cache-Control', 'public, max-age=3600');
  for (const header of ['content-length', 'content-range', 'etag', 'last-modified']) {
    const val = res.headers.get(header);
    if (val) outHeaders.set(header, val);
  }

  if (method === 'HEAD') {
    await res.body?.cancel().catch(() => undefined);
    return new Response(null, {
      status: res.status === 206 ? 206 : 200,
      headers: outHeaders,
    });
  }

  return new Response(res.body, {
    status: res.status === 206 ? 206 : 200,
    headers: outHeaders,
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    if (req.method === 'GET' || req.method === 'HEAD') {
      const reqUrl = new URL(req.url);
      const mode = reqUrl.searchParams.get('mode');
      if (mode === 'video') {
        const target = (reqUrl.searchParams.get('url') ?? '').trim();
        if (!target) {
          throw new HttpStatusError(400, 'Thiếu tham số url video.');
        }
        return await handleVideoStreamProxy(req, target);
      }
      if (mode === 'audio') {
        const target = (reqUrl.searchParams.get('url') ?? '').trim();
        if (!target) {
          throw new HttpStatusError(400, 'Thiếu tham số url audio.');
        }
        return await handleAudioStreamProxy(req, target);
      }
      throw new HttpStatusError(405, 'Chỉ hỗ trợ GET/HEAD ?mode=audio|video hoặc POST.');
    }

    if (req.method !== 'POST') {
      throw new HttpStatusError(405, 'Phương thức không được hỗ trợ.');
    }
    const body = (await req.json()) as { url?: string };
    const inputUrl = (body?.url ?? '').trim();

    if (!inputUrl) {
      throw new HttpStatusError(400, 'URL không hợp lệ.');
    }

    const { res, finalUrl } = await fetchSafeWithManualRedirects(
      inputUrl,
      'text/html,application/xhtml+xml,image/*,video/*,*/*;q=0.8'
    );

    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();

    if (contentType.startsWith('video/')) {
      await res.body?.cancel().catch(() => undefined);
      return new Response(
        JSON.stringify({ resolvedUrl: finalUrl, mediaType: 'video' }),
        { headers: JSON_CACHED_HEADERS }
      );
    }

    if (contentType.startsWith('image/')) {
      await res.body?.cancel().catch(() => undefined);
      return new Response(
        JSON.stringify({
          resolvedUrl: finalUrl,
          mediaType: contentType.includes('gif') ? 'gif' : 'image',
        }),
        { headers: JSON_CACHED_HEADERS }
      );
    }

    const html = await readBodyTextLimited(res, MAX_HTML_BYTES);

    // 1) Ưu tiên .mp4 siêu nhẹ trước tiên (og:video:url, og:video:secure_url, media.tenor.com/*.mp4)
    const ogVideo = tryNormalizeSafeOutputUrl(
      extractMetaContent(html, 'property', 'og:video:url') ||
        extractMetaContent(html, 'property', 'og:video:secure_url') ||
        extractMetaContent(html, 'property', 'og:video')
    );

    if (ogVideo && /\.(mp4|webm|mov)(?:\?|$)/i.test(ogVideo)) {
      return new Response(
        JSON.stringify({ resolvedUrl: ogVideo, mediaType: 'video' }),
        { headers: JSON_CACHED_HEADERS }
      );
    }

    const htmlMp4Match =
      html.match(/https:\/\/media\d*\.tenor\.com\/[^"'\s<>]+\.mp4/i) ||
      html.match(/https:\/\/[^"'\s<>]+\.mp4(?:\?[^"'\s<>]*)?/i);
    const safeHtmlMp4 = tryNormalizeSafeOutputUrl(htmlMp4Match?.[0]);
    if (safeHtmlMp4) {
      return new Response(
        JSON.stringify({ resolvedUrl: safeHtmlMp4, mediaType: 'video' }),
        { headers: JSON_CACHED_HEADERS }
      );
    }

    // 2) Ưu tiên .webp nhẹ thứ nhì (media.tenor.com/*.webp hoặc og:image *.webp)
    const htmlWebpMatch = html.match(/https:\/\/media\d*\.tenor\.com\/[^"'\s<>]+\.webp/i);
    const safeHtmlWebp = tryNormalizeSafeOutputUrl(htmlWebpMatch?.[0]);
    if (safeHtmlWebp) {
      return new Response(
        JSON.stringify({ resolvedUrl: safeHtmlWebp, mediaType: 'image' }),
        { headers: JSON_CACHED_HEADERS }
      );
    }

    const ogImage = tryNormalizeSafeOutputUrl(
      extractMetaContent(html, 'property', 'og:image') ||
        extractMetaContent(html, 'name', 'twitter:image') ||
        extractMetaContent(html, 'property', 'og:image:secure_url')
    );

    if (ogImage && /\.webp(?:\?|$)/i.test(ogImage)) {
      return new Response(
        JSON.stringify({ resolvedUrl: ogImage, mediaType: 'image' }),
        { headers: JSON_CACHED_HEADERS }
      );
    }

    // 3) Tenor oEmbed fallback nếu chưa thấy .mp4/.webp trong HTML
    if (/^https?:\/\/(?:www\.)?tenor\.com\//i.test(finalUrl)) {
      try {
        const oembedUrl = `https://tenor.com/oembed?url=${encodeURIComponent(finalUrl)}`;
        const { res: oembedRes } = await fetchSafeWithManualRedirects(
          oembedUrl,
          'application/json'
        );
        if (oembedRes.ok) {
          const oembedText = await readBodyTextLimited(oembedRes, MAX_OEMBED_BYTES);
          const oembedData = JSON.parse(oembedText) as {
            url?: string;
            thumbnail_url?: string;
          };
          const tenorDirect = tryNormalizeSafeOutputUrl(
            oembedData.url || oembedData.thumbnail_url
          );
          if (tenorDirect) {
            return new Response(
              JSON.stringify({
                resolvedUrl: tenorDirect,
                mediaType: detectTypeFromUrl(tenorDirect),
              }),
              { headers: JSON_CACHED_HEADERS }
            );
          }
        } else {
          await oembedRes.body?.cancel().catch(() => undefined);
        }
      } catch {
        // ignore fallback failure
      }
    }

    // 4) Cuối cùng mới lấy og:image / .gif
    if (ogImage) {
      return new Response(
        JSON.stringify({
          resolvedUrl: ogImage,
          mediaType: detectTypeFromUrl(ogImage),
        }),
        { headers: JSON_CACHED_HEADERS }
      );
    }

    return new Response(
      JSON.stringify({
        error: 'Không tìm thấy ảnh/GIF/video gốc trong trang web này.',
      }),
      { status: 404, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const status =
      err instanceof HttpStatusError
        ? err.status
        : err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError')
          ? 504
          : 500;
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Lỗi bóc tách URL media.',
      }),
      { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  }
});
