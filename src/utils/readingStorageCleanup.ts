import type { StorySceneLayers } from '../types/reading';
import { extractSectionMarkdownImages } from './readingSectionImageEditor';

export const READING_MEDIA_BUCKET = 'reading-media';

const STORAGE_OBJECT_PREFIX_RE =
  /\/storage\/v1\/object\/(?:(?:public|sign|authenticated)\/)?reading-media\/([^?#\s"'<>]+)/i;

function collectStorySceneUrlsFromFields(
  storySceneUrl: string | null | undefined,
  layers: StorySceneLayers | null | undefined
): string[] {
  const out: string[] = [];
  const push = (raw: string | null | undefined) => {
    const clean = String(raw ?? '').trim();
    if (clean) out.push(clean);
  };
  push(storySceneUrl);
  if (layers && typeof layers === 'object') {
    push(layers.base_url);
    push(layers.midground_url);
    push(layers.clouds_url);
    push(layers.foreground_url);
    push(layers.light_url);
    if (layers.variants && typeof layers.variants === 'object') {
      for (const slotList of Object.values(layers.variants)) {
        if (!Array.isArray(slotList)) continue;
        for (const variant of slotList) {
          push(variant?.url);
        }
      }
    }
  }
  return out;
}

/**
 * Trích xuất đường dẫn object tương đối bên trong bucket `reading-media` từ một URL Supabase Storage.
 * Trả `null` với các URL bên ngoài (GitHub Release, data:image base64, link web khác) hoặc path không hợp lệ.
 */
export function extractReadingMediaPathFromUrl(
  rawUrl: string | null | undefined
): string | null {
  const input = String(rawUrl ?? '').trim();
  if (!input || /^data:/i.test(input)) return null;

  let candidate = '';
  const match = input.match(STORAGE_OBJECT_PREFIX_RE);
  if (match?.[1]) {
    candidate = match[1];
  } else if (!/^[a-z]+:\/\//i.test(input) && !input.startsWith('/')) {
    // Allow direct object path format like "bookId/123_fig.webp"
    if (input.startsWith(`${READING_MEDIA_BUCKET}/`)) {
      candidate = input.slice(READING_MEDIA_BUCKET.length + 1);
    }
  }

  if (!candidate) return null;

  const cleanSegments: string[] = [];
  for (const seg of candidate.replace(/^\/+|\/+$/g, '').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') return null;
    try {
      cleanSegments.push(decodeURIComponent(seg));
    } catch {
      cleanSegments.push(seg);
    }
  }

  return cleanSegments.length > 0 ? cleanSegments.join('/') : null;
}

/**
 * Thu thập toàn bộ URL ảnh xuất hiện trong ảnh bìa + StoryScene + nội dung Markdown của các chương.
 */
export function collectImageUrlsFromBookAndSections(
  coverUrl: string | null | undefined,
  markdowns: ReadonlyArray<string | null | undefined>,
  storySceneUrl?: string | null,
  storySceneLayers?: StorySceneLayers | null
): string[] {
  const urls = new Set<string>();
  const cleanCover = String(coverUrl ?? '').trim();
  if (cleanCover) urls.add(cleanCover);
  for (const sceneUrl of collectStorySceneUrlsFromFields(storySceneUrl, storySceneLayers)) {
    urls.add(sceneUrl);
  }

  for (const md of markdowns) {
    const source = String(md ?? '');
    if (!source.trim()) continue;
    for (const img of extractSectionMarkdownImages(source)) {
      if (img.url) urls.add(img.url);
    }
    // Fallback quét thêm các URL Supabase Storage reading-media nằm trong markup khác nếu có
    const fallbackRe =
      /https?:\/\/[^\s"'<>)]+\/storage\/v1\/object\/(?:(?:public|sign|authenticated)\/)?reading-media\/[^\s"'<>)]+/gi;
    let fm: RegExpExecArray | null;
    while ((fm = fallbackRe.exec(source)) !== null) {
      if (fm[0]) urls.add(fm[0]);
    }
  }

  return Array.from(urls);
}

/**
 * So sánh chéo danh sách ảnh ứng viên cần xóa với toàn bộ `cover_url`, `story_scene_url`,
 * `story_scene_layers` và `content_markdown` của các sách/chương HIỆN CÒN trong DB để
 * KHÔNG BAO GIỜ xóa nhầm ảnh đang được sách khác dùng chung.
 */
export function computeUnreferencedStoragePaths(
  candidateUrlsOrPaths: ReadonlyArray<string | null | undefined>,
  survivingBooks: ReadonlyArray<{
    cover_url?: string | null;
    story_scene_url?: string | null;
    story_scene_layers?: StorySceneLayers | null;
  }>,
  survivingSections: ReadonlyArray<{ content_markdown?: string | null }>
): string[] {
  const candidates = new Set<string>();
  for (const item of candidateUrlsOrPaths) {
    if (!item) continue;
    const directPath = extractReadingMediaPathFromUrl(item);
    if (directPath) {
      candidates.add(directPath);
    } else if (!/^[a-z]+:\/\//i.test(item.trim()) && !item.trim().startsWith('data:')) {
      // Already a raw bucket-relative object path (from storage.list)
      const normalized = item
        .trim()
        .replace(/^\/+|\/+$/g, '')
        .replace(/\/{2,}/g, '/');
      if (normalized && !normalized.includes('..')) {
        candidates.add(normalized);
      }
    }
  }

  if (candidates.size === 0) return [];

  const activePaths = new Set<string>();
  for (const book of survivingBooks) {
    const p = extractReadingMediaPathFromUrl(book.cover_url);
    if (p) activePaths.add(p);
    for (const sceneUrl of collectStorySceneUrlsFromFields(
      book.story_scene_url,
      book.story_scene_layers
    )) {
      const sp = extractReadingMediaPathFromUrl(sceneUrl);
      if (sp) activePaths.add(sp);
    }
  }
  for (const sec of survivingSections) {
    const urls = collectImageUrlsFromBookAndSections(null, [sec.content_markdown]);
    for (const u of urls) {
      const p = extractReadingMediaPathFromUrl(u);
      if (p) activePaths.add(p);
    }
  }

  return Array.from(candidates)
    .filter((p) => !activePaths.has(p))
    .sort();
}
