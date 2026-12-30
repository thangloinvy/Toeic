import { resolveWorksheetPassage } from '../../utils/classWorksheet';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, CheckCircle2, ImageDown, Key, Pencil, Plus, RotateCcw, Settings2, Sparkles, Stethoscope, Trash2, Users, Volume2, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { dataService } from '../../services/dataService';
import { AssignmentTrack, ReadingActivityRecord, ReadingBookRecord, ReadingBookStatus, ReadingManualEvaluationEntry, ReadingSectionCategory, ReadingSectionRecord, ReadingStudentActivityAnswer, ReadingTeacherItemNotesMap, StudentFeedbackNotificationRecord, StudentTrackId, VocabCardRecord, WorkspaceSnapshot } from '../../types';
import { CopyStudentLinkButton } from './shared/CopyStudentLinkButton';
import { isWorksheetBook } from '../../utils/classWorksheet';
import { groupDistributionsBySource } from '../../utils/contentLibrary';
import { QuickAddVocabDraft } from '../vocab/QuickAddVocabModal';
import { FcBreadcrumb } from '../ui/patterns';
import { collectBookBase64Images } from '../../utils/readingBase64MediaOptimizer';
import { auditBookSectionsForRollback, selectSafeRollbackSectionIds } from '../../utils/readingSafeRollback';
import { auditReadingBookHealth, countRealStudentSubmissionsForBook } from '../../utils/readingBookHealthDoctor';
import { ReadingBookCover } from '../reading/ReadingBookCover';
import { extractSectionMarkdownImages } from '../../utils/readingSectionImageEditor';
import { sanitizeAssignedStudentIds, selectTrackedReadingStudents } from '../../utils/readingProgressHelper';
import type { ReadingBookEditorTab } from './reading/ReadingBookEditorModal';
import { useReadingDistribution } from './useReadingDistribution';
import { useChapterAudio } from './useChapterAudio';
import { useChapterMedia } from './useChapterMedia';
import { useTeacherBookEditor } from './useTeacherBookEditor';
import { useReadingGrading } from './useReadingGrading';
import { TeacherReadingToolbar } from './TeacherReadingToolbar';
import { TeacherReadingTracker } from './TeacherReadingTracker';
import { TeacherChapterList } from './TeacherChapterList';
import { TeacherChapterEditor } from './TeacherChapterEditor';
import { TeacherExerciseEditor } from './TeacherExerciseEditor';
import { TeacherReadingReview } from './TeacherReadingReview';
import { TeacherBookDialogs } from './TeacherBookDialogs';
import { TeacherReadingTools } from './TeacherReadingTools';

import './teacherContextWorkbench.css';

interface TeacherReadingTabProps {
  worksheetId?: string | null;
  onBackToAssignments?: () => void;
  teacherId: string;
  workspace: WorkspaceSnapshot;
  selectedClassId?: string | 'all';
  selectedTrack?: AssignmentTrack | 'all';
  initialFocusTarget?: {
    studentId: string;
    bookId: string;
    sectionId: string;
    focusActivityId?: string | null;
  } | null;
  onInitialFocusConsumed?: () => void;
  onClearFilters?: () => void;
  feedbackReceipts?: StudentFeedbackNotificationRecord[];
  onMarkFollowupSeen?: (notificationId: string) => Promise<void> | void;
  onReloadWorkspace: (tables?: readonly string[]) => Promise<void>;
  onSaveVocabCard: (
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string }
  ) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const TeacherReadingTab: React.FC<TeacherReadingTabProps> = ({
  worksheetId,
  onBackToAssignments,
  teacherId,
  workspace,
  selectedClassId = 'all',
  selectedTrack = 'all',
  initialFocusTarget,
  onInitialFocusConsumed,
  onClearFilters,
  feedbackReceipts = [],
  onMarkFollowupSeen,
  onReloadWorkspace,
  onSaveVocabCard,
  onNotify,
}) => {
  const books = useMemo(() => (workspace.readingBooks ?? []).filter(book => worksheetId
    ? book.id === worksheetId && isWorksheetBook(book)
    : !isWorksheetBook(book)), [workspace.readingBooks, worksheetId]);
  const worksheet = worksheetId ? books[0] : null;
  const worksheetClass = worksheet && workspace.classes?.find(c => c.id === worksheet.worksheet_class_id);
  const [worksheetDeliveryOpen, setWorksheetDeliveryOpen] = useState(false);
  const [worksheetPreviewOpen, setWorksheetPreviewOpen] = useState(false);
  const [unpublishConfirmOpen, setUnpublishConfirmOpen] = useState(false);
  const worksheetWaves = useMemo(
    () => (worksheetId ? groupDistributionsBySource(workspace.contentDistributions).get(`worksheet:${worksheetId}`) ?? [] : []),
    [worksheetId, workspace.contentDistributions]
  );
  const sectionLabel = worksheetId ? 'Phiếu bài tập' : 'Đọc mở rộng';
  const editorLabel = worksheetId ? 'Chỉnh sửa phiếu & đáp án' : 'Sửa sách, Chương & Đáp án';
  const sections = workspace.readingSections ?? [];
  const activities = workspace.readingActivities ?? [];
  const submissions = workspace.readingSubmissions ?? [];
  const students = useMemo(() => {
    return workspace.students.filter((s) => {
      if (worksheetId) return worksheet?.assigned_student_ids.includes(s.id) ?? false;
      if (selectedClassId !== 'all') {
        const inClass = (workspace.classMembers ?? []).some(
          (m) => m.class_id === selectedClassId && m.student_id === s.id
        );
        if (!inClass) return false;
      }
      if (
        selectedTrack !== 'all' &&
        selectedTrack !== 'speed_reading' &&
        !(s.active_tracks ?? ['toeic']).includes(
          selectedTrack as StudentTrackId
        )
      ) {
        return false;
      }
      return true;
    });
  }, [
    worksheetId, worksheet,
    workspace.students,
    workspace.classMembers,
    selectedClassId,
    selectedTrack,
  ]);

  const [selectedBookId, setSelectedBookId] = useState<string>(books[0]?.id ?? '');
  const [chapterPreviewId,setChapterPreviewId]=useState<string | null>(null);
  const [assignPickerOpen, setAssignPickerOpen] = useState(false);
  const [subTab, setSubTab] = useState<'tracker' | 'editor'>(() =>
    books[0]?.status === 'draft' ? 'editor' : 'tracker'
  );
  const [seeding, setSeeding] = useState(false);

  // Editor states
  const [selectedEditorSecId, setSelectedEditorSecId] = useState<string>('');
  const [keyDrafts, setKeyDrafts] = useState<Record<string, ReadingStudentActivityAnswer>>({});
  const [savingKeyId, setSavingKeyId] = useState<string | null>(null);

  // Add / Edit Book, Section & Activity Modals
  const [smartImportOpen, setSmartImportOpen] = useState(false);
  const [smartImportInitMode, setSmartImportInitMode] = useState<'new_book' | 'append_book'>(
    'new_book'
  );
  const [audioManagerOpen, setAudioManagerOpen] = useState(false);
  const [mediaOptimizerOpen, setMediaOptimizerOpen] = useState(false);
  const [aiExtractModalOpen, setAiExtractModalOpen] = useState(false);
  const [rollbackModalOpen, setRollbackModalOpen] = useState(false);
  const [healthModalOpen, setHealthModalOpen] = useState(false);
  const [storageCleanupOpen, setStorageCleanupOpen] = useState(false);
  const [analyticsStudentTarget, setAnalyticsStudentTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [bookModalTab, setBookModalTab] = useState<ReadingBookEditorTab>('general');
  const [editingBookTarget, setEditingBookTarget] = useState<ReadingBookRecord | null>(null);
  const [deleteAllSectionsBook, setDeleteAllSectionsBook] = useState<ReadingBookRecord | null>(
    null
  );
  const pendingSelectSecIdRef = useRef<string | null>(null);
  const [studentPreviewOpen, setStudentPreviewOpen] = useState(false);
  const [secAudioDraft, setSecAudioDraft] = useState('');
  const [savingSecAudio, setSavingSecAudio] = useState(false);
  const [moveAudioTargetSecId, setMoveAudioTargetSecId] = useState('');
  const [mergeIntoStoryTargetId, setMergeIntoStoryTargetId] = useState('');
  const [mergingSecIntoStory, setMergingSecIntoStory] = useState(false);
  const [editingStoryMdOpen, setEditingStoryMdOpen] = useState(false);
  const [storyMdDraft, setStoryMdDraft] = useState('');
  const [savingStoryMd, setSavingStoryMd] = useState(false);
  const [imgActionBusyKey, setImgActionBusyKey] = useState<string | null>(null);
  const [imgDraftMap, setImgDraftMap] = useState<Record<number, { url: string; alt: string }>>({});
  const [newChapImgUrl, setNewChapImgUrl] = useState('');
  const [newChapImgAlt, setNewChapImgAlt] = useState('');
  const [newChapImgPos, setNewChapImgPos] = useState<string>('bottom');
  const replacingImgIdxRef = useRef<number | null>(null);
  const chapterImgFileInputRef = useRef<HTMLInputElement | null>(null);
  const newChapImgFileInputRef = useRef<HTMLInputElement | null>(null);
  const mdInlineImgInputRef = useRef<HTMLInputElement | null>(null);
  const storyMdTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const storyMdCursorRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });

  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [editingSectionTarget, setEditingSectionTarget] = useState<ReadingSectionRecord | null>(null);
  const [newSecTitle, setNewSecTitle] = useState('');
  const [newSecCat, setNewSecCat] = useState<ReadingSectionCategory>('chapter_check');
  const [newSecSort, setNewSecSort] = useState<number>(1);
  const [deleteSectionTarget, setDeleteSectionTarget] = useState<ReadingSectionRecord | null>(null);

  const [activityEditorOpen, setActivityEditorOpen] = useState(false);
  const [editingActivityTarget, setEditingActivityTarget] = useState<ReadingActivityRecord | null>(null);
  const [deleteActivityTarget, setDeleteActivityTarget] = useState<ReadingActivityRecord | null>(null);

  const [deleteBookTarget, setDeleteBookTarget] = useState<ReadingBookRecord | null>(null);

  // Review Drawer State
  const [reviewCell, setReviewCell] = useState<{
    studentId: string;
    sectionId: string;
    focusActivityId?: string | null;
  } | null>(null);
  const [feedbackDraft, setFeedbackDraft] = useState('');
  const [itemNotesDraft, setItemNotesDraft] = useState<ReadingTeacherItemNotesMap>({});
  const [manualEvaluationsDraft, setManualEvaluationsDraft] = useState<
    Record<string, ReadingManualEvaluationEntry>
  >({});
  const [savingReview, setSavingReview] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [matrixStatusFilter, setMatrixStatusFilter] = useState<'all' | 'ungraded' | 'partial' | 'check'>('all');
  const [matrixRailCollapsed, setMatrixRailCollapsed] = useState(false);

  // Highlight-to-Add Vocab inside Review Drawer
  const [quickVocabDraft, setQuickVocabDraft] = useState<QuickAddVocabDraft | null>(null);

  useEffect(() => {
    if (!initialFocusTarget) return;
    if (initialFocusTarget.bookId && books.some((b) => b.id === initialFocusTarget.bookId)) {
      setSelectedBookId(initialFocusTarget.bookId);
    }
    const sub = submissions.find(
      (s) =>
        s.student_id === initialFocusTarget.studentId &&
        s.section_id === initialFocusTarget.sectionId
    );
    setFeedbackDraft(sub?.teacher_feedback ?? '');
    setItemNotesDraft(sub?.teacher_item_notes ?? {});
    setManualEvaluationsDraft(sub?.manual_evaluations ?? {});
    setReviewCell({
      studentId: initialFocusTarget.studentId,
      sectionId: initialFocusTarget.sectionId,
      focusActivityId: initialFocusTarget.focusActivityId ?? null,
    });
    onInitialFocusConsumed?.();
  }, [initialFocusTarget, books, submissions, onInitialFocusConsumed]);

  useEffect(() => {
    if (!selectedBookId && books[0]) {
      setSelectedBookId(books[0].id);
    } else if (selectedBookId && !books.some((b) => b.id === selectedBookId)) {
      setSelectedBookId(books[0]?.id ?? '');
    }
  }, [books, selectedBookId]);

  useEffect(() => {
    setAssignPickerOpen(false);
  }, [selectedBookId]);

  const { assignedOverride, validStudentIdSet, getAssignedIds, savingAssignedBookIds,
    handleToggleAssignedStudent } = useReadingDistribution({ workspace, books, onReloadWorkspace, onNotify });

  const rawSelectedBook = useMemo(
    () => books.find((b) => b.id === selectedBookId) ?? null,
    [books, selectedBookId]
  );

  const selectedBook = useMemo(() => {
    if (!rawSelectedBook) return null;
    const effectiveIds = sanitizeAssignedStudentIds(
      assignedOverride[rawSelectedBook.id] ?? rawSelectedBook.assigned_student_ids,
      validStudentIdSet
    );
    return { ...rawSelectedBook, assigned_student_ids: effectiveIds };
  }, [rawSelectedBook, assignedOverride, validStudentIdSet]);

  const selectedAssignedIds = selectedBook ? getAssignedIds(selectedBook) : [];
  const visibleStudentIdSet = useMemo(
    () => new Set(students.map((s) => s.id)),
    [students]
  );
  const hiddenAssignedCount = selectedAssignedIds.filter(
    (id) => !visibleStudentIdSet.has(id)
  ).length;

  const {
    trackedStudents,
    hasExplicitAssignment,
    totalAssignedCount,
    legacySubmittedOnlyIds,
  } = useMemo(
    () =>
      selectTrackedReadingStudents({
        students,
        allStudents: workspace.students,
        book: selectedBook,
        submissions,
      }),
    [students, workspace.students, selectedBook, submissions]
  );

  const bookSections = useMemo(
    () =>
      sections
        .filter((s) => s.book_id === selectedBookId)
        .sort((a, b) => a.sort_order - b.sort_order),
    [sections, selectedBookId]
  );

  const bookActivities = useMemo(() => {
    const secIds = new Set(bookSections.map((s) => s.id));
    return activities.filter((a) => secIds.has(a.section_id));
  }, [activities, bookSections]);

  const bookBase64ImagesCount = useMemo(
    () =>
      selectedBook
        ? collectBookBase64Images(selectedBook.title, bookSections).length
        : 0,
    [selectedBook, bookSections]
  );

  const bookSafeRollbackCandidatesCount = useMemo(() => {
    if (!selectedBook) return 0;
    const bookSubs = submissions.filter((s) => s.book_id === selectedBook.id);
    if (bookSubs.length === 0) return 0;
    const audits = auditBookSectionsForRollback(
      bookSections,
      bookSubs,
      workspace.students
    );
    return selectSafeRollbackSectionIds(audits, 'ellis_extras').length;
  }, [selectedBook, bookSections, submissions, workspace.students]);

  const selectedBookHealthReport = useMemo(() => {
    if (!selectedBook) return null;
    return auditReadingBookHealth({
      book: selectedBook,
      sections: bookSections,
      activities,
      submissions,
      students: workspace.students,
    });
  }, [selectedBook, bookSections, activities, submissions, workspace.students]);

  const realSubmissionCountByBookId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const b of books) {
      map[b.id] = countRealStudentSubmissionsForBook(
        b.id,
        submissions,
        workspace.students
      );
    }
    return map;
  }, [books, submissions, workspace.students]);

  useEffect(() => {
    if (bookSections.length === 0) {
      if (selectedEditorSecId) {
        setSelectedEditorSecId('');
      }
      return;
    }
    const pendingId = pendingSelectSecIdRef.current;
    if (pendingId && bookSections.some((s) => s.id === pendingId)) {
      pendingSelectSecIdRef.current = null;
      if (selectedEditorSecId !== pendingId) {
        setSelectedEditorSecId(pendingId);
      }
      return;
    }
    if (!selectedEditorSecId || !bookSections.some((s) => s.id === selectedEditorSecId)) {
      setSelectedEditorSecId(bookSections[0].id);
    }
  }, [bookSections, selectedEditorSecId]);

  const editorActivities = useMemo(
    () =>
      activities
        .filter((a) => a.section_id === selectedEditorSecId)
        .sort((a, b) => a.sort_order - b.sort_order),
    [activities, selectedEditorSecId]
  );

  useEffect(() => {
    const nextDrafts: Record<string, ReadingStudentActivityAnswer> = {};
    for (const act of editorActivities) {
      if (act.answer_key !== null && act.answer_key !== undefined) {
        nextDrafts[act.id] = act.answer_key as ReadingStudentActivityAnswer;
      }
    }
    setKeyDrafts(nextDrafts);
  }, [editorActivities]);

  const activeEditorSection = useMemo(
    () => bookSections.find((s) => s.id === selectedEditorSecId) ?? null,
    [bookSections, selectedEditorSecId]
  );

  const closeStudentPreview = () => setStudentPreviewOpen(false);
  const previewPassage = useMemo(
    () => worksheetId
      ? resolveWorksheetPassage(activeEditorSection?.content_markdown, editorActivities)
      : undefined,
    [worksheetId, activeEditorSection?.content_markdown, editorActivities]
  );

  useEffect(() => {
    const md = activeEditorSection?.content_markdown ?? '';
    setStoryMdDraft(md);
    setSecAudioDraft(activeEditorSection?.audio_url ?? '');
    setMoveAudioTargetSecId('');
    setMergeIntoStoryTargetId('');
    const extracted = extractSectionMarkdownImages(md);
    const nextMap: Record<number, { url: string; alt: string }> = {};
    for (const img of extracted) {
      nextMap[img.index] = { url: img.url, alt: img.alt };
    }
    setImgDraftMap(nextMap);
    setEditingStoryMdOpen(false);
    setNewChapImgUrl('');
    setNewChapImgAlt('');
  }, [
    activeEditorSection?.id,
    activeEditorSection?.content_markdown,
    activeEditorSection?.audio_url,
  ]);

  const { handleSaveSectionAudioInline, handleMoveSectionAudioToTarget, handleMergeExerciseSectionIntoStory } = useChapterAudio({ activeEditorSection, secAudioDraft, onNotify, setSavingSecAudio, pendingSelectSecIdRef,
    onReloadWorkspace, setSecAudioDraft, moveAudioTargetSecId, bookSections, setMoveAudioTargetSecId,
    workspace, submissions, activities, setMergingSecIntoStory, setSelectedEditorSecId,
    setMergeIntoStoryTargetId });

  const { handleUploadChapterImageFile, handleSaveImageMeta, handleRemoveChapterImage,
    handleInsertImageByUrl, handleSaveChapterMarkdownDraft } = useChapterMedia({ pendingSelectSecIdRef, onReloadWorkspace, onNotify, activeEditorSection, setSavingStoryMd,
    storyMdDraft, setEditingStoryMdOpen, newChapImgPos, storyMdCursorRef, setImgActionBusyKey,
    editingStoryMdOpen, imgDraftMap, setStoryMdDraft, newChapImgAlt, setNewChapImgUrl,
    setNewChapImgAlt, replacingImgIdxRef, newChapImgUrl });
  const handleSeedEllisIsland = async () => {
    setSeeding(true);
    try {
      const res = await dataService.seedEllisIslandBook(teacherId);
      await onReloadWorkspace();
      setSelectedBookId(res.book.id);
      onNotify(
        res.alreadyExisted
          ? 'Cuốn sách "Ellis Island" đã có sẵn trong tủ sách (không tạo trùng lặp).'
          : 'Đã nạp thành công trọn bộ 14 mục bài tập sách "Ellis Island"!'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể nạp sách Ellis Island.',
        'error'
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleToggleBookStatus = async (book: ReadingBookRecord) => {
    const nextStatus: ReadingBookStatus =
      book.status === 'published' ? 'draft' : 'published';
    try {
      await dataService.upsertReadingBook(teacherId, {
        ...book,
        status: nextStatus,
      });
      await onReloadWorkspace();
      onNotify(
        nextStatus === 'published'
          ? `Đã giao "${book.title}" cho học sinh.`
          : `Đã chuyển "${book.title}" về Bản nháp.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái sách.', 'error');
    }
  };

  const { openCreateBookModal, openEditBookModal, openCreateSectionModal, openEditSectionModal,
    handleToggleSectionLock, handleSaveAnswerKey, handleSaveSection } = useTeacherBookEditor({ onReloadWorkspace, onNotify, setSavingKeyId, keyDrafts, setEditingBookTarget, setBookModalTab,
    setBookModalOpen, setEditingSectionTarget, setNewSecTitle, setNewSecCat, setNewSecSort,
    bookSections, setSectionModalOpen, selectedBook, newSecTitle, editingSectionTarget, newSecSort,
    newSecCat, pendingSelectSecIdRef, setSelectedEditorSecId });
  const { gradingIndex, gradingQueue, openReviewDrawer, handleCopyZaloProgress, activeReviewStudent, activeReviewSection,
    activeReviewSub, activeReviewActivities, prevQueueCell, nextPendingQueueCell, pendingQueueItems,
    handleSaveTeacherReview, handleResetSubmission } = useReadingGrading({ submissions, setFeedbackDraft, setItemNotesDraft, setManualEvaluationsDraft, setReviewCell,
    selectedBook, workspace, bookSections, onNotify, reviewCell, activities, setSavingReview,
    itemNotesDraft, feedbackDraft, manualEvaluationsDraft, worksheetId, onReloadWorkspace,
    trackedStudents, setResetConfirmOpen });

  const hasEllisIsland = books.some(
    (b) => b.title.trim().toLowerCase() === 'ellis island'
  );

  return (
    <div className="space-y-5">
      <TeacherReadingToolbar {...{
        worksheetId, onBackToAssignments, worksheet, setWorksheetPreviewOpen,
        setWorksheetDeliveryOpen, setSubTab, subTab, setUnpublishConfirmOpen, setDeleteBookTarget,
        setSmartImportInitMode, setSmartImportOpen, openCreateBookModal, selectedBook,
        setStorageCleanupOpen, hasEllisIsland, seeding, handleSeedEllisIsland }} />
      {/* Empty Bookshelf State */}
      {worksheetId && !worksheet ? null : books.length === 0 ? (
        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-fc-selected text-[var(--fc-study-primary)] flex items-center justify-center mx-auto">
            <BookOpen className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-lg mx-auto">
            <h2 className="text-base font-bold text-[var(--fc-ui-text)]">
              Chưa có cuốn sách Extensive Reading nào trên hệ thống
            </h2>
            <p className="text-xs sm:text-sm text-fc-muted">
              Bấm nút bên dưới để nạp tự động toàn bộ 14 mục bài tập của cuốn sách mẫu <b>&ldquo;Ellis Island&rdquo;</b> (Think Ahead, Chapter 1–9, Vocabulary, Language, Discussion &amp; Project).
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedEllisIsland()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-bold text-white disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            <span>{seeding ? 'Đang khởi tạo Ellis Island...' : 'Nạp ngay sách mẫu "Ellis Island"'}</span>
          </button>
        </div>
      ) : selectedBook ? (
        <>
          {(worksheetId || reviewCell) ? (
            <FcBreadcrumb
              homeLabel={sectionLabel}
              onHomeClick={() => setReviewCell(null)}
              items={[
                {
                  id: 'books-root',
                  label: sectionLabel,
                  onClick: () => setReviewCell(null),
                },
                {
                  id: `book-${selectedBook.id}`,
                  label: selectedBook.title,
                  onClick: () => setReviewCell(null),
                },
                {
                  id: `mode-${subTab}`,
                  label:
                    subTab === 'tracker'
                      ? 'Ma trận Tiến độ & Chấm bài'
                      : editorLabel,
                  current: !reviewCell,
                },
                ...(reviewCell
                  ? [
                      {
                        id: 'review-cell',
                        label:
                          bookSections.find((s) => s.id === reviewCell.sectionId)?.title ||
                          'Chấm bài chi tiết',
                        current: true,
                      },
                    ]
                  : []),
              ]}
            />
          ) : null}

          {/* Visual Book Cover Shelf */}
          {!worksheetId && books.length > 0 ? (
            <div
              data-testid="teacher-reading-cover-shelf"
              className={
                books.length <= 4
                  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3'
                  : 'flex gap-3 overflow-x-auto pb-1 clean-scroll'
              }
            >
              {books.map((b) => {
                const isSelected = selectedBook?.id === b.id;
                const assignedCount = getAssignedIds(b).length;
                const audienceLabel = assignedCount > 0 ? `${assignedCount} HS` : 'Chưa giao HS';
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setSelectedBookId(b.id);
                      if (b.status === 'draft') {
                        setSubTab('editor');
                      }
                    }}
                    className={`group text-left rounded-2xl border p-3 flex items-center gap-3 transition-all ${
                      books.length > 4 ? 'min-w-[260px] shrink-0' : 'w-full'
                    } ${
                      isSelected
                        ? 'border-fc-primary bg-[var(--fc-study-selected)]/45 ring-2 ring-fc-primary/15 shadow-xs'
                        : 'bg-white border-[var(--fc-ui-divider)] hover:border-fc-control shadow-2xs'
                    }`}
                  >
                    <ReadingBookCover
                      title={b.title}
                      coverUrl={b.cover_url}
                      level={b.level}
                      size="card"
                      className="!w-[56px] sm:!w-[64px]"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-sm font-semibold text-[var(--fc-ui-text)] line-clamp-2 leading-snug">
                        {b.title}
                      </div>
                      {b.level ? (
                        <div className="text-[11px] text-[var(--fc-ui-muted)] line-clamp-1">
                          {b.level}
                        </div>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            b.status === 'published'
                              ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/25'
                              : 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/25'
                          }`}
                        >
                          {b.status === 'published' ? 'Đã xuất bản' : 'Bản nháp'}
                        </span>
                        <span className="text-[11px] font-medium text-[var(--fc-ui-muted)] tabular-nums">
                          {audienceLabel}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Book Selector & Sub-Tab Bar */}
          <div className="bg-white border border-[var(--fc-ui-divider)] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              {!worksheetId && (() => {
                const secAudioCnt = bookSections.filter(
                  (s) =>
                    Boolean(s.audio_url?.trim()) ||
                    (typeof s.audio_end_sec === 'number' &&
                      s.audio_end_sec > (s.audio_start_sec ?? 0))
                ).length;
                const actAudioCnt = activities.filter(
                  (a) =>
                    bookSections.some((s) => s.id === a.section_id) &&
                    Boolean(a.payload?.audio_url?.trim())
                ).length;
                const totalAudioParts = secAudioCnt + actAudioCnt;
                const hasBookAudio = Boolean(selectedBook.audio_url?.trim());
                const maintenanceBadgeCount =
                  (selectedBookHealthReport?.actionableIssueCount ?? 0) +
                  bookBase64ImagesCount +
                  bookSafeRollbackCandidatesCount;

                return (
                  <>
                    <label className="text-xs font-semibold text-[var(--fc-ui-muted)] uppercase tracking-wider">
                      Đầu sách:
                    </label>
                    <select
                      value={selectedBook.id}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedBookId(nextId);
                        const nextBook = books.find((b) => b.id === nextId);
                        if (nextBook?.status === 'draft') {
                          setSubTab('editor');
                        }
                      }}
                      className="h-9 pl-3 pr-8 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] text-sm font-semibold text-[var(--fc-ui-text)]"
                    >
                      {books.map((b) => {
                        const assignedCount = getAssignedIds(b).length;
                        const audienceLabel = assignedCount > 0 ? `${assignedCount} HS` : 'Chưa giao HS';
                        return (
                          <option key={b.id} value={b.id}>
                            {b.title} ({b.status === 'published' ? 'Đã xuất bản' : 'Bản nháp'} · {audienceLabel})
                          </option>
                        );
                      })}
                    </select>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-9 border-[var(--fc-ui-divider)] bg-white text-fc-text hover:bg-[var(--fc-ui-workspace)] gap-1.5"
                        >
                          <Wrench className="w-3.5 h-3.5 text-fc-muted" />
                          <span>Công cụ sách</span>
                          {maintenanceBadgeCount > 0 ? (
                            <span className="px-1.5 py-0.2 rounded-full bg-fc-selected text-[var(--fc-study-primary)] text-[10px] font-bold leading-tight tabular-nums">
                              {maintenanceBadgeCount}
                            </span>
                          ) : null}
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="w-64">
                        <DropdownMenuLabel>Bảo trì &amp; Đa phương tiện</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => setHealthModalOpen(true)}>
                          <Stethoscope className="w-4 h-4 text-[var(--fc-study-success-ink)]" />
                          <span className="flex-1">Chuẩn hóa sách</span>
                          {(selectedBookHealthReport?.actionableIssueCount ?? 0) > 0 ? (
                            <span className="px-1.5 py-0.2 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] text-[10px] font-bold">
                              {selectedBookHealthReport?.actionableIssueCount}
                            </span>
                          ) : null}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setAudioManagerOpen(true)}>
                          <Volume2 className="w-4 h-4 text-[var(--fc-study-primary)]" />
                          <span className="flex-1">Audio MP3</span>
                          {totalAudioParts > 0 ? (
                            <span className="px-1.5 py-0.2 rounded-full bg-fc-selected text-[var(--fc-study-primary)] text-[10px] font-bold">
                              {totalAudioParts}
                            </span>
                          ) : hasBookAudio ? (
                            <span className="px-1.5 py-0.2 rounded-full bg-fc-selected text-[var(--fc-study-primary)] text-[10px] font-bold">
                              Cả cuốn
                            </span>
                          ) : null}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setMediaOptimizerOpen(true)}>
                          <ImageDown className="w-4 h-4 text-[var(--fc-study-pending)]" />
                          <span className="flex-1">Tối ưu ảnh WebP</span>
                          {bookBase64ImagesCount > 0 ? (
                            <span className="px-1.5 py-0.2 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] text-[10px] font-bold">
                              {bookBase64ImagesCount}
                            </span>
                          ) : null}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setRollbackModalOpen(true)}>
                          <RotateCcw className="w-4 h-4 text-[var(--fc-study-error)]" />
                          <span className="flex-1">Hoàn tác / Dọn chương nhầm</span>
                          {bookSafeRollbackCandidatesCount > 0 ? (
                            <span className="px-1.5 py-0.2 rounded-full bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] text-[10px] font-bold">
                              {bookSafeRollbackCandidatesCount}
                            </span>
                          ) : null}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </>
                );
              })()}
              {!worksheetId ? (
                <button
                  type="button"
                  onClick={() => void handleToggleBookStatus(selectedBook)}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                    selectedBook.status === 'published'
                      ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/25 hover:bg-[var(--fc-study-success-bg)]'
                      : 'bg-[var(--fc-ui-workspace)] text-fc-text border-[var(--fc-ui-divider)] hover:bg-fc-divider/70'
                  }`}
                >
                  {selectedBook.status === 'published' ? '✓ Đang mở' : 'Bản nháp'}
                </button>
              ) : (
                <span className="text-xs font-medium text-[var(--fc-ui-muted)]">
                  {worksheetWaves.length > 0
                    ? `${worksheetWaves.filter(w => w.status === 'published').length}/${worksheetWaves.length} đợt giao · ${selectedBook.assigned_student_ids.length} người nhận`
                    : worksheetClass
                      ? `${worksheetClass.name} · ${selectedBook.assigned_student_ids.length} người nhận`
                      : `${selectedBook.assigned_student_ids.length} người nhận`}
                </span>
              )}
              {!worksheetId ? (
                <CopyStudentLinkButton
                  target={{ kind: 'reading_book', bookId: selectedBook.id }}
                  title={selectedBook.title}
                  isDraft={selectedBook.status !== 'published'}
                  showZaloInvite
                  variant="compact"
                  testId="copy-reading-book-link"
                  onNotify={onNotify}
                />
              ) : null}
            </div>

            <div className="inline-flex bg-[var(--fc-ui-workspace)] p-0.5 rounded-lg border border-[var(--fc-ui-divider)]">
              <button
                type="button"
                onClick={() => setSubTab('tracker')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  subTab === 'tracker'
                    ? 'bg-white text-[var(--fc-ui-text)] shadow-xs'
                    : 'text-fc-muted hover:text-[var(--fc-ui-text)]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Ma trận Tiến độ</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('editor')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  subTab === 'editor'
                    ? 'bg-white text-[var(--fc-ui-text)] shadow-xs'
                    : 'text-fc-muted hover:text-[var(--fc-ui-text)]'
                }`}
                title={editorLabel}
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{editorLabel}</span>
              </button>
            </div>
          </div>

          {selectedBook.status === 'draft' && subTab === 'tracker' ? (
            <div className="bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-[var(--fc-study-pending)]">
                <b>Bản nháp.</b> Học sinh chưa nhìn thấy bài này. Kiểm tra nội dung và đáp án trước khi giao.
              </div>
              <button
                type="button"
                onClick={() => setSubTab('editor')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-pending)] hover:opacity-90 text-white text-xs font-extrabold shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{editorLabel}</span>
              </button>
            </div>
          ) : null}

          {/* ================================================================ */}
          {/* SUB-TAB 1: PROGRESS MATRIX & REVIEW                              */}
          {/* ================================================================ */}
          {subTab === 'tracker' ? (
            (<TeacherReadingTracker {...{
              bookSections, chapterPreviewId, gradingQueue, selectedBook, setChapterPreviewId,
              trackedStudents, openReviewDrawer, worksheetId, setAssignPickerOpen, assignPickerOpen,
              selectedAssignedIds, savingAssignedBookIds, matrixStatusFilter, setMatrixStatusFilter,
              hiddenAssignedCount, onClearFilters, students, handleToggleAssignedStudent,
              hasExplicitAssignment, totalAssignedCount, selectedClassId, selectedTrack, workspace,
              gradingIndex, legacySubmittedOnlyIds, setAnalyticsStudentTarget,
              handleCopyZaloProgress, feedbackReceipts }} />)
          ) : (
            /* ============================================================== */
            /* SUB-TAB 2: BOOK SETTINGS, UNLOCK TOGGLES & ANSWER KEY SETUP    */
            /* ============================================================== */
            <div className="space-y-4">
              {/* Book Assignment & Settings Bar */}
              <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                {worksheetId ? <div className="text-sm font-semibold">Người nhận: {students.map(s => s.name).join(', ')}</div> : (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1 font-bold text-fc-text">
                    <Settings2 className="w-4 h-4 text-[var(--fc-study-primary)]" />
                    <span>Giao sách cho học sinh:</span>
                  </span>

                  <span className="text-fc-muted">
                    {selectedAssignedIds.length === 0
                      ? 'Chưa giao cho học sinh nào (tích chọn tên bên dưới)'
                      : `Đang giao cho ${selectedAssignedIds.length} học sinh`}
                    {hiddenAssignedCount > 0 ? ` (+${hiddenAssignedCount} HS ở lớp/hệ khác)` : ''}
                    {savingAssignedBookIds[selectedBook.id] ? ' · Đang lưu…' : ''}
                  </span>

                  {students.map((stu) => {
                    const checked = selectedAssignedIds.includes(stu.id);
                    return (
                      <label
                        key={stu.id}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[var(--fc-study-selected)] border-[var(--fc-study-primary)]/45 text-[var(--fc-ui-text)]'
                            : 'bg-[var(--fc-study-workspace)] border-[var(--fc-ui-divider)] text-fc-text hover:bg-fc-workspace'
                        }`}
                      >
                        <input
                          type="checkbox"
                          data-testid={`reading-assign-checkbox-${stu.id}`}
                          checked={checked}
                          onChange={() =>
                            void handleToggleAssignedStudent(selectedBook, stu.id)
                          }
                          className="rounded border-fc-control text-[var(--fc-study-primary)]"
                        />
                        <span className="font-semibold text-fc-text">{stu.name}</span>
                        {stu.is_test_student ? (
                          <span className="px-1 py-0.2 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] text-[10px] font-bold">
                            TEST
                          </span>
                        ) : null}
                      </label>
                    );
                  })}
                </div>)}

                <div className="flex flex-wrap items-center gap-2">
                  {!worksheetId && <>
                  <button
                    type="button"
                    onClick={() => openEditBookModal(selectedBook, 'general')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] text-xs font-bold text-fc-text"
                    title="Chỉnh sửa tên sách, cấp độ, mô tả, ảnh bìa và trạng thái xuất bản"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                    <span>Thông tin sách &amp; Bìa</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditBookModal(selectedBook, 'answers')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] text-xs font-bold text-fc-text"
                    title="Chuyển nhanh chế độ Tự động / Giáo viên chấm và rà đáp án toàn sách"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                    <span>Chế độ chấm toàn sách</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditBookModal(selectedBook, 'bulk_key')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-xs font-bold text-white shadow-2xs"
                    title="Dán bộ Answer Key hàng loạt cho toàn bộ sách"
                  >
                    <Key className="w-3.5 h-3.5" />
                    <span>Dán Answer Key hàng loạt</span>
                  </button>

                  </>}
                  <button
                    type="button"
                    onClick={openCreateSectionModal}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-xs font-bold text-[var(--fc-study-primary)]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{worksheetId ? 'Thêm phần mới' : 'Thêm chương mới'}</span>
                  </button>

                  <button
                    type="button"
                    data-testid={worksheetId ? 'delete-open-worksheet-btn' : 'delete-book-btn'}
                    onClick={() => setDeleteBookTarget(selectedBook)}
                    className="p-1.5 rounded-lg text-fc-muted hover:text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]"
                    title={worksheetId ? 'Xóa phiếu bài tập này' : 'Xóa đầu sách này'}
                    aria-label={worksheetId ? 'Xóa phiếu bài tập này' : 'Xóa đầu sách này'}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left: Sections & Lock/Unlock Toggles */}
                <TeacherChapterList {...{
                  bookSections, activities, selectedBook, selectedEditorSecId,
                  setSelectedEditorSecId, worksheetId, onNotify, openEditSectionModal,
                  setDeleteSectionTarget, handleToggleSectionLock }} />

                {/* Right: Interactive Activity & Answer Key Setup */}
                <div className="lg:col-span-8 space-y-4">
                  <TeacherChapterEditor {...{
                    selectedEditorSecId, activeEditorSection, bookSections, editorActivities,
                    setStudentPreviewOpen, worksheetId, setAiExtractModalOpen,
                    setEditingActivityTarget, setActivityEditorOpen, selectedBook, secAudioDraft,
                    setAudioManagerOpen, setSecAudioDraft, savingSecAudio,
                    handleSaveSectionAudioInline, moveAudioTargetSecId, setMoveAudioTargetSecId,
                    handleMoveSectionAudioToTarget, chapterImgFileInputRef, replacingImgIdxRef,
                    handleUploadChapterImageFile, newChapImgFileInputRef, mdInlineImgInputRef,
                    imgDraftMap, imgActionBusyKey, setImgDraftMap, handleSaveImageMeta,
                    handleRemoveChapterImage, newChapImgUrl, setNewChapImgUrl, newChapImgAlt,
                    setNewChapImgAlt, newChapImgPos, setNewChapImgPos, editingStoryMdOpen,
                    storyMdDraft, handleInsertImageByUrl, setEditingStoryMdOpen, storyMdTextareaRef,
                    storyMdCursorRef, setStoryMdDraft, savingStoryMd, handleSaveChapterMarkdownDraft }} />

                  <TeacherExerciseEditor {...{
                    bookSections, openCreateSectionModal, setSmartImportInitMode, setSmartImportOpen,
                    selectedEditorSecId, activities, editorActivities, mergeIntoStoryTargetId,
                    mergingSecIntoStory, handleMergeExerciseSectionIntoStory,
                    setMergeIntoStoryTargetId, savingKeyId, setSavingKeyId, onReloadWorkspace,
                    onNotify, setEditingActivityTarget, setActivityEditorOpen,
                    setDeleteActivityTarget, keyDrafts, setKeyDrafts, handleSaveAnswerKey }} />
                </div>
              </div>
            </div>
          )}
        </>
      ) : null}

      {/* ==================================================================== */}
      {/* UNIFIED FULL-SCREEN READING GRADING STUDIO (same desk as Inbox!)     */}
      {/* ==================================================================== */}
      <TeacherReadingReview {...{
        reviewCell, activeReviewStudent, activeReviewSection, gradingQueue, trackedStudents,
        bookSections, selectedBook, matrixRailCollapsed, setMatrixRailCollapsed, quickVocabDraft,
        resetConfirmOpen, savingReview, openReviewDrawer, setReviewCell, activeReviewSub,
        feedbackReceipts, onMarkFollowupSeen, activeReviewActivities, feedbackDraft, itemNotesDraft,
        manualEvaluationsDraft, prevQueueCell, nextPendingQueueCell, pendingQueueItems,
        setFeedbackDraft, setItemNotesDraft, setManualEvaluationsDraft, handleSaveTeacherReview,
        setResetConfirmOpen, setQuickVocabDraft, onNotify }} />

      <TeacherBookDialogs {...{
        bookModalOpen, bookModalTab, setBookModalOpen, setEditingBookTarget, teacherId,
        editingBookTarget, sections, activities, selectedBookHealthReport,
        realSubmissionCountByBookId, onReloadWorkspace, setSelectedBookId, setSubTab,
        setHealthModalOpen, setAudioManagerOpen, setSmartImportInitMode, setSmartImportOpen,
        setDeleteAllSectionsBook, setSelectedEditorSecId, setEditingActivityTarget,
        setActivityEditorOpen, onNotify, sectionModalOpen, editingSectionTarget, newSecCat,
        newSecTitle, newSecSort, setNewSecCat, setNewSecTitle, setNewSecSort, setSectionModalOpen,
        setEditingSectionTarget, handleSaveSection, resetConfirmOpen, activeReviewStudent,
        activeReviewSection, handleResetSubmission, setResetConfirmOpen, unpublishConfirmOpen,
        selectedBook, setUnpublishConfirmOpen, handleToggleBookStatus, worksheetId,
        worksheetDeliveryOpen, setWorksheetDeliveryOpen, bookSections, workspace, worksheetWaves,
        worksheetPreviewOpen, setWorksheetPreviewOpen, deleteBookTarget, setDeleteBookTarget,
        onBackToAssignments, smartImportOpen, books, smartImportInitMode, pendingSelectSecIdRef,
        deleteSectionTarget, selectedEditorSecId, setDeleteSectionTarget, deleteAllSectionsBook,
        deleteActivityTarget, setDeleteActivityTarget }} />

      <TeacherReadingTools {...{
        activityEditorOpen, selectedEditorSecId, bookSections, setActivityEditorOpen,
        setEditingActivityTarget, editingActivityTarget, editorActivities, onReloadWorkspace,
        onNotify, audioManagerOpen, selectedBook, setAudioManagerOpen, teacherId, bookActivities,
        mediaOptimizerOpen, setMediaOptimizerOpen, analyticsStudentTarget, setAnalyticsStudentTarget,
        submissions, aiExtractModalOpen, setAiExtractModalOpen, rollbackModalOpen,
        setRollbackModalOpen, workspace, setSelectedBookId, storageCleanupOpen,
        setStorageCleanupOpen, healthModalOpen, setHealthModalOpen, activities, studentPreviewOpen,
        activeEditorSection, closeStudentPreview, worksheetId, previewPassage, quickVocabDraft,
        students, activeReviewStudent, trackedStudents, setQuickVocabDraft, onSaveVocabCard }} />
    </div>
  );
};
