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
import { setLocalReviewedAt } from '../modules/inboxReviewService';
import { getSupabaseClient } from '../supabaseClient';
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

export const readingDomain = {
  // --------------------------------------------------------------------------
  // EXTENSIVE READING (STUDENT RPCs + TEACHER MANAGEMENT)
  // --------------------------------------------------------------------------
  async getStudentReadingBooks(pin: string): Promise<StudentReadingBookSummary[]> {
    const effectivePin = resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      const { demoGetStudentReadingBooks } = await loadDemoStore();
      return demoGetStudentReadingBooks(effectivePin);
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_student_reading_books', {
      p_pin: effectivePin || null,
    });
    if (error) {
      if (isMissingRpcError(error.message)) {
        return [];
      }
      throw new Error(error.message);
    }

    const summaries = ((data ?? []) as StudentReadingBookSummary[]).map((s) => ({
      ...s,
      redo_sections: s.redo_sections ?? 0,
      redo_section_titles: s.redo_section_titles ?? [],
      latest_teacher_note: s.latest_teacher_note ?? null,
    }));

    const booksToInspect = summaries.filter((b) => b.total_sections > 0);
    if (booksToInspect.length === 0) {
      return summaries;
    }

    const detailResults = await Promise.allSettled(
      booksToInspect.map((b) =>
        sb.rpc('get_reading_book_detail', {
          p_pin: effectivePin || null,
          p_book_id: b.book.id,
        })
      )
    );

    const enrichedMap = new Map<
      string,
      Partial<StudentReadingBookSummary>
    >();
    booksToInspect.forEach((b, idx) => {
      const res = detailResults[idx];
      const detail =
        res.status === 'fulfilled' && !res.value.error && res.value.data
          ? (res.value.data as StudentReadingBookDetailPayload)
          : null;
      const sortedSecs = [...(detail?.sections ?? [])].sort(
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
          .slice()
          .sort((a, c) =>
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
    return data as StudentReadingBookDetailPayload;
  },

  async saveStudentReadingSection(params: {
    pin: string;
    bookId: string;
    sectionId: string;
    answers: Record<string, ReadingStudentActivityAnswer>;
    status: 'in_progress' | 'submitted';
    timeSpentSeconds: number;
  }): Promise<ReadingSubmissionRecord> {
    const effectivePin = resolveEffectiveStudentPin(params.pin);
    if (!useLiveSupabase()) {
      const { demoSaveStudentReadingSection } = await loadDemoStore();
      return demoSaveStudentReadingSection({ ...params, pin: effectivePin });
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('save_student_reading_section', {
      p_pin: effectivePin || null,
      p_book_id: params.bookId,
      p_section_id: params.sectionId,
      p_answers: params.answers,
      p_status: params.status,
      p_time_spent_seconds: Math.max(0, Math.round(params.timeSpentSeconds)),
    });
    if (error) throw new Error(error.message);
    const wrapped = data as { submission: ReadingSubmissionRecord };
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
    return data as VocabCardRecord;
  },

  async seedEllisIslandBook(teacherId: string): Promise<{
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
  },

  async importReadingBookBulk(
    teacherId: string,
    draft: ParsedReadingBookDraft,
    targetBookId?: string | null
  ): Promise<{
    book: ReadingBookRecord;
    sectionsAdded: number;
    activitiesAdded: number;
  }> {
    if (!useLiveSupabase()) {
      const { demoImportReadingBookBulk } = await loadDemoStore();
      return demoImportReadingBookBulk(draft, targetBookId);
    }

    const sb = getSupabaseClient()!;
    let createdNewBookId: string | null = null;
    let book: ReadingBookRecord;
    let baseSortOrder = 0;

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
      const { data: existingSecs, error: sErr } = await sb
        .from('reading_sections')
        .select('sort_order')
        .eq('book_id', book.id);
      if (sErr) throw new Error(sErr.message);
      baseSortOrder = ((existingSecs ?? []) as Array<{ sort_order: number }>).reduce(
        (max, s) => Math.max(max, s.sort_order ?? 0),
        0
      );
    } else {
      const { data: insertedBook, error: insErr } = await sb
        .from('reading_books')
        .insert({
          teacher_id: teacherId,
          title: draft.title.trim() || 'Sách Đọc mở rộng mới',
          level: draft.level.trim() || 'Graded Reader • A2 / B1',
          description: draft.description.trim() || null,
          cover_url: null,
          status: 'draft',
          show_answers_after_submit: true,
          assigned_student_ids: [],
        })
        .select()
        .single();
      if (insErr || !insertedBook) {
        throw new Error(insErr?.message || 'Không thể tạo bản ghi sách mới.');
      }
      book = insertedBook as ReadingBookRecord;
      createdNewBookId = book.id;
    }

    try {
      const sectionRows = draft.sections.map((sec, idx) => ({
        book_id: book.id,
        category: sec.category,
        title: sec.title.trim() || `Section ${baseSortOrder + idx + 1}`,
        sort_order: baseSortOrder + idx + 1,
        is_unlocked: sec.is_unlocked !== false,
      }));

      const { data: insertedSecs, error: secErr } = await sb
        .from('reading_sections')
        .insert(sectionRows)
        .select();
      if (secErr || !insertedSecs) {
        throw new Error(secErr?.message || 'Không thể lưu danh sách chương/mục.');
      }

      const sortedInsertedSecs = (insertedSecs as ReadingSectionRecord[]).sort(
        (a, b) => a.sort_order - b.sort_order
      );

      const activityRows: Array<Record<string, unknown>> = [];
      draft.sections.forEach((secDraft, sIdx) => {
        const dbSec = sortedInsertedSecs[sIdx];
        if (!dbSec) return;
        secDraft.activities.forEach((actDraft, aIdx) => {
          activityRows.push({
            section_id: dbSec.id,
            sort_order: aIdx + 1,
            title: actDraft.title.trim() || `Exercise ${aIdx + 1}`,
            instruction: actDraft.instruction.trim(),
            activity_type: actDraft.activity_type,
            grading_mode: actDraft.grading_mode,
            payload: actDraft.payload,
            answer_key: actDraft.answer_key ?? null,
          });
        });
      });

      if (activityRows.length > 0) {
        const { error: actErr } = await sb
          .from('reading_activities')
          .insert(activityRows);
        if (actErr) {
          throw new Error(actErr.message);
        }
      }

      return {
        book,
        sectionsAdded: sortedInsertedSecs.length,
        activitiesAdded: activityRows.length,
      };
    } catch (err) {
      if (createdNewBookId) {
        await sb.from('reading_books').delete().eq('id', createdNewBookId);
      }
      throw err;
    }
  },

  async upsertReadingBook(
    teacherId: string,
    book: Omit<ReadingBookRecord, 'id' | 'created_at'> & { id?: string }
  ): Promise<ReadingBookRecord> {
    if (!useLiveSupabase()) {
      const { demoUpsertReadingBook } = await loadDemoStore();
      return demoUpsertReadingBook(book);
    }
    const sb = getSupabaseClient()!;
    const payload = {
      teacher_id: teacherId,
      title: book.title.trim(),
      level: book.level ?? null,
      description: book.description ?? null,
      cover_url: book.cover_url ?? null,
      status: book.status,
      show_answers_after_submit: book.show_answers_after_submit ?? true,
      assigned_student_ids: book.assigned_student_ids ?? [],
    };
    if (book.id) {
      const { data, error } = await sb
        .from('reading_books')
        .update(payload)
        .eq('id', book.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as ReadingBookRecord;
    }
    const { data, error } = await sb
      .from('reading_books')
      .insert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ReadingBookRecord;
  },

  async deleteReadingBook(bookId: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoDeleteReadingBook } = await loadDemoStore();
      demoDeleteReadingBook(bookId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('reading_books').delete().eq('id', bookId);
    if (error) throw new Error(error.message);
  },

  async upsertReadingSection(
    section: Omit<ReadingSectionRecord, 'id'> & { id?: string }
  ): Promise<ReadingSectionRecord> {
    if (!useLiveSupabase()) {
      const { demoUpsertReadingSection } = await loadDemoStore();
      return demoUpsertReadingSection(section);
    }
    const sb = getSupabaseClient()!;
    const payload = {
      book_id: section.book_id,
      category: section.category,
      title: section.title.trim(),
      sort_order: section.sort_order,
      is_unlocked: section.is_unlocked,
    };
    if (section.id) {
      const { data, error } = await sb
        .from('reading_sections')
        .update(payload)
        .eq('id', section.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as ReadingSectionRecord;
    }
    const { data, error } = await sb
      .from('reading_sections')
      .insert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ReadingSectionRecord;
  },

  async deleteReadingSection(sectionId: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoDeleteReadingSection } = await loadDemoStore();
      demoDeleteReadingSection(sectionId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('reading_sections').delete().eq('id', sectionId);
    if (error) throw new Error(error.message);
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
    }) as BulkApplyReadingAnswerKeyResult;
  },

  async reviewReadingSubmission(params: {
    submissionId: string;
    teacherFeedback: string;
    teacherItemNotes: ReadingTeacherItemNotesMap;
    manualEvaluations?: Record<string, ReadingManualEvaluationEntry>;
    gradingStatus?: ReadingSubmissionGradingStatus;
    redoRequired?: boolean;
  }): Promise<ReadingSubmissionRecord> {
    const nowIso = new Date().toISOString();
    setLocalReviewedAt('reading', params.submissionId, nowIso);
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
      return rpcRes.data as ReadingSubmissionRecord;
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
};
