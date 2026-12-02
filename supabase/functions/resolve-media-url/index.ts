// Supabase Edge Function: resolve-media-url
// Bóc tách link ảnh/GIF/video thật từ Tenor, Imgur, GIPHY rút gọn hoặc trang web có og:image

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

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

    if (!inputUrl || !/^https?:\/\//i.test(inputUrl)) {
      return new Response(
        JSON.stringify({ error: 'URL không hợp lệ.' }),
        { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    // Ưu tiên Tenor oEmbed nếu là link tenor.com
    if (/^https?:\/\/(?:www\.)?tenor\.com\//i.test(inputUrl)) {
      try {
        const oembedRes = await fetch(
          `https://tenor.com/oembed?url=${encodeURIComponent(inputUrl)}`,
          { headers: { 'User-Agent': BROWSER_UA } }
        );
        if (oembedRes.ok) {
          const oembedData = (await oembedRes.json()) as {
            url?: string;
            thumbnail_url?: string;
          };
          const tenorDirect = oembedData.url || oembedData.thumbnail_url;
          if (tenorDirect && /^https?:\/\//i.test(tenorDirect)) {
            return new Response(
              JSON.stringify({
                resolvedUrl: tenorDirect,
                mediaType: detectTypeFromUrl(tenorDirect),
              }),
              { headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
            );
          }
        }
      } catch {
        // Fallback sang parse HTML bên dưới
      }
    }

    const res = await fetch(inputUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,image/*,video/*,*/*;q=0.8',
      },
    });

    const finalUrl = res.url || inputUrl;
    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();

    if (contentType.startsWith('image/')) {
      return new Response(
        JSON.stringify({
          resolvedUrl: finalUrl,
          mediaType: contentType.includes('gif') ? 'gif' : 'image',
        }),
        { headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    if (contentType.startsWith('video/')) {
      return new Response(
        JSON.stringify({
          resolvedUrl: finalUrl,
          mediaType: 'video',
        }),
        { headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    const html = await res.text();

    // Với Tenor HTML, ưu tiên link media.tenor.com nếu có
    if (finalUrl.includes('tenor.com')) {
      const tenorGifMatch = html.match(
        /https:\/\/media\d*\.tenor\.com\/[^"'\s<>]+\.gif/i
      );
      if (tenorGifMatch?.[0]) {
        return new Response(
          JSON.stringify({ resolvedUrl: tenorGifMatch[0], mediaType: 'gif' }),
          { headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }
    }

    const ogImage =
      extractMetaContent(html, 'property', 'og:image') ||
      extractMetaContent(html, 'name', 'twitter:image') ||
      extractMetaContent(html, 'property', 'og:image:secure_url');

    const ogVideo =
      extractMetaContent(html, 'property', 'og:video:url') ||
      extractMetaContent(html, 'property', 'og:video:secure_url') ||
      extractMetaContent(html, 'property', 'og:video');

    if (ogImage && /^https?:\/\//i.test(ogImage)) {
      const mt = detectTypeFromUrl(ogImage);
      return new Response(
        JSON.stringify({ resolvedUrl: ogImage, mediaType: mt }),
        { headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    if (ogVideo && /^https?:\/\//i.test(ogVideo) && /\.(mp4|webm|mov)/i.test(ogVideo)) {
      return new Response(
        JSON.stringify({ resolvedUrl: ogVideo, mediaType: 'video' }),
        { headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({
        error: 'Không tìm thấy ảnh/GIF/video gốc trong trang web này.',
      }),
      { status: 404, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Lỗi bóc tách URL media.',
      }),
      { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  }
});
