import { ReadingSectionCategory } from '../types/reading';
import {
  ParsedReadingActivityDraft,
  parseReadingBulkInput,
} from './readingBulkParser';
import { extractZipEntries } from './zipReader';

export interface MinerUImageAsset {
  id: string;
  rawPath: string;
  normalizedPath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  blob: Blob;
  previewUrl?: string;
  excluded: boolean;
  autoExcludedReason?: string;
  uploadedUrl?: string;
}

export interface MinerUChapterDraft {
  tempId: string;
  title: string;
  category: ReadingSectionCategory;
  content_markdown: string;
  word_count: number;
  sort_order: number;
  imageRefs: string[];
  activities: ParsedReadingActivityDraft[];
}

export interface ParsedMinerUBookResult {
  bookTitle: string;
  chapters: MinerUChapterDraft[];
  referencedImagePaths: string[];
}

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
};

function guessImageMime(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  return IMAGE_MIME_BY_EXT[ext] ?? 'image/png';
}

export function normalizeImageAssetPath(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
    .replace(/[#?].*$/, '')
    .toLowerCase();
}

function getFileNameFromPath(raw: string): string {
  const norm = normalizeImageAssetPath(raw);
  return norm.split('/').pop() ?? norm;
}

/**
 * Đếm chính xác số từ trong đoạn Markdown truyện đọc (loại bỏ thẻ ảnh, link URL, code, HTML, ký tự tiêu đề #).
 */
export function countMarkdownWords(markdown: string): number {
  const cleaned = String(markdown ?? '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`~>|\\-]+/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter((w) => /[a-zA-Z0-9\u00C0-\u024F\u1E00-\u1EFF]/.test(w)).length;
}

export function detectLikelyJunkImage(meta: {
  fileName: string;
  width?: number;
  height?: number;
  sizeBytes: number;
}): string | undefined {
  const lower = meta.fileName.toLowerCase();
  if (/(^|[_\-.])(logo|icon|favicon|qr|barcode|watermark|header|footer)([_\-.]|$)/.test(lower)) {
    return 'Tên file gợi ý logo/icon';
  }
  if (
    typeof meta.width === 'number' &&
    typeof meta.height === 'number' &&
    (meta.width < 120 || meta.height < 120)
  ) {
    return `Kích thước nhỏ (${meta.width}×${meta.height}px)`;
  }
  if (meta.sizeBytes > 0 && meta.sizeBytes < 4096) {
    return `Dung lượng rất nhỏ (${Math.max(1, Math.round(meta.sizeBytes / 1024))} KB)`;
  }
  return undefined;
}

function readImageDimensionsFromBlob(
  blob: Blob
): Promise<{ width?: number; height?: number; previewUrl?: string }> {
  if (typeof URL === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve({});
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width || undefined,
        height: img.naturalHeight || img.height || undefined,
        previewUrl: objectUrl,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({});
    };
    img.src = objectUrl;
  });
}

/**
 * Nén ảnh minh họa sang `.webp` (chiều rộng tối đa ~800px, chất lượng ~78%) trước khi upload.
 */
export async function compressReadingIllustrationToWebp(
  blob: Blob,
  options?: { maxWidth?: number; quality?: number }
): Promise<{
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  sizeKb: number;
}> {
  const maxWidth = options?.maxWidth ?? 800;
  const quality = options?.quality ?? 0.78;

  const objectUrl = URL.createObjectURL(blob);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(el);
    };
    el.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Không thể giải mã file ảnh để nén WebP.'));
    };
    el.src = objectUrl;
  });

  const srcW = img.naturalWidth || img.width || maxWidth;
  const srcH = img.naturalHeight || img.height || maxWidth;
  const scale = srcW > maxWidth ? maxWidth / srcW : 1;
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ Canvas để nén ảnh WebP.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  let dataUrl = canvas.toDataURL('image/webp', quality);
  let targetMime = 'image/webp';
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    targetMime = 'image/jpeg';
  }

  const outBlob = await new Promise<Blob>((resolve) => {
    canvas.toBlob(
      (b) => {
        if (b) {
          resolve(b);
          return;
        }
        // Fallback giải mã từ dataUrl
        const bin = atob(dataUrl.split(',')[1] ?? '');
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
        resolve(new Blob([arr], { type: targetMime }));
      },
      targetMime,
      quality
    );
  });

  return {
    blob: outBlob,
    dataUrl,
    width,
    height,
    sizeKb: Math.max(1, Math.round(outBlob.size / 1024)),
  };
}

/**
 * Thay thế đường dẫn ảnh cục bộ `![](images/...)` bằng URL ảnh đã lưu lên Storage,
 * và xóa bỏ hoàn toàn các thẻ ảnh rác đã bị giáo viên tick loại bỏ.
 */
export function rewriteMarkdownImageUrls(
  markdown: string,
  urlByNormalizedRef: Record<string, string>,
  excludedNormalizedRefs: Set<string> = new Set()
): string {
  return String(markdown ?? '')
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (full, alt: string, rawUrl: string) => {
      const cleanUrl = rawUrl.trim().replace(/^<|>$/g, '');
      if (/^https?:\/\//i.test(cleanUrl) || /^data:image\//i.test(cleanUrl)) {
        return full;
      }
      const norm = normalizeImageAssetPath(cleanUrl);
      const base = getFileNameFromPath(cleanUrl);

      if (excludedNormalizedRefs.has(norm) || excludedNormalizedRefs.has(base)) {
        return '';
      }
      const nextUrl = urlByNormalizedRef[norm] ?? urlByNormalizedRef[base];
      if (!nextUrl) {
        return full;
      }
      return `![${alt}](${nextUrl})`;
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractMarkdownImageRefs(markdown: string): string[] {
  const refs: string[] = [];
  const seen = new Set<string>();
  const re = /!\[[^\]]*\]\(([^)]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markdown)) !== null) {
    const clean = m[1].trim().replace(/^<|>$/g, '');
    if (/^https?:\/\//i.test(clean) || /^data:image\//i.test(clean)) continue;
    const norm = normalizeImageAssetPath(clean);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      refs.push(clean);
    }
  }
  return refs;
}

function classifyHeadingCategory(title: string): ReadingSectionCategory {
  const low = title.toLowerCase();
  if (/think\s+ahead|beyond\s+the\s+story|pre-?reading|introduction/.test(low)) {
    return 'pre_reading';
  }
  if (/vocab|glossary|word\s+list/.test(low)) return 'vocabulary';
  if (/language|grammar|decode/.test(low)) return 'language';
  if (/discuss|talk\s+about|think\s+critically/.test(low)) return 'discussion';
  if (/project|writing\s+task/.test(low)) return 'project';
  return 'chapter_check';
}

function looksLikeChapterHeadingLine(line: string): { title: string; level: number } | null {
  const trimmed = line.trim();
  const mdMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
  if (mdMatch) {
    const level = mdMatch[1].length;
    const title = mdMatch[2].replace(/\*\*/g, '').trim();
    if (!title) return null;
    return { title, level };
  }

  const plainChapter = trimmed.match(
    /^(?:\*\*)?((?:CHAPTER|PART|UNIT)\s+\d+(?:[:.\-\s]+.*)?|(?:Think Ahead|Beyond the Story|After Reading|Focus on Vocabulary|Focus on Language|Discussion|Project))(?:\*\*)?$/i
  );
  if (plainChapter) {
    return {
      title: plainChapter[1].replace(/\*\*/g, '').trim(),
      level: 2,
    };
  }
  return null;
}

/**
 * Bóc tách Markdown MinerU thành từng Chương truyện đọc + trích xuất bài tập nhúng (nếu có) + word_count.
 */
export function parseMinerUMarkdownToChapters(
  markdown: string,
  options?: { fallbackTitle?: string }
): ParsedMinerUBookResult {
  const normalized = String(markdown ?? '').replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    throw new Error('Nội dung Markdown đang trống.');
  }

  const lines = normalized.split('\n');
  let detectedBookTitle = '';
  const rawChunks: Array<{ title: string; lines: string[] }> = [];
  let currentChunk: { title: string; lines: string[] } | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const heading = looksLikeChapterHeadingLine(line);
    if (heading) {
      const isSpecificSectionHeading =
        /^(?:chapter|unit|part)\s+\d+|think ahead|beyond the story|after reading|vocabulary|language|discussion|project/i.test(
          heading.title
        );

      // Nếu là H1 đầu file và không phải tiêu đề Chapter -> lấy làm Tên Sách
      if (heading.level === 1 && !detectedBookTitle && !isSpecificSectionHeading && rawChunks.length === 0 && !currentChunk) {
        detectedBookTitle = heading.title;
        continue;
      }

      if (currentChunk) {
        rawChunks.push(currentChunk);
      }
      currentChunk = { title: heading.title, lines: [line] };
      continue;
    }

    if (!currentChunk) {
      currentChunk = {
        title: 'Phần mở đầu',
        lines: [],
      };
    }
    currentChunk.lines.push(line);
  }
  if (currentChunk) {
    rawChunks.push(currentChunk);
  }

  // Lọc bỏ chunk trống chỉ có vài dấu trắng
  const nonEmptyChunks = rawChunks.filter((c) => c.lines.join('\n').trim().length > 0);
  const chapters: MinerUChapterDraft[] = nonEmptyChunks.map((chunk, idx) => {
    const bodyMd = chunk.lines.join('\n').trim();
    const wordCount = countMarkdownWords(bodyMd);
    const imageRefs = extractMarkdownImageRefs(bodyMd);
    const category = classifyHeadingCategory(chunk.title);

    // Thử tách các hoạt động bài tập nếu đoạn này có cấu trúc câu hỏi (Check / True-False / Exercises)
    let activities: ParsedReadingActivityDraft[] = [];
    if (
      /(?:true or false|check.*sentences|complete the sentences|match|put .* order|read & research|questions)/i.test(
        bodyMd
      )
    ) {
      try {
        const parsedActs = parseReadingBulkInput(bodyMd, {
          fallbackTitle: detectedBookTitle || 'Book',
        });
        activities = parsedActs.sections.flatMap((s) => s.activities);
      } catch {
        activities = [];
      }
    }

    return {
      tempId: `mineru-ch-${idx + 1}-${Date.now()}`,
      title: chunk.title,
      category,
      content_markdown: bodyMd,
      word_count: wordCount,
      sort_order: idx + 1,
      imageRefs,
      activities,
    };
  });

  const allRefs = Array.from(
    new Set(chapters.flatMap((ch) => ch.imageRefs.map((r) => normalizeImageAssetPath(r))))
  );

  return {
    bookTitle: detectedBookTitle || options?.fallbackTitle?.trim() || 'Sách Đọc mở rộng MinerU',
    chapters,
    referencedImagePaths: allRefs,
  };
}

/**
 * Đọc đầu vào từ MinerU (.zip chứa `.md` + `images/`, hoặc chọn file `.md` + ảnh / thư mục ảnh).
 */
export async function loadMinerUFiles(files: File[]): Promise<{
  markdownText: string;
  bookNameHint: string;
  images: MinerUImageAsset[];
  sourceKind: 'zip' | 'md_with_images' | 'md_only';
}> {
  if (!files || files.length === 0) {
    throw new Error('Không tìm thấy tệp nào được chọn.');
  }

  const zipFile = files.find((f) => /\.zip$/i.test(f.name));
  if (zipFile) {
    const buf = await zipFile.arrayBuffer();
    const entries = await extractZipEntries(buf);
    const mdEntries = entries.filter((e) => /\.(md|markdown|txt)$/i.test(e.name));
    if (mdEntries.length === 0) {
      throw new Error('Không tìm thấy file .md nào bên trong file ZIP MinerU.');
    }
    // Ưu tiên full.md hoặc file .md dung lượng lớn nhất
    const primaryMd =
      mdEntries.find((e) => /^full\.md$/i.test(e.name)) ??
      [...mdEntries].sort((a, b) => b.bytes.length - a.bytes.length)[0];

    const imageEntries = entries.filter((e) =>
      /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(e.name)
    );
    const images: MinerUImageAsset[] = [];
    for (let idx = 0; idx < imageEntries.length; idx += 1) {
      const entry = imageEntries[idx];
      const mimeType = guessImageMime(entry.name);
      const blob = entry.toBlob(mimeType);
      const dims = await readImageDimensionsFromBlob(blob);
      const autoExcludedReason = detectLikelyJunkImage({
        fileName: entry.name,
        width: dims.width,
        height: dims.height,
        sizeBytes: blob.size,
      });
      images.push({
        id: `zip-img-${idx}-${entry.name}`,
        rawPath: entry.path,
        normalizedPath: normalizeImageAssetPath(entry.path),
        fileName: entry.name,
        mimeType,
        sizeBytes: blob.size,
        width: dims.width,
        height: dims.height,
        blob,
        previewUrl: dims.previewUrl,
        excluded: Boolean(autoExcludedReason),
        autoExcludedReason,
      });
    }

    const baseBookName = zipFile.name
      .replace(/\.zip$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim();
    return {
      markdownText: primaryMd.getText(),
      bookNameHint: baseBookName,
      images,
      sourceKind: 'zip',
    };
  }

  const mdFile = files.find((f) => /\.(md|markdown|txt|json)$/i.test(f.name));
  if (!mdFile) {
    throw new Error('Vui lòng chọn file .zip MinerU hoặc ít nhất 1 file .md / .txt / .json.');
  }

  const mdText = await mdFile.text();
  const imgFiles = files.filter((f) => /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(f.name));
  const images: MinerUImageAsset[] = [];

  for (let idx = 0; idx < imgFiles.length; idx += 1) {
    const f = imgFiles[idx];
    const relPath =
      ((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name).replace(
        /\\/g,
        '/'
      );
    const mimeType = f.type || guessImageMime(f.name);
    const dims = await readImageDimensionsFromBlob(f);
    const autoExcludedReason = detectLikelyJunkImage({
      fileName: f.name,
      width: dims.width,
      height: dims.height,
      sizeBytes: f.size,
    });
    images.push({
      id: `file-img-${idx}-${f.name}`,
      rawPath: relPath,
      normalizedPath: normalizeImageAssetPath(relPath),
      fileName: f.name,
      mimeType,
      sizeBytes: f.size,
      width: dims.width,
      height: dims.height,
      blob: f,
      previewUrl: dims.previewUrl,
      excluded: Boolean(autoExcludedReason),
      autoExcludedReason,
    });
  }

  const bookNameHint = mdFile.name
    .replace(/\.(md|markdown|txt|json)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  return {
    markdownText: mdText,
    bookNameHint,
    images,
    sourceKind: images.length > 0 ? 'md_with_images' : 'md_only',
  };
}
