import { VocabMediaType } from '../types';

export interface NormalizedMedia {
  url: string;
  type: VocabMediaType;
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

/**
 * Nhận diện link là trang web (Tenor, link rút gọn gph.is, Imgur page...) có thể cần resolve-media-url.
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
 * Chuẩn hóa link Media từ Google Images, GIPHY, Imgur, HTML embed (<iframe/img src>), GitHub Blob/Release.
 */
export function normalizeMediaUrl(rawInput: string): NormalizedMedia {
  let candidate = rawInput.trim();
  if (!candidate) {
    return { url: '', type: 'image' };
  }

  // 1) Dán nhầm mã nhúng HTML (<iframe ... src="..."> hoặc <img src="...">)
  const srcAttrMatch = candidate.match(/src\s*=\s*["']([^"']+)["']/i);
  if (srcAttrMatch?.[1]) {
    candidate = srcAttrMatch[1].trim();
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

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname;

    // 3) GIPHY (mọi biến thể: giphy.com/gifs/...-ID, giphy.com/embed/ID, media*.giphy.com/media/ID/...)
    if (host.includes('giphy.com')) {
      const embedMatch = pathname.match(/^\/embed\/([a-zA-Z0-9]+)/i);
      if (embedMatch?.[1]) {
        return {
          url: `https://i.giphy.com/media/${embedMatch[1]}/giphy.gif`,
          type: 'gif',
        };
      }

      const gifsMatch = pathname.match(/^\/gifs\/(?:[^/]+-)?([a-zA-Z0-9]+)\/?$/i);
      if (gifsMatch?.[1]) {
        return {
          url: `https://i.giphy.com/media/${gifsMatch[1]}/giphy.gif`,
          type: 'gif',
        };
      }

      const mediaMatch = pathname.match(/^\/media\/(?:v1\.[^/]+\/)?([a-zA-Z0-9]+)(?:\/|$)/i);
      if (mediaMatch?.[1]) {
        return {
          url: `https://i.giphy.com/media/${mediaMatch[1]}/giphy.gif`,
          type: 'gif',
        };
      }
    }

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
