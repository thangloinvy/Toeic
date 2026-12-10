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
  const cleanUrl = String(nextUrl ?? '').trim();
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

/**
 * Chèn thêm 1 ảnh mới vào đầu hoặc cuối văn bản Markdown của chương.
 */
export function insertSectionMarkdownImage(
  markdown: string,
  url: string,
  alt = 'Minh họa chương truyện',
  position: 'top' | 'bottom' = 'bottom'
): string {
  const source = String(markdown ?? '').trim();
  const cleanUrl = String(url ?? '').trim();
  if (!cleanUrl) return source;

  const tag = `![${cleanAltForMarkdown(alt) || 'Minh họa chương truyện'}](${cleanUrl})`;
  if (!source) return tag;
  return position === 'top' ? `${tag}\n\n${source}` : `${source}\n\n${tag}`;
}
