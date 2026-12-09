import type { ReadingSectionRecord } from '../types/reading';
import { isCharacterOrIntroSection } from './readingStoryParser';

export interface ExtractedBase64Image {
  fullMatch: string;
  dataUrl: string;
  approxBytes: number;
}

export interface Base64ImageOccurrence {
  sectionId: string;
  sectionTitle: string;
  isCharacterSection: boolean;
  dataUrl: string;
  approxBytes: number;
  suggestedFileName: string;
}

export function slugifyBookKey(title: string): string {
  return (
    String(title ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'reading-book'
  );
}

const DATA_IMAGE_URL_RE =
  /data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+/g;

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return 0;
  const b64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  return Math.floor((b64.length * 3) / 4);
}

export function extractBase64ImagesFromMarkdown(
  markdown: string
): ExtractedBase64Image[] {
  const raw = String(markdown ?? '');
  if (!raw) return [];
  const results: ExtractedBase64Image[] = [];
  DATA_IMAGE_URL_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = DATA_IMAGE_URL_RE.exec(raw)) !== null) {
    const dataUrl = match[0].replace(/\s+/g, '');
    results.push({
      fullMatch: match[0],
      dataUrl,
      approxBytes: estimateDataUrlBytes(dataUrl),
    });
  }
  return results;
}

export function collectBookBase64Images(
  bookTitle: string,
  sections: ReadingSectionRecord[]
): Base64ImageOccurrence[] {
  const bookSlug = slugifyBookKey(bookTitle);
  const seenDataUrls = new Set<string>();
  const items: Base64ImageOccurrence[] = [];

  const sorted = [...sections].sort((a, b) => a.sort_order - b.sort_order);
  sorted.forEach((sec, secIdx) => {
    const md = sec.content_markdown ?? '';
    const found = extractBase64ImagesFromMarkdown(md);
    const isChar = isCharacterOrIntroSection(sec);

    found.forEach((img, imgIdx) => {
      if (seenDataUrls.has(img.dataUrl)) return;
      seenDataUrls.add(img.dataUrl);
      const sPad = String(secIdx + 1).padStart(2, '0');
      const iPad = String(imgIdx + 1).padStart(2, '0');
      items.push({
        sectionId: sec.id,
        sectionTitle: sec.title,
        isCharacterSection: isChar,
        dataUrl: img.dataUrl,
        approxBytes: img.approxBytes,
        suggestedFileName: `${bookSlug}-s${sPad}-img${iPad}.webp`,
      });
    });
  });

  return items;
}

export function replaceBase64ImagesWithUrls(
  markdown: string,
  urlByDataUrl: Map<string, string>
): string {
  const raw = String(markdown ?? '');
  if (!raw || urlByDataUrl.size === 0) return raw;
  return raw.replace(DATA_IMAGE_URL_RE, (full) => {
    const normalized = full.replace(/\s+/g, '');
    return urlByDataUrl.get(normalized) ?? urlByDataUrl.get(full) ?? full;
  });
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function compressDataUrlToWebp(
  dataUrl: string,
  options: { maxWidth: number; quality: number }
): Promise<{
  blob: Blob;
  base64: string;
  bytes: Uint8Array;
  width: number;
  height: number;
}> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('Trình duyệt không hỗ trợ nén ảnh Canvas.');
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Không thể giải mã ảnh Base64.'));
    el.src = dataUrl;
  });

  const srcW = img.naturalWidth || img.width || 800;
  const srcH = img.naturalHeight || img.height || 600;
  const scale = srcW > options.maxWidth ? options.maxWidth / srcW : 1;
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Không khởi tạo được Canvas 2D.');
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Không thể xuất ảnh WebP.'))),
      'image/webp',
      options.quality
    );
  });

  const arrBuf = await blob.arrayBuffer();
  const bytes = new Uint8Array(arrBuf);
  return {
    blob,
    base64: uint8ToBase64(bytes),
    bytes,
    width: targetW,
    height: targetH,
  };
}

// ============================================================================
// Minimal Standard PKZIP STORE Builder (0 external deps, CRC32 + Central Dir)
// ============================================================================
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function createStoredZipBlob(
  entries: Array<{ name: string; bytes: Uint8Array }>
): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.bytes;
    const sum = crc32(data);

    // Local File Header (30 bytes + name)
    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // compression: 0 = STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, sum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);

    localParts.push(lfh, data);

    // Central Directory Header (46 bytes + name)
    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    centralParts.push(cdh);
    offset += lfh.length + data.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localParts.map((u) => new Uint8Array(u)),
    ...centralParts.map((u) => new Uint8Array(u)),
    new Uint8Array(eocd),
  ];
  return new Blob(blobParts, { type: 'application/zip' });
}
