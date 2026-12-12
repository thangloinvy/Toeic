export interface SectionMarkdownImage {
  index: number;
  rawMatch: string;
  syntax: 'markdown' | 'html';
  alt: string;
  url: string;
  startOffset: number;
  endOffset: number;
}

const MARKDOWN_OR_HTML_IMAGE_RE =
  /!\[([^\]]*)\]\(\s*<?([^\s)>"]+)>?(?:\s+"[^"]*")?\s*\)|<img\b[^>]*>/gi;

function cleanAltForMarkdown(raw: string): string {
  return String(raw ?? '')
    .replace(/[\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Chuẩn hóa link ảnh dán trực tiếp từ GitHub / Web sang định dạng render được trong `<img>`:
 * - `https://github.com/owner/repo/blob/main/img/1.png?raw=true` -> `https://raw.githubusercontent.com/owner/repo/main/img/1.png`
 * - `https://github.com/owner/repo/raw/main/img/1.png` -> `https://raw.githubusercontent.com/owner/repo/main/img/1.png`
 * - Tự động mã hóa khoảng trắng thành `%20`
 */
export function normalizeReadingImageUrl(rawUrl: string): string {
  const val = String(rawUrl ?? '').trim().replace(/^<|>$/g, '');
  if (!val) return '';

  const ghMatch = val.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/([^?#]+)/i
  );
  if (ghMatch) {
    return `https://raw.githubusercontent.com/${ghMatch[1]}/${ghMatch[2]}/${ghMatch[3].replace(/ /g, '%20')}`;
  }

  return val.replace(/ /g, '%20');
}

/**
 * Quét danh sách toàn bộ ảnh đang nhúng trong `content_markdown` của một chương
 * (hỗ trợ cả Markdown `![alt](url)` lẫn HTML `<img src="url" alt="...">`) theo đúng thứ tự xuất hiện.
 */
export function extractSectionMarkdownImages(
  markdown: string
): SectionMarkdownImage[] {
  const source = String(markdown ?? '');
  if (!source) return [];

  const results: SectionMarkdownImage[] = [];
  MARKDOWN_OR_HTML_IMAGE_RE.lastIndex = 0;

  let m: RegExpExecArray | null;
  while ((m = MARKDOWN_OR_HTML_IMAGE_RE.exec(source)) !== null) {
    const rawMatch = m[0];
    const startOffset = m.index;
    const endOffset = m.index + rawMatch.length;

    if (rawMatch.startsWith('![')) {
      const url = String(m[2] ?? '').trim();
      if (!url) continue;
      results.push({
        index: results.length,
        rawMatch,
        syntax: 'markdown',
        alt: String(m[1] ?? '').trim(),
        url,
        startOffset,
        endOffset,
      });
    } else {
      const srcMatch = rawMatch.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
      const url = srcMatch?.[1]?.trim() ?? '';
      if (!url) continue;
      const altMatch = rawMatch.match(/\balt\s*=\s*["']([^"']*)["']/i);
      results.push({
        index: results.length,
        rawMatch,
        syntax: 'html',
        alt: altMatch?.[1]?.trim() ?? '',
        url,
        startOffset,
        endOffset,
      });
    }
  }

  return results;
}

/**
 * Thay thế đúng ảnh ở vị trí `targetIndex` trong Markdown bằng URL & chú thích (alt) mới.
 */
export function replaceSectionMarkdownImage(
  markdown: string,
  targetIndex: number,
  nextUrl: string,
  nextAlt?: string
): string {
  const source = String(markdown ?? '');
  const cleanUrl = normalizeReadingImageUrl(nextUrl);
  if (!cleanUrl) return source;

  const images = extractSectionMarkdownImages(source);
  const target = images[targetIndex];
  if (!target) return source;

  const resolvedAlt = cleanAltForMarkdown(
    nextAlt !== undefined ? nextAlt : target.alt || 'Minh họa chương truyện'
  );
  const replacement = `![${resolvedAlt}](${cleanUrl})`;
  return (
    source.slice(0, target.startOffset) +
    replacement +
    source.slice(target.endOffset)
  );
}

/**
 * Xóa đúng ảnh ở vị trí `targetIndex` trong Markdown và gom gọn dòng trống thừa.
 */
export function removeSectionMarkdownImage(
  markdown: string,
  targetIndex: number
): string {
  const source = String(markdown ?? '');
  const images = extractSectionMarkdownImages(source);
  const target = images[targetIndex];
  if (!target) return source;

  const combined =
    source.slice(0, target.startOffset) + source.slice(target.endOffset);
  return combined.replace(/\n{3,}/g, '\n\n').trim();
}

export interface InsertSectionImageAnchor {
  blockIndex: number;
  preview: string;
  endOffset: number;
}

export type InsertSectionImagePosition =
  | 'top'
  | 'bottom'
  | { afterBlockIndex: number }
  | { cursorOffset: number };

/**
 * Liệt kê từng khối văn bản / đoạn (ngăn bởi dòng trống) trong Markdown để giáo viên
 * chọn chèn ảnh ngay sau bất kỳ đoạn nào ở giữa bài đọc.
 */
export function listSectionMarkdownInsertAnchors(
  markdown: string
): InsertSectionImageAnchor[] {
  const source = String(markdown ?? '').replace(/\r\n/g, '\n');
  if (!source.trim()) return [];

  const anchors: InsertSectionImageAnchor[] = [];
  const sepRe = /\n[ \t]*\n+/g;
  let lastStart = 0;
  let match: RegExpExecArray | null;

  const pushSegment = (start: number, end: number) => {
    const chunk = source.slice(start, end);
    const trimmed = chunk.trim();
    if (!trimmed) return;
    const isOnlyImage = /^!\[[^\]]*\]\([^)]+\)$|^<img\b[^>]*>$/i.test(trimmed);
    const cleanPreview = (
      isOnlyImage
        ? `[Ảnh: ${trimmed.match(/!\[([^\]]*)\]/)?.[1] || 'Minh họa'}]`
        : trimmed
            .replace(/^#{1,4}\s+/, '')
            .replace(/\*\*|__/g, '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
    ).slice(0, 48);
    anchors.push({
      blockIndex: anchors.length,
      preview: cleanPreview || `Đoạn ${anchors.length + 1}`,
      endOffset: end,
    });
  };

  while ((match = sepRe.exec(source)) !== null) {
    pushSegment(lastStart, match.index);
    lastStart = match.index + match[0].length;
  }
  pushSegment(lastStart, source.length);

  return anchors;
}

/**
 * Chèn thêm 1 ảnh mới vào đầu, cuối, sau đoạn chỉ định, hoặc ngay tại vị trí con trỏ
 * trong văn bản Markdown của chương / Reading Box.
 */
export function insertSectionMarkdownImage(
  markdown: string,
  url: string,
  alt = 'Minh họa chương truyện',
  position: InsertSectionImagePosition = 'bottom'
): string {
  const normalizedSource = String(markdown ?? '').replace(/\r\n/g, '\n');
  const trimmedSource = normalizedSource.trim();
  const cleanUrl = normalizeReadingImageUrl(url);
  if (!cleanUrl) return trimmedSource;

  const tag = `![${cleanAltForMarkdown(alt) || 'Minh họa chương truyện'}](${cleanUrl})`;
  if (!trimmedSource) return tag;

  if (position === 'top') {
    return `${tag}\n\n${trimmedSource}`;
  }
  if (position === 'bottom') {
    return `${trimmedSource}\n\n${tag}`;
  }

  let insertAt = normalizedSource.length;
  if ('afterBlockIndex' in position) {
    const anchors = listSectionMarkdownInsertAnchors(normalizedSource);
    const target = anchors[position.afterBlockIndex];
    if (!target) {
      return `${trimmedSource}\n\n${tag}`;
    }
    insertAt = target.endOffset;
  } else if ('cursorOffset' in position) {
    const safeOffset = Math.max(
      0,
      Math.min(normalizedSource.length, Math.round(position.cursorOffset || 0))
    );
    insertAt = safeOffset;
  }

  const before = normalizedSource.slice(0, insertAt).replace(/[ \t]+$/g, '').replace(/\n+$/, '');
  const after = normalizedSource.slice(insertAt).replace(/^[ \t]+/g, '').replace(/^\n+/, '');
  if (!before) return `${tag}\n\n${after}`;
  if (!after) return `${before}\n\n${tag}`;
  return `${before}\n\n${tag}\n\n${after}`.replace(/\n{3,}/g, '\n\n').trim();
}
