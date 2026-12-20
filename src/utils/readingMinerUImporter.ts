import { MinerUSectionRole, ReadingSectionCategory } from '../types/reading';
import {
  ParsedReadingActivityDraft,
  ParsedReadingSectionDraft,
  parseReadingBulkInput,
} from './readingBulkParser';
import { extractBase64ImagesFromMarkdown } from './readingBase64MediaOptimizer';
import { extractTrailingAnswerKeyFromMarkdown } from './readingZipSmartOrganizer';
import { extractZipEntriesSafe } from './zipReader';

export interface MinerUMarkdownFileEntry {
  path: string;
  name: string;
  sizeBytes: number;
  content: string;
  isLikelyAnswerKey: boolean;
}

export interface MinerUZipDiagnostics {
  totalEntries: number;
  mdFileCount: number;
  imageCount: number;
  skippedCorruptImages: string[];
  pdfOrDocFilesFound: string[];
  oversizedWarning: string | null;
}

export type { MinerUSectionRole };

export type MinerUSplitMode = 'book_structure' | 'markdown_h1' | 'markdown_h1_h2';

export interface MinerUParseOptions {
  fallbackTitle?: string;
  splitMode?: MinerUSplitMode;
  customKeywords?: string[];
  autoMergeShortSections?: boolean;
  shortSectionWordThreshold?: number;
  groupFrontMatter?: boolean;
  /** Mặc định false: KHÔNG tự ý tạo bài tập nháp từ nội dung sách khi chưa có thao tác của giáo viên */
  autoExtractActivities?: boolean;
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
  usedInSectionTitle?: string;
  isHighResTarget?: boolean;
  isUnusedInMarkdown?: boolean;
  isBase64Embedded?: boolean;
  isSuggestedCover?: boolean;
}

export interface MinerUChapterDraft {
  tempId: string;
  title: string;
  category: ReadingSectionCategory;
  sectionRole?: MinerUSectionRole;
  content_markdown: string;
  word_count: number;
  sort_order: number;
  imageRefs: string[];
  totalImageCount?: number;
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
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
    .replace(/[#?].*$/, '');
  try {
    return decodeURIComponent(cleaned).toLowerCase();
  } catch {
    return cleaned.toLowerCase();
  }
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
    .replace(/<(?:sup|sub)\b[^>]*>[\s\S]*?<\/(?:sup|sub)>/gi, '')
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
  options?: { maxWidth?: number; quality?: number; preserveAlpha?: boolean }
): Promise<{
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  sizeKb: number;
}> {
  const maxWidth = options?.maxWidth ?? 800;
  const quality = options?.quality ?? 0.78;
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
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let dataUrl = canvas.toDataURL('image/webp', quality);
  let targetMime = 'image/webp';
  if (!dataUrl.startsWith('data:image/webp')) {
    if (preserveAlpha) {
      dataUrl = canvas.toDataURL('image/png');
      targetMime = 'image/png';
    } else {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
      targetMime = 'image/jpeg';
    }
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
      if (/^https?:\/\//i.test(cleanUrl)) {
        return full;
      }
      if (/^data:image\//i.test(cleanUrl)) {
        const cleanDataKey = cleanUrl.replace(/\s+/g, '');
        if (excludedNormalizedRefs.has(cleanDataKey)) {
          return '';
        }
        const replacedDataUrl = urlByNormalizedRef[cleanDataKey];
        return replacedDataUrl ? `![${alt}](${replacedDataUrl})` : full;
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

export function classifyHeadingCategory(
  title: string,
  role?: MinerUSectionRole
): ReadingSectionCategory {
  if (role === 'front_matter' || role === 'back_matter' || role === 'intro') {
    return 'pre_reading';
  }
  if (role === 'story') return 'chapter_check';
  if (role === 'vocabulary') return 'vocabulary';
  if (role === 'grammar') return 'language';
  if (role === 'dossier') return 'discussion';

  const low = title.toLowerCase();
  if (/projects?|writing\s+task/.test(low)) return 'project';
  if (
    /thông\s+tin\s+(?:đầu|cuối)\s+sách|think\s+ahead|beyond\s+the\s+story|pre-?reading|before\s+(?:you\s+)?read(?:ing)?|introduction|about\s+the\s+story|book\s*brief|about\s+the\s+author|people\s+in\s+the\s+story|who'?s\s+who|(?:the\s+)?(?:main\s+)?characters|character\s+list|prologue/.test(
      low
    )
  ) {
    return 'pre_reading';
  }
  if (/vocab|glossary|word\s*list/.test(low)) return 'vocabulary';
  if (/language|grammar|decode|syllabus/.test(low)) return 'language';
  if (/after[\s-]+reading|focus\s+on|dossier|discuss|talk\s+about|think\s+critically/.test(low)) {
    return 'discussion';
  }
  return 'chapter_check';
}

function escapeRegexChars(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cleanDisplayTitle(raw: string): string {
  return String(raw ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/\*\*/g, '')
    .replace(/([a-z])(Book\s*brief)\b/gi, '$1 — $2')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractChapterKey(title: string): string | null {
  const m = cleanDisplayTitle(title).match(
    /^(chapter|part|unit|lesson|story|section)\s+(\d+|[ivxlcdm]+\b|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i
  );
  if (!m) return null;
  return `${m[1].toLowerCase()}:${m[2].toLowerCase()}`;
}

function extractChapterNumberHint(text: string): string | null {
  const m = String(text ?? '').match(/\bChapter\s+(\d+)\b/i);
  return m ? m[1] : null;
}

function isSkillSubRubric(title: string): boolean {
  return /^(?:reading(?:\s+(?:comprehension|b1|b2|a1|a2|preliminary|pet|ket|flyers|movers|starters).*)?|vocabulary|grammar|writing|speaking(?:\s+and\s+writing)?|listening|use\s+of\s+english)$/i.test(
    cleanDisplayTitle(title)
  );
}

function isNumberedExerciseOne(title: string): boolean {
  return /^1[a-z]?\s+(?:complete|choose|decide|match|put|write|answer|read|tick|check|circle|underline|fill|how\s+much|what|who|where|when|why|discuss|listen|look)\b/i.test(
    cleanDisplayTitle(title)
  );
}

function isExerciseSubPrompt(title: string): boolean {
  const t = cleanDisplayTitle(title);
  if (/^\d+[a-z]?(?:[.):\s]|$)/i.test(t) || /^[A-D][.):]\s+/i.test(t)) {
    return true;
  }
  if (/[?]$/.test(t)) return true;
  return /^(?:complete|choose|decide|match|put|write|answer|read|tick|check|circle|underline|fill|discuss)\b/i.test(
    t
  );
}

function isFrontMatterLegendHeading(title: string): boolean {
  return /^(?:in\s+this\s+reader|about\s+this\s+(?:book|reader)|how\s+to\s+use|contents|table\s+of\s+contents)$/i.test(
    cleanDisplayTitle(title).replace(/:$/, '')
  );
}

const SUPPRESSED_ACTIVITY_TITLE_RE =
  /^(?:thông tin (?:đầu|cuối) sách|thông tin xuất bản|nhà xuất bản|bản quyền|mục lục|about\s+the\s+author|the\s+author|author(?:\s+biography)?|biography|về\s+tác\s+giả|tác\s+giả|tiểu\s+sử\s+tác\s+giả|copyright|contents|table of contents|credits|acknowledgments?|imprint|in this (?:reader|book)|about this book|about the series|series editor|publisher|published by|book\s*brief|people in the story|who'?s\s+who|(?:the\s+)?(?:main\s+)?characters|character list|introduction|about\s+the\s+story|map|timeline|syllabus|grammar and structures|glossary|word list|key vocabulary)\b/i;

function shouldSuppressEmbeddedActivityExtraction(chunk: {
  title: string;
  sectionRole?: MinerUSectionRole;
  lines: string[];
}): boolean {
  if (
    chunk.sectionRole === 'front_matter' ||
    chunk.sectionRole === 'back_matter' ||
    chunk.sectionRole === 'intro' ||
    chunk.sectionRole === 'story' ||
    chunk.sectionRole === 'dossier' ||
    chunk.sectionRole === 'grammar'
  ) {
    return true;
  }

  if (chunk.sectionRole === 'vocabulary') {
    const joinedBody = chunk.lines.join('\n');
    const hasVocabExercise =
      /\b(?:word\s*square|word\s*search|match|complete|circle|tick|choose)\b/i.test(
        joinedBody
      ) ||
      (/(?:^|\n)\s*\d{1,2}[.)]?\s+\S+/m.test(joinedBody) &&
        /(?:^|\n)\s*[A-Ha-h][.)]?\s+\S+/m.test(joinedBody));
    if (!hasVocabExercise) {
      return true;
    }
  }

  const cleanTitle = cleanDisplayTitle(chunk.title);
  if (
    SUPPRESSED_ACTIVITY_TITLE_RE.test(cleanTitle) ||
    /(?:\babout\s+the\s+author|\bpublisher\b|\bcopyright\b|\bbook\s*brief|\bpeople in the story)\s*$/i.test(
      cleanTitle
    )
  ) {
    return true;
  }

  const body = chunk.lines.join('\n');
  const words = countMarkdownWords(body);
  if (
    words <= 240 &&
    !isStoryChapterHeading(cleanTitle) &&
    /(?:\bISBN[\s:-]*[\dX-]{8,}|all rights reserved|first published\s+(?:in|by)|printed in\s+[a-z]+|©\s*(?:19|20)\d{2}|no part of this publication)/i.test(
      body
    )
  ) {
    return true;
  }

  return false;
}

function isSubstantialIntroHeading(title: string): boolean {
  const t = cleanDisplayTitle(title);
  return (
    /^(?:book\s*brief|about\s+the\s+author|people\s+in\s+the\s+story|who'?s\s+who|(?:the\s+)?(?:main\s+)?characters|character\s+list|introduction|about\s+the\s+story|prologue)$/i.test(
      t
    ) ||
    (t.length <= 80 &&
      /(?:\bbook\s*brief\s*$|about\s+the\s+author|people\s+in\s+the\s+story)/i.test(t))
  );
}

function isStoryChapterHeading(title: string): boolean {
  const t = cleanDisplayTitle(title);
  return (
    /^(?:chapter|part|unit|lesson|story|section)\s+(?:\d+|[ivxlcdm]+\b|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i.test(
      t
    ) || /^(?:prologue|epilogue)\b/i.test(t)
  );
}

function isExplicitActivityHeading(title: string): {
  matched: boolean;
  role: MinerUSectionRole;
  category: ReadingSectionCategory;
} | null {
  const t = cleanDisplayTitle(title).replace(/:$/, '');
  if (
    /^(?:before\s+(?:you\s+)?read(?:ing)?|think\s+ahead|beyond\s+the\s+story|pre-?reading)$/i.test(
      t
    )
  ) {
    return { matched: true, role: 'activity', category: 'pre_reading' };
  }
  if (
    /^(?:\d+[.):]?\s*)?(?:while[\s-]+reading|activities|exercises?|chapter\s*\d*\s*check|understanding\s+the\s+text|comprehension(?:\s+check)?|test\s+yourself|exit\s+test|final\s+test|review\s+test)$/i.test(
      t
    )
  ) {
    return { matched: true, role: 'activity', category: 'chapter_check' };
  }
  if (/^(?:after[\s-]+reading(?:\s+activities)?|discussion)$/i.test(t)) {
    return { matched: true, role: 'activity', category: 'discussion' };
  }
  if (/^(?:focus\s+on\s+(?:vocabulary|words?)|vocabulary(?:\s+check|\s+practice)?)$/i.test(t)) {
    return { matched: true, role: 'vocabulary', category: 'vocabulary' };
  }
  if (/^(?:focus\s+on\s+(?:language|grammar)|language\s+check|grammar\s+check)$/i.test(t)) {
    return { matched: true, role: 'activity', category: 'language' };
  }
  if (/^(?:focus\s+on\b.*|dossier\b.*)$/i.test(t)) {
    return { matched: true, role: 'dossier', category: 'discussion' };
  }
  if (/^projects?\b/i.test(t)) {
    return { matched: true, role: 'activity', category: 'project' };
  }
  if (/^(?:glossary|word\s*list|key\s+vocabulary)$/i.test(t)) {
    return { matched: true, role: 'vocabulary', category: 'vocabulary' };
  }
  if (/^(?:syllabus|grammar\s+and\s+structures)$/i.test(t)) {
    return { matched: true, role: 'grammar', category: 'language' };
  }
  return null;
}

function isCatalogueHeading(title: string): boolean {
  return /^(?:teen\s+readers|stage\s+\d+|level\s+\d+|other\s+titles|also\s+available|graded\s+readers\s+series)$/i.test(
    cleanDisplayTitle(title)
  );
}

function matchesCustomKeywords(cleanTitle: string, customKeywords?: string[]): boolean {
  if (!customKeywords || customKeywords.length === 0) return false;
  for (const kw of customKeywords) {
    const cleanKw = kw.trim();
    if (!cleanKw) continue;
    if (new RegExp(escapeRegexChars(cleanKw), 'i').test(cleanTitle)) {
      return true;
    }
  }
  return false;
}

export function matchesBookStructureLandmark(
  cleanTitle: string,
  customKeywords?: string[]
): boolean {
  const t = cleanDisplayTitle(cleanTitle);
  if (!t) return false;
  if (
    isStoryChapterHeading(t) ||
    isSubstantialIntroHeading(t) ||
    Boolean(isExplicitActivityHeading(t))
  ) {
    return true;
  }
  return matchesCustomKeywords(t, customKeywords);
}

interface RawHeadingNode {
  rawHeadingLine: string | null;
  rawTitle: string;
  cleanTitle: string;
  level: number;
  isMarkdownHeading: boolean;
  bodyLines: string[];
  ownWords: number;
  ownImages: number;
}

function detectMarkdownHeadingCandidate(
  line: string
): { rawTitle: string; cleanTitle: string; level: number; isMarkdownHeading: boolean } | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const mdMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
  if (mdMatch) {
    const level = mdMatch[1].length;
    const rawTitle = mdMatch[2].replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
    const cleanTitle = cleanDisplayTitle(rawTitle);
    if (!cleanTitle) return null;
    return { rawTitle, cleanTitle, level, isMarkdownHeading: true };
  }

  const plainLandmark = trimmed.match(
    /^(?:\*\*)?((?:CHAPTER|PART|UNIT|LESSON|STORY|SECTION)\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten)(?:[:.\-\s]+.*)?|(?:Before\s+(?:you\s+)?read(?:ing)?|While[\s-]+Reading|After[\s-]+Reading(?:\s+activities)?|Activities|Exercises?|Chapter Check|Comprehension(?:\s+check)?|Understanding\s+the\s+text|Glossary|Word\s*list|Prologue|Epilogue|Introduction|(?:The\s+)?(?:Main\s+)?Characters|Who'?s\s+Who|Book\s*brief|About the author|People in the story|Think Ahead|Beyond the Story|Focus on Vocabulary|Focus on Language|Focus on\.\.\..*|Discussion|Projects?|Test\s+Yourself|Exit\s+Test))(?:\*\*)?$/i
  );
  if (plainLandmark) {
    const rawTitle = plainLandmark[1].replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
    const cleanTitle = cleanDisplayTitle(rawTitle);
    // Không tách nhầm câu lệnh đề bài in đậm (vd: "**CHAPTER 1 Are the sentences true or false?**") thành chương mới
    if (
      /[?]$/.test(cleanTitle) ||
      /\b(?:are the sentences|true or false|complete the|choose the|check the|match the|put .* order|answer these questions|read & research)\b/i.test(
        cleanTitle
      )
    ) {
      return null;
    }
    return { rawTitle, cleanTitle, level: 2, isMarkdownHeading: false };
  }

  return null;
}

function normalizeHeadingForCompare(raw: string): string {
  return String(raw ?? '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_`~]/g, '')
    .replace(/[:.\-–—]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function stripDuplicateTitleLine(
  title: string,
  lines: string[],
  altRawTitle?: string
): string[] {
  const normTitle = normalizeHeadingForCompare(title);
  const normAlt = altRawTitle ? normalizeHeadingForCompare(altRawTitle) : '';
  if (!normTitle && !normAlt) return lines;

  const next = [...lines];
  while (next.length > 0 && !next[0].trim()) {
    next.shift();
  }
  if (next.length === 0) return [];

  const firstNorm = normalizeHeadingForCompare(next[0]);
  if (
    firstNorm === normTitle ||
    (normAlt && firstNorm === normAlt) ||
    firstNorm.replace(/\s*—\s*/g, '') === normTitle.replace(/\s*—\s*/g, '')
  ) {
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
  const hasDotlessMatchingSignature =
    /(?:^|\n)\s*\d{1,2}\s+[A-Za-z][^\n]*[\s\S]*?\n\s*[A-Ha-h]\s+[A-Za-z]/m.test(
      bodyMd
    );
  const hasMcqSignature =
    /(?:^|\n)\s*(?:\*\*|__)?\d{1,2}[.)]?\s+[^\n]+\n[^\n]*(?:\[[x✓✔\s]?\]\s*|[□☐☑✅]\s*)?\(?[Aa]\)?[.)\]]?\s+\S+/m.test(
      bodyMd
    );
  if (
    !hasDotlessMatchingSignature &&
    !hasMcqSignature &&
    !/(?:true or false|check.*sentences|complete the sentences|complete the text|match|put .* order|read & research|questions|comprehension|choose\s+(?:the\s+(?:best|correct)\s+answer|a,\s*b)|decide if the sentences|word\s*square|word\s*search|circle\s+the\s+.*words)/i.test(
      bodyMd
    )
  ) {
    return [];
  }
  try {
    const parsedActs = parseReadingBulkInput(bodyMd, {
      fallbackTitle: bookTitleHint || 'Book',
    });
    return parsedActs.sections
      .flatMap((s) => s.activities)
      .filter((act) => {
        const cleanInstr = String(act.instruction ?? '')
          .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
          .replace(/[^a-zA-Z0-9\u00C0-\u024F\u1E00-\u1EFF]/g, '')
          .trim();
        if (cleanInstr.length < 8) return false;
        if (
          act.activity_type === 'short_answer' &&
          !act.answer_key &&
          (act.confidence ?? 0) < 0.7
        ) {
          return false;
        }
        return true;
      });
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

interface BuiltSectionChunk {
  title: string;
  altRawTitle?: string;
  category: ReadingSectionCategory;
  sectionRole: MinerUSectionRole;
  chapterKey?: string | null;
  lines: string[];
  isFrontMatter: boolean;
  isPrimaryLandmark: boolean;
}

function formatInlineSubheadingLines(node: RawHeadingNode): string[] {
  const out: string[] = [];
  if (node.cleanTitle) {
    out.push(`### ${node.cleanTitle}`);
  }
  if (node.bodyLines.length > 0) {
    out.push(...node.bodyLines);
  }
  return out;
}

function tokenizeMarkdownHeadingNodes(markdown: string): RawHeadingNode[] {
  const lines = markdown.split('\n');
  const nodes: RawHeadingNode[] = [];
  let cur: RawHeadingNode = {
    rawHeadingLine: null,
    rawTitle: '',
    cleanTitle: '',
    level: 0,
    isMarkdownHeading: false,
    bodyLines: [],
    ownWords: 0,
    ownImages: 0,
  };

  for (const line of lines) {
    const h = detectMarkdownHeadingCandidate(line);
    if (h) {
      // Nếu dòng heading tiếp theo lặp lại y hệt heading vừa mở (body đang rỗng), gộp luôn tránh tạo node rỗng
      if (
        cur.rawHeadingLine !== null &&
        cur.bodyLines.every((l) => !l.trim()) &&
        normalizeHeadingForCompare(cur.cleanTitle) === normalizeHeadingForCompare(h.cleanTitle)
      ) {
        continue;
      }
      if (cur.rawHeadingLine !== null || cur.bodyLines.some((l) => l.trim().length > 0)) {
        const bodyJoined = cur.bodyLines.join('\n');
        cur.ownWords = countMarkdownWords(bodyJoined);
        cur.ownImages = (bodyJoined.match(/!\[[^\]]*\]\([^)]+\)/g) ?? []).length;
        nodes.push(cur);
      }
      cur = {
        rawHeadingLine: line,
        rawTitle: h.rawTitle,
        cleanTitle: h.cleanTitle,
        level: h.level,
        isMarkdownHeading: h.isMarkdownHeading,
        bodyLines: [],
        ownWords: 0,
        ownImages: 0,
      };
    } else {
      cur.bodyLines.push(line);
    }
  }

  if (cur.rawHeadingLine !== null || cur.bodyLines.some((l) => l.trim().length > 0)) {
    const bodyJoined = cur.bodyLines.join('\n');
    cur.ownWords = countMarkdownWords(bodyJoined);
    cur.ownImages = (bodyJoined.match(/!\[[^\]]*\]\([^)]+\)/g) ?? []).length;
    nodes.push(cur);
  }

  return nodes;
}

/**
 * Pipeline Two-Pass thuần (deterministic, không phụ thuộc UI):
 * - Pass 1: Phân loại ngữ cảnh từng heading (`front_matter`, `intro`, `story`, `activity`, `dossier`, `vocabulary`, `grammar`, `back_matter`)
 *   + sửa lỗi tách giữa chương do running header (`## Chapter 1`)
 *   + gom tiêu đề 2 dòng (`## Chapter 1` + `## Title`)
 *   + giữ toàn bộ tiểu mục bài tập/kỹ năng/chú thích bên trong mục cha
 *   + chuyển tiếp tự động sang khối `Activities` khi gặp `Reading ...` + `1 Complete ...`.
 * - Pass 2: Xóa lặp dòng tiêu đề ở đầu thân bài, tự gộp mảnh ngắn (< threshold), tính `word_count` & gắn `category` chuẩn xác.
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

  const nodes = tokenizeMarkdownHeadingNodes(normalized);

  // Chế độ dự phòng (Theo tiêu đề # / Theo tiêu đề # và ##) cho tài liệu phi chuẩn
  if (splitMode !== 'book_structure') {
    let detectedBookTitle = '';
    const fallbackChunks: BuiltSectionChunk[] = [];
    let frontLines: string[] = [];
    let current: BuiltSectionChunk | null = null;
    let seenFirst = false;

    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      if (!node.rawHeadingLine) {
        if (!current) frontLines.push(...node.bodyLines);
        else current.lines.push(...node.bodyLines);
        continue;
      }

      const customHit = matchesCustomKeywords(node.cleanTitle, customKeywords);
      const isStdLandmark = matchesBookStructureLandmark(node.cleanTitle, customKeywords);

      if (
        node.level === 1 &&
        !detectedBookTitle &&
        !isStdLandmark &&
        !seenFirst &&
        frontLines.every((l) => !l.trim())
      ) {
        detectedBookTitle = node.cleanTitle;
        if (node.bodyLines.some((l) => l.trim())) {
          frontLines.push(...node.bodyLines);
        }
        continue;
      }

      const shouldSplit =
        splitMode === 'markdown_h1'
          ? (node.isMarkdownHeading && node.level === 1) || isStdLandmark || customHit
          : (node.isMarkdownHeading && node.level <= 2) || isStdLandmark || customHit;

      if (shouldSplit) {
        seenFirst = true;
        if (frontLines.some((l) => l.trim())) {
          const fmJoined = frontLines.join('\n').trim();
          if (countMarkdownWords(fmJoined) >= 15) {
            fallbackChunks.push({
              title: groupFrontMatter ? 'Thông tin đầu sách' : 'Phần mở đầu',
              category: 'pre_reading',
              sectionRole: 'front_matter',
              lines: [...frontLines],
              isFrontMatter: groupFrontMatter,
              isPrimaryLandmark: false,
            });
          }
          frontLines = [];
        }
        if (current) fallbackChunks.push(current);
        current = {
          title: node.cleanTitle,
          altRawTitle: node.rawTitle,
          category: classifyHeadingCategory(node.cleanTitle),
          sectionRole: isStoryChapterHeading(node.cleanTitle)
            ? 'story'
            : isExplicitActivityHeading(node.cleanTitle)?.role ?? 'story',
          lines: [...node.bodyLines],
          isFrontMatter: false,
          isPrimaryLandmark: isStdLandmark || customHit,
        };
      } else if (!current) {
        frontLines.push(...formatInlineSubheadingLines(node));
      } else {
        current.lines.push('', ...formatInlineSubheadingLines(node));
      }
    }

    if (frontLines.some((l) => l.trim())) {
      const fmJoined = frontLines.join('\n').trim();
      if (countMarkdownWords(fmJoined) >= 15 || fallbackChunks.length === 0) {
        fallbackChunks.unshift({
          title: groupFrontMatter ? 'Thông tin đầu sách' : 'Phần mở đầu',
          category: 'pre_reading',
          sectionRole: 'front_matter',
          lines: frontLines,
          isFrontMatter: groupFrontMatter,
          isPrimaryLandmark: false,
        });
      }
    }
    if (current) fallbackChunks.push(current);

    return finalizeMinerUChapters(
      fallbackChunks,
      detectedBookTitle,
      options,
      autoMergeShortSections,
      shortThreshold,
      false
    );
  }

  // ============================================================================
  // PASS 1: CHẾ ĐỘ MẶC ĐỊNH — TÁCH THEO CẤU TRÚC SÁCH CHUẨN (TWO-PASS)
  // ============================================================================
  let detectedBookTitle = '';
  const mainSections: BuiltSectionChunk[] = [];
  const frontMatterLines: string[] = [];
  const backMatterLines: string[] = [];
  let inFrontMatterLegend = false;
  let inBackMatterCatalogue = false;
  let seenMainContent = false;
  let lastStoryChapterNum: string | null = null;
  let current: BuiltSectionChunk | null = null;

  const pushToCurrentOrFront = (extraLines: string[]) => {
    if (current) {
      current.lines.push('', ...extraLines);
    } else {
      frontMatterLines.push(...extraLines);
    }
  };

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];

    // Nội dung trước heading đầu tiên
    if (!node.rawHeadingLine) {
      if (node.bodyLines.some((l) => l.trim())) {
        pushToCurrentOrFront(node.bodyLines);
      }
      continue;
    }

    const title = node.cleanTitle;
    const customHit = matchesCustomKeywords(title, customKeywords);

    // 1) H1 đầu tiên không phải Chapter/Activities -> Tên Sách (+ gom phần text bìa vào frontMatterLines)
    if (
      i === 0 &&
      node.level === 1 &&
      !isStoryChapterHeading(title) &&
      !isExplicitActivityHeading(title) &&
      !customHit
    ) {
      detectedBookTitle = title;
      if (node.bodyLines.some((l) => l.trim())) {
        frontMatterLines.push(...node.bodyLines);
      }
      continue;
    }

    // 2) Đã vào mục lục NXB cuối sách -> gom toàn bộ Stage 1/2/3 vào backMatterLines
    if (inBackMatterCatalogue || (seenMainContent && isCatalogueHeading(title))) {
      inBackMatterCatalogue = true;
      backMatterLines.push('', ...formatInlineSubheadingLines(node));
      continue;
    }

    // 3) Khối Legend / Contents / Giới thiệu nhân vật / Introduction ở đầu sách
    const hasSubstantialIntroContentAhead = (startIdx: number): boolean => {
      const startNode = nodes[startIdx];
      if (!startNode) return false;
      if (startNode.ownWords >= 15 || startNode.ownImages > 0) return true;
      let lookWords = startNode.ownWords;
      let lookImages = startNode.ownImages;
      for (let j = startIdx + 1; j < nodes.length; j += 1) {
        const sub = nodes[j];
        if (
          (sub.isMarkdownHeading && sub.level === 1) ||
          isStoryChapterHeading(sub.cleanTitle) ||
          isSubstantialIntroHeading(sub.cleanTitle) ||
          isExplicitActivityHeading(sub.cleanTitle) ||
          isCatalogueHeading(sub.cleanTitle) ||
          isFrontMatterLegendHeading(sub.cleanTitle)
        ) {
          break;
        }
        lookWords += sub.ownWords;
        lookImages += sub.ownImages;
        if (lookWords >= 15 || lookImages > 0) return true;
      }
      return false;
    };

    if (!seenMainContent) {
      if (isFrontMatterLegendHeading(title)) {
        inFrontMatterLegend = true;
        if (current) {
          mainSections.push(current);
          current = null;
        }
        frontMatterLines.push('', `### ${title}`, ...node.bodyLines);
        continue;
      }

      if (isSubstantialIntroHeading(title) && hasSubstantialIntroContentAhead(i)) {
        inFrontMatterLegend = false;
        if (current) {
          mainSections.push(current);
        }
        current = {
          title,
          altRawTitle: node.rawTitle,
          category: 'pre_reading',
          sectionRole: 'intro',
          lines: [...node.bodyLines],
          isFrontMatter: false,
          isPrimaryLandmark: true,
        };
        continue;
      }

      // Tách sạch các mục Dossier nền tảng (vd: "Robin Hood Country" kèm bài LISTENING ngay sau "Introduction")
      const nextNodeAfterIntro = nodes[i + 1];
      if (
        current?.sectionRole === 'intro' &&
        countMarkdownWords(current.lines.join('\n')) >= 100 &&
        !isStoryChapterHeading(title) &&
        !isExplicitActivityHeading(title)?.matched &&
        !isSubstantialIntroHeading(title) &&
        (node.ownWords >= 20 || node.ownImages > 0) &&
        nextNodeAfterIntro &&
        /^(?:listening|1\s+comprehension|comprehension\s+check|activities|exercises?)\b/i.test(
          nextNodeAfterIntro.cleanTitle
        )
      ) {
        seenMainContent = true;
        inFrontMatterLegend = false;
        mainSections.push(current);
        current = {
          title,
          altRawTitle: node.rawTitle,
          category: 'discussion',
          sectionRole: 'dossier',
          chapterKey: null,
          lines: [...node.bodyLines],
          isFrontMatter: false,
          isPrimaryLandmark: true,
        };
        continue;
      }

      // Chỉ gom về Thông tin đầu sách khi CHƯA bước vào một mục Intro thực thụ (vd: đang ở vùng bìa/bản quyền)
      if (!current || current.isFrontMatter) {
        // Tiêu đề trùng tên sách hoặc mục lục hướng dẫn biểu tượng ngắn (< 45 từ)
        const isTinyLegendSubitem =
          !isStoryChapterHeading(title) &&
          !isExplicitActivityHeading(title)?.matched &&
          !customHit &&
          (inFrontMatterLegend ||
            node.ownWords < 45 ||
            normalizeHeadingForCompare(title) === normalizeHeadingForCompare(detectedBookTitle));

        const isFakeLegendGlossary =
          inFrontMatterLegend && /^(?:glossary|word\s*list|vocabulary)$/i.test(title) && node.ownWords < 20;

        if (isFakeLegendGlossary || (isTinyLegendSubitem && !/^before\s+(?:you\s+)?read/i.test(title))) {
          frontMatterLines.push('', `### ${title}`, ...node.bodyLines);
          continue;
        }
      }
    }

    // 4) Sửa lỗi Running Page Header giữa chương truyện (vd: `## Chapter 1` lặp lại ở đầu trang mới)
    const chKey = extractChapterKey(title);
    if (chKey && current && current.chapterKey === chKey && current.sectionRole === 'story') {
      const firstBodyText = node.bodyLines.find((l) => l.trim() && !l.trim().startsWith('!['))?.trim() ?? '';
      const startsLowercase = /^[a-z]/.test(firstBodyText);
      const isBareSameHeader =
        normalizeHeadingForCompare(title) === normalizeHeadingForCompare(chKey.replace(':', ' ')) ||
        node.ownWords === 0 ||
        startsLowercase;
      if (isBareSameHeader) {
        current.lines.push('', ...node.bodyLines);
        continue;
      }
    }

    // 5) Chương truyện (`STORY_CHAPTER`)
    const isNumberedProseChapter =
      !customHit &&
      !isStoryChapterHeading(title) &&
      !isExerciseSubPrompt(title) &&
      /^\d+[\.\):]?\s+[A-Z].+/.test(title) &&
      node.ownWords >= 80 &&
      (!current || current.sectionRole === 'story' || current.sectionRole === 'intro');

    if (isStoryChapterHeading(title) || isNumberedProseChapter) {
      seenMainContent = true;
      inFrontMatterLegend = false;
      if (current) mainSections.push(current);

      let mergedTitle = title;
      let mergedLines = [...node.bodyLines];
      let altRaw = node.rawTitle;
      const chapNum = extractChapterNumberHint(title);
      if (chapNum) lastStoryChapterNum = chapNum;

      // Gộp tiêu đề chương 2 dòng (`## Chapter 1` (0w) + `## Robin Hood and Will Scarlett`)
      const nextNode = nodes[i + 1];
      if (
        nextNode &&
        nextNode.rawHeadingLine &&
        node.ownWords === 0 &&
        node.ownImages === 0 &&
        !isStoryChapterHeading(nextNode.cleanTitle) &&
        !isExplicitActivityHeading(nextNode.cleanTitle) &&
        !isSkillSubRubric(nextNode.cleanTitle) &&
        !isExerciseSubPrompt(nextNode.cleanTitle)
      ) {
        mergedTitle = `${title}: ${nextNode.cleanTitle}`;
        altRaw = nextNode.rawTitle;
        mergedLines = [...nextNode.bodyLines];
        i += 1;
      }

      current = {
        title: mergedTitle,
        altRawTitle: altRaw,
        category: 'chapter_check',
        sectionRole: 'story',
        chapterKey: chKey,
        lines: mergedLines,
        isFrontMatter: false,
        isPrimaryLandmark: true,
      };
      continue;
    }

    // 6) Các khối Bài tập / Từ vựng / Dossier / Syllabus tường minh (`ACTIVITY_SECTION`)
    const explicitAct = isExplicitActivityHeading(title);
    if (explicitAct) {
      // Nếu `## Glossary` ngắn (< 15 từ) không có định nghĩa -> coi như inline
      if (
        explicitAct.role === 'vocabulary' &&
        node.ownWords < 15 &&
        !node.bodyLines.some((l) => /:/.test(l))
      ) {
        pushToCurrentOrFront(formatInlineSubheadingLines(node));
        continue;
      }
      // Mid-book teaser "Before-reading Activity" (< 20w heading inside an existing activity) -> giữ làm tiểu mục
      if (
        /^before-?reading\s+activity$/i.test(title) &&
        current &&
        current.sectionRole === 'activity'
      ) {
        pushToCurrentOrFront(formatInlineSubheadingLines(node));
        continue;
      }

      seenMainContent = true;
      inFrontMatterLegend = false;
      if (current) mainSections.push(current);

      current = {
        title,
        altRawTitle: node.rawTitle,
        category: explicitAct.category,
        sectionRole: explicitAct.role,
        chapterKey: null,
        lines: [...node.bodyLines],
        isFrontMatter: false,
        isPrimaryLandmark: true,
      };
      continue;
    }

    // 7) Chuyển tiếp ngầm định sang khối Activities sau chương truyện (vd: `## Reading B1 Preliminary` -> `## 1 Complete the text about Chapter N...`)
    if (
      seenMainContent &&
      isSkillSubRubric(title) &&
      node.ownWords <= 10 &&
      i + 1 < nodes.length &&
      isNumberedExerciseOne(nodes[i + 1].cleanTitle)
    ) {
      const nextExTitle = nodes[i + 1].cleanTitle;
      const explicitChapNum = extractChapterNumberHint(nextExTitle);
      const nextExChapKey = explicitChapNum ? `chapter:${explicitChapNum}` : null;
      const shouldStartActivityBlock =
        !current ||
        current.sectionRole !== 'activity' ||
        (nextExChapKey !== null &&
          current.chapterKey !== null &&
          nextExChapKey !== current.chapterKey);

      if (shouldStartActivityBlock) {
        if (current) mainSections.push(current);
        const displayChapNum = explicitChapNum ?? lastStoryChapterNum;
        const blockTitle = displayChapNum
          ? `Activities — Chapter ${displayChapNum}`
          : 'Activities';
        current = {
          title: blockTitle,
          category: 'chapter_check',
          sectionRole: 'activity',
          chapterKey: nextExChapKey ?? (displayChapNum ? `chapter:${displayChapNum}` : null),
          lines: [...formatInlineSubheadingLines(node)],
          isFrontMatter: false,
          isPrimaryLandmark: true,
        };
        continue;
      }
    }

    // 8) Bài đọc mở rộng / Dossier dùng thẻ `#` (H1) ở thân/cuối sách (kèm các `##` mục con bên trong)
    // Cho phép tiêu đề Dossier dạng câu hỏi (vd: "# Robin Hood - Legend or Reality?") miễn không phải câu hỏi đánh số bài tập
    const looksLikeH1ExerciseQuestion =
      /^\d+[.):]?\s/.test(title) ||
      /^(?:complete|choose|decide|match|put|write|answer|read|tick|check|discuss)\b/i.test(
        title
      ) ||
      (/^(?:how|what|why|when|where|who|which|did|do|does|are|is|were|was|can|could|would)\b/i.test(
        title
      ) &&
        /[?]$/.test(title));
    if (
      (seenMainContent || (current !== null && !current.isFrontMatter)) &&
      node.isMarkdownHeading &&
      node.level === 1 &&
      !looksLikeH1ExerciseQuestion &&
      normalizeHeadingForCompare(title) !== normalizeHeadingForCompare(detectedBookTitle)
    ) {
      // Tính tổng số từ từ H1 này tới H1 hoặc Landmark tiếp theo
      let lookWords = node.ownWords;
      for (let j = i + 1; j < nodes.length; j += 1) {
        const sub = nodes[j];
        if (
          (sub.isMarkdownHeading && sub.level === 1) ||
          isStoryChapterHeading(sub.cleanTitle) ||
          isExplicitActivityHeading(sub.cleanTitle) ||
          isCatalogueHeading(sub.cleanTitle)
        ) {
          break;
        }
        lookWords += sub.ownWords;
      }
      if (lookWords >= 50) {
        seenMainContent = true;
        inFrontMatterLegend = false;
        if (current) mainSections.push(current);
        current = {
          title,
          altRawTitle: node.rawTitle,
          category: 'discussion',
          sectionRole: 'dossier',
          chapterKey: null,
          lines: [...node.bodyLines],
          isFrontMatter: false,
          isPrimaryLandmark: true,
        };
        continue;
      }
    }

    // 9) Từ khóa tách tùy chỉnh do giáo viên nhập thêm
    if (customHit) {
      seenMainContent = true;
      inFrontMatterLegend = false;
      if (current) mainSections.push(current);
      current = {
        title,
        altRawTitle: node.rawTitle,
        category: classifyHeadingCategory(title),
        sectionRole: 'story',
        lines: [...node.bodyLines],
        isFrontMatter: false,
        isPrimaryLandmark: true,
      };
      continue;
    }

    // 10) INLINE_SUBHEADING — giữ nguyên bên trong section hiện tại (tuyệt đối không cắt vụn!)
    if (!seenMainContent && !current) {
      frontMatterLines.push('', ...formatInlineSubheadingLines(node));
    } else if (!current) {
      current = {
        title: detectedBookTitle || options?.fallbackTitle?.trim() || 'Nội dung chính',
        category: 'chapter_check',
        sectionRole: 'story',
        lines: [...formatInlineSubheadingLines(node)],
        isFrontMatter: false,
        isPrimaryLandmark: false,
      };
    } else {
      current.lines.push('', ...formatInlineSubheadingLines(node));
    }
  }

  if (current) {
    mainSections.push(current);
  }

  // Tổng hợp đầu sách (cover / credits / icon legend / contents) thành TỐI ĐA 1 mục `Thông tin đầu sách` (>= 15 từ)
  const builtChunks: BuiltSectionChunk[] = [];
  const fmText = frontMatterLines.join('\n').trim();
  const fmWords = countMarkdownWords(fmText);
  if (groupFrontMatter && mainSections.length > 0) {
    if (fmWords >= 15) {
      builtChunks.push({
        title: 'Thông tin đầu sách',
        category: 'pre_reading',
        sectionRole: 'front_matter',
        lines: frontMatterLines,
        isFrontMatter: true,
        isPrimaryLandmark: false,
      });
    }
  } else if (!groupFrontMatter && fmWords >= 15) {
    builtChunks.push({
      title: 'Thông tin đầu sách',
      category: 'pre_reading',
      sectionRole: 'front_matter',
      lines: frontMatterLines,
      isFrontMatter: true,
      isPrimaryLandmark: false,
    });
  } else if (mainSections.length === 0 && fmText) {
    builtChunks.push({
      title: detectedBookTitle || options?.fallbackTitle?.trim() || 'Nội dung chính',
      category: 'chapter_check',
      sectionRole: 'story',
      lines: frontMatterLines,
      isFrontMatter: false,
      isPrimaryLandmark: false,
    });
  }

  builtChunks.push(...mainSections);

  const bmText = backMatterLines.join('\n').trim();
  if (bmText && countMarkdownWords(bmText) >= 15) {
    builtChunks.push({
      title: 'Thông tin cuối sách (Danh mục NXB)',
      category: 'pre_reading',
      sectionRole: 'back_matter',
      lines: backMatterLines,
      isFrontMatter: true,
      isPrimaryLandmark: false,
    });
  }

  const noLandmarks = mainSections.every((s) => !s.isPrimaryLandmark);
  return finalizeMinerUChapters(
    builtChunks,
    detectedBookTitle,
    options,
    autoMergeShortSections,
    shortThreshold,
    noLandmarks
  );
}

function finalizeMinerUChapters(
  rawChunks: BuiltSectionChunk[],
  detectedBookTitle: string,
  options: MinerUParseOptions | undefined,
  autoMergeShortSections: boolean,
  shortThreshold: number,
  noStandardLandmarksFound: boolean
): ParsedMinerUBookResult {
  // Pass 2A: Xóa dòng tiêu đề bị lặp ở đầu nội dung & bỏ chunk rỗng
  let normalizedChunks = rawChunks
    .map((chunk): BuiltSectionChunk | null => {
      const cleanedLines = stripDuplicateTitleLine(
        chunk.title,
        chunk.lines,
        chunk.altRawTitle
      );
      const bodyStr = cleanedLines.join('\n').trim();
      if (!bodyStr) return null;
      return {
        ...chunk,
        lines: cleanedLines,
      };
    })
    .filter((c): c is BuiltSectionChunk => c !== null);

  // Pass 2B: Tự động gộp các mảnh ngắn (< threshold từ) không phải mốc cấu trúc chính / front-matter
  const allowAutoExtract = options?.autoExtractActivities === true;
  if (autoMergeShortSections && normalizedChunks.length > 1) {
    const consolidated: BuiltSectionChunk[] = [];
    for (let idx = 0; idx < normalizedChunks.length; idx += 1) {
      const cur = normalizedChunks[idx];
      const bodyMd = cur.lines.join('\n').trim();
      const words = countMarkdownWords(bodyMd);
      const acts =
        allowAutoExtract && !shouldSuppressEmbeddedActivityExtraction(cur)
          ? extractEmbeddedActivities(bodyMd, detectedBookTitle)
          : [];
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
    const totalImageCount = (bodyMd.match(/!\[[^\]]*\]\([^)]+\)/g) ?? []).length;
    const category =
      chunk.category ?? classifyHeadingCategory(chunk.title, chunk.sectionRole);
    const activities =
      allowAutoExtract && !shouldSuppressEmbeddedActivityExtraction(chunk)
        ? extractEmbeddedActivities(bodyMd, detectedBookTitle || 'Book')
        : [];

    return {
      tempId: `mineru-ch-${idx + 1}-${nowStamp}`,
      title: chunk.title,
      category,
      sectionRole: chunk.sectionRole,
      content_markdown: bodyMd,
      word_count: wordCount,
      sort_order: idx + 1,
      imageRefs,
      totalImageCount,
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
    noStandardLandmarksFound,
  };
}

async function extractEmbeddedBase64ImageAssets(
  markdownText: string
): Promise<MinerUImageAsset[]> {
  const found = extractBase64ImagesFromMarkdown(markdownText);
  if (found.length === 0) return [];

  const seen = new Set<string>();
  const assets: MinerUImageAsset[] = [];

  for (let i = 0; i < found.length; i++) {
    const item = found[i];
    if (seen.has(item.dataUrl)) continue;
    seen.add(item.dataUrl);

    const mimeMatch = item.dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/i);
    const mimeType = mimeMatch?.[1]?.toLowerCase() ?? 'image/jpeg';
    const ext = mimeType.includes('png')
      ? 'png'
      : mimeType.includes('webp')
        ? 'webp'
        : 'jpg';
    const commaIdx = item.dataUrl.indexOf(',');
    const b64 = commaIdx >= 0 ? item.dataUrl.slice(commaIdx + 1) : '';
    let blob: Blob;
    try {
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) {
        arr[k] = bin.charCodeAt(k);
      }
      blob = new Blob([arr], { type: mimeType });
    } catch {
      continue;
    }

    const fileName = `embedded-${String(assets.length + 1).padStart(2, '0')}.${ext}`;
    const dims = await readImageDimensionsFromBlob(blob);
    const autoExcludedReason = detectLikelyJunkImage({
      fileName,
      width: dims.width,
      height: dims.height,
      sizeBytes: blob.size,
    });

    assets.push({
      id: `b64-img-${assets.length + 1}`,
      rawPath: item.dataUrl,
      normalizedPath: item.dataUrl,
      fileName,
      mimeType,
      sizeBytes: blob.size,
      width: dims.width,
      height: dims.height,
      blob,
      previewUrl: dims.previewUrl ?? item.dataUrl,
      excluded: Boolean(autoExcludedReason),
      autoExcludedReason,
      isBase64Embedded: true,
    });
  }

  return assets;
}

/**
 * Đọc đầu vào từ MinerU (.zip chứa `.md` + `images/` + tùy chọn file Answer Key, hoặc chọn file `.md` + ảnh / thư mục ảnh).
 */
export async function loadMinerUFiles(
  files: File[],
  onProgress?: (stage: string) => void
): Promise<{
  markdownText: string;
  answerKeyMarkdown?: string | null;
  answerKeyFileName?: string | null;
  allMarkdownFiles?: MinerUMarkdownFileEntry[];
  selectedPrimaryMdPath?: string | null;
  selectedAnswerKeyMdPath?: string | null;
  diagnostics?: MinerUZipDiagnostics;
  bookNameHint: string;
  images: MinerUImageAsset[];
  sourceKind: 'zip' | 'md_with_images' | 'md_only';
}> {
  if (!files || files.length === 0) {
    throw new Error('Không tìm thấy tệp nào được chọn.');
  }

  const zipFile = files.find((f) => /\.zip$/i.test(f.name));
  if (zipFile) {
    const MAX_HARD_ZIP_BYTES = 250 * 1024 * 1024;
    const SOFT_WARN_ZIP_BYTES = 120 * 1024 * 1024;
    if (zipFile.size > MAX_HARD_ZIP_BYTES) {
      throw new Error(
        `File ZIP quá lớn (${Math.round(zipFile.size / (1024 * 1024))}MB, giới hạn 250MB). Hãy giải nén ra máy và chọn trực tiếp file .md + thư mục images/.`
      );
    }

    onProgress?.('Đang đọc dữ liệu & giải nén file ZIP...');
    const buf = await zipFile.arrayBuffer();
    const { entries, corruptEntries } = await extractZipEntriesSafe(buf);

    onProgress?.('Đang quét file Markdown (.md) & hình ảnh...');
    const mdEntries = entries.filter((e) => /\.(md|markdown|txt)$/i.test(e.name));
    const pdfOrDocEntries = entries.filter((e) =>
      /\.(pdf|docx?|epub)$/i.test(e.name)
    );

    if (mdEntries.length === 0) {
      if (pdfOrDocEntries.length > 0) {
        const sampleNames = pdfOrDocEntries
          .slice(0, 3)
          .map((e) => e.name)
          .join(', ');
        throw new Error(
          `File ZIP này chỉ chứa tài liệu gốc (${sampleNames}) mà chưa có file Markdown (.md) xuất từ MinerU. Hãy chuyển PDF qua MinerU trước rồi tải gói ZIP kết quả lên.`
        );
      }
      throw new Error(
        `Không tìm thấy file .md nào bên trong file ZIP "${zipFile.name}" (${entries.length} tệp khác). Hãy kiểm tra lại gói xuất từ MinerU.`
      );
    }

    const answerKeyEntry =
      mdEntries.length >= 2
        ? mdEntries.find((e) => /(?:answer|key)/i.test(e.name) && !/^full\.md$/i.test(e.name)) ?? null
        : null;

    const storyCandidates = mdEntries.filter((e) => e !== answerKeyEntry);
    const primaryMd =
      storyCandidates.find((e) => /^full\.md$/i.test(e.name)) ??
      storyCandidates.toSorted((a, b) => b.bytes.length - a.bytes.length)[0];

    const allMarkdownFiles: MinerUMarkdownFileEntry[] = [...mdEntries]
      .sort((a, b) => {
        if (a.path === primaryMd.path) return -1;
        if (b.path === primaryMd.path) return 1;
        return b.bytes.length - a.bytes.length;
      })
      .map((e) => ({
        path: e.path,
        name: e.name,
        sizeBytes: e.bytes.length,
        content: e.getText(),
        isLikelyAnswerKey: /(?:answer|key)/i.test(e.name) && !/^full\.md$/i.test(e.name),
      }));

    const rawPrimaryText = primaryMd.getText();
    const trailingSplit = extractTrailingAnswerKeyFromMarkdown(rawPrimaryText);
    const finalMdText = trailingSplit.contentMarkdown;
    const answerKeyMarkdown =
      answerKeyEntry?.getText()?.trim() || trailingSplit.answerKeyMarkdown || null;
    const answerKeyFileName = answerKeyEntry
      ? answerKeyEntry.name
      : trailingSplit.answerKeyMarkdown
        ? 'Mục Answer Key cuối file .md'
        : null;

    const imageEntries = entries.filter((e) =>
      /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(e.name)
    );
    onProgress?.(
      imageEntries.length > 0
        ? `Đang kiểm tra ${imageEntries.length} ảnh minh họa...`
        : 'Đang phân tích cấu trúc sách...'
    );

    const skippedCorruptImages = corruptEntries.filter((p) =>
      /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(p)
    );
    const images: MinerUImageAsset[] = [];
    for (let idx = 0; idx < imageEntries.length; idx += 1) {
      const entry = imageEntries[idx];
      try {
        const mimeType = guessImageMime(entry.name);
        const blob = entry.toBlob(mimeType);
        if (blob.size === 0) {
          skippedCorruptImages.push(entry.path);
          continue;
        }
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
      } catch {
        skippedCorruptImages.push(entry.path);
      }
    }

    const embeddedB64Assets = await extractEmbeddedBase64ImageAssets(finalMdText);
    const allImages = [...images, ...embeddedB64Assets];

    const baseBookName = zipFile.name
      .replace(/\.zip$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim();

    const diagnostics: MinerUZipDiagnostics = {
      totalEntries: entries.length,
      mdFileCount: mdEntries.length,
      imageCount: images.length,
      skippedCorruptImages,
      pdfOrDocFilesFound: pdfOrDocEntries.map((e) => e.name),
      oversizedWarning:
        zipFile.size > SOFT_WARN_ZIP_BYTES
          ? `Gói ZIP dung lượng khá lớn (${Math.round(zipFile.size / (1024 * 1024))}MB) — quá trình nén ảnh WebP có thể mất vài giây.`
          : null,
    };

    return {
      markdownText: finalMdText,
      answerKeyMarkdown,
      answerKeyFileName,
      allMarkdownFiles,
      selectedPrimaryMdPath: primaryMd.path,
      selectedAnswerKeyMdPath: answerKeyEntry?.path ?? null,
      diagnostics,
      bookNameHint: baseBookName,
      images: allImages,
      sourceKind: 'zip',
    };
  }

  onProgress?.('Đang đọc file Markdown & hình ảnh...');

  const mdFile = files.find((f) => /\.(md|markdown|txt|json)$/i.test(f.name));
  if (!mdFile) {
    throw new Error('Vui lòng chọn file .zip MinerU hoặc ít nhất 1 file .md / .txt / .json.');
  }

  const rawMdText = await mdFile.text();
  const isJson = rawMdText.trim().startsWith('{') || rawMdText.trim().startsWith('[');
  const trailingSplit = isJson
    ? { contentMarkdown: rawMdText, answerKeyMarkdown: null }
    : extractTrailingAnswerKeyFromMarkdown(rawMdText);
  const mdText = trailingSplit.contentMarkdown;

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

  const embeddedB64Assets = isJson ? [] : await extractEmbeddedBase64ImageAssets(mdText);
  const allImages = [...images, ...embeddedB64Assets];

  const bookNameHint = mdFile.name
    .replace(/\.(md|markdown|txt|json)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  return {
    markdownText: mdText,
    answerKeyMarkdown: trailingSplit.answerKeyMarkdown,
    answerKeyFileName: trailingSplit.answerKeyMarkdown
      ? 'Mục Answer Key cuối file .md'
      : null,
    bookNameHint,
    images: allImages,
    sourceKind: allImages.length > 0 ? 'md_with_images' : 'md_only',
  };
}
