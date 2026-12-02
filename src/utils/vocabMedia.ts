import { VocabMediaType } from '../types';

/**
 * Tự động nhận diện định dạng ảnh / GIF / video từ URL (GitHub Release, GIPHY, link trực tiếp).
 */
export function detectMediaTypeFromUrl(url: string): VocabMediaType {
  const clean = url.trim().split('?')[0].split('#')[0].toLowerCase();
  if (/\.(mp4|webm|mov)$/i.test(clean)) return 'video';
  if (/\.gif$/i.test(clean)) return 'gif';
  return 'image';
}
