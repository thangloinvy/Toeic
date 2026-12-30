import { ReadingChapterLookup } from './ReadingChapterLookup';
import { ExerciseInstruction } from '../shared/ExerciseInstruction';
import { firstMissingCorrection } from '../../utils/trueFalse';
import { useReadingBookPreview, type PreviewSource } from './useReadingBookPreview';
import { ReferencePreview, ReferenceReader } from './ReadingReference';
import { resolveReadingReference } from './readingReferenceModel';
import { buildReadingContexts } from './readingContexts';
import { dialogueExercises, dialogueNavigation, withOpening } from './dialogueExerciseModel';
import { resolveQuestionPairs, linkedActivityPresentation, linkedAnswerValues, updateLinkedAnswer, linkReadingNavigation } from './readingLinkedQuestionAnswers';
import { matchesSearch, normalizeSearchText } from '../../utils/listSearch';
import { MascotSuccessCheer } from '../mascots/MascotSuccessCheer';
import { BookshelfFirefly } from './BookshelfFirefly';
import { chapterIllustration, CheckBeforeSubmit, PracticeHeading, ReadingReference } from './ReadingPractice';
import type { WritingProjectPayload } from '../../types/reading';
import { ReadingContinuation } from './ReadingContinuation';
import { ReadingJourney } from './ReadingJourney';
import { getReadingJourney } from './readingJourneyModel';
import './bookActivityProgress.css';
import { buildBookActivityProgress, describeSectionActivityProgress, hasActivityResponse } from './bookActivityProgress';
import { ReadingActivityResult } from './ReadingResults';
import { ReadingQuestionNavigator } from './ReadingQuestionNavigator';
import {
  attachReadingReviewStatuses,
  buildReadingNavigation,
  computeReadingReviewBreakdown,
  nextNeedsFix,
  readingNavKey,
  type ReadingNavRow,
} from './readingQuestionNavModel';
import { ReadingPaperDisclosure, ReadingPaperMenu, ReadingPaperSwitch, ReadingPaperTitle } from './ReadingPaper';
import { isWorksheetBook, resolveWorksheetPassage } from '../../utils/classWorksheet';
import { isReadingSubmissionCompletedByStudent } from '../../utils/progressStatusHelpers';
import React, { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Clock,
  CloudCheck,
  Copy,
  Eye,
  EyeOff,
  Gauge,
  Headphones,
  HelpCircle,
  Highlighter,
  Home,
  Layers,
  List,
  Lock,
  Maximize2,
  MessageSquareQuote,
  Minimize2,
  PenTool,
  Plus,
  RotateCcw,
  Save,
  Send,
  Volume2,
  X,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import {
  getMultiSelectRemediationAnswerKey,
  getTrueFalseReasonAnswerKey,
  isManualReadingGradingMode,
  MultiSelectRemediationState,
  READING_CATEGORY_LABELS,
  ReadingSectionRecord,
  ReadingStudentActivityAnswer,
  ReadingSubmissionRecord,
  ShortAnswerPayload,
  ShortAnswerStudentResponse,
  StudentFeedbackNotificationRecord,
  StudentReadingBookDetailPayload,
  StudentReadingBookSummary,
  VocabCardRecord,
  WritingProjectStudentResponse,
} from '../../types';
import {
  computeMultiSelectRemediationProgress,
  getMultiSelectRemediationTasks,
  isMultiSelectRemediationState,
} from '../../utils/multiSelectRemediationEngine';
import { normalizeTrueFalseReasonsMap } from '../../utils/listeningTrueFalseTemplate';
import {
  getActivityGeneralNote,
  questionRequiresReadingRedo,
  isSubmissionRedoPendingForStudent,
  isSubmissionRedoResubmitted,
} from '../../utils/readingFeedbackCodec';
import { isReadingFeedbackModule } from '../../types';
import {
  extractReadingFeedbackPreview,
} from '../../services/modules/feedbackReceiptService';
import { FeedbackReadTracker } from '../student/FeedbackReadTracker';
import { QuickAddVocabDraft } from '../vocab/QuickAddVocabModal';
import { StudentAddSharedVocabModal } from '../vocab/StudentAddSharedVocabModal';
import { ReadingActivityRenderer, renderRichTextWithInlineImages } from './ReadingActivityRenderer';
import { useSentenceLinks } from './useSentenceLinks';
import { updateLinkedAnswers } from './sentenceConnectorModel';
import { changeStory, completeSentence, storyChildren, storyNavigation, storyReviewActivities } from './sentenceStoryModel';
import { getBeforeReadingPassage } from './beforeReadingPassage';
import { BeforeReadingWorkspace } from './BeforeReadingWorkspace';
import { ReadingBookCover } from './ReadingBookCover';
import { BookmarkRibbon } from '../ui/BookmarkRibbon';
import { Modal } from '../ui/Modal';
import {
  LiveTimedReadingSnapshot,
  ReadingChapterStoryPanel,
  SplitLayoutChoice,
} from './ReadingChapterStoryPanel';
import { isCharacterOrIntroSection } from '../../utils/readingStoryParser';
import { extractBookGlossaryEntries } from '../../utils/readingAnalyticsAndVault';
import {
  calculateReadingWpm,
  computeAverageReadingWpm,
  stripMarkdownForEvidenceMatching,
} from '../../utils/readingWpmHelper';
import { countWordsInText } from '../../utils/readingEngine';
import {
  loadStudentDisplayPrefs,
  saveStudentDisplayPrefs,
  shouldReduceMotion,
  subscribeStudentDisplayPrefs,
} from '../../utils/studentDisplayPrefs';
import { resolveEffectiveSectionAudio } from '../../utils/readingAudioSegmenter';
import { speakEnglishWord } from '../../utils/vocabStudy';
import { resolveReadingSectionState } from '../../machines';
import {
  extractSentenceContextAroundSelection,
  lookupEnglishWordDefinition,
  normalizeLookupTerm,
} from '../../utils/readingDictionaryLookup';
import {
  extractQuestionLabelsFromActivities,
  getEvidenceColorClasses,
  type LabeledEvidenceMark,
} from '../../utils/evidenceHighlightHelper';

import { lazyWithRetry } from '../../utils/lazyWithRetry';

const ReadingBookInsightsModal = lazyWithRetry(
  () =>
    import('./ReadingBookInsightsModal').then((m) => ({
      default: m.ReadingBookInsightsModal,
    })),
  'ReadingBookInsightsModal',
);
import {
  FcBreadcrumb,
  FcReadingProgressCard,
  FcSelectionAction,
  FcSelectionTooltip,
} from '../ui/patterns';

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

type ShelfOpenIntent = 'continue' | 'review' | 'toc';

const CEFR_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;

function extractBookLevels(raw?: string | null): string[] {
  const clean = String(raw ?? '').trim();
  if (!clean) return [];
  const cefrMatches = clean.match(/\b(A1|A2|B1|B2|C1|C2)\b/gi);
  if (cefrMatches && cefrMatches.length > 0) {
    return Array.from(new Set(cefrMatches.map((m) => m.toUpperCase())));
  }
  return [clean];
}

function sortShelfLevels(levels: string[]): string[] {
  return [...levels].sort((a, b) => {
    const ia = CEFR_ORDER.indexOf(a.toUpperCase() as (typeof CEFR_ORDER)[number]);
    const ib = CEFR_ORDER.indexOf(b.toUpperCase() as (typeof CEFR_ORDER)[number]);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b, 'vi');
  });
}

function getStudentShelfHeading(name?: string | null): string {
  const clean = String(name ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^học\s+sinh\s+/i, '');
  if (!clean) return 'Tủ sách Đọc mở rộng';
  const parts = clean.split(' ');
  const display = parts.length >= 3 ? parts.slice(-2).join(' ') : clean;
  return `Tủ sách của ${display}`;
}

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
  const [splitLayoutChoice, setSplitLayoutChoice] =
    useState<SplitLayoutChoice>('balanced');
  const [splitRatioPct, setSplitRatioPct] = useState<number>(
    () => loadStudentDisplayPrefs().splitRatioPct
  );
  const [hideIllustrations, setHideIllustrations] = useState<boolean>(
    () => loadStudentDisplayPrefs().hideIllustrations
  );
  const [teacherFeedbackOpen, setTeacherFeedbackOpen] = useState<boolean>(true);
  const [reviewConfirmedBySection, setReviewConfirmedBySection] = useState<Record<string, boolean>>({});
  const [isReadingFullscreen, setIsReadingFullscreen] = useState<boolean>(false);
  const readingRootRef = useRef<HTMLDivElement | null>(null);
  const spreadGridRef = useRef<HTMLDivElement | null>(null);
  const draggingSplitRef = useRef(false);

  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const fsEl = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
      setIsReadingFullscreen(Boolean(fsEl && readingRootRef.current && fsEl === readingRootRef.current));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isReadingFullscreen && !toolsDialog.current?.open) {
        const doc = document as Document & { webkitFullscreenElement?: Element | null };
        if (!(doc.fullscreenElement ?? doc.webkitFullscreenElement)) {
          setIsReadingFullscreen(false);
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange as EventListener);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange as EventListener);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isReadingFullscreen]);

  const toggleReadingFullscreen = useCallback(() => {
    const el = readingRootRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const fsEl = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
    if (isReadingFullscreen) {
      if (fsEl) {
        try {
          const res = doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.();
          if (res && typeof (res as Promise<void>).catch === 'function') {
            (res as Promise<void>).catch(() => {});
          }
        } catch {
          // ignore exit errors
        }
      }
      setIsReadingFullscreen(false);
    } else {
      setIsReadingFullscreen(true);
      try {
        const req = el?.requestFullscreen?.() ?? el?.webkitRequestFullscreen?.();
        if (req && typeof (req as Promise<void>).catch === 'function') {
          (req as Promise<void>).catch(() => {});
        }
      } catch {
        // CSS fullscreen fallback remains active
      }
    }
  }, [isReadingFullscreen]);

  useEffect(() => {
    return subscribeStudentDisplayPrefs((next) => {
      setHideIllustrations(next.hideIllustrations);
      setSplitRatioPct(next.splitRatioPct);
    });
  }, []);

  const updateSplitRatioPct = useCallback((nextRaw: number) => {
    if (preview) return setSplitRatioPct(nextRaw);
    const saved = saveStudentDisplayPrefs({ splitRatioPct: nextRaw });
    setSplitRatioPct(saved.splitRatioPct);
  }, [preview]);

  const toggleHideIllustrations = useCallback(() => {
    setHideIllustrations((prev) => {
      if (preview) return !prev;
      const saved = saveStudentDisplayPrefs({ hideIllustrations: !prev });
      return saved.hideIllustrations;
    });
  }, [preview]);

  const handleChangeSplitLayoutChoice = useCallback(
    (next: SplitLayoutChoice) => {
      setSplitLayoutChoice(next);
      if (next === 'balanced') updateSplitRatioPct(54);
      else if (next === 'story_wide') updateSplitRatioPct(65);
    },
    [updateSplitRatioPct]
  );

  const [tabletSplitTopPct, setTabletSplitTopPct] = useState<number>(46);
  const isTabletSplit = () =>
    typeof window !== 'undefined' && window.innerWidth >= 768 && window.innerWidth < 1024;

  const handleSplitPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      draggingSplitRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = isTabletSplit() ? 'row-resize' : 'col-resize';
    },
    []
  );

  const handleSplitPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingSplitRef.current || !spreadGridRef.current) return;
      const rect = spreadGridRef.current.getBoundingClientRect();
      if (isTabletSplit()) {
        if (rect.height <= 0) return;
        const pct = Math.min(74, Math.max(26, ((e.clientY - rect.top) / rect.height) * 100));
        setTabletSplitTopPct(Math.round(pct));
        return;
      }
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      updateSplitRatioPct(pct);
    },
    [updateSplitRatioPct]
  );

  const handleSplitPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSplitRef.current) return;
    draggingSplitRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
  }, []);

  useEffect(() => {
    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, []);

  useEffect(() => {
    setTeacherFeedbackOpen(true);
  }, [activeBookId, activeSectionId]);
  const [timedReadingBySec, setTimedReadingBySec] = useState<
    Record<string, { durationSeconds: number; wpm: number }>
  >({});
  const [paperTools, setPaperTools] = useState<HTMLDivElement | null>(null);
  const toolsTrigger = useRef<HTMLButtonElement>(null);
  const toolsDialog = useRef<HTMLDialogElement>(null);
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

  const loadBookDetail = useCallback(
    async (bookId: string, preserveActiveSec = false) => {
      if (pin === undefined) return;
      const request = ++detailRequest.current;
      setLoadingDetail(true);
      try {
        const detail = await dataService.getReadingBookDetail(pin, bookId);
        if (request !== detailRequest.current) return;
        // Restoring receipts also exits the corresponding local edit sessions.
        // Reopening an edit reads only the backup tied to the new receipt.
        setRetryingSections({});
        setBookDetail(detail);

        const initialDrafts: Record<
          string,
          Record<string, ReadingStudentActivityAnswer>
        > = {};
        const initialTimed: Record<
          string,
          { durationSeconds: number; wpm: number }
        > = {};
        for (const sub of detail.submissions) {
          initialDrafts[sub.section_id] = sub.answers ?? {};
          sectionElapsedRef.current[sub.section_id] = sub.time_spent_seconds ?? 0;
          if ((sub.reading_duration_seconds ?? 0) > 0 || (sub.reading_wpm ?? 0) > 0) {
            initialTimed[sub.section_id] = {
              durationSeconds: sub.reading_duration_seconds ?? 0,
              wpm: sub.reading_wpm ?? 0,
            };
          }
          // Restore local backup if it is newer than server draft (e.g., offline / tab closed).
          if (!isReadingSubmissionCompletedByStudent(sub)) {
            const localBackup = readReadingDraftBackup(bookId, sub.section_id);
            const serverTs = sub.updated_at ? Date.parse(sub.updated_at) : 0;
            if (localBackup && localBackup.updatedAt > serverTs) {
              initialDrafts[sub.section_id] = {
                ...initialDrafts[sub.section_id],
                ...localBackup.answers,
              };
            }
          }
        }
        // Also restore local backup for sections that have no server submission yet.
        for (const sec of detail.sections) {
          if (initialDrafts[sec.id]) continue;
          const localBackup = readReadingDraftBackup(bookId, sec.id);
          if (localBackup && Object.keys(localBackup.answers).length > 0) {
            initialDrafts[sec.id] = localBackup.answers;
          }
        }
        setDraftAnswersBySec((prev) => ({ ...prev, ...initialDrafts }));
        setTimedReadingBySec((prev) => ({ ...prev, ...initialTimed }));

        if (!preserveActiveSec) {
          const sortedDetailSecs = [...detail.sections].sort(
            (a, b) => a.sort_order - b.sort_order
          );
          const subBySec = new Map(detail.submissions.map((s) => [s.section_id, s]));
          const bookNotifs = feedbackNotificationsRef.current.filter(
            (n) =>
              isReadingFeedbackModule(n.module_type) &&
              (!n.container_id || n.container_id === bookId)
          );
          const subById = new Map(detail.submissions.map((s) => [s.id, s]));
          const matchedDeepSec =
            initialSectionId && (!initialBookId || initialBookId === bookId)
              ? sortedDetailSecs.find(
                  (s) =>
                    s.id === initialSectionId ||
                    s.title.toLowerCase() === initialSectionId.toLowerCase()
                ) ??
                (() => {
                  const matchedNotif = bookNotifs.find(
                    (n) => n.section_key === initialSectionId || n.source_id === initialSectionId
                  );
                  const movedSecId = matchedNotif
                    ? subById.get(matchedNotif.source_id)?.section_id
                    : undefined;
                  return movedSecId
                    ? sortedDetailSecs.find((s) => s.id === movedSecId)
                    : undefined;
                })()
              : undefined;
          const firstUnreadFeedbackSec = sortedDetailSecs.find((s) =>
            bookNotifs.some(
              (n) =>
                !n.seen_at &&
                (n.section_key === s.id || subById.get(n.source_id)?.section_id === s.id)
            )
          );
          const firstUnlocked =
            sortedDetailSecs.find((s) => s.is_unlocked) ??
            sortedDetailSecs[0];
          // Ưu tiên hàng đầu: mở mục giáo viên yêu cầu sửa lại (Redo)
          const firstRedo = sortedDetailSecs.find(
            (s) =>
              s.is_unlocked &&
              isSubmissionRedoPendingForStudent(subBySec.get(s.id))
          );
          // Nếu không có Redo, mở mục đầu tiên chưa nộp
          const submittedIds = new Set(
            detail.submissions
              .filter(isReadingSubmissionCompletedByStudent)
              .map((s) => s.section_id)
          );
          const firstTodo = sortedDetailSecs.find(
            (s) => s.is_unlocked && !submittedIds.has(s.id)
          );
          const pendingIntent =
            pendingShelfIntentRef.current?.bookId === bookId
              ? pendingShelfIntentRef.current.intent
              : null;
          if (pendingShelfIntentRef.current?.bookId === bookId) {
            pendingShelfIntentRef.current = null;
          }
          const latestSubmittedSec =
            pendingIntent === 'review'
              ? [...sortedDetailSecs]
                  .filter((s) => submittedIds.has(s.id))
                  .sort((a, b) => {
                    const sa = subBySec.get(a.id);
                    const sb = subBySec.get(b.id);
                    const ta = sa?.reviewed_at || sa?.submitted_at || '';
                    const tb = sb?.reviewed_at || sb?.submitted_at || '';
                    return tb.localeCompare(ta) || b.sort_order - a.sort_order;
                  })[0]
              : undefined;
          if (pendingIntent === 'toc') {
            setPendingTocBookId(bookId);
          }
          setActiveSectionId(
            (
              latestSubmittedSec ??
              matchedDeepSec ??
              firstUnreadFeedbackSec ??
              firstRedo ??
              firstTodo ??
              firstUnlocked
            )?.id ?? null
          );
        }
      } catch (err) {
        if (request !== detailRequest.current) return;
        onNotify?.(
          err instanceof Error ? err.message : 'Không thể mở chi tiết sách.',
          'error'
        );
        setActiveBookId(null);
      } finally {
        if (request === detailRequest.current) setLoadingDetail(false);
      }
    },
    [pin, student?.id, initialBookId, initialSectionId, onNotify]
  );

  useEffect(() => {
    if (initialBookId) {
      setActiveBookId(initialBookId);
    }
  }, [initialBookId, focusFeedbackToken]);

  useEffect(() => {
    if (activeBookId) {
      void loadBookDetail(activeBookId, false);
    } else {
      setBookDetail(null);
      setLoadingDetail(false);
    }
    return () => { detailRequest.current++; };
  }, [activeBookId, loadBookDetail]);

  // Treat feedback links as one-time navigation requests, not a persistent section selection.
  useEffect(() => {
    if (!bookDetail || !activeSectionId || !initialSectionId || focusFeedbackToken <= 0 ||
      lastAppliedFocusTokenRef.current === focusFeedbackToken ||
      bookDetail.book.id !== activeBookId ||
      (initialBookId && bookDetail.book.id !== initialBookId)) return;
    lastAppliedFocusTokenRef.current = focusFeedbackToken;
    if (splitLayoutChoice === 'story_full') {
      setSplitLayoutChoice('balanced');
    }
    if (initialSectionId) {
      const target =
        bookDetail.sections.find(
          (s) =>
            s.id === initialSectionId ||
            s.title.toLowerCase() === initialSectionId.toLowerCase()
        ) ??
        (() => {
          const n = feedbackNotificationsRef.current.find(
            (item) =>
              isReadingFeedbackModule(item.module_type) &&
              (item.section_key === initialSectionId ||
                item.source_id === initialSectionId)
          );
          const sub = n
            ? bookDetail.submissions.find((s) => s.id === n.source_id)
            : undefined;
          return sub
            ? bookDetail.sections.find((s) => s.id === sub.section_id)
            : undefined;
        })();
      if (target && target.is_unlocked) {
        setActiveSectionId(target.id);
        setFeedbackDestination({ book: bookDetail.book.id, section: target.id });
      }
    }
  }, [activeBookId, bookDetail, focusFeedbackToken, initialBookId, initialSectionId, activeSectionId, splitLayoutChoice]);

  useEffect(() => {
    if (!feedbackDestination || feedbackDestination.book !== activeBookId ||
      feedbackDestination.section !== activeSectionId || loadingDetail) return;
    let clearHighlight = 0;
    const t = window.setTimeout(() => {
      if (feedbackBoxRef.current) {
        feedbackBoxRef.current.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
        setHighlightFeedbackRing(true);
        clearHighlight = window.setTimeout(() => setHighlightFeedbackRing(false), 2600);
      }
    }, 220);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(clearHighlight);
      if (clearHighlight) setHighlightFeedbackRing(false);
    };
  }, [feedbackDestination, activeBookId, activeSectionId, loadingDetail]);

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
  const progressBookEnabled = !isWorksheet && /^a christmas carol$/iu.test(bookDetail?.book.title.trim() ?? '');
  const bookActivityProgress = useMemo(() => progressBookEnabled && bookDetail
    ? buildBookActivityProgress(bookDetail.sections, bookDetail.activities, submissionBySecId, draftAnswersBySec)
    : undefined, [progressBookEnabled, bookDetail, submissionBySecId, draftAnswersBySec]);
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

  const [savingRemediationActId, setSavingRemediationActId] = useState<string | null>(null);
  const [activeEvidenceTarget, setActiveEvidenceTarget] = useState<{
    activityId: string;
    itemId: string;
  } | null>(null);
  const [pickedEvidenceSignal, setPickedEvidenceSignal] = useState<{
    activityId: string;
    itemId: string;
    text: string;
    nonce: number;
  } | null>(null);

  const multiSelectRemediationInfo = useMemo(() => {
    if (!isSubmittedView || !activeSub) {
      return {
        hasAnyRemediation: false,
        allRemediationCompleted: true,
        firstPendingActivityId: null as string | null,
        firstActivityId: null as string | null,
      };
    }
    let hasAny = false;
    let allDone = true;
    let firstPendingId: string | null = null;
    let firstId: string | null = null;

    for (const act of activeActivities) {
      const rem = getMultiSelectRemediationTasks(act, activeSub.answers?.[act.id]);
      if (!rem.needsRemediation) continue;
      hasAny = true;
      if (!firstId) firstId = act.id;
      const savedRaw = activeSub.answers?.[getMultiSelectRemediationAnswerKey(act.id)];
      const savedState = isMultiSelectRemediationState(savedRaw) ? savedRaw : null;
      const prog = computeMultiSelectRemediationProgress(rem.tasks, savedState);
      if (!prog.allPassed) {
        allDone = false;
        if (!firstPendingId) firstPendingId = act.id;
      }
    }

    return {
      hasAnyRemediation: hasAny,
      allRemediationCompleted: allDone,
      firstPendingActivityId: firstPendingId,
      firstActivityId: firstId,
    };
  }, [isSubmittedView, activeSub, activeActivities]);

  const handleSaveMultiSelectRemediation = async (
    actId: string,
    nextState: MultiSelectRemediationState
  ) => {
    if (!activeBookId || !activeSectionId || !activeSub) return;
    if (preview) {
      const answers = { ...activeSub.answers, [getMultiSelectRemediationAnswerKey(actId)]: nextState };
      setDraftAnswersBySec(prev => ({ ...prev, [activeSectionId]: answers }));
      preview.submit(answers);
      return;
    }
    setSavingRemediationActId(actId);
    try {
      const nextAnswers: Record<string, ReadingStudentActivityAnswer> = {
        ...(activeSub.answers ?? {}),
        [getMultiSelectRemediationAnswerKey(actId)]: nextState,
      };
      await dataService.saveStudentReadingSection({
        pin,
        bookId: activeBookId,
        sectionId: activeSectionId,
        answers: nextAnswers,
        status: 'submitted',
        expectedVersion: submittedVersion,
        timeSpentSeconds: sectionElapsedRef.current[activeSectionId] ?? 0,
        ...resolveTimedReadingPayload(activeSectionId, activeSection),
      });
      await loadBookDetail(activeBookId, true);
      shelf?.refresh();
      if (nextState.completed) {
        onNotify?.('Tuyệt vời! Em đã hoàn thành sửa lỗi & tìm bằng chứng ✓', 'success');
      }
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể lưu bài sửa lỗi.',
        'error'
      );
    } finally {
      setSavingRemediationActId(null);
    }
  };

  const handleSubmitRedoRewrites = async () => {
    if (preview || !activeBookId || !activeSectionId || !activeSection || !activeSub) return;
    const missingItems: string[] = [];
    const nextAnswers: Record<string, ReadingStudentActivityAnswer> = {
      ...(activeSub.answers ?? {}),
    };

    for (const act of activeActivities) {
      if (act.activity_type === 'short_answer') {
        const p = act.payload as ShortAnswerPayload;
        const currAns = (nextAnswers[act.id] ?? {}) as ShortAnswerStudentResponse;
        const nextRewrites: Record<string, string> = { ...(currAns.redo_rewrites ?? {}) };
        (p.questions ?? []).forEach((q, qIdx) => {
          const compositeKey = `${act.id}__${q.id}`;
          const typed = (redoDrafts[compositeKey] ?? nextRewrites[q.id] ?? '').trim();
          const requires = questionRequiresReadingRedo(activeSub.teacher_item_notes, act.id, q.id, qIdx);
          if (requires) {
            if (!typed) {
              missingItems.push(`${act.title || 'Exercise'} · Câu ${qIdx + 1}`);
            } else {
              nextRewrites[q.id] = typed;
            }
          } else if (typed) {
            nextRewrites[q.id] = typed;
          }
        });
        nextAnswers[act.id] = {
          ...currAns,
          redo_rewrites: nextRewrites,
        };
      } else if (act.activity_type === 'writing_project') {
        const currAns = (nextAnswers[act.id] ?? {
          text: '',
        }) as WritingProjectStudentResponse;
        const compositeKey = `${act.id}__project`;
        const typed = (redoDrafts[compositeKey] ?? currAns.redo_rewrite ?? '').trim();
        const requires = questionRequiresReadingRedo(activeSub.teacher_item_notes, act.id, 'project', 0);
        if (requires && !typed) {
          missingItems.push(act.title || 'Writing Project');
        } else if (typed) {
          nextAnswers[act.id] = {
            ...currAns,
            redo_rewrite: typed,
          };
        }
      }
    }

    if (missingItems.length > 0) {
      onNotify?.(
        `Em hãy gõ lại câu chuẩn ở: ${missingItems[0]} trước khi gửi lại thầy/cô nhé!`,
        'error'
      );
      return;
    }

    setSubmittingRedo(true);
    try {
      await dataService.saveStudentReadingSection({
        pin,
        bookId: activeBookId,
        sectionId: activeSectionId,
        answers: nextAnswers,
        status: 'submitted',
        expectedVersion: submittedVersion,
        timeSpentSeconds: sectionElapsedRef.current[activeSectionId] ?? 0,
      });
      await loadBookDetail(activeBookId, true);
      shelf?.refresh();
      onNotify?.('Tuyệt vời! Đã gửi các câu em vừa viết lại cho Thầy/Cô duyệt.');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể gửi bản viết lại.',
        'error'
      );
    } finally {
      setSubmittingRedo(false);
    }
  };

  const currentSectionAnswers = useMemo(
    () => (activeSectionId ? draftAnswersBySec[activeSectionId] ?? {} : {}),
    [draftAnswersBySec, activeSectionId]
  );

  const lastAutoSavedAt = draftReceipt?.section === activeSectionId && draftReceipt?.answers === currentSectionAnswers
    ? draftReceipt.time : null;
  const beforeReadingEnabled = progressBookEnabled && !isSubmittedView && !previewKeys && activeSection?.category === 'pre_reading'
    && /^before reading$/iu.test(activeSection.title.trim()) && activeActivities.length > 0;
  const [beforeStep, setBeforeStep] = useState<{ section: string; stepId: string }>();
  const chosenBeforeStep = beforeStep?.section === activeSectionId ? beforeStep?.stepId : undefined;
  const [navSelection, setNavSelection] = useState<{ section: string; key: string; request: number; feedbackKey?: string }>();
  const [readingPosition, setReadingPosition] = useState<{ section: string; value: number }>();
  const navWorkspace = useRef<HTMLDivElement>(null);
  const jumpRequest = useRef(0);
  const showAnswers = bookDetail?.book.show_answers_after_submit !== false;
  const readingContexts = useMemo(() => buildReadingContexts(isWorksheet ? [] : activeActivities, currentSectionAnswers),
    [activeActivities, currentSectionAnswers, isWorksheet]);
  const questionPairs = useMemo(
    () => resolveQuestionPairs(!isWorksheet && !isSubmittedView && !previewKeys ? activeActivities : []),
    [activeActivities, isWorksheet, isSubmittedView, previewKeys]
  );
  const { links, flowFor, sentenceStories } = useSentenceLinks(
    activeActivities, currentSectionAnswers, !isWorksheet && !previewKeys, isSubmittedView && showAnswers
  );
  const conversations = useMemo(() => dialogueExercises(isWorksheet ? [] : activeActivities,
    currentSectionAnswers, previewKeys), [activeActivities, currentSectionAnswers, isWorksheet, previewKeys]);
  const reviewActivities = useMemo(() => storyReviewActivities(activeActivities, sentenceStories),
    [activeActivities, sentenceStories]);
  const visibleActivities = useMemo(() => {
    const combined = isSubmittedView ? new Set<string>() : storyChildren(sentenceStories);
    for (const pair of questionPairs.values()) combined.add(pair.answerId);
    for (const pair of conversations.values()) combined.add(pair.speakerId);
    return (isSubmittedView ? reviewActivities : activeActivities).filter(act => !combined.has(act.id));
  }, [activeActivities, isSubmittedView, questionPairs, sentenceStories, conversations, reviewActivities]);
  const exerciseCount = visibleActivities.length - (isSubmittedView ? storyChildren(sentenceStories).size : 0);
  const beforeIndex = chosenBeforeStep === '__review__' ? visibleActivities.length
    : Math.max(0, visibleActivities.findIndex(act => act.id === chosenBeforeStep));

  const navigationGroups = useMemo(() => {
    if (isWorksheet || previewKeys || activeActivities.length === 0) return [];
    const base = buildReadingNavigation(isSubmittedView ? reviewActivities : activeActivities, currentSectionAnswers, links, readingContexts);
    if (!isSubmittedView) return dialogueNavigation(
      storyNavigation([...questionPairs.values()].reduce(linkReadingNavigation, base), sentenceStories), conversations);
    return dialogueNavigation(attachReadingReviewStatuses(base, activeActivities, currentSectionAnswers, {
      showAnswers,
      submissionStatus: activeSub?.status,
      submissionGradingStatus: activeSub?.grading_status,
      manualEvaluations: activeSub?.manual_evaluations,
      teacherNotes: activeSub?.teacher_item_notes,
      redoRequired: isActiveRedoPending,
    }), conversations);
  }, [
    isWorksheet,
    previewKeys,
    isSubmittedView,
    activeActivities,
    currentSectionAnswers,
    questionPairs,
    sentenceStories,
    conversations,
    reviewActivities,
    readingContexts,
    links,
    showAnswers,
    activeSub?.status,
    activeSub?.grading_status,
    activeSub?.manual_evaluations,
    activeSub?.teacher_item_notes,
    isActiveRedoPending,
  ]);
  const navigationRows = useMemo(() => navigationGroups.flatMap(group => group.rows), [navigationGroups]);
  const reviewBreakdown = useMemo(
    () => (isSubmittedView ? computeReadingReviewBreakdown(navigationRows) : undefined),
    [isSubmittedView, navigationRows]
  );
  const reviewPoints = isSubmittedView && showAnswers && activeSub && activeSub.auto_total > 0
    ? { score: activeSub.auto_score, total: activeSub.auto_total } : undefined;
  const canJump = navigationRows.length > 0;
  const blanks = navigationRows.filter(row => !row.answered);
  const beforeActivityId = beforeReadingEnabled ? visibleActivities[beforeIndex]?.id : undefined;
  const selectedRow = navigationRows.find(row =>
    navSelection?.section === activeSectionId && readingNavKey(row) === navSelection.key
      && (!beforeActivityId || beforeActivityId === row.activityId)
  ) ?? navigationRows.find(row => row.activityId === beforeActivityId)
    ?? (isSubmittedView ? navigationRows.find(row => row.rewrite)
      ?? navigationRows.find(row => row.reviewStatus === 'needs_fix') : undefined)
    ?? navigationRows[0];
  // Pagination changes the mobile content only. All books use the same map.
  const pageQuestions = canJump && !beforeReadingEnabled && !isSubmittedView && activeActivities.length === 1
    && activeActivities[0].activity_type === 'true_false' && navigationRows.length <= 7;
  const stepByQuestion = canJump && !beforeReadingEnabled && !pageQuestions && navigationRows.length > 1;
  const pageStart = pageQuestions ? Math.floor(navigationRows.indexOf(selectedRow) / 3) * 3 : 0;
  const selectNavigationRow = (row: ReadingNavRow, feedbackKey?: string) => {
    if (!activeSectionId) return;
    setMobilePane('exercises');
    if (beforeReadingEnabled) setBeforeStep({ section: activeSectionId, stepId: row.activityId });
    setNavSelection({ section: activeSectionId, key: readingNavKey(row), request: ++jumpRequest.current, feedbackKey });
    if (isSubmittedView && row.reviewStatus === 'needs_fix') {
      const act = activeActivities.find(item => item.id === row.activityId);
      const secMarks = evidenceMarksBySec[activeSectionId] ?? [];
      const matchingMark = secMarks.find(m => m.questionLabel === `Câu ${row.label}`);
      const quote = (matchingMark?.quote ?? (row.itemId ? act?.item_explanations?.[row.itemId] : undefined) ?? '').trim();
      if (quote) {
        setHighlightedEvidence({ query: quote, nonce: Date.now() });
      }
    }
  };
  useEffect(() => {
    if (!canJump || !navSelection?.request || navSelection.section !== activeSectionId) return;
    const frame = window.requestAnimationFrame(() => {
      const [activityId, itemId] = JSON.parse(navSelection.key) as [string, string | null];
      const activities = navWorkspace.current?.querySelectorAll<HTMLElement>('[data-reading-nav-activity]');
      const activity = Array.from(activities ?? []).find(el => el.dataset.readingNavActivity === activityId);
      if (!activity) return;
      const target = itemId === null ? activity : Array.from(
        activity.querySelectorAll<HTMLElement>('[data-reading-nav-anchor]')
      ).find(el => el.dataset.readingNavAnchor === itemId) ?? activity;
      const feedback = navSelection.feedbackKey === undefined ? undefined :
        Array.from(activity.querySelectorAll<HTMLElement>('[data-reading-feedback]'))
          .find(node => node.dataset.readingFeedback === navSelection.feedbackKey);
      const destination = feedback?.querySelector('textarea') ?? feedback ?? target;
      destination.focus({ preventScroll: true });
      destination.scrollIntoView({ block: feedback ? 'center' : 'nearest', inline: 'nearest' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeSectionId, canJump, navSelection]);

  const saveLocalRetry = (book: string, section: string, answers: Record<string, ReadingStudentActivityAnswer>) => {
    const saved = writeReadingDraftBackup(book, retryDraftId(section), answers);
    setDraftSaveStateBySec(prev => ({ ...prev, [section]: saved ? 'saved' : 'error' }));
    if (saved) acknowledgeDraft(section, answers);
    return saved;
  };

  const handleActivityAnswerChange = (
    activityId: string,
    nextVal: ReadingStudentActivityAnswer
  ) => saveSectionAnswers(updateLinkedAnswers(currentSectionAnswers, activityId, nextVal, links.get(activityId)));

  const saveSectionAnswers = (nextSecAnswers: Record<string, ReadingStudentActivityAnswer>) => {
    if (!activeSectionId || !activeBookId || submitting) return;
    setDraftAnswersBySec((prev) => ({
      ...prev,
      [activeSectionId]: nextSecAnswers,
    }));

    if (preview) return;
    if (retrying) {
      saveLocalRetry(activeBookId, activeSectionId, nextSecAnswers);
      return;
    }
    // Persist locally immediately so reload/tab close never loses work.
    writeReadingDraftBackup(activeBookId, activeSectionId, nextSecAnswers);
    pendingDraftRef.current = {
      bookId: activeBookId,
      sectionId: activeSectionId,
      answers: nextSecAnswers,
    };
    setDraftSaveStateBySec((prev) => ({ ...prev, [activeSectionId]: 'saving' }));

    // Auto-save nháp ngầm sau 900ms
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    const capturedSecId = activeSectionId;
    const capturedBookId = activeBookId;
    const capturedSec = activeSection;
    const seq = (saveSeqRef.current[capturedSecId] ?? 0) + 1;
    saveSeqRef.current[capturedSecId] = seq;
    autoSaveTimerRef.current = window.setTimeout(() => {
      void dataService
        .saveStudentReadingSection({
          pin,
          bookId: capturedBookId,
          sectionId: capturedSecId,
          answers: nextSecAnswers,
          status: 'in_progress',
          timeSpentSeconds: sectionElapsedRef.current[capturedSecId] ?? 0,
          ...resolveTimedReadingPayload(capturedSecId, capturedSec),
        })
        .then((saved) => {
          if (saveSeqRef.current[capturedSecId] !== seq) return;
          setBookDetail((prev) => {
            if (!prev || prev.book.id !== capturedBookId) return prev;
            const exists = prev.submissions.some((s) => s.section_id === saved.section_id);
            return {
              ...prev,
              submissions: exists
                ? prev.submissions.map((s) =>
                    s.section_id === saved.section_id ? saved : s
                  )
                : [...prev.submissions, saved],
            };
          });
          if (pendingDraftRef.current?.sectionId === capturedSecId) pendingDraftRef.current = null;
          acknowledgeDraft(capturedSecId, nextSecAnswers);
          setDraftSaveStateBySec((prev) => ({ ...prev, [capturedSecId]: 'saved' }));
        })
        .catch(() => {
          if (saveSeqRef.current[capturedSecId] !== seq) return;
          setDraftSaveStateBySec((prev) => ({ ...prev, [capturedSecId]: 'error' }));
        });
    }, 900);
  };

  const handleSaveDraftManual = async () => {
    if (preview) return;
    if (!activeBookId || !activeSectionId) return;
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    const capturedSecId = activeSectionId;
    const capturedAnswers = currentSectionAnswers;
    if (retrying) {
      const ok = saveLocalRetry(activeBookId, capturedSecId, capturedAnswers);
      onNotify?.(ok ? 'Đã lưu bản làm lại trên thiết bị này.' : 'Chưa lưu được bản làm lại trên thiết bị.', ok ? 'success' : 'error');
      return;
    }
    const seq = (saveSeqRef.current[capturedSecId] ?? 0) + 1;
    saveSeqRef.current[capturedSecId] = seq;
    writeReadingDraftBackup(activeBookId, capturedSecId, capturedAnswers);
    setSavingDraft(true);
    setDraftSaveStateBySec((prev) => ({ ...prev, [capturedSecId]: 'saving' }));
    try {
      const saved = await dataService.saveStudentReadingSection({
        pin,
        bookId: activeBookId,
        sectionId: capturedSecId,
        answers: capturedAnswers,
        status: 'in_progress',
        timeSpentSeconds: sectionElapsedRef.current[capturedSecId] ?? 0,
        ...resolveTimedReadingPayload(capturedSecId, activeSection),
      });
      if (saveSeqRef.current[capturedSecId] !== seq) return;
      setBookDetail((prev) => {
        if (!prev || prev.book.id !== activeBookId) return prev;
        const exists = prev.submissions.some((s) => s.section_id === saved.section_id);
        return {
          ...prev,
          submissions: exists
            ? prev.submissions.map((s) =>
                s.section_id === saved.section_id ? saved : s
              )
            : [...prev.submissions, saved],
        };
      });
      if (pendingDraftRef.current?.sectionId === capturedSecId) pendingDraftRef.current = null;
      acknowledgeDraft(capturedSecId, capturedAnswers);
      setDraftSaveStateBySec((prev) => ({ ...prev, [capturedSecId]: 'saved' }));
      onNotify?.('Đã lưu nháp mục hiện tại!');
    } catch (err) {
      if (saveSeqRef.current[capturedSecId] === seq) {
        setDraftSaveStateBySec((prev) => ({ ...prev, [capturedSecId]: 'error' }));
      }
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể lưu nháp. Đáp án vẫn được giữ trên máy.',
        'error'
      );
    } finally {
      setSavingDraft(false);
    }
  };

  const missingCorrection = useMemo(() => firstMissingCorrection(activeActivities, currentSectionAnswers),
    [activeActivities, currentSectionAnswers]);
  const goToCorrection = () => {
    if (!missingCorrection) return;
    const { activityId, itemId } = missingCorrection;
    const row = navigationRows.find(r => r.activityId === activityId && r.itemId === itemId);
    if (row) selectNavigationRow(row);
    else setMobilePane('exercises');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const field = document.getElementById(`tf-${activityId}-${itemId}`);
      field?.scrollIntoView({ block: 'center' });
      field?.focus({ preventScroll: true });
    }));
  };

  const handleSubmitSection = async (opts?: { advanceToSectionId?: string | null }) => {
    if (!activeBookId || !activeSectionId || !activeSection) return;
    if (missingCorrection) {
      goToCorrection();
      onNotify?.('Em cần viết lại các câu đã chọn False trước khi nộp bài.', 'info');
      return;
    }
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }

    if (submitting) return;
    if (preview) {
      preview.submit(currentSectionAnswers);
      setNavSelection(undefined);
      return;
    }
    saveSeqRef.current[activeSectionId] = (saveSeqRef.current[activeSectionId] ?? 0) + 1;
    const submittingSecTitle = activeSection.title;
    setSubmitting(true);
    try {
      const wpmPayload = referencePage ? {} : resolveTimedReadingPayload(activeSectionId, activeSection);
      if (wpmPayload.readingWpm && wpmPayload.readingDurationSeconds) {
        setTimedReadingBySec((prev) => ({
          ...prev,
          [activeSectionId]: {
            durationSeconds: wpmPayload.readingDurationSeconds,
            wpm: wpmPayload.readingWpm,
          },
        }));
      }
      const savedSubmission = await dataService.saveStudentReadingSection({
        pin,
        bookId: activeBookId,
        sectionId: activeSectionId,
        answers: currentSectionAnswers,
        status: 'submitted',
        expectedVersion: submittedVersion,
        timeSpentSeconds: sectionElapsedRef.current[activeSectionId] ?? 0,
        ...wpmPayload,
      });
      setRetryingSections((prev) => ({ ...prev, [activeSectionId]: false }));
      clearReadingDraftBackup(activeBookId, activeSectionId);
      if (retrying) clearReadingDraftBackup(activeBookId, retryDraftId(activeSectionId));
      pendingDraftRef.current = null;
      setDraftSaveStateBySec((prev) => ({ ...prev, [activeSectionId]: 'saved' }));
      setShowAllExplanations(true);
      setExpandedActivityExplanations({});
      setNavSelection(undefined);
      setRetryRequest(null);
      setActiveEvidenceTarget(null);
      // Tải lại chi tiết sách để nhận answer_key đối chiếu cho section vừa nộp
      await loadBookDetail(activeBookId, true);
      shelf?.refresh();
      if (isWorksheet) onWorksheetSubmitted?.();
      if (!referencePage && !opts?.advanceToSectionId && (savedSubmission.status === 'submitted' || savedSubmission.status === 'reviewed')) {
        setCheerSection({ book: activeBookId, section: activeSectionId });
      }
      if (referencePage) {
        onNotify?.('Đã lưu tiến độ đọc.');
      } else if (opts?.advanceToSectionId) {
        openReadingSection(opts.advanceToSectionId);
        onNotify?.(`Đã hoàn tất "${submittingSecTitle}" và chuyển sang mục tiếp theo!`);
      } else {
        onNotify?.(`Đã nộp mục "${submittingSecTitle}" thành công!`);
      }
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : (referencePage ? 'Chưa lưu được tiến độ đọc.' : 'Không thể nộp mục này.'),
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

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
  const sectionContentRef = useRef<HTMLElement | null>(null);
  const [sectionDestination, setSectionDestination] = useState<{ section: string } | null>(null);
  const openReadingSection = (id: string) => {
    if (bookMenuRef.current) bookMenuRef.current.open = false;
    setMobileToolsOpen(false);
    setFeedbackDestination(null);
    setSectionDestination({ section: id });
    setSplitLayoutChoice('balanced');
    setMobilePane('story');
    setActiveSectionId(id);
  };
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
    if (loadingBooks) {
      return (
        <div className="reading-shelf-empty rounded-2xl p-10 text-center text-sm">
          <span className="reading-shelf-meta">Đang tải tủ sách Đọc mở rộng...</span>
        </div>
      );
    }

    if (shelf.state === 'error') {
      return (
        <div className="reading-shelf-empty rounded-2xl p-10 text-center text-sm">
          <p role="alert">Chưa tải được tủ sách.</p>
          <button type="button" className="fc-button" onClick={shelf.refresh}>Thử lại</button>
        </div>
      );
    }

    if (books.length === 0) {
      return (
        <div className="reading-shelf-empty rounded-2xl p-10 text-center space-y-2">
          <BookOpen className="w-8 h-8 mx-auto text-[var(--fc-explore-gold)]" aria-hidden="true" />
          <div className="reading-shelf-title text-sm font-bold">
            Chưa có sách Đọc mở rộng nào được mở
          </div>
          <p className="reading-shelf-meta text-xs">
            Giáo viên sẽ sớm mở sách đọc hiểu cho em trong mục này.
          </p>
        </div>
      );
    }

    const uniqueBooks = Array.from(
      new Map(books.map((item) => [item.book.id, item])).values()
    );
    const isSingleBook = uniqueBooks.length === 1;
    const availableLevels = sortShelfLevels(
      Array.from(new Set(uniqueBooks.flatMap((b) => extractBookLevels(b.book.level))))
    );
    const query = normalizeSearchText(shelfQuery);
    const filtering = !!query || shelfFilter !== 'all' || shelfLevelFilter !== 'all';
    const matches = uniqueBooks.filter(({ book, completed_sections, total_sections, in_progress_sections }) => {
      if (!matchesSearch(query, book.title, book.author, book.level)) return false;
      if (shelfLevelFilter !== 'all' && !extractBookLevels(book.level).includes(shelfLevelFilter)) return false;
      const done = total_sections > 0 && completed_sections >= total_sections;
      const started = completed_sections > 0 || in_progress_sections > 0;
      return shelfFilter === 'all' || (shelfFilter === 'done' ? done : shelfFilter === 'reading' ? started && !done : !started);
    });
    const featuredBook = !isSingleBook && !filtering
      ? uniqueBooks.find((b) => (b.completed_sections > 0 || b.in_progress_sections > 0) && b.completed_sections < b.total_sections) ?? uniqueBooks[0] ?? null
      : null;
    const shelfBooks = featuredBook
      ? uniqueBooks.filter((b) => b.book.id !== featuredBook.book.id)
      : matches;
    const shelfHeadingText = getStudentShelfHeading(student.name);
    const allSectionProgress = uniqueBooks.flatMap((b) => b.section_progress ?? []);
    const shelfAvgWpm = computeAverageReadingWpm(allSectionProgress);
    const shelfTotalSections = uniqueBooks.reduce((sum, b) => sum + b.total_sections, 0);
    const shelfCompletedSections = uniqueBooks.reduce((sum, b) => sum + b.completed_sections, 0);
    const shelfReviewedSections = uniqueBooks.reduce((sum, b) => sum + b.reviewed_sections, 0);
    const shelfAutoScore = allSectionProgress.reduce((sum, s) => sum + (s.auto_score ?? 0), 0);
    const shelfAutoTotal = allSectionProgress.reduce((sum, s) => sum + (s.auto_total ?? 0), 0);
    const shelfAccuracyPct =
      shelfAutoTotal > 0 ? Math.round((shelfAutoScore / shelfAutoTotal) * 100) : null;

    const renderBookCard = (item: StudentReadingBookSummary, featured: boolean) => {
      const pct =
        item.total_sections > 0
          ? Math.round((item.completed_sections / item.total_sections) * 100)
          : 0;
      const hasNewFeedback = feedbackNotifications.some(
        (n) =>
          isReadingFeedbackModule(n.module_type) &&
          !n.seen_at &&
          n.container_id === item.book.id
      );
      const isReadingInProgress = (item.in_progress_sections > 0 || item.completed_sections > 0) && item.completed_sections < item.total_sections;

      if (!featured) {
        return (
          <button
            key={item.book.id}
            type="button"
            onClick={() => openFromShelf(item.book.id)}
            data-shelf-book={item.book.id}
            className="reading-shelf-tile group"
          >
            <div className="reading-tile-cover relative w-full fc-book-lift">
              <ReadingBookCover
                title={item.book.title}
                author={item.book.author}
                coverUrl={item.book.cover_url}
                level={item.book.level}
                size="shelf"
                className="w-full sm:w-full"
                hasRibbon={isReadingInProgress}
                completedBadge={pct >= 100}
              />
              {hasNewFeedback ? (
                <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-explore-ribbon)] text-white text-xs font-semibold shadow-sm">
                  Nhận xét mới
                </span>
              ) : null}
            </div>
            <div className="reading-tile-meta flex flex-1 flex-col gap-0.5 min-w-0 w-full">
              <h3
                className="reading-shelf-title text-sm sm:text-[15px] font-semibold leading-snug line-clamp-3"
                style={{ fontFamily: 'var(--fc-font-display)' }}
              >
                {item.book.title}
              </h3>
              {(item.book.author || item.book.level) ? (
                <p className="reading-shelf-meta text-xs truncate">
                  {item.book.author || item.book.level}
                </p>
              ) : null}
              <div className="mt-auto pt-1 space-y-1">
                <div className="h-1 rounded-full overflow-hidden reading-shelf-track">
                  <div
                    style={{ width: `${pct}%` }}
                    className="h-full rounded-full reading-shelf-fill transition-all"
                  />
                </div>
                <p className="reading-shelf-meta text-xs font-medium tabular-nums">
                  {item.completed_sections}/{item.total_sections} mục · {pct}%
                </p>
              </div>
            </div>
          </button>
        );
      }

      const canReviewBook = item.completed_sections > 0 || item.reviewed_sections > 0;
      const continueShortLabel =
        item.completed_sections > 0 || item.in_progress_sections > 0 ? 'Tiếp tục' : 'Bắt đầu';

      return (
        <div
          key={item.book.id}
          data-shelf-book={item.book.id}
          className="group rounded-2xl p-3 sm:p-5 reading-featured-explore fc-explore-ambient md:grid md:grid-cols-[auto_minmax(0,1fr)] md:gap-5 md:items-center transition-all flex flex-col gap-3"
        >
          <div className="flex items-start gap-3 md:justify-start">
            <ReadingBookCover
              title={item.book.title}
              author={item.book.author}
              coverUrl={item.book.cover_url}
              level={item.book.level}
              size={featured ? 'featured' : 'shelf'}
              className={featured ? 'w-20 sm:w-28 md:w-36' : undefined}
              hasRibbon={isReadingInProgress}
              completedBadge={pct >= 100}
              onClick={() => openFromShelf(item.book.id, 'continue')}
            />

            {!featured ? (
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {item.book.level ? (
                    <span className="reading-shelf-badge inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold">
                      {item.book.level}
                    </span>
                  ) : null}
                  {hasNewFeedback ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--fc-explore-ribbon)] text-white text-xs font-semibold">
                      Nhận xét mới
                    </span>
                  ) : null}
                </div>
                <h3
                  className="reading-shelf-title text-xl font-semibold"
                  style={{ fontFamily: 'var(--fc-font-display)' }}
                >
                  {item.book.title}
                </h3>
                {item.book.author ? (
                  <p className="reading-shelf-meta text-xs font-medium">{item.book.author}</p>
                ) : null}
                {item.book.description ? (
                  <p className="reading-shelf-desc text-sm leading-relaxed line-clamp-3">
                    {item.book.description}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="space-y-1.5 min-w-0 flex-1 md:hidden">
                <div className="flex flex-wrap items-center gap-1.5">
                  {item.book.level ? (
                    <span className="reading-featured-level inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold">
                      {item.book.level}
                    </span>
                  ) : null}
                  {hasNewFeedback ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--fc-explore-ribbon)] text-white text-xs font-semibold">
                      Nhận xét mới
                    </span>
                  ) : null}
                </div>
                <h3
                  className="reading-featured-title text-xl font-semibold tracking-tight leading-snug"
                  style={{ fontFamily: 'var(--fc-font-display)' }}
                >
                  {item.book.title}
                </h3>
                {item.next_section_title ? (
                  <p className="reading-featured-desc text-xs font-medium truncate">
                    {item.next_section_title}
                  </p>
                ) : null}
                {item.book.description ? (
                  <p className="reading-featured-desc text-xs sm:text-sm leading-relaxed line-clamp-2">
                    {item.book.description}
                  </p>
                ) : null}
              </div>
            )}
          </div>

          <div className="space-y-2.5 min-w-0">
            {featured ? (
              <div className="hidden md:block space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <BookmarkRibbon
                    context="reading"
                    className="fc-bookmark-ribbon--explore"
                    label={
                      isReadingInProgress
                        ? 'Đang đọc'
                        : 'Sách nổi bật trên kệ'
                    }
                  />
                  {item.book.level ? (
                    <span className="reading-featured-level inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold">
                      {item.book.level}
                    </span>
                  ) : null}
                  {hasNewFeedback ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--fc-explore-ribbon)] text-white text-xs font-semibold">
                      Nhận xét mới từ thầy/cô
                    </span>
                  ) : null}
                </div>
                <h3
                  className="reading-featured-title text-2xl sm:text-[1.75rem] font-semibold tracking-tight leading-tight"
                  style={{ fontFamily: 'var(--fc-font-display)' }}
                >
                  {item.book.title}
                </h3>
                {item.next_section_title ? (
                  <p className="reading-featured-desc text-sm font-medium truncate">
                    Phần đang đọc: {item.next_section_title}
                  </p>
                ) : null}
                {item.book.description ? (
                  <p className="reading-featured-desc text-sm italic leading-snug max-w-2xl line-clamp-2">
                    “{item.book.description}”
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className={`flex flex-col gap-3 pt-2.5 border-t ${featured ? 'reading-featured-divider' : 'reading-shelf-divider'}`}>
              <div className="space-y-1 w-full sm:w-64 lg:w-72">
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <span className={`font-semibold tabular-nums ${featured ? 'reading-featured-title' : 'reading-shelf-title'}`}>
                    {item.completed_sections}/{item.total_sections} mục
                  </span>
                  <span className={`font-bold tabular-nums ${featured ? 'reading-featured-pct' : 'reading-shelf-pct'}`}>
                    {pct}%
                  </span>
                </div>
                <div className={`h-1.5 rounded-full overflow-hidden ${featured ? 'reading-featured-track' : 'reading-shelf-track'}`}>
                  <div
                    style={{ width: `${pct}%` }}
                    className={`h-full rounded-full transition-all ${featured ? 'reading-featured-fill' : 'reading-shelf-fill'}`}
                  />
                </div>
                {item.reviewed_sections > 0 ? (
                  <p className={`text-xs font-semibold pt-0.5 ${featured ? 'reading-featured-pct' : 'reading-shelf-pct'}`}>
                    GV đã nhận xét {item.reviewed_sections} mục
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="featured-book-continue"
                  onClick={() => openFromShelf(item.book.id, 'continue')}
                  className={`fc-press-btn min-h-[44px] ${
                    featured ? 'reading-featured-cta px-5' : 'reading-shelf-cta px-4'
                  } py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors`}
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>{continueShortLabel}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
                <button
                  type="button"
                  data-testid="featured-book-review"
                  disabled={!canReviewBook}
                  title={canReviewBook ? 'Mở phần đã nộp gần nhất để xem lại' : 'Chưa có phần đã nộp để xem lại'}
                  onClick={() => openFromShelf(item.book.id, 'review')}
                  className="reading-featured-secondary min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>Xem lại</span>
                </button>
                <button
                  type="button"
                  data-testid="featured-book-toc"
                  onClick={() => openFromShelf(item.book.id, 'toc')}
                  className="reading-featured-secondary min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <List className="w-4 h-4 shrink-0" />
                  <span>Mục lục</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    };

    return (
      <div className="reading-bookshelf-explore space-y-3 pb-6 md:pb-0">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3" data-testid="reading-bookshelf-heading">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <BookshelfFirefly />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <p className="reading-shelf-kicker mb-0">Thư viện cá nhân</p>
                <span className="reading-shelf-count inline-flex md:hidden items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold">
                  <BookOpen className="w-3 h-3" />
                  <span>{uniqueBooks.length} cuốn</span>
                </span>
              </div>
              <h2
                className="reading-shelf-heading text-xl font-semibold tracking-tight sm:text-2xl leading-tight truncate"
                style={{ fontFamily: 'var(--fc-font-display)' }}
              >
                {shelfHeadingText}
              </h2>
            </div>
          </div>
          <button
            type="button"
            data-testid="reading-analytics-entry"
            onClick={() => setShelfAnalyticsOpen(true)}
            className="reading-analytics-btn min-h-[44px] shrink-0 px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Phân tích đọc</span>
          </button>
        </div>

        {featuredBook ? renderBookCard(featuredBook, true) : null}

        {!isSingleBook && (
          <div role="search" aria-label="Tìm trong tủ sách" className="reading-library-tools-row">
            <div className="reading-library-tools">
              <input
                type="search"
                aria-label="Tìm sách"
                placeholder="Tìm tên sách hoặc tác giả..."
                value={shelfQuery}
                onChange={e => setShelfQuery(e.target.value)}
              />
              <select
                aria-label="Trạng thái đọc"
                value={shelfFilter}
                onChange={e => setShelfFilter(e.target.value as typeof shelfFilter)}
              >
                <option value="all">Tất cả ({uniqueBooks.length})</option>
                <option value="reading">Đang đọc</option>
                <option value="new">Chưa đọc</option>
                <option value="done">Đã xong</option>
              </select>
            </div>
            {availableLevels.length > 0 && (
              <div
                className="reading-level-pills"
                role="group"
                aria-label="Lọc theo cấp độ"
              >
                <button
                  type="button"
                  aria-pressed={shelfLevelFilter === 'all'}
                  onClick={() => setShelfLevelFilter('all')}
                  className="reading-level-pill"
                >
                  Tất cả
                </button>
                {availableLevels.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    aria-pressed={shelfLevelFilter === lvl}
                    onClick={() => setShelfLevelFilter((prev) => (prev === lvl ? 'all' : lvl))}
                    className="reading-level-pill"
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {filtering && (
          <div className="flex items-center justify-between gap-3 reading-shelf-meta text-sm">
            <span role="status">{matches.length ? `Tìm thấy ${matches.length} cuốn` : 'Không tìm thấy sách phù hợp.'}</span>
            <button
              type="button"
              className="min-h-11 shrink-0 font-semibold underline underline-offset-4"
              onClick={() => {
                setShelfQuery('');
                setShelfFilter('all');
                setShelfLevelFilter('all');
              }}
            >
              Xóa bộ lọc
            </button>
          </div>
        )}

        {shelfBooks.length > 0 ? (
          <div className="space-y-2">
            {featuredBook ? (
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="reading-shelf-kicker text-xs font-bold">
                  Sách khác ({shelfBooks.length})
                </h3>
              </div>
            ) : null}
            <div
              data-testid="reading-shelf-grid"
              className={
                isSingleBook
                  ? 'grid grid-cols-1 gap-4'
                  : 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 min-[90rem]:grid-cols-6 gap-3.5 sm:gap-4 items-stretch'
              }
            >
              {shelfBooks.map((item) => renderBookCard(item, isSingleBook))}
            </div>
          </div>
        ) : null}

        <Modal
          open={shelfAnalyticsOpen}
          onClose={() => setShelfAnalyticsOpen(false)}
          title="Phân tích đọc"
          maxWidthClass="max-w-xl"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)] p-3">
                <p className="text-xs font-medium text-[var(--fc-study-muted)]">Tốc độ trung bình</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-[var(--fc-study-text)]">
                  {shelfAvgWpm > 0 ? `${shelfAvgWpm} WPM` : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)] p-3">
                <p className="text-xs font-medium text-[var(--fc-study-muted)]">Tiến độ mục</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-[var(--fc-study-text)]">
                  {shelfCompletedSections}/{shelfTotalSections}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)] p-3 col-span-2 sm:col-span-1">
                <p className="text-xs font-medium text-[var(--fc-study-muted)]">Độ chính xác</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-[var(--fc-study-text)]">
                  {shelfAccuracyPct !== null ? `${shelfAccuracyPct}%` : '—'}
                </p>
              </div>
            </div>

            {shelfReviewedSections > 0 && (
              <p className="text-xs font-medium text-[var(--fc-study-success-ink)]">
                Giáo viên đã nhận xét {shelfReviewedSections} mục trong tủ sách.
              </p>
            )}

            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--fc-study-muted)]">
                Theo từng cuốn sách ({uniqueBooks.length})
              </h4>
              <ul className="divide-y divide-[var(--fc-study-divider)] rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-surface)] max-h-64 overflow-y-auto">
                {uniqueBooks.map((b) => {
                  const bookWpm = computeAverageReadingWpm(b.section_progress ?? []);
                  const bPct = b.total_sections > 0
                    ? Math.round((b.completed_sections / b.total_sections) * 100)
                    : 0;
                  return (
                    <li key={b.book.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--fc-study-text)] truncate">{b.book.title}</p>
                        <p className="text-xs text-[var(--fc-study-muted)] tabular-nums">
                          {b.book.level ? `${b.book.level} · ` : ''}
                          {b.completed_sections}/{b.total_sections} mục ({bPct}%)
                        </p>
                      </div>
                      <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[var(--fc-study-selected)] px-2.5 py-1 text-xs font-semibold tabular-nums text-[var(--fc-study-primary)]">
                        <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                        {bookWpm > 0 ? `${bookWpm} WPM` : 'Chưa đo'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--fc-study-divider)]">
              {onOpenProgress && (
                <button
                  type="button"
                  onClick={() => {
                    setShelfAnalyticsOpen(false);
                    onOpenProgress();
                  }}
                  className="min-h-[44px] px-4 rounded-xl border border-[var(--fc-study-primary)] bg-[var(--fc-study-surface)] text-[var(--fc-study-primary)] text-sm font-semibold hover:bg-[var(--fc-study-selected)] transition-colors"
                >
                  Mở trang Tiến độ đầy đủ
                </button>
              )}
              {onOpenSpeedReading && (
                <button
                  type="button"
                  onClick={() => {
                    setShelfAnalyticsOpen(false);
                    onOpenSpeedReading();
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--fc-study-primary)] text-[var(--fc-study-on-primary)] text-sm font-semibold hover:bg-[var(--fc-study-hover)] transition-colors"
                >
                  Mở Trạm Luyện Đọc Nhanh
                </button>
              )}
              <button
                type="button"
                onClick={() => setShelfAnalyticsOpen(false)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-surface)] text-[var(--fc-study-text)] text-sm font-semibold hover:bg-[var(--fc-study-workspace)] transition-colors"
              >
                Đóng
              </button>
            </div>
          </div>
        </Modal>
      </div>
    );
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
      {(() => {
        const bookContents = (
      <div
        data-testid="reading-horizontal-progress-strip"
        className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-3.5 space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          {bookActivityProgress ? <div className="min-w-0 flex-1">
            <p className="book-activity-contents-title">Tiến độ theo từng phần</p>
            <p className="book-activity-contents-note">Bản nháp và mục chỉ đọc không tính là đã nộp.</p>
          </div> : <div className="flex items-center gap-3 min-w-0 flex-1">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)] shrink-0">
              {isWorksheet ? 'Tiến độ phiếu' : 'Tiến trình đọc sách'}
            </span>
            <div className="flex items-center gap-2 min-w-[140px] max-w-xs flex-1">
              <div className="h-2 flex-1 rounded-full bg-[var(--fc-ui-workspace)] overflow-hidden">
                <div
                  style={{ width: `${progressPercent}%` }}
                  className="h-full rounded-full bg-[var(--fc-study-primary)] transition-all"
                />
              </div>
              <span className="text-xs font-extrabold text-[var(--fc-study-primary)] tabular-nums shrink-0">
                {completedCount}/{totalSectionsCount} ({progressPercent}%)
              </span>
            </div>
          </div>}

          <div className="hidden sm:flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => scrollTocStrip('left')}
              className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-fc-divider bg-fc-workspace hover:bg-fc-divider text-fc-muted"
              aria-label="Cuộn mục lục sang trái"
              title="Cuộn sang trái"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollTocStrip('right')}
              className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-fc-divider bg-fc-workspace hover:bg-fc-divider text-fc-muted"
              aria-label="Cuộn mục lục sang phải"
              title="Cuộn sang phải"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          ref={tocStripRef}
          className="flex items-center gap-2 overflow-x-auto pb-1.5 clean-scroll"
        >
          {orderedSections.map((sec, idx) => {
            const sub = submissionBySecId.get(sec.id);
            const active = sec.id === activeSectionId;
            const locked = !sec.is_unlocked;
            const secActivities = bookDetail.activities.filter(a => a.section_id === sec.id);
            const secHasActivityAudio = secActivities.some(a => Boolean(a.payload?.audio_url?.trim()));
            const secHasAudio =
              Boolean(
                resolveEffectiveSectionAudio(
                  sec,
                  bookDetail.book.audio_url,
                  bookDetail.sections
                )
              ) || secHasActivityAudio;

            const hasUnreadFeedback = feedbackNotifications.some(n =>
              isReadingFeedbackModule(n.module_type) && !n.seen_at &&
              (n.section_key === sec.id || (sub && n.source_id === sub.id)));
            const progress = bookActivityProgress?.bySection.get(sec.id);
            const navigate = (button: HTMLButtonElement) => {
              if (locked) return;
              const menu = button.closest('details');
              if (menu?.open) {
                menu.open = false;
                menu.querySelector('summary')?.focus({ preventScroll: true });
              }
              if (isWorksheet) setActiveSectionId(sec.id);
              else openReadingSection(sec.id);
            };
            if (progress) {
              return <button key={sec.id} ref={active ? activeSectionPillRef : undefined} type="button"
                data-book-activity-toc-row aria-current={active ? 'step' : undefined} disabled={locked}
                onClick={event => navigate(event.currentTarget)}>
                <span className="book-activity-order" aria-hidden="true">{String(idx + 1).padStart(2, '0')}</span>
                <span className="book-activity-section-name">{sec.title}
                  {secHasAudio && !locked && <Headphones className="book-activity-inline-icon" aria-label="Có audio" />}
                  {hasUnreadFeedback && !locked && <span className="book-activity-new">Mới</span>}
                </span>
                <span className="book-activity-state" data-state={progress.state}>
                  {describeSectionActivityProgress(progress)}
                  {isSubmissionRedoPendingForStudent(sub) && !locked && progress.state !== 'read_only'
                    ? ' · Cần sửa lại' : ''}
                </span>
              </button>;
            }
            return (
              <button
                key={sec.id}
                ref={active ? activeSectionPillRef : undefined}
                type="button"
                disabled={locked}
                aria-current={active ? 'step' : undefined}
                onClick={event => navigate(event.currentTarget)}
                title={`${sec.title} • ${isWorksheet ? 'Bài tập' : READING_CATEGORY_LABELS[sec.category]}`}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-left inline-flex items-center gap-2 text-xs sm:text-[13px] shrink-0 transition-all ${
                  locked
                    ? 'opacity-45 cursor-not-allowed border-fc-divider bg-fc-workspace text-fc-muted'
                    : active
                      ? 'bg-fc-primary border-fc-primary text-white font-bold shadow-2xs'
                      : 'bg-white border-fc-divider hover:border-fc-selected-border hover:bg-fc-workspace text-fc-text font-semibold'
                }`}
              >
                <span
                  className={`text-xs font-extrabold tabular-nums shrink-0 ${
                    active ? 'text-fc-selected' : 'text-fc-muted'
                  }`}
                >
                  {idx + 1}.
                </span>
                {locked ? (
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                ) : sub?.status === 'reviewed' ? (
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-fc-success' : 'text-fc-success'
                    }`}
                  />
                ) : isReadingSubmissionCompletedByStudent(sub) ? (
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-fc-selected' : 'text-fc-primary'
                    }`}
                  />
                ) : sub?.status === 'in_progress' ? (
                  <Clock
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-fc-pending-bg' : 'text-fc-pending'
                    }`}
                  />
                ) : (
                  <Circle
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-fc-selected' : 'text-fc-selected-border'
                    }`}
                  />
                )}
                <span className="max-w-[180px] truncate">{sec.title}</span>

                {secHasAudio && !locked ? (
                  <Headphones
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-fc-selected' : 'text-fc-primary'
                    }`}
                    aria-label="Chương có Audio"
                  />
                ) : null}

                {sub?.reading_wpm && sub.reading_wpm > 0 ? (
                  <span
                    className={`px-1.5 py-0.5 rounded text-xs font-extrabold tabular-nums shrink-0 ${
                      active
                        ? 'bg-fc-success/25 text-fc-success-bg'
                        : 'bg-fc-success-bg text-fc-success-ink border border-fc-success/30'
                    }`}
                    title={`Tốc độ đọc: ${sub.reading_wpm} WPM`}
                  >
                    ⚡{sub.reading_wpm}
                  </span>
                ) : null}

                {hasUnreadFeedback ? (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-xs font-extrabold shrink-0 ${
                      active ? 'bg-fc-primary text-white' : 'bg-fc-primary text-white'
                    }`}
                  >
                    💬 Mới
                  </span>
                ) : null}

                {isSubmissionRedoPendingForStudent(sub) ? (
                  <span
                    className={`px-1.5 py-0.5 rounded text-xs font-bold shrink-0 ${
                      active
                        ? 'bg-fc-pending/30 text-fc-pending-bg'
                        : 'bg-fc-pending-bg text-fc-pending'
                    }`}
                  >
                    Cần sửa lại
                  </span>
                ) : isSubmissionRedoResubmitted(sub) ? (
                  <span
                    className={`px-1.5 py-0.5 rounded text-xs font-bold shrink-0 ${
                      active
                        ? 'bg-fc-error/30 text-fc-error-bg'
                        : 'bg-fc-error-bg text-fc-error'
                    }`}
                  >
                    Đã gửi lại
                  </span>
                ) : isReadingSubmissionCompletedByStudent(sub) &&
                  resolveReadingReference(bookDetail.book, sec, secActivities.length) ? (
                  <span className="text-xs font-semibold">Đã đọc</span>
                ) : sub?.status === 'reviewed' ? (
                  <span
                    className={`px-1.5 py-0.5 rounded text-xs font-bold shrink-0 ${
                      active
                        ? 'bg-fc-success/25 text-fc-success-bg'
                        : 'bg-fc-success-bg text-fc-success-ink'
                    }`}
                  >
                    GV đã chấm
                  </span>
                ) : sub && isReadingSubmissionCompletedByStudent(sub) ? (
                  <span
                    className={`px-1.5 py-0.5 rounded text-xs font-bold shrink-0 tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : sub.grading_status === 'pending_review'
                          ? 'bg-fc-pending-bg text-fc-pending border border-fc-pending/30'
                          : 'bg-fc-selected text-fc-hover'
                    }`}
                  >
                    {sub.grading_status === 'pending_review'
                      ? sub.auto_total > 0
                        ? `${sub.auto_score}/${sub.auto_total} · Chờ nhận xét`
                        : 'Chờ nhận xét'
                      : sub.auto_total > 0
                        ? `${sub.auto_score}/${sub.auto_total}`
                        : 'Đã nộp'}
                  </span>
                ) : sub?.status === 'in_progress' ? (
                  <span
                    className={`px-1.5 py-0.5 rounded text-xs font-semibold shrink-0 ${
                      active
                        ? 'bg-fc-pending/25 text-fc-pending-bg'
                        : 'bg-fc-pending-bg text-fc-pending'
                    }`}
                  >
                    Đang làm
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

        );
        if (referencePage && activeSection) {
          return <ReferenceReader key={activeSection.id} reference={referencePage} book={bookDetail.book.title}
            font={reviewFont} onFont={changeReviewFont} onBack={goBack}
            read={isSubmittedView} saving={submitting} onRead={() => void handleSubmitSection()}
            onNext={nextReadable ? () => openReadingSection(nextReadable.id) : undefined}
            onLookup={lookupSelection} toast={selToast}
            contents={<ReadingPaperMenu detailsRef={bookMenuRef} onOpenChange={setBookTocOpen}>
              <div id={bookTocId} className="edition-toc-body">{bookContents}</div>
            </ReadingPaperMenu>} />;
        }
        const activeSaveState = activeSectionId ? draftSaveStateBySec[activeSectionId] ?? 'idle' : 'idle';
        const showSaveInMapBar = Boolean(canJump && splitLayoutChoice !== 'story_full');
        const renderSaveStatusNode = () => {
          if (!isSubmittedView && activeSaveState === 'error') {
            return (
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
            );
          }
          return (
            <div className="book-status" role="status" data-save-state={activeSaveState}>
              {(lastAutoSavedAt || isSubmittedView) && activeSaveState !== 'saving' && <CloudCheck size={16} aria-hidden />}
              <span>
                {isSubmittedView
                  ? 'Đã nộp'
                  : activeSaveState === 'saving'
                    ? 'Đang lưu...'
                    : lastAutoSavedAt
                      ? (retrying ? 'Lưu trên máy · ' : 'Đã lưu · ') + lastAutoSavedAt
                      : ''}
              </span>
            </div>
          );
        };
        return isWorksheet ? bookContents : (
          <div className="edition-spine">
            {!preview && <button
              type="button"
              data-testid="reading-back-to-shelf-btn"
              onClick={goBack}
              className="edition-back-btn"
              aria-label="Quay về Tủ sách Đọc mở rộng"
            >
              <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
              <span>Tủ sách</span>
            </button>}
            <ReadingPaperTitle title={bookDetail.book.title} onBack={preview ? undefined : goBack} />
            {!preview && !showSaveInMapBar && renderSaveStatusNode()}
            <button
              type="button"
              ref={toolsTrigger}
              className="edition-mobile-tools-btn"
              aria-label="Cỡ chữ và tiện ích"
              aria-haspopup="dialog"
              aria-expanded={mobileToolsOpen}
              onClick={() => setMobileToolsOpen(true)}
            >
              <span aria-hidden="true">Aa</span>
            </button>
            <div className="edition-reader-tools" ref={setPaperTools} />
            {preview && activeActivities.length > 0 && (
              <button type="button" className="edition-answer-toggle" aria-pressed={previewKeys}
                onClick={() => {
                  preview.setShowKeys(!previewKeys);
                  setMobilePane('exercises');
                }}>
                {previewKeys ? 'Ẩn đáp án' : 'Hiện đáp án'}
              </button>
            )}
            {!preview && <>
            <ReadingPaperMenu detailsRef={bookMenuRef} onOpenChange={setBookTocOpen}>
              <div className="edition-menu-actions">
                <button type="button" onClick={() => { if (bookMenuRef.current) bookMenuRef.current.open = false; setInsightsModalTab('analytics'); }}>
                  <BarChart3 aria-hidden className="size-4" />Tiến độ WPM
                  {bookAvgWpm > 0 ? ` · ${bookAvgWpm}` : ''}
                </button>
                <button type="button" onClick={() => { if (bookMenuRef.current) bookMenuRef.current.open = false; setInsightsModalTab('vault'); }}>
                  <BookOpen aria-hidden className="size-4" />Kho từ sách ({bookVaultCount})
                </button>
                {activeSection ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (bookMenuRef.current) bookMenuRef.current.open = false;
                      setStudentProposeDraft({
                        word: '',
                        example_sentence: '',
                        source_label: `${bookDetail.book.title} • ${activeSection.title}`,
                      });
                    }}
                  >
                    <Plus aria-hidden className="size-4" />Lưu từ mới
                  </button>
                ) : null}
              </div>
              {bookActivityProgress && bookActivityProgress.total > 0 && (
                <button type="button" className="book-activity-overview" data-testid="book-activity-progress"
                  aria-expanded={bookTocOpen} aria-controls={bookTocId} onClick={openBookProgress}>
                  <span className="book-activity-open-label">
                    Đã nộp {bookActivityProgress.submitted}/{bookActivityProgress.total} hoạt động
                  </span>
                  <span aria-hidden="true" className="book-activity-overview-track"
                    style={{ '--activity-progress': `${bookActivityProgress.submitted / bookActivityProgress.total * 100}%` } as React.CSSProperties} />
                  <span className="book-activity-overview-detail">Xem từng phần <ChevronRight aria-hidden="true" /></span>
                </button>
              )}
              <div id={bookTocId} className="edition-toc-body">
                {bookContents}
              </div>
            </ReadingPaperMenu>
            <button
              type="button"
              className="edition-fullscreen-btn"
              data-testid="reading-fullscreen-toggle"
              aria-pressed={isReadingFullscreen}
              aria-label={isReadingFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
              title={isReadingFullscreen ? 'Thoát toàn màn hình (Esc)' : 'Toàn màn hình đọc bài'}
              onClick={toggleReadingFullscreen}
            >
              {isReadingFullscreen ? (
                <Minimize2 className="size-4 shrink-0" aria-hidden="true" />
              ) : (
                <Maximize2 className="size-4 shrink-0" aria-hidden="true" />
              )}
              <span className="hidden md:inline">{isReadingFullscreen ? 'Thu gọn' : 'Toàn màn hình'}</span>
            </button>
            </>}
          </div>
        );
      })()}

      {/* Main Workspace: Split-Screen Left (Story + Images) / Right (Exercises) */}
      <section className="space-y-4" ref={sectionContentRef}>
        {activeSection && !referencePage ? (
          (() => {
            const hasStoryPanel =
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
            const isSplitLayout = sectionState.isSplitLayout;
            const storyOnly = hasStoryPanel && splitLayoutChoice === 'story_full';

            const redoBannerNode =
              isSubmittedView && isActiveRedoPending && !navigationRows.some(row => row.rewrite) ? (
                <div className="p-4 sm:p-5 rounded-2xl bg-fc-pending-bg/90 border-2 border-fc-pending/30 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="inline-flex items-center gap-1.5 text-sm sm:text-base font-extrabold text-fc-pending">
                      <RotateCcw className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0" />
                      <span>Thầy/cô yêu cầu em xem lỗi &amp; gõ lại câu đúng bên dưới</span>
                    </div>
                    <p className="text-sm text-fc-pending leading-relaxed">
                      <ExerciseInstruction key={activeSection.id}
                        en="Compare the mistakes marked in red with the corrections in green. Type each corrected sentence in full."
                        vi="Đối chiếu chữ sai gạch đỏ với câu chuẩn màu xanh ngọc rồi tự gõ lại từng câu hoàn chỉnh." />
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={submittingRedo}
                    onClick={() => void handleSubmitRedoRewrites()}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[var(--fc-study-pending)] hover:brightness-110 text-white text-sm font-bold shadow-xs shrink-0 disabled:opacity-50 transition-all"
                  >
                    <Send className="w-4 h-4" />
                    <span>{submittingRedo ? 'Đang gửi...' : 'Gửi lại bản sửa cho Thầy/Cô'}</span>
                  </button>
                </div>
              ) : null;

            const activeNotif =
              feedbackNotifications.find(
                (n) =>
                  isReadingFeedbackModule(n.module_type) &&
                  ((activeSub && n.source_id === activeSub.id) ||
                    n.section_key === activeSection.id)
              ) ?? null;
            const extractedNoteSummary = activeSub
              ? extractReadingFeedbackPreview(
                  activeSub.teacher_feedback,
                  activeSub.teacher_item_notes as Record<string, unknown>
                )
              : '';
            const hasStructuredItemNotes = Boolean(
              activeSub?.teacher_item_notes &&
                Object.entries(activeSub.teacher_item_notes).some(
                  ([k, v]) => (!k.startsWith('__') || k.startsWith('__q__')) && Boolean(v)
                )
            );
            const isFeedbackPublished = activeSub?.grading_status !== 'pending_review' && (
              activeSub?.status === 'reviewed' ||
              activeSub?.grading_status === 'teacher_graded' ||
              Boolean(activeNotif));
            const hasTeacherFeedbackBox =
              isFeedbackPublished &&
              (Boolean(activeSub) || Boolean(activeNotif)) &&
              (Boolean(activeSub?.teacher_feedback?.trim()) ||
                Boolean(extractedNoteSummary) ||
                hasStructuredItemNotes ||
                Boolean(activeNotif));

            const feedbackTrackerSourceId =
              activeSub?.id ?? activeNotif?.source_id ?? '';
            const feedbackDisplayText =
              activeSub?.teacher_feedback?.trim() ||
              extractedNoteSummary ||
              activeNotif?.summary_preview?.trim() ||
              (hasStructuredItemNotes
                ? 'Thầy/cô đã để lại góp ý chi tiết ở từng câu hỏi bên dưới.'
                : '');

            const teacherFeedbackNode =
              hasTeacherFeedbackBox && (activeSub || activeNotif) ? (
                <div
                  ref={feedbackBoxRef}
                  data-testid="reading-teacher-feedback-box"
                  className={`fc-evidence-bar rounded-2xl bg-[var(--fc-study-success-bg)] border transition-all duration-300 shadow-2xs overflow-hidden ${
                    highlightFeedbackRing
                      ? 'border-[var(--fc-study-primary)] ring-4 ring-fc-primary/30'
                      : 'border-[var(--fc-study-success)]/30'
                  }`}
                >
                  <button
                    type="button"
                    data-testid="reading-teacher-feedback-toggle"
                    aria-expanded={teacherFeedbackOpen}
                    onClick={() => setTeacherFeedbackOpen((prev) => !prev)}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--fc-study-success)]/[0.04] transition-colors"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <MessageSquareQuote className="w-5 h-5 text-[var(--fc-study-success)] shrink-0" aria-hidden="true" />
                      <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--fc-study-success-ink)] truncate">
                        {activeSub?.teacher_feedback?.trim()
                          ? 'Nhận xét tổng kết của Thầy/Cô'
                          : 'Nhận xét từ Thầy/Cô cho bài làm này'}
                      </span>
                      {activeNotif && !activeNotif.seen_at ? (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-primary)] text-white text-xs font-extrabold shrink-0">
                          Mới
                        </span>
                      ) : null}
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--fc-study-success-ink)] shrink-0">
                      <span>{teacherFeedbackOpen ? 'Thu gọn' : 'Xem nhận xét'}</span>
                      {teacherFeedbackOpen ? (
                        <ChevronUp className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      )}
                    </span>
                  </button>
                  {teacherFeedbackOpen ? (
                    <div className="px-5 pb-5 space-y-2 border-t border-[var(--fc-study-success)]/15 pt-3">
                      {feedbackDisplayText ? (
                        <p className="text-[16px] sm:text-[17px] leading-[1.7] text-[var(--fc-ui-text)] whitespace-pre-line font-medium">
                          {feedbackDisplayText}
                        </p>
                      ) : null}

                      {feedbackTrackerSourceId && student ? (
                        <FeedbackReadTracker
                          studentId={student.id}
                          moduleType={activeNotif?.module_type ?? 'reading'}
                          sourceId={feedbackTrackerSourceId}
                          notification={activeNotif}
                          onUpdated={onFeedbackReceiptUpdated}
                          onNotify={onNotify}
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null;

            const characterSections = bookDetail.sections.filter(
              (s) =>
                isCharacterOrIntroSection(s) && Boolean(s.content_markdown?.trim())
            );

            const exerciseSections = activeActivities.length > 0
                    ? visibleActivities.map((act, idx) => {
                        const story = isSubmittedView ? undefined : sentenceStories.get(act.id);
                        const conversation = conversations.get(act.id);
                        const context = readingContexts.get(act.id);
                        const linkedQuestions = questionPairs.get(act.id) ?? null;
                        const rendererMode = previewKeys ? 'preview' : isSubmittedView ? 'review' : 'taking';
                        const displayVal = currentSectionAnswers[act.id];
                        const movedPassage = beforeReadingEnabled ? getBeforeReadingPassage(act) : undefined;
                        const sameReadingBox = act.activity_type === 'short_answer' && !!reference &&
                          (act.payload as ShortAnswerPayload).reading_box?.text?.trim() === reference;
                        const navGroup = canJump ? navigationGroups.find(group => group.id === act.id) : undefined;
                        const navLabels = new Map(navGroup?.rows.flatMap(row =>
                          row.itemId === null ? [] : [[row.itemId, row.label] as const]));
                        const isActExplainOpen =
                          expandedActivityExplanations[act.id] ?? showAllExplanations;

                        return {
                          id: act.id,
                          label: conversation?.title || story?.title || (context?.kind === 'opinion' && context.title) || act.title?.trim() || `Phần ${idx + 1}`,
                          content: (
                            <div
                              data-reading-nav-activity={canJump ? act.id : undefined}
                              onFocusCapture={navGroup ? event => {
                                if (event.target.closest('.reading-feedback-link, .reading-feedback-dialog')) return;
                                const id = event.target.closest<HTMLElement>('[data-reading-nav-anchor]')?.dataset.readingNavAnchor;
                                const row = navGroup.rows.find(item => item.itemId === (id ?? null));
                                if (row && row !== selectedRow) {
                                  setNavSelection({ section: activeSection.id, key: readingNavKey(row), request: 0 });
                                }
                              } : undefined}
                              data-reading-nav-active={stepByQuestion && navGroup ? act.id === selectedRow?.activityId : undefined}
                              tabIndex={canJump ? -1 : undefined}
                              style={
                                isSubmittedView
                                  ? {
                                      fontSize:
                                        reviewFont === 'sm'
                                          ? '16px'
                                          : reviewFont === 'lg'
                                            ? '20px'
                                            : '18px',
                                    }
                                  : undefined
                              }
                            >
                              {isSubmittedView && navGroup &&
                                (visibleActivities.length > 1 || navGroup.manual || navGroup.rows.every(row => row.unscored)) &&
                                <ReadingActivityResult group={navGroup} onFeedback={selectNavigationRow} />}
                              {!isWorksheet && <ReadingChapterLookup activity={act} sections={bookDetail.sections}
                                title={bookDetail.book.title} />}
                              <ReadingActivityRenderer
                                key={act.id}
                                reviewEvidence={isSubmittedView && !isWorksheet && activeActivities.length === 1 && !isActiveRedoPending
                                  ? evidenceMarksBySec[activeSection.id] ?? [] : undefined}
                                separateModel={Boolean(reference && model && act.id === writing?.id)}
                                activity={linkedActivityPresentation(movedPassage?.instruction ? { ...act, instruction: movedPassage.instruction } : act, linkedQuestions)}
                                linkedAnswers={linkedQuestions?.choiceId === act.id ? {
                                  responses: linkedAnswerValues(linkedQuestions, currentSectionAnswers[linkedQuestions.answerId]),
                                  onChange: (itemId, response) => handleActivityAnswerChange(
                                    linkedQuestions.answerId,
                                    updateLinkedAnswer(linkedQuestions, currentSectionAnswers[linkedQuestions.answerId], itemId, response)
                                  ),
                                } : undefined}
                                itemNavigation={navGroup ? {
                                  labels: navLabels,
                                  page: pageQuestions ? pageStart / 3 : undefined,
                                  activeItemId: selectedRow?.activityId === act.id ? selectedRow.itemId : null,
                                  standalone: stepByQuestion && selectedRow?.activityId === act.id && Boolean(selectedRow.standalone),
                                } : undefined}
                                presentation={!isWorksheet ? 'paper' : undefined}
                                mode={rendererMode}
                                showAnswerPreview={previewKeys}
                                showTeacherSamples={previewKeys}
                                readingContext={context}
                                conversation={conversation ? {
                                  exercise: conversation,
                                  bookTitle: bookDetail.book.title,
                                  sectionTitle: activeSection.title,
                                  onCheck: answer => preview ? preview.checkDialogue(conversation.id, answer)
                                    : dataService.checkReadingDialogue(pin, bookDetail.book.id, conversation.id, answer),
                                  review: isSubmittedView || previewKeys,
                                  preview: previewKeys,
                                  onChange: answer => saveSectionAnswers({
                                    ...currentSectionAnswers,
                                    [conversation.id]: answer.order,
                                    [conversation.speakerId]: answer.names,
                                  }),
                                } : undefined}
                                sentenceStory={story ? {
                                  story,
                                  onChange: change => saveSectionAnswers(changeStory(currentSectionAnswers, story, change)),
                                } : undefined}
                                sentenceFlow={flowFor(act.id, id => {
                                  const group = navigationGroups.find(item => item.id === id);
                                  const row = group?.rows.find(item => !item.answered) ?? group?.rows[0];
                                  if (row) selectNavigationRow(row);
                                })}
                                bookId={bookDetail.book.id}
                                bookTitle={bookDetail.book.title}
                                sectionTitle={activeSection.title}
                                studentId={student?.id}
                                studentName={student?.name}
                                value={displayVal}
                                onChange={previewKeys ? undefined : (next) => handleActivityAnswerChange(act.id, next)}
                                teacherItemNote={isFeedbackPublished ? getActivityGeneralNote(activeSub?.teacher_item_notes, act.id)
                                  || navGroup?.evaluation?.comment : undefined}
                                teacherItemNotes={isFeedbackPublished ? activeSub?.teacher_item_notes : undefined}
                                citationSource={{ sectionId: activeSection.id, bookTitle: bookDetail.book.title, sectionTitle: activeSection.title, contentMarkdown: activeSection.content_markdown ?? '' }}
                                submissionStatus={activeSub?.status}
                                submissionGradingStatus={activeSub?.grading_status}
                                manualEvaluation={activeSub?.manual_evaluations?.[act.id]}
                                remediationState={(() => {
                                  const raw =
                                    activeSub?.answers?.[
                                      getMultiSelectRemediationAnswerKey(act.id)
                                    ];
                                  return isMultiSelectRemediationState(raw) ? raw : null;
                                })()}
                                savingRemediation={savingRemediationActId === act.id}
                                externalSelectedEvidence={
                                  pickedEvidenceSignal &&
                                  pickedEvidenceSignal.activityId === act.id
                                    ? {
                                        itemId: pickedEvidenceSignal.itemId,
                                        text: pickedEvidenceSignal.text,
                                        nonce: pickedEvidenceSignal.nonce,
                                      }
                                    : null
                                }
                                onActiveEvidenceTargetChange={(itemId) =>
                                  setActiveEvidenceTarget(
                                    itemId ? { activityId: act.id, itemId } : null
                                  )
                                }
                                activeEvidenceItemId={
                                  activeEvidenceTarget?.activityId === act.id
                                    ? activeEvidenceTarget.itemId
                                    : null
                                }
                                retryRequestItemId={
                                  retryRequest?.activityId === act.id
                                    ? retryRequest.itemId
                                    : null
                                }
                                onRetryConsumed={() => setRetryRequest(null)}
                                onJumpToEvidence={
                                  hasStoryPanel ? handleJumpToEvidence : undefined
                                }
                                sectionPassage={activeSectionPlainPassage}
                                passageInWorksheetPane={Boolean(worksheetPassage || movedPassage || sameReadingBox)}
                                onQuickSaveVocabWord={(draft) =>
                                  setStudentProposeDraft({
                                    word: draft.word,
                                    meaning: draft.meaning,
                                    example_sentence: draft.exampleSentence ?? '',
                                    source_label: `${bookDetail.book.title} • ${activeSection.title}`,
                                  })
                                }
                                onSaveMultiSelectRemediation={(nextState) =>
                                  handleSaveMultiSelectRemediation(act.id, nextState)
                                }
                                trueFalseReasons={normalizeTrueFalseReasonsMap(
                                  currentSectionAnswers[getTrueFalseReasonAnswerKey(act.id)]
                                )}
                                onTrueFalseReasonsChange={previewKeys ? undefined : (nextReasons) =>
                                  handleActivityAnswerChange(
                                    getTrueFalseReasonAnswerKey(act.id),
                                    nextReasons
                                  )
                                }
                                isRedoRequired={isActiveRedoPending}
                                redoDrafts={redoDrafts}
                                onRedoDraftChange={(compositeKey, val) =>
                                  setRedoDrafts((prev) => ({
                                    ...prev,
                                    [compositeKey]: val,
                                  }))
                                }
                                onBlockedPaste={() =>
                                  onNotify?.(
                                    'Em hãy tự gõ câu bằng lời của mình để ghi nhớ cấu trúc sâu hơn nhé!',
                                    'info'
                                  )
                                }
                                explanationOpen={isSubmittedView ? isActExplainOpen : undefined}
                                onToggleExplanation={
                                  isSubmittedView
                                    ? () =>
                                        setExpandedActivityExplanations((prev) => ({
                                          ...prev,
                                          [act.id]: !isActExplainOpen,
                                        }))
                                    : undefined
                                }
                              />
                            </div>
                          ),
                        };
                      })
                    : [
                        {
                          id: 'empty-act',
                          label: 'Nội dung',
                          content: (
                            <div className="text-[15.5px] text-[var(--fc-ui-muted)]">
                              Mục này chưa có câu hỏi hoạt động kèm theo.
                            </div>
                          ),
                        },
                      ];

            const practiceHeading = !isWorksheet ? <PracticeHeading section={activeSection}
                  title={activeSection.category === 'chapter_check' && isSplitLayout ? 'Bài tập đọc hiểu' : activeSection.title}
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
            const exerciseBar = canJump && !storyOnly && (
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
                {hasStoryPanel && !beforeReadingEnabled && <span className="reading-nav-position">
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

            const currentRowIndex = selectedRow
              ? navigationRows.findIndex((r) => readingNavKey(r) === readingNavKey(selectedRow))
              : -1;
            const prevNavRow = currentRowIndex > 0 ? navigationRows[currentRowIndex - 1] : undefined;
            const nextNavRow =
              currentRowIndex >= 0 && currentRowIndex < navigationRows.length - 1
                ? navigationRows[currentRowIndex + 1]
                : undefined;
            const isSectionReviewConfirmed = Boolean(reviewConfirmedBySection[activeSection.id]);
            const notice = !isWorksheet && !isSubmittedView && activeActivities.some(a => isManualReadingGradingMode(a.grading_mode))
              ? 'Giáo viên sẽ nhận xét phần viết sau khi em nộp bài.' : undefined;
            const activeStory = !isSubmittedView && selectedRow ? sentenceStories.get(selectedRow.activityId) : undefined;
            const activeConversation = !isSubmittedView && selectedRow && !selectedRow.answered
              ? conversations.get(selectedRow.activityId) : undefined;
            const placedTurns = activeConversation ? withOpening(activeConversation, activeConversation.answer).order.length : 0;
            const remainingSentences = activeStory?.rows.filter(row => !completeSentence(row)).length;

            const continuation = reviewPath && (
              <ReadingContinuation next={reviewPath.next} onNext={openJourneyNext}
                onExit={goBack} onContents={openBookProgress} />
            );
            const actionFooterNode = previewKeys ? null : (
              <div
                className="bg-white border border-fc-divider rounded-2xl p-3 sm:px-4 flex flex-wrap items-center justify-between gap-2.5"
                data-reading-review={reviewPath ? true : undefined}
                data-paper-footer={!isWorksheet || undefined}
                data-question-actions={(!isWorksheet && hasActivities && !isSubmittedView && canJump) || undefined}
                data-cta-state={
                  isSubmittedView
                    ? 'submitted'
                    : blanks.length === 0
                      ? isSectionReviewConfirmed
                        ? 'checked'
                        : 'complete'
                      : nextNavRow
                        ? 'in_progress'
                        : 'has_blank'
                }
              >
                {continuation}
                {notice && !missingCorrection && (!canJump || (!blanks.length && isSectionReviewConfirmed)) &&
                  <p className="basis-full text-sm text-fc-muted" role="status">{notice}</p>}
                {!hasActivities ? (
                  !isSubmittedView ? (
                    <>
                      <span className="text-xs text-fc-muted">
                        Mục đọc tham khảo — không cần làm bài tập ở phần này.
                      </span>
                      <div className="flex flex-wrap items-center gap-2 ml-auto">
                        {nextReadable ? (
                          <button
                            type="button"
                            onClick={() => openReadingSection(nextReadable.id)}
                            className="reading-skip-to-next inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-fc-workspace hover:bg-fc-divider text-xs sm:text-sm font-bold text-fc-text"
                          >
                            <span>Bỏ qua, xem: {nextReadable.title}</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() =>
                            void handleSubmitSection({
                              advanceToSectionId: nextReadable?.id ?? null,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-fc-primary hover:bg-fc-hover text-xs sm:text-sm font-extrabold text-white shadow-xs disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>
                            {submitting
                              ? 'Đang lưu...'
                              : nextReadable
                                ? 'Đánh dấu đã đọc & Tiếp tục'
                                : 'Đánh dấu đã đọc'}
                          </span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-fc-success-bg border border-fc-success/30 text-xs sm:text-sm font-bold text-fc-success-ink">
                        <CheckCircle2 className="w-4 h-4 text-fc-success" />
                        <span>Đã đọc xong mục này</span>
                      </span>
                      {isWorksheet && nextReadable ? (
                        <button
                          type="button"
                          onClick={() => openReadingSection(nextReadable.id)}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-fc-primary hover:bg-fc-hover text-xs sm:text-sm font-extrabold text-white ml-auto"
                        >
                          <span>Mục tiếp theo: {nextReadable.title}</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      ) : null}
                    </>
                  )
                ) : !isSubmittedView ? (
                  <>
                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                      {canJump && (
                        <button
                          type="button"
                          disabled={!prevNavRow}
                          aria-label="Câu trước"
                          title="Câu trước"
                          onClick={() => prevNavRow && selectNavigationRow(prevNavRow)}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 px-2.5 sm:px-3.5 rounded-[var(--fc-radius-button)] border border-fc-divider bg-white hover:bg-fc-workspace text-sm font-semibold text-fc-text disabled:opacity-45 shrink-0"
                        >
                          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="reading-prev-label hidden sm:inline">Câu trước</span>
                        </button>
                      )}
                      {!preview && <button
                        type="button"
                        disabled={savingDraft || submitting}
                        aria-label={savingDraft ? 'Đang lưu nháp' : 'Lưu nháp'}
                        title={savingDraft ? 'Đang lưu nháp' : 'Lưu nháp'}
                        onClick={() => void handleSaveDraftManual()}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 px-2.5 min-[360px]:px-3 sm:px-3.5 rounded-[var(--fc-radius-button)] bg-fc-workspace hover:bg-fc-divider text-sm font-semibold text-fc-text disabled:opacity-50 shrink-0"
                      >
                        <Save className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="reading-draft-label hidden sm:inline">{savingDraft ? 'Đang lưu...' : 'Lưu nháp'}</span>
                        <span className="hidden min-[360px]:inline sm:hidden">{savingDraft ? 'Lưu...' : 'Lưu'}</span>
                      </button>}
                      {canJump && !missingCorrection && blanks.length > 0 && (
                        <span className="hidden sm:inline-flex">
                          <CheckBeforeSubmit
                            notice={notice} missing={blanks.length}
                            disabled={submitting}
                            subtle
                            label={`Còn ${blanks.length} chưa làm`}
                            onReturn={() => selectNavigationRow(blanks[0])}
                            onSubmit={() => void handleSubmitSection()}
                          />
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 ml-auto">
                      {missingCorrection ? (
                        <button type="button" data-testid="reading-primary-cta"
                          className="fc-button min-h-11 px-4 font-semibold" data-variant="primary"
                          onClick={goToCorrection}>Sửa câu False</button>
                      ) : activeConversation ? (
                        <button type="button" data-testid="reading-primary-cta"
                          className="fc-button min-h-11 px-4 font-semibold" data-variant="primary"
                          onClick={() => {
                            const board = navWorkspace.current?.querySelector<HTMLElement>(
                              '[data-reading-nav-activity="' + CSS.escape(activeConversation.id) + '"] .dialogue-exercise'
                            );
                            const button = board?.querySelector<HTMLButtonElement>('[data-missing-name] button, .de-bank .de-roles button')
                              ?? board?.querySelector<HTMLButtonElement>('.de-bank .de-pick')
                              ?? board?.querySelector<HTMLButtonElement>('[data-dialogue-return]');
                            button?.focus({ preventScroll: true });
                            button?.scrollIntoView({ block: 'center' });
                          }}>
                          {placedTurns < activeConversation.lines.length
                            ? 'Chọn lượt ' + (placedTurns + 1) : 'Điền tên còn thiếu'}
                        </button>
                      ) : canJump && blanks.length > 0 ? (
                        activeStory && !selectedRow.answered && !nextNavRow && blanks.length === 1 ? (
                          <span className="text-sm font-semibold text-fc-muted">
                            {remainingSentences ? `Còn ${remainingSentences} câu cần ghép` : 'Xếp các câu theo thứ tự'}
                          </span>
                        ) : nextNavRow ? (
                          <button
                            type="button"
                            data-testid="reading-primary-cta"
                            onClick={() => selectNavigationRow(nextNavRow)}
                            className={`inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] text-sm font-semibold whitespace-nowrap ${
                              activeStory && !selectedRow.answered
                                ? 'bg-fc-workspace hover:bg-fc-divider text-fc-text'
                                : 'bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white'
                            }`}
                          >
                            <span>{activeStory
                              ? selectedRow.answered ? 'Bài tiếp theo' : 'Để sau'
                              : 'Câu tiếp theo'}</span>
                            <ArrowRight className="w-4 h-4" aria-hidden="true" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid="reading-primary-cta"
                            onClick={() => selectNavigationRow(blanks[0])}
                            className="inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-semibold text-white whitespace-nowrap"
                          >
                            <span>Đến câu chưa làm</span>
                            <ArrowRight className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )
                      ) : canJump && !isSectionReviewConfirmed ? (
                        <button
                          type="button"
                          data-testid="reading-primary-cta"
                          onClick={() => {
                            setReviewConfirmedBySection((prev) => ({
                              ...prev,
                              [activeSection.id]: true,
                            }));
                            if (navigationRows[0]) selectNavigationRow(navigationRows[0]);
                          }}
                          className="inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-semibold text-white whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          <span>Kiểm tra bài</span>
                        </button>
                      ) : canJump ? (
                        <CheckBeforeSubmit
                          notice={notice} missing={blanks.length}
                          disabled={submitting}
                          label={preview ? "Nộp thử" : "Nộp bài"}
                          onReturn={() => blanks[0] && selectNavigationRow(blanks[0])}
                          onSubmit={() => void handleSubmitSection()}
                        />
                      ) : (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleSubmitSection()}
                          className="inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-semibold text-white whitespace-nowrap disabled:opacity-50"
                        >
                          <Send className="w-4 h-4" aria-hidden="true" />
                          <span>{submitting ? 'Đang nộp...' : preview ? 'Nộp thử' : 'Nộp bài'}</span>
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    {!isActiveRedoPending && (() => {
                      const selectedAct = selectedRow
                        ? activeActivities.find(item => item.id === selectedRow.activityId)
                        : undefined;
                      const canRetrySelected = Boolean(
                        showAnswers &&
                          selectedRow?.reviewStatus === 'needs_fix' &&
                          selectedRow.itemId &&
                          selectedAct &&
                          (selectedAct.activity_type === 'true_false' ||
                            selectedAct.activity_type === 'multiple_choice' ||
                            selectedAct.activity_type === 'inline_choice')
                      );
                      const nextFixRow = showAnswers
                        ? nextNeedsFix(navigationRows, selectedRow)
                        : undefined;

                      if (canRetrySelected && selectedRow?.itemId) {
                        return (
                          <button
                            type="button"
                            data-testid="reading-primary-cta"
                            onClick={() => {
                              setMobilePane('exercises');
                              setRetryRequest({
                                activityId: selectedRow.activityId,
                                itemId: selectedRow.itemId,
                                nonce: Date.now(),
                              });
                              window.requestAnimationFrame(() => {
                                const anchor = navWorkspace.current?.querySelector<HTMLElement>(
                                  `[data-reading-nav-anchor="${selectedRow.itemId}"]`
                                );
                                (anchor ?? document.querySelector('.book-review') ?? navWorkspace.current)
                                  ?.scrollIntoView({ behavior: shouldReduceMotion() ? 'instant' : 'smooth', block: 'nearest' });
                              });
                            }}
                            className="inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-semibold text-white whitespace-nowrap order-last ml-auto"
                          >
                            <RotateCcw className="w-4 h-4" aria-hidden="true" />
                            <span>Thử lại câu này</span>
                          </button>
                        );
                      }
                      if (nextFixRow) {
                        return (
                          <button
                            type="button"
                            data-testid="reading-primary-cta"
                            onClick={() => selectNavigationRow(nextFixRow)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-semibold text-white whitespace-nowrap order-last ml-auto"
                          >
                            <span>Câu cần sửa tiếp theo</span>
                            <ArrowRight className="w-4 h-4" aria-hidden="true" />
                          </button>
                        );
                      }
                      if (preview || reviewPath) return null;
                      if (nextUnlockedSection) {
                        return (
                          <button
                            type="button"
                            data-testid="reading-primary-cta"
                            onClick={() => setActiveSectionId(nextUnlockedSection.id)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-semibold text-white whitespace-nowrap order-last ml-auto"
                          >
                            <span>Mục tiếp theo: {nextUnlockedSection.title}</span>
                            <ArrowRight className="w-4 h-4" aria-hidden="true" />
                          </button>
                        );
                      }
                      return (
                        <button
                          type="button"
                          data-testid="reading-primary-cta"
                          onClick={onExitBook}
                          className="inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-semibold text-white whitespace-nowrap order-last ml-auto"
                        >
                          <span>Về Tủ sách</span>
                          <ArrowRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                      );
                    })()}
                    {preview ? (
                      <button type="button" className="edition-answer-toggle" onClick={() => {
                        preview.resume();
                        setNavSelection(undefined);
                        setMobilePane('exercises');
                      }}>Tiếp tục làm thử</button>
                    ) : multiSelectRemediationInfo.hasAnyRemediation ? (
                      multiSelectRemediationInfo.allRemediationCompleted ? (
                        <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fc-success-bg border border-fc-success/30 text-xs font-extrabold text-fc-success-ink">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Đã hoàn thành sửa lỗi ✓</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const targetActId =
                              multiSelectRemediationInfo.firstPendingActivityId ??
                              multiSelectRemediationInfo.firstActivityId;
                            if (targetActId) {
                              document
                                .getElementById(`ms-remediation-${targetActId}`)
                                ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-fc-pending-bg hover:bg-fc-mark border border-fc-pending/30 text-xs sm:text-sm font-extrabold text-fc-pending transition-colors"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Làm lại: Sửa thông tin &amp; Tìm bằng chứng</span>
                        </button>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const id = activeSection.id;
                          const local = activeBookId && readReadingDraftBackup(activeBookId, retryDraftId(id));
                          if (local) {
                            setDraftAnswersBySec(prev => ({ ...prev, [id]: local.answers }));
                            acknowledgeDraft(id, local.answers);
                          }
                          setRetryingSections(prev => ({ ...prev, [id]: true }));
                          onNotify?.(local ? 'Đã mở bản làm lại lưu trên thiết bị.' : 'Bản làm lại được lưu trên thiết bị này đến khi em nộp.', 'info');
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fc-workspace hover:bg-fc-divider text-xs font-bold text-fc-text"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Chỉnh sửa / Nộp lại mục này</span>
                      </button>
                    )}

                    {isActiveRedoPending ? (
                      <button
                        type="button"
                        disabled={submittingRedo}
                        onClick={() => void handleSubmitRedoRewrites()}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[var(--fc-study-pending)] hover:brightness-110 text-xs sm:text-sm font-extrabold text-white shadow-xs disabled:opacity-50"
                      >
                        <Send className="w-4 h-4" />
                        <span>
                          {submittingRedo
                            ? 'Đang gửi bản sửa...'
                            : 'Gửi lại bản sửa cho Thầy/Cô'}
                        </span>
                      </button>
                    ) : null}
                  </>
                )}
              </div>
            );

            const sectionControlsNode = (
                <div
                  data-book-section
                  className={`bg-white border border-fc-divider rounded-2xl p-4 sm:p-5 flex-wrap items-center justify-between gap-3 ${
                    !isWorksheet && !isSubmittedView ? 'hidden' : 'flex'
                  }`}
                >
                  {isWorksheet && (
                    <div>
                      <div className="text-xs font-extrabold uppercase tracking-wider text-fc-primary">Phiếu bài tập</div>
                      <h2 className="text-lg font-extrabold text-fc-text">{activeSection.title}</h2>
                    </div>
                  )}
                  {isSubmittedView && activeSub ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {(isWorksheet || showAnswers) && activeSub.auto_total > 0 ? (
                        <span className="px-3 py-1 rounded-full bg-fc-success-bg border border-fc-success/30 text-xs font-extrabold text-fc-success-ink tabular-nums">
                          Điểm tự động: {activeSub.auto_score}/{activeSub.auto_total}
                        </span>
                      ) : null}
                      {activeSub.reading_wpm && activeSub.reading_wpm > 0 ? (
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-fc-selected border border-fc-selected-border text-xs font-extrabold text-fc-pressed tabular-nums">
                          <Gauge className="w-3.5 h-3.5" />
                          <span>{activeSub.reading_wpm} WPM</span>
                        </span>
                      ) : null}
                      {(isWorksheet || isActiveRedoResubmitted) && activeActivities.some((a) => isManualReadingGradingMode(a.grading_mode)) ? (
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-bold border ${
                            isActiveRedoPending
                              ? 'bg-fc-pending-bg border-fc-pending/30 text-fc-pending'
                              : isActiveRedoResubmitted
                                ? 'bg-fc-selected border-fc-selected-border text-fc-pressed'
                                : activeSub.status === 'reviewed' ||
                                    activeSub.grading_status === 'teacher_graded'
                                  ? 'bg-fc-success-bg border-fc-success/30 text-fc-success-ink'
                                  : 'bg-fc-pending-bg border-fc-pending/30 text-fc-pending'
                          }`}
                        >
                          {isActiveRedoPending
                            ? '↺ Thầy/Cô nhắc em gõ lại câu cần sửa'
                            : isActiveRedoResubmitted
                              ? '✓ Đã gửi câu sửa lại cho Thầy/Cô'
                              : activeSub.status === 'reviewed' ||
                                  activeSub.grading_status === 'teacher_graded'
                                ? '✓ Giáo viên đã chấm & nhận xét'
                                : '⏳ Chờ giáo viên chấm tự luận'}
                        </span>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => {
                          const next = !showAllExplanations;
                          setShowAllExplanations(next);
                          setExpandedActivityExplanations({});
                        }}
                        className={`${isWorksheet ? 'inline-flex' : 'hidden lg:inline-flex'} items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold border transition-colors ${
                          showAllExplanations
                            ? 'bg-fc-selected text-fc-pressed border-fc-selected-border'
                            : 'bg-white text-fc-text border-fc-divider hover:bg-fc-workspace'
                        }`}
                      >
                        {showAllExplanations ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Ẩn tất cả giải thích</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Hiện tất cả giải thích</span>
                          </>
                        )}
                      </button>

                      <div className={`${isWorksheet ? 'inline-flex' : 'hidden lg:inline-flex'} items-center gap-1 bg-fc-workspace p-0.5 rounded-lg border border-fc-divider`}>
                        {([['sm', 'A-'], ['md', 'Mặc định'], ['lg', 'A+']] as const).map(
                          ([k, lbl]) => (
                            <button
                              key={k}
                              type="button"
                              aria-pressed={reviewFont === k}
                              onClick={() => changeReviewFont(k)}
                              className={`px-2 py-0.5 rounded text-xs font-bold ${
                                reviewFont === k
                                  ? 'bg-white text-fc-hover shadow-xs'
                                  : 'text-fc-muted'
                              }`}
                            >
                              {lbl}
                            </button>
                          )
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setStudentProposeDraft({
                            word: '',
                            example_sentence: '',
                            source_label: `${bookDetail.book.title} • ${activeSection.title}`,
                          })
                        }
                        className={`${isWorksheet ? 'inline-flex' : 'hidden lg:inline-flex'} items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold bg-fc-selected text-fc-hover border border-fc-selected-border hover:bg-fc-selected transition-colors`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isWorksheet ? 'Lưu từ mới vào Kho chung' : 'Lưu từ mới'}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className={`${isWorksheet ? 'inline-flex' : 'hidden lg:inline-flex'} items-center gap-1 bg-fc-workspace p-0.5 rounded-lg border border-fc-divider`}>
                        {([['sm', 'A-'], ['md', 'Mặc định'], ['lg', 'A+']] as const).map(
                          ([k, lbl]) => (
                            <button
                              key={k}
                              type="button"
                              aria-pressed={reviewFont === k}
                              onClick={() => changeReviewFont(k)}
                              className={`px-2 py-0.5 rounded text-xs font-bold ${
                                reviewFont === k
                                  ? 'bg-white text-fc-hover shadow-xs'
                                  : 'text-fc-muted'
                              }`}
                            >
                              {lbl}
                            </button>
                          )
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setStudentProposeDraft({
                            word: '',
                            example_sentence: '',
                            source_label: `${bookDetail.book.title} • ${activeSection.title}`,
                          })
                        }
                        className={`${isWorksheet ? 'inline-flex' : 'hidden lg:inline-flex'} items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-fc-selected text-fc-hover border border-fc-selected-border hover:bg-fc-selected transition-colors`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isWorksheet ? 'Lưu từ mới vào Kho chung' : 'Lưu từ mới'}</span>
                      </button>
                      {!preview && <div className="relative inline-flex items-center">
                        <button
                          type="button"
                          data-testid="reading-vocab-hint-btn"
                          aria-expanded={vocabHintOpen}
                          aria-label="Hướng dẫn lưu từ vựng"
                          onClick={() => setVocabHintOpen((v) => !v)}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-fc-divider bg-white text-fc-muted hover:bg-fc-workspace hover:text-fc-primary transition-colors"
                        >
                          <HelpCircle className="w-4 h-4" aria-hidden="true" />
                        </button>
                        {vocabHintOpen && (
                          <div
                            role="tooltip"
                            className="absolute right-0 top-full z-20 mt-1.5 w-64 rounded-xl border border-fc-divider bg-white p-3 text-xs leading-relaxed text-fc-text shadow-lg"
                          >
                            <p>
                              {isWorksheet
                                ? 'Bôi đen từ bất kỳ hoặc bấm nút Lưu từ mới để thêm ngay vào Kho chung & SRS.'
                                : 'Bôi đen một từ tiếng Anh trong bài đọc để lưu nhanh vào Kho từ vựng.'}
                            </p>
                            <button
                              type="button"
                              onClick={dismissVocabHint}
                              className="mt-2 inline-flex min-h-[36px] items-center font-semibold text-fc-primary underline underline-offset-2"
                            >
                              Đã hiểu
                            </button>
                          </div>
                        )}
                      </div>}
                    </div>
                  )}
                </div>
            );
            const storyPanelNode = hasStoryPanel ||
              Boolean(
                resolveEffectiveSectionAudio(
                  activeSection,
                  bookDetail.book.audio_url,
                  bookDetail.sections
                )
              ) ? (
              <div ref={storyContainerRef}>
              <ReadingChapterStoryPanel
                rememberPreferences={!preview}
                vocabCards={vocabCards}
                section={activeSection}
                plainPassage={worksheetPassage}
                paper={!isWorksheet}
                illustration={hasStoryPanel ? artwork : undefined}
                hideIllustrations={hideIllustrations}
                onToggleHideIllustrations={!isWorksheet ? toggleHideIllustrations : undefined}
                toolOutlet={paperTools}
                mobileOutlet={mobileOutlet}
                onDismissTools={() => setMobileToolsOpen(false)}
                settingsContent={!isWorksheet ? sectionControlsNode : undefined}
                onRevealStory={!isWorksheet ? () => setMobilePane('story') : undefined}
                nonCopyableEvidenceLabels={isWorksheet}
                bookAudioUrl={bookDetail.book.audio_url}
                allBookSections={bookDetail.sections}
                characterSections={characterSections}
                evidenceMarks={
                  activeSectionId ? (evidenceMarksBySec[activeSectionId] ?? []) : []
                }
                allowListeningCloze={
                  Boolean(
                    /\blistening\b/i.test(activeSection.title) ||
                      activeActivities.some(
                        (a) =>
                          Boolean(a.payload?.audio_url?.trim()) ||
                          /\blistening\b/i.test(a.title ?? '')
                      )
                  )
                }
                layoutMode={
                  isSplitLayout && splitLayoutChoice !== 'story_full' ? 'split' : 'full'
                }
                splitLayoutChoice={isSplitLayout ? splitLayoutChoice : undefined}
                onChangeSplitLayoutChoice={
                  isSplitLayout ? handleChangeSplitLayoutChoice : undefined
                }
                onQuickSaveGlossaryWord={preview ? undefined : (draft) => {
                  setStudentProposeDraft({
                    word: draft.word,
                    meaning: draft.meaning,
                    example_sentence: draft.exampleSentence,
                    source_label: `${bookDetail.book.title} • ${activeSection.title}`,
                  });
                }}
                savedDurationSeconds={
                  timedReadingBySec[activeSection.id]?.durationSeconds ??
                  activeSub?.reading_duration_seconds ??
                  0
                }
                savedWpm={
                  timedReadingBySec[activeSection.id]?.wpm ??
                  activeSub?.reading_wpm ??
                  0
                }
                isSubmittedView={isSubmittedView}
                fontSize={reviewFont}
                highlightForEvidenceActive={Boolean(activeEvidenceTarget)}
                highlightedEvidence={highlightedEvidence}
                liveTimerRef={liveStoryTimerRef}
                onTimedReadingUpdate={(durationSeconds, wpm, isFinalized) => {
                  setTimedReadingBySec((prev) => {
                    const existing = prev[activeSection.id];
                    if (
                      existing &&
                      existing.durationSeconds === durationSeconds &&
                      existing.wpm === wpm
                    ) {
                      return prev;
                    }
                    return {
                      ...prev,
                      [activeSection.id]: { durationSeconds, wpm },
                    };
                  });
                  if (!preview && isFinalized && activeBookId && !retrying && !isSubmittedView && !submitting) {
                    const seq = saveSeqRef.current[activeSection.id] ?? 0;
                    void dataService
                      .saveStudentReadingSection({
                        pin,
                        bookId: activeBookId,
                        sectionId: activeSection.id,
                        answers: currentSectionAnswers,
                        status: 'in_progress',
                        timeSpentSeconds:
                          sectionElapsedRef.current[activeSection.id] ?? 0,
                        readingDurationSeconds: durationSeconds,
                        readingWpm: wpm,
                      })
                      .then((saved) => {
                        if ((saveSeqRef.current[activeSection.id] ?? 0) !== seq) return;
                        setBookDetail((prev) => {
                          if (!prev || prev.book.id !== activeBookId) return prev;
                          const exists = prev.submissions.some(
                            (s) => s.section_id === saved.section_id
                          );
                          return {
                            ...prev,
                            submissions: exists
                              ? prev.submissions.map((s) =>
                                  s.section_id === saved.section_id ? saved : s
                                )
                              : [...prev.submissions, saved],
                          };
                        });
                        onNotify?.(`Đã ghi nhận tốc độ đọc: ${wpm} WPM!`, 'success');
                      })
                      .catch(() => undefined);
                  }
                }}
              />
              </div>
            ) : null;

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
                    labels={isSubmittedView ? ['Bằng chứng', 'Lời giải'] : ['Đọc bài', 'Câu hỏi']}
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
                  {isSplitLayout ? (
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
