import type { CSSProperties } from 'react';

// Normalized bounds within the original, shared by *every* plane of a scene.
type Bounds = { poster?: boolean; x: number; y: number; width: number; height: number; ratio: number };

const release = 'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/story-scene-webp-v1/';

// Release images redirect without CORS. Keep framing metadata with the asset
// version, never the title (a teacher can replace artwork for the same book).
export function releaseFrame(urls: string[]): Bounds | null {
  if (!urls.length) return null;
  const matches = (prefix: string) => urls.every(url => url.startsWith(release + prefix));
  if (matches('robin-hood-') && urls.includes(release + 'robin-hood-3-base.webp')) {
    // Union of the four planes including treetops, star and ribbon.
    return { x: 106/1120, y: 36/630, width: 936/1120, height: 576/630, ratio: 1120/630 };
  }
  if (matches('ellis-island-') && urls.includes(release + 'ellis-island-3-base.webp')) {
    // Portrait poster: exclude the baked-in masthead, keep skyline, boat and surf.
    return { poster: true, x: 0, y: 340/1152, width: 1, height: 720/1152, ratio: 864/1152 };
  }
  return null;
}

// Measure decoded teacher artwork once at thumbnail resolution. Unknown external
// hosts can still display normally even if their pixels cannot be read.
export function measureScene(images: HTMLImageElement[]): Bounds | null {
  const first = images[0];
  if (!first || images.some(img => !img.complete || !img.naturalWidth)) return null;
  const ratio = first.naturalWidth / first.naturalHeight;
  if (images.some(img => Math.abs(img.naturalWidth / img.naturalHeight - ratio) > 0.02)) return null;
  const canvas = document.createElement('canvas');
  const w = canvas.width = 224;
  const h = canvas.height = 126;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  let pixels: Uint8ClampedArray;
  try {
    for (const img of images) ctx.drawImage(img, 0, 0, w, h);
    pixels = ctx.getImageData(0, 0, w, h).data;
  } catch {
    return null;
  }
  let left = w, top = h, right = -1, bottom = -1;
  for (let i = 0; i < w * h; i++) {
    if (pixels[i * 4 + 3] < 16) continue;
    const x = i % w, y = Math.floor(i / w);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  if (right < left || bottom < top) return null;
  // Leave a small guard band for antialiasing and ambient movement.
  left = Math.max(0, left - 2);
  top = Math.max(0, top - 2);
  return {
    x: left / w, y: top / h, ratio,
    width: (Math.min(w, right + 3) - left) / w,
    height: (Math.min(h, bottom + 3) - top) / h,
  };
}

export function frameStyle(bounds: Bounds | null): CSSProperties | undefined {
  if (!bounds) return undefined;
  const { x, y, width, height, ratio } = bounds;
  return {
    '--fc-art-width': `min(${100 / width}cqw, ${100 * ratio / height}cqh)`,
    '--fc-art-height': `min(${100 / width / ratio}cqw, ${100 / height}cqh)`,
    '--fc-art-center-x': x + width / 2,
    '--fc-art-center-y': y + height / 2,
    '--fc-art-window': bounds.poster ? 1.8 : Math.max(1.2, Math.min(2.2, ratio * width / height)),
  } as CSSProperties;
}
