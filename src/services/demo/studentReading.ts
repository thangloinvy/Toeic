import { loadDemoSnapshot, makeId, saveDemoSnapshot } from './storage';
import { firstMissingCorrection } from '../../utils/trueFalse';
import { studentWave } from '../../utils/studentDelivery';
import { canAccessDemoWorksheet, isWorksheetBook } from '../../utils/classWorksheet';
import { calculateReadingWpm } from '../../utils/readingWpmHelper';
import { extractReadingFeedbackPreview } from '../modules/feedbackReceiptService';
import { readingActivityForStudent } from '../../utils/readingActivityVisibility';
import { localDialogues, maskLocalDialogues, matchesDialogue, type DialogueAnswer } from '../../components/reading/dialogueExerciseModel';
import { isReadingSubmissionCompleted } from '../../utils/readingProgressHelper';
import { ReadingActivityRecord, ReadingBookRecord, ReadingStudentActivityAnswer, ReadingSubmissionGradingStatus, ReadingSubmissionRecord, StudentReadingBookDetailPayload, StudentReadingBookSummary } from '../../types';
import { evaluateReadingSection } from '../../utils/readingEngine';
import { isSubmissionRedoPendingForStudent } from '../../utils/readingFeedbackCodec';

// ============================================================================
// EXTENSIVE READING — DEMO SANDBOX STORE
// ============================================================================
function isBookAssignedToStudent(
  book: ReadingBookRecord,
  studentId: string,
  submittedBookIds?: ReadonlySet<string>
): boolean {
  const assigned = book.assigned_student_ids ?? [];
  return assigned.includes(studentId) || Boolean(submittedBookIds?.has(book.id));
}

export function demoGetStudentReadingBooks(pin: string): StudentReadingBookSummary[] {
  const snap = loadDemoSnapshot();
  const student = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === pin.trim().toUpperCase()
  );

  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const isTestStu = Boolean(student.is_test_student || student.is_demo_account);
  const allSubs = (snap.readingSubmissions ?? []).filter((sub) => sub.student_id === student.id);
  const submittedBookIds = new Set(allSubs.map((sub) => sub.book_id));
  const books = (snap.readingBooks ?? []).filter(
    (b) =>
      b.status === 'published' &&
      (isWorksheetBook(b) || b.wave_only || studentWave(snap, 'reading', b.id, student.id).managed
        ? canAccessDemoWorksheet(snap, b, student.id)
        : isTestStu || isBookAssignedToStudent(b, student.id, submittedBookIds))
  );
  const allSections = snap.readingSections ?? [];

  return books.map((book) => {
    const bSections = allSections
      .filter((s) => s.book_id === book.id && (!isWorksheetBook(book) || s.is_unlocked !== false))
      .sort((a, b) => a.sort_order - b.sort_order);
    const visibleIds = new Set(bSections.map(s => s.id));
    const bSubs = allSubs.filter((sub) => visibleIds.has(sub.section_id));
    const completedSet = new Set(
      bSubs
        .filter((sub) => isReadingSubmissionCompleted(sub))
        .map((sub) => sub.section_id)
    );
    const nextIdxRaw = bSections.findIndex((s) => !completedSet.has(s.id));
    const nextSec = nextIdxRaw >= 0 ? bSections[nextIdxRaw] : null;
    const sectionTitlesById: Record<string, string> = {};
    bSections.forEach((s) => {
      sectionTitlesById[s.id] = s.title;
    });
    const teacherNotesBySubId: NonNullable<
      StudentReadingBookSummary['teacher_notes_by_submission_id']
    > = {};
    bSubs.forEach((sub) => {
      teacherNotesBySubId[sub.id] = {
        section_id: sub.section_id,
        section_title: sectionTitlesById[sub.section_id] ?? '',
        teacher_feedback: sub.teacher_feedback ?? null,
        teacher_item_notes: (sub.teacher_item_notes ?? null) as Record<string, unknown> | null,
      };
    });
    const redoSubs = bSubs.filter((sub) => isSubmissionRedoPendingForStudent(sub));
    const redoTitles = redoSubs
      .map((rs) => bSections.find((s) => s.id === rs.section_id)?.title)
      .filter((t): t is string => Boolean(t));
    const latestRedoNote =
      redoSubs.find((rs) => rs.teacher_feedback?.trim())?.teacher_feedback ?? null;
    const latestAnyNote =
      latestRedoNote ||
      bSubs
        .toSorted((a, b) =>
          (b.reviewed_at || b.updated_at).localeCompare(a.reviewed_at || a.updated_at)
        )
        .map((sub) =>
          extractReadingFeedbackPreview(
            sub.teacher_feedback,
            sub.teacher_item_notes as Record<string, unknown> | undefined
          )
        )
        .find(Boolean) ||
      null;
    const completedCount = bSections.filter((s) => completedSet.has(s.id)).length;
    return {
      book: { ...book, assigned_student_ids: [student.id] },
      due_at: studentWave(snap, 'reading', book.id, student.id).wave?.due_at,
      total_sections: bSections.length,
      completed_sections: completedCount,
      reviewed_sections: bSubs.filter((sub) => sub.status === 'reviewed').length,
      in_progress_sections: bSubs.filter(
        (sub) => sub.status === 'in_progress' && !completedSet.has(sub.section_id)
      ).length,
      redo_sections: redoSubs.length,
      redo_section_titles: redoTitles,
      latest_teacher_note: latestAnyNote,
      next_section_index: nextIdxRaw >= 0 ? nextIdxRaw + 1 : null,
      next_section_title: nextSec?.title ?? null,
      section_titles_by_id: sectionTitlesById,
      teacher_notes_by_submission_id: teacherNotesBySubId,
      section_progress: bSubs.map((sub) => ({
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
    };
  });
}

export function demoGetReadingBookDetail(
  pin: string,
  bookId: string
): StudentReadingBookDetailPayload {
  const snap = loadDemoSnapshot();
  const student = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === pin.trim().toUpperCase()
  );

  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const book = (snap.readingBooks ?? []).find((b) => b.id === bookId);
  if (!book || book.status !== 'published' ||
      ((isWorksheetBook(book) || book.wave_only || studentWave(snap, 'reading', book.id, student.id).managed) && !canAccessDemoWorksheet(snap, book, student.id))) {
    throw new Error('Không tìm thấy cuốn sách hoặc sách chưa được mở.');
  }

  const sections = (snap.readingSections ?? [])
    .filter((s) => s.book_id === book.id)
    .sort((a, b) => a.sort_order - b.sort_order);

  const sectionIds = new Set(sections.map((s) => s.id));
  const submissions = (snap.readingSubmissions ?? []).filter(
    (sub) => sub.book_id === book.id && sub.student_id === student.id
  );

  const submittedSecIds = new Set(
    submissions
      .filter((sub) => sub.status === 'submitted' || sub.status === 'reviewed')
      .map((sub) => sub.section_id)
  );
  const reviewedSecIds = new Set(
    submissions
      .filter(
        (sub) =>
          sub.status === 'reviewed' || sub.grading_status === 'teacher_graded'
      )
      .map((sub) => sub.section_id)
  );

  const rawActivities = (snap.readingActivities ?? [])
    .filter((a) => sectionIds.has(a.section_id))
    .sort((a, b) => a.sort_order - b.sort_order);

  const activities: ReadingActivityRecord[] = rawActivities.map((act) => {
    return readingActivityForStudent(act, book, submittedSecIds.has(act.section_id), reviewedSecIds.has(act.section_id));
  });

  return {
    book,
    sections,
    activities: isWorksheetBook(book) ? activities : maskLocalDialogues(activities, localDialogues(rawActivities),
      Object.assign({}, ...submissions.map(sub => sub.answers))),
    submissions,
  };
}

export function demoCheckReadingDialogue(pin: string, bookId: string, id: string, answer: DialogueAnswer) {
  const { sections } = demoGetReadingBookDetail(pin, bookId);
  const rows = (loadDemoSnapshot().readingActivities ?? []).filter(a =>
    sections.some(s => s.id === a.section_id && s.is_unlocked !== false));
  return matchesDialogue(localDialogues(rows).get(id), answer);
}

export function demoSaveStudentReadingSection(params: {
  expectedVersion?: string | null;
  pin: string;
  bookId: string;
  sectionId: string;
  answers: Record<string, ReadingStudentActivityAnswer>;
  status: 'in_progress' | 'submitted';
  timeSpentSeconds: number;
  readingDurationSeconds?: number;
  readingWpm?: number;
}): ReadingSubmissionRecord {
  const snap = loadDemoSnapshot();
  const student = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === params.pin.trim().toUpperCase()
  );
  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const book = snap.readingBooks?.find(b => b.id === params.bookId);
  if (book && (isWorksheetBook(book) || book.wave_only || studentWave(snap, 'reading', book.id, student.id).managed) && !canAccessDemoWorksheet(snap, book, student.id)) {
    throw new Error('Phiếu này chưa được giao cho bạn.');
  }
  const section = (snap.readingSections ?? []).find(
    (s) => s.id === params.sectionId && s.book_id === params.bookId
  );
  if (!section) {
    throw new Error('Không tìm thấy mục đọc hiểu.');
  }
  if (!section.is_unlocked) {
    throw new Error('Mục này đang được giáo viên khóa tạm thời.');
  }

  const secActivities = (snap.readingActivities ?? []).filter(
    (a) => a.section_id === params.sectionId
  );
  if (params.status === 'submitted' && firstMissingCorrection(secActivities, params.answers)) {
    throw new Error('Em cần viết lại các câu đã chọn False trước khi nộp bài.');
  }
  const evalRes = evaluateReadingSection(secActivities, params.answers);

  const existingList = snap.readingSubmissions ?? [];
  const existing = existingList.find(
    (sub) => sub.student_id === student.id && sub.section_id === params.sectionId
  );

  const version = existing && (existing.status !== 'in_progress' || existing.submitted_at)
    ? existing.updated_at ?? existing.submitted_at ?? null : null;
  if (params.status === 'submitted' && params.expectedVersion !== undefined && params.expectedVersion !== version) {
    throw new Error('Bài đã thay đổi ở phiên khác. Hãy tải lại và kiểm tra trước khi nộp.');
  }
  if (params.status === 'in_progress' && existing && (
    existing.status !== 'in_progress' || existing.submitted_at || existing.teacher_reviewed_at ||
    existing.reviewed_at || existing.grading_status === 'teacher_graded'
  )) {
    throw new Error('Bài đã được nộp. Bản nháp này chưa được lưu lên máy chủ.');
  }

  const incomingDuration = Math.max(0, Math.round(params.readingDurationSeconds ?? 0));
  const computedWpm =
    (section.word_count ?? 0) > 0 && incomingDuration >= 5
      ? calculateReadingWpm(section.word_count ?? 0, incomingDuration)
      : Math.min(1200, Math.max(0, Math.round(params.readingWpm ?? 0)));
  const resolvedDuration =
    incomingDuration > 0 ? incomingDuration : existing?.reading_duration_seconds ?? 0;
  const resolvedWpm =
    incomingDuration > 0 && computedWpm > 0
      ? computedWpm
      : computedWpm > 0 && (existing?.reading_wpm ?? 0) === 0
        ? computedWpm
        : existing?.reading_wpm ?? 0;

  const nowIso = new Date(Math.max(Date.now(), (Date.parse(version ?? '') || 0) + 1)).toISOString();
  const nextGradingStatus: ReadingSubmissionGradingStatus =
    evalRes.hasManualReviewItems ? 'pending_review' : 'auto_graded';
  const existingRedoRequired = Boolean(
    existing?.teacher_item_notes &&
      typeof existing.teacher_item_notes === 'object' &&
      (existing.teacher_item_notes as Record<string, unknown>).__meta_workflow &&
      ((existing.teacher_item_notes as Record<string, { redo_required?: boolean }>).__meta_workflow?.redo_required === true)
  );
  // Adding evidence to an existing answer is not a new graded attempt.
  const serialize = (value: unknown) =>
    JSON.stringify(value, (_, field) => field && typeof field === 'object' && !Array.isArray(field)
      ? Object.fromEntries(Object.entries(field).sort(([a], [b]) => a.localeCompare(b))) : field);
  const gradedAnswers = (values: ReadingSubmissionRecord['answers']) =>
    serialize(Object.fromEntries(Object.entries(values).filter(([key]) => !key.startsWith('__ms_remediation__'))));
  const revised = existing && params.status === 'submitted' &&
    (existing.status !== 'in_progress' || existing.submitted_at) &&
    (gradedAnswers(existing.answers) !== gradedAnswers(params.answers) ||
      (existing.status === 'reviewed' && existingRedoRequired));
  const retainedNotes: ReadingSubmissionRecord['teacher_item_notes'] = {};
  const retainedGrades: NonNullable<ReadingSubmissionRecord['manual_evaluations']> = {};
  if (revised) {
    snap.readingRevisions = [...(snap.readingRevisions ?? []), existing];
    if (existingRedoRequired) retainedNotes.__meta_workflow = existing.teacher_item_notes.__meta_workflow;
    for (const [id, answer] of Object.entries(params.answers)) {
      if (id.startsWith('__') || serialize(answer) !== serialize(existing.answers[id])) continue;
      const grade = existing.manual_evaluations?.[id];
      if (grade) retainedGrades[id] = grade;
      for (const [key, note] of Object.entries(existing.teacher_item_notes ?? {})) {
        if (key === id || key === '__graded_ex__' + id || key.startsWith('__q__' + id + '__')) retainedNotes[key] = note;
      }
    }
  }
  const preserveReviewed = existing && !revised &&
    (existing.status === 'reviewed' || existing.grading_status === 'teacher_graded');
  const saved: ReadingSubmissionRecord = existing
    ? {
        ...existing,
        ...(revised ? {
          reviewed_at: null, teacher_reviewed_at: null,
          teacher_feedback: null, manual_evaluations: retainedGrades, teacher_item_notes: retainedNotes,
        } : {}),
        answers: params.answers,
        auto_score: evalRes.autoScore,
        auto_total: evalRes.autoTotal,
        status: preserveReviewed ? existing.status : params.status,
        grading_status: preserveReviewed
          ? existing.grading_status ?? 'teacher_graded'
          : params.status === 'submitted'
            ? existingRedoRequired ? 'pending_review' : nextGradingStatus
            : existing.grading_status ?? 'auto_graded',
        time_spent_seconds: Math.max(existing.time_spent_seconds ?? 0, params.timeSpentSeconds),
        reading_duration_seconds: resolvedDuration,
        reading_wpm: resolvedWpm,
        submitted_at:
          !preserveReviewed && params.status === 'submitted'
            ? nowIso
            : existing.submitted_at,
        updated_at: nowIso,
      }
    : {
        id: makeId('rsub'),
        student_id: student.id,
        book_id: params.bookId,
        section_id: params.sectionId,
        answers: params.answers,
        auto_score: evalRes.autoScore,
        auto_total: evalRes.autoTotal,
        status: params.status,
        grading_status: nextGradingStatus,
        manual_evaluations: {},
        time_spent_seconds: Math.max(0, params.timeSpentSeconds),
        reading_duration_seconds: resolvedDuration,
        reading_wpm: resolvedWpm,
        teacher_feedback: null,
        teacher_item_notes: {},
        submitted_at: params.status === 'submitted' ? nowIso : null,
        reviewed_at: null,
        updated_at: nowIso,
      };

  snap.readingSubmissions = existing
    ? existingList.map((s) => (s.id === existing.id ? saved : s))
    : [saved, ...existingList];

  saveDemoSnapshot(snap);
  return saved;
}
