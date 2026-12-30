import type { WorksheetTarget } from '../../utils/classWorksheet';
import {
  ReadingActivityPayload,
  ReadingActivityRecord,
  ReadingActivityType,
  ReadingAnswerKey,
  ReadingBookRecord,
  ReadingGradingMode,
  ReadingManualEvaluationEntry,
  ReadingPossibleAnswersRef,
  ReadingSectionCategory,
  ReadingSectionRecord,
  ReadingStudentActivityAnswer,
  ReadingSubmissionGradingStatus,
  ReadingSubmissionRecord,
  ReadingTeacherItemNotesMap,
  StudentReadingBookDetailPayload,
  StudentReadingBookSummary,
  VocabCardRecord,
} from '../../types';
import { ParsedReadingBookDraft } from '../../utils/readingBulkParser';
import { evaluateReadingSection } from '../../utils/readingEngine';
import { isSubmissionRedoPendingForStudent } from '../../utils/readingFeedbackCodec';
import { isReadingSubmissionCompleted } from '../../utils/readingProgressHelper';
import { extractReadingFeedbackPreview } from '../modules/feedbackReceiptService';
import { getSupabaseClient } from '../supabaseClient';
import { checkReadingDialogue } from './readingDialogueHelper';
import {
  convertToClassWorksheet,
  importReadingBookBulkHelper,
  safeDeleteReadingSectionsHelper,
  safeMoveReadingSectionsToNewBookHelper,
  seedEllisIslandBookHelper,
  updateReadingBookAssignedStudents,
  uploadReadingMediaImageHelper,
} from './readingImportHelper';
import {
  type ReadingStorageCleanupResult,
  type ReadingStorageObjectInfo,
  type ReadingStorageScanResult,
  cleanupOrphanReadingMediaHelper,
  collectAllBookSectionMediaUrlsHelper,
  collectBookMediaUrlsHelper,
  collectRemovedSectionMediaUrlsHelper,
  collectReplacedBookCoverUrlHelper,
  collectSectionsMediaUrlsHelper,
  deleteUnreferencedReadingMediaUrlsHelper,
  scanOrphanReadingMediaHelper,
} from './readingStorageHelper';
import {
  isMissingRpcError,
  loadDemoStore,
  resolveEffectiveStudentPin,
  useLiveSupabase,
} from './sharedRpcHelpers';

export interface BulkApplyReadingAnswerKeyItemInput {
  action: 'update_existing' | 'scaffold_new' | 'skip';
  target_section_id?: string | null;
  target_activity_id?: string | null;
  new_section_title?: string;
  new_section_category?: ReadingSectionCategory;
  title?: string | null;
  instruction?: string;
  activity_type?: ReadingActivityType;
  grading_mode: ReadingGradingMode;
  payload?: ReadingActivityPayload;
  answer_key?: ReadingAnswerKey;
  item_explanations?: Record<string, string>;
  possible_answers?: ReadingPossibleAnswersRef | null;
  teacher_reference?: string | null;
  allow_student_reference?: boolean;
}

export interface BulkApplyReadingAnswerKeyResult {
  updated_count: number;
  created_sections_count: number;
  created_activities_count: number;
  regraded_submissions_count: number;
}

async function runWithSchemaFallback<T>(
  runExtended: () => Promise<{ data: unknown; error: { message: string } | null }>,
  runBase: () => Promise<{ data: unknown; error: { message: string } | null }>,
  columnPattern: RegExp,
  audioBlockedMsg?: string
): Promise<T> {
  const res = await runExtended();
  if (!res.error) return res.data as T;
  if (columnPattern.test(res.error.message)) {
    if (audioBlockedMsg && /audio_url|audio_start_sec|audio_end_sec/i.test(res.error.message)) {
      throw new Error(audioBlockedMsg);
    }
    const retry = await runBase();
    if (retry.error) throw new Error(retry.error.message);
    return retry.data as T;
  }
  throw new Error(res.error.message);
}

export const readingDomain = {
  // --------------------------------------------------------------------------
  // EXTENSIVE READING (STUDENT RPCs + TEACHER MANAGEMENT)
  // --------------------------------------------------------------------------
  async getStudentReadingBooks(pin: string, options?: { onSummary?: (s: StudentReadingBookSummary[]) => void }): Promise<StudentReadingBookSummary[]> {
    const effectivePin = resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      const { demoGetStudentReadingBooks } = await loadDemoStore();
      const demoBooks = await demoGetStudentReadingBooks(effectivePin);
      options?.onSummary?.(demoBooks);
      return demoBooks;
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_student_reading_books', { p_pin: effectivePin || null });
    if (error) {
      if (isMissingRpcError(error.message)) return [];
      throw new Error(error.message);
    }
    const summaries = ((data ?? []) as unknown as StudentReadingBookSummary[]).map((s) => ({
      ...s, redo_sections: s.redo_sections ?? 0, redo_section_titles: s.redo_section_titles ?? [], latest_teacher_note: s.latest_teacher_note ?? null,
    }));
    options?.onSummary?.(summaries);
    const booksToInspect = summaries.filter((b) => b.total_sections > 0 && (b as unknown as Record<string, unknown>).redo_sections_count === undefined);
    if (booksToInspect.length === 0) return summaries;
    const detailResults = await Promise.allSettled(
      booksToInspect.map((b) => sb.rpc('get_reading_book_detail', { p_pin: effectivePin || null, p_book_id: b.book.id }))
    );

      const enrichedMap = new Map<
        string,
        Partial<StudentReadingBookSummary>
      >();
    booksToInspect.forEach((b, idx) => {
      const res = detailResults[idx];
      const detail =
        res.status === 'fulfilled' && !res.value.error && res.value.data
          ? (res.value.data as unknown as StudentReadingBookDetailPayload)
          : null;
      const sortedSecs = (detail?.sections ?? []).toSorted(
        (a, c) => a.sort_order - c.sort_order
      );
      const bookSubs = Array.isArray(detail?.submissions) ? detail.submissions : [];

      const completedSet = new Set(
        bookSubs
          .filter((s) => isReadingSubmissionCompleted(s))
          .map((s) => s.section_id)
      );
      for (const sp of b.section_progress ?? []) {
        if (isReadingSubmissionCompleted(sp)) {
          completedSet.add(sp.section_id);
        }
      }

      const nextIdxRaw = sortedSecs.findIndex((s) => !completedSet.has(s.id));
      const nextSec = nextIdxRaw >= 0 ? sortedSecs[nextIdxRaw] : null;
      const sectionTitlesById: Record<string, string> = {};
      sortedSecs.forEach((s) => {
        sectionTitlesById[s.id] = s.title;
      });
      const teacherNotesBySubId: NonNullable<
        StudentReadingBookSummary['teacher_notes_by_submission_id']
      > = {};
      bookSubs.forEach((sub) => {
        teacherNotesBySubId[sub.id] = {
          section_id: sub.section_id,
          section_title: sectionTitlesById[sub.section_id] ?? '',
          teacher_feedback: sub.teacher_feedback ?? null,
          teacher_item_notes: (sub.teacher_item_notes ?? null) as Record<string, unknown> | null,
        };
      });

      const redoSubs = bookSubs.filter((sub) =>
        isSubmissionRedoPendingForStudent(sub)
      );
      const redoTitles = redoSubs
        .map((rs) => sortedSecs.find((s) => s.id === rs.section_id)?.title)
        .filter((t): t is string => Boolean(t));
      const latestNote =
        redoSubs.find((rs) => rs.teacher_feedback?.trim())?.teacher_feedback ??
        bookSubs
          .toSorted((a, c) =>
            (c.reviewed_at || c.updated_at).localeCompare(a.reviewed_at || a.updated_at)
          )
          .map((sub) =>
            extractReadingFeedbackPreview(
              sub.teacher_feedback,
              sub.teacher_item_notes as Record<string, unknown> | undefined
            )
          )
          .find(Boolean) ??
        b.latest_teacher_note ??
        null;

      const resolvedCompleted = Math.max(
        b.completed_sections ?? 0,
        sortedSecs.length > 0
          ? sortedSecs.filter((s) => completedSet.has(s.id)).length
          : completedSet.size
      );

      enrichedMap.set(b.book.id, {
        completed_sections: resolvedCompleted,
        reviewed_sections: Math.max(
          b.reviewed_sections ?? 0,
          bookSubs.filter((s) => s.status === 'reviewed').length
        ),
        next_section_index: nextIdxRaw >= 0 ? nextIdxRaw + 1 : null,
        next_section_title: nextSec?.title ?? null,
        section_titles_by_id: sectionTitlesById,
        teacher_notes_by_submission_id: teacherNotesBySubId,
        latest_teacher_note: latestNote,
        ...(bookSubs.length > 0
          ? {
              section_progress: bookSubs.map((sub) => ({
                section_id: sub.section_id,
                status: sub.status,
                grading_status: sub.grading_status,
                auto_score: sub.auto_score,
                auto_total: sub.auto_total,
                time_spent_seconds: sub.time_spent_seconds,
                reading_duration_seconds: sub.reading_duration_seconds ?? 0,
                reading_wpm: sub.reading_wpm ?? 0,
                submitted_at: sub.submitted_at,
                reviewed_at: sub.reviewed_at,
              })),
            }
          : {}),
        ...(redoSubs.length > 0
          ? {
              redo_sections: redoSubs.length,
              redo_section_titles: redoTitles,
            }
          : {}),
      });
    });

    return summaries.map((b) => {
      const info = enrichedMap.get(b.book.id);
      return info ? { ...b, ...info } : b;
    });
  },

  async getReadingBookDetail(
    pin: string,
    bookId: string
  ): Promise<StudentReadingBookDetailPayload> {
    const effectivePin = resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      const { demoGetReadingBookDetail } = await loadDemoStore();
      return demoGetReadingBookDetail(effectivePin, bookId);
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_reading_book_detail', {
      p_pin: effectivePin || null,
      p_book_id: bookId,
    });
    if (error) throw new Error(error.message);
    return data as unknown as StudentReadingBookDetailPayload;
  },

  checkReadingDialogue,

  async saveStudentReadingSection(params: {
    pin: string;
    bookId: string;
    sectionId: string;
    answers: Record<string, ReadingStudentActivityAnswer>;
    status: 'in_progress' | 'submitted';
    expectedVersion?: string | null;
    timeSpentSeconds: number;
    readingDurationSeconds?: number;
    readingWpm?: number;
  }): Promise<ReadingSubmissionRecord> {
    const effectivePin = resolveEffectiveStudentPin(params.pin);
    if (!useLiveSupabase()) {
      const { demoSaveStudentReadingSection } = await loadDemoStore();
      return demoSaveStudentReadingSection({ ...params, pin: effectivePin });
    }
    const sb = getSupabaseClient()!;
    const safeSpent = Math.max(0, Math.round(params.timeSpentSeconds));
    const safeReadDur =
      typeof params.readingDurationSeconds === 'number'
        ? Math.max(0, Math.round(params.readingDurationSeconds))
        : null;
    const safeReadWpm =
      typeof params.readingWpm === 'number'
        ? Math.min(1200, Math.max(0, Math.round(params.readingWpm)))
        : null;

    if (params.status === 'submitted' && params.expectedVersion !== undefined) {
      const { data, error } = await sb.rpc('submit_reading_section_checked', {
        p_pin: effectivePin || null, p_book_id: params.bookId, p_section_id: params.sectionId,
        p_answers: params.answers, p_expected_version: params.expectedVersion,
        p_time_spent_seconds: safeSpent, p_reading_duration_seconds: safeReadDur, p_reading_wpm: safeReadWpm,
      });
      if (error) throw new Error(error.message);
      return (data as unknown as { submission: ReadingSubmissionRecord }).submission;
    }
    let { data, error } = await sb.rpc('save_student_reading_section', {
      p_pin: effectivePin || null,
      p_book_id: params.bookId,
      p_section_id: params.sectionId,
      p_answers: params.answers,
      p_status: params.status,
      p_time_spent_seconds: safeSpent,
      p_reading_duration_seconds: safeReadDur,
      p_reading_wpm: safeReadWpm,
    });
    if (
      error &&
      /save_student_reading_section|p_reading_duration_seconds|p_reading_wpm|PGRST202/i.test(
        error.message
      )
    ) {
      const legacy = await sb.rpc('save_student_reading_section', {
        p_pin: effectivePin || null,
        p_book_id: params.bookId,
        p_section_id: params.sectionId,
        p_answers: params.answers,
        p_status: params.status,
        p_time_spent_seconds: safeSpent,
      });
      data = legacy.data;
      error = legacy.error;
    }
    if (error) throw new Error(error.message);
    const wrapped = data as unknown as { submission: ReadingSubmissionRecord };
    return wrapped.submission;
  },

  async addStudentVocabByPin(params: {
    pin: string;
    word: string;
    toeicMeaning: string;
    commonTrapMeaning?: string;
    partOfSpeech?: string;
    exampleSentence?: string;
    sourceLabel?: string;
  }): Promise<VocabCardRecord> {
    const effectivePin = resolveEffectiveStudentPin(params.pin);
    if (!useLiveSupabase()) {
      const { demoAddStudentVocabByPin } = await loadDemoStore();
      return demoAddStudentVocabByPin({ ...params, pin: effectivePin });
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('add_student_vocab_by_pin', {
      p_pin: effectivePin,
      p_word: params.word.trim(),
      p_toeic_meaning: params.toeicMeaning.trim(),
      p_common_trap_meaning: params.commonTrapMeaning?.trim() ?? '',
      p_part_of_speech: params.partOfSpeech?.trim() ?? '',
      p_example_sentence: params.exampleSentence?.trim() ?? '',
      p_source_label: params.sourceLabel?.trim() ?? 'Extensive Reading',
    });
    if (error) throw new Error(error.message);
    return data as unknown as VocabCardRecord;
  },

  async seedEllisIslandBook(teacherId: string): Promise<{
    book: ReadingBookRecord;
    alreadyExisted: boolean;
  }> {
    return seedEllisIslandBookHelper(teacherId);
  },

  async uploadReadingMediaImage(
    bookKey: string,
    fileName: string,
    webpBlob: Blob,
    fallbackDataUrl: string,
    options?: { strict?: boolean; cacheControl?: string }
  ): Promise<string> {
    return uploadReadingMediaImageHelper(bookKey, fileName, webpBlob, fallbackDataUrl, options);
  },

  async importReadingBookBulk(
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
    return importReadingBookBulkHelper(teacherId, draft, targetBookId, options);
  },

  convertToClassWorksheet,

  async upsertReadingBook(
    teacherId: string,
    book: Omit<ReadingBookRecord, 'id' | 'created_at'> & { id?: string }
  ): Promise<ReadingBookRecord> {
    if (!useLiveSupabase()) {
      const { demoUpsertReadingBook } = await loadDemoStore();
      return demoUpsertReadingBook(book);
    }
    const sb = getSupabaseClient()!;
    const baseBookPayload = {
      teacher_id: teacherId,
      title: book.title.trim(),
      level: book.level ?? null,
      description: book.description ?? null,
      cover_url: book.cover_url ?? null,
      status: book.status,
      show_answers_after_submit: book.show_answers_after_submit ?? true,
      assigned_student_ids: book.assigned_student_ids ?? [],
    };
    const extendedBookPayload = {
      ...baseBookPayload,
      content_kind: book.content_kind ?? (book.worksheet_class_id ? 'worksheet' : null),
      audio_url: book.audio_url ?? null,
      author: book.author?.trim() || null,
      story_scene_url: book.story_scene_url?.trim() || null,
      story_scene_layers: (book.story_scene_layers ?? null) as never,
    };
    const audioColErr = book.audio_url?.trim()
      ? 'Database chưa có cột reading_books.audio_url (Migration 034 chưa chạy hoặc PostgREST chưa reload schema).'
      : undefined;
    if (book.id) {
      const staleCoverUrls = await collectReplacedBookCoverUrlHelper(book.id, book.cover_url);
      const bookId = book.id;
      return runWithSchemaFallback<ReadingBookRecord>(
        async () => sb.from('reading_books').update(extendedBookPayload).eq('id', bookId).select().single(),
        async () => sb.from('reading_books').update(baseBookPayload).eq('id', bookId).select().single(),
        /audio_url|author|story_scene_url|story_scene_layers|content_kind/i,
        audioColErr
      ).then(async (saved) => {
        await deleteUnreferencedReadingMediaUrlsHelper(staleCoverUrls);
        return saved;
      });
    }
    return runWithSchemaFallback<ReadingBookRecord>(
      async () => sb.from('reading_books').insert(extendedBookPayload).select().single(),
      async () => sb.from('reading_books').insert(baseBookPayload).select().single(),
      /audio_url|author|story_scene_url|story_scene_layers|content_kind/i,
      audioColErr
    );
  },

  updateReadingBookAssignedStudents,

  async deleteReadingBook(bookId: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoDeleteReadingBook } = await loadDemoStore();
      demoDeleteReadingBook(bookId);
      return;
    }
    const sb = getSupabaseClient()!;
    const mediaUrls = await collectBookMediaUrlsHelper(bookId);
    const { error } = await sb.from('reading_books').delete().eq('id', bookId);
    if (error) throw new Error(error.message);
    await deleteUnreferencedReadingMediaUrlsHelper(mediaUrls);
  },

  async upsertReadingSection(
    section: Omit<ReadingSectionRecord, 'id'> & { id?: string }
  ): Promise<ReadingSectionRecord> {
    if (!useLiveSupabase()) {
      const { demoUpsertReadingSection } = await loadDemoStore();
      return demoUpsertReadingSection(section);
    }
    const sb = getSupabaseClient()!;

    let resolvedSortOrder = section.sort_order;
    if (!section.id && (!resolvedSortOrder || resolvedSortOrder <= 0)) {
      const { data: curSecs } = await sb
        .from('reading_sections')
        .select('sort_order')
        .eq('book_id', section.book_id);
      const maxSort = ((curSecs ?? []) as Array<{ sort_order: number }>).reduce(
        (m, r) => Math.max(m, r.sort_order ?? 0),
        0
      );
      resolvedSortOrder = maxSort + 1;
    }

    const basePayload = {
      book_id: section.book_id,
      category: section.category,
      title: section.title.trim(),
      sort_order: Math.max(1, resolvedSortOrder || 1),
      is_unlocked: section.is_unlocked,
    };
    const extendedPayload = {
      ...basePayload,
      content_markdown: section.content_markdown ?? null,
      word_count: section.word_count ?? 0,
      audio_url: section.audio_url ?? null,
      audio_start_sec: section.audio_start_sec ?? null,
      audio_end_sec: section.audio_end_sec ?? null,
    };

    const hasRequestedSectionAudio =
      Boolean(section.audio_url?.trim()) ||
      section.audio_start_sec != null ||
      section.audio_end_sec != null;
    const secColRe = /content_markdown|word_count|audio_url|audio_start_sec|audio_end_sec/i;
    const secAudioErr = hasRequestedSectionAudio
      ? 'Database chưa có cột audio_url/audio_start_sec/audio_end_sec trên reading_sections (Migration 034).'
      : undefined;

    if (section.id) {
      const secId = section.id;
      const removedMediaUrls = await collectRemovedSectionMediaUrlsHelper(
        secId,
        section.content_markdown
      );
      const saved = await runWithSchemaFallback<ReadingSectionRecord>(
        async () => sb.from('reading_sections').update(extendedPayload).eq('id', secId).select().single(),
        async () => sb.from('reading_sections').update(basePayload).eq('id', secId).select().single(),
        secColRe,
        secAudioErr
      );
      await deleteUnreferencedReadingMediaUrlsHelper(removedMediaUrls);
      return saved;
    }

    return runWithSchemaFallback<ReadingSectionRecord>(
      async () => sb.from('reading_sections').insert(extendedPayload).select().single(),
      async () => sb.from('reading_sections').insert(basePayload).select().single(),
      secColRe,
      secAudioErr
    );
  },

  async deleteReadingSection(sectionId: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoDeleteReadingSection } = await loadDemoStore();
      demoDeleteReadingSection(sectionId);
      return;
    }
    const sb = getSupabaseClient()!;
    const mediaUrls = await collectSectionsMediaUrlsHelper([sectionId]);
    const { error } = await sb.from('reading_sections').delete().eq('id', sectionId);
    if (error) throw new Error(error.message);
    await deleteUnreferencedReadingMediaUrlsHelper(mediaUrls);
  },

  async deleteAllBookSections(bookId: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoDeleteAllBookSections } = await loadDemoStore();
      demoDeleteAllBookSections(bookId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { count: subCount, error: cntErr } = await sb
      .from('reading_submissions')
      .select('id', { count: 'exact', head: true })
      .eq('book_id', bookId);
    if (cntErr) throw new Error(cntErr.message);
    if ((subCount ?? 0) > 0) {
      throw new Error(
        `BẢO VỆ DỮ LIỆU: Sách này đang có ${subCount} bài làm của học sinh nên không thể xóa toàn bộ chương. Hãy dùng "Hoàn tác / Dọn chương nhầm" để chỉ xóa các chương chưa có bài làm.`
      );
    }
    const mediaUrls = await collectAllBookSectionMediaUrlsHelper(bookId);
    const { error } = await sb.from('reading_sections').delete().eq('book_id', bookId);
    if (error) throw new Error(error.message);
    await deleteUnreferencedReadingMediaUrlsHelper(mediaUrls);
  },

  async safeDeleteReadingSections(
    bookId: string,
    candidateSectionIds: string[]
  ): Promise<{ deletedCount: number; skippedProtectedCount: number; remainingCount: number }> {
    return safeDeleteReadingSectionsHelper(bookId, candidateSectionIds);
  },

  async safeMoveReadingSectionsToNewBook(
    teacherId: string,
    sourceBookId: string,
    candidateSectionIds: string[],
    newBookTitle: string
  ): Promise<{ newBook: ReadingBookRecord; movedCount: number; skippedProtectedCount: number }> {
    return safeMoveReadingSectionsToNewBookHelper(
      teacherId,
      sourceBookId,
      candidateSectionIds,
      newBookTitle
    );
  },

  async reorderReadingSections(
    bookId: string,
    orderedSectionIds: string[]
  ): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoReorderReadingSections } = await loadDemoStore();
      demoReorderReadingSections(bookId, orderedSectionIds);
      return;
    }
    const sb = getSupabaseClient()!;
    await Promise.all(
      orderedSectionIds.map((secId, idx) =>
        sb
          .from('reading_sections')
          .update({ sort_order: idx + 1 })
          .eq('id', secId)
          .eq('book_id', bookId)
      )
    );
  },

  async upsertReadingActivity(
    activity: Omit<ReadingActivityRecord, 'id'> & { id?: string }
  ): Promise<ReadingActivityRecord> {
    if (!useLiveSupabase()) {
      const { demoUpsertReadingActivity } = await loadDemoStore();
      return demoUpsertReadingActivity(activity);
    }

    const sb = getSupabaseClient()!;
    const basePayload = {
      section_id: activity.section_id,
      sort_order: activity.sort_order,
      title: activity.title?.trim() || null,
      instruction: activity.instruction.trim() || 'Answer the questions below.',
      activity_type: activity.activity_type,
      grading_mode: activity.grading_mode,
      payload: activity.payload,
      answer_key: activity.answer_key ?? null,
    };
    const extendedPayload = {
      ...basePayload,
      item_explanations: activity.item_explanations ?? {},
      possible_answers: activity.possible_answers ?? null,
      teacher_reference: activity.teacher_reference ?? null,
      allow_student_reference: Boolean(activity.allow_student_reference),
    };

    let saved: ReadingActivityRecord;
    if (activity.id) {
      let { data, error } = await sb
        .from('reading_activities')
        .update(extendedPayload)
        .eq('id', activity.id)
        .select()
        .single();
      if (error && /item_explanations|possible_answers|teacher_reference|allow_student_reference/i.test(error.message)) {
        const retry = await sb
          .from('reading_activities')
          .update(basePayload)
          .eq('id', activity.id)
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error) throw new Error(error.message);
      saved = data as ReadingActivityRecord;
    } else {
      let { data, error } = await sb
        .from('reading_activities')
        .insert(extendedPayload)
        .select()
        .single();
      if (error && /item_explanations|possible_answers|teacher_reference|allow_student_reference/i.test(error.message)) {
        const retry = await sb
          .from('reading_activities')
          .insert(basePayload)
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error) throw new Error(error.message);
      saved = data as ReadingActivityRecord;
    }

    // Đồng bộ chấm lại tự động nếu đã có bài nộp trong section này
    const [secActsRes, subsRes] = await Promise.all([
      sb.from('reading_activities').select('*').eq('section_id', saved.section_id),
      sb.from('reading_submissions').select('*').eq('section_id', saved.section_id),
    ]);
    if (!secActsRes.error && !subsRes.error && subsRes.data && subsRes.data.length > 0) {
      const secActs = (secActsRes.data ?? []) as ReadingActivityRecord[];
      for (const sub of subsRes.data as ReadingSubmissionRecord[]) {
        const evalRes = evaluateReadingSection(secActs, sub.answers ?? {});
        await sb
          .from('reading_submissions')
          .update({
            auto_score: evalRes.autoScore,
            auto_total: evalRes.autoTotal,
          })
          .eq('id', sub.id);
      }
    }

    return saved;
  },

  async deleteReadingActivity(activityId: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoDeleteReadingActivity } = await loadDemoStore();
      demoDeleteReadingActivity(activityId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { data: existing } = await sb
      .from('reading_activities')
      .select('section_id')
      .eq('id', activityId)
      .maybeSingle();
    const { error } = await sb.from('reading_activities').delete().eq('id', activityId);
    if (error) throw new Error(error.message);

    const secId = (existing as { section_id?: string } | null)?.section_id;
    if (secId) {
      const [secActsRes, subsRes] = await Promise.all([
        sb.from('reading_activities').select('*').eq('section_id', secId),
        sb.from('reading_submissions').select('*').eq('section_id', secId),
      ]);
      if (!secActsRes.error && !subsRes.error && subsRes.data && subsRes.data.length > 0) {
        const secActs = (secActsRes.data ?? []) as ReadingActivityRecord[];
        for (const sub of subsRes.data as ReadingSubmissionRecord[]) {
          const evalRes = evaluateReadingSection(secActs, sub.answers ?? {});
          await sb
            .from('reading_submissions')
            .update({
              auto_score: evalRes.autoScore,
              auto_total: evalRes.autoTotal,
            })
            .eq('id', sub.id);
        }
      }
    }
  },

  async updateReadingActivityAnswerKey(
    activityId: string,
    answerKey: ReadingAnswerKey
  ): Promise<ReadingActivityRecord> {
    if (!useLiveSupabase()) {
      const { demoUpdateReadingActivityAnswerKey } = await loadDemoStore();
      return demoUpdateReadingActivityAnswerKey(activityId, answerKey);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('reading_activities')
      .update({ answer_key: answerKey })
      .eq('id', activityId)
      .select()
      .single();
    if (error) throw new Error(error.message);

    const updatedAct = data as ReadingActivityRecord;
    const [secActsRes, subsRes] = await Promise.all([
      sb.from('reading_activities').select('*').eq('section_id', updatedAct.section_id),
      sb.from('reading_submissions').select('*').eq('section_id', updatedAct.section_id),
    ]);

    if (!secActsRes.error && !subsRes.error && subsRes.data && subsRes.data.length > 0) {
      const secActs = (secActsRes.data ?? []) as ReadingActivityRecord[];
      for (const sub of subsRes.data as ReadingSubmissionRecord[]) {
        const evalRes = evaluateReadingSection(secActs, sub.answers ?? {});
        await sb
          .from('reading_submissions')
          .update({
            auto_score: evalRes.autoScore,
            auto_total: evalRes.autoTotal,
          })
          .eq('id', sub.id);
      }
    }

    return updatedAct;
  },

  async bulkApplyReadingAnswerKeys(params: {
    bookId: string;
    items: BulkApplyReadingAnswerKeyItemInput[];
    regradeAuto?: boolean;
  }): Promise<BulkApplyReadingAnswerKeyResult> {
    if (!useLiveSupabase()) {
      const { demoBulkApplyReadingAnswerKeys } = await loadDemoStore();
      return demoBulkApplyReadingAnswerKeys(params);
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('teacher_bulk_apply_reading_answer_key', {
      p_book_id: params.bookId,
      p_items: params.items,
      p_regrade_auto: params.regradeAuto ?? true,
    });
    if (error) throw new Error(error.message);
    return (data ?? {
      updated_count: 0,
      created_sections_count: 0,
      created_activities_count: 0,
      regraded_submissions_count: 0,
    }) as unknown as BulkApplyReadingAnswerKeyResult;
  },

  async reviewReadingSubmission(params: {
    submissionId: string;
    teacherFeedback: string;
    teacherItemNotes: ReadingTeacherItemNotesMap;
    manualEvaluations?: Record<string, ReadingManualEvaluationEntry>;
    gradingStatus?: ReadingSubmissionGradingStatus;
    redoRequired?: boolean;
  }): Promise<ReadingSubmissionRecord> {
    // The persisted review row drives the queue. A local marker before the
    // write would make a rejected or partial grade look completed.
    const nowIso = new Date().toISOString();
    if (!useLiveSupabase()) {
      const { demoReviewReadingSubmission } = await loadDemoStore();
      return demoReviewReadingSubmission(params);
    }
    const sb = getSupabaseClient()!;
    const rpcRes = await sb.rpc('teacher_grade_reading_submission', {
      p_submission_id: params.submissionId,
      p_teacher_feedback: params.teacherFeedback.trim() || null,
      p_teacher_item_notes: params.teacherItemNotes,
      p_manual_evaluations: params.manualEvaluations ?? {},
      p_grading_status: params.gradingStatus ?? 'teacher_graded',
      p_redo_required: Boolean(params.redoRequired),
    });
    if (!rpcRes.error && rpcRes.data) {
      return rpcRes.data as unknown as ReadingSubmissionRecord;
    }

    if (rpcRes.error && !isMissingRpcError(rpcRes.error.message)) {
      throw new Error(rpcRes.error.message);
    }

    // Fallback khi migration 029 chưa chạy trên DB
    const { data, error } = await sb
      .from('reading_submissions')
      .update({
        status: 'reviewed',
        teacher_feedback: params.teacherFeedback.trim() || null,
        teacher_item_notes: params.teacherItemNotes,
        reviewed_at: nowIso,
        teacher_reviewed_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', params.submissionId)
      .select()
      .single();
    if (error && /teacher_reviewed_at/i.test(error.message)) {
      const { data: fallbackData, error: fallbackErr } = await sb
        .from('reading_submissions')
        .update({
          status: 'reviewed',
          teacher_feedback: params.teacherFeedback.trim() || null,
          teacher_item_notes: params.teacherItemNotes,
          reviewed_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', params.submissionId)
        .select()
        .single();
      if (fallbackErr) throw new Error(fallbackErr.message);
      return fallbackData as ReadingSubmissionRecord;
    }
    if (error) throw new Error(error.message);
    return data as ReadingSubmissionRecord;
  },

  async resetReadingSubmission(studentId: string, sectionId: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoResetReadingSubmission } = await loadDemoStore();
      demoResetReadingSubmission(studentId, sectionId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('reading_submissions')
      .delete()
      .eq('student_id', studentId)
      .eq('section_id', sectionId);
    if (error) throw new Error(error.message);
  },

  async scanOrphanReadingMedia(): Promise<ReadingStorageScanResult> {
    return scanOrphanReadingMediaHelper();
  },

  async cleanupOrphanReadingMedia(
    orphanItems: ReadonlyArray<ReadingStorageObjectInfo>
  ): Promise<ReadingStorageCleanupResult> {
    return cleanupOrphanReadingMediaHelper(orphanItems);
  },
};
