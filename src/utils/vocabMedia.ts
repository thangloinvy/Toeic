import { VocabMediaType } from '../types';

export interface NormalizedMedia {
  url: string;
  type: VocabMediaType;
}

/**
 * Trích xuất GIPHY ID từ mọi biến thể URL GIPHY.
 */
export function extractGiphyId(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname;
    if (!host.includes('giphy.com')) return null;

    const embedMatch = pathname.match(/^\/embed\/([a-zA-Z0-9]+)/i);
    if (embedMatch?.[1]) return embedMatch[1];

    const gifsMatch = pathname.match(/^\/gifs\/(?:[^/]+-)?([a-zA-Z0-9]+)\/?$/i);
    if (gifsMatch?.[1]) return gifsMatch[1];

    const mediaMatch = pathname.match(/^\/media\/(?:v1\.[^/]+\/)?([a-zA-Z0-9]+)(?:\/|$)/i);
    if (mediaMatch?.[1]) return mediaMatch[1];
  } catch {
    // ignore
  }
  return null;
}

/**
 * Danh sách fallback an toàn cho GIPHY khi .mp4 hoặc 200w.webp gặp lỗi.
 */
export function getGiphyFallbackUrls(
  giphyId: string,
  variant: 'full' | 'thumbnail' = 'full'
): NormalizedMedia[] {
  if (variant === 'thumbnail') {
    return [
      { url: `https://i.giphy.com/media/${giphyId}/200w.webp`, type: 'image' },
      { url: `https://i.giphy.com/media/${giphyId}/giphy-downsized.gif`, type: 'gif' },
      { url: `https://i.giphy.com/media/${giphyId}/giphy.gif`, type: 'gif' },
    ];
  }
  return [
    { url: `https://i.giphy.com/media/${giphyId}/giphy.mp4`, type: 'video' },
    { url: `https://i.giphy.com/media/${giphyId}/200w.webp`, type: 'image' },
    { url: `https://i.giphy.com/media/${giphyId}/giphy-downsized.gif`, type: 'gif' },
    { url: `https://i.giphy.com/media/${giphyId}/giphy.gif`, type: 'gif' },
  ];
}

/**
 * Tự động nhận diện định dạng ảnh / GIF / video dựa trên pathname (bỏ qua ?query).
 */
export function detectMediaTypeFromUrl(url: string): VocabMediaType {
  const trimmed = url.trim();
  if (!trimmed) return 'image';
  try {
    const parsed = new URL(trimmed);
    const pathname = parsed.pathname.toLowerCase();
    if (/\.(mp4|webm|mov)$/i.test(pathname)) return 'video';
    if (/\.gif$/i.test(pathname)) return 'gif';
    return 'image';
  } catch {
    const clean = trimmed.split('?')[0].split('#')[0].toLowerCase();
    if (/\.(mp4|webm|mov)$/i.test(clean)) return 'video';
    if (/\.gif$/i.test(clean)) return 'gif';
    return 'image';
  }
}

export function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidDataImageUrl(url: string): boolean {
  return /^\s*data:image\/(?:webp|png|jpeg|jpg|gif|svg\+xml)(?:;[a-zA-Z0-9=+.-]+)*,/i.test(
    url
  );
}

export function isValidVocabMediaUrl(url: string): boolean {
  return isValidHttpUrl(url) || isValidDataImageUrl(url);
}

/**
 * Nhận diện link cần gọi resolve-media-url hoặc có thể tối ưu hóa sang bản nén nhẹ.
 */
export function needsRemoteMediaResolve(url: string): boolean {
  if (!isValidHttpUrl(url)) return false;
  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    if (host.includes('tenor.com') && !host.startsWith('media.tenor.com')) return true;
    if (host === 'gph.is') return true;
    if (host.includes('imgur.com') && !/\.(gif|png|jpe?g|webp|mp4|webm|mov)$/i.test(path)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Chuẩn hóa link Media, ưu tiên bản nén nhẹ (.mp4 cho Flashcard/lưu DB, 200w.webp cho thumbnail).
 */
export function normalizeMediaUrl(
  rawInput: string,
  variant: 'full' | 'thumbnail' = 'full'
): NormalizedMedia {
  let candidate = rawInput.trim();
  if (!candidate) {
    return { url: '', type: 'image' };
  }

  // 1) Dán nhầm mã nhúng HTML (<iframe src="..."> hoặc <img src="...">)
  const srcAttrMatch = candidate.match(/src\s*=\s*["']([^"']+)["']/i);
  if (srcAttrMatch?.[1]) {
    candidate = srcAttrMatch[1].trim();
  }

  if (isValidDataImageUrl(candidate)) {
    return { url: candidate, type: 'image' };
  }

  if (!isValidHttpUrl(candidate)) {
    return { url: candidate, type: detectMediaTypeFromUrl(candidate) };
  }

  // 2) Google Images (google.com/imgres?imgurl=...)
  try {
    const parsed = new URL(candidate);
    if (
      parsed.hostname.toLowerCase().includes('google.') &&
      parsed.pathname.toLowerCase().includes('/imgres')
    ) {
      const imgUrlParam = parsed.searchParams.get('imgurl');
      if (imgUrlParam) {
        candidate = decodeURIComponent(imgUrlParam).trim();
      }
    }
  } catch {
    // ignore
  }

  if (!isValidHttpUrl(candidate)) {
    return { url: candidate, type: detectMediaTypeFromUrl(candidate) };
  }

  // 3) GIPHY -> ưu tiên bản nén nhẹ (.mp4 cho full, 200w.webp cho thumbnail)
  const giphyId = extractGiphyId(candidate);
  if (giphyId) {
    if (variant === 'thumbnail') {
      return {
        url: `https://i.giphy.com/media/${giphyId}/200w.webp`,
        type: 'image',
      };
    }
    return {
      url: `https://i.giphy.com/media/${giphyId}/giphy.mp4`,
      type: 'video',
    };
  }

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname;

    // 4) Imgur .gifv -> .mp4 (video)
    if (host.includes('imgur.com') && /\.gifv$/i.test(pathname)) {
      parsed.pathname = pathname.replace(/\.gifv$/i, '.mp4');
      parsed.search = '';
      parsed.hash = '';
      return {
        url: parsed.toString(),
        type: 'video',
      };
    }

    // 5) GitHub Blob -> raw.githubusercontent.com (giữ nguyên releases/download)
    const ghBlobMatch = candidate.match(
      /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^?#]+)(?:[?#].*)?$/i
    );
    if (ghBlobMatch) {
      const [, owner, repo, restPath] = ghBlobMatch;
      const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${restPath}`;
      return {
        url: rawUrl,
        type: detectMediaTypeFromUrl(rawUrl),
      };
    }
  } catch {
    // ignore
  }

  return {
    url: candidate,
    type: detectMediaTypeFromUrl(candidate),
  };
}
