import { loadDemoSnapshot, saveDemoSnapshot, makeId } from './storage';
import type { WorksheetTarget } from '../../utils/classWorksheet';
import { buildEllisIslandSeedBundle } from '../../data/ellisIslandSeed';
import { ParsedReadingBookDraft } from '../../utils/readingBulkParser';
import { ReadingActivityPayload, ReadingActivityRecord, ReadingActivityType, ReadingAnswerKey, ReadingBookRecord, ReadingGradingMode, ReadingManualEvaluationEntry, ReadingPossibleAnswersRef, ReadingSectionCategory, ReadingSectionRecord, ReadingSubmissionGradingStatus, ReadingSubmissionRecord, ReadingTeacherItemNotesMap } from '../../types';
import { evaluateReadingSection } from '../../utils/readingEngine';

export function demoSeedEllisIslandBook(): ReadingBookRecord {
  const snap = loadDemoSnapshot();
  const existing = (snap.readingBooks ?? []).find(
    (b) => b.title.trim().toLowerCase() === 'ellis island'
  );
  if (existing) return existing;

  const seed = buildEllisIslandSeedBundle();
  snap.readingBooks = [seed.book, ...(snap.readingBooks ?? [])];
  snap.readingSections = [...(snap.readingSections ?? []), ...seed.sections];
  snap.readingActivities = [...(snap.readingActivities ?? []), ...seed.activities];
  saveDemoSnapshot(snap);
  return seed.book;
}

export function demoImportReadingBookBulk(
  draft: ParsedReadingBookDraft,
  targetBookId?: string | null,
  options?: {
    mergeMode?: 'append' | 'replace';
    worksheet?: WorksheetTarget;
    contentKind?: 'reading_book' | 'worksheet';
  }
): {
  book: ReadingBookRecord;
  sectionsAdded: number;
  activitiesAdded: number;
  firstSectionId: string | null;
} {
  const snap = loadDemoSnapshot();
  const books = snap.readingBooks ?? [];
  let sections = snap.readingSections ?? [];
  let activities = snap.readingActivities ?? [];
  let submissions = snap.readingSubmissions ?? [];

  let book: ReadingBookRecord;
  let baseSortOrder = 0;

  if (targetBookId) {
    const existing = books.find((b) => b.id === targetBookId);
    if (!existing) {
      throw new Error('Không tìm thấy cuốn sách đích để thêm chương mới.');
    }
    book = existing;
    if (options?.mergeMode === 'replace') {
      const removedSecIds = new Set(
        sections.filter((s) => s.book_id === existing.id).map((s) => s.id)
      );
      sections = sections.filter((s) => s.book_id !== existing.id);
      activities = activities.filter((a) => !removedSecIds.has(a.section_id));
      submissions = submissions.filter((sub) => !removedSecIds.has(sub.section_id));
      baseSortOrder = 0;
    } else {
      const existingBookSecs = sections.filter((s) => s.book_id === existing.id);
      baseSortOrder = existingBookSecs.reduce(
        (max, s) => Math.max(max, s.sort_order),
        0
      );
    }
  } else {
    const isWorksheetDraft = options?.contentKind === 'worksheet' || Boolean(options?.worksheet);
    book = {
      id: makeId('rb'),
      title: draft.title.trim() || (isWorksheetDraft ? 'Phiếu bài tập mới' : 'Sách Đọc mở rộng mới'),
      level: draft.level.trim() || (isWorksheetDraft ? null : 'Graded Reader • A2 / B1'),
      description: draft.description.trim() || null,
      cover_url: draft.cover_url?.trim() || null,
      status: 'draft',
      show_answers_after_submit: true,
      worksheet_class_id: options?.worksheet?.classId,
      content_kind: options?.contentKind ?? (options?.worksheet ? 'worksheet' : 'reading_book'),
      assigned_student_ids: options?.worksheet?.studentIds ?? [],
      created_at: new Date().toISOString(),
    };
    snap.readingBooks = [book, ...books];
  }

  const newSections: ReadingSectionRecord[] = [];
  const newActivities: ReadingActivityRecord[] = [];

  draft.sections.forEach((secDraft, sIdx) => {
    const secId = makeId('rs');
    newSections.push({
      id: secId,
      book_id: book.id,
      category: secDraft.category,
      title: secDraft.title.trim() || `Section ${baseSortOrder + sIdx + 1}`,
      sort_order: baseSortOrder + sIdx + 1,
      is_unlocked: secDraft.is_unlocked !== false,
      content_markdown: secDraft.content_markdown ?? null,
      word_count: secDraft.word_count ?? 0,
    });

    secDraft.activities.forEach((actDraft, aIdx) => {
      newActivities.push({
        id: makeId('ra'),
        section_id: secId,
        sort_order: aIdx + 1,
        title: actDraft.title.trim() || `Exercise ${aIdx + 1}`,
        instruction: actDraft.instruction.trim(),
        activity_type: actDraft.activity_type,
        grading_mode: actDraft.grading_mode,
        payload: actDraft.payload,
        answer_key: actDraft.answer_key ?? null,
        item_explanations: actDraft.item_explanations ?? {},
      });
    });
  });

  snap.readingSections = [...sections, ...newSections];
  snap.readingActivities = [...activities, ...newActivities];
  snap.readingSubmissions = submissions;
  saveDemoSnapshot(snap);

  return {
    book,
    sectionsAdded: newSections.length,
    activitiesAdded: newActivities.length,
    firstSectionId: newSections[0]?.id ?? null,
  };
}

export function demoUpsertReadingBook(
  book: Omit<ReadingBookRecord, 'id' | 'created_at'> & { id?: string }
): ReadingBookRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingBooks ?? [];
  if (book.id) {
    const prev = list.find((b) => b.id === book.id);
    if (prev) {
      const updated: ReadingBookRecord = { ...prev, ...book, id: prev.id };
      snap.readingBooks = list.map((b) => (b.id === prev.id ? updated : b));
      saveDemoSnapshot(snap);
      return updated;
    }
  }
  const created: ReadingBookRecord = {
    id: book.id || makeId('rb'),
    title: book.title.trim(),
    author: book.author?.trim() || null,
    level: book.level ?? null,
    description: book.description ?? null,
    cover_url: book.cover_url ?? null,
    story_scene_url: book.story_scene_url?.trim() || null,
    story_scene_layers: book.story_scene_layers ?? null,
    audio_url: book.audio_url ?? null,
    status: book.status,
    show_answers_after_submit: book.show_answers_after_submit ?? true,
    assigned_student_ids: book.assigned_student_ids ?? [],
    created_at: new Date().toISOString(),
  };
  snap.readingBooks = [created, ...list];
  saveDemoSnapshot(snap);
  return created;
}

export function demoUpdateReadingBookAssignedStudents(
  bookId: string,
  assignedStudentIds: string[]
): ReadingBookRecord {
  const snap = loadDemoSnapshot();
  const cleanIds = Array.from(
    new Set(assignedStudentIds.map((id) => id.trim()).filter(Boolean))
  );
  const list = snap.readingBooks ?? [];
  const prev = list.find((b) => b.id === bookId);
  if (!prev) {
    throw new Error('Không tìm thấy sách đọc mở rộng trong dữ liệu demo.');
  }
  const updated: ReadingBookRecord = {
    ...prev,
    assigned_student_ids: cleanIds,
  };
  snap.readingBooks = list.map((b) => (b.id === bookId ? updated : b));
  saveDemoSnapshot(snap);
  return updated;
}

export function demoDeleteReadingBook(bookId: string): void {
  const snap = loadDemoSnapshot();
  const secIds = new Set(
    (snap.readingSections ?? []).filter((s) => s.book_id === bookId).map((s) => s.id)
  );
  snap.readingBooks = (snap.readingBooks ?? []).filter((b) => b.id !== bookId);
  snap.readingSections = (snap.readingSections ?? []).filter((s) => s.book_id !== bookId);
  snap.readingActivities = (snap.readingActivities ?? []).filter(
    (a) => !secIds.has(a.section_id)
  );
  snap.readingSubmissions = (snap.readingSubmissions ?? []).filter(
    (sub) => sub.book_id !== bookId
  );
  saveDemoSnapshot(snap);
}

export function demoUpsertReadingSection(
  section: Omit<ReadingSectionRecord, 'id'> & { id?: string }
): ReadingSectionRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingSections ?? [];
  if (section.id) {
    const prev = list.find((s) => s.id === section.id);
    if (prev) {
      const updated: ReadingSectionRecord = { ...prev, ...section, id: prev.id };
      snap.readingSections = list.map((s) => (s.id === prev.id ? updated : s));
      saveDemoSnapshot(snap);
      return updated;
    }
  }
  const maxSort = list
    .filter((s) => s.book_id === section.book_id)
    .reduce((mx, s) => Math.max(mx, s.sort_order), 0);
  const created: ReadingSectionRecord = {
    id: section.id || makeId('rs'),
    book_id: section.book_id,
    category: section.category,
    title: section.title.trim(),
    sort_order:
      section.sort_order && section.sort_order > 0 ? section.sort_order : maxSort + 1,
    is_unlocked: section.is_unlocked,
    content_markdown: section.content_markdown ?? null,
    word_count: section.word_count ?? 0,
    audio_url: section.audio_url ?? null,
    audio_start_sec: section.audio_start_sec ?? null,
    audio_end_sec: section.audio_end_sec ?? null,
  };
  snap.readingSections = [...list, created];
  saveDemoSnapshot(snap);
  return created;
}

export function demoDeleteReadingSection(sectionId: string): void {
  const snap = loadDemoSnapshot();
  snap.readingSections = (snap.readingSections ?? []).filter((s) => s.id !== sectionId);
  snap.readingActivities = (snap.readingActivities ?? []).filter(
    (a) => a.section_id !== sectionId
  );
  snap.readingSubmissions = (snap.readingSubmissions ?? []).filter(
    (sub) => sub.section_id !== sectionId
  );
  saveDemoSnapshot(snap);
}

export function demoDeleteAllBookSections(bookId: string): void {
  const snap = loadDemoSnapshot();
  const removedSecIds = new Set(
    (snap.readingSections ?? []).filter((s) => s.book_id === bookId).map((s) => s.id)
  );
  snap.readingSections = (snap.readingSections ?? []).filter(
    (s) => s.book_id !== bookId
  );
  snap.readingActivities = (snap.readingActivities ?? []).filter(
    (a) => !removedSecIds.has(a.section_id)
  );
  snap.readingSubmissions = (snap.readingSubmissions ?? []).filter(
    (sub) => sub.book_id !== bookId && !removedSecIds.has(sub.section_id)
  );
  saveDemoSnapshot(snap);
}

export function demoReorderReadingSections(
  bookId: string,
  orderedSectionIds: string[]
): void {
  const snap = loadDemoSnapshot();
  const orderMap = new Map(orderedSectionIds.map((id, idx) => [id, idx + 1]));
  snap.readingSections = (snap.readingSections ?? []).map((sec) => {
    if (sec.book_id !== bookId) return sec;
    const nextOrder = orderMap.get(sec.id);
    return nextOrder !== undefined ? { ...sec, sort_order: nextOrder } : sec;
  });
  saveDemoSnapshot(snap);
}

export function demoSafeDeleteReadingSections(
  bookId: string,
  candidateSectionIds: string[]
): { deletedCount: number; skippedProtectedCount: number; remainingCount: number } {
  const snap = loadDemoSnapshot();
  const subs = snap.readingSubmissions ?? [];
  const protectedIds = new Set(
    subs.filter((s) => s.book_id === bookId).map((s) => s.section_id)
  );
  const candidateSet = new Set(candidateSectionIds);
  const safeDeleteSet = new Set<string>();
  let skippedProtectedCount = 0;

  for (const id of candidateSet) {
    if (protectedIds.has(id)) {
      skippedProtectedCount += 1;
    } else {
      safeDeleteSet.add(id);
    }
  }

  let deletedCount = 0;
  const remainingSections = (snap.readingSections ?? [])
    .filter((s) => {
      if (s.book_id === bookId && safeDeleteSet.has(s.id)) {
        deletedCount += 1;
        return false;
      }
      return true;
    })
    .sort((a, b) => a.sort_order - b.sort_order);

  let seq = 1;
  snap.readingSections = remainingSections.map((s) =>
    s.book_id === bookId ? { ...s, sort_order: seq++ } : s
  );
  snap.readingActivities = (snap.readingActivities ?? []).filter(
    (a) => !safeDeleteSet.has(a.section_id)
  );
  saveDemoSnapshot(snap);

  return {
    deletedCount,
    skippedProtectedCount,
    remainingCount: (snap.readingSections ?? []).filter((s) => s.book_id === bookId)
      .length,
  };
}

export function demoSafeMoveReadingSectionsToNewBook(
  sourceBookId: string,
  candidateSectionIds: string[],
  newBookTitle: string
): { newBook: ReadingBookRecord; movedCount: number; skippedProtectedCount: number } {
  const snap = loadDemoSnapshot();
  const subs = snap.readingSubmissions ?? [];
  const protectedIds = new Set(
    subs.filter((s) => s.book_id === sourceBookId).map((s) => s.section_id)
  );

  const uniqueCandidates = Array.from(new Set(candidateSectionIds));
  const safeSet = new Set<string>();
  let skippedProtectedCount = 0;
  for (const id of uniqueCandidates) {
    if (protectedIds.has(id)) {
      skippedProtectedCount += 1;
    } else {
      safeSet.add(id);
    }
  }

  const targetSecs = (snap.readingSections ?? [])
    .filter((s) => s.book_id === sourceBookId && safeSet.has(s.id))
    .sort((a, b) => a.sort_order - b.sort_order);

  if (targetSecs.length === 0) {
    throw new Error('Không có mục nào chưa có bài làm để tách sang sách mới.');
  }

  const newBook: ReadingBookRecord = {
    id: `rb-${Date.now().toString(36)}`,
    title: newBookTitle.trim() || 'Sách tách từ bản nhập nhầm',
    level: 'Graded Reader • A2 / B1',
    description: null,
    cover_url: null,
    status: 'draft',
    show_answers_after_submit: true,
    assigned_student_ids: [],
    created_at: new Date().toISOString(),
  };

  let movedOrder = 1;
  let sourceOrder = 1;
  snap.readingSections = (snap.readingSections ?? [])
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((sec) => {
      if (sec.book_id !== sourceBookId) return sec;
      if (safeSet.has(sec.id)) {
        return { ...sec, book_id: newBook.id, sort_order: movedOrder++ };
      }
      return { ...sec, sort_order: sourceOrder++ };
    });

  snap.readingBooks = [...(snap.readingBooks ?? []), newBook];
  saveDemoSnapshot(snap);

  return {
    newBook,
    movedCount: targetSecs.length,
    skippedProtectedCount,
  };
}

export function demoUpsertReadingActivity(
  activity: Omit<ReadingActivityRecord, 'id'> & { id?: string }
): ReadingActivityRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingActivities ?? [];
  let saved: ReadingActivityRecord;

  if (activity.id && list.some((a) => a.id === activity.id)) {
    const prev = list.find((a) => a.id === activity.id)!;
    saved = {
      ...prev,
      ...activity,
      id: prev.id,
    };
    snap.readingActivities = list.map((a) => (a.id === prev.id ? saved : a));
  } else {
    const nextSort =
      activity.sort_order ??
      list
        .filter((a) => a.section_id === activity.section_id)
        .reduce((mx, a) => Math.max(mx, a.sort_order), 0) + 1;
    saved = {
      id: activity.id || makeId('ra'),
      section_id: activity.section_id,
      sort_order: nextSort,
      title: activity.title ?? null,
      instruction: activity.instruction.trim() || 'Answer the questions below.',
      activity_type: activity.activity_type,
      grading_mode: activity.grading_mode,
      payload: activity.payload,
      answer_key: activity.answer_key ?? null,
      item_explanations: activity.item_explanations ?? {},
      possible_answers: activity.possible_answers ?? null,
      teacher_reference: activity.teacher_reference ?? null,
      allow_student_reference: Boolean(activity.allow_student_reference),
    };
    snap.readingActivities = [...list, saved];
  }

  const secActivities = snap.readingActivities.filter(
    (a) => a.section_id === saved.section_id
  );
  snap.readingSubmissions = (snap.readingSubmissions ?? []).map((sub) => {
    if (sub.section_id !== saved.section_id) return sub;
    const evalRes = evaluateReadingSection(secActivities, sub.answers);
    return {
      ...sub,
      auto_score: evalRes.autoScore,
      auto_total: evalRes.autoTotal,
    };
  });

  saveDemoSnapshot(snap);
  return saved;
}

export function demoDeleteReadingActivity(activityId: string): void {
  const snap = loadDemoSnapshot();
  const target = (snap.readingActivities ?? []).find((a) => a.id === activityId);
  snap.readingActivities = (snap.readingActivities ?? []).filter(
    (a) => a.id !== activityId
  );

  if (target) {
    const secActivities = snap.readingActivities.filter(
      (a) => a.section_id === target.section_id
    );
    snap.readingSubmissions = (snap.readingSubmissions ?? []).map((sub) => {
      if (sub.section_id !== target.section_id) return sub;
      const evalRes = evaluateReadingSection(secActivities, sub.answers);
      return {
        ...sub,
        auto_score: evalRes.autoScore,
        auto_total: evalRes.autoTotal,
      };
    });
  }

  saveDemoSnapshot(snap);
}

export function demoUpdateReadingActivityAnswerKey(
  activityId: string,
  answerKey: ReadingAnswerKey
): ReadingActivityRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingActivities ?? [];
  const target = list.find((a) => a.id === activityId);
  if (!target) throw new Error('Không tìm thấy bài tập.');
  const updated: ReadingActivityRecord = { ...target, answer_key: answerKey };
  snap.readingActivities = list.map((a) => (a.id === activityId ? updated : a));

  // Đồng bộ chấm lại tự động các bài nộp hiện có của section này!
  const secActivities = snap.readingActivities.filter(
    (a) => a.section_id === updated.section_id
  );
  snap.readingSubmissions = (snap.readingSubmissions ?? []).map((sub) => {
    if (sub.section_id !== updated.section_id) return sub;
    const evalRes = evaluateReadingSection(secActivities, sub.answers);
    return {
      ...sub,
      auto_score: evalRes.autoScore,
      auto_total: evalRes.autoTotal,
    };
  });

  saveDemoSnapshot(snap);
  return updated;
}

export function demoBulkApplyReadingAnswerKeys(params: {
  bookId: string;
  items: Array<{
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
  }>;
  regradeAuto?: boolean;
}): {
  updated_count: number;
  created_sections_count: number;
  created_activities_count: number;
  regraded_submissions_count: number;
} {
  const snap = loadDemoSnapshot();
  const sections = [...(snap.readingSections ?? [])];
  const activities = [...(snap.readingActivities ?? [])];
  const touchedSectionIds = new Set<string>();
  let updatedCount = 0;
  let createdSectionsCount = 0;
  let createdActivitiesCount = 0;

  for (const item of params.items) {
    if (item.action === 'skip') continue;

    if (item.action === 'update_existing' && item.target_activity_id) {
      const idx = activities.findIndex((a) => a.id === item.target_activity_id);
      if (idx >= 0) {
        const cur = activities[idx];
        activities[idx] = {
          ...cur,
          grading_mode: item.grading_mode,
          answer_key: item.answer_key !== undefined ? item.answer_key : cur.answer_key,
          item_explanations:
            item.item_explanations !== undefined
              ? item.item_explanations
              : cur.item_explanations,
          possible_answers:
            item.possible_answers !== undefined
              ? item.possible_answers
              : cur.possible_answers,
          teacher_reference:
            item.teacher_reference !== undefined
              ? item.teacher_reference
              : cur.teacher_reference,
          allow_student_reference:
            item.allow_student_reference !== undefined
              ? item.allow_student_reference
              : cur.allow_student_reference,
        };
        updatedCount += 1;
        touchedSectionIds.add(cur.section_id);
      }
      continue;
    }

    if (item.action === 'scaffold_new') {
      let targetSectionId = item.target_section_id ?? null;
      if (!targetSectionId || !sections.some((s) => s.id === targetSectionId)) {
        const wantedTitle = (item.new_section_title || 'Chapter Check').trim();
        const existingSec = sections.find(
          (s) =>
            s.book_id === params.bookId &&
            s.title.trim().toLowerCase() === wantedTitle.toLowerCase()
        );
        if (existingSec) {
          targetSectionId = existingSec.id;
        } else {
          const maxSort = sections
            .filter((s) => s.book_id === params.bookId)
            .reduce((mx, s) => Math.max(mx, s.sort_order), 0);
          const createdSec: ReadingSectionRecord = {
            id: makeId('rsec'),
            book_id: params.bookId,
            category: item.new_section_category ?? 'chapter_check',
            title: wantedTitle,
            sort_order: maxSort + 1,
            is_unlocked: true,
          };
          sections.push(createdSec);
          targetSectionId = createdSec.id;
          createdSectionsCount += 1;
        }
      }

      const maxActSort = activities
        .filter((a) => a.section_id === targetSectionId)
        .reduce((mx, a) => Math.max(mx, a.sort_order), 0);
      activities.push({
        id: makeId('ract'),
        section_id: targetSectionId,
        sort_order: maxActSort + 1,
        title: item.title ?? null,
        instruction: item.instruction?.trim() || 'Answer the questions below.',
        activity_type: item.activity_type ?? 'short_answer',
        grading_mode: item.grading_mode,
        payload: item.payload ?? { questions: [] },
        answer_key: item.answer_key ?? null,
        item_explanations: item.item_explanations ?? {},
        possible_answers: item.possible_answers ?? null,
        teacher_reference: item.teacher_reference ?? null,
        allow_student_reference: Boolean(item.allow_student_reference),
      });
      createdActivitiesCount += 1;
      touchedSectionIds.add(targetSectionId);
    }
  }

  snap.readingSections = sections;
  snap.readingActivities = activities;

  let regradedCount = 0;
  if ((params.regradeAuto ?? true) && touchedSectionIds.size > 0) {
    snap.readingSubmissions = (snap.readingSubmissions ?? []).map((sub) => {
      if (
        sub.book_id !== params.bookId ||
        !touchedSectionIds.has(sub.section_id) ||
        (sub.status !== 'submitted' && sub.status !== 'reviewed')
      ) {
        return sub;
      }
      const secActs = activities.filter((a) => a.section_id === sub.section_id);
      const evalRes = evaluateReadingSection(secActs, sub.answers ?? {});
      regradedCount += 1;
      return {
        ...sub,
        auto_score: evalRes.autoScore,
        auto_total: evalRes.autoTotal,
        grading_status:
          sub.grading_status === 'teacher_graded'
            ? 'teacher_graded'
            : evalRes.hasManualReviewItems
              ? 'pending_review'
              : 'auto_graded',
      };
    });
  }

  saveDemoSnapshot(snap);
  return {
    updated_count: updatedCount,
    created_sections_count: createdSectionsCount,
    created_activities_count: createdActivitiesCount,
    regraded_submissions_count: regradedCount,
  };
}

export function demoReviewReadingSubmission(params: {
  submissionId: string;
  teacherFeedback: string;
  teacherItemNotes: ReadingTeacherItemNotesMap;
  manualEvaluations?: Record<string, ReadingManualEvaluationEntry>;
  gradingStatus?: ReadingSubmissionGradingStatus;
  redoRequired?: boolean;
}): ReadingSubmissionRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingSubmissions ?? [];
  const target = list.find((s) => s.id === params.submissionId);
  if (!target) throw new Error('Không tìm thấy bài nộp của học sinh.');
  const nowIso = new Date().toISOString();
  const isDraftSave = params.gradingStatus === 'pending_review';
  const updated: ReadingSubmissionRecord = {
    ...target,
    status: isDraftSave
      ? target.status === 'reviewed'
        ? 'reviewed'
        : 'submitted'
      : 'reviewed',
    grading_status: params.gradingStatus ?? 'teacher_graded',
    manual_evaluations: params.manualEvaluations ?? target.manual_evaluations ?? {},
    teacher_feedback: params.teacherFeedback.trim() || null,
    teacher_item_notes: params.teacherItemNotes,
    reviewed_at: isDraftSave ? (target.reviewed_at ?? null) : nowIso,
    teacher_reviewed_at: isDraftSave ? (target.teacher_reviewed_at ?? null) : nowIso,
    updated_at: nowIso,
  };
  snap.readingSubmissions = list.map((s) => (s.id === params.submissionId ? updated : s));
  saveDemoSnapshot(snap);
  return updated;
}

export function demoResetReadingSubmission(
  studentId: string,
  sectionId: string
): void {
  const snap = loadDemoSnapshot();
  snap.readingSubmissions = (snap.readingSubmissions ?? []).filter(
    (sub) => !(sub.student_id === studentId && sub.section_id === sectionId)
  );
  saveDemoSnapshot(snap);
}
