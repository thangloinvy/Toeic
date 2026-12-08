import { ReadingSectionCategory } from '../types/reading';
import {
  ParsedReadingActivityDraft,
  ParsedReadingSectionDraft,
  parseReadingBulkInput,
} from './readingBulkParser';
import { extractZipEntries } from './zipReader';

export type MinerUSplitMode = 'book_structure' | 'markdown_h1' | 'markdown_h1_h2';

export interface MinerUParseOptions {
  fallbackTitle?: string;
  splitMode?: MinerUSplitMode;
  customKeywords?: string[];
  autoMergeShortSections?: boolean;
  shortSectionWordThreshold?: number;
  groupFrontMatter?: boolean;
}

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
  isFrontMatter?: boolean;
  isPrimaryLandmark?: boolean;
}

export interface ParsedMinerUBookResult {
  bookTitle: string;
  chapters: MinerUChapterDraft[];
  referencedImagePaths: string[];
  noStandardLandmarksFound?: boolean;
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

export function classifyHeadingCategory(title: string): ReadingSectionCategory {
  const low = title.toLowerCase();
  if (
    /thông\s+tin\s+đầu\s+sách|think\s+ahead|beyond\s+the\s+story|pre-?reading|before\s+reading|introduction|book\s*brief|about\s+the\s+author|people\s+in\s+the\s+story|prologue/.test(
      low
    )
  ) {
    return 'pre_reading';
  }
  if (/vocab|glossary|word\s*list/.test(low)) return 'vocabulary';
  if (/language|grammar|decode/.test(low)) return 'language';
  if (/after\s+reading|discuss|talk\s+about|think\s+critically/.test(low)) {
    return 'discussion';
  }
  if (/projects?|writing\s+task/.test(low)) return 'project';
  return 'chapter_check';
}

function escapeRegexChars(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function matchesBookStructureLandmark(
  cleanTitle: string,
  customKeywords?: string[]
): boolean {
  const t = cleanTitle.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  if (!t) return false;

  const storyPrefixRe =
    /^(?:chapter|part|unit|lesson|story|section)\s*(?:\d+|[ivxlcdm]+\b|one|two|three|four|five|six|seven|eight|nine|ten)\b/i;
  const frontBackRe =
    /^(?:prologue|epilogue|introduction|book\s*brief|about\s+the\s+author|people\s+in\s+the\s+story)\b/i;
  const activityRe =
    /^(?:before\s+reading|while\s+reading|after\s+reading|think\s+ahead|beyond\s+the\s+story|pre-?reading|activities|exercises?|chapter\s+check|tests?|projects?|glossary|word\s*list|focus\s+on\s+vocabulary|focus\s+on\s+language|vocabulary|language|discussion)\b/i;

  if (storyPrefixRe.test(t) || frontBackRe.test(t) || activityRe.test(t)) {
    return true;
  }

  // Hỗ trợ tiêu đề ghép dính do OCR từ MinerU như "Robin HoodBook brief"
  if (
    t.length <= 80 &&
    /(?:book\s*brief\s*$|about\s+the\s+author|people\s+in\s+the\s+story|before\s+reading|while\s+reading|after\s+reading|chapter\s+check|think\s+ahead|beyond\s+the\s+story)/i.test(
      t
    )
  ) {
    return true;
  }

  if (customKeywords && customKeywords.length > 0) {
    for (const kw of customKeywords) {
      const cleanKw = kw.trim();
      if (!cleanKw) continue;
      if (new RegExp(escapeRegexChars(cleanKw), 'i').test(t)) {
        return true;
      }
    }
  }
  return false;
}

function detectMarkdownHeadingCandidate(
  line: string
): { title: string; level: number; isMarkdownHeading: boolean } | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const mdMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
  if (mdMatch) {
    const level = mdMatch[1].length;
    const title = mdMatch[2].replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
    if (!title) return null;
    return { title, level, isMarkdownHeading: true };
  }

  const plainLandmark = trimmed.match(
    /^(?:\*\*)?((?:CHAPTER|PART|UNIT|LESSON|STORY|SECTION)\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten)(?:[:.\-\s]+.*)?|(?:Before Reading|While Reading|After Reading|Activities|Exercises?|Chapter Check|Glossary|Word\s*list|Prologue|Epilogue|Introduction|Book\s*brief|About the author|People in the story|Think Ahead|Beyond the Story|Focus on Vocabulary|Focus on Language|Discussion|Projects?|Tests?))(?:\*\*)?$/i
  );
  if (plainLandmark) {
    const title = plainLandmark[1].replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
    // Không tách nhầm câu lệnh đề bài in đậm (vd: "**CHAPTER 1 Are the sentences true or false?**") thành chương mới
    if (
      /[?]$/.test(title) ||
      /\b(?:are the sentences|true or false|complete the|choose the|check the|match the|put .* order|answer these questions|read & research)\b/i.test(
        title
      )
    ) {
      return null;
    }
    return { title, level: 2, isMarkdownHeading: false };
  }

  return null;
}

function normalizeHeadingForCompare(raw: string): string {
  return String(raw ?? '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/[*_`~]/g, '')
    .replace(/[:.\-–—]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function stripDuplicateTitleLine(title: string, lines: string[]): string[] {
  const normTitle = normalizeHeadingForCompare(title);
  if (!normTitle) return lines;

  const next = [...lines];
  while (next.length > 0 && !next[0].trim()) {
    next.shift();
  }
  if (next.length === 0) return [];

  const firstNorm = normalizeHeadingForCompare(next[0]);
  if (firstNorm === normTitle) {
    next.shift();
    while (next.length > 0 && !next[0].trim()) {
      next.shift();
    }
  }
  return next;
}

function extractEmbeddedActivities(
  bodyMd: string,
  bookTitleHint: string
): ParsedReadingActivityDraft[] {
  if (
    !/(?:true or false|check.*sentences|complete the sentences|match|put .* order|read & research|questions)/i.test(
      bodyMd
    )
  ) {
    return [];
  }
  try {
    const parsedActs = parseReadingBulkInput(bodyMd, {
      fallbackTitle: bookTitleHint || 'Book',
    });
    return parsedActs.sections.flatMap((s) => s.activities);
  } catch {
    return [];
  }
}

/**
 * Gộp nhiều mục được tick chọn trên UI Xem trước thành 1 mục duy nhất (giữ vị trí đầu tiên được chọn).
 */
export function mergeSelectedReadingSections(
  sections: ParsedReadingSectionDraft[],
  selectedIds: Set<string>
): ParsedReadingSectionDraft[] {
  if (selectedIds.size < 2) return sections;
  const selectedIndices = sections
    .map((s, idx) => (selectedIds.has(s.tempId) ? idx : -1))
    .filter((idx) => idx >= 0);
  if (selectedIndices.length < 2) return sections;

  const primaryIdx = selectedIndices[0];
  const selectedSecs = selectedIndices.map((idx) => sections[idx]);
  const combinedMd = selectedSecs
    .map((s) => (s.content_markdown ?? '').trim())
    .filter(Boolean)
    .join('\n\n')
    .trim();
  const combinedActivities = selectedSecs.flatMap((s) => s.activities);

  const next: ParsedReadingSectionDraft[] = [];
  sections.forEach((sec, idx) => {
    if (idx === primaryIdx) {
      next.push({
        ...sec,
        content_markdown: combinedMd || null,
        word_count: combinedMd ? countMarkdownWords(combinedMd) : sec.word_count,
        activities: combinedActivities,
      });
    } else if (!selectedIds.has(sec.tempId)) {
      next.push(sec);
    }
  });

  return next.map((sec, idx) => ({
    ...sec,
    sort_order: idx + 1,
  }));
}

interface RawSplitChunk {
  title: string;
  lines: string[];
  isFrontMatter: boolean;
  isPrimaryLandmark: boolean;
}

/**
 * Bóc tách Markdown MinerU thành từng Chương truyện đọc + trích xuất bài tập nhúng + word_count.
 */
export function parseMinerUMarkdownToChapters(
  markdown: string,
  options?: MinerUParseOptions
): ParsedMinerUBookResult {
  const normalized = String(markdown ?? '').replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    throw new Error('Nội dung Markdown đang trống.');
  }

  const splitMode: MinerUSplitMode = options?.splitMode ?? 'book_structure';
  const customKeywords = (options?.customKeywords ?? [])
    .map((k) => k.trim())
    .filter(Boolean);
  const autoMergeShortSections = options?.autoMergeShortSections !== false;
  const shortThreshold = Math.max(1, options?.shortSectionWordThreshold ?? 50);
  const groupFrontMatter = options?.groupFrontMatter !== false;

  const lines = normalized.split('\n');
  let detectedBookTitle = '';

  // Quét trước xem có ít nhất 1 mốc cấu trúc chuẩn hay không
  const hasAnyLandmark = lines.some((line) => {
    const h = detectMarkdownHeadingCandidate(line);
    return h ? matchesBookStructureLandmark(h.title, customKeywords) : false;
  });

  const rawChunks: RawSplitChunk[] = [];
  let frontMatterLines: string[] = [];
  let seenFirstSplit = false;
  let currentChunk: RawSplitChunk | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const heading = detectMarkdownHeadingCandidate(line);

    if (heading) {
      const isLandmark = matchesBookStructureLandmark(heading.title, customKeywords);

      // Lấy H1 đầu tiên làm tên sách nếu chưa có chunk nào (trừ khi H1 là tên Chapter/Part rõ ràng)
      if (
        heading.level === 1 &&
        !detectedBookTitle &&
        !isLandmark &&
        !seenFirstSplit &&
        frontMatterLines.every((l) => !l.trim())
      ) {
        detectedBookTitle = heading.title;
        continue;
      }

      const shouldSplit =
        splitMode === 'book_structure'
          ? isLandmark
          : splitMode === 'markdown_h1'
            ? (heading.isMarkdownHeading && heading.level === 1) || isLandmark
            : (heading.isMarkdownHeading && heading.level <= 2) || isLandmark;

      if (shouldSplit) {
        seenFirstSplit = true;
        if (frontMatterLines.length > 0) {
          const fmBody = frontMatterLines.join('\n').trim();
          if (fmBody) {
            rawChunks.push({
              title: groupFrontMatter ? 'Thông tin đầu sách' : 'Phần mở đầu',
              lines: [...frontMatterLines],
              isFrontMatter: groupFrontMatter && hasAnyLandmark,
              isPrimaryLandmark: false,
            });
          }
          frontMatterLines = [];
        }
        if (currentChunk) {
          rawChunks.push(currentChunk);
        }
        currentChunk = {
          title: heading.title,
          lines: [line],
          isFrontMatter: false,
          isPrimaryLandmark: isLandmark,
        };
        continue;
      }
    }

    if (!currentChunk) {
      if (groupFrontMatter && (splitMode !== 'book_structure' || hasAnyLandmark)) {
        frontMatterLines.push(line);
      } else if (!hasAnyLandmark && splitMode === 'book_structure') {
        currentChunk = {
          title:
            detectedBookTitle ||
            options?.fallbackTitle?.trim() ||
            'Nội dung chính',
          lines: [line],
          isFrontMatter: false,
          isPrimaryLandmark: false,
        };
      } else {
        frontMatterLines.push(line);
      }
    } else {
      currentChunk.lines.push(line);
    }
  }

  if (frontMatterLines.length > 0 && frontMatterLines.join('\n').trim()) {
    rawChunks.push({
      title:
        !hasAnyLandmark && splitMode === 'book_structure'
          ? detectedBookTitle || options?.fallbackTitle?.trim() || 'Nội dung chính'
          : groupFrontMatter
            ? 'Thông tin đầu sách'
            : 'Phần mở đầu',
      lines: frontMatterLines,
      isFrontMatter: groupFrontMatter && hasAnyLandmark,
      isPrimaryLandmark: false,
    });
  }
  if (currentChunk) {
    rawChunks.push(currentChunk);
  }

  // Bước chuẩn hóa từng chunk & xóa lặp dòng tiêu đề ở đầu thân bài
  let normalizedChunks = rawChunks
    .map((chunk): RawSplitChunk | null => {
      const cleanedLines = stripDuplicateTitleLine(chunk.title, chunk.lines);
      const bodyStr = cleanedLines.join('\n').trim();
      if (!bodyStr) return null;
      return {
        ...chunk,
        lines: cleanedLines,
      };
    })
    .filter((c): c is RawSplitChunk => c !== null);

  // Bước tự động gộp mục ngắn (< ngưỡng từ) khi không phải mốc cấu trúc chính hoặc front-matter
  if (autoMergeShortSections && normalizedChunks.length > 1) {
    const consolidated: RawSplitChunk[] = [];
    for (let idx = 0; idx < normalizedChunks.length; idx += 1) {
      const cur = normalizedChunks[idx];
      const bodyMd = cur.lines.join('\n').trim();
      const words = countMarkdownWords(bodyMd);
      const acts = extractEmbeddedActivities(bodyMd, detectedBookTitle);
      const shouldMerge =
        !cur.isPrimaryLandmark &&
        !cur.isFrontMatter &&
        acts.length === 0 &&
        words < shortThreshold;

      if (shouldMerge) {
        const snippetLines = cur.lines[0]?.trim().startsWith('#')
          ? cur.lines
          : [`### ${cur.title}`, ...cur.lines];
        if (consolidated.length > 0) {
          const prev = consolidated[consolidated.length - 1];
          prev.lines = [...prev.lines, '', ...snippetLines];
          continue;
        }
        if (idx + 1 < normalizedChunks.length) {
          const next = normalizedChunks[idx + 1];
          next.lines = [...snippetLines, '', ...next.lines];
          continue;
        }
      }
      consolidated.push(cur);
    }
    normalizedChunks = consolidated;
  }

  const nowStamp = Date.now();
  const chapters: MinerUChapterDraft[] = normalizedChunks.map((chunk, idx) => {
    const bodyMd = chunk.lines.join('\n').trim();
    const wordCount = countMarkdownWords(bodyMd);
    const imageRefs = extractMarkdownImageRefs(bodyMd);
    const category = classifyHeadingCategory(chunk.title);
    const activities = extractEmbeddedActivities(
      bodyMd,
      detectedBookTitle || 'Book'
    );

    return {
      tempId: `mineru-ch-${idx + 1}-${nowStamp}`,
      title: chunk.title,
      category,
      content_markdown: bodyMd,
      word_count: wordCount,
      sort_order: idx + 1,
      imageRefs,
      activities,
      isFrontMatter: chunk.isFrontMatter,
      isPrimaryLandmark: chunk.isPrimaryLandmark,
    };
  });

  const allRefs = Array.from(
    new Set(chapters.flatMap((ch) => ch.imageRefs.map((r) => normalizeImageAssetPath(r))))
  );

  return {
    bookTitle:
      detectedBookTitle || options?.fallbackTitle?.trim() || 'Sách Đọc mở rộng MinerU',
    chapters,
    referencedImagePaths: allRefs,
    noStandardLandmarksFound: splitMode === 'book_structure' && !hasAnyLandmark,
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
