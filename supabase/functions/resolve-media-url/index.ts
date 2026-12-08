// Supabase Edge Function: resolve-media-url
// Bóc tách link ảnh/GIF/video nhẹ nhất (.mp4 / .webp trước .gif) từ Tenor, Imgur, GIPHY, Wikimedia

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-student-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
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

const FETCH_TIMEOUT_MS = 5000;
const MAX_REDIRECTS = 4;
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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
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
