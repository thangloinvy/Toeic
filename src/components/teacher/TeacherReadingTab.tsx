import { referenceTimeline } from '../reading/referenceTimelineModel';
import { ReferenceTimelinePreview } from '../reading/ReadingReferenceTimeline';
import { getTrueFalseReasonAnswerKey } from '../../types/reading';
import { normalizeTrueFalseReasonsMap } from '../../utils/listeningTrueFalseTemplate';
import { buildReadingContexts } from '../reading/readingContexts';
import { resolveQuestionPairs, linkedActivityPresentation, linkedAnswerValues, updateLinkedAnswer } from '../reading/readingLinkedQuestionAnswers';
import './teacherContextWorkbench.css';
import { resolveWorksheetPassage } from '../../utils/classWorksheet';
import { getInitialPlayableAudioUrl } from '../../utils/audioPlaybackHelper';
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileText,
  Gauge,
  HardDrive,
  Headphones,
  Image as ImageIcon,
  ImageDown,
  Key,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Send,
  Settings2,
  Sparkles,
  Stethoscope,
  Trash2,
  Unlock,
  Upload,
  Users,
  Volume2,
  Wrench,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { dataService } from '../../services/dataService';
import {
  extractReadingFeedbackPreview,
  feedbackReceiptService,
} from '../../services/modules/feedbackReceiptService';
import {
  AssignmentTrack,
  READING_ACTIVITY_TYPE_LABELS,
  READING_CATEGORY_LABELS,
  ReadingActivityRecord,
  ReadingAnswerKey,
  ReadingBookRecord,
  ReadingBookStatus,
  ReadingManualEvaluationEntry,
  ReadingSectionCategory,
  ReadingSectionRecord,
  ReadingStudentActivityAnswer,
  ReadingSubmissionRecord,
  ReadingTeacherItemNotesMap,
  StudentFeedbackNotificationRecord,
  StudentTrackId,
  VocabCardRecord,
  WorkspaceSnapshot,
  isReadingFeedbackModule,
} from '../../types';
import { FilteredEmptyBanner } from './layout/FilteredEmptyBanner';
import { FeedbackReceiptBadge } from './FeedbackReceiptBadge';
import { CopyStudentLinkButton } from './shared/CopyStudentLinkButton';
import { isWorksheetBook } from '../../utils/classWorksheet';
import { groupDistributionsBySource } from '../../utils/contentLibrary';
import { WorksheetDeliveryDrawer } from './library/WorksheetDeliveryDrawer';
import { WorksheetFullPreviewModal } from './library/WorksheetFullPreviewModal';
import { buildStudentHubLink } from '../../utils/routing';
import {
  computeAverageReadingWpm,
  formatReadingDuration,
} from '../../utils/readingWpmHelper';
import {
  getReadingWorkflowMeta,
  isSubmissionRedoPendingForStudent,
  isSubmissionRedoResubmitted,
  setReadingWorkflowMeta,
} from '../../utils/readingFeedbackCodec';
import { getLocalReviewedAt } from '../../services/modules/inboxReviewService';
import {
  READING_SECTION_REVIEWED_KEY,
  auditReadingSubmissionPendingParts,
  setActivityExplicitlyGraded,
} from '../../utils/pendingGradingAuditor';
import {
  ReadingActivityRenderer
} from '../reading/ReadingActivityRenderer';
import { useSentenceLinks } from '../reading/useSentenceLinks';
import { updateLinkedAnswers } from '../reading/sentenceConnectorModel';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';
import { QuickAddVocabDraft, QuickAddVocabModal } from '../vocab/QuickAddVocabModal';
import { FcBreadcrumb } from '../ui/patterns';
import { collectBookBase64Images } from '../../utils/readingBase64MediaOptimizer';
import {
  auditBookSectionsForRollback,
  selectSafeRollbackSectionIds,
} from '../../utils/readingSafeRollback';
import {
  auditReadingBookHealth,
  collectMatchingWordsForSection,
  countRealStudentSubmissionsForBook,
  detectMissingVocabularyExercisesFromSectionMarkdown,
} from '../../utils/readingBookHealthDoctor';
import { ReadingBookCover } from '../reading/ReadingBookCover';
import {
  TeacherReadingGradingModal,
  getReadingGradeDraftKey,
} from './reading/TeacherReadingGradingModal';
import { TeacherGradingDesk } from './inbox/TeacherGradingDesk';
import type { UnifiedInboxItem } from '../../utils/inboxClassifier';
import { compressReadingIllustrationToWebp, countMarkdownWords } from '../../utils/readingMinerUImporter';
import {
  extractSectionMarkdownImages,
  insertSectionMarkdownImage,
  listSectionMarkdownInsertAnchors,
  removeSectionMarkdownImage,
  replaceSectionMarkdownImage,
  type InsertSectionImagePosition,
} from '../../utils/readingSectionImageEditor';
import { isCharacterOrIntroSection } from '../../utils/readingStoryParser';
import { detectMatchingUpgradeFromActivity } from '../../utils/matchingBoardHelper';
import { detectWordSearchUpgradeFromActivity } from '../../utils/readingWordSearchHelper';
import {
  extractAutoActivitiesFromExerciseMarkdown,
  extractReferencedChapterNumbers,
} from '../../utils/readingZipSmartOrganizer';
import { ReadingPaperHeading, ReadingPaperSwitch, ReadingPaperTitle } from '../reading/ReadingPaper';
import { ReadingChapterStoryPanel } from '../reading/ReadingChapterStoryPanel';
import {
  assertNoBase64MediaUrl,
  resolveAudioUrl,
} from '../../services/audioUrlService';
import {
  formatAudioTimestamp,
  resolveEffectiveSectionAudio,
} from '../../utils/readingAudioSegmenter';
import {
  sameAssignedStudentIds,
  sanitizeAssignedStudentIds,
  selectTrackedReadingStudents,
  toggleAssignedStudentId,
} from '../../utils/readingProgressHelper';
import type { ReadingBookEditorTab } from './reading/ReadingBookEditorModal';
import { lazyWithRetry } from '../../utils/lazyWithRetry';

const ReadingAudioManagerModal = lazyWithRetry(
  () =>
    import('./reading/ReadingAudioManagerModal').then((m) => ({
      default: m.ReadingAudioManagerModal,
    })),
  'ReadingAudioManagerModal',
);

const ReadingMediaOptimizerModal = lazyWithRetry(
  () =>
    import('./reading/ReadingMediaOptimizerModal').then((m) => ({
      default: m.ReadingMediaOptimizerModal,
    })),
  'ReadingMediaOptimizerModal',
);

const ReadingBookInsightsModal = lazyWithRetry(
  () =>
    import('../reading/ReadingBookInsightsModal').then((m) => ({
      default: m.ReadingBookInsightsModal,
    })),
  'ReadingBookInsightsModal',
);

const ReadingAiExtractActivitiesModal = lazyWithRetry(
  () =>
    import('./reading/ReadingAiExtractActivitiesModal').then((m) => ({
      default: m.ReadingAiExtractActivitiesModal,
    })),
  'ReadingAiExtractActivitiesModal',
);

const ReadingSafeRollbackModal = lazyWithRetry(
  () =>
    import('./reading/ReadingSafeRollbackModal').then((m) => ({
      default: m.ReadingSafeRollbackModal,
    })),
  'ReadingSafeRollbackModal',
);

const ReadingBookHealthModal = lazyWithRetry(
  () =>
    import('./reading/ReadingBookHealthModal').then((m) => ({
      default: m.ReadingBookHealthModal,
    })),
  'ReadingBookHealthModal'
);

const ReadingStorageCleanupModal = lazyWithRetry(
  () =>
    import('./reading/ReadingStorageCleanupModal').then((m) => ({
      default: m.ReadingStorageCleanupModal,
    })),
  'ReadingStorageCleanupModal'
);

const SmartBulkImportModal = lazyWithRetry(
  () =>
    import('../SmartBulkImportModal').then((m) => ({
      default: m.SmartBulkImportModal,
    })),
  'SmartBulkImportModal',
);

const ReadingBookEditorModal = lazyWithRetry(
  () =>
    import('./reading/ReadingBookEditorModal').then((m) => ({
      default: m.ReadingBookEditorModal,
    })),
  'ReadingBookEditorModal',
);

const ReadingActivityEditorModal = lazyWithRetry(
  () =>
    import('./reading/ReadingActivityEditorModal').then((m) => ({
      default: m.ReadingActivityEditorModal,
    })),
  'ReadingActivityEditorModal',
);

import {
  ReadingSectionEditorModal,
  shortSectionBadgeTitle,
} from './reading/ReadingSectionEditorModal';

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
  const [previewTools, setPreviewTools] = useState<HTMLDivElement | null>(null);
  const [previewPane, setPreviewPane] = useState<'story' | 'exercises'>('story');
  const [previewAnswers, setPreviewAnswers] = useState(false);
  const [previewLinkedDraft, setPreviewLinkedDraft] = useState<Record<string, ReadingStudentActivityAnswer>>({});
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

  const validStudentIdSet = useMemo(
    () => new Set(workspace.students.map((s) => s.id)),
    [workspace.students]
  );

  // Optimistic override + per-book coalescing queue: tích nhiều học sinh liên tiếp không bao giờ mất tick hay ghi đè chéo.
  const [assignedOverride, setAssignedOverride] = useState<Record<string, string[]>>({});
  const [savingAssignedBookIds, setSavingAssignedBookIds] = useState<Record<string, boolean>>({});
  const latestAssignedRef = useRef<Record<string, string[]>>({});
  const inflightAssignedRef = useRef<Set<string>>(new Set());
  const baselineAssignedRef = useRef<Record<string, string[]>>({});
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const getAssignedIds = (book: ReadingBookRecord): string[] =>
    sanitizeAssignedStudentIds(
      assignedOverride[book.id] ?? book.assigned_student_ids,
      validStudentIdSet
    );

  useEffect(() => {
    setAssignedOverride((prev) => {
      if (Object.keys(prev).length === 0) return prev;
      let changed = false;
      const next: Record<string, string[]> = {};
      for (const [bookId, ids] of Object.entries(prev)) {
        if (inflightAssignedRef.current.has(bookId)) {
          next[bookId] = ids;
          continue;
        }
        const serverBook = books.find((b) => b.id === bookId);
        if (
          serverBook &&
          sameAssignedStudentIds(
            sanitizeAssignedStudentIds(serverBook.assigned_student_ids, validStudentIdSet),
            ids
          )
        ) {
          changed = true;
          continue;
        }
        next[bookId] = ids;
      }
      return changed ? next : prev;
    });
  }, [books, savingAssignedBookIds, validStudentIdSet]);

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
  const { links: previewLinks, flowFor } = useSentenceLinks(
    editorActivities, previewLinkedDraft, studentPreviewOpen && !worksheetId && !previewAnswers,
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

  const previewTimeline = useMemo(() =>
    studentPreviewOpen && !worksheetId && selectedBook && activeEditorSection
      ? referenceTimeline(selectedBook.title, activeEditorSection, editorActivities.length) : null,
  [studentPreviewOpen, worksheetId, selectedBook, activeEditorSection, editorActivities.length]);
  const closeStudentPreview = () => {
    setStudentPreviewOpen(false);
    setPreviewAnswers(false);
    setPreviewPane('story');
    setPreviewLinkedDraft({});
  };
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

  const handleSaveSectionAudioInline = async (overrideUrl?: string) => {
    if (!activeEditorSection) return;
    const cleanUrl = (overrideUrl !== undefined ? overrideUrl : secAudioDraft).trim();
    try {
      assertNoBase64MediaUrl(cleanUrl);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Link audio không hợp lệ.', 'error');
      return;
    }
    setSavingSecAudio(true);
    try {
      const saved = await dataService.upsertReadingSection({
        ...activeEditorSection,
        audio_url: cleanUrl || null,
        audio_start_sec: cleanUrl ? null : activeEditorSection.audio_start_sec ?? null,
        audio_end_sec: cleanUrl ? null : activeEditorSection.audio_end_sec ?? null,
      });
      pendingSelectSecIdRef.current = saved.id;
      await onReloadWorkspace();
      setSecAudioDraft(cleanUrl);
      onNotify(
        cleanUrl
          ? `Đã lưu MP3 cho "${activeEditorSection.title}".`
          : `Đã gỡ MP3 riêng khỏi "${activeEditorSection.title}".`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể lưu Audio chương.', 'error');
    } finally {
      setSavingSecAudio(false);
    }
  };

  const handleMoveSectionAudioToTarget = async () => {
    if (!activeEditorSection || !moveAudioTargetSecId) return;
    const cleanUrl = secAudioDraft.trim() || (activeEditorSection.audio_url ?? '').trim();
    if (!cleanUrl) return;
    const targetSec = bookSections.find((s) => s.id === moveAudioTargetSecId);
    if (!targetSec) return;
    setSavingSecAudio(true);
    try {
      await dataService.upsertReadingSection({
        ...targetSec,
        audio_url: cleanUrl,
        audio_start_sec: null,
        audio_end_sec: null,
      });
      await dataService.upsertReadingSection({
        ...activeEditorSection,
        audio_url: null,
      });
      setMoveAudioTargetSecId('');
      setSecAudioDraft('');
      await onReloadWorkspace();
      onNotify(
        `Đã chuyển audio từ "${activeEditorSection.title}" sang "${targetSec.title}".`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể chuyển Audio.', 'error');
    } finally {
      setSavingSecAudio(false);
    }
  };

  const handleMergeExerciseSectionIntoStory = async (
    exerciseSec: ReadingSectionRecord,
    targetStorySec: ReadingSectionRecord
  ) => {
    if (!exerciseSec || !targetStorySec || exerciseSec.id === targetStorySec.id) return;

    const testStudentIds = new Set(
      workspace.students.filter((s) => Boolean(s.is_test_student)).map((s) => s.id)
    );
    const hasRealStudentSub = submissions.some(
      (sub) => sub.section_id === exerciseSec.id && !testStudentIds.has(sub.student_id)
    );
    if (hasRealStudentSub) {
      onNotify(
        `Không thể gộp tự động vì đã có học sinh thật làm bài ở "${exerciseSec.title}".`,
        'error'
      );
      return;
    }

    const exActs = activities
      .filter((a) => a.section_id === exerciseSec.id)
      .sort((a, b) => a.sort_order - b.sort_order);
    const autoExtractedDrafts =
      exActs.length === 0
        ? extractAutoActivitiesFromExerciseMarkdown(
            exerciseSec.content_markdown ?? '',
            exerciseSec.title
          )
        : [];
    if (exActs.length === 0 && autoExtractedDrafts.length === 0) {
      onNotify(`Mục "${exerciseSec.title}" chưa có bài tập nào để gộp.`, 'info');
      return;
    }

    setMergingSecIntoStory(true);
    try {
      const existingTargetCount = activities.filter(
        (a) => a.section_id === targetStorySec.id
      ).length;

      let mergedCount = 0;
      if (exActs.length > 0) {
        for (let idx = 0; idx < exActs.length; idx++) {
          const act = exActs[idx];
          await dataService.upsertReadingActivity({
            ...act,
            section_id: targetStorySec.id,
            sort_order: existingTargetCount + idx + 1,
          });
        }
        mergedCount = exActs.length;
      } else {
        for (let idx = 0; idx < autoExtractedDrafts.length; idx++) {
          const draft = autoExtractedDrafts[idx];
          await dataService.upsertReadingActivity({
            section_id: targetStorySec.id,
            sort_order: existingTargetCount + idx + 1,
            title: draft.title,
            instruction: draft.instruction,
            activity_type: draft.activity_type,
            grading_mode: draft.grading_mode,
            payload: draft.payload,
            answer_key: draft.answer_key,
          });
        }
        mergedCount = autoExtractedDrafts.length;
      }

      if (exerciseSec.audio_url?.trim() && !targetStorySec.audio_url?.trim()) {
        await dataService.upsertReadingSection({
          ...targetStorySec,
          audio_url: exerciseSec.audio_url.trim(),
        });
      }

      await dataService.deleteReadingSection(exerciseSec.id);
      pendingSelectSecIdRef.current = targetStorySec.id;
      setSelectedEditorSecId(targetStorySec.id);
      setMergeIntoStoryTargetId('');
      await onReloadWorkspace();
      onNotify(
        `Đã gộp ${mergedCount} bài tập từ "${exerciseSec.title}" vào cột Phải của "${targetStorySec.title}" (hiển thị chia đôi màn hình)!`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể gộp bài tập vào chương truyện.',
        'error'
      );
    } finally {
      setMergingSecIntoStory(false);
    }
  };

  const persistSectionMarkdown = async (
    sec: ReadingSectionRecord,
    nextMarkdown: string,
    successMsg: string
  ) => {
    const saved = await dataService.upsertReadingSection({
      id: sec.id,
      book_id: sec.book_id,
      category: sec.category,
      title: sec.title,
      sort_order: sec.sort_order,
      is_unlocked: sec.is_unlocked,
      content_markdown: nextMarkdown,
      word_count: countMarkdownWords(nextMarkdown),
      audio_url: sec.audio_url ?? null,
      audio_start_sec: sec.audio_start_sec ?? null,
      audio_end_sec: sec.audio_end_sec ?? null,
    });
    pendingSelectSecIdRef.current = saved.id;
    await onReloadWorkspace();
    onNotify(successMsg, 'success');
  };

  const handleSaveChapterMarkdownDraft = async () => {
    if (!activeEditorSection) return;
    setSavingStoryMd(true);
    try {
      await persistSectionMarkdown(
        activeEditorSection,
        storyMdDraft,
        `Đã lưu nội dung Markdown (${countMarkdownWords(storyMdDraft)} từ) cho "${activeEditorSection.title}".`
      );
      setEditingStoryMdOpen(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể lưu nội dung chương.', 'error');
    } finally {
      setSavingStoryMd(false);
    }
  };

  const resolveSelectedInsertPosition = (
    overrideKey?: string
  ): InsertSectionImagePosition => {
    const key = overrideKey ?? newChapImgPos;
    if (key === 'top') return 'top';
    if (key === 'cursor') {
      return { cursorOffset: storyMdCursorRef.current.start };
    }
    const afterMatch = key.match(/^after-(\d+)$/);
    if (afterMatch) {
      return { afterBlockIndex: Number(afterMatch[1]) };
    }
    return 'bottom';
  };

  const handleUploadChapterImageFile = async (
    file: File,
    targetIndex: number | null,
    overridePosKey?: string
  ) => {
    if (!activeEditorSection) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP...).', 'error');
      return;
    }
    const busyKey = targetIndex !== null ? `replace-${targetIndex}` : 'insert-new';
    setImgActionBusyKey(busyKey);
    try {
      const maxWidth = isCharacterOrIntroSection(activeEditorSection) ? 1200 : 900;
      const compressed = await compressReadingIllustrationToWebp(file, {
        maxWidth,
        quality: 0.78,
      });
      const safeName = `chap_${activeEditorSection.id.slice(0, 8)}_${Date.now()}.webp`;
      const uploadedUrl = await dataService.uploadReadingMediaImage(
        activeEditorSection.book_id,
        safeName,
        compressed.blob,
        compressed.dataUrl
      );
      const currentMd = editingStoryMdOpen
        ? storyMdDraft
        : activeEditorSection.content_markdown ?? '';
      if (targetIndex !== null) {
        const draftAlt = imgDraftMap[targetIndex]?.alt;
        const nextMd = replaceSectionMarkdownImage(currentMd, targetIndex, uploadedUrl, draftAlt);
        setStoryMdDraft(nextMd);
        await persistSectionMarkdown(
          activeEditorSection,
          nextMd,
          `Đã thay ảnh #${targetIndex + 1} (.webp ${compressed.width}px) và dọn ảnh cũ trên Storage!`
        );
      } else {
        const altToUse = newChapImgAlt.trim() || activeEditorSection.title;
        const pos = resolveSelectedInsertPosition(overridePosKey);
        const nextMd = insertSectionMarkdownImage(currentMd, uploadedUrl, altToUse, pos);
        setNewChapImgUrl('');
        setNewChapImgAlt('');
        setStoryMdDraft(nextMd);
        await persistSectionMarkdown(
          activeEditorSection,
          nextMd,
          `Đã chèn ảnh mới (.webp ${compressed.width}px) vào vị trí đã chọn!`
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể tải ảnh chương lên.', 'error');
    } finally {
      setImgActionBusyKey(null);
      replacingImgIdxRef.current = null;
    }
  };

  const handleSaveImageMeta = async (targetIndex: number) => {
    if (!activeEditorSection) return;
    const draft = imgDraftMap[targetIndex];
    if (!draft || !draft.url.trim()) {
      onNotify('URL ảnh không được để trống.', 'error');
      return;
    }
    setImgActionBusyKey(`save-${targetIndex}`);
    try {
      const nextMd = replaceSectionMarkdownImage(
        activeEditorSection.content_markdown ?? '',
        targetIndex,
        draft.url.trim(),
        draft.alt
      );
      await persistSectionMarkdown(
        activeEditorSection,
        nextMd,
        `Đã cập nhật ảnh #${targetIndex + 1}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể cập nhật ảnh.', 'error');
    } finally {
      setImgActionBusyKey(null);
    }
  };

  const handleRemoveChapterImage = async (targetIndex: number) => {
    if (!activeEditorSection) return;
    setImgActionBusyKey(`remove-${targetIndex}`);
    try {
      const nextMd = removeSectionMarkdownImage(
        activeEditorSection.content_markdown ?? '',
        targetIndex
      );
      await persistSectionMarkdown(
        activeEditorSection,
        nextMd,
        `Đã xóa ảnh #${targetIndex + 1} khỏi chương và dọn file trên Storage.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể xóa ảnh.', 'error');
    } finally {
      setImgActionBusyKey(null);
    }
  };

  const handleInsertImageByUrl = async (overridePosKey?: string) => {
    if (!activeEditorSection) return;
    if (!newChapImgUrl.trim()) {
      onNotify('Vui lòng dán URL ảnh trước khi chèn.', 'error');
      return;
    }
    setImgActionBusyKey('insert-new');
    try {
      const baseMd = editingStoryMdOpen
        ? storyMdDraft
        : activeEditorSection.content_markdown ?? '';
      const nextMd = insertSectionMarkdownImage(
        baseMd,
        newChapImgUrl.trim(),
        newChapImgAlt.trim() || activeEditorSection.title,
        resolveSelectedInsertPosition(overridePosKey)
      );
      setNewChapImgUrl('');
      setNewChapImgAlt('');
      setStoryMdDraft(nextMd);
      await persistSectionMarkdown(
        activeEditorSection,
        nextMd,
        'Đã chèn ảnh mới vào đúng vị trí trong chương!'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể chèn ảnh.', 'error');
    } finally {
      setImgActionBusyKey(null);
    }
  };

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

  const handleToggleAssignedStudent = async (book: ReadingBookRecord, stuId: string) => {
    const bookId = book.id;
    const rawBook = books.find((b) => b.id === bookId) ?? book;
    const serverIds = sanitizeAssignedStudentIds(
      rawBook.assigned_student_ids,
      validStudentIdSet
    );

    if (!inflightAssignedRef.current.has(bookId)) {
      baselineAssignedRef.current[bookId] = serverIds;
    }

    const currentIds = latestAssignedRef.current[bookId] ?? getAssignedIds(rawBook);
    const nextIds = toggleAssignedStudentId(currentIds, stuId, validStudentIdSet);
    latestAssignedRef.current[bookId] = nextIds;
    setAssignedOverride((prev) => ({ ...prev, [bookId]: nextIds }));

    if (inflightAssignedRef.current.has(bookId)) {
      return;
    }

    inflightAssignedRef.current.add(bookId);
    setSavingAssignedBookIds((prev) => ({ ...prev, [bookId]: true }));
    let lastCommitted: string[] | null = null;

    try {
      while (true) {
        const target = latestAssignedRef.current[bookId];
        if (!target) break;
        const saved = await dataService.updateReadingBookAssignedStudents(bookId, target);
        const committed = sanitizeAssignedStudentIds(
          saved.assigned_student_ids,
          validStudentIdSet
        );
        lastCommitted = committed;
        baselineAssignedRef.current[bookId] = committed;

        if (latestAssignedRef.current[bookId] !== target) {
          continue;
        }

        await onReloadWorkspace(['reading_books']);

        if (latestAssignedRef.current[bookId] !== target) {
          continue;
        }

        delete latestAssignedRef.current[bookId];
        delete baselineAssignedRef.current[bookId];
        if (mountedRef.current) {
          onNotify(
            committed.length === 0
              ? `Đã bỏ giao sách "${book.title}" cho tất cả học sinh.`
              : `Đã cập nhật: giao sách "${book.title}" cho ${committed.length} học sinh.`
          );
        }
        break;
      }
    } catch (err) {
      const fallback = baselineAssignedRef.current[bookId] ?? serverIds;
      delete latestAssignedRef.current[bookId];
      delete baselineAssignedRef.current[bookId];
      if (mountedRef.current) {
        if (lastCommitted !== null) {
          setAssignedOverride((prev) => ({ ...prev, [bookId]: fallback }));
          void onReloadWorkspace(['reading_books']);
        } else {
          setAssignedOverride((prev) => {
            if (!(bookId in prev)) return prev;
            const { [bookId]: _drop, ...rest } = prev;
            return rest;
          });
        }
        onNotify(err instanceof Error ? err.message : 'Lỗi cập nhật học sinh.', 'error');
      }
    } finally {
      inflightAssignedRef.current.delete(bookId);
      if (mountedRef.current) {
        setSavingAssignedBookIds((prev) => {
          if (!(bookId in prev)) return prev;
          const { [bookId]: _drop, ...rest } = prev;
          return rest;
        });
      }
    }
  };

  const handleToggleSectionLock = async (sec: ReadingSectionRecord) => {
    try {
      await dataService.upsertReadingSection({
        ...sec,
        is_unlocked: !sec.is_unlocked,
      });
      await onReloadWorkspace();
      onNotify(
        !sec.is_unlocked
          ? `Đã mở khóa mục "${sec.title}".`
          : `Đã khóa tạm thời mục "${sec.title}".`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi khóa/mở chương.', 'error');
    }
  };

  const handleSaveAnswerKey = async (act: ReadingActivityRecord, clear = false) => {
    setSavingKeyId(act.id);
    try {
      const nextKey: ReadingAnswerKey = clear
        ? null
        : ((keyDrafts[act.id] ?? null) as ReadingAnswerKey);
      await dataService.updateReadingActivityAnswerKey(act.id, nextKey);
      await onReloadWorkspace();
      onNotify(
        clear
          ? `Đã xóa đáp án của "${act.title || act.instruction.slice(0, 28)}".`
          : `Đã lưu đáp án chuẩn & tự động chấm lại các bài nộp của mục này!`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi lưu đáp án.', 'error');
    } finally {
      setSavingKeyId(null);
    }
  };

  const openCreateBookModal = () => {
    setEditingBookTarget(null);
    setBookModalTab('general');
    setBookModalOpen(true);
  };

  const openEditBookModal = (
    book: ReadingBookRecord,
    tab: ReadingBookEditorTab = 'general'
  ) => {
    setEditingBookTarget(book);
    setBookModalTab(tab);
    setBookModalOpen(true);
  };

  const openCreateSectionModal = () => {
    setEditingSectionTarget(null);
    setNewSecTitle('');
    setNewSecCat('chapter_check');
    setNewSecSort(bookSections.reduce((m, s) => Math.max(m, s.sort_order), 0) + 1);
    setSectionModalOpen(true);
  };

  const openEditSectionModal = (sec: ReadingSectionRecord) => {
    setEditingSectionTarget(sec);
    setNewSecTitle(sec.title);
    setNewSecCat(sec.category);
    setNewSecSort(sec.sort_order);
    setSectionModalOpen(true);
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBook || !newSecTitle.trim()) return;
    try {
      const nextSort =
        editingSectionTarget
          ? Math.max(1, Number(newSecSort) || 1)
          : bookSections.reduce((m, s) => Math.max(m, s.sort_order), 0) + 1;
      const saved = await dataService.upsertReadingSection({
        id: editingSectionTarget?.id,
        book_id: selectedBook.id,
        category: newSecCat,
        title: newSecTitle.trim(),
        sort_order: nextSort,
        is_unlocked: editingSectionTarget ? editingSectionTarget.is_unlocked : true,
        ...(editingSectionTarget
          ? {
              content_markdown: editingSectionTarget.content_markdown ?? null,
              word_count: editingSectionTarget.word_count ?? 0,
              audio_url: editingSectionTarget.audio_url ?? null,
              audio_start_sec: editingSectionTarget.audio_start_sec ?? null,
              audio_end_sec: editingSectionTarget.audio_end_sec ?? null,
            }
          : {}),
      });
      await onReloadWorkspace();
      pendingSelectSecIdRef.current = saved.id;
      setSelectedEditorSecId(saved.id);
      setSectionModalOpen(false);
      setEditingSectionTarget(null);
      setNewSecTitle('');
      onNotify(
        editingSectionTarget
          ? `Đã cập nhật chương "${saved.title}".`
          : `Đã thêm mục "${saved.title}".`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể lưu chương/mục.', 'error');
    }
  };

  const openReviewDrawer = (
    studentId: string,
    sectionId: string,
    focusActivityId?: string | null
  ) => {
    const sub = submissions.find(
      (s) => s.student_id === studentId && s.section_id === sectionId
    );
    setFeedbackDraft(sub?.teacher_feedback ?? '');
    setItemNotesDraft(sub?.teacher_item_notes ?? {});
    setManualEvaluationsDraft(sub?.manual_evaluations ?? {});
    setReviewCell({ studentId, sectionId, focusActivityId: focusActivityId ?? null });
  };

  const handleCopyZaloProgress = (stuId: string) => {
    if (!selectedBook) return;
    const stu = workspace.students.find((s) => s.id === stuId);
    if (!stu) return;
    const stuSubs = submissions.filter(
      (s) =>
        s.book_id === selectedBook.id &&
        s.student_id === stu.id &&
        (s.status === 'submitted' || s.status === 'reviewed')
    );
    const totalAutoScore = stuSubs.reduce((sum, s) => sum + (s.auto_score ?? 0), 0);
    const totalAutoPossible = stuSubs.reduce((sum, s) => sum + (s.auto_total ?? 0), 0);
    const avgPct =
      totalAutoPossible > 0
        ? `${Math.round((totalAutoScore / totalAutoPossible) * 100)}% (${totalAutoScore}/${totalAutoPossible} câu tự động)`
        : 'Đang cập nhật';
    const latestNote =
      stuSubs
        .filter((s) => s.teacher_feedback?.trim())
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]
        ?.teacher_feedback ?? '';
    const avgWpm = computeAverageReadingWpm(stuSubs);

    const msg =
      `📚 Báo cáo Đọc mở rộng (${selectedBook.title}) — Học sinh: ${stu.name}\n` +
      `• Tiến độ hoàn thành: ${stuSubs.length}/${bookSections.length} mục\n` +
      `• Kết quả bài tập đọc hiểu: ${avgPct}\n` +
      (avgWpm > 0 ? `• Tốc độ đọc trung bình: ${avgWpm} WPM\n` : '') +
      (latestNote ? `• Nhận xét của giáo viên: ${latestNote}\n` : '') +
      `• Link tự học tiếp: ${buildStudentHubLink()} (PIN: ${stu.pin_code})`;

    navigator.clipboard
      ?.writeText(msg)
      .then(() => onNotify(`Đã copy báo cáo đọc sách của ${stu.name} để gửi Zalo!`))
      .catch(() => onNotify(msg, 'info'));
  };

  // Active Review Drawer Computed Data
  const activeReviewStudent = reviewCell
    ? workspace.students.find((s) => s.id === reviewCell.studentId) ?? null
    : null;
  const activeReviewSection = reviewCell
    ? bookSections.find((s) => s.id === reviewCell.sectionId) ?? null
    : null;
  const activeReviewSub: ReadingSubmissionRecord | null = reviewCell
    ? submissions.find(
        (s) =>
          s.student_id === reviewCell.studentId && s.section_id === reviewCell.sectionId
      ) ?? null
    : null;
  const activeReviewActivities = useMemo(
    () =>
      reviewCell
        ? activities
            .filter((a) => a.section_id === reviewCell.sectionId)
            .sort((a, b) => a.sort_order - b.sort_order)
        : [],
    [activities, reviewCell]
  );

  const handleSaveTeacherReview = async (options?: {
    redoRequired?: boolean;
    markAllRemainingGraded?: boolean;
    keepPendingPartial?: boolean;
    overrideItemNotes?: ReadingTeacherItemNotesMap;
    manualEvaluations?: Record<string, ReadingManualEvaluationEntry>;
  }) => {
    if (!activeReviewSub) return;
    setSavingReview(true);
    const redoRequired = Boolean(options?.redoRequired);
    const prevMeta = getReadingWorkflowMeta(itemNotesDraft);
    const nowIso = new Date().toISOString();
    let workingNotes: ReadingTeacherItemNotesMap = {
      ...(options?.overrideItemNotes ?? itemNotesDraft),
    };
    const activeAudit = auditReadingSubmissionPendingParts(
      { ...activeReviewSub, teacher_item_notes: workingNotes, teacher_feedback: feedbackDraft },
      activeReviewActivities,
      getLocalReviewedAt('reading', activeReviewSub.id)
    );
    if (options?.markAllRemainingGraded) {
      for (const actId of activeAudit.ungradedActivityIds) {
        workingNotes = setActivityExplicitlyGraded(workingNotes, actId, true);
      }
      workingNotes[READING_SECTION_REVIEWED_KEY] = nowIso;
    } else if (!options?.keepPendingPartial && activeAudit.answeredOpenCount === 0) {
      workingNotes[READING_SECTION_REVIEWED_KEY] = nowIso;
    }

    const nextNotes = setReadingWorkflowMeta(workingNotes, {
      redo_required: redoRequired,
      requested_at: redoRequired ? nowIso : prevMeta?.requested_at,
      resolved_at: redoRequired ? undefined : nowIso,
    });
    const nextManualEvaluations =
      options?.manualEvaluations ?? manualEvaluationsDraft;
    try {
      await dataService.reviewReadingSubmission({
        submissionId: activeReviewSub.id,
        teacherFeedback: feedbackDraft,
        teacherItemNotes: nextNotes,
        manualEvaluations: nextManualEvaluations,
        gradingStatus: options?.keepPendingPartial
          ? 'pending_review'
          : 'teacher_graded',
        redoRequired,
      });
      let notifError: string | null = null;
      if (!options?.keepPendingPartial) {
        const preview =
          extractReadingFeedbackPreview(feedbackDraft, nextNotes) ||
          (redoRequired
            ? 'Thầy/cô yêu cầu em xem sửa lỗi & viết lại câu chuẩn.'
            : worksheetId
              ? 'Thầy/cô đã chấm và nhận xét phiếu bài tập này.'
              : 'Thầy/cô đã chấm và nhận xét phần đọc mở rộng này.');
        const notifTitle =
          selectedBook && activeReviewSection
            ? `${selectedBook.title} · ${activeReviewSection.title}`
            : activeReviewSection?.title || selectedBook?.title || 'Đọc mở rộng';
        try {
          await feedbackReceiptService.notifyStudentOfTeacherFeedback({
            studentId: activeReviewSub.student_id,
            moduleType: 'reading',
            sourceId: activeReviewSub.id,
            containerId: selectedBook?.id ?? activeReviewSub.book_id,
            sectionKey: activeReviewSub.section_id,
            title: notifTitle,
            summaryPreview: preview,
            requiresRedo: redoRequired,
          });
        } catch (err) {
          notifError = err instanceof Error ? err.message : 'Không thể gửi thông báo.';
        }
      }
      try {
        window.localStorage.removeItem(getReadingGradeDraftKey(activeReviewSub.id));
      } catch {
        // ignore
      }
      await onReloadWorkspace();
      onNotify(
        notifError
          ? `Đã lưu bài chấm nhưng gửi thông báo lỗi: ${notifError}`
          : redoRequired
            ? 'Đã đánh dấu Yêu cầu HS sửa lại câu sai & gửi phản hồi!'
            : options?.keepPendingPartial
              ? 'Đã lưu tạm bản nháp (chưa gửi thông báo cho học sinh).'
              : 'Đã hoàn tất chấm & gửi phản hồi cho học sinh!',
        notifError ? 'error' : 'success'
      );
      setReviewCell(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi lưu nhận xét.', 'error');
    } finally {
      setSavingReview(false);
    }
  };

  // Speed-Grading Queue across tracked students & sections in the selected book
  const gradingQueue = useMemo(() => {
    if (!selectedBook) return [];
    const list: Array<{ studentId: string; sectionId: string; needsReview: boolean }> = [];
    for (const stu of trackedStudents) {
      for (const sec of bookSections) {
        const sub = submissions.find(
          (s) =>
            s.book_id === selectedBook.id &&
            s.student_id === stu.id &&
            s.section_id === sec.id
        );
        if (!sub) continue;
        const secActs = activities.filter((a) => a.section_id === sec.id);
        const audit = auditReadingSubmissionPendingParts(
          sub,
          secActs,
          getLocalReviewedAt('reading', sub.id)
        );
        if (audit.state === 'not_submitted') continue;
        list.push({
          studentId: stu.id,
          sectionId: sec.id,
          needsReview: audit.isPending || isSubmissionRedoResubmitted(sub),
        });
      }
    }
    return list;
  }, [selectedBook, trackedStudents, bookSections, submissions, activities]);

  const currentQueueIdx = reviewCell
    ? gradingQueue.findIndex(
        (q) =>
          q.studentId === reviewCell.studentId && q.sectionId === reviewCell.sectionId
      )
    : -1;

  const prevQueueCell =
    currentQueueIdx > 0 ? gradingQueue[currentQueueIdx - 1] : null;

  const pendingQueueItems = gradingQueue.filter(
    (q) =>
      q.needsReview &&
      !(
        reviewCell &&
        q.studentId === reviewCell.studentId &&
        q.sectionId === reviewCell.sectionId
      )
  );
  const nextPendingQueueCell =
    (currentQueueIdx >= 0
      ? gradingQueue
          .slice(currentQueueIdx + 1)
          .find((q) => q.needsReview) ??
        gradingQueue
          .slice(0, currentQueueIdx)
          .find((q) => q.needsReview)
      : pendingQueueItems[0]) ??
    (currentQueueIdx >= 0 && currentQueueIdx < gradingQueue.length - 1
      ? gradingQueue[currentQueueIdx + 1]
      : null);

  const handleResetSubmission = async () => {
    if (!reviewCell) return;
    try {
      await dataService.resetReadingSubmission(reviewCell.studentId, reviewCell.sectionId);
      await onReloadWorkspace();
      setResetConfirmOpen(false);
      setReviewCell(null);
      onNotify('Đã đặt lại dữ liệu mục này của học sinh.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể reset mục này.', 'error');
    }
  };

  const hasEllisIsland = books.some(
    (b) => b.title.trim().toLowerCase() === 'ellis island'
  );

  return (
    <div className="space-y-5">
      {worksheetId ? (
        <header
          className="sticky top-14 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)]/95 px-1 py-2.5 backdrop-blur-sm"
          data-testid="seamless-worksheet-header"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={onBackToAssignments}
              className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
            >
              ← <span className="hidden sm:inline">Phiếu bài tập</span>
            </button>
            <span className="text-[var(--fc-ui-divider)]" aria-hidden="true">/</span>
            <h1 className="truncate text-base sm:text-lg font-bold text-[var(--fc-ui-text)]">
              {worksheet?.title ?? 'Không tìm thấy phiếu'}
            </h1>
            {worksheet ? (
              <span
                className={`hidden sm:inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  worksheet.status === 'published'
                    ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
                    : 'bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-muted)]'
                }`}
              >
                {worksheet.status === 'published' ? '✓ Đã giao' : 'Bản nháp'}
              </span>
            ) : null}
          </div>

          {worksheet ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="worksheet-preview-btn"
                aria-label="Làm thử như học sinh"
                onClick={() => setWorksheetPreviewOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-3.5 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
              >
                <Eye className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Làm thử như học sinh</span>
              </button>
              <button
                type="button"
                data-testid="worksheet-primary-deliver-btn"
                onClick={() => setWorksheetDeliveryOpen(true)}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] px-5 text-sm font-bold text-white shadow-xs hover:bg-[var(--fc-study-hover)]"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>Giao bài →</span>
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Tùy chọn phiếu bài tập"
                    className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)]"
                  >
                    <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onClick={() => setSubTab(subTab === 'tracker' ? 'editor' : 'tracker')}>
                    <Users className="w-4 h-4" />
                    <span>{subTab === 'tracker' ? 'Chỉnh sửa nội dung' : 'Xem ma trận tiến độ'}</span>
                  </DropdownMenuItem>
                  {worksheet.status === 'published' ? (
                    <DropdownMenuItem onClick={() => setUnpublishConfirmOpen(true)}>
                      <RotateCcw className="w-4 h-4 text-[var(--fc-study-pending)]" />
                      <span>Thu hồi về bản nháp</span>
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => setDeleteBookTarget(worksheet)}
                    className="text-[var(--fc-study-error)] focus:text-[var(--fc-study-error)]"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Xóa phiếu bài tập</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : null}
        </header>
      ) : (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-semibold text-[var(--fc-ui-text)] tracking-tight"
            style={{ fontFamily: 'var(--fc-font-display)' }}
          >
            Đọc mở rộng
          </h1>
          <p className="text-sm text-[var(--fc-ui-muted)] mt-0.5">
            Giao sách đọc phân cấp theo chương, chấm bài nghiên cứu/thảo luận &amp; cài đáp án trực quan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setSmartImportInitMode('new_book');
              setSmartImportOpen(true);
            }}
            className="border-[var(--fc-ui-divider)] bg-white text-fc-text hover:bg-[var(--fc-ui-workspace)]"
          >
            <Sparkles className="w-4 h-4 text-[var(--fc-study-primary)]" />
            <span>Nhập hàng loạt</span>
          </Button>

          <Button
            type="button"
            onClick={openCreateBookModal}
            className="bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm sách mới</span>
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Tác vụ khác cho Đọc mở rộng"
                className="border-[var(--fc-ui-divider)] bg-white text-fc-text hover:bg-[var(--fc-ui-workspace)]"
              >
                <MoreHorizontal className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel>Tác vụ nhanh</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {selectedBook ? (
                <DropdownMenuItem
                  onClick={() => {
                    const url = buildStudentHubLink({
                      bookId: selectedBook.id,
                    });
                    window.open(url, '_blank', 'noopener');
                  }}
                >
                  <Eye className="w-4 h-4" />
                  <span>Mở link Học sinh</span>
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onClick={() => setStorageCleanupOpen(true)}>
                <HardDrive className="w-4 h-4 text-[var(--fc-study-error)]" />
                <span>Dọn ảnh Storage</span>
              </DropdownMenuItem>
              {!hasEllisIsland ? (
                <DropdownMenuItem
                  disabled={seeding}
                  onClick={() => void handleSeedEllisIsland()}
                >
                  <Sparkles className="w-4 h-4 text-[var(--fc-study-success)]" />
                  <span>
                    {seeding ? 'Đang nạp 14 mục...' : 'Nạp sách mẫu Ellis Island'}
                  </span>
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      )}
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
            <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-5 space-y-4 shadow-xs">
              {bookSections.length > 0 && (()=>{const chapter=bookSections.find(sec=>sec.id===chapterPreviewId)??bookSections[0];const chapterRows=gradingQueue.filter(q=>q.sectionId===chapter.id);const pending=chapterRows.filter(q=>q.needsReview);return <section className="fc-context-workbench" aria-label="Theo dõi từng chương" data-testid="reading-chapter-preview"><div className="fc-context-workbench__detail"><span className="fc-context-workbench__kicker">MỤC LỤC · {bookSections.length} MỤC</span><h3>{selectedBook.title}</h3><div className="grid gap-1">{bookSections.map(sec=><button key={sec.id} type="button" className="fc-context-workbench__select text-left" aria-pressed={sec.id===chapter.id} onClick={()=>setChapterPreviewId(sec.id)}>{sec.title} · {gradingQueue.filter(q=>q.sectionId===sec.id).length}/{trackedStudents.length} có bài nộp</button>)}</div></div><aside className="fc-context-workbench__detail"><span className="fc-context-workbench__kicker">{selectedBook.title}</span><h3>{chapter.title}</h3><div className="fc-context-workbench__dark"><p>{chapterRows.length}/{trackedStudents.length} học viên có bài nộp</p><small>{pending.length} bài đang cần xem</small></div><p>{Math.max(0,trackedStudents.length-chapterRows.length)} học viên chưa có bài nộp được ghi nhận. Chưa có bài nộp không đồng nghĩa chưa đọc.</p>{pending.map(row=><button type="button" key={row.studentId} className="fc-button min-h-11 px-3 text-left" onClick={()=>openReviewDrawer(row.studentId,chapter.id)}>Xem bài · {trackedStudents.find(stu=>stu.id===row.studentId)?.name ?? 'Học sinh'}</button>)}</aside></section>;})()}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fc-ui-muted)]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--fc-study-selected)] text-[var(--fc-ui-text)] border border-[var(--fc-study-selected-border)] font-semibold">
                    <Users className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                    <span>Đang theo dõi {trackedStudents.length} học sinh</span>
                  </span>
                  {!worksheetId ? (
                    <button
                      type="button"
                      onClick={() => setAssignPickerOpen((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold transition-colors ${
                        assignPickerOpen
                          ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                          : 'bg-white hover:bg-[var(--fc-ui-workspace)] text-fc-text border-[var(--fc-ui-divider)]'
                      }`}
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      <span>Giao sách ({selectedAssignedIds.length})</span>
                      {savingAssignedBookIds[selectedBook.id] ? (
                        <span className="text-[10px] opacity-80 font-normal">Đang lưu…</span>
                      ) : null}
                    </button>
                  ) : null}
                  <span>
                    Nhấp vào từng ô mục để xem chi tiết, chấm câu tự luận hoặc gửi nhận xét.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-fc-workspace border border-fc-control" />
                    Chưa làm
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[var(--fc-study-pending-bg)] border border-fc-pending" />
                    Đang làm
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--fc-study-error)]" />
                    Chấm đỏ: Chưa chấm / HS vừa sửa lại
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-fc-pending" />
                    Chấm cam: Chấm dở
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[var(--fc-study-success-bg)] border border-fc-success" />
                    GV đã chấm
                  </span>
                </div>
              </div>

              {/* Matrix quick status filter */}
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc ma trận theo trạng thái">
                {(
                  [
                    { id: 'all' as const, label: 'Tất cả' },
                    { id: 'ungraded' as const, label: 'Chờ chấm' },
                    { id: 'partial' as const, label: 'Chấm dở' },
                    { id: 'check' as const, label: 'Cần kiểm tra' },
                  ] as const
                ).map((tab) => {
                  const active = matrixStatusFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setMatrixStatusFilter(tab.id)}
                      className={`min-h-8 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                          : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {assignPickerOpen && !worksheetId ? (
                <div
                  data-testid="reading-assign-picker"
                  className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/80 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-fc-text">
                        Chọn học sinh được giao &amp; theo dõi trong sách &ldquo;{selectedBook.title}&rdquo; ({selectedAssignedIds.length} HS):
                      </span>
                      {savingAssignedBookIds[selectedBook.id] ? (
                        <span className="text-[11px] font-semibold text-[var(--fc-study-primary)]">Đang lưu…</span>
                      ) : null}
                      {hiddenAssignedCount > 0 ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--fc-study-pending)] font-semibold">
                          <span>(+{hiddenAssignedCount} HS ở lớp/hệ khác)</span>
                          {onClearFilters ? (
                            <button
                              type="button"
                              onClick={onClearFilters}
                              className="underline hover:text-[var(--fc-study-pending)] font-bold"
                            >
                              Hiện tất cả
                            </button>
                          ) : null}
                        </span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => setAssignPickerOpen(false)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-[var(--fc-ui-divider)] hover:bg-fc-workspace font-semibold text-fc-text"
                    >
                      Đóng
                    </button>
                  </div>
                  {students.length === 0 ? (
                    <p className="text-xs text-fc-muted">Không có học sinh nào khớp bộ lọc lớp/lộ trình hiện tại.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {students.map((stu) => {
                        const checked = selectedAssignedIds.includes(stu.id);
                        return (
                          <label
                            key={stu.id}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs cursor-pointer transition-colors ${
                              checked
                                ? 'bg-[var(--fc-study-selected)] border-[var(--fc-study-primary)]/45 text-[var(--fc-ui-text)]'
                                : 'bg-white border-[var(--fc-ui-divider)] text-fc-text hover:bg-fc-workspace'
                            }`}
                          >
                            <input
                              type="checkbox"
                              data-testid={`reading-assign-checkbox-${stu.id}`}
                              checked={checked}
                              onChange={() => void handleToggleAssignedStudent(selectedBook, stu.id)}
                              className="rounded border-fc-control text-[var(--fc-study-primary)]"
                            />
                            <span className="font-semibold">{stu.name}</span>
                            {stu.is_test_student ? (
                              <span className="px-1 py-0.2 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] text-[10px] font-bold">
                                TEST
                              </span>
                            ) : null}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}

              {trackedStudents.length === 0 ? (
                hasExplicitAssignment &&
                totalAssignedCount > 0 &&
                (selectedClassId !== 'all' || selectedTrack !== 'all') ? (
                  <FilteredEmptyBanner
                    selectedClassId={selectedClassId}
                    selectedTrack={selectedTrack}
                    classes={workspace.classes}
                    entityLabel="học viên được giao sách này"
                    onResetFilters={onClearFilters}
                  />
                ) : !worksheetId ? (
                  <div className="p-8 rounded-2xl border border-dashed border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/60 text-center space-y-2.5">
                    <p className="text-sm font-bold text-fc-text">
                      Chưa có học sinh nào được giao cuốn sách này.
                    </p>
                    <p className="text-xs text-fc-muted">
                      Chỉ những học sinh được giao sách mới xuất hiện trong danh sách theo dõi.
                    </p>
                    <div>
                      <button
                        type="button"
                        onClick={() => setAssignPickerOpen(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-extrabold"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Chọn học sinh để giao sách</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-8 text-center text-sm text-fc-muted">
                    Phiếu bài tập chưa có người nhận nào.
                  </div>
                )
              ) : (
                <div className="space-y-4">
                  {trackedStudents
                    .filter((stu) => {
                      if (matrixStatusFilter === 'all') return true;
                      const stuSubs = submissions.filter(
                        (s) => s.book_id === selectedBook.id && s.student_id === stu.id
                      );
                      return stuSubs.some((sub) => {
                        const secActs = activities.filter((a) => a.section_id === sub.section_id);
                        const audit = auditReadingSubmissionPendingParts(
                          sub,
                          secActs,
                          getLocalReviewedAt('reading', sub.id)
                        );
                        if (matrixStatusFilter === 'ungraded') {
                          return audit.state === 'ungraded_open' || isSubmissionRedoResubmitted(sub);
                        }
                        if (matrixStatusFilter === 'partial') {
                          return audit.state === 'partially_graded';
                        }
                        return audit.state === 'unreviewed_section';
                      });
                    })
                    .map((stu) => {
                    const stuSubs = submissions.filter(
                      (s) => s.book_id === selectedBook.id && s.student_id === stu.id
                    );
                    const subBySec = new Map(stuSubs.map((s) => [s.section_id, s]));
                    const completedCount = stuSubs.filter(
                      (s) => s.status === 'submitted' || s.status === 'reviewed'
                    ).length;
                    const totalMinutes = Math.max(
                      0,
                      Math.round(
                        stuSubs.reduce((acc, s) => acc + (s.time_spent_seconds ?? 0), 0) / 60
                      )
                    );
                    const latestSub = stuSubs.toSorted((a, b) =>
                      b.updated_at.localeCompare(a.updated_at)
                    )[0];
                    const pct =
                      bookSections.length > 0
                        ? Math.round((completedCount / bookSections.length) * 100)
                        : 0;
                    const avgWpm = computeAverageReadingWpm(stuSubs);

                    return (
                      <div
                        key={stu.id}
                        className="p-4 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-extrabold text-[var(--fc-ui-text)]">
                                {stu.name}
                              </span>
                              {stu.is_test_student ? (
                                <span className="px-1.5 py-0.5 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/30 text-[10px] font-extrabold">
                                  TEST
                                </span>
                              ) : null}
                              {legacySubmittedOnlyIds.has(stu.id) && !worksheetId ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/30 text-[11px] font-bold">
                                    Đã làm bài · Chưa gán đích danh
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleAssignedStudent(selectedBook, stu.id)}
                                    className="px-2 py-0.5 rounded-full bg-white hover:bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-[11px] font-bold transition-colors"
                                  >
                                    Gán vào danh sách
                                  </button>
                                </span>
                              ) : null}
                              <span className="px-2 py-0.5 rounded-full bg-fc-selected text-[var(--fc-study-primary)] text-[11px] font-bold tabular-nums">
                                {completedCount}/{bookSections.length} mục ({pct}%)
                              </span>
                              {avgWpm > 0 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/35 text-[11px] font-extrabold tabular-nums">
                                  <Gauge className="w-3 h-3" />
                                  TB {avgWpm} WPM
                                </span>
                              ) : null}
                              {stuSubs.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAnalyticsStudentTarget({
                                      id: stu.id,
                                      name: stu.name,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white hover:bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-[11px] font-bold transition-colors"
                                  title="Xem biểu đồ tốc độ đọc WPM × Độ chính xác theo từng chương"
                                >
                                  <BarChart3 className="w-3 h-3" />
                                  <span>Biểu đồ WPM</span>
                                </button>
                              ) : null}
                            </div>
                            <div className="text-xs text-fc-muted flex flex-wrap items-center gap-3">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" />
                                Tổng thời gian: <b>{totalMinutes} phút</b>
                              </span>
                              {latestSub ? (
                                <span>
                                  • Hoạt động gần nhất:{' '}
                                  {new Date(latestSub.updated_at).toLocaleString('vi-VN', {
                                    day: '2-digit',
                                    month: '2-digit',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              ) : null}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleCopyZaloProgress(stu.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-selected)] hover:border-[var(--fc-study-selected-border)] text-xs font-semibold text-[var(--fc-study-primary)]"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy tóm tắt tiến độ đọc gửi Zalo</span>
                          </button>
                        </div>

                        {/* Progress Bar */}
                        <div className="h-1.5 rounded-full bg-[var(--fc-ui-workspace)] overflow-hidden">
                          <div
                            style={{ width: `${pct}%` }}
                            className="h-full rounded-full bg-[var(--fc-study-primary)] transition-all"
                          />
                        </div>

                        {/* Section Matrix Cells */}
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {bookSections.map((sec) => {
                            const sub = subBySec.get(sec.id);
                            const secActs = activities.filter((a) => a.section_id === sec.id);
                            const audit = sub
                              ? auditReadingSubmissionPendingParts(
                                  sub,
                                  secActs,
                                  getLocalReviewedAt('reading', sub.id)
                                )
                              : null;
                            const isRedoPending = isSubmissionRedoPendingForStudent(sub);
                            const isResubmitted = isSubmissionRedoResubmitted(sub);
                            const isPartial = audit?.state === 'partially_graded';
                            const isUngraded =
                              audit?.state === 'ungraded_open' ||
                              audit?.state === 'unreviewed_section';
                            const isFullyGraded = audit?.state === 'fully_graded';
                              const receipt = sub
                              ? feedbackReceipts.find(
                                  (r) =>
                                    isReadingFeedbackModule(r.module_type) &&
                                    r.student_id === stu.id &&
                                    r.source_id === sub.id
                                ) ?? null
                              : null;

                            let cellClass =
                              'bg-white border-[var(--fc-ui-divider)] text-fc-muted hover:border-fc-control';
                            if (isRedoPending) {
                              cellClass =
                                'bg-[var(--fc-study-pending-bg)] border-fc-pending text-[var(--fc-study-pending)] font-bold';
                            } else if (isPartial) {
                              cellClass =
                                'bg-fc-pending-bg border-fc-pending text-fc-pending font-bold';
                            } else if (isUngraded || isResubmitted) {
                              cellClass =
                                'bg-[var(--fc-study-error-bg)] border-fc-error text-[var(--fc-study-error)] font-bold';
                            } else if (isFullyGraded) {
                              cellClass =
                                'bg-[var(--fc-study-success-bg)] border-fc-success text-[var(--fc-study-success-ink)] font-bold';
                            } else if (sub?.status === 'in_progress') {
                              cellClass =
                                'bg-[var(--fc-study-workspace)] border-fc-control text-fc-text font-semibold';
                            }

                            const statusDesc = !sub
                              ? 'Chưa làm'
                              : isRedoPending
                                ? 'Đã chấm · Đang chờ HS sửa lại'
                                : isResubmitted
                                  ? 'HS đã sửa lại · Chờ giáo viên duyệt'
                                  : isPartial
                                    ? `Chấm dở · Còn ${audit?.ungradedOpenCount} phần: ${audit?.ungradedPartTitles.join(', ')}`
                                    : isUngraded
                                      ? `Chưa chấm (${audit?.ungradedPartTitles.join(', ') || 'Chờ GV kiểm tra'})`
                                      : isFullyGraded
                                        ? 'Đã chấm đủ'
                                        : 'Đang làm dở';

                            return (
                              <button
                                key={sec.id}
                                type="button"
                                onClick={() =>
                                  openReviewDrawer(
                                    stu.id,
                                    sec.id,
                                    audit?.ungradedActivityIds[0] ?? null
                                  )
                                }
                                title={`${sec.title} • ${statusDesc}${
                                  sub?.reading_wpm && sub.reading_wpm > 0
                                    ? ` • Tốc độ đọc: ${sub.reading_wpm} WPM (${formatReadingDuration(sub.reading_duration_seconds ?? 0)})`
                                    : ''
                                }`}
                                className={`relative inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] transition-all ${cellClass}`}
                              >
                                <span>{shortSectionBadgeTitle(sec.title)}</span>
                                {sub && sub.auto_total > 0 && sub.status !== 'in_progress' ? (
                                  <span className="opacity-80 tabular-nums">
                                    TN {sub.auto_score}/{sub.auto_total}
                                  </span>
                                ) : null}
                                {sub?.reading_wpm && sub.reading_wpm > 0 ? (
                                  <span className="px-1 py-0.2 rounded bg-fc-selected text-[var(--fc-ui-text)] text-[9px] font-extrabold leading-tight tabular-nums">
                                    ⚡{sub.reading_wpm}
                                  </span>
                                ) : null}
                                {isPartial ? (
                                  <span className="px-1 py-0.2 rounded bg-fc-pending text-white text-[9px] font-extrabold leading-tight">
                                    · Còn {audit?.ungradedOpenCount} phần
                                  </span>
                                ) : null}
                                {receipt ? (
                                  <FeedbackReceiptBadge
                                    receipt={receipt}
                                    mode="compact"
                                  />
                                ) : null}
                                {isUngraded || isResubmitted ? (
                                  <span
                                    title={statusDesc}
                                    className="w-2.5 h-2.5 rounded-full ring-2 ring-white absolute -top-1 -right-1 bg-[var(--fc-study-error)]"
                                  />
                                ) : isPartial ? (
                                  <span
                                    title={statusDesc}
                                    className="w-2.5 h-2.5 rounded-full ring-2 ring-white absolute -top-1 -right-1 bg-fc-pending"
                                  />
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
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
                <div className="lg:col-span-4 bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-3.5 space-y-2 max-h-[75vh] overflow-y-auto">
                  <div className="px-2 pb-1 text-xs font-extrabold uppercase tracking-wider text-fc-muted">
                    Mục lục ({bookSections.length} mục)
                  </div>

                  {bookSections.map((sec) => {
                    const secActs = activities.filter((a) => a.section_id === sec.id);
                    const missingKeysCount = secActs.filter(
                      (a) =>
                        a.grading_mode === 'auto' &&
                        (a.answer_key === null || a.answer_key === undefined)
                    ).length;
                    const secEffectiveAudio = resolveEffectiveSectionAudio(
                      sec,
                      selectedBook.audio_url,
                      bookSections
                    );
                    const secActAudioCount = secActs.filter((a) =>
                      Boolean(a.payload?.audio_url?.trim())
                    ).length;
                    const active = sec.id === selectedEditorSecId;

                    return (
                      <div
                        key={sec.id}
                        onClick={() => setSelectedEditorSecId(sec.id)}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-all ${
                          active
                            ? 'bg-[var(--fc-study-selected)] border-fc-primary'
                            : 'bg-white border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-[var(--fc-ui-text)] truncate">
                            {sec.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] mt-0.5">
                            <span className="text-fc-muted">
                              {worksheetId ? 'Phần bài tập' : READING_CATEGORY_LABELS[sec.category]}
                            </span>
                            {missingKeysCount > 0 ? (
                              <span className="px-1.5 py-0.2 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] font-bold">
                                Chờ cài {missingKeysCount} đáp án
                              </span>
                            ) : (
                              <span className="text-[var(--fc-study-success-ink)] font-semibold">
                                ✓ Đủ cấu hình
                              </span>
                            )}
                            {secEffectiveAudio ? (
                              <span
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-fc-selected text-[var(--fc-study-primary)] font-bold"
                                title={
                                  secEffectiveAudio.mode === 'section_standalone'
                                    ? `Audio riêng: ${secEffectiveAudio.url}`
                                    : secEffectiveAudio.mode === 'book_segment'
                                      ? `Đoạn ${formatAudioTimestamp(secEffectiveAudio.startSec)}–${formatAudioTimestamp(secEffectiveAudio.endSec ?? 0)}`
                                      : `Kế thừa MP3 cả cuốn: ${secEffectiveAudio.url}`
                                }
                              >
                                <Headphones className="w-2.5 h-2.5" />
                                {secEffectiveAudio.mode === 'book_segment'
                                  ? `${formatAudioTimestamp(secEffectiveAudio.startSec)}–${formatAudioTimestamp(secEffectiveAudio.endSec ?? 0)}`
                                  : secEffectiveAudio.mode === 'section_standalone'
                                    ? 'MP3'
                                    : 'Audio sách'}
                              </span>
                            ) : null}
                            {secActAudioCount > 0 ? (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] font-bold">
                                🎧 +{secActAudioCount} BT
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <CopyStudentLinkButton
                            target={
                              worksheetId
                                ? {
                                    kind: 'text_worksheet',
                                    worksheetId: selectedBook.id,
                                    sectionId: sec.id,
                                  }
                                : {
                                    kind: 'reading_book',
                                    bookId: selectedBook.id,
                                    sectionId: sec.id,
                                  }
                            }
                            title={selectedBook.title}
                            subtitle={sec.title}
                            isDraft={selectedBook.status !== 'published'}
                            variant="icon"
                            stopPropagation
                            testId={`copy-reading-section-link-${sec.id}`}
                            onNotify={onNotify}
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditSectionModal(sec);
                            }}
                            title="Sửa tên & phân loại chương"
                            className="p-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white text-fc-muted hover:text-[var(--fc-study-primary)] hover:border-[var(--fc-study-primary)]/45"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteSectionTarget(sec);
                            }}
                            title="Xóa chương này"
                            className="p-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white text-fc-muted hover:text-[var(--fc-study-error)] hover:border-[var(--fc-study-error)]/35"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleToggleSectionLock(sec);
                            }}
                            title={
                              sec.is_unlocked
                                ? 'Đang mở cho học sinh (Bấm để khóa tạm thời)'
                                : 'Đang khóa (Bấm để mở khóa cho học sinh)'
                            }
                            className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                              sec.is_unlocked
                                ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)] hover:bg-[var(--fc-study-success-bg)]'
                                : 'bg-fc-workspace border-fc-control text-fc-muted hover:bg-fc-divider'
                            }`}
                          >
                            {sec.is_unlocked ? (
                              <Unlock className="w-3.5 h-3.5" />
                            ) : (
                              <Lock className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Right: Interactive Activity & Answer Key Setup */}
                <div className="lg:col-span-8 space-y-4">
                  {selectedEditorSecId ? (
                    (() => {
                      const activeSec = activeEditorSection ?? bookSections.find((s) => s.id === selectedEditorSecId);
                      const secWordCount = activeSec?.word_count ?? 0;
                      const currentMd = activeSec?.content_markdown ?? '';
                      const hasStoryMarkdown = Boolean(currentMd.trim());
                      const sectionImages = extractSectionMarkdownImages(currentMd);
                      return (
                        <>
                          <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-fc-text">
                              <span>{activeSec?.title || 'Chương đang chọn'}</span>
                              <span className="text-fc-muted font-normal">
                                ({editorActivities.length} bài tập)
                              </span>
                              {secWordCount > 0 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[11px] font-semibold text-[var(--fc-study-primary)]">
                                  <FileText className="w-3 h-3" />
                                  {secWordCount.toLocaleString('vi-VN')} từ truyện
                                </span>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {activeSec ? (
                                <button
                                  type="button"
                                  onClick={() => setStudentPreviewOpen(true)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-fc-workspace hover:bg-fc-divider border border-fc-control text-fc-text text-xs font-bold"
                                  title={worksheetId ? "Xem đáp án và lời giải của mục này" : "Xem thử giao diện chương này"}
                                >
                                  <Eye className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                                  <span>{worksheetId ? "Xem lời giải" : "Xem như Học sinh"}</span>
                                </button>
                              ) : null}
                              {hasStoryMarkdown && activeSec?.content_markdown ? (
                                <button
                                  type="button"
                                  onClick={() => setAiExtractModalOpen(true)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-pending-bg)] hover:bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[var(--fc-study-pending)] text-xs font-bold"
                                  title="Dùng AI quét Markdown của chương để tách câu hỏi & gợi ý đáp án"
                                >
                                  <Sparkles className="w-3.5 h-3.5 text-[var(--fc-study-pending)]" />
                                  <span>AI bóc tách bài tập</span>
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingActivityTarget(null);
                                  setActivityEditorOpen(true);
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Thêm bài tập mới vào mục này</span>
                              </button>
                            </div>
                          </div>

                          {activeSec ? (() => {
                            const effAudio = resolveEffectiveSectionAudio(
                              activeSec,
                              selectedBook.audio_url,
                              bookSections
                            );
                            const resolvedPreviewUrl = effAudio
                              ? resolveAudioUrl(effAudio.url)
                              : null;
                            const exerciseAudio = editorActivities.filter(act => Boolean(act.payload?.audio_url?.trim()));
                            const hasDirectUrl = Boolean((activeSec.audio_url ?? '').trim());
                            const audioChanged =
                              secAudioDraft.trim() !== (activeSec.audio_url ?? '').trim();

                            return (
                              <div className="bg-[var(--fc-study-selected)]/50 border border-[var(--fc-study-selected-border)] rounded-2xl px-4 py-3 space-y-2 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="inline-flex items-center gap-1.5 font-extrabold text-[var(--fc-ui-text)]">
                                      <Headphones className="w-4 h-4 text-[var(--fc-study-primary)]" />
                                      <span>Audio của mục này</span>
                                    </span>
                                    {effAudio ? (
                                      <span className="px-2 py-0.5 rounded-full bg-white border border-[var(--fc-study-selected-border)] text-[11px] font-bold text-[var(--fc-study-primary)]">
                                        {effAudio.mode === 'section_standalone'
                                          ? 'MP3 riêng của mục'
                                          : effAudio.mode === 'book_segment'
                                            ? `Đoạn ${formatAudioTimestamp(effAudio.startSec)}–${formatAudioTimestamp(effAudio.endSec ?? 0)} (MP3 cả cuốn)`
                                            : 'Kế thừa MP3 cả cuốn'}
                                      </span>
                                    ) : (
                                      <span className="text-[11px] font-medium text-fc-muted">
                                        {exerciseAudio.length ? `Audio riêng trong ${exerciseAudio.length} bài tập` : "Chưa gắn audio cho mục này"}
                                      </span>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => setAudioManagerOpen(true)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[11px] font-bold text-[var(--fc-study-primary)]"
                                  >
                                    <Volume2 className="w-3.5 h-3.5" />
                                    <span>Mở Phòng Audio MP3</span>
                                  </button>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <input
                                    type="url"
                                    value={secAudioDraft}
                                    onChange={(e) => setSecAudioDraft(e.target.value)}
                                    placeholder="Dán URL MP3 riêng cho mục này (https://...)..."
                                    className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-[var(--fc-study-selected-border)] bg-white text-xs text-[var(--fc-ui-text)]"
                                  />
                                  <button
                                    type="button"
                                    disabled={savingSecAudio || !audioChanged}
                                    onClick={() => void handleSaveSectionAudioInline()}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold disabled:opacity-50"
                                  >
                                    <Save className="w-3 h-3" />
                                    <span>{savingSecAudio ? 'Đang lưu...' : 'Lưu Audio'}</span>
                                  </button>
                                  {hasDirectUrl || secAudioDraft.trim() ? (
                                    <button
                                      type="button"
                                      disabled={savingSecAudio}
                                      onClick={() => {
                                        setSecAudioDraft('');
                                        if (hasDirectUrl) {
                                          void handleSaveSectionAudioInline('');
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-[11px] font-bold text-[var(--fc-study-error)] disabled:opacity-50"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Gỡ</span>
                                    </button>
                                  ) : null}
                                </div>

                                {hasDirectUrl && bookSections.length > 1 ? (
                                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                    <span className="text-[11px] text-fc-muted font-semibold">
                                      Gắn nhầm mục? Chuyển audio này sang:
                                    </span>
                                    <select
                                      value={moveAudioTargetSecId}
                                      onChange={(e) => setMoveAudioTargetSecId(e.target.value)}
                                      className="px-2 py-1 rounded-lg border border-fc-control bg-white text-[11px] text-fc-text"
                                    >
                                      <option value="">-- Chọn chương/mục đích --</option>
                                      {bookSections
                                        .filter((s) => s.id !== activeSec.id)
                                        .map((s) => (
                                          <option key={s.id} value={s.id}>
                                            {s.title}
                                          </option>
                                        ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={!moveAudioTargetSecId || savingSecAudio}
                                      onClick={() => void handleMoveSectionAudioToTarget()}
                                      className="px-2.5 py-1 rounded-lg bg-[var(--fc-study-pending-bg)] hover:bg-fc-pending-bg border border-[var(--fc-study-pending)]/30 text-[11px] font-bold text-[var(--fc-study-pending)] disabled:opacity-40"
                                    >
                                      Chuyển ngay
                                    </button>
                                  </div>
                                ) : null}

                                {exerciseAudio.length > 0 && (
                                  <details className="rounded-lg border border-[var(--fc-ui-divider)] bg-white p-2">
                                    <summary className="cursor-pointer font-semibold text-fc-text">Audio đã gắn cho bài tập ({exerciseAudio.length})</summary>
                                    <div className="mt-2 space-y-2">
                                      {exerciseAudio.map((act, i) => (
                                        <div key={act.id} className="space-y-1">
                                          <p className="font-semibold text-fc-text">{act.title || `Bài nghe ${i+1}`} · {act.payload.audio_label || 'MP3 riêng'}</p>
                                          <audio controls preload="none" src={getInitialPlayableAudioUrl(resolveAudioUrl(act.payload.audio_url) ?? '') || undefined} className="w-full" aria-label={`Audio bài tập ${act.title || i+1}`} />
                                        </div>
                                      ))}
                                    </div>
                                  </details>
                                )}
                                {resolvedPreviewUrl ? (
                                  <audio
                                    key={`${activeSec.id}:${resolvedPreviewUrl}`}
                                    controls
                                    preload="metadata"
                                    src={getInitialPlayableAudioUrl(resolvedPreviewUrl)}
                                    className="w-full h-8"
                                  />
                                ) : null}
                              </div>
                            );
                          })() : null}

                          {activeSec ? (
                            <details className="bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-2xl px-4 py-2.5 text-xs">
                              <summary className="cursor-pointer font-bold text-fc-text select-none flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5">
                                  <ImageIcon className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                                  Quản lý ảnh &amp; Nội dung chương ({sectionImages.length} ảnh •{' '}
                                  {secWordCount} từ)
                                </span>
                                <span className="text-[11px] font-normal text-fc-muted">
                                  Bấm để mở/thu gọn
                                </span>
                              </summary>

                              <input
                                ref={chapterImgFileInputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  if (f && replacingImgIdxRef.current !== null) {
                                    void handleUploadChapterImageFile(f, replacingImgIdxRef.current);
                                  }
                                }}
                              />
                              <input
                                ref={newChapImgFileInputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  if (f) {
                                    void handleUploadChapterImageFile(f, null);
                                  }
                                }}
                              />
                              <input
                                ref={mdInlineImgInputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  if (f) {
                                    void handleUploadChapterImageFile(f, null, 'cursor');
                                  }
                                }}
                              />

                              <div className="mt-3 pt-3 border-t border-[var(--fc-ui-divider)] space-y-3">
                                {/* Embedded chapter images */}
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-fc-muted">
                                      Ảnh minh họa trong chương ({sectionImages.length})
                                    </span>
                                    {isCharacterOrIntroSection(activeSec) ? (
                                      <span className="text-[10px] font-semibold text-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] px-2 py-0.5 rounded-full">
                                        Mục Giới thiệu: tự động tối ưu 1200px sắc nét
                                      </span>
                                    ) : null}
                                  </div>

                                  {sectionImages.length === 0 ? (
                                    <p className="text-[11px] text-fc-muted italic">
                                      Chương này chưa có ảnh minh họa nào trong Markdown.
                                    </p>
                                  ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                      {sectionImages.map((img) => {
                                        const draft = imgDraftMap[img.index] ?? {
                                          url: img.url,
                                          alt: img.alt,
                                        };
                                        const isBusy =
                                          imgActionBusyKey === `replace-${img.index}` ||
                                          imgActionBusyKey === `save-${img.index}` ||
                                          imgActionBusyKey === `remove-${img.index}`;
                                        return (
                                          <div
                                            key={`${img.index}-${img.url}`}
                                            className="bg-white border border-[var(--fc-ui-divider)] rounded-xl p-2.5 flex gap-2.5 items-start"
                                          >
                                            <img
                                              src={img.url}
                                              alt={img.alt || `Ảnh ${img.index + 1}`}
                                              className="w-20 h-20 object-cover rounded-lg border border-[var(--fc-ui-divider)] bg-fc-workspace shrink-0"
                                            />
                                            <div className="flex-1 min-w-0 space-y-1.5">
                                              <div className="text-[11px] font-bold text-fc-text">
                                                Ảnh #{img.index + 1}
                                              </div>
                                              <input
                                                type="text"
                                                value={draft.url}
                                                onChange={(e) =>
                                                  setImgDraftMap((prev) => ({
                                                    ...prev,
                                                    [img.index]: {
                                                      ...draft,
                                                      url: e.target.value,
                                                    },
                                                  }))
                                                }
                                                placeholder="URL ảnh..."
                                                className="w-full px-2 py-1 text-[11px] border border-[var(--fc-ui-divider)] rounded-md"
                                              />
                                              <input
                                                type="text"
                                                value={draft.alt}
                                                onChange={(e) =>
                                                  setImgDraftMap((prev) => ({
                                                    ...prev,
                                                    [img.index]: {
                                                      ...draft,
                                                      alt: e.target.value,
                                                    },
                                                  }))
                                                }
                                                placeholder="Mô tả ảnh (alt text)..."
                                                className="w-full px-2 py-1 text-[11px] border border-[var(--fc-ui-divider)] rounded-md"
                                              />
                                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                                <button
                                                  type="button"
                                                  disabled={Boolean(imgActionBusyKey)}
                                                  onClick={() => void handleSaveImageMeta(img.index)}
                                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] text-[11px] font-bold disabled:opacity-50"
                                                >
                                                  <Save className="w-3 h-3" />
                                                  <span>Lưu URL/Alt</span>
                                                </button>
                                                <button
                                                  type="button"
                                                  disabled={Boolean(imgActionBusyKey)}
                                                  onClick={() => {
                                                    replacingImgIdxRef.current = img.index;
                                                    chapterImgFileInputRef.current?.click();
                                                  }}
                                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--fc-study-success-bg)] hover:bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)] text-[11px] font-bold disabled:opacity-50"
                                                >
                                                  <Upload className="w-3 h-3" />
                                                  <span>
                                                    {isBusy ? 'Đang xử lý...' : 'Đổi ảnh từ máy'}
                                                  </span>
                                                </button>
                                                <button
                                                  type="button"
                                                  disabled={Boolean(imgActionBusyKey)}
                                                  onClick={() =>
                                                    void handleRemoveChapterImage(img.index)
                                                  }
                                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--fc-study-error-bg)] hover:bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)] text-[11px] font-bold disabled:opacity-50"
                                                >
                                                  <Trash2 className="w-3 h-3" />
                                                  <span>Xóa</span>
                                                </button>
                                              </div>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>

                                {/* Insert new image */}
                                <div className="bg-white border border-[var(--fc-ui-divider)] rounded-xl p-2.5 space-y-2">
                                  <div className="text-[11px] font-bold text-fc-text">
                                    ➕ Chèn ảnh mới vào chương
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={newChapImgUrl}
                                      onChange={(e) => setNewChapImgUrl(e.target.value)}
                                      placeholder="Dán URL ảnh hoặc chọn tải từ máy..."
                                      className="flex-1 min-w-[180px] px-2.5 py-1.5 text-[11px] border border-[var(--fc-ui-divider)] rounded-lg"
                                    />
                                    <input
                                      type="text"
                                      value={newChapImgAlt}
                                      onChange={(e) => setNewChapImgAlt(e.target.value)}
                                      placeholder="Chú thích ảnh (tùy chọn)"
                                      className="w-40 px-2.5 py-1.5 text-[11px] border border-[var(--fc-ui-divider)] rounded-lg"
                                    />
                                    <select
                                      value={newChapImgPos}
                                      onChange={(e) => setNewChapImgPos(e.target.value)}
                                      className="max-w-[260px] px-2 py-1.5 text-[11px] font-semibold border border-[var(--fc-ui-divider)] rounded-lg bg-[var(--fc-study-workspace)]"
                                      title="Chọn vị trí chèn ảnh (đầu, giữa các đoạn văn, hoặc cuối chương)"
                                    >
                                      <option value="bottom">Chèn cuối chương</option>
                                      <option value="top">Chèn đầu chương</option>
                                      {editingStoryMdOpen ? (
                                        <option value="cursor">
                                          📍 Chèn tại vị trí con trỏ Markdown
                                        </option>
                                      ) : null}
                                      {listSectionMarkdownInsertAnchors(
                                        editingStoryMdOpen ? storyMdDraft : currentMd
                                      ).map((anchor) => (
                                        <option
                                          key={anchor.blockIndex}
                                          value={`after-${anchor.blockIndex}`}
                                        >
                                          ↳ Sau đoạn {anchor.blockIndex + 1}: &ldquo;
                                          {anchor.preview}&rdquo;
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={Boolean(imgActionBusyKey) || !newChapImgUrl.trim()}
                                      onClick={() => void handleInsertImageByUrl()}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold disabled:opacity-50"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span>Chèn URL</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={Boolean(imgActionBusyKey)}
                                      onClick={() => newChapImgFileInputRef.current?.click()}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-[11px] font-bold disabled:opacity-50"
                                    >
                                      <Upload className="w-3 h-3" />
                                      <span>
                                        {imgActionBusyKey === 'insert-new'
                                          ? 'Đang tải...'
                                          : 'Tải ảnh từ máy'}
                                      </span>
                                    </button>
                                  </div>
                                </div>

                                {/* Inline Markdown Editor */}
                                <div className="space-y-1.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold text-fc-text">
                                      Văn bản Markdown của chương
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setEditingStoryMdOpen((prev) => !prev)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-fc-workspace border border-fc-control text-fc-text text-[11px] font-bold"
                                    >
                                      <Pencil className="w-3 h-3" />
                                      <span>
                                        {editingStoryMdOpen
                                          ? 'Đóng trình sửa'
                                          : 'Sửa văn bản Markdown'}
                                      </span>
                                    </button>
                                  </div>

                                  {editingStoryMdOpen ? (
                                    <div className="space-y-2">
                                      <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-selected-border)] rounded-xl px-3 py-1.5">
                                        <span className="text-[11px] font-semibold text-[var(--fc-ui-text)]">
                                          Đặt con trỏ vào giữa 2 đoạn văn (hoặc Ctrl+V / Cmd+V ảnh trực tiếp) để chèn ảnh xen giữa chữ:
                                        </span>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <button
                                            type="button"
                                            disabled={Boolean(imgActionBusyKey)}
                                            onClick={() => mdInlineImgInputRef.current?.click()}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-[11px] font-bold disabled:opacity-50"
                                          >
                                            <Upload className="w-3 h-3" />
                                            <span>
                                              {imgActionBusyKey === 'insert-new'
                                                ? 'Đang chèn ảnh...'
                                                : 'Chèn ảnh từ máy tại con trỏ'}
                                            </span>
                                          </button>
                                          {newChapImgUrl.trim() ? (
                                            <button
                                              type="button"
                                              disabled={Boolean(imgActionBusyKey)}
                                              onClick={() =>
                                                void handleInsertImageByUrl('cursor')
                                              }
                                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold disabled:opacity-50"
                                            >
                                              <Plus className="w-3 h-3" />
                                              <span>Chèn URL trên tại con trỏ</span>
                                            </button>
                                          ) : null}
                                        </div>
                                      </div>
                                      <textarea
                                        ref={storyMdTextareaRef}
                                        rows={12}
                                        value={storyMdDraft}
                                        onChange={(e) => {
                                          storyMdCursorRef.current = {
                                            start: e.target.selectionStart ?? e.target.value.length,
                                            end: e.target.selectionEnd ?? e.target.value.length,
                                          };
                                          setStoryMdDraft(e.target.value);
                                        }}
                                        onSelect={(e) => {
                                          storyMdCursorRef.current = {
                                            start: e.currentTarget.selectionStart ?? 0,
                                            end: e.currentTarget.selectionEnd ?? 0,
                                          };
                                        }}
                                        onKeyUp={(e) => {
                                          storyMdCursorRef.current = {
                                            start: e.currentTarget.selectionStart ?? 0,
                                            end: e.currentTarget.selectionEnd ?? 0,
                                          };
                                        }}
                                        onClick={(e) => {
                                          storyMdCursorRef.current = {
                                            start: e.currentTarget.selectionStart ?? 0,
                                            end: e.currentTarget.selectionEnd ?? 0,
                                          };
                                        }}
                                        onPaste={(e) => {
                                          const items = e.clipboardData?.files;
                                          const imgFile = items
                                            ? Array.from(items).find((f) =>
                                                f.type.startsWith('image/')
                                              )
                                            : undefined;
                                          if (imgFile) {
                                            e.preventDefault();
                                            storyMdCursorRef.current = {
                                              start: e.currentTarget.selectionStart ?? 0,
                                              end: e.currentTarget.selectionEnd ?? 0,
                                            };
                                            void handleUploadChapterImageFile(
                                              imgFile,
                                              null,
                                              'cursor'
                                            );
                                          }
                                        }}
                                        placeholder="Nhập hoặc dán nội dung Markdown của chương..."
                                        className="w-full min-h-[240px] resize-y font-mono text-[12px] leading-relaxed p-3 rounded-xl border border-[var(--fc-study-primary)]/45 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                                      />
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-[11px] text-fc-muted">
                                          Ước tính sau sửa:{' '}
                                          <b>{countMarkdownWords(storyMdDraft)} từ</b>
                                          {' · '}Nhấn Enter 1 lần để xuống dòng ngay, Enter 2 lần để tách đoạn.
                                        </span>
                                        <div className="flex items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setStoryMdDraft(currentMd);
                                              setEditingStoryMdOpen(false);
                                            }}
                                            className="px-3 py-1.5 rounded-lg border border-fc-control bg-white text-[11px] font-bold text-fc-text"
                                          >
                                            Hủy
                                          </button>
                                          <button
                                            type="button"
                                            disabled={savingStoryMd}
                                            onClick={() => void handleSaveChapterMarkdownDraft()}
                                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold disabled:opacity-50"
                                          >
                                            <Save className="w-3.5 h-3.5" />
                                            <span>
                                              {savingStoryMd ? 'Đang lưu...' : 'Lưu Markdown'}
                                            </span>
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  ) : hasStoryMarkdown ? (
                                    <div className="max-h-48 overflow-y-auto whitespace-pre-wrap text-[12px] leading-relaxed text-fc-text bg-white border border-[var(--fc-ui-divider)] rounded-xl p-2.5">
                                      {currentMd}
                                    </div>
                                  ) : (
                                    <p className="text-[11px] text-fc-muted italic">
                                      Chưa có nội dung văn bản cho mục này.
                                    </p>
                                  )}
                                </div>
                              </div>
                            </details>
                          ) : null}
                        </>
                      );
                    })()
                  ) : null}

                  {bookSections.length === 0 ? (
                    <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-8 text-center space-y-3">
                      <p className="text-xs sm:text-sm text-fc-muted">
                        Sách này chưa có chương / mục nào. Hãy bấm <b>&ldquo;Thêm chương đầu tiên&rdquo;</b> hoặc nhập nhanh từ file MinerU (.zip / .md) &amp; Text.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={openCreateSectionModal}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Thêm chương đầu tiên</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSmartImportInitMode('append_book');
                            setSmartImportOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs font-bold"
                        >
                          <Sparkles className="w-4 h-4" />
                          <span>Nhập nhanh chương (MD / ZIP / Text)</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {(() => {
                        const currentIdx = bookSections.findIndex(
                          (s) => s.id === selectedEditorSecId
                        );
                        const currentEditorSec =
                          currentIdx >= 0 ? bookSections[currentIdx] : undefined;
                        if (!currentEditorSec) return null;

                        const curWordCount = currentEditorSec.word_count ?? 0;
                        const storyCandidates = bookSections.filter(
                          (s) =>
                            s.id !== currentEditorSec.id &&
                            ((s.word_count ?? 0) >= 80 ||
                              Boolean(s.content_markdown?.trim())) &&
                            !isCharacterOrIntroSection(s)
                        );

                        // Case A: Đang mở chương truyện chưa có bài tập, ngay phía dưới là mục bài tập tách rời
                        const nextSec =
                          currentIdx + 1 < bookSections.length
                            ? bookSections[currentIdx + 1]
                            : undefined;
                        const nextSecActs = nextSec
                          ? activities.filter((a) => a.section_id === nextSec.id)
                          : [];
                        const nextAutoExtractableCount =
                          nextSec &&
                          nextSecActs.length === 0 &&
                          (nextSec.word_count ?? 0) < 250 &&
                          !isCharacterOrIntroSection(nextSec)
                            ? extractAutoActivitiesFromExerciseMarkdown(
                                nextSec.content_markdown ?? '',
                                nextSec.title
                              ).length
                            : 0;
                        const nextDisplayActsCount =
                          nextSecActs.length > 0
                            ? nextSecActs.length
                            : nextAutoExtractableCount;
                        const nextIsSplitExerciseSibling =
                          Boolean(nextSec) &&
                          curWordCount >= 80 &&
                          editorActivities.length === 0 &&
                          nextDisplayActsCount > 0 &&
                          (nextSec!.word_count ?? 0) < 250 &&
                          !isCharacterOrIntroSection(nextSec!);

                        // Case B: Đang mở mục bài tập tách rời (chỉ có bài tập, ít/không có văn bản truyện)
                        const curAutoExtractableCount =
                          editorActivities.length === 0 &&
                          curWordCount < 250 &&
                          !isCharacterOrIntroSection(currentEditorSec)
                            ? extractAutoActivitiesFromExerciseMarkdown(
                                currentEditorSec.content_markdown ?? '',
                                currentEditorSec.title
                              ).length
                            : 0;
                        const isExerciseOnlyBlock =
                          (editorActivities.length > 0 ||
                            curAutoExtractableCount > 0) &&
                          curWordCount < 250 &&
                          !isCharacterOrIntroSection(currentEditorSec) &&
                          storyCandidates.length > 0;

                        let suggestedTargetStory: ReadingSectionRecord | undefined;
                        if (isExerciseOnlyBlock) {
                          const refs = extractReferencedChapterNumbers(
                            currentEditorSec.title
                          );
                          if (refs.length === 1) {
                            suggestedTargetStory = storyCandidates.find((c) =>
                              extractReferencedChapterNumbers(c.title).includes(refs[0])
                            );
                          }
                          if (!suggestedTargetStory) {
                            for (let k = currentIdx - 1; k >= 0; k--) {
                              const prev = bookSections[k];
                              if (
                                (prev.word_count ?? 0) >= 80 &&
                                !isCharacterOrIntroSection(prev)
                              ) {
                                suggestedTargetStory = prev;
                                break;
                              }
                            }
                          }
                        }

                        const effectiveTargetId =
                          mergeIntoStoryTargetId || suggestedTargetStory?.id || '';
                        const targetStoryObj = storyCandidates.find(
                          (c) => c.id === effectiveTargetId
                        );

                        const missingVocabDrafts =
                          detectMissingVocabularyExercisesFromSectionMarkdown(
                            currentEditorSec,
                            editorActivities
                          );
                        const labels = missingVocabDrafts.map((d) =>
                          d.activity_type === 'matching'
                            ? 'Matching'
                            : 'Word Search'
                        );

                        return (
                          <>
                            {nextIsSplitExerciseSibling && nextSec ? (
                              <div className="px-3.5 py-2.5 rounded-2xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="inline-flex items-center gap-1.5 font-bold text-[var(--fc-study-pending)]">
                                  <Sparkles className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0" />
                                  <span>
                                    Phát hiện mục <b>{nextSec.title}</b> ({nextDisplayActsCount} bài tập) đang nằm tách ngay bên dưới — gộp vào cột Phải của chương này để hiển thị chia đôi màn hình?
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  disabled={mergingSecIntoStory}
                                  onClick={() =>
                                    void handleMergeExerciseSectionIntoStory(
                                      nextSec,
                                      currentEditorSec
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-pending)] hover:opacity-90 text-white text-[11px] font-bold disabled:opacity-50 shrink-0"
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  <span>
                                    {mergingSecIntoStory
                                      ? 'Đang gộp...'
                                      : `Gộp ${nextDisplayActsCount} bài tập vào chương này`}
                                  </span>
                                </button>
                              </div>
                            ) : null}

                            {isExerciseOnlyBlock ? (
                              <div className="px-3.5 py-2.5 rounded-2xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-[var(--fc-study-pending)]">
                                  Mục này đang tách riêng phần bài tập (chưa có truyện bên trái). Gộp sang cột Phải của:
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <select
                                    value={effectiveTargetId}
                                    onChange={(e) =>
                                      setMergeIntoStoryTargetId(e.target.value)
                                    }
                                    className="px-2.5 py-1 rounded-lg border border-[var(--fc-study-pending)]/30 bg-white text-xs font-semibold text-[var(--fc-ui-text)]"
                                  >
                                    <option value="">-- Chọn chương truyện --</option>
                                    {storyCandidates.map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.title}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    disabled={!targetStoryObj || mergingSecIntoStory}
                                    onClick={() => {
                                      if (targetStoryObj) {
                                        void handleMergeExerciseSectionIntoStory(
                                          currentEditorSec,
                                          targetStoryObj
                                        );
                                      }
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-[var(--fc-study-pending)] hover:opacity-90 text-white text-[11px] font-bold disabled:opacity-40"
                                  >
                                    {mergingSecIntoStory
                                      ? 'Đang gộp...'
                                      : 'Gộp chia đôi màn hình'}
                                  </button>
                                </div>
                              </div>
                            ) : null}

                            {missingVocabDrafts.length > 0 ? (
                              <div className="px-3.5 py-2.5 rounded-2xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-primary)]/45 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="inline-flex items-center gap-1.5 font-bold text-[var(--fc-ui-text)]">
                                  <Sparkles className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" />
                                  <span>
                                    Phát hiện bài tập <b>{labels.join(' + ')}</b> nằm trong văn bản của mục này chưa tách ra!
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  disabled={savingKeyId === `extract-${currentEditorSec.id}`}
                                  onClick={async () => {
                                    setSavingKeyId(`extract-${currentEditorSec.id}`);
                                    try {
                                      const baseOrder = editorActivities.length;
                                      for (
                                        let idx = 0;
                                        idx < missingVocabDrafts.length;
                                        idx++
                                      ) {
                                        const draft = missingVocabDrafts[idx];
                                        await dataService.upsertReadingActivity({
                                          section_id: currentEditorSec.id,
                                          sort_order: baseOrder + idx + 1,
                                          title: draft.title,
                                          instruction: draft.instruction,
                                          activity_type: draft.activity_type,
                                          grading_mode: draft.grading_mode,
                                          payload: draft.payload,
                                          answer_key: draft.answer_key,
                                        });
                                      }
                                      await onReloadWorkspace();
                                      onNotify(
                                        `Đã tách thành công ${missingVocabDrafts.length} bài tập (${labels.join(' + ')}) vào mục "${currentEditorSec.title}"!`,
                                        'success'
                                      );
                                    } catch (err) {
                                      onNotify(
                                        err instanceof Error
                                          ? err.message
                                          : 'Không thể tách bài tập Vocabulary.',
                                        'error'
                                      );
                                    } finally {
                                      setSavingKeyId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold disabled:opacity-50 shrink-0"
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  <span>Tách thành bài tập tương tác ngay</span>
                                </button>
                              </div>
                            ) : null}
                          </>
                        );
                      })()}

                      {editorActivities.length === 0 ? (
                    <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-8 text-center space-y-3">
                      <p className="text-xs sm:text-sm text-fc-muted">
                        Mục này chưa có bài tập nào. Bấm nút bên dưới để tạo bài tập (Chọn nhiều đáp án, True/False, Điền từ, Tự luận…).
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingActivityTarget(null);
                          setActivityEditorOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Tạo bài tập mới ngay</span>
                      </button>
                    </div>
                  ) : (
                    editorActivities.map((act) => {
                      const isAuto = act.grading_mode === 'auto';
                      const hasSavedKey =
                        act.answer_key !== null && act.answer_key !== undefined;
                      const matchingUpgrade = detectMatchingUpgradeFromActivity(act);
                      const wsUpgrade = !matchingUpgrade
                        ? detectWordSearchUpgradeFromActivity(
                            act,
                            collectMatchingWordsForSection(editorActivities)
                          )
                        : null;

                      return (
                        <div key={act.id} className="space-y-2">
                          {matchingUpgrade ? (
                            <div className="px-3 py-2 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--fc-study-success-ink)]">
                                <Sparkles className="w-3.5 h-3.5 text-[var(--fc-study-success)] shrink-0" />
                                <span>
                                  {matchingUpgrade.reason} — có thể chuyển ngay sang dạng Thẻ Nối cặp (Matching) như phần Vocab!
                                </span>
                              </span>
                              <button
                                type="button"
                                disabled={savingKeyId === act.id}
                                onClick={async () => {
                                  setSavingKeyId(act.id);
                                  try {
                                    await dataService.upsertReadingActivity({
                                      ...act,
                                      activity_type: 'matching',
                                      grading_mode: 'auto',
                                      payload: matchingUpgrade.payload,
                                    });
                                    await onReloadWorkspace();
                                    onNotify(
                                      `Đã nâng cấp "${act.title || 'bài tập'}" sang dạng Nối cặp (Matching)!`,
                                      'success'
                                    );
                                  } catch (err) {
                                    onNotify(
                                      err instanceof Error
                                        ? err.message
                                        : 'Không thể nâng cấp bài tập sang Matching.',
                                      'error'
                                    );
                                  } finally {
                                    setSavingKeyId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-[11px] font-bold disabled:opacity-50 shrink-0"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>Nâng cấp sang Matching</span>
                              </button>
                            </div>
                          ) : null}

                          {wsUpgrade ? (
                            <div className="px-3 py-2 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--fc-study-success-ink)]">
                                <Sparkles className="w-3.5 h-3.5 text-[var(--fc-study-success)] shrink-0" />
                                <span>
                                  {wsUpgrade.reason} — chuyển ngay sang Ô chữ Word Search kéo chọn như phần Vocab!
                                </span>
                              </span>
                              <button
                                type="button"
                                disabled={savingKeyId === act.id}
                                onClick={async () => {
                                  setSavingKeyId(act.id);
                                  try {
                                    await dataService.upsertReadingActivity({
                                      ...act,
                                      activity_type: 'text_highlight',
                                      grading_mode: 'auto',
                                      payload: wsUpgrade.payload,
                                      answer_key: wsUpgrade.answerKey,
                                    });
                                    await onReloadWorkspace();
                                    onNotify(
                                      `Đã nâng cấp "${act.title || 'bài tập'}" sang Ô chữ Word Search!`,
                                      'success'
                                    );
                                  } catch (err) {
                                    onNotify(
                                      err instanceof Error
                                        ? err.message
                                        : 'Không thể nâng cấp bài tập sang Word Search.',
                                      'error'
                                    );
                                  } finally {
                                    setSavingKeyId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-[11px] font-bold disabled:opacity-50 shrink-0"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>Nâng cấp sang Word Search</span>
                              </button>
                            </div>
                          ) : null}
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-fc-workspace border border-[var(--fc-ui-divider)] text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-extrabold text-fc-text">
                                #{act.sort_order} · {act.title || 'Bài tập'}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-white border border-[var(--fc-ui-divider)] text-[11px] font-semibold text-[var(--fc-study-primary)]">
                                {READING_ACTIVITY_TYPE_LABELS[act.activity_type]}
                              </span>
                              {act.payload?.audio_url?.trim() ? (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[11px] font-bold text-[var(--fc-study-pending)]"
                                  title={act.payload.audio_url.trim()}
                                >
                                  <Headphones className="w-3 h-3 text-[var(--fc-study-pending)]" />
                                  <span>Audio bài nghe</span>
                                </span>
                              ) : null}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingActivityTarget(act);
                                  setActivityEditorOpen(true);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[var(--fc-study-selected)] border border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-primary)]/45 font-bold text-[var(--fc-study-primary)]"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Sửa nội dung bài tập</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteActivityTarget(act)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-[var(--fc-study-error-bg)] border border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-error)]/35 font-semibold text-[var(--fc-study-error)]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Xóa</span>
                              </button>
                            </div>
                          </div>

                          <ReadingActivityRenderer
                            activity={act}
                            mode={isAuto ? 'key_editor' : 'review'}
                            value={keyDrafts[act.id]}
                            onChange={(next) =>
                              setKeyDrafts((prev) => ({ ...prev, [act.id]: next }))
                            }
                            showTeacherSamples
                          />

                          {isAuto ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-selected-border)] text-xs">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--fc-ui-text)]">
                                {hasSavedKey ? (
                                  <>
                                    <CheckCircle2 className="w-4 h-4 text-[var(--fc-study-success)]" />
                                    <span>Đã cài đáp án tự động cho bài này</span>
                                  </>
                                ) : (
                                  <>
                                    <AlertCircle className="w-4 h-4 text-[var(--fc-study-pending)]" />
                                    <span>
                                      Hãy chọn đáp án đúng trực tiếp ở khung trên rồi bấm Lưu đáp án
                                    </span>
                                  </>
                                )}
                              </span>

                              <div className="flex items-center gap-2">
                                {hasSavedKey ? (
                                  <button
                                    type="button"
                                    disabled={savingKeyId === act.id}
                                    onClick={() => void handleSaveAnswerKey(act, true)}
                                    className="px-2.5 py-1 rounded-lg bg-white border border-[var(--fc-ui-divider)] text-fc-muted hover:text-[var(--fc-study-error)] font-semibold"
                                  >
                                    Xóa đáp án
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  disabled={savingKeyId === act.id}
                                  onClick={() => void handleSaveAnswerKey(act, false)}
                                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white font-bold disabled:opacity-50"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                  <span>
                                    {savingKeyId === act.id ? 'Đang lưu...' : 'Lưu đáp án chuẩn'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })
                  )}
                      {editorActivities.length > 0 ? (
                        <div className="pt-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingActivityTarget(null);
                              setActivityEditorOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold shadow-xs"
                          >
                            <Plus className="w-4 h-4" />
                            <span>
                              Thêm bài tập tiếp theo (#{editorActivities.length + 1})
                            </span>
                          </button>
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      ) : null}

      {/* ==================================================================== */}
      {/* UNIFIED FULL-SCREEN READING GRADING STUDIO (same desk as Inbox!)     */}
      {/* ==================================================================== */}
      {reviewCell && activeReviewStudent && activeReviewSection ? (() => {
        const bookDeskQueue: UnifiedInboxItem[] = gradingQueue.map((item) => {
          const stu = trackedStudents.find((s) => s.id === item.studentId);
          const sec = bookSections.find((s) => s.id === item.sectionId);
          return {
            id: `${item.studentId}__${item.sectionId}`,
            rawSubmissionId: `${item.studentId}__${item.sectionId}`,
            skill: 'reading',
            reviewState: item.needsReview ? 'needs_manual_grading' : 'reviewed_completed',
            targetTab: 'reading',
            studentId: item.studentId,
            studentName: stu?.name ?? 'Học sinh',
            isDemoStudent: false,
            isTestStudent: Boolean(stu?.is_test_student),
            classIds: [],
            classNames: [],
            track: 'ielts',
            title: sec?.title ?? 'Mục đọc',
            submittedAt: new Date().toISOString(),
            waitHours: 0,
            scoreLabel: '',
            readingBookTitle: selectedBook?.title ?? 'Reading',
          } satisfies UnifiedInboxItem;
        });
        const currentDeskKey = `${activeReviewStudent.id}__${activeReviewSection.id}`;
        return (
          <TeacherGradingDesk
            scopeLabel={selectedBook?.title ?? 'Đọc mở rộng'}
            returnLabel="Ma trận tiến độ"
            studioTitle={`${activeReviewStudent.name} · ${selectedBook?.title ?? 'Reading'} · ${activeReviewSection.title}`}
            currentKey={currentDeskKey}
            queue={bookDeskQueue}
            queueLabel={`Lọc theo sách: ${selectedBook?.title ?? 'Reading'}`}
            resolveSkill={() => 'Đọc mở rộng'}
            resolveStatus={(it) =>
              it.reviewState === 'needs_manual_grading' ? 'Chờ chấm' : 'Đã chấm'
            }
            forceRailCollapsed={matrixRailCollapsed}
            onRailCollapsedChange={setMatrixRailCollapsed}
            suspended={Boolean(quickVocabDraft || resetConfirmOpen)}
            busy={savingReview}
            onPick={(it) => {
              const [stuId, secId] = it.id.split('__');
              if (stuId && secId) openReviewDrawer(stuId, secId);
            }}
            onBack={() => setReviewCell(null)}
          >
            <TeacherReadingGradingModal
              embedded
              shortcutsPaused={Boolean(quickVocabDraft || resetConfirmOpen)}
              open
              bookTitle={selectedBook?.title ?? 'Reading'}
              section={activeReviewSection}
              student={activeReviewStudent}
              submission={activeReviewSub}
              feedbackReceipt={
                activeReviewSub
                  ? feedbackReceipts.find(
                      (r) =>
                        isReadingFeedbackModule(r.module_type) &&
                        r.student_id === activeReviewStudent.id &&
                        r.source_id === activeReviewSub.id
                    ) ?? null
                  : null
              }
              onMarkFollowupSeen={onMarkFollowupSeen}
              activities={activeReviewActivities}
              initialFocusActivityId={reviewCell.focusActivityId ?? null}
              feedbackDraft={feedbackDraft}
              itemNotesDraft={itemNotesDraft}
              manualEvaluationsDraft={manualEvaluationsDraft}
              savingReview={savingReview}
              hasPrevInQueue={Boolean(prevQueueCell)}
              hasNextPendingInQueue={Boolean(nextPendingQueueCell)}
              pendingCountLabel={
                pendingQueueItems.length > 0 ? String(pendingQueueItems.length) : undefined
              }
              onChangeFeedbackDraft={setFeedbackDraft}
              onChangeItemNotesDraft={setItemNotesDraft}
              onChangeManualEvaluationsDraft={setManualEvaluationsDraft}
              onSaveReview={handleSaveTeacherReview}
              onNavigatePrev={() => {
                if (prevQueueCell) {
                  openReviewDrawer(prevQueueCell.studentId, prevQueueCell.sectionId);
                }
              }}
              onNavigateNextPending={() => {
                if (nextPendingQueueCell) {
                  openReviewDrawer(
                    nextPendingQueueCell.studentId,
                    nextPendingQueueCell.sectionId
                  );
                }
              }}
              onRequestReset={() => setResetConfirmOpen(true)}
              onRequestQuickVocab={(draft) => setQuickVocabDraft(draft)}
              onRequestCollapseRail={(collapsed) => setMatrixRailCollapsed(collapsed)}
              onNotify={onNotify}
              onClose={() => setReviewCell(null)}
            />
          </TeacherGradingDesk>
        );
      })() : null}

      {/* Unified Create / Edit Book, Chapters, Audio, Grading & Bulk Answer Key Studio */}
      {bookModalOpen ? (
        <Suspense fallback={null}>
          <ReadingBookEditorModal
            open={bookModalOpen}
            initialTab={bookModalTab}
            onClose={() => {
              setBookModalOpen(false);
              setEditingBookTarget(null);
            }}
            teacherId={teacherId}
            book={editingBookTarget}
            sections={sections}
            activities={activities}
            healthIssueCount={selectedBookHealthReport?.actionableIssueCount ?? 0}
            realSubmissionsCount={
              editingBookTarget
                ? realSubmissionCountByBookId[editingBookTarget.id] ?? 0
                : 0
            }
            onReloadWorkspace={onReloadWorkspace}
            onSavedNewBook={(saved) => {
              setSelectedBookId(saved.id);
              if (!editingBookTarget) {
                setSubTab('editor');
              }
            }}
            onOpenHealthModal={() => {
              if (editingBookTarget) setSelectedBookId(editingBookTarget.id);
              setHealthModalOpen(true);
            }}
            onOpenAudioManager={() => {
              if (editingBookTarget) setSelectedBookId(editingBookTarget.id);
              setAudioManagerOpen(true);
            }}
            onOpenSmartImport={() => {
              if (editingBookTarget) setSelectedBookId(editingBookTarget.id);
              setSmartImportInitMode('append_book');
              setSmartImportOpen(true);
            }}
            onRequestDeleteAllSections={(b) => setDeleteAllSectionsBook(b)}
            onJumpToSectionEditor={(secId) => {
              if (editingBookTarget) setSelectedBookId(editingBookTarget.id);
              setSelectedEditorSecId(secId);
              setSubTab('editor');
            }}
            onEditActivity={(secId, act) => {
              if (editingBookTarget) setSelectedBookId(editingBookTarget.id);
              setSelectedEditorSecId(secId);
              setEditingActivityTarget(act);
              setActivityEditorOpen(true);
            }}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      <ReadingSectionEditorModal
        open={sectionModalOpen}
        editingSectionTarget={editingSectionTarget}
        category={newSecCat}
        title={newSecTitle}
        sortOrder={newSecSort}
        onCategoryChange={setNewSecCat}
        onTitleChange={setNewSecTitle}
        onSortOrderChange={setNewSecSort}
        onClose={() => {
          setSectionModalOpen(false);
          setEditingSectionTarget(null);
        }}
        onSubmit={handleSaveSection}
      />

      <ConfirmModal
        open={resetConfirmOpen}
        title="Reset dữ liệu mục này?"
        message={`Xóa toàn bộ bài làm của ${activeReviewStudent?.name ?? ''} tại mục "${activeReviewSection?.title ?? ''}" để học sinh làm lại từ đầu?`}
        confirmLabel="Xóa sạch bài làm mục này"
        onConfirm={() => void handleResetSubmission()}
        onCancel={() => setResetConfirmOpen(false)}
      />

      <ConfirmModal
        open={unpublishConfirmOpen}
        title="Thu hồi phiếu về bản nháp?"
        message={
          selectedBook
            ? `Học sinh sẽ tạm thời không thấy phiếu "${selectedBook.title}". Toàn bộ bài làm đã nộp vẫn được giữ nguyên.`
            : ''
        }
        confirmLabel="Thu hồi về nháp"
        onConfirm={async () => {
          setUnpublishConfirmOpen(false);
          if (selectedBook && selectedBook.status === 'published') {
            await handleToggleBookStatus(selectedBook);
          }
        }}
        onCancel={() => setUnpublishConfirmOpen(false)}
      />

      {worksheetId && selectedBook ? (
        <>
          <WorksheetDeliveryDrawer
            open={worksheetDeliveryOpen}
            onClose={() => setWorksheetDeliveryOpen(false)}
            book={selectedBook}
            sections={bookSections}
            activities={activities.filter(a => bookSections.some(s => s.id === a.section_id))}
            workspace={workspace}
            existingWaves={worksheetWaves}
            onPublishWave={async (input) => {
              const saved = await dataService.upsertContentDistribution(teacherId, input, {
                existingDistributions: workspace.contentDistributions ?? [],
                classMembers: workspace.classMembers ?? [],
                readingBook: selectedBook,
              });
              await onReloadWorkspace();
              return saved;
            }}
            onJumpToSection={(secId) => {
              setSubTab('editor');
              setSelectedEditorSecId(secId);
            }}
            onOpenTracker={() => setSubTab('tracker')}
            onNotify={onNotify}
          />
          <WorksheetFullPreviewModal
            open={worksheetPreviewOpen}
            onClose={() => setWorksheetPreviewOpen(false)}
            book={selectedBook}
            sections={bookSections}
            activities={activities.filter(a => bookSections.some(s => s.id === a.section_id))}
            onEditSection={(secId) => {
              setSubTab('editor');
              setSelectedEditorSecId(secId);
            }}
          />
        </>
      ) : null}

      <ConfirmModal
        open={Boolean(deleteBookTarget)}
        title={deleteBookTarget?.worksheet_class_id ? 'Xóa phiếu bài tập này?' : 'Xóa đầu sách này?'}
        message={
          deleteBookTarget
            ? deleteBookTarget.worksheet_class_id
              ? `Xóa vĩnh viễn phiếu "${deleteBookTarget.title}" cùng toàn bộ phần, câu hỏi và bài nộp liên quan?`
              : `Xóa sách "${deleteBookTarget.title}" cùng toàn bộ chương và bài nộp liên quan?`
            : ''
        }
        confirmLabel={deleteBookTarget?.worksheet_class_id ? 'Xóa phiếu' : 'Xóa sách'}
        onConfirm={async () => {
          if (!deleteBookTarget) return;
          const target = deleteBookTarget;
          const isWorksheetTarget = Boolean(target.worksheet_class_id);
          try {
            await dataService.deleteReadingBook(target.id);
            setDeleteBookTarget(null);
            await onReloadWorkspace();
            onNotify(
              isWorksheetTarget
                ? `Đã xóa phiếu bài tập "${target.title}".`
                : 'Đã xóa đầu sách và dọn ảnh liên quan trên Storage.',
              'info'
            );
            if (isWorksheetTarget && worksheetId === target.id) {
              onBackToAssignments?.();
            }
          } catch (err) {
            onNotify(
              err instanceof Error
                ? err.message
                : isWorksheetTarget
                  ? 'Không thể xóa phiếu bài tập.'
                  : 'Không thể xóa đầu sách.',
              'error'
            );
          }
        }}
        onCancel={() => setDeleteBookTarget(null)}
      />

      {smartImportOpen ? (
        <Suspense fallback={null}>
          <SmartBulkImportModal
            open={smartImportOpen}
            onClose={() => setSmartImportOpen(false)}
            domain="reading"
            teacherId={teacherId}
            existingBooks={books}
            defaultTargetBookId={selectedBook?.id ?? null}
            defaultReadingTargetMode={smartImportInitMode}
            realSubmissionCountByBookId={realSubmissionCountByBookId}
            onNotify={onNotify}
            onImportedReading={async (res) => {
              pendingSelectSecIdRef.current = res.firstSectionId ?? null;
              await onReloadWorkspace();
              setSelectedBookId(res.book.id);
              if (res.firstSectionId) {
                setSelectedEditorSecId(res.firstSectionId);
              }
              setSubTab('editor');
              onNotify(
                res.mode === 'new_book'
                  ? `Đã tạo thành công sách "${res.book.title}" gồm ${res.sectionsAdded} mục và ${res.activitiesAdded} bài tập!`
                  : res.mergeMode === 'replace'
                  ? `Đã thay thế toàn bộ mục lục sách "${res.book.title}" bằng ${res.sectionsAdded} mục (${res.activitiesAdded} bài tập)!`
                  : `Đã thêm ${res.sectionsAdded} mục (${res.activitiesAdded} bài tập) vào sách "${res.book.title}"!`,
                'success'
              );
            }}
          />
        </Suspense>
      ) : null}

      <ConfirmModal
        open={Boolean(deleteSectionTarget)}
        title="Xóa chương / mục này?"
        message={
          deleteSectionTarget
            ? `Xóa mục "${deleteSectionTarget.title}" cùng toàn bộ bài tập và bài nộp liên quan?`
            : ''
        }
        confirmLabel="Xóa mục"
        onConfirm={async () => {
          if (!deleteSectionTarget) return;
          const deletedId = deleteSectionTarget.id;
          try {
            await dataService.deleteReadingSection(deletedId);
            if (selectedEditorSecId === deletedId) {
              setSelectedEditorSecId('');
            }
            setDeleteSectionTarget(null);
            await onReloadWorkspace();
            onNotify('Đã xóa chương / mục.', 'info');
          } catch (err) {
            onNotify(
              err instanceof Error ? err.message : 'Không thể xóa chương / mục.',
              'error'
            );
          }
        }}
        onCancel={() => setDeleteSectionTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteAllSectionsBook)}
        title="Xóa toàn bộ chương của sách?"
        message={
          deleteAllSectionsBook
            ? `Xóa sạch toàn bộ chương, bài tập và bài nộp hiện có trong sách "${deleteAllSectionsBook.title}" để nạp lại từ đầu? Bản thân đầu sách và trạng thái Draft/Published vẫn được giữ nguyên.`
            : ''
        }
        confirmLabel="Xóa toàn bộ chương"
        onConfirm={async () => {
          if (!deleteAllSectionsBook) return;
          try {
            await dataService.deleteAllBookSections(deleteAllSectionsBook.id);
            setSelectedEditorSecId('');
            pendingSelectSecIdRef.current = null;
            setDeleteAllSectionsBook(null);
            await onReloadWorkspace();
            onNotify(
              'Đã xóa sạch mục lục cũ. Bạn có thể bấm "+ Thêm chương đầu tiên" hoặc "+ Nhập hàng loạt" ngay!',
              'info'
            );
          } catch (err) {
            onNotify(
              err instanceof Error ? err.message : 'Không thể xóa toàn bộ chương.',
              'error'
            );
          }
        }}
        onCancel={() => setDeleteAllSectionsBook(null)}
      />

      <ConfirmModal
        open={Boolean(deleteActivityTarget)}
        title="Xóa bài tập này?"
        message={
          deleteActivityTarget
            ? `Xóa bài tập "${deleteActivityTarget.title || deleteActivityTarget.instruction.slice(0, 40)}" khỏi mục này?`
            : ''
        }
        confirmLabel="Xóa bài tập"
        onConfirm={async () => {
          if (!deleteActivityTarget) return;
          await dataService.deleteReadingActivity(deleteActivityTarget.id);
          setDeleteActivityTarget(null);
          await onReloadWorkspace();
          onNotify('Đã xóa bài tập.', 'info');
        }}
        onCancel={() => setDeleteActivityTarget(null)}
      />

      {activityEditorOpen && selectedEditorSecId ? (() => {
        const activeEditorSec = bookSections.find((s) => s.id === selectedEditorSecId);
        if (!activeEditorSec) return null;
        return (
          <Suspense fallback={null}>
            <ReadingActivityEditorModal
              open={activityEditorOpen}
              onClose={() => {
                setActivityEditorOpen(false);
                setEditingActivityTarget(null);
              }}
              section={activeEditorSec}
              activity={editingActivityTarget}
              defaultSortOrder={
                editorActivities.reduce((mx, a) => Math.max(mx, a.sort_order), 0) + 1
              }
              onSaved={async () => {
                await onReloadWorkspace();
              }}
              onNotify={onNotify}
            />
          </Suspense>
        );
      })() : null}

      {audioManagerOpen && selectedBook ? (
        <Suspense fallback={null}>
          <ReadingAudioManagerModal
            open={audioManagerOpen}
            onClose={() => setAudioManagerOpen(false)}
            teacherId={teacherId}
            book={selectedBook}
            sections={bookSections}
            activities={bookActivities}
            onNotify={(kind, msg) => onNotify(msg, kind)}
            onSaved={async () => {
              await onReloadWorkspace();
            }}
          />
        </Suspense>
      ) : null}

      {mediaOptimizerOpen && selectedBook ? (
        <Suspense fallback={null}>
          <ReadingMediaOptimizerModal
            open={mediaOptimizerOpen}
            onClose={() => setMediaOptimizerOpen(false)}
            book={selectedBook}
            sections={bookSections}
            onNotify={(kind, msg) => onNotify(msg, kind)}
            onOptimized={async () => {
              await onReloadWorkspace();
            }}
          />
        </Suspense>
      ) : null}

      {analyticsStudentTarget && selectedBook ? (
        <Suspense fallback={null}>
          <ReadingBookInsightsModal
            open={Boolean(analyticsStudentTarget)}
            onClose={() => setAnalyticsStudentTarget(null)}
            initialTab="analytics"
            readOnlyAnalyticsOnly
            bookTitle={selectedBook.title}
            sections={bookSections}
            submissions={submissions.filter(
              (s) =>
                s.book_id === selectedBook.id &&
                s.student_id === analyticsStudentTarget.id
            )}
            studentName={analyticsStudentTarget.name}
          />
        </Suspense>
      ) : null}

      {aiExtractModalOpen && selectedBook && selectedEditorSecId ? (() => {
        const targetSec = bookSections.find((s) => s.id === selectedEditorSecId);
        if (!targetSec) return null;
        return (
          <Suspense fallback={null}>
            <ReadingAiExtractActivitiesModal
              open={aiExtractModalOpen}
              onClose={() => setAiExtractModalOpen(false)}
              book={selectedBook}
              section={targetSec}
              existingActivitiesCount={editorActivities.length}
              onNotify={onNotify}
              onSaved={async () => {
                await onReloadWorkspace();
              }}
            />
          </Suspense>
        );
      })() : null}

      {rollbackModalOpen && selectedBook ? (
        <Suspense fallback={null}>
          <ReadingSafeRollbackModal
            open={rollbackModalOpen}
            onClose={() => setRollbackModalOpen(false)}
            teacherId={teacherId}
            book={selectedBook}
            sections={bookSections}
            submissions={submissions.filter((s) => s.book_id === selectedBook.id)}
            students={workspace.students}
            onNotify={onNotify}
            onCompleted={async (nextBookId) => {
              await onReloadWorkspace();
              if (nextBookId) setSelectedBookId(nextBookId);
            }}
          />
        </Suspense>
      ) : null}

      {storageCleanupOpen ? (
        <Suspense fallback={null}>
          <ReadingStorageCleanupModal
            open={storageCleanupOpen}
            onClose={() => setStorageCleanupOpen(false)}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      {healthModalOpen && selectedBook ? (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-fc-rail/40 backdrop-blur-2xs">
              <div className="bg-white rounded-xl px-5 py-3.5 text-xs font-bold text-fc-text shadow-lg">
                Đang mở công cụ Quét &amp; Chuẩn hóa sách...
              </div>
            </div>
          }
        >
          <ReadingBookHealthModal
            open={healthModalOpen}
            onClose={() => setHealthModalOpen(false)}
            teacherId={teacherId}
            book={selectedBook}
            sections={bookSections}
            activities={activities}
            submissions={submissions}
            students={workspace.students}
            onNotify={onNotify}
            onApplied={async () => {
              await onReloadWorkspace();
            }}
          />
        </Suspense>
      ) : null}

      <Modal
        open={studentPreviewOpen && Boolean(activeEditorSection)}
        onClose={closeStudentPreview}
        title={`${worksheetId ? "Xem lời giải" : "Xem thử như Học sinh"} — ${activeEditorSection?.title ?? ''}`}
        subtitle={previewTimeline ? 'Thao tác thử không lưu vào tiến độ của học sinh.' : selectedBook ? `${worksheetId ? 'Phiếu' : 'Sách'}: ${selectedBook.title}` : undefined}
        maxWidthClass={worksheetId ? 'max-w-6xl' : 'max-w-[96rem]'}
        bodyClassName={worksheetId ? 'p-4 sm:p-5 overflow-y-auto' : 'edition-preview'}
      >
        {activeEditorSection && selectedBook && (() => {
          if (previewTimeline) {
            return <ReferenceTimelinePreview key={activeEditorSection.id} timeline={previewTimeline}
              book={selectedBook.title} onBack={closeStudentPreview} />;
          }
          const story = Boolean(previewPassage || activeEditorSection.content_markdown?.trim() ||
            resolveEffectiveSectionAudio(activeEditorSection, selectedBook.audio_url, bookSections));
          const questionPairs = resolveQuestionPairs(!worksheetId && !previewAnswers ? editorActivities : []);
          const contexts = buildReadingContexts(worksheetId ? [] : editorActivities, previewLinkedDraft);
          const split = story && editorActivities.length > 0;
          const storyPanel = story ? (
            <ReadingChapterStoryPanel
              plainPassage={previewPassage}
              paper={!worksheetId}
              toolOutlet={previewTools}
              onRevealStory={() => setPreviewPane('story')}
              layoutMode={split ? 'split' : 'full'}
              section={activeEditorSection}
              bookAudioUrl={selectedBook.audio_url}
              allBookSections={bookSections}
              characterSections={bookSections.filter(
                (s) => isCharacterOrIntroSection(s) && Boolean(s.content_markdown?.trim())
              )}
              isSubmittedView={false}
            />
          ) : null;
          return (
            <>
              {!worksheetId && (
                <div className="edition-spine">
                  <ReadingPaperTitle title={selectedBook.title} />
                  <div className="edition-reader-tools" ref={setPreviewTools} />
                  {editorActivities.length > 0 && (
                    <button className="edition-answer-toggle" type="button" aria-pressed={previewAnswers}
                      onClick={() => { setPreviewAnswers(value => !value); setPreviewPane('exercises'); }}>
                      {previewAnswers ? 'Ẩn đáp án' : 'Hiện đáp án'}
                    </button>
                  )}
                </div>
              )}
              {!worksheetId && split && <ReadingPaperSwitch pane={previewPane} onChange={setPreviewPane} />}
              <div data-reader-panes={!worksheetId && split || undefined}
                data-mobile-pane={!worksheetId && split ? previewPane : undefined}
                className={worksheetId ? split ? 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start' : 'space-y-4'
                  : split ? 'edition-spread' : 'edition-single'}>
                {storyPanel ? (
                  <div data-reader-pane={worksheetId ? undefined : 'story'}
                    className={worksheetId && split ? 'lg:col-span-7 min-w-0' : 'min-w-0'}>
                    {storyPanel}
                  </div>
                ) : null}
                {editorActivities.length > 0 && (
                  <div data-reader-pane={worksheetId ? undefined : 'exercises'}
                    className={worksheetId ? 'lg:col-span-5 space-y-4 min-w-0' : 'edition-preview-exercises'}>
                    {!worksheetId && !story && <ReadingPaperHeading section={activeEditorSection} />}
                    {!worksheetId && <h3 className="edition-exercise-title">Bài tập đọc hiểu</h3>}
                    {editorActivities.filter(act => ![...questionPairs.values()].some(pair => pair.answerId === act.id)).map(act => {
                      const linkedQuestions = questionPairs.get(act.id) ?? null;
                      const reasonsKey = getTrueFalseReasonAnswerKey(act.id);
                      return (
                      <div key={act.id} className={worksheetId ? 'bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 shadow-xs' : undefined}>
                        <ReadingActivityRenderer
                          activity={linkedActivityPresentation(act, linkedQuestions)}
                          presentation={!worksheetId ? 'paper' : undefined}
                          mode="preview"
                          value={previewLinkedDraft[act.id]}
                          readingContext={contexts.get(act.id)}
                          trueFalseReasons={normalizeTrueFalseReasonsMap(previewLinkedDraft[reasonsKey])}
                          onTrueFalseReasonsChange={!worksheetId && !previewAnswers ? reasons =>
                            setPreviewLinkedDraft(prev => ({ ...prev, [reasonsKey]: reasons })) : undefined}
                          sentenceFlow={flowFor(act.id)}
                          onChange={!worksheetId && !previewAnswers ? next => setPreviewLinkedDraft(previous =>
                            updateLinkedAnswers(previous, act.id, next, previewLinks.get(act.id))) : undefined}
                          linkedAnswers={linkedQuestions?.choiceId === act.id ? {
                            responses: linkedAnswerValues(linkedQuestions, previewLinkedDraft[linkedQuestions.answerId]),
                            onChange: (itemId, response) => setPreviewLinkedDraft(prev => ({
                              ...prev,
                              [linkedQuestions.answerId]: updateLinkedAnswer(linkedQuestions, prev[linkedQuestions.answerId], itemId, response),
                            })),
                          } : undefined}
                          showAnswerPreview={Boolean(worksheetId) || previewAnswers}
                          showTeacherSamples={!worksheetId && previewAnswers}
                          passageInWorksheetPane={Boolean(previewPassage)}
                          sectionPassage={previewPassage ?? activeEditorSection.content_markdown ?? ''}
                        />
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          );
        })()}
      </Modal>

      <QuickAddVocabModal
        open={Boolean(quickVocabDraft)}
        draft={quickVocabDraft}
        students={students}
        defaultStudentId={activeReviewStudent?.id ?? trackedStudents[0]?.id ?? students[0]?.id}
        existingVocabCards={workspace.vocabCards}
        vocabLibrary={workspace.vocabLibrary}
        onClose={() => setQuickVocabDraft(null)}
        onSave={onSaveVocabCard}
      />
    </div>
  );
};
