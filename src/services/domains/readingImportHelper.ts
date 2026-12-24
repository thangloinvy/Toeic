import type { WorksheetTarget } from '../../utils/classWorksheet';
import { ReadingBookRecord, ReadingSectionRecord } from '../../types';
import { ParsedReadingBookDraft } from '../../utils/readingBulkParser';
import { getSupabaseClient } from '../supabaseClient';
import {
  collectAllBookSectionMediaUrlsHelper,
  collectSectionsMediaUrlsHelper,
  deleteUnreferencedReadingMediaUrlsHelper,
} from './readingStorageHelper';
import { loadDemoStore, useLiveSupabase } from './sharedRpcHelpers';

/**
 * Helper tách biệt khỏi readingDomain.ts để giữ domain module gọn nhẹ (< 900 dòng)
 * cho các luồng seed sách mẫu, upload ảnh minh họa WebP và bulk import/replace chương.
 */

export async function seedEllisIslandBookHelper(teacherId: string): Promise<{
  book: ReadingBookRecord;
  alreadyExisted: boolean;
}> {
  if (!useLiveSupabase()) {
    const { demoSeedEllisIslandBook, loadDemoSnapshot } = await loadDemoStore();
    const snapBefore = loadDemoSnapshot();
    const existed = (snapBefore.readingBooks ?? []).find(
      (b) => b.title.trim().toLowerCase() === 'ellis island'
    );
    if (existed) return { book: existed, alreadyExisted: true };
    const book = demoSeedEllisIslandBook();
    return { book, alreadyExisted: false };
  }

  const sb = getSupabaseClient()!;
  const { data: existingRows, error: checkErr } = await sb
    .from('reading_books')
    .select('*')
    .ilike('title', 'Ellis Island')
    .limit(1);

  if (checkErr) {
    throw new Error(
      `Không thể kiểm tra bảng reading_books (${checkErr.message}). Hãy chạy file supabase/schema.sql trong SQL Editor trước.`
    );
  }

  if (existingRows && existingRows.length > 0) {
    return {
      book: existingRows[0] as ReadingBookRecord,
      alreadyExisted: true,
    };
  }

  const { buildEllisIslandSeedBundle } = await import('../../data/ellisIslandSeed');
  const seed = buildEllisIslandSeedBundle();
  const { data: insertedBook, error: bErr } = await sb
    .from('reading_books')
    .insert({
      teacher_id: teacherId,
      title: seed.book.title,
      level: seed.book.level,
      description: seed.book.description,
      cover_url: seed.book.cover_url,
      status: 'published',
      show_answers_after_submit: true,
      assigned_student_ids: [],
    })
    .select()
    .single();

  if (bErr || !insertedBook) {
    throw new Error(bErr?.message || 'Không thể tạo sách Ellis Island.');
  }

  const sectionIdMap = new Map<string, string>();
  for (const sec of seed.sections) {
    const { data: secRow, error: sErr } = await sb
      .from('reading_sections')
      .insert({
        book_id: insertedBook.id,
        category: sec.category,
        title: sec.title,
        sort_order: sec.sort_order,
        is_unlocked: sec.is_unlocked,
      })
      .select()
      .single();
    if (sErr || !secRow) {
      throw new Error(sErr?.message || `Lỗi tạo mục ${sec.title}.`);
    }
    sectionIdMap.set(sec.id, secRow.id as string);
  }

  const activityInserts = seed.activities.map((act) => ({
    section_id: sectionIdMap.get(act.section_id)!,
    sort_order: act.sort_order,
    title: act.title ?? null,
    instruction: act.instruction,
    activity_type: act.activity_type,
    grading_mode: act.grading_mode,
    payload: act.payload,
    answer_key: act.answer_key,
  }));

  const { error: aErr } = await sb.from('reading_activities').insert(activityInserts);
  if (aErr) throw new Error(aErr.message);

  return {
    book: insertedBook as ReadingBookRecord,
    alreadyExisted: false,
  };
}

export interface UploadReadingMediaOptions {
  /** Throw on Live Supabase upload failure instead of falling back to Base64 data URL. */
  strict?: boolean;
  /** Storage Cache-Control max-age seconds (filenames carry Date.now() timestamps). */
  cacheControl?: string;
}

export async function uploadReadingMediaImageHelper(
  bookKey: string,
  fileName: string,
  webpBlob: Blob,
  fallbackDataUrl: string,
  options?: UploadReadingMediaOptions
): Promise<string> {
  if (!useLiveSupabase()) {
    return fallbackDataUrl;
  }
  const sb = getSupabaseClient();
  if (!sb) {
    if (options?.strict) {
      throw new Error('Không tìm thấy kết nối Supabase Storage để tải ảnh lên.');
    }
    return fallbackDataUrl;
  }

  const safeBookKey = bookKey.replace(/[^a-zA-Z0-9_-]/g, '') || 'reading';
  const safeFileName =
    fileName
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 48) || 'img';
  const sessionRes = await sb.auth.getSession().catch(() => null);
  const teacherId = sessionRes?.data?.session?.user?.id?.trim() || '';
  const teacherPrefix = teacherId ? `${teacherId}/` : '';
  const path = `${teacherPrefix}${safeBookKey}/${Date.now()}_${safeFileName}.webp`;

  try {
    const { error } = await sb.storage
      .from('reading-media')
      .upload(path, webpBlob, {
        contentType: webpBlob.type || 'image/webp',
        cacheControl: options?.cacheControl ?? '31536000',
        upsert: true,
      });
    if (error) {
      if (options?.strict) {
        throw new Error(`Tải ảnh lên Supabase Storage thất bại: ${error.message}`);
      }
      return fallbackDataUrl;
    }
    const { data } = sb.storage.from('reading-media').getPublicUrl(path);
    if (!data?.publicUrl) {
      if (options?.strict) {
        throw new Error('Không lấy được đường dẫn ảnh công khai từ Supabase Storage.');
      }
      return fallbackDataUrl;
    }
    return data.publicUrl;
  } catch (err) {
    if (options?.strict) {
      throw err instanceof Error ? err : new Error('Tải ảnh lên Supabase Storage thất bại.');
    }
    return fallbackDataUrl;
  }
}

export async function importReadingBookBulkHelper(
  teacherId: string,
  draft: ParsedReadingBookDraft,
  targetBookId?: string | null,
  options?: {
    mergeMode?: 'append' | 'replace';
    worksheet?: WorksheetTarget;
    contentKind?: 'reading_book' | 'worksheet';
  }
): Promise<{
  book: ReadingBookRecord;
  sectionsAdded: number;
  activitiesAdded: number;
  firstSectionId: string | null;
}> {
  if (!useLiveSupabase()) {
    const { demoImportReadingBookBulk } = await loadDemoStore();
    return demoImportReadingBookBulk(draft, targetBookId, options);
  }

  const sb = getSupabaseClient()!;
  let createdNewBookId: string | null = null;
  let book: ReadingBookRecord;
  let baseSortOrder = 0;
  let replacedSectionUrls: string[] = [];

  if (targetBookId) {
    const { data: existingBook, error: bErr } = await sb
      .from('reading_books')
      .select('*')
      .eq('id', targetBookId)
      .single();
    if (bErr || !existingBook) {
      throw new Error(bErr?.message || 'Không tìm thấy sách đích để nối thêm chương.');
    }
    book = existingBook as ReadingBookRecord;

    if (options?.mergeMode === 'replace') {
      const { count: subCount, error: cntErr } = await sb
        .from('reading_submissions')
        .select('id', { count: 'exact', head: true })
        .eq('book_id', book.id);
      if (cntErr) throw new Error(cntErr.message);
      if ((subCount ?? 0) > 0) {
        throw new Error(
          `BẢO VỆ DỮ LIỆU: Sách "${book.title}" đang có ${subCount} bài làm của học sinh nên hệ thống từ chối ghi đè toàn bộ. Hãy chọn "Tạo đầu sách mới" hoặc "Thêm nối tiếp".`
        );
      }
      replacedSectionUrls = await collectAllBookSectionMediaUrlsHelper(book.id);
      const { error: delErr } = await sb
        .from('reading_sections')
        .delete()
        .eq('book_id', book.id);
      if (delErr) throw new Error(delErr.message);
      baseSortOrder = 0;
    } else {
      const { data: existingSecs, error: sErr } = await sb
        .from('reading_sections')
        .select('sort_order')
        .eq('book_id', book.id);
      if (sErr) throw new Error(sErr.message);
      baseSortOrder = ((existingSecs ?? []) as Array<{ sort_order: number }>).reduce(
        (max, s) => Math.max(max, s.sort_order ?? 0),
        0
      );
    }
  } else {
    const isWorksheetDraft = options?.contentKind === 'worksheet' || Boolean(options?.worksheet);
    const defaultTitle = isWorksheetDraft ? 'Phiếu bài tập mới' : 'Sách Đọc mở rộng mới';
    const baseInsert = {
      teacher_id: teacherId,
      title: draft.title.trim() || defaultTitle,
      level: draft.level.trim() || (isWorksheetDraft ? '' : 'Graded Reader • A2 / B1') || null,
      description: draft.description.trim() || null,
      cover_url: draft.cover_url?.trim() || null,
      status: 'draft' as const,
      show_answers_after_submit: true,
      ...(options?.worksheet ? { worksheet_class_id: options.worksheet.classId } : {}),
      assigned_student_ids: options?.worksheet?.studentIds ?? [],
    };
    const extendedInsert = {
      ...baseInsert,
      content_kind: options?.contentKind ?? (options?.worksheet ? 'worksheet' : 'reading_book'),
    };
    let { data: insertedBook, error: insErr } = await sb
      .from('reading_books')
      .insert(extendedInsert)
      .select()
      .single();
    if (insErr && /content_kind/i.test(insErr.message)) {
      const retry = await sb.from('reading_books').insert(baseInsert).select().single();
      insertedBook = retry.data;
      insErr = retry.error;
    }
    if (insErr || !insertedBook) {
      throw new Error(insErr?.message || 'Không thể tạo bản ghi mới.');
    }
    book = insertedBook as ReadingBookRecord;
    createdNewBookId = book.id;
  }

  try {
    const baseSectionRows = draft.sections.map((sec, idx) => ({
      book_id: book.id,
      category: sec.category,
      title: sec.title.trim() || `Section ${baseSortOrder + idx + 1}`,
      sort_order: baseSortOrder + idx + 1,
      is_unlocked: sec.is_unlocked !== false,
    }));
    const extendedSectionRows = draft.sections.map((sec, idx) => ({
      ...baseSectionRows[idx],
      content_markdown: sec.content_markdown ?? null,
      word_count: sec.word_count ?? 0,
    }));

    let { data: insertedSecs, error: secErr } = await sb
      .from('reading_sections')
      .insert(extendedSectionRows)
      .select();
    if (secErr && /content_markdown|word_count/i.test(secErr.message)) {
      const retry = await sb
        .from('reading_sections')
        .insert(baseSectionRows)
        .select();
      insertedSecs = retry.data;
      secErr = retry.error;
    }
    if (secErr || !insertedSecs) {
      throw new Error(secErr?.message || 'Không thể lưu danh sách chương/mục.');
    }

    const sortedInsertedSecs = (insertedSecs as ReadingSectionRecord[]).sort(
      (a, b) => a.sort_order - b.sort_order
    );

    const activityRows: Array<Record<string, unknown>> = [];
    const baseActivityRows: Array<Record<string, unknown>> = [];
    draft.sections.forEach((secDraft, sIdx) => {
      const dbSec = sortedInsertedSecs[sIdx];
      if (!dbSec) return;
      secDraft.activities.forEach((actDraft, aIdx) => {
        const baseRow = {
          section_id: dbSec.id,
          sort_order: aIdx + 1,
          title: actDraft.title.trim() || `Exercise ${aIdx + 1}`,
          instruction: actDraft.instruction.trim(),
          activity_type: actDraft.activity_type,
          grading_mode: actDraft.grading_mode,
          payload: actDraft.payload,
          answer_key: actDraft.answer_key ?? null,
        };
        baseActivityRows.push(baseRow);
        activityRows.push({
          ...baseRow,
          item_explanations: actDraft.item_explanations ?? {},
        });
      });
    });

    if (activityRows.length > 0) {
      let { error: actErr } = await sb
        .from('reading_activities')
        .insert(activityRows);
      if (actErr && /item_explanations/i.test(actErr.message)) {
        const retryAct = await sb
          .from('reading_activities')
          .insert(baseActivityRows);
        actErr = retryAct.error;
      }
      if (actErr) {
        throw new Error(actErr.message);
      }
    }

    if (replacedSectionUrls.length > 0) {
      await deleteUnreferencedReadingMediaUrlsHelper(replacedSectionUrls);
    }

    return {
      book,
      sectionsAdded: sortedInsertedSecs.length,
      activitiesAdded: activityRows.length,
      firstSectionId: sortedInsertedSecs[0]?.id ?? null,
    };
  } catch (err) {
    if (createdNewBookId) {
      await sb.from('reading_books').delete().eq('id', createdNewBookId);
    }
    throw err;
  }
}

async function normalizeBookSectionOrder(bookId: string): Promise<number> {
  const sb = getSupabaseClient()!;
  const { data: rows, error } = await sb
    .from('reading_sections')
    .select('id, sort_order')
    .eq('book_id', bookId)
    .order('sort_order', { ascending: true });
  if (error) throw new Error(error.message);
  const list = (rows ?? []) as Array<{ id: string; sort_order: number }>;
  await Promise.all(
    list.map((row, idx) =>
      row.sort_order === idx + 1
        ? Promise.resolve()
        : sb
            .from('reading_sections')
            .update({ sort_order: idx + 1 })
            .eq('id', row.id)
            .eq('book_id', bookId)
    )
  );
  return list.length;
}

export async function safeDeleteReadingSectionsHelper(
  bookId: string,
  candidateSectionIds: string[]
): Promise<{ deletedCount: number; skippedProtectedCount: number; remainingCount: number }> {
  if (!useLiveSupabase()) {
    const { demoSafeDeleteReadingSections } = await loadDemoStore();
    return demoSafeDeleteReadingSections(bookId, candidateSectionIds);
  }

  const sb = getSupabaseClient()!;
  const { data: liveSubs, error: subErr } = await sb
    .from('reading_submissions')
    .select('section_id')
    .eq('book_id', bookId);
  if (subErr) throw new Error(subErr.message);

  const protectedIds = new Set(
    ((liveSubs ?? []) as Array<{ section_id: string }>).map((s) => s.section_id)
  );
  const uniqueIds = Array.from(new Set(candidateSectionIds));
  const safeIds = uniqueIds.filter((id) => !protectedIds.has(id));
  const skippedProtectedCount = uniqueIds.length - safeIds.length;

  if (safeIds.length > 0) {
    const oldMediaUrls = await collectSectionsMediaUrlsHelper(safeIds);
    const { error: delErr } = await sb
      .from('reading_sections')
      .delete()
      .eq('book_id', bookId)
      .in('id', safeIds);
    if (delErr) throw new Error(delErr.message);
    await deleteUnreferencedReadingMediaUrlsHelper(oldMediaUrls);
  }

  const remainingCount = await normalizeBookSectionOrder(bookId);
  return {
    deletedCount: safeIds.length,
    skippedProtectedCount,
    remainingCount,
  };
}

export async function safeMoveReadingSectionsToNewBookHelper(
  teacherId: string,
  sourceBookId: string,
  candidateSectionIds: string[],
  newBookTitle: string
): Promise<{ newBook: ReadingBookRecord; movedCount: number; skippedProtectedCount: number }> {
  if (!useLiveSupabase()) {
    const { demoSafeMoveReadingSectionsToNewBook } = await loadDemoStore();
    return demoSafeMoveReadingSectionsToNewBook(
      sourceBookId,
      candidateSectionIds,
      newBookTitle
    );
  }

  const sb = getSupabaseClient()!;
  const { data: liveSubs, error: subErr } = await sb
    .from('reading_submissions')
    .select('section_id')
    .eq('book_id', sourceBookId);
  if (subErr) throw new Error(subErr.message);

  const protectedIds = new Set(
    ((liveSubs ?? []) as Array<{ section_id: string }>).map((s) => s.section_id)
  );
  const uniqueIds = Array.from(new Set(candidateSectionIds));
  const safeIds = uniqueIds.filter((id) => !protectedIds.has(id));
  const skippedProtectedCount = uniqueIds.length - safeIds.length;

  if (safeIds.length === 0) {
    throw new Error('Không có mục nào chưa có bài làm để tách sang sách mới.');
  }

  const { data: sourceSecs, error: srcErr } = await sb
    .from('reading_sections')
    .select('id, sort_order')
    .eq('book_id', sourceBookId)
    .in('id', safeIds)
    .order('sort_order', { ascending: true });
  if (srcErr) throw new Error(srcErr.message);
  const orderedSafeIds = ((sourceSecs ?? []) as Array<{ id: string }>).map((s) => s.id);
  if (orderedSafeIds.length === 0) {
    throw new Error('Không tìm thấy các chương hợp lệ trong sách nguồn.');
  }

  const { data: createdBook, error: insErr } = await sb
    .from('reading_books')
    .insert({
      teacher_id: teacherId,
      title: newBookTitle.trim() || 'Sách tách từ bản nhập nhầm',
      level: 'Graded Reader • A2 / B1',
      description: null,
      cover_url: null,
      status: 'draft',
      show_answers_after_submit: true,
      assigned_student_ids: [],
    })
    .select()
    .single();
  if (insErr || !createdBook) {
    throw new Error(insErr?.message || 'Không thể tạo sách mới để tách chương.');
  }

  const newBook = createdBook as ReadingBookRecord;
  try {
    for (let i = 0; i < orderedSafeIds.length; i++) {
      const { error: mvErr } = await sb
        .from('reading_sections')
        .update({ book_id: newBook.id, sort_order: i + 1 })
        .eq('id', orderedSafeIds[i])
        .eq('book_id', sourceBookId);
      if (mvErr) throw new Error(mvErr.message);
    }

    await normalizeBookSectionOrder(sourceBookId);
    return {
      newBook,
      movedCount: orderedSafeIds.length,
      skippedProtectedCount,
    };
  } catch (err) {
    await sb.from('reading_books').delete().eq('id', newBook.id);
    throw err;
  }
}

/** Preserve status, content, assignment, and submission IDs. A stale copy cannot reassign anyone. */
export async function convertToClassWorksheet(book: ReadingBookRecord, target: WorksheetTarget): Promise<ReadingBookRecord> {
  const ids = new Set(target.studentIds);
  if (!target.classId || book.worksheet_class_id || !ids.size || ids.size !== target.studentIds.length ||
      book.assigned_student_ids.length !== ids.size || !book.assigned_student_ids.every(id => ids.has(id))) {
    throw new Error('Danh sách người nhận không trùng với lớp. Chưa chuyển bài.');
  }
  if (!useLiveSupabase()) {
    const { demoUpsertReadingBook } = await loadDemoStore();
    return demoUpsertReadingBook({ ...book, worksheet_class_id: target.classId });
  }
  const sb = getSupabaseClient()!;
  const { data, error } = await sb.from('reading_books')
    .update({ worksheet_class_id: target.classId })
    .eq('id', book.id).eq('status', book.status).eq('title', book.title)
    .is('worksheet_class_id', null)
    .eq('assigned_student_ids', JSON.stringify(book.assigned_student_ids))
    .select().single();
  if (error || !data || data.worksheet_class_id !== target.classId) {
    throw new Error(error?.message ?? 'Bài đã thay đổi. Hãy tải lại trước khi chuyển.');
  }
  return data as ReadingBookRecord;
}

export async function updateReadingBookAssignedStudents(
  bookId: string,
  assignedStudentIds: string[]
): Promise<ReadingBookRecord> {
  const cleanIds = Array.from(
    new Set(assignedStudentIds.map((id) => id.trim()).filter(Boolean))
  );
  if (!useLiveSupabase()) {
    const { demoUpdateReadingBookAssignedStudents } = await loadDemoStore();
    return demoUpdateReadingBookAssignedStudents(bookId, cleanIds);
  }
  const sb = getSupabaseClient()!;
  const { data, error } = await sb
    .from('reading_books')
    .update({ assigned_student_ids: cleanIds })
    .eq('id', bookId)
    .select()
    .single();
  if (error) throw new Error(error.message);
  const saved = data as ReadingBookRecord;
  return {
    ...saved,
    assigned_student_ids: Array.isArray(saved.assigned_student_ids)
      ? saved.assigned_student_ids
      : [],
  };
}
