import type { ResponsiveImageVariant } from '../types/reading';

export const STORY_SCENE_WIDTHS = [480, 768, 1120] as const;
export const BOOK_COVER_WIDTHS = [240, 480] as const;

export function sceneCrossOrigin(url: string) {
  return /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\//i.test(url) ? 'anonymous' : undefined;
}

export const STORY_SCENE_SIZES =
  '(max-width: 1023px) 100vw, 83.33vw';
export const BOOK_COVER_SIZES =
  '(max-width: 639px) 128px, (max-width: 1399px) 164px, 216px';

export interface EncodedWebpVariant {
  width: number;
  height: number;
  blob: Blob;
  dataUrl: string;
  sizeKb: number;
  mime: string;
}

/**
 * Compute unique descending target widths without upscaling past the source width.
 */
export function computeTargetWidths(
  sourceWidth: number,
  presets: readonly number[] = STORY_SCENE_WIDTHS
): number[] {
  const safeSrc = Math.max(1, Math.round(sourceWidth));
  const widths = new Set<number>();
  for (const w of presets) {
    if (w > 0 && w < safeSrc) {
      widths.add(Math.round(w));
    }
  }
  const maxPreset = presets.length > 0 ? Math.max(...presets) : safeSrc;
  widths.add(Math.min(safeSrc, maxPreset));
  return Array.from(widths).sort((a, b) => a - b);
}

/**
 * Sanitize an optional list of responsive WebP variants, deduplicating widths and sorting ascending.
 */
export function normalizeResponsiveVariants(
  raw: unknown,
  sanitizeUrl: (value: string | null | undefined) => string | null
): ResponsiveImageVariant[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const byWidth = new Map<number, string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const candidate = entry as { url?: unknown; width?: unknown };
    const width =
      typeof candidate.width === 'number' && Number.isFinite(candidate.width)
        ? Math.round(candidate.width)
        : 0;
    const url = sanitizeUrl(typeof candidate.url === 'string' ? candidate.url : null);
    if (!url || url.startsWith('data:') || width < 64 || width > 4096) continue;
    byWidth.set(width, url);
  }
  if (byWidth.size === 0) return undefined;
  return Array.from(byWidth.entries())
    .sort(([a], [b]) => a - b)
    .map(([width, url]) => ({ width, url }));
}

/**
 * Build an HTML `srcSet` string when at least 2 distinct width variants are available.
 */
export function buildResponsiveSrcSet(
  variants: readonly ResponsiveImageVariant[] | null | undefined
): string | undefined {
  if (!variants || variants.length < 2) return undefined;
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const v of variants) {
    if (!v.url || v.url.startsWith('data:') || v.width <= 0) continue;
    const key = `${v.width}:${v.url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(`${v.url} ${Math.round(v.width)}w`);
  }
  return parts.length >= 2 ? parts.join(', ') : undefined;
}

/**
 * Pick the best preload URL for the current viewport width from responsive variants.
 */
export function pickVariantForViewport(
  fallbackUrl: string | null | undefined,
  variants: readonly ResponsiveImageVariant[] | null | undefined,
  viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1024,
  dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1
): string | null {
  const cleanFallback = fallbackUrl?.trim() || null;
  if (!variants || variants.length === 0) return cleanFallback;
  const desired = Math.max(320, Math.round(viewportWidth * dpr));
  const sorted = [...variants].sort((a, b) => a.width - b.width);
  const match = sorted.find((v) => v.width >= desired) ?? sorted[sorted.length - 1];
  return match?.url || cleanFallback;
}

function encodeCanvasVariant(
  img: HTMLImageElement,
  targetWidth: number,
  quality: number,
  preserveAlpha: boolean
): Promise<EncodedWebpVariant> {
  const srcW = img.naturalWidth || img.width || targetWidth;
  const srcH = img.naturalHeight || img.height || targetWidth;
  const scale = targetWidth / srcW;
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return Promise.reject(new Error('Trình duyệt không hỗ trợ Canvas để tạo ảnh WebP.'));
  }
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let dataUrl = canvas.toDataURL('image/webp', quality);
  let mime = 'image/webp';
  if (!dataUrl.startsWith('data:image/webp')) {
    if (preserveAlpha) {
      dataUrl = canvas.toDataURL('image/png');
      mime = 'image/png';
    } else {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
      mime = 'image/jpeg';
    }
  }

  return new Promise<EncodedWebpVariant>((resolve) => {
    canvas.toBlob(
      (b) => {
        if (b) {
          resolve({
            width,
            height,
            blob: b,
            dataUrl,
            sizeKb: Math.max(1, Math.round(b.size / 1024)),
            mime,
          });
          return;
        }
        const bin = atob(dataUrl.split(',')[1] ?? '');
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
        const fallbackBlob = new Blob([arr], { type: mime });
        resolve({
          width,
          height,
          blob: fallbackBlob,
          dataUrl,
          sizeKb: Math.max(1, Math.round(fallbackBlob.size / 1024)),
          mime,
        });
      },
      mime,
      quality
    );
  });
}

/**
 * Decode an uploaded image once and generate multi-size WebP variants for mobile/tablet/desktop.
 */
export async function generateResponsiveWebpVariants(
  blob: Blob,
  options?: {
    widths?: readonly number[];
    quality?: number;
    preserveAlpha?: boolean;
  }
): Promise<EncodedWebpVariant[]> {
  const presets = options?.widths ?? STORY_SCENE_WIDTHS;
  const quality = options?.quality ?? 0.8;
  const preserveAlpha = Boolean(options?.preserveAlpha);

  const objectUrl = URL.createObjectURL(blob);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(el);
    };
    el.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Không thể giải mã file ảnh để tạo các bản WebP đa kích thước.'));
    };
    el.src = objectUrl;
  });

  const targetWidths = computeTargetWidths(img.naturalWidth || img.width || 1120, presets);
  const variants: EncodedWebpVariant[] = [];
  for (const w of targetWidths) {
    variants.push(await encodeCanvasVariant(img, w, quality, preserveAlpha));
  }
  return variants;
}
