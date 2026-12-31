import { ExerciseInstruction } from '../shared/ExerciseInstruction';
import { useReadingBookPreview, type PreviewSource } from './useReadingBookPreview';
import { ReferencePreview } from './ReadingReference';
import { ChapterGuide, ChapterSources } from './ChapterCheck';
import { chapterPlan, markChapterRead } from './chapterScope';
import { resolveReadingReference } from './readingReferenceModel';
import { MascotSuccessCheer } from '../mascots/MascotSuccessCheer';
import { chapterIllustration, PracticeHeading, ReadingReference } from './ReadingPractice';
import type { WritingProjectPayload } from '../../types/reading';
import { ReadingJourney } from './ReadingJourney';
import { getReadingJourney } from './readingJourneyModel';
import { buildBookActivityProgress, hasActivityResponse } from './bookActivityProgress';
import { ReadingQuestionNavigator } from './ReadingQuestionNavigator';
import { ReadingPaperDisclosure, ReadingPaperSwitch } from './ReadingPaper';
import { isWorksheetBook, resolveWorksheetPassage } from '../../utils/classWorksheet';
import { isReadingSubmissionCompletedByStudent } from '../../utils/progressStatusHelpers';
import React, { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, BookOpen, ChevronLeft, ChevronRight, CloudCheck, Copy, Eye, EyeOff, Highlighter, Home, Layers, PenTool, Plus, Volume2, X } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { isManualReadingGradingMode, READING_CATEGORY_LABELS, ReadingSectionRecord, ReadingStudentActivityAnswer, ReadingSubmissionRecord, StudentFeedbackNotificationRecord, StudentReadingBookDetailPayload, StudentReadingBookSummary, VocabCardRecord } from '../../types';
import { isSubmissionRedoPendingForStudent, isSubmissionRedoResubmitted } from '../../utils/readingFeedbackCodec';
import { QuickAddVocabDraft } from '../vocab/QuickAddVocabModal';
import { StudentAddSharedVocabModal } from '../vocab/StudentAddSharedVocabModal';
import { renderRichTextWithInlineImages } from './ReadingActivityRenderer';
import { getBeforeReadingPassage } from './beforeReadingPassage';
import { BeforeReadingWorkspace } from './BeforeReadingWorkspace';
import { LiveTimedReadingSnapshot } from './ReadingChapterStoryPanel';
import { extractBookGlossaryEntries } from '../../utils/readingAnalyticsAndVault';
import { calculateReadingWpm, computeAverageReadingWpm, stripMarkdownForEvidenceMatching } from '../../utils/readingWpmHelper';
import { countWordsInText } from '../../utils/readingEngine';
import { shouldReduceMotion } from '../../utils/studentDisplayPrefs';
import { speakEnglishWord } from '../../utils/vocabStudy';
import { resolveReadingSectionState } from '../../machines';
import { extractSentenceContextAroundSelection, lookupEnglishWordDefinition, normalizeLookupTerm } from '../../utils/readingDictionaryLookup';
import { extractQuestionLabelsFromActivities, getEvidenceColorClasses, type LabeledEvidenceMark } from '../../utils/evidenceHighlightHelper';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { FcBreadcrumb, FcReadingProgressCard, FcSelectionAction, FcSelectionTooltip } from '../ui/patterns';
import { StudentReadingShelf } from './StudentReadingShelf';
import { useReadingLayout } from './useReadingLayout';
import { useReadingBookDetail } from './useReadingBookDetail';
import { useReadingRemediation } from './useReadingRemediation';
import { useReadingNavigation } from './useReadingNavigation';
import { useReadingDraft } from './useReadingDraft';
import { useReadingSubmission } from './useReadingSubmission';
import { StudentReadingHeader } from './StudentReadingHeader';
import { buildReadingReview } from './buildReadingReview';
import { buildReadingExercises } from './buildReadingExercises';
import { buildReadingActions } from './buildReadingActions';
import { buildReadingPanels } from './buildReadingPanels';

import './bookActivityProgress.css';

const ReadingBookInsightsModal = lazyWithRetry(
  () =>
    import('./ReadingBookInsightsModal').then((m) => ({
      default: m.ReadingBookInsightsModal,
    })),
  'ReadingBookInsightsModal',
);

interface StudentReadingTabProps {
  shelf: {
    books: readonly StudentReadingBookSummary[];
    state: 'idle' | 'loading' | 'ready' | 'error';
    refresh: () => void;
  };
  onWorksheetExit?: () => void;
  onWorksheetSubmitted?: () => void;
  onExitBook?: () => void;
  onNavigateTab?: (tab: 'assignments' | 'reading' | 'writing' | 'srs') => void;
  onOpenSpeedReading?: () => void;
  onOpenProgress?: () => void;
  studentInitials?: string;
  onOpenSettings?: () => void;
  student: { id: string; name: string };
  pin: string;
  initialBookId?: string | null;
  initialSectionId?: string | null;
  focusFeedbackToken?: number;
  feedbackNotifications?: StudentFeedbackNotificationRecord[];
  onFeedbackReceiptUpdated?: (record: StudentFeedbackNotificationRecord) => void;
  vocabCards: VocabCardRecord[];
  onVocabCardSaved?: (card: VocabCardRecord) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export type ShelfOpenIntent = 'continue' | 'review' | 'toc';

type WorkspaceProps = Omit<StudentReadingTabProps, 'student' | 'pin' | 'shelf'> & (
  | { preview?: never; student: StudentReadingTabProps['student']; pin: string; shelf: StudentReadingTabProps['shelf'] }
  | { preview: ReturnType<typeof useReadingBookPreview>; student?: never; pin?: never; shelf?: never }
);

export const StudentReadingTab: React.FC<StudentReadingTabProps> = props => <ReadingWorkspace {...props} />;

export function ReadingBookPreview(props: PreviewSource & {
  onClose: () => void;
  onNotify?: StudentReadingTabProps['onNotify'];
}) {
  const preview = useReadingBookPreview(props);
  return <ReadingWorkspace preview={preview} vocabCards={[]} onExitBook={props.onClose}
    initialBookId={props.book.id} initialSectionId={props.section.id} onNotify={props.onNotify} />;
}

// Both entry points render the exact same section. Only students have a PIN and a storage identity.
const ReadingWorkspace: React.FC<WorkspaceProps> = ({
  preview,
  shelf,
  student,
  pin,
  onWorksheetExit,
  onWorksheetSubmitted,
  onExitBook,
  onNavigateTab,
  onOpenSpeedReading,
  onOpenProgress,
  studentInitials,
  onOpenSettings,
  initialBookId = null,
  initialSectionId = null,
  focusFeedbackToken = 0,
  feedbackNotifications = [],
  onFeedbackReceiptUpdated,
  vocabCards = [],
  onVocabCardSaved,
  onNotify,
}) => {
  const access = preview ? { preview } : { pin };
  const books = useMemo(() => shelf?.books.filter(b => !isWorksheetBook(b.book)) ?? [], [shelf?.books]);
  const loadingBooks = shelf?.state === 'idle' || shelf?.state === 'loading';
  const [shelfQuery, setShelfQuery] = useState('');
  const [shelfFilter, setShelfFilter] = useState<'all' | 'reading' | 'new' | 'done'>('all');
  const [shelfLevelFilter, setShelfLevelFilter] = useState<string>('all');
  const [shelfAnalyticsOpen, setShelfAnalyticsOpen] = useState(false);
  const pendingShelfIntentRef = useRef<{ bookId: string; intent: ShelfOpenIntent } | null>(null);
  const [pendingTocBookId, setPendingTocBookId] = useState<string | null>(null);
  const shelfReturn = useRef<{ id: string; top: number } | null>(null);
  const [activeBookId, setActiveBookId] = useState<string | null>(initialBookId);
  const [loadedBook, setBookDetail] = useState<StudentReadingBookDetailPayload | null>(null);
  const bookDetail = preview?.detail ?? loadedBook;
  const previewKeys = Boolean(preview?.showKeys);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const detailRequest = useRef(0);

  const [activeSectionId, setActiveSectionId] = useState<string | null>(initialSectionId);
  const [cheerSection, setCheerSection] = useState<{ book: string; section: string } | null>(null);
  useEffect(() => {
    setCheerSection(value => value?.book === activeBookId && value?.section === activeSectionId ? value : null);
    setRetryRequest(null);
    setActiveEvidenceTarget(null);
  }, [activeBookId, activeSectionId]);
  const feedbackBoxRef = useRef<HTMLDivElement | null>(null);
  const [highlightFeedbackRing, setHighlightFeedbackRing] = useState(false);
  const lastAppliedFocusTokenRef = useRef<number>(0);
  const [feedbackDestination, setFeedbackDestination] = useState<{ book: string; section: string } | null>(null);
  const feedbackNotificationsRef = useRef(feedbackNotifications);
  feedbackNotificationsRef.current = feedbackNotifications;
  const [draftAnswersBySec, setDraftAnswersBySec] = useState<
    Record<string, Record<string, ReadingStudentActivityAnswer>>
  >({});
  const [retryingSections, setRetryingSections] = useState<Record<string, boolean>>({});

  const [savingDraft, setSavingDraft] = useState(false);
  const [draftSaveStateBySec, setDraftSaveStateBySec] = useState<
    Record<string, 'idle' | 'saving' | 'saved' | 'error'>
  >({});
  const saveSeqRef = useRef<Record<string, number>>({});
  const pendingDraftRef = useRef<{
    bookId: string;
    sectionId: string;
    answers: Record<string, ReadingStudentActivityAnswer>;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittingRedo, setSubmittingRedo] = useState(false);
  const [redoDrafts, setRedoDrafts] = useState<Record<string, string>>({});
  const [draftReceipt, setDraftReceipt] = useState<{ section: string; time: string; answers: Record<string, ReadingStudentActivityAnswer> }>();
  const acknowledgeDraft = (section: string, answers: Record<string, ReadingStudentActivityAnswer>) =>
    setDraftReceipt({ section, answers, time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) });

  const readingDraftBackupKey = (bookId: string, sectionId: string) => {
    if (!student) throw new Error('Preview has no student draft storage');
    return `fc:reading-draft:v1:${student.id}:${bookId}:${sectionId}`;
  };
  const writeReadingDraftBackup = (
    bookId: string,
    sectionId: string,
    answers: Record<string, ReadingStudentActivityAnswer>
  ) => {
    try {
      window.localStorage.setItem(
        readingDraftBackupKey(bookId, sectionId),
        JSON.stringify({ answers, updatedAt: Date.now() })
      );
      return true;
    } catch {
      return false;
    }
  };
  const clearReadingDraftBackup = (bookId: string, sectionId: string) => {
    try {
      window.localStorage.removeItem(readingDraftBackupKey(bookId, sectionId));
    } catch {
      // ignore
    }
  };
  const readReadingDraftBackup = (bookId: string, sectionId: string): {
    answers: Record<string, ReadingStudentActivityAnswer>;
    updatedAt: number;
  } | null => {
    try {
      const raw = window.localStorage.getItem(readingDraftBackupKey(bookId, sectionId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        answers?: Record<string, ReadingStudentActivityAnswer>;
        updatedAt?: number;
      } | null;
      if (!parsed || typeof parsed !== 'object' || !parsed.answers) return null;
      return {
        answers: parsed.answers,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      };
    } catch {
      return null;
    }
  };

  // Flush any pending draft to localStorage immediately if tab closes/hides.
  useEffect(() => {
    if (!student) return;
    const flushPending = () => {
      const p = pendingDraftRef.current;
      if (p) writeReadingDraftBackup(p.bookId, p.sectionId, p.answers);
    };
    window.addEventListener('pagehide', flushPending);
    window.addEventListener('beforeunload', flushPending);
    return () => {
      window.removeEventListener('pagehide', flushPending);
      window.removeEventListener('beforeunload', flushPending);
    };
  }, [student?.id]);

  // Highlight-to-Add Vocab & Labeled Evidence Snippets (#220)
  const [studentProposeDraft, setStudentProposeDraft] =
    useState<QuickAddVocabDraft | null>(null);
  const [evidenceMarksBySec, setEvidenceMarksBySec] = useState<
    Record<string, LabeledEvidenceMark[]>
  >({});
  const [activeEvidenceQuestionBySec, setActiveEvidenceQuestionBySec] =
    useState<Record<string, string>>({});
  const [selToast, setSelToast] = useState<string | null>(null);
  const selToastTimerRef = useRef<number | null>(null);

  const triggerSelToast = (msg: string) => {
    setSelToast(msg);
    if (selToastTimerRef.current !== null) {
      window.clearTimeout(selToastTimerRef.current);
    }
    selToastTimerRef.current = window.setTimeout(() => setSelToast(null), 2400);
  };

  useEffect(() => {
    return () => {
      if (selToastTimerRef.current !== null) {
        window.clearTimeout(selToastTimerRef.current);
      }
    };
  }, []);

  // Show / Hide Explanations in Submitted Reading View (Default: Shown so answers & explanations lead BP07)
  const [showAllExplanations, setShowAllExplanations] = useState(true);
  const [retryRequest, setRetryRequest] = useState<{
    activityId: string;
    itemId: string | null;
    nonce: number;
  } | null>(null);
  const [expandedActivityExplanations, setExpandedActivityExplanations] = useState<
    Record<string, boolean>
  >({});
  const [reviewFont, setReviewFont] = useState<'sm' | 'md' | 'lg'>(() => {
    try {
      const v = localStorage.getItem('toeic_review_font');
      return v === 'sm' || v === 'lg' ? v : 'md';
    } catch {
      return 'md';
    }
  });
  const changeReviewFont = (k: 'sm' | 'md' | 'lg') => {
    setReviewFont(k);
    if (preview) return;
    try {
      localStorage.setItem('toeic_review_font', k);
    } catch {
      // ignore
    }
  };

  // Per-section timer
  const sectionElapsedRef = useRef<Record<string, number>>({});
  const autoSaveTimerRef = useRef<number | null>(null);
  const tocStripRef = useRef<HTMLDivElement | null>(null);
  const activeSectionPillRef = useRef<HTMLButtonElement | null>(null);
  const liveStoryTimerRef = useRef<LiveTimedReadingSnapshot>({
    elapsedSeconds: 0,
    running: false,
    finalized: false,
  });
  const { setTeacherFeedbackOpen, toolsDialog, splitLayoutChoice, setSplitLayoutChoice, readingRootRef,
    isReadingFullscreen, toggleReadingFullscreen, teacherFeedbackOpen, reviewConfirmedBySection,
    setReviewConfirmedBySection, hideIllustrations, toggleHideIllustrations,
    handleChangeSplitLayoutChoice, spreadGridRef, splitRatioPct, tabletSplitTopPct,
    handleSplitPointerDown, handleSplitPointerMove, handleSplitPointerUp, updateSplitRatioPct } = useReadingLayout({ preview });

  useEffect(() => {
    setTeacherFeedbackOpen(true);
  }, [activeBookId, activeSectionId]);
  const [timedReadingBySec, setTimedReadingBySec] = useState<
    Record<string, { durationSeconds: number; wpm: number }>
  >({});
  const [paperTools, setPaperTools] = useState<HTMLDivElement | null>(null);
  const toolsTrigger = useRef<HTMLButtonElement>(null);
  const [mobileOutlet, setMobileOutlet] = useState<HTMLDivElement | null>(null);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<'story' | 'exercises'>('story');
  useEffect(() => {
    setMobilePane('story');
    setMobileToolsOpen(false);
  }, [activeSectionId]);
  React.useLayoutEffect(() => {
    const dialog = toolsDialog.current;
    if (!mobileToolsOpen || !dialog) return;
    const desktop = window.matchMedia('(min-width: 64rem)');
    const closeOnDesktop = () => { if (desktop.matches) setMobileToolsOpen(false); };
    dialog.showModal();
    closeOnDesktop();
    desktop.addEventListener('change', closeOnDesktop);
    return () => {
      desktop.removeEventListener('change', closeOnDesktop);
      dialog.close();
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) toolsTrigger.current?.focus({ preventScroll: true });
      });
    };
  }, [mobileToolsOpen]);
  const storyContainerRef = useRef<HTMLDivElement | null>(null);
  const [highlightedEvidence, setHighlightedEvidence] = useState<{
    query: string;
    nonce: number;
  } | null>(null);
  const [insightsModalTab, setInsightsModalTab] = useState<
    'analytics' | 'vault' | null
  >(null);
  const [vocabHintOpen, setVocabHintOpen] = useState(false);
  const dismissVocabHint = () => {
    setVocabHintOpen(false);
    try {
      window.localStorage.setItem('fc:reading-vocab-hint-seen:v1', '1');
    } catch {
      // ignore storage errors
    }
  };
  useEffect(() => {
    try {
      if (!window.localStorage.getItem('fc:reading-vocab-hint-seen:v1')) {
        setVocabHintOpen(false);
      }
    } catch {
      // ignore
    }
  }, []);

  const handleJumpToEvidence = useCallback((query: string) => {
    const clean = query.trim();
    if (!clean) return;
    setMobilePane('story');
    setHighlightedEvidence({ query: clean, nonce: Date.now() });
    window.requestAnimationFrame(() => storyContainerRef.current?.scrollIntoView({
      behavior: shouldReduceMotion() ? 'instant' : 'smooth',
      block: 'nearest',
    }));
  }, []);

  const bookVaultCount = useMemo(
    () =>
      bookDetail
        ? extractBookGlossaryEntries(
            bookDetail.book.title,
            bookDetail.sections,
            vocabCards
          ).length
        : 0,
    [bookDetail, vocabCards]
  );

  const bookAvgWpm = useMemo(
    () =>
      bookDetail ? computeAverageReadingWpm(bookDetail.submissions) : 0,
    [bookDetail]
  );

  useEffect(() => {
    if (!activeSectionId) return;
    const raf = window.requestAnimationFrame(() => {
      activeSectionPillRef.current?.scrollIntoView({
        behavior: shouldReduceMotion() ? 'instant' : 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeSectionId]);

  const { loadBookDetail } = useReadingBookDetail({ pin, detailRequest, setLoadingDetail, setRetryingSections, setBookDetail, sectionElapsedRef,
    readReadingDraftBackup, setDraftAnswersBySec, setTimedReadingBySec, feedbackNotificationsRef,
    initialSectionId, initialBookId, pendingShelfIntentRef, setPendingTocBookId, setActiveSectionId,
    onNotify, setActiveBookId, student, focusFeedbackToken, activeBookId, bookDetail,
    activeSectionId, lastAppliedFocusTokenRef, splitLayoutChoice, setSplitLayoutChoice,
    setFeedbackDestination, feedbackDestination, loadingDetail, feedbackBoxRef,
    setHighlightFeedbackRing });
  // Đếm thời gian làm bài trên từng section
  useEffect(() => {
    if (!activeBookId || !activeSectionId) return;
    const id = window.setInterval(() => {
      sectionElapsedRef.current[activeSectionId] =
        (sectionElapsedRef.current[activeSectionId] ?? 0) + 1;
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeBookId, activeSectionId]);

  const submissionBySecId = useMemo(() => {
    const map = new Map<string, ReadingSubmissionRecord>();
    for (const sub of bookDetail?.submissions ?? []) {
      map.set(sub.section_id, sub);
    }
    return map;
  }, [bookDetail?.submissions]);

  const activeSection: ReadingSectionRecord | undefined = useMemo(
    () => bookDetail?.sections.find((s) => s.id === activeSectionId),
    [bookDetail?.sections, activeSectionId]
  );

  const activeActivities = useMemo(
    () =>
      (bookDetail?.activities ?? [])
        .filter((a) => a.section_id === activeSectionId)
        .sort((a, b) => a.sort_order - b.sort_order),
    [bookDetail?.activities, activeSectionId]
  );

  const isWorksheet = Boolean(bookDetail && isWorksheetBook(bookDetail.book));
  const referencePage = useMemo(() => bookDetail && activeSection && (activeSection.is_unlocked || preview)
    ? resolveReadingReference(bookDetail.book, activeSection, activeActivities.length) : null,
    [bookDetail, activeSection, activeActivities.length, preview]);
  const bookMenuRef = useRef<HTMLDetailsElement>(null);
  const bookTocId = useId();
  const [bookTocOpen, setBookTocOpen] = useState(false);
  useEffect(() => setBookTocOpen(false), [activeBookId]);
  useEffect(() => {
    if (!pendingTocBookId || loadingDetail || !bookDetail || bookDetail.book.id !== pendingTocBookId) return;
    let raf = 0;
    const openMenu = () => {
      if (bookMenuRef.current) {
        bookMenuRef.current.open = true;
        setBookTocOpen(true);
        bookMenuRef.current.querySelector('summary')?.focus({ preventScroll: true });
        setPendingTocBookId(null);
      } else {
        raf = window.requestAnimationFrame(openMenu);
      }
    };
    raf = window.requestAnimationFrame(openMenu);
    return () => window.cancelAnimationFrame(raf);
  }, [pendingTocBookId, loadingDetail, bookDetail]);
  const chapterChecks = useMemo(() => bookDetail && !isWorksheet && bookDetail.activities.some(a => a.payload?.chapter_scope)
    ? chapterPlan(bookDetail.sections, bookDetail.activities, bookDetail.book.id, submissionBySecId, draftAnswersBySec, retryingSections)
    : undefined, [bookDetail, isWorksheet, submissionBySecId, draftAnswersBySec, retryingSections]);
  const [chapterView, setChapterView] = useState<{ id: string; practice: boolean }>();
  const scope = activeSectionId ? chapterChecks?.byHost.get(activeSectionId) : undefined;
  const linkedSource = Boolean(activeSectionId && chapterChecks?.bySource.has(activeSectionId));
  const progressBookEnabled = !isWorksheet && /^a christmas carol$/iu.test(bookDetail?.book.title.trim() ?? '');
  const bookActivityProgress = useMemo(() => (progressBookEnabled || chapterChecks) && bookDetail
    ? buildBookActivityProgress(bookDetail.sections, bookDetail.activities, submissionBySecId, draftAnswersBySec)
    : undefined, [progressBookEnabled, chapterChecks, bookDetail, submissionBySecId, draftAnswersBySec]);
  const openBookProgress = () => {
    if (!bookMenuRef.current) return;
    bookMenuRef.current.open = true;
    bookMenuRef.current.querySelector('summary')?.focus({ preventScroll: true });
  };
  const evidenceQuestionLabels = useMemo(
    () => extractQuestionLabelsFromActivities(activeActivities, isWorksheet),
    [activeActivities, isWorksheet]
  );
  const activeEvidenceQuestion = (activeSectionId && activeEvidenceQuestionBySec[activeSectionId]) || '';
  const evidenceQuestionLabel = isWorksheet && !evidenceQuestionLabels.includes(activeEvidenceQuestion)
    ? evidenceQuestionLabels[0] || 'Ghi chú chung'
    : activeEvidenceQuestion || evidenceQuestionLabels[0] || 'Ghi chú chung';

  const activeSub = activeSectionId ? submissionBySecId.get(activeSectionId) : undefined;
  const submittedVersion = activeSub && (activeSub.status !== 'in_progress' || activeSub.submitted_at)
    ? activeSub.updated_at ?? activeSub.submitted_at ?? null : null;
  const retrying = Boolean(activeSectionId && retryingSections[activeSectionId]);
  // Local edits are tied to a specific receipt, never to the graded answer.
  const retryDraftId = (sectionId: string) => sectionId + ':retry:' + (submittedVersion ?? activeSub?.id);
  const isActiveRedoPending = isSubmissionRedoPendingForStudent(activeSub);
  const isActiveRedoResubmitted = isSubmissionRedoResubmitted(activeSub);
  const isSubmittedView = isReadingSubmissionCompletedByStudent(activeSub) && !retrying;
  const requestedPractice = chapterView?.id === activeSectionId ? chapterView?.practice : undefined;
  const chapterIntro = !previewKeys && Boolean(scope || linkedSource) &&
    (!activeActivities.length || (scope && requestedPractice === false && !retrying) || (!isSubmittedView && !retrying && (
      scope?.invalid || scope?.missing.length || !(requestedPractice ?? Boolean(activeSub && activeActivities.some(a => activeSub.answers[a.id])))
    )));
  const worksheetPassage = useMemo(
    () => isWorksheet
      ? resolveWorksheetPassage(activeSection?.content_markdown, activeActivities)
      : undefined,
    [isWorksheet, activeSection?.content_markdown, activeActivities]
  );
  const activeSectionPlainPassage = useMemo(
    () =>
      activeSection?.content_markdown?.trim()
        ? stripMarkdownForEvidenceMatching(activeSection.content_markdown)
        : worksheetPassage,
    [activeSection?.content_markdown, worksheetPassage]
  );

  const resolveTimedReadingPayload = (secId: string, secObj?: ReadingSectionRecord) => {
    const saved = timedReadingBySec[secId];
    if (saved && (saved.wpm > 0 || saved.durationSeconds > 0)) {
      return {
        readingDurationSeconds: saved.durationSeconds,
        readingWpm: saved.wpm,
      };
    }
    const snap = liveStoryTimerRef.current;
    const words = secObj?.word_count ?? 0;
    if (words > 0 && snap.elapsedSeconds >= 5) {
      return {
        readingDurationSeconds: snap.elapsedSeconds,
        readingWpm: calculateReadingWpm(words, snap.elapsedSeconds),
      };
    }
    return {};
  };

  const { setActiveEvidenceTarget, multiSelectRemediationInfo, handleSubmitRedoRewrites,
    savingRemediationActId, pickedEvidenceSignal, activeEvidenceTarget,
    handleSaveMultiSelectRemediation, setPickedEvidenceSignal } = useReadingRemediation({ isSubmittedView, activeSub, activeActivities, activeBookId, activeSectionId, ...access,
    setDraftAnswersBySec, submittedVersion, sectionElapsedRef, resolveTimedReadingPayload,
    activeSection, loadBookDetail, shelf, onNotify, redoDrafts, setSubmittingRedo });
  const currentSectionAnswers = useMemo(
    () => (activeSectionId ? draftAnswersBySec[activeSectionId] ?? {} : {}),
    [draftAnswersBySec, activeSectionId]
  );

  const lastAutoSavedAt = draftReceipt?.section === activeSectionId && draftReceipt?.answers === currentSectionAnswers
    ? draftReceipt.time : null;
  const { links, navigationRows, selectNavigationRow, setNavSelection, canJump, visibleActivities,
    sentenceStories, conversations, readingContexts, questionPairs, beforeReadingEnabled,
    navigationGroups, selectedRow, stepByQuestion, pageQuestions, pageStart, flowFor,
    reviewBreakdown, reviewPoints, readingPosition, exerciseCount, navWorkspace, blanks, showAnswers,
    beforeIndex, setBeforeStep, setReadingPosition } = useReadingNavigation({ progressBookEnabled, isSubmittedView, previewKeys, activeSection, activeActivities,
    activeSectionId, bookDetail, isWorksheet, currentSectionAnswers, activeSub, isActiveRedoPending,
    setMobilePane, evidenceMarksBySec, setHighlightedEvidence });

  const { handleSaveDraftManual, handleActivityAnswerChange, saveSectionAnswers } = useReadingDraft({ writeReadingDraftBackup, retryDraftId, setDraftSaveStateBySec, acknowledgeDraft,
    currentSectionAnswers, links, activeSectionId, activeBookId, submitting, setDraftAnswersBySec,
    ...access, retrying, pendingDraftRef, autoSaveTimerRef, activeSection, saveSeqRef, sectionElapsedRef, resolveTimedReadingPayload, setBookDetail, onNotify, setSavingDraft });
  const sectionContentRef = useRef<HTMLElement | null>(null);
  const [sectionDestination, setSectionDestination] = useState<{ section: string } | null>(null);
  const openReadingSection = (id: string) => {
    setChapterView(undefined);
    if (bookMenuRef.current) bookMenuRef.current.open = false;
    setMobileToolsOpen(false);
    setFeedbackDestination(null);
    setSectionDestination({ section: id });
    setSplitLayoutChoice('balanced');
    setMobilePane('story');
    setActiveSectionId(id);
  };
  const { handleSubmitSection, missingCorrection, goToCorrection } = useReadingSubmission({ activeActivities, currentSectionAnswers, navigationRows, selectNavigationRow, setMobilePane,
    activeBookId, activeSectionId, activeSection, onNotify, autoSaveTimerRef, submitting, ...access,
    setNavSelection, saveSeqRef, setSubmitting, referencePage, resolveTimedReadingPayload,
    setTimedReadingBySec, submittedVersion, sectionElapsedRef, setRetryingSections,
    clearReadingDraftBackup, retrying, retryDraftId, pendingDraftRef, setDraftSaveStateBySec,
    setShowAllExplanations, setExpandedActivityExplanations, setRetryRequest,
    setActiveEvidenceTarget, loadBookDetail, shelf, isWorksheet, onWorksheetSubmitted,
    setCheerSection, openReadingSection });
  const orderedSections = useMemo(
    () =>
      bookDetail
        ? [...bookDetail.sections].sort((a, b) => a.sort_order - b.sort_order)
        : [],
    [bookDetail]
  );

  const nextUnlockedSection = useMemo(() => {
    if (!activeSection || orderedSections.length === 0) return null;
    const idx = orderedSections.findIndex((s) => s.id === activeSection.id);
    if (idx < 0) return null;
    for (let i = idx + 1; i < orderedSections.length; i++) {
      if (orderedSections[i].is_unlocked) {
        return orderedSections[i];
      }
    }
    return null;
  }, [orderedSections, activeSection]);

  // The immediate successor is shared by reading, submission and review.
  // A locked chapter must not silently jump to a later activity.
  const readingPath = !preview && !isWorksheet && activeSection
    ? getReadingJourney(orderedSections, activeSection.id) : undefined;
  const nextReadable = isWorksheet ? nextUnlockedSection
    : readingPath?.next?.is_unlocked ? readingPath.next : null;
  const reviewPath = isSubmittedView && !isActiveRedoPending ? readingPath : undefined;
  const journey = progressBookEnabled ? reviewPath : undefined;
  // Completion comes from actual submissions and all required sections, not the last page visited.
  const chapterDone = Boolean(journey?.current.category === 'chapter_check' && activeSection &&
    (!activeActivities.length || bookActivityProgress?.bySection.get(activeSection.id)?.submitted === activeActivities.length));
  const journeyBookDone = Boolean(journey && bookActivityProgress && bookActivityProgress.total > 0 &&
    bookActivityProgress.submitted === bookActivityProgress.total &&
    orderedSections.filter(section => section.category !== 'vocabulary' || (bookActivityProgress.bySection.get(section.id)?.total ?? 0) > 0)
      .every(section => {
        const sub = submissionBySecId.get(section.id);
        return section.is_unlocked && !retryingSections[section.id] &&
          isReadingSubmissionCompletedByStudent(sub) &&
          !isSubmissionRedoPendingForStudent(sub);
      }));
  const cheerForCurrentSection = Boolean(isSubmittedView && cheerSection &&
    cheerSection.book === activeBookId && cheerSection.section === activeSectionId);
  const openJourneyNext = (id: string) => {
    if (reviewPath?.next?.id !== id || !reviewPath.next.is_unlocked) return;
    openReadingSection(id);
  };
  useEffect(() => {
    if (!sectionDestination || sectionDestination.section !== activeSectionId) return;
    const frame = window.requestAnimationFrame(() => {
      const reference = readingRootRef.current?.querySelector<HTMLElement>('[data-reading-reference]');
      if (reference) {
        reference.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
        reference.scrollIntoView({ block: 'start', behavior: 'instant' });
        return;
      }
      const story = storyContainerRef.current;
      const scrollers = sectionContentRef.current?.querySelectorAll<HTMLElement>(
        '[data-edition], .editorial-reading-prose, [data-reader-pane], [data-paper-exercise-scroll]'
      );
      scrollers?.forEach(element => { element.scrollTop = 0; });
      const visible = (node: HTMLElement) => node.getClientRects().length > 0;
      const heading = Array.from(story?.querySelectorAll<HTMLElement>('h1, h2') ?? []).find(visible) ??
        Array.from(sectionContentRef.current?.querySelectorAll<HTMLElement>('h2, h3') ?? []).find(visible);
      const target = heading ?? sectionContentRef.current;
      if (target) {
        target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
        if (window.matchMedia('(max-width: 1023px)').matches) {
          window.scrollTo({ top: 0, behavior: 'instant' });
        } else {
          // Start the chapter at its question map when it has one, so clicking
          // the book contents doesn't scroll the newly consistent map away.
          const start = sectionContentRef.current?.querySelector<HTMLElement>(':scope > .reading-exercise-bar') ?? target;
          start.scrollIntoView({ block: 'start', behavior: 'instant' });
        }
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeSectionId, sectionDestination]);

  const openFromShelf = (id: string, intent: ShelfOpenIntent = 'continue') => {
    shelfReturn.current = { id, top: window.scrollY };
    pendingShelfIntentRef.current = { bookId: id, intent };
    setActiveBookId(id);
  };

  useEffect(() => {
    if (activeBookId || loadingBooks || !shelfReturn.current) return;
    const { id, top } = shelfReturn.current;
    const frame = requestAnimationFrame(() => {
      const book = document.querySelector<HTMLElement>(`[data-shelf-book="${CSS.escape(id)}"]`);
      const opener = book instanceof HTMLButtonElement ? book : book?.querySelector('button');
      opener?.focus({ preventScroll: true });
      window.scrollTo({ top, behavior: 'instant' });
      shelfReturn.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [activeBookId, loadingBooks]);

  // ==========================================================================
  // VIEW 1: BOOKSHELF LIST
  // ==========================================================================
  if (preview && referencePage && onExitBook) {
    return <ReferencePreview reference={referencePage} book={preview.detail.book.title} onBack={onExitBook} />;
  }
  if (!activeBookId) {
    if (!student) return null;
    return <StudentReadingShelf {...{
      loadingBooks, shelf, books, shelfQuery, shelfFilter, shelfLevelFilter, student,
      feedbackNotifications, openFromShelf, setShelfAnalyticsOpen, setShelfQuery, setShelfFilter,
      setShelfLevelFilter, shelfAnalyticsOpen, onOpenProgress, onOpenSpeedReading }} />;
  }

  // ==========================================================================
  // VIEW 2: INSIDE BOOK (2-COLUMN SIDEBAR + SECTION WORKSPACE)
  // ==========================================================================
  if (loadingDetail || !bookDetail) {
    return (
      <div className="bg-white border border-fc-divider rounded-2xl p-10 text-center text-sm text-fc-muted">
        {initialBookId ? 'Đang tải nội dung...' : 'Đang tải nội dung sách...'}
      </div>
    );
  }

  const goBack = () => {
    if (preview) return onExitBook?.();
    if (isWorksheet && onWorksheetExit) {
      onWorksheetExit();
      return;
    }
    setActiveBookId(null);
    onExitBook?.();
  };
  const completedCount = Array.from(submissionBySecId.values()).filter(isReadingSubmissionCompletedByStudent).length;
  const totalSectionsCount = bookDetail.sections.length;
  const progressPercent =
    totalSectionsCount > 0 ? Math.round((completedCount / totalSectionsCount) * 100) : 0;

  const lookupSelection = (selectedText: string, contextSentence: string) => {
    if (!activeSection) return;
    const cleanTerm =
      normalizeLookupTerm(selectedText) || selectedText.trim();
    const fallbackSentence =
      contextSentence?.trim() ||
      extractSentenceContextAroundSelection(
        worksheetPassage ?? activeSection.content_markdown ?? '',
        cleanTerm
      );
    const sourceLabel = `${bookDetail.book.title} • ${activeSection.title}`;
    triggerSelToast(`Đang tra nhanh "${cleanTerm}"...`);
    void lookupEnglishWordDefinition(cleanTerm).then((looked) => {
      setStudentProposeDraft({
        word: looked.word || cleanTerm,
        part_of_speech: looked.partOfSpeech || undefined,
        ipa: looked.phonetic || undefined,
        meaning: looked.definitionEn || '',
        example_sentence:
          fallbackSentence || looked.exampleSentence || cleanTerm,
        source_label: sourceLabel,
      });
    });
  };

  const scrollTocStrip = (dir: 'left' | 'right') => {
    const el = tocStripRef.current;
    if (!el) return;
    el.scrollBy({
      left: dir === 'left' ? -280 : 280,
      behavior: 'smooth',
    });
  };

  return (
    <div
      ref={readingRootRef}
      data-book-preview={preview ? true : undefined}
      data-fullscreen={isReadingFullscreen && !isWorksheet ? 'true' : undefined}
      className={isWorksheet ? 'space-y-4' : 'reading-edition reading-edition--with-rail space-y-3'}
    >
      {!referencePage && !isWorksheet && onNavigateTab && (
        <aside className="reading-siderail" aria-label="Điều hướng nhanh">
          <button
            type="button"
            className="reading-siderail-brand"
            aria-label="Về trang Hôm nay"
            onClick={() => onNavigateTab('assignments')}
          >
            <img src="/icons/fluency-wordmark.webp?v=20261218" width={40} height={29} alt="" />
          </button>
          <nav className="reading-siderail-nav" aria-label="Các mục học tập">
            <button
              type="button"
              title="Hôm nay"
              aria-label="Hôm nay"
              onClick={() => onNavigateTab('assignments')}
              className="reading-siderail-btn"
            >
              <Home className="size-[19px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              title="Đọc mở rộng"
              aria-label="Đọc mở rộng"
              aria-current="page"
              onClick={goBack}
              className="reading-siderail-btn is-active"
            >
              <BookOpen className="size-[19px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              title="Writing"
              aria-label="Writing"
              onClick={() => onNavigateTab('writing')}
              className="reading-siderail-btn"
            >
              <PenTool className="size-[19px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              title="Từ vựng"
              aria-label="Từ vựng"
              onClick={() => onNavigateTab('srs')}
              className="reading-siderail-btn"
            >
              <Layers className="size-[19px]" aria-hidden="true" />
            </button>
          </nav>
          {onOpenSettings && (
            <button
              type="button"
              title="Cài đặt hiển thị"
              aria-label="Cài đặt hiển thị"
              onClick={onOpenSettings}
              className="reading-siderail-avatar"
            >
              {studentInitials || student?.name.trim().slice(0, 2).toUpperCase() || 'HS'}
            </button>
          )}
        </aside>
      )}
      {isWorksheet && (
        <>
          {/* #415 Dynamic Breadcrumb */}
          <FcBreadcrumb
            homeLabel={isWorksheet ? 'Bài tập của em' : 'Tủ sách Đọc mở rộng'}
            onHomeClick={goBack}
            items={[
              {
                id: 'shelf',
                label: isWorksheet ? 'Phiếu bài tập' : 'Đọc mở rộng',
                onClick: goBack,
              },
              {
                id: `book-${bookDetail.book.id}`,
                label: bookDetail.book.title,
                onClick: activeSection
                  ? () => {
                      const firstOrdered = [...bookDetail.sections].sort(
                        (a, b) => a.sort_order - b.sort_order
                      )[0];
                      setActiveSectionId(firstOrdered?.id ?? null);
                    }
                  : undefined,
              },
              ...(activeSection
                ? [
                    {
                      id: `cat-${activeSection.category}`,
                      label: isWorksheet ? 'Bài tập' : READING_CATEGORY_LABELS[activeSection.category],
                    },
                    {
                      id: `sec-${activeSection.id}`,
                      label: activeSection.title,
                      current: true,
                    },
                  ]
                : []),
            ]}
          />

          {/* Book Top Bar */}
          <div data-book-header className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={goBack}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--fc-ui-workspace)] hover:bg-fc-divider text-xs font-bold text-fc-text shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{isWorksheet ? 'Bài tập của em' : 'Tủ sách'}</span>
              </button>
              <div className="min-w-0">
                <div
                  className="text-sm sm:text-base font-semibold text-fc-text truncate"
                  style={!isWorksheet ? { fontFamily: 'var(--fc-font-display)' } : undefined}
                >
                  {bookDetail.book.title}
                </div>
                <div className="text-xs text-[var(--fc-ui-muted)]">
                  Hoàn thành <b>{completedCount}</b>/{totalSectionsCount} mục
                  {lastAutoSavedAt ? (retrying ? ' • Đã lưu trên máy lúc ' : ' • Tự động lưu nháp lúc ') + lastAutoSavedAt : ''}
                </div>
              </div>
            </div>

          </div>
        </>
      )}
      {/* Top Horizontal Progress & Section Navigation Strip */}
      <StudentReadingHeader chapterChecks={chapterChecks} {...{
          bookActivityProgress, isWorksheet, progressPercent, completedCount, totalSectionsCount,
          scrollTocStrip, tocStripRef, orderedSections, submissionBySecId, activeSectionId,
          bookDetail, feedbackNotifications, setActiveSectionId, openReadingSection,
          activeSectionPillRef, referencePage, activeSection, reviewFont, changeReviewFont, goBack,
          isSubmittedView, submitting, handleSubmitSection, nextReadable, lookupSelection, selToast,
          bookMenuRef, setBookTocOpen, bookTocId, draftSaveStateBySec, canJump: canJump && !chapterIntro, splitLayoutChoice,
          handleSaveDraftManual, lastAutoSavedAt, retrying, preview, toolsTrigger, mobileToolsOpen,
          setMobileToolsOpen, setPaperTools, activeActivities, previewKeys, setMobilePane,
          setInsightsModalTab, bookAvgWpm, bookVaultCount, setStudentProposeDraft, bookTocOpen,
          openBookProgress, isReadingFullscreen, toggleReadingFullscreen }} />

      {/* Main Workspace: Split-Screen Left (Story + Images) / Right (Exercises) */}
      <section className="space-y-4" ref={sectionContentRef}>
        {activeSection && !referencePage ? (
          (() => {
            if (!activeSection.is_unlocked && !preview && (scope || linkedSource)) {
              return <p role="status">Chương này chưa được mở.</p>;
            }
            const practicing = scope && !chapterIntro && !previewKeys;
            const hasStoryPanel = practicing ? scope.allowReread &&
              scope.sources.some(c => c.is_unlocked && c.content_markdown?.trim()) :
              Boolean(activeSection.content_markdown?.trim()) ||
              Boolean(worksheetPassage) ||
              (!isWorksheet && (activeSection.word_count ?? 0) > 0);
            const hasActivities = activeActivities.length > 0;
            const artwork = chapterIllustration(bookDetail.book, activeSection);
            const writing = activeActivities.find(a => a.activity_type === 'writing_project');
            const model = writing && !hasStoryPanel && !isWorksheet
              ? (writing.payload as WritingProjectPayload).model_profile : undefined;
            const intro = !isWorksheet && !hasStoryPanel && activeSection.category === 'pre_reading'
              ? bookDetail.book.description?.trim() : undefined;
            const reference = model?.text?.trim() || intro;
            const sectionState = resolveReadingSectionState({
              hasStoryPanel: hasStoryPanel || Boolean(reference),
              hasActivities,
              submissionStatus: activeSub?.status ?? null,
              gradingStatus: activeSub?.grading_status ?? null,
              isRetrying: Boolean(activeSectionId && retryingSections[activeSectionId]),
              isRedoPendingByTeacher: isActiveRedoPending,
              isRedoResubmitted: isActiveRedoResubmitted,
              hasAnyRemediation: multiSelectRemediationInfo.hasAnyRemediation,
              allRemediationCompleted: multiSelectRemediationInfo.allRemediationCompleted,
              hasManualActivity: activeActivities.some((a) =>
                isManualReadingGradingMode(a.grading_mode)
              ),
            });
            const isSplitLayout = !chapterIntro && sectionState.isSplitLayout;
            const storyOnly = !practicing && hasStoryPanel && splitLayoutChoice === 'story_full';

            const { isFeedbackPublished, redoBannerNode, teacherFeedbackNode } = buildReadingReview({ isSubmittedView, isActiveRedoPending, navigationRows, activeSection, submittingRedo,
              handleSubmitRedoRewrites, feedbackNotifications, activeSub, feedbackBoxRef,
              highlightFeedbackRing, teacherFeedbackOpen, setTeacherFeedbackOpen, student,
              onFeedbackReceiptUpdated, onNotify });
            const { exerciseSections, characterSections } = buildReadingExercises({ bookDetail, activeActivities, visibleActivities, isSubmittedView, sentenceStories, conversations,
              readingContexts, questionPairs, previewKeys, currentSectionAnswers,
              beforeReadingEnabled, reference, canJump, navigationGroups,
              expandedActivityExplanations, showAllExplanations, selectedRow, setNavSelection,
              activeSection, stepByQuestion, reviewFont, selectNavigationRow, isWorksheet,
              isActiveRedoPending, evidenceMarksBySec, model, writing, handleActivityAnswerChange,
              pageQuestions, pageStart, ...access, saveSectionAnswers, flowFor, student,
              isFeedbackPublished, activeSub, savingRemediationActId, pickedEvidenceSignal,
              setActiveEvidenceTarget, activeEvidenceTarget, retryRequest, setRetryRequest,
              hasStoryPanel, handleJumpToEvidence, activeSectionPlainPassage, worksheetPassage,
              setStudentProposeDraft, handleSaveMultiSelectRemediation, redoDrafts, setRedoDrafts,
              onNotify, setExpandedActivityExplanations });
            const practiceHeading = !isWorksheet ? <PracticeHeading section={activeSection}
                  title={scope ? 'Bài tập · ' + scope.label : activeSection.category === 'chapter_check' && isSplitLayout ? 'Bài tập đọc hiểu' : activeSection.title}
                  review={isSubmittedView} rows={navigationRows}
                  breakdown={reviewBreakdown}
                  points={reviewPoints}
                  manual={!canJump && isSubmittedView && activeSub?.grading_status === 'pending_review'} /> : undefined;
            const mapSaveState = activeSectionId ? draftSaveStateBySec[activeSectionId] ?? 'idle' : 'idle';
            const mapSaveNode = !isWorksheet ? (
              !isSubmittedView && mapSaveState === 'error' ? (
                <button
                  type="button"
                  data-testid="reading-save-retry"
                  data-save-state="error"
                  onClick={() => void handleSaveDraftManual()}
                  className="book-status book-status--error"
                  aria-live="assertive"
                >
                  <AlertCircle size={15} aria-hidden="true" />
                  <span>Chưa lưu · Thử lại</span>
                </button>
              ) : (
                <div className="book-status" role="status" data-save-state={mapSaveState}>
                  {(lastAutoSavedAt || isSubmittedView) && mapSaveState !== 'saving' && <CloudCheck size={16} aria-hidden />}
                  <span>
                    {isSubmittedView
                      ? 'Đã nộp'
                      : mapSaveState === 'saving'
                        ? 'Đang lưu...'
                        : lastAutoSavedAt
                          ? (retrying ? 'Lưu trên máy · ' : 'Đã lưu · ') + lastAutoSavedAt
                          : ''}
                  </span>
                </div>
              )
            ) : null;
            const exerciseBar = canJump && !storyOnly && !chapterIntro && (
              <header key={activeSection.id} className="reading-exercise-bar" data-testid="reading-exercise-bar">
                {practiceHeading}
                <ReadingQuestionNavigator
                  groups={navigationGroups}
                  current={selectedRow}
                  onSelect={selectNavigationRow}
                  reviewMode={isSubmittedView}
                  points={reviewPoints}
                />
                {mapSaveNode}
                {hasStoryPanel && !practicing && !beforeReadingEnabled && <span className="reading-nav-position">
                  Vị trí đọc {readingPosition?.section === activeSection.id ? readingPosition.value : 0}%
                </span>}
              </header>
            );

            const readingProgressCardNode = (
              <FcReadingProgressCard
                title={!isWorksheet || isSplitLayout ? 'Bài tập đọc hiểu' : activeSection.title}
                presentation={!isWorksheet ? 'paper' : undefined}
                paperHeading={canJump ? false : practiceHeading}
                badge={
                  isSplitLayout
                    ? `${exerciseCount} hoạt động`
                    : isWorksheet ? 'Phiếu bài tập' : READING_CATEGORY_LABELS[activeSection.category]
                }
                subtitle={
                  !isWorksheet ? undefined : isSubmittedView
                    ? 'Bôi đen cụm từ tiếng Anh bất kỳ để tô sáng hoặc đề xuất thêm vào thẻ Flashcard SRS.'
                    : <ExerciseInstruction key={activeSection.id}
                        en={isSplitLayout ? 'Read the passage and complete the exercises.'
                          : 'Work through each activity, then submit your answers at the bottom of the page.'}
                        vi={isSplitLayout ? 'Đọc văn bản và hoàn thành các bài tập.'
                          : 'Cuộn đọc kỹ từng hoạt động và hoàn thành bài nộp ở phía dưới.'} />
                }
                completionMessage={isWorksheet ? 'Em đã xem hết phần này.' : 'Em đã xem trọn vẹn toàn bộ mục đọc này!'}
                maxHeightClass={
                  isSplitLayout ? 'max-h-[65vh] lg:max-h-[calc(100vh-16rem)]' : 'max-h-[72vh]'
                }
                navigationRoot={canJump ? navWorkspace : undefined}
                hideSectionTabs={canJump}
                footerExtra={!hasActivities && pageQuestions ? (
                  <div className="book-page-controls">
                    {pageStart > 0 ? <button type="button" onClick={() => selectNavigationRow(navigationRows[pageStart - 3])}>
                      <ChevronLeft aria-hidden size={18} /> Câu {pageStart - 2}–{pageStart}
                    </button> : isSplitLayout && <button type="button" onClick={() => setMobilePane('story')}>
                      <BookOpen aria-hidden size={18} /> Xem bài đọc
                    </button>}
                    {navigationRows.length > pageStart + 3 && (
                      <button type="button" onClick={() => selectNavigationRow(navigationRows[pageStart + 3])}>
                        Câu {pageStart + 4}–{Math.min(pageStart + 6, navigationRows.length)} <ChevronRight aria-hidden size={18} />
                      </button>
                    )}
                  </div>
                ) : null}
                headerExtra={(() => {
                  if (isSubmittedView && !isWorksheet) {
                    return null;
                  }
                  const secKey = activeSection.id;
                  const qLabels = evidenceQuestionLabels;
                  const activeQLabel = evidenceQuestionLabel;
                  const chooseEvidenceQuestion = (label: string) =>
                    setActiveEvidenceQuestionBySec(prev => ({ ...prev, [secKey]: label }));
                  const curMarks = evidenceMarksBySec[secKey] ?? [];
                  const hasReadableStoryText = isWorksheet
                    ? Boolean(activeSectionPlainPassage?.trim())
                    : countWordsInText(activeSectionPlainPassage ?? '') >= 15;
                  if ((!hasStoryPanel || !hasReadableStoryText || qLabels.length === 0) && curMarks.length === 0) {
                    return null;
                  }

                  const evidenceControls = (
                    <div className="w-full space-y-2 pt-1">
                      {hasStoryPanel && hasReadableStoryText && qLabels.length > 0 ? (
                        isWorksheet ? (
                          <label className="inline-flex flex-wrap items-center gap-2 text-xs font-bold text-fc-muted">
                            Tô sáng cho:
                            <select
                              aria-label="Câu hỏi để tô sáng"
                              className="min-h-11 max-w-full rounded-lg border border-fc-control bg-white px-2 py-1.5 text-sm font-bold text-fc-text"
                              value={activeQLabel}
                              onChange={(e) => chooseEvidenceQuestion(e.target.value)}
                            >
                              {qLabels.map(label => <option key={label} value={label}>{label}</option>)}
                            </select>
                          </label>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-fc-muted shrink-0">
                              Tô sáng cho:
                            </span>
                            {qLabels.slice(0, 12).map((lbl) => {
                              const selected = activeQLabel === lbl;
                              const st = getEvidenceColorClasses(lbl);
                              return (
                                <button
                                  key={lbl}
                                  type="button"
                                  onClick={() => chooseEvidenceQuestion(lbl)}
                                  className={`px-2 py-0.5 rounded-full text-xs font-bold border transition-all ${
                                    selected
                                      ? `${st.badgeClass} border-transparent shadow-2xs ring-2 ring-offset-1 ring-fc-selected-border`
                                      : `${st.chipClass} opacity-80 hover:opacity-100`
                                  }`}
                                  title={`Bôi đen văn bản bên trái sẽ tự gắn nhãn ${lbl}`}
                                >
                                  {lbl}
                                </button>
                              );
                            })}
                          </div>
                        )
                      ) : null}

                      {curMarks.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {curMarks.map((mark) => {
                            const st = getEvidenceColorClasses(
                              mark.questionLabel,
                              mark.color
                            );
                            return (
                              <div
                                key={mark.id}
                                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-xs font-semibold max-w-full ${st.chipClass}`}
                              >
                                {qLabels.length > 0 ? (
                                  <select
                                    value={mark.questionLabel}
                                    onChange={(e) => {
                                      const nextLbl = e.target.value;
                                      setEvidenceMarksBySec((prev) => ({
                                        ...prev,
                                        [secKey]: (prev[secKey] ?? []).map((m) =>
                                          m.id === mark.id
                                            ? { ...m, questionLabel: nextLbl }
                                            : m
                                        ),
                                      }));
                                    }}
                                    aria-label="Đổi câu hỏi của bằng chứng"
                                    className={`px-1.5 py-0.5 rounded text-xs font-extrabold border-0 cursor-pointer ${st.badgeClass}`}
                                  >
                                    {qLabels.map((ql) => (
                                      <option key={ql} value={ql} className="bg-white text-fc-text">
                                        {ql}
                                      </option>
                                    ))}
                                    <option value="Ghi chú chung" className="bg-white text-fc-text">
                                      Chung
                                    </option>
                                  </select>
                                ) : (
                                  <span className={`px-1.5 py-0.5 rounded text-xs font-extrabold ${st.badgeClass}`}>
                                    {mark.questionLabel}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleJumpToEvidence(mark.quote)}
                                  className="truncate max-w-[180px] text-left hover:underline"
                                  title={`Nhấn để nhảy tới câu chứa: "${mark.quote}"`}
                                >
                                  &ldquo;{mark.quote}&rdquo;
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEvidenceMarksBySec((prev) => ({
                                      ...prev,
                                      [secKey]: (prev[secKey] ?? []).filter(
                                        (m) => m.id !== mark.id
                                      ),
                                    }))
                                  }
                                  className="text-fc-muted hover:text-fc-error font-bold px-0.5"
                                  aria-label="Xóa bằng chứng"
                                >
                                  ×
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                  return isWorksheet ? evidenceControls : (
                    <ReadingPaperDisclosure label="Tô sáng" className="edition-evidence">
                      {evidenceControls}
                    </ReadingPaperDisclosure>
                  );
                })()}
                sections={exerciseSections}
              />
            );

            const { actionFooterNode, continuation } = buildReadingActions({ selectedRow, navigationRows, reviewConfirmedBySection, activeSection, isWorksheet, isSubmittedView,
              activeActivities, sentenceStories, conversations, reviewPath, openJourneyNext, goBack,
              openBookProgress, previewKeys, hasActivities, canJump, blanks, missingCorrection,
              nextReadable, openReadingSection, submitting, handleSubmitSection, selectNavigationRow,
              preview, savingDraft, handleSaveDraftManual, goToCorrection, navWorkspace,
              setReviewConfirmedBySection, isActiveRedoPending, showAnswers, setMobilePane,
              setRetryRequest, nextUnlockedSection, setActiveSectionId, onExitBook, setNavSelection,
              multiSelectRemediationInfo, activeBookId, readReadingDraftBackup, retryDraftId,
              setDraftAnswersBySec, acknowledgeDraft, setRetryingSections, onNotify, submittingRedo,
              handleSubmitRedoRewrites });
            const { sectionControlsNode, storyPanelNode: originalStory } = buildReadingPanels({ isWorksheet, isSubmittedView, activeSection, activeSub, showAnswers, isActiveRedoResubmitted,
              activeActivities, isActiveRedoPending, showAllExplanations, setShowAllExplanations,
              setExpandedActivityExplanations, reviewFont, changeReviewFont, setStudentProposeDraft,
              bookDetail, ...access, vocabHintOpen, setVocabHintOpen, dismissVocabHint, hasStoryPanel,
              storyContainerRef, vocabCards, worksheetPassage, artwork, hideIllustrations,
              toggleHideIllustrations, paperTools, mobileOutlet, setMobileToolsOpen, setMobilePane,
              characterSections, activeSectionId, evidenceMarksBySec, isSplitLayout,
              splitLayoutChoice, handleChangeSplitLayoutChoice, timedReadingBySec,
              activeEvidenceTarget, highlightedEvidence, liveStoryTimerRef, setTimedReadingBySec,
              activeBookId, retrying, submitting, saveSeqRef, currentSectionAnswers,
              sectionElapsedRef, setBookDetail, onNotify });
            const mark = (advance?: string) => {
              if (!hasActivities) {
                void handleSubmitSection({ advanceToSectionId: advance });
              } else if (!chapterChecks?.read.has(activeSection.id)) {
                saveSectionAnswers(markChapterRead(currentSectionAnswers, activeSection.id), true);
              }
            };
            const switchView = (practice: boolean) => {
              if (practice && !isSubmittedView && scope?.missing.some(s => s.id === activeSection.id)) mark();
              setChapterView({ id: activeSection.id, practice });
              setMobilePane(practice ? 'exercises' : 'story');
              setSplitLayoutChoice('balanced');
              setSectionDestination({ section: activeSection.id });
            };
            const storyPanelNode = practicing ? hasStoryPanel && <ChapterSources key={activeSection.id}
              check={scope} bookTitle={bookDetail.book.title} back={!retrying ? () => switchView(false) : undefined} />
              : originalStory;
            if (beforeReadingEnabled) {
              const activity = visibleActivities[beforeIndex];
              const passage = activity ? getBeforeReadingPassage(activity) : undefined;
              return <>
                {activity && exerciseBar}
                <div data-book-section ref={navWorkspace}>
                {redoBannerNode}
                {teacherFeedbackNode}
                <BeforeReadingWorkspace key={activeSection.id} title={activeSection.title}
                  position={beforeIndex} review={isSubmittedView}
                  pane={mobilePane} onPaneChange={setMobilePane}
                  onSelect={index => setBeforeStep({ section: activeSection.id, stepId: visibleActivities[index]?.id ?? '__review__' })}
                  steps={visibleActivities.map((act, index) => ({
                    id: act.id, title: exerciseSections[index].label,
                    answered: conversations.has(act.id) || questionPairs.has(act.id) || sentenceStories.has(act.id)
                      ? Boolean(navigationGroups.find(group => group.id === act.id)?.rows.every(row => row.answered))
                      : hasActivityResponse(act, currentSectionAnswers[act.id]),
                  }))}
                  passage={passage ? <>
                    <h3>{passage.title || 'Đoạn đọc'}</h3>
                    {renderRichTextWithInlineImages(passage.text, 'before-reading-passage-body')}
                  </> : undefined}
                  question={exerciseSections[beforeIndex]?.content}
                  footer={actionFooterNode}
                />
                </div>
              </>;
            }

            return (
              <>
                {journey && <div data-book-section><ReadingJourney journey={journey}
                  hasActivities={hasActivities} chapterDone={chapterDone} bookDone={journeyBookDone}
                  cheer={cheerForCurrentSection} onNext={openJourneyNext} onContents={openBookProgress} /></div>}
                {!journey && cheerForCurrentSection && (isWorksheet || !hasActivities) && <MascotSuccessCheer />}
                {exerciseBar}
                {isWorksheet && sectionControlsNode}

                {!hasStoryPanel && !isSplitLayout && artwork && <img className="book-illustration book-illustration-single" src={artwork} alt="" width={1920} height={640} />}
                {!isWorksheet && isSplitLayout && !storyOnly && (
                  <ReadingPaperSwitch
                    pane={mobilePane}
                    onChange={setMobilePane}
                    labels={isSubmittedView ? ['Bằng chứng', 'Lời giải'] : [practicing ? 'Đọc truyện' : 'Đọc bài', 'Câu hỏi']}
                  />
                )}
                {/* #058 Reading Progress Card + MinerU Story Reader + #220 Selection Highlighter Tooltip */}
                <FcSelectionTooltip
                  enabled={isSubmittedView || Boolean(worksheetPassage || activeSection.content_markdown?.trim())}
                  toastMessage={selToast}
                  actions={
                    [
                      ...(activeEvidenceTarget
                        ? [
                            {
                              id: 'fill-remediation-evidence',
                              label: 'Điền vào ô Bằng chứng',
                              icon: Highlighter,
                              accentHex: 'var(--fc-study-primary)',
                              onSelect: (ctx) => {
                                setPickedEvidenceSignal({
                                  activityId: activeEvidenceTarget.activityId,
                                  itemId: activeEvidenceTarget.itemId,
                                  text: ctx.selectedText,
                                  nonce: Date.now(),
                                });
                                triggerSelToast('Đã điền trích dẫn vào ô Bằng chứng!');
                              },
                            } as FcSelectionAction,
                          ]
                        : []),
                      {
                        id: 'speak-selection',
                        label: 'Đọc to',
                        icon: Volume2,
                        accentHex: 'var(--fc-study-success-ink)',
                        onSelect: (ctx) => {
                          const spoken =
                            normalizeLookupTerm(ctx.selectedText) || ctx.selectedText.trim();
                          if (spoken) {
                            void speakEnglishWord(spoken);
                            triggerSelToast(`Đang phát âm "${spoken}"...`);
                          }
                        },
                      },
                      {
                        id: 'highlight',
                        label: evidenceQuestionLabels.length > 0
                            ? `Tô sáng (${evidenceQuestionLabel})`
                            : 'Tô sáng bằng chứng',
                        icon: Highlighter,
                        accentHex: 'var(--fc-study-pending)',
                        onSelect: (ctx) => {
                          if (!activeSectionId) return;
                          const chosenLabel = evidenceQuestionLabel;
                          const cleanQuote = ctx.selectedText.trim();
                          if (!cleanQuote) return;
                          setEvidenceMarksBySec((prev) => {
                            const existing = prev[activeSectionId] ?? [];
                            const dup = existing.find(
                              (m) => m.quote.toLowerCase() === cleanQuote.toLowerCase()
                            );
                            const nextList = dup
                              ? existing.map((m) =>
                                  m.id === dup.id
                                    ? { ...m, questionLabel: chosenLabel }
                                    : m
                                )
                              : [
                                  ...existing,
                                  {
                                    id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                    quote: cleanQuote,
                                    questionLabel: chosenLabel,
                                  },
                                ];
                            return {
                              ...prev,
                              [activeSectionId]: nextList,
                            };
                          });
                          triggerSelToast(`Đã tô sáng bằng chứng cho ${chosenLabel}!`);
                        },
                      },
                      {
                        id: 'propose-srs',
                        label: 'Tra & Lưu SRS',
                        icon: BookOpen,
                        accentHex: 'var(--fc-study-primary)',
                        onSelect: (ctx) => {
                          lookupSelection(ctx.selectedText, ctx.contextSentence);
                        },
                      },
                      {
                        id: 'copy',
                        label: 'Copy',
                        icon: Copy,
                        onSelect: (ctx) => {
                          void navigator.clipboard?.writeText(ctx.selectedText);
                          triggerSelToast('Đã sao chép đoạn chữ!');
                        },
                      },
                    ] as FcSelectionAction[]
                  }
                >
                  {chapterIntro && chapterChecks ? (
                    <div className="max-w-5xl mx-auto space-y-4 edition-single">
                      {originalStory}
                      {teacherFeedbackNode}
                      <ChapterGuide section={activeSection} plan={chapterChecks} busy={submitting}
                        next={orderedSections[orderedSections.findIndex(s => s.id === activeSection.id) + 1]}
                        open={openReadingSection} mark={mark} start={() => switchView(true)} readOnly={!hasActivities} />
                    </div>
                  ) : isSplitLayout ? (
                    <div
                      ref={spreadGridRef}
                      key={activeSection.id}
                      data-reader-panes={(!isWorksheet && !storyOnly) || undefined}
                      data-mobile-pane={!isWorksheet && !storyOnly ? mobilePane : undefined}
                      data-wide={!isWorksheet && splitLayoutChoice === 'story_wide' || undefined}
                      data-testid={storyOnly ? undefined : 'reading-split-workspace'}
                      style={
                        !isWorksheet && !storyOnly
                          ? ({
                              '--reading-split-left': `${splitRatioPct}%`,
                              '--reading-split-top': `${tabletSplitTopPct}%`,
                            } as React.CSSProperties)
                          : undefined
                      }
                      className={!isWorksheet ? (storyOnly ? 'edition-single space-y-4' : 'edition-spread') : storyOnly ? 'max-w-5xl mx-auto space-y-4' : 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start'}
                    >
                      <div
                        onScrollCapture={canJump ? event => {
                          const element = event.target;
                          if (!(element instanceof HTMLElement) ||
                              !element.matches('[data-edition], .editorial-reading-prose')) return;
                          const range = element.scrollHeight - element.clientHeight;
                          if (range <= 0) return;
                          const value = Math.max(0, Math.min(100, Math.round(100 * element.scrollTop / range)));
                          setReadingPosition(prev => prev?.section === activeSection.id && prev.value === value
                            ? prev : { section: activeSection.id, value });
                        } : undefined}
                        data-reader-pane={isWorksheet ? undefined : "story"}
                        tabIndex={isWorksheet ? undefined : -1}
                        className={
                          storyOnly ? 'min-w-0' : splitLayoutChoice === 'story_wide'
                            ? 'lg:col-span-7 xl:col-span-8 lg:sticky lg:top-[5.25rem] min-w-0'
                            : 'lg:col-span-6 lg:sticky lg:top-[5.25rem] min-w-0'
                        }
                      >
                        {storyPanelNode}
                        {reference && <ReadingReference section={activeSection}
                          title={model?.title.replace(/^Model Profile:\s*/i, '') || bookDetail.book.title} text={reference} art={artwork} hideArt={hideIllustrations} model={!!model} />}
                        {!isWorksheet && !storyOnly && <button type="button" className="book-to-questions"
                          onClick={() => {
                            setMobilePane('exercises');
                            requestAnimationFrame(() => navWorkspace.current?.closest<HTMLElement>('[data-reader-pane]')?.focus());
                          }}>{isSubmittedView ? 'Xem lời giải' : 'Làm bài tập'} <ArrowRight size={18} aria-hidden /></button>}
                        {!storyOnly && continuation && (
                          <div className="book-story-continue">{continuation}</div>
                        )}
                      </div>
                      {!isWorksheet && !storyOnly && (
                        <div
                          role="separator"
                          aria-orientation="vertical"
                          aria-label="Kéo để thay đổi tỷ lệ cột bài đọc và bài tập"
                          aria-valuemin={36}
                          aria-valuemax={68}
                          aria-valuenow={splitRatioPct}
                          tabIndex={0}
                          data-testid="reading-split-resizer"
                          title="Kéo để đổi tỷ lệ hai cột (nhấp đúp đặt lại 54/46)"
                          onPointerDown={handleSplitPointerDown}
                          onPointerMove={handleSplitPointerMove}
                          onPointerUp={handleSplitPointerUp}
                          onPointerCancel={handleSplitPointerUp}
                          onDoubleClick={() => updateSplitRatioPct(54)}
                          onKeyDown={(e) => {
                            if (e.key === 'ArrowLeft') {
                              e.preventDefault();
                              updateSplitRatioPct(splitRatioPct - 4);
                            } else if (e.key === 'ArrowRight') {
                              e.preventDefault();
                              updateSplitRatioPct(splitRatioPct + 4);
                            } else if (e.key === 'Home') {
                              e.preventDefault();
                              updateSplitRatioPct(54);
                            }
                          }}
                          className="reading-split-resizer hidden md:flex"
                        >
                          <span aria-hidden="true" />
                        </div>
                      )}
                      {storyOnly && (
                        <>
                          {teacherFeedbackNode}
                          {continuation}
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => setSplitLayoutChoice('balanced')}
                              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-fc-primary hover:bg-fc-hover text-white text-sm font-extrabold shadow-xs"
                            >
                              <span>{isSubmittedView ? 'Xem lời giải' : 'Làm bài tập chương này'} ({exerciseCount})</span>
                              <ArrowRight className="w-4 h-4" />
                            </button>
                          </div>
                        </>
                      )}
                      <div
                        hidden={storyOnly}
                        data-reader-pane={isWorksheet ? undefined : "exercises"}
                        tabIndex={isWorksheet ? undefined : -1}
                        className={
                          splitLayoutChoice === 'story_wide'
                            ? 'lg:col-span-5 xl:col-span-4 space-y-4 min-w-0'
                            : 'lg:col-span-6 space-y-4 min-w-0'
                        }
                      >
                        {redoBannerNode}
                        {!storyOnly && teacherFeedbackNode}
                        {readingProgressCardNode}
                        {actionFooterNode}
                      </div>
                    </div>
                  ) : hasStoryPanel && !hasActivities ? (
                    <div className="max-w-5xl mx-auto space-y-4 edition-single">
                      {storyPanelNode}
                      {teacherFeedbackNode}
                      {actionFooterNode}
                    </div>
                  ) : (
                    <div className="max-w-4xl mx-auto space-y-4 edition-single">
                      {storyPanelNode}
                      {practicing && !hasStoryPanel && isSubmittedView && <button type="button"
                        className="fc-button min-h-11" onClick={() => switchView(false)}>Về bài đọc</button>}
                      {redoBannerNode}
                      {teacherFeedbackNode}
                      {hasActivities ? readingProgressCardNode : null}
                      {actionFooterNode}
                    </div>
                  )}
                </FcSelectionTooltip>
              </>
            );
          })()
        ) : null}
      </section>

      {!isWorksheet && mobileToolsOpen && (
          <dialog ref={toolsDialog} className="edition-tools-sheet" aria-label="Cỡ chữ và tiện ích đọc"
            onCancel={() => setMobileToolsOpen(false)}
            onClick={event => { if (event.target === event.currentTarget) setMobileToolsOpen(false); }}>
            <div className="edition-toc-sheet-header">
              <strong>Cỡ chữ &amp; Tiện ích</strong>
              <button
                type="button"
                onClick={() => setMobileToolsOpen(false)}
                aria-label="Đóng bảng tiện ích"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-4 p-4 overflow-y-auto overscroll-contain">
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                  Cỡ chữ hiển thị
                </p>
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--fc-ui-workspace)] p-1 border border-[var(--fc-ui-divider)]">
                  {([['sm', 'A- Nhỏ'], ['md', 'Mặc định'], ['lg', 'A+ Lớn']] as const).map(
                    ([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={reviewFont === k}
                        onClick={() => changeReviewFont(k)}
                        className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
                          reviewFont === k
                            ? 'bg-white text-[var(--fc-study-primary)] shadow-xs'
                            : 'text-[var(--fc-ui-muted)]'
                        }`}
                      >
                        {lbl}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div ref={setMobileOutlet} className="reading-quick-tools" />
              {!preview && <button type="button" className="flex min-h-11 items-center gap-2 font-semibold text-fc-primary"
                onClick={() => { setMobileToolsOpen(false); setInsightsModalTab('vault'); }}>
                <BookOpen className="size-4" aria-hidden /> Kho từ sách ({bookVaultCount})
              </button>}
              <button
                type="button"
                onClick={() => {
                  setMobileToolsOpen(false);
                  setStudentProposeDraft({
                    word: '',
                    example_sentence: '',
                    source_label: `${bookDetail.book.title} • ${activeSection?.title ?? 'Reading'}`,
                  });
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-fc-selected-border bg-fc-selected px-4 text-sm font-semibold text-fc-pressed"
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>Lưu từ mới vào Kho chung</span>
              </button>

              {isSubmittedView && activeSub ? (
                <button
                  type="button"
                  onClick={() => {
                    const next = !showAllExplanations;
                    setShowAllExplanations(next);
                    setExpandedActivityExplanations({});
                    setMobileToolsOpen(false);
                  }}
                  className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold ${
                    showAllExplanations
                      ? 'border-fc-selected-border bg-fc-selected text-fc-pressed'
                      : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)]'
                  }`}
                >
                  {showAllExplanations ? (
                    <>
                      <EyeOff className="size-4" aria-hidden="true" />
                      <span>Ẩn tất cả giải thích</span>
                    </>
                  ) : (
                    <>
                      <Eye className="size-4" aria-hidden="true" />
                      <span>Hiện tất cả giải thích</span>
                    </>
                  )}
                </button>
              ) : null}
            </div>
          </dialog>
      )}

      {student && insightsModalTab ? (
        <Suspense fallback={null}>
          <ReadingBookInsightsModal
            open={Boolean(insightsModalTab)}
            onClose={() => setInsightsModalTab(null)}
            initialTab={insightsModalTab}
            bookTitle={bookDetail.book.title}
            sections={bookDetail.sections}
            submissions={bookDetail.submissions}
            currentSectionId={activeSectionId}
            studentVocabCards={vocabCards}
            studentName={student.name}
            onSaveWordToFlashcards={(draft) => {
              setStudentProposeDraft({
                word: draft.word,
                meaning: draft.meaning,
                example_sentence: draft.exampleSentence,
                source_label: draft.sourceLabel,
              });
            }}
            onBulkSaveWordsToFlashcards={async (entries) => {
              let failedCount = 0;
              let savedCount = 0;
              let skippedCount = 0;
              for (const entry of entries) {
                try {
                  const res = await dataService.studentAddSharedVocabWord({
                    pin,
                    studentId: student.id,
                    word: entry.word,
                    partOfSpeech: '',
                    toeicMeaning: entry.meaning,
                    commonTrapMeaning: '',
                    exampleSentence: entry.exampleSentence,
                    sourceLabel: entry.sourceLabel,
                  });
                  onVocabCardSaved?.(res.card);
                  if (res.outcome === 'added_shared') {
                    savedCount += 1;
                  } else {
                    skippedCount += 1;
                  }
                } catch {
                  failedCount += 1;
                }
              }
              onNotify?.(
                [`Đã lưu ${savedCount} từ mới vào SRS`, skippedCount ? `${skippedCount} từ đã có` : '',
                  failedCount ? `${failedCount} từ chưa lưu được. Em hãy thử lại.` : ''].filter(Boolean).join(' · '),
                failedCount ? 'error' : savedCount ? 'success' : 'info'
              );
              return { savedCount, skippedCount };
            }}
          />
        </Suspense>
      ) : null}

      <StudentAddSharedVocabModal
        open={Boolean(studentProposeDraft)}
        draft={studentProposeDraft}
        {...(student ? { pin, studentId: student.id } : { preview: true })}
        defaultSourceLabel={`${bookDetail.book.title} • ${activeSection?.title ?? 'Reading'}`}
        onClose={() => setStudentProposeDraft(null)}
        onSaved={(res) => {
          onVocabCardSaved?.(res.card);
          onNotify?.(
            res.message,
            res.outcome === 'added_shared' ? 'success' : 'info'
          );
        }}
      />
    </div>
  );
};
