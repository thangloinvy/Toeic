import { VocabMediaType } from '../types';

export interface NormalizedMedia {
  url: string;
  type: VocabMediaType;
}

/**
 * Tự động nhận diện định dạng ảnh / GIF / video từ URL.
 */
export function detectMediaTypeFromUrl(url: string): VocabMediaType {
  const clean = url.trim().split('?')[0].split('#')[0].toLowerCase();
  if (/\.(mp4|webm|mov)$/i.test(clean)) return 'video';
  if (/\.gif$/i.test(clean)) return 'gif';
  return 'image';
}

/**
 * Chuẩn hóa link Media (GIPHY web URL -> i.giphy.com, GitHub blob -> raw.githubusercontent.com).
 */
export function normalizeMediaUrl(rawUrl: string): NormalizedMedia {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { url: '', type: 'image' };
  }

  // 1) GIPHY page URLs:
  // - https://giphy.com/gifs/ten-bat-ky-ABC123XYZ -> https://i.giphy.com/media/ABC123XYZ/giphy.gif
  // - https://giphy.com/media/ABC123XYZ/giphy.gif hoặc https://giphy.com/media/ABC123XYZ
  const giphyGifsMatch = trimmed.match(
    /^https?:\/\/(?:www\.)?giphy\.com\/gifs\/(?:[^/?#]+-)?([a-zA-Z0-9]+)(?:[/?#].*)?$/i
  );
  if (giphyGifsMatch?.[1]) {
    return {
      url: `https://i.giphy.com/media/${giphyGifsMatch[1]}/giphy.gif`,
      type: 'gif',
    };
  }

  const giphyMediaMatch = trimmed.match(
    /^https?:\/\/(?:www\.)?(?:media\d*\.)?giphy\.com\/media\/(?:v1\.[^/]+\/)?([a-zA-Z0-9]+)(?:\/[^?#]*)?(?:[?#].*)?$/i
  );
  if (giphyMediaMatch?.[1] && !trimmed.toLowerCase().includes('.gif') && !trimmed.toLowerCase().includes('.mp4')) {
    return {
      url: `https://i.giphy.com/media/${giphyMediaMatch[1]}/giphy.gif`,
      type: 'gif',
    };
  }

  // 2) GitHub Blob -> raw.githubusercontent.com (giữ nguyên releases/download)
  const ghBlobMatch = trimmed.match(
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

  return {
    url: trimmed,
    type: detectMediaTypeFromUrl(trimmed),
  };
}
