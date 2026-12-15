const VIDEO_RELEASE_BASE =
  'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/';

const ALLOWED_VIDEO_RELEASE_HOSTS = [
  'github.com',
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
  'githubusercontent.com',
];

export const MAX_RANGE_CHUNK_BYTES = 2 * 1024 * 1024;
const SIGNED_URL_TTL_MS = 10 * 60 * 1000;
const SIGNED_URL_CACHE_MAX = 64;
const HEADER_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-student-token, range, if-range',
  'Access-Control-Expose-Headers':
    'content-length, content-range, accept-ranges, content-type, etag, last-modified',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
};

const signedUrlCache = new Map();

class HttpStatusError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function normalizeApprovedVideoReleaseUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  const match = trimmed.match(
    /^https:\/\/github\.com\/thangloinvy\/toeic-vocabulary-gif\/releases\/download\/([^/?#]+)\/([^/?#]+)$/i
  );
  if (!match) return null;

  let tag;
  let file;
  try {
    tag = decodeURIComponent(match[1]);
    file = decodeURIComponent(match[2]);
  } catch {
    return null;
  }

  if (
    !tag ||
    !file ||
    /[\p{Cc}\s\\%?#]/u.test(tag) ||
    /[\p{Cc}/\\%?#]/u.test(file) ||
    tag.split('/').some((part) => !part || part === '.' || part === '..') ||
    !/^.+\.mp4$/i.test(file)
  ) {
    return null;
  }

  return `${VIDEO_RELEASE_BASE}${encodeURIComponent(tag)}/${encodeURIComponent(file)}`;
}

export function capRangeHeader(rangeHeader, maxBytes = MAX_RANGE_CHUNK_BYTES) {
  if (!rangeHeader || typeof rangeHeader !== 'string') return null;
  const trimmed = rangeHeader.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^bytes=(\d+)-(\d*)$/i);
  if (!match) return trimmed;

  const start = Number(match[1]);
  if (!Number.isSafeInteger(start) || start < 0) return trimmed;

  if (match[2] !== '') {
    const end = Number(match[2]);
    if (!Number.isSafeInteger(end) || end < start) return trimmed;
    if (end - start + 1 <= maxBytes) return `bytes=${start}-${end}`;
  }
  return `bytes=${start}-${start + maxBytes - 1}`;
}

function isBlockedIpOrLocalHost(hostname) {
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
  if (host.includes('[') || host.includes(']') || host.includes(':')) {
    return true;
  }
  if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) {
    return true;
  }
  return false;
}

function isAllowedVideoReleaseHost(hostname) {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  return ALLOWED_VIDEO_RELEASE_HOSTS.some(
    (domain) => clean === domain || clean.endsWith(`.${domain}`)
  );
}

function validateSafeVideoHopUrl(rawUrl) {
  let parsed;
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

function cacheSignedUrl(canonicalUrl, finalUrl) {
  if (!finalUrl || finalUrl === canonicalUrl) return;
  if (signedUrlCache.size >= SIGNED_URL_CACHE_MAX) {
    const oldestKey = signedUrlCache.keys().next().value;
    if (oldestKey) signedUrlCache.delete(oldestKey);
  }
  signedUrlCache.set(canonicalUrl, {
    url: finalUrl,
    expiresAt: Date.now() + SIGNED_URL_TTL_MS,
  });
}

async function fetchHopWithHeaderTimeout(url, method, rangeHeader, ifRangeHeader, clientSignal) {
  const reqHeaders = {
    'User-Agent': BROWSER_UA,
    Accept: 'video/mp4,*/*;q=0.8',
  };
  if (rangeHeader) reqHeaders.Range = rangeHeader;
  if (ifRangeHeader) reqHeaders['If-Range'] = ifRangeHeader;

  const hopController = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    hopController.abort();
  }, HEADER_TIMEOUT_MS);
  const onClientAbort = () => hopController.abort();
  if (clientSignal) {
    if (clientSignal.aborted) hopController.abort();
    else clientSignal.addEventListener('abort', onClientAbort, { once: true });
  }

  try {
    return await fetch(url, {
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
  canonicalUrl,
  method,
  rangeHeader,
  ifRangeHeader,
  clientSignal
) {
  const cached = signedUrlCache.get(canonicalUrl);
  if (cached && Date.now() < cached.expiresAt) {
    const directRes = await fetchHopWithHeaderTimeout(
      cached.url,
      method,
      rangeHeader,
      ifRangeHeader,
      clientSignal
    );
    if (
      ![301, 302, 303, 307, 308, 401, 403, 404, 410].includes(directRes.status)
    ) {
      return directRes;
    }
    await directRes.body?.cancel().catch(() => undefined);
    signedUrlCache.delete(canonicalUrl);
  } else if (cached) {
    signedUrlCache.delete(canonicalUrl);
  }

  let currentUrl = validateSafeVideoHopUrl(canonicalUrl).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetchHopWithHeaderTimeout(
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
      cacheSignedUrl(canonicalUrl, currentUrl);
    }
    return res;
  }

  throw new HttpStatusError(400, 'Vượt quá số lần chuyển hướng video cho phép.');
}

async function handleStream(request, method) {
  try {
    const reqUrl = new URL(request.url, 'https://fluencycoach.vercel.app');
    const rawTarget = (reqUrl.searchParams.get('url') ?? '').trim();
    const canonicalUrl = normalizeApprovedVideoReleaseUrl(rawTarget);
    if (!canonicalUrl) {
      throw new HttpStatusError(400, 'Chỉ hỗ trợ phát MP4 từ kho tài nguyên học liệu đã phê duyệt.');
    }

    const cappedRange = capRangeHeader(request.headers.get('range'));
    const ifRangeHeader = request.headers.get('if-range');

    const res = await fetchSafeVideoWithRedirects(
      canonicalUrl,
      method,
      cappedRange,
      ifRangeHeader,
      request.signal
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
      throw new HttpStatusError(415, 'Đường dẫn không trỏ tới tệp video MP4 trực tiếp.');
    }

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
  } catch (err) {
    const status = err instanceof HttpStatusError ? err.status : 500;
    const message = err instanceof Error ? err.message : 'Lỗi phát luồng video.';
    return new Response(
      method === 'HEAD' ? null : JSON.stringify({ error: message }),
      {
        status,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      }
    );
  }
}

export async function GET(request) {
  return handleStream(request, 'GET');
}

export async function HEAD(request) {
  return handleStream(request, 'HEAD');
}

export async function OPTIONS() {
  return new Response('ok', { headers: CORS_HEADERS });
}
