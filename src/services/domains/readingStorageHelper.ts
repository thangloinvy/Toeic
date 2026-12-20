import type { StorySceneLayers } from '../../types/reading';
import {
  READING_MEDIA_BUCKET,
  collectImageUrlsFromBookAndSections,
  computeUnreferencedStoragePaths,
  extractReadingMediaPathFromUrl,
} from '../../utils/readingStorageCleanup';
import { getSupabaseClient } from '../supabaseClient';
import { useLiveSupabase } from './sharedRpcHelpers';

export interface ReadingStorageObjectInfo {
  path: string;
  sizeBytes: number;
  createdAt: string | null;
}

export interface ReadingStorageScanResult {
  totalFiles: number;
  totalBytes: number;
  activeFiles: number;
  orphanFiles: ReadingStorageObjectInfo[];
  orphanBytes: number;
}

export interface ReadingStorageCleanupResult {
  deletedCount: number;
  deletedBytes: number;
  failedCount: number;
}

/**
 * Thu thập mọi URL ảnh hiện thuộc một cuốn sách trước khi xóa bản ghi sách trong Postgres.
 */
export async function collectBookMediaUrlsHelper(bookId: string): Promise<string[]> {
  if (!useLiveSupabase()) return [];
  const sb = getSupabaseClient();
  if (!sb) return [];

  try {
    const bookRes = await sb
      .from('reading_books')
      .select('cover_url, story_scene_url, story_scene_layers')
      .eq('id', bookId)
      .maybeSingle();
    const bookRow = bookRes.error
      ? (await sb.from('reading_books').select('cover_url').eq('id', bookId).maybeSingle()).data
      : bookRes.data;
    const { data: secRows } = await sb
      .from('reading_sections')
      .select('content_markdown')
      .eq('book_id', bookId);

    const typedBook = bookRow as {
      cover_url?: string | null;
      story_scene_url?: string | null;
      story_scene_layers?: StorySceneLayers | null;
    } | null;

    return collectImageUrlsFromBookAndSections(
      typedBook?.cover_url,
      ((secRows ?? []) as Array<{ content_markdown?: string | null }>).map(
        (r) => r.content_markdown
      ),
      typedBook?.story_scene_url,
      typedBook?.story_scene_layers
    );
  } catch {
    return [];
  }
}

/**
 * Thu thập URL ảnh từ một danh sách section trước khi xóa khỏi Postgres.
 */
export async function collectSectionsMediaUrlsHelper(
  sectionIds: ReadonlyArray<string>
): Promise<string[]> {
  if (!useLiveSupabase() || sectionIds.length === 0) return [];
  const sb = getSupabaseClient();
  if (!sb) return [];

  try {
    const { data: secRows } = await sb
      .from('reading_sections')
      .select('content_markdown')
      .in('id', [...sectionIds]);

    return collectImageUrlsFromBookAndSections(
      null,
      ((secRows ?? []) as Array<{ content_markdown?: string | null }>).map(
        (r) => r.content_markdown
      )
    );
  } catch {
    return [];
  }
}

/**
 * Thu thập URL ảnh từ toàn bộ các chương của một sách trước khi xóa hết chương / ghi đè.
 */
export async function collectAllBookSectionMediaUrlsHelper(
  bookId: string
): Promise<string[]> {
  if (!useLiveSupabase()) return [];
  const sb = getSupabaseClient();
  if (!sb) return [];

  try {
    const { data: secRows } = await sb
      .from('reading_sections')
      .select('content_markdown')
      .eq('book_id', bookId);

    return collectImageUrlsFromBookAndSections(
      null,
      ((secRows ?? []) as Array<{ content_markdown?: string | null }>).map(
        (r) => r.content_markdown
      )
    );
  } catch {
    return [];
  }
}

/**
 * Kiểm tra xem ảnh bìa cũ trên `reading-media` có bị thay thế hoặc xóa khỏi sách hay không.
 */
export async function collectReplacedBookCoverUrlHelper(
  bookId: string,
  nextCoverUrl: string | null | undefined
): Promise<string[]> {
  if (!useLiveSupabase()) return [];
  const sb = getSupabaseClient();
  if (!sb) return [];

  try {
    const { data } = await sb
      .from('reading_books')
      .select('cover_url')
      .eq('id', bookId)
      .maybeSingle();
    const prevCover = (data as { cover_url?: string | null } | null)?.cover_url ?? null;
    const prevPath = extractReadingMediaPathFromUrl(prevCover);
    if (!prevPath) return [];
    const nextPath = extractReadingMediaPathFromUrl(nextCoverUrl);
    return prevPath !== nextPath && prevCover ? [prevCover] : [];
  } catch {
    return [];
  }
}

/**
 * So sánh Markdown cũ và mới của 1 chương để tìm các ảnh `reading-media` vừa bị xóa hoặc thay đổi.
 */
export async function collectRemovedSectionMediaUrlsHelper(
  sectionId: string,
  nextContentMarkdown: string | null | undefined
): Promise<string[]> {
  if (!useLiveSupabase()) return [];
  const sb = getSupabaseClient();
  if (!sb) return [];

  try {
    const { data } = await sb
      .from('reading_sections')
      .select('content_markdown')
      .eq('id', sectionId)
      .maybeSingle();
    const prevMd =
      (data as { content_markdown?: string | null } | null)?.content_markdown ?? null;
    if (!prevMd) return [];
    const prevUrls = collectImageUrlsFromBookAndSections(null, [prevMd]);
    const nextPaths = new Set(
      collectImageUrlsFromBookAndSections(null, [nextContentMarkdown ?? ''])
        .map((u) => extractReadingMediaPathFromUrl(u))
        .filter((p): p is string => Boolean(p))
    );
    return prevUrls.filter((u) => {
      const p = extractReadingMediaPathFromUrl(u);
      return Boolean(p && !nextPaths.has(p));
    });
  } catch {
    return [];
  }
}

async function fetchSurvivingReadingReferences(sb: NonNullable<ReturnType<typeof getSupabaseClient>>) {
  const [booksExtendedRes, { data: sections, error: sErr }] =
    await Promise.all([
      sb.from('reading_books').select('cover_url, story_scene_url, story_scene_layers'),
      sb.from('reading_sections').select('content_markdown'),
    ]);
  let books = booksExtendedRes.data;
  if (booksExtendedRes.error) {
    if (/story_scene_url|story_scene_layers/i.test(booksExtendedRes.error.message)) {
      const fallback = await sb.from('reading_books').select('cover_url');
      if (fallback.error) throw new Error(fallback.error.message);
      books = fallback.data as typeof books;
    } else {
      throw new Error(booksExtendedRes.error.message);
    }
  }
  if (sErr) throw new Error(sErr.message);
  return {
    books: (books ?? []) as Array<{
      cover_url?: string | null;
      story_scene_url?: string | null;
      story_scene_layers?: StorySceneLayers | null;
    }>,
    sections: (sections ?? []) as Array<{ content_markdown?: string | null }>,
  };
}

/**
 * Xóa các file trên bucket `reading-media` CHỈ KHI chúng không còn được bất kỳ sách/chương nào tham chiếu.
 * An toàn non-blocking: không làm lỗi luồng lưu DB nếu Storage gặp trục trặc mạng tạm thời.
 */
export async function deleteUnreferencedReadingMediaUrlsHelper(
  candidateUrlsOrPaths: ReadonlyArray<string | null | undefined>
): Promise<{ deletedPaths: string[]; failedCount: number }> {
  const rawStoragePaths = Array.from(
    new Set(
      candidateUrlsOrPaths
        .map((u) => extractReadingMediaPathFromUrl(u))
        .filter((p): p is string => Boolean(p))
    )
  );
  if (rawStoragePaths.length === 0) {
    return { deletedPaths: [], failedCount: 0 };
  }

  if (!useLiveSupabase()) {
    return { deletedPaths: rawStoragePaths, failedCount: 0 };
  }
  const sb = getSupabaseClient();
  if (!sb) return { deletedPaths: [], failedCount: 0 };

  try {
    const refs = await fetchSurvivingReadingReferences(sb);
    const safeToDelete = computeUnreferencedStoragePaths(
      rawStoragePaths,
      refs.books,
      refs.sections
    );
    if (safeToDelete.length === 0) {
      return { deletedPaths: [], failedCount: 0 };
    }

    const deletedPaths: string[] = [];
    let failedCount = 0;
    for (let i = 0; i < safeToDelete.length; i += 100) {
      const chunk = safeToDelete.slice(i, i + 100);
      const { error } = await sb.storage.from(READING_MEDIA_BUCKET).remove(chunk);
      if (error) {
        failedCount += chunk.length;
      } else {
        deletedPaths.push(...chunk);
      }
    }
    return { deletedPaths, failedCount };
  } catch {
    return { deletedPaths: [], failedCount: rawStoragePaths.length };
  }
}

async function listAllObjectsInBucketRecursive(
  sb: NonNullable<ReturnType<typeof getSupabaseClient>>,
  prefix = '',
  depth = 0
): Promise<ReadingStorageObjectInfo[]> {
  if (depth > 4) return [];
  const results: ReadingStorageObjectInfo[] = [];
  let offset = 0;
  const limit = 1000;

  while (true) {
    const { data, error } = await sb.storage
      .from(READING_MEDIA_BUCKET)
      .list(prefix, { limit, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) {
      throw new Error(error.message);
    }
    const items = data ?? [];
    for (const item of items) {
      if (!item.name || item.name === '.emptyFolderPlaceholder') continue;
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) {
        const sub = await listAllObjectsInBucketRecursive(sb, fullPath, depth + 1);
        results.push(...sub);
      } else {
        const sizeVal = Number(
          (item.metadata as Record<string, unknown> | null)?.size ?? 0
        );
        results.push({
          path: fullPath,
          sizeBytes: Number.isFinite(sizeVal) ? sizeVal : 0,
          createdAt: item.created_at ?? null,
        });
      }
    }
    if (items.length < limit) break;
    offset += limit;
  }

  return results;
}

/**
 * Quét toàn bộ bucket `reading-media` để tìm ảnh mồ côi từ các sách/chương đã xóa trước đây.
 */
export async function scanOrphanReadingMediaHelper(): Promise<ReadingStorageScanResult> {
  if (!useLiveSupabase()) {
    return {
      totalFiles: 0,
      totalBytes: 0,
      activeFiles: 0,
      orphanFiles: [],
      orphanBytes: 0,
    };
  }
  const sb = getSupabaseClient();
  if (!sb) {
    return {
      totalFiles: 0,
      totalBytes: 0,
      activeFiles: 0,
      orphanFiles: [],
      orphanBytes: 0,
    };
  }

  const sessionRes = await sb.auth.getSession().catch(() => null);
  const teacherId = sessionRes?.data?.session?.user?.id?.trim() || '';
  if (!teacherId) {
    return {
      totalFiles: 0,
      totalBytes: 0,
      activeFiles: 0,
      orphanFiles: [],
      orphanBytes: 0,
    };
  }

  const [allObjects, refs] = await Promise.all([
    listAllObjectsInBucketRecursive(sb, teacherId),
    fetchSurvivingReadingReferences(sb),
  ]);

  const orphanPathSet = new Set(
    computeUnreferencedStoragePaths(
      allObjects.map((o) => o.path),
      refs.books,
      refs.sections
    )
  );

  const orphanFiles = allObjects.filter((o) => orphanPathSet.has(o.path));
  const totalBytes = allObjects.reduce((s, o) => s + o.sizeBytes, 0);
  const orphanBytes = orphanFiles.reduce((s, o) => s + o.sizeBytes, 0);

  return {
    totalFiles: allObjects.length,
    totalBytes,
    activeFiles: Math.max(0, allObjects.length - orphanFiles.length),
    orphanFiles,
    orphanBytes,
  };
}

/**
 * Xóa danh sách đường dẫn ảnh mồ côi khỏi Supabase Storage `reading-media`
 * (tự động kiểm tra chéo lại lần cuối trước khi xóa để an toàn 100%).
 */
export async function cleanupOrphanReadingMediaHelper(
  orphanItems: ReadonlyArray<ReadingStorageObjectInfo>
): Promise<ReadingStorageCleanupResult> {
  if (orphanItems.length === 0) {
    return { deletedCount: 0, deletedBytes: 0, failedCount: 0 };
  }
  if (!useLiveSupabase()) {
    return {
      deletedCount: orphanItems.length,
      deletedBytes: orphanItems.reduce((s, o) => s + o.sizeBytes, 0),
      failedCount: 0,
    };
  }
  const sb = getSupabaseClient();
  if (!sb) {
    throw new Error('Không tìm thấy kết nối Supabase.');
  }

  const sessionRes = await sb.auth.getSession().catch(() => null);
  const teacherId = sessionRes?.data?.session?.user?.id?.trim() || '';
  if (!teacherId) {
    throw new Error('Vui lòng đăng nhập tài khoản Giáo viên để dọn dẹp ảnh.');
  }
  const ownedPrefix = `${teacherId}/`;
  const ownedOrphans = orphanItems.filter((o) => o.path.startsWith(ownedPrefix));
  if (ownedOrphans.length === 0) {
    return { deletedCount: 0, deletedBytes: 0, failedCount: 0 };
  }

  const refs = await fetchSurvivingReadingReferences(sb);
  const safeSet = new Set(
    computeUnreferencedStoragePaths(
      ownedOrphans.map((o) => o.path),
      refs.books,
      refs.sections
    )
  );
  const safeItems = ownedOrphans.filter((o) => safeSet.has(o.path));
  if (safeItems.length === 0) {
    return { deletedCount: 0, deletedBytes: 0, failedCount: 0 };
  }

  let deletedCount = 0;
  let deletedBytes = 0;
  let failedCount = 0;

  for (let i = 0; i < safeItems.length; i += 100) {
    const chunk = safeItems.slice(i, i + 100);
    const { error } = await sb.storage
      .from(READING_MEDIA_BUCKET)
      .remove(chunk.map((c) => c.path));
    if (error) {
      failedCount += chunk.length;
    } else {
      deletedCount += chunk.length;
      deletedBytes += chunk.reduce((s, c) => s + c.sizeBytes, 0);
    }
  }

  return { deletedCount, deletedBytes, failedCount };
}
