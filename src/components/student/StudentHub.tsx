import { GitCompareArrows } from 'lucide-react';
import { fetchDueParaphraseCount } from '../../services/paraphraseService';
import studyCardsArt from './art/cards.webp';
import readingNotebookArt from './art/reading.webp';
import { FluencyMascot } from '../reading/FluencyMascot';
import { examDraftStore } from '../../utils/examDraftStore';
import { StudyCoach } from './StudyCoach';
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  BookOpenCheck,
  Flag,
  Gamepad2,
  Layers,
  LogOut,
  Mic,
  PlayCircle,
  RefreshCw,
  PenTool,
  SlidersHorizontal,
  Target,
  Zap,
} from 'lucide-react';
import {
  clearStudentSession,
  dataService,
} from '../../services/dataService';
import { StudentSignIn } from './StudentEntry';
import type { FireflyRecoveryKind } from '../mascots/RecoveryFirefly';
import { practiceLevel, recommendTask, type StudyBudget } from '../../utils/coaching';
import { formatExamReviewTime, type RecentExamReceipt } from './examResultReview';
import { getAttemptDateKey, getSpacingLockState } from '../../utils/transferMasteryEngine';
import { buildStudentProgressCohort, hasReleasedExamScore } from '../../utils/studentProgressPeriods';
import {
  buildUnifiedStudentProgress,
  resolveProgressTimeRange,
  type ProgressTimePreset,
  type UnifiedProgressActionKind,
} from '../../utils/unifiedStudentProgress';
import {
  buildStudentTrackGoals,
  formatStudentGoalsHeadline,
  resolveStudentActiveTracks,
} from '../../utils/studentGoalProfile';
import {
  getSavedStudentSessionSync,
  hasActiveStudentSession,
  saveStudentSessionSync,
  subscribeStudentSession,
} from '../../utils/studentSessionStorage';
import { writingService } from '../../services/modules/writingService';
import { structureClinicService } from '../../services/modules/structureClinicService';
import { speakingService } from '../../services/modules/speakingService';
import { speedReadingService } from '../../services/modules/speedReadingService';
import { issueReportService } from '../../services/modules/issueReportService';
import { listeningRedoService } from '../../services/modules/listeningRedoService';
import { errorRedoService } from '../../services/modules/errorRedoService';
import { videoWorksheetService } from '../../services/modules/videoWorksheetService';
import { visitService } from '../../services/modules/visitService';
import { journeyRailsService } from '../../services/modules/journeyRailsService';
import { computeJourneyRailViews } from '../../utils/journeyRailsEngine';
import type { StudentVideoWorksheetSummary, VideoWorksheetSubmission } from '../../types/videoWorksheet';
import { clearVideoWorksheetDrafts } from '../../utils/studentVideoWorksheetDraft';
import {
  parseCurrentRoute,
  parseStudentHubUrlState,
  syncStudentHubUrlState,
  type StudentFocusedRoomKind,
} from '../../utils/routing';
import { parseStudentDeepLink } from '../../utils/studentAssignmentLinks';
import { feedbackReceiptService } from '../../services/modules/feedbackReceiptService';
import {
  extractRealReadingFeedbackQuote,
} from '../../services/modules/feedbackReceiptService';
import {
  AssignmentTrack,
  ErrorBankRecord,
  ErrorRedoTaskRecord,
  ISSUE_MODULE_LABELS,
  JourneyActionType,
  ListeningRedoWithSubmission,
  PROGRESS_STATUS_META,
  ProgressCalculationResult,
  QuestionIssueReportRecord,
  SpeedReadingAttemptRecord,
  SpeedReadingTaskRecord,
  StudentFeedbackNotificationRecord,
  StudentHubAssignmentItem,
  StudentHubPayload,
  StudentJourneyRailRecord,
  StudentReadingBookSummary,
  StudentSpeakingHubTaskItem,
  StudentStructureClinicItem,
  StudentTrackId,
  StudentWeaknessProfilePayload,
  StudentWritingHubTaskItem,
  TRACK_META,
  VocabCardRecord,
  VocabGameSessionRecord,
  isReadingFeedbackModule,
  isTestStudentAccount,
} from '../../types';
import {
  STUDENT_ASSIGNMENT_TYPE_META,
  cleanStudentTaskTitle,
  toStudentActionableTip,
} from '../../utils/studentCopyFormatter';
import {
  applyStudentDisplayPrefsToDocument,
  loadStudentDisplayPrefs,
  saveStudentDisplayPrefs,
  subscribeStudentDisplayPrefs,
  type StudentDisplayPrefs,
} from '../../utils/studentDisplayPrefs';
import {
  buildUnifiedStudentTasks,
  UnifiedStudentTask,
} from '../../utils/studentUnifiedTasks';
import {
  getErrorMasteryThreshold,
} from '../../utils/errorMasteryConfig';
import {
  FcAccountMenu,
  FcAccountMenuItem,
  FcBentoMiniBar,
  FcElasticTabItem,
  FcElasticTabs,
  FcMobileHeader,
  FcMobileHeaderItem,
  FcNotchedTabBar,
  FcNotchedTabItem,
  FcPillTabItem,
  FcSlidingPillTabs,
  FcTimelineItem,
} from '../ui/patterns';
import {
  computePartHealthScores,
  rankStudentWeaknesses,
} from '../../utils/recommendationEngine';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { WorkspacePanelSkeleton } from '../ui/Skeleton';
import { StudentFontScaleControl } from './StudentFontScaleControl';
import { StudentErrorBoundary } from './StudentErrorBoundary';
import { ReadingBookCover } from '../reading/ReadingBookCover';
import { StudentReadingShelfCard } from './StudentReadingShelfCard';
import { StudentWorkspaceNavBar } from './StudentWorkspaceNavBar';
import { TodayTaskFeed } from './TodayTaskFeed';
import { selectStudentReadingShelf } from '../../utils/studentReadingShelf';
import { Badge } from '../ui/badge';
import './studentToday.css';

const StudentVocabPortal = lazyWithRetry(
  () => import('./StudentVocabPortal').then((m) => ({ default: m.StudentVocabPortal })),
  'StudentVocabPortal',
);
const StudentParaphraseLibrary = lazyWithRetry(() => import('../paraphrase/ParaphraseMatrixLibrary'), 'StudentParaphraseLibrary');
const StudentReadingTab = lazyWithRetry(
  () => import('../reading/StudentReadingTab').then((m) => ({ default: m.StudentReadingTab })),
  'StudentReadingTab',
);
const VocabArcadeTab = lazyWithRetry(
  () => import('../vocab/arcade/VocabArcadeTab').then((m) => ({ default: m.VocabArcadeTab })),
  'VocabArcadeTab',
);
const SelfPracticeDrill = lazyWithRetry(
  () => import('../SelfPracticeDrill').then((m) => ({ default: m.SelfPracticeDrill })),
  'SelfPracticeDrill',
);
const MultiTrackRoadmapSection = lazyWithRetry(
  () =>
    import('../MultiTrackRoadmapSection').then((m) => ({
      default: m.MultiTrackRoadmapSection,
    })),
  'MultiTrackRoadmapSection',
);
const StudentUnifiedProgressPanel = lazyWithRetry(
  () =>
    import('./StudentUnifiedProgressPanel').then((m) => ({
      default: m.StudentUnifiedProgressPanel,
    })),
  'StudentUnifiedProgressPanel',
);
const StudentSpeedReadingTab = lazyWithRetry(
  () =>
    import('../speed-reading/StudentSpeedReadingTab').then((m) => ({
      default: m.StudentSpeedReadingTab,
    })),
  'StudentSpeedReadingTab',
);
const StudentWritingTab = lazyWithRetry(
  () =>
    import('../writing/StudentWritingTab').then((m) => ({
      default: m.StudentWritingTab,
    })),
  'StudentWritingTab',
);
const StudentSpeakingPortal = lazyWithRetry(
  () =>
    import('../speaking/StudentSpeakingPortal').then((m) => ({
      default: m.StudentSpeakingPortal,
    })),
  'StudentSpeakingPortal',
);
const StudentListeningRedoPlayer = lazyWithRetry(
  () =>
    import('./listening-redo/StudentListeningRedoPlayer').then((m) => ({
      default: m.StudentListeningRedoPlayer,
    })),
  'StudentListeningRedoPlayer',
);
const StudentTargetedRedoPlayer = lazyWithRetry(
  () =>
    import('./error-redo/StudentTargetedRedoPlayer').then((m) => ({
      default: m.StudentTargetedRedoPlayer,
    })),
  'StudentTargetedRedoPlayer',
);
const StudentVideoWorksheet = lazyWithRetry(
  () => import('./StudentVideoWorksheet').then((m) => ({ default: m.StudentVideoWorksheet })),
  'StudentVideoWorksheet',
);
const DailyGuidedSessionModal = lazyWithRetry(
  () =>
    import('./DailyGuidedSessionModal').then((m) => ({
      default: m.DailyGuidedSessionModal,
    })),
  'DailyGuidedSessionModal',
);
const StudentSettingsModal = lazyWithRetry(
  () =>
    import('./StudentSettingsModal').then((m) => ({
      default: m.StudentSettingsModal,
    })),
  'StudentSettingsModal',
);
import { buildDailyGuidedSessionPlan, startDailySession } from '../../utils/dailySessionPlanner';
import { DailyGuidedSessionHeroCard } from './DailyGuidedSessionHeroCard';
import { StoryScene } from './StoryScene';
import {
  clearTodaySceneCache,
  pickTodayScenePreloadEntries,
  preloadTodaySceneImages,
  readTodaySceneCache,
  toCachedShelfBookPreview,
  writeTodaySceneCache,
} from '../../utils/studentTodaySceneCache';
import { StudentDailyReflexCards } from './StudentDailyReflexCards';
import { StudentCockpitSidebar } from './StudentCockpitSidebar';
import { StudentFeedbackBell, StudentFeedbackToast } from './StudentFeedbackBell';
import {
  StudentFeedbackDetailModal,
  type StudentFeedbackDetailContext,
} from './StudentFeedbackDetailModal';
import { CompactJourneyBar } from './CompactJourneyBar';

import {
  COCKPIT_KIND_META,
  EXAM_TYPE_ICON_MAP,
  OFFLINE_LOGIN,
  StudentLoadTimeout,
  formatSmartDueBadge,
  formatVietnameseWeekdayDate,
  getTodayAssignmentFilter,
  hasBrowserDraftForCode,
  withTimeout,
  type AssignmentFilter,
  type PrimaryNavTab,
  type StudentHubTabId,
} from './studentHubHelpers';
export type { StudentHubTabId };

export interface StudentHubProps {
  initialPin?: string;
  recentExamReceipt?: RecentExamReceipt;
  onReviewRecentExam?: () => void;
  studentId?: string | null;
  bookId?: string | null;
  onOpenExam: (
    code: string,
    options?: { studentId?: string | null }
  ) => void;
  onGoToTeacherPortal: () => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const StudentHub: React.FC<StudentHubProps> = ({
  recentExamReceipt,
  onReviewRecentExam,
  initialPin,
  studentId,
  bookId = null,
  onOpenExam,
  onGoToTeacherPortal,
  onNotify,
}) => {
  const [savedSession, setSavedSession] = useState(() =>
    getSavedStudentSessionSync()
  );
  const [pinInput, setPinInput] = useState(
    () => getSavedStudentSessionSync()?.pin ?? ''
  );
  const [activePin, setActivePin] = useState(
    () => getSavedStudentSessionSync()?.pin ?? ''
  );
  const [loading, setLoading] = useState(() =>
    Boolean(initialPin || hasActiveStudentSession(getSavedStudentSessionSync()))
  );
  const [loginError, setLoginError] = useState('');
  const [restoreError, setRestoreError] = useState('');
  const [recoveryKind, setRecoveryKind] = useState<Exclude<FireflyRecoveryKind, 'not-found'> | null>(null);
  const [hubData, setHubData] = useState<StudentHubPayload | null>(null);
  const [dueParaphraseCount, setDueParaphraseCount] = useState(0);
  const [startDueParaphrase, setStartDueParaphrase] = useState(false);
  const paraphraseStudentId = savedSession?.studentId === hubData?.student.id && savedSession?.sessionToken
    ? hubData?.student.id : undefined;
  const initialDeepLink = useMemo(() => parseStudentDeepLink(), []);

  const [activeTab, setActiveTab] = useState<StudentHubTabId>(
    () => initialDeepLink.tab ?? (bookId ? 'reading' : 'assignments')
  );
  const [isAuditionPlaying, setIsAuditionPlaying] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [displayPrefs, setDisplayPrefs] = useState<StudentDisplayPrefs>(() =>
    loadStudentDisplayPrefs()
  );

  useEffect(() => {
    applyStudentDisplayPrefsToDocument(displayPrefs);
    return subscribeStudentDisplayPrefs((next) => {
      setDisplayPrefs(next);
    });
  }, [displayPrefs]);

  const updateDisplayPref = (patch: Partial<StudentDisplayPrefs>) => {
    const next = saveStudentDisplayPrefs(patch);
    setDisplayPrefs(next);
  };

  useEffect(() => {
    if (activeTab !== 'arcade') {
      setIsAuditionPlaying(false);
    }
  }, [activeTab]);
  const filterStudentId = hubData?.student.id;
  const [assignmentFilterChoice, setAssignmentFilterChoice] =
    useState<{ studentId: string; filter: AssignmentFilter }>();
  const assignFilter = assignmentFilterChoice && assignmentFilterChoice.studentId === filterStudentId
    ? assignmentFilterChoice.filter : getTodayAssignmentFilter(filterStudentId);
  function setAssignFilter(filter: AssignmentFilter) {
    if (!filterStudentId) return;
    setAssignmentFilterChoice({ studentId: filterStudentId, filter });
    try { sessionStorage.setItem(`fluencycoach:today-filter:${filterStudentId}`, filter); }
    catch { /* The current view still works when storage is disabled. */ }
  }
  const [trackFilter, setTrackFilter] = useState<AssignmentTrack | 'all'>('all');
  const [writingInitialSection, setWritingInitialSection] = useState<
    'essays' | 'clinic' | undefined
  >(() =>
    initialDeepLink.tab === 'writing'
      ? initialDeepLink.clinicId
        ? 'clinic'
        : initialDeepLink.taskId
          ? 'essays'
          : undefined
      : undefined
  );
  const [writingInitialClinicId, setWritingInitialClinicId] = useState<string | null>(
    () => (initialDeepLink.tab === 'writing' ? initialDeepLink.clinicId : null)
  );
  const [writingFocusTaskId, setWritingFocusTaskId] = useState<string | null>(
    () => (initialDeepLink.tab === 'writing' ? initialDeepLink.taskId : null)
  );
  const [writingFocusToken, setWritingFocusToken] = useState<number>(0);
  const [speakingFocusTaskId, setSpeakingFocusTaskId] = useState<string | null>(
    () => (initialDeepLink.tab === 'speaking' ? initialDeepLink.taskId : null)
  );
  const [speakingFocusToken, setSpeakingFocusToken] = useState<number>(0);
  const [speedReadingFocusTaskId, setSpeedReadingFocusTaskId] = useState<string | null>(
    () => (initialDeepLink.tab === 'speed-reading' ? initialDeepLink.taskId : null)
  );
  const [readingFocusBookId, setReadingFocusBookId] = useState<string | null>(
    () => bookId ?? initialDeepLink.bookId
  );
  const [readingFocusSectionId, setReadingFocusSectionId] = useState<string | null>(
    () => initialDeepLink.sectionId
  );
  const [readingFocusFeedbackToken, setReadingFocusFeedbackToken] = useState<number>(0);
  const [feedbackNotifications, setFeedbackNotifications] = useState<
    StudentFeedbackNotificationRecord[]
  >([]);
  const [activeFeedbackDetail, setActiveFeedbackDetail] =
    useState<StudentFeedbackDetailContext | null>(null);
  const [liveFeedbackToast, setLiveFeedbackToast] =
    useState<StudentFeedbackNotificationRecord | null>(null);
  const knownNotifKeysRef = useRef<Set<string>>(new Set());
  const [srsFocusWords, setSrsFocusWords] = useState<string[] | null>(null);
  const [weaknessProfile, setWeaknessProfile] =
    useState<StudentWeaknessProfilePayload | null>(null);
  const [insightsTrackFilter, setInsightsTrackFilter] = useState<'all' | StudentTrackId>('all');
  const [loadingWeakness, setLoadingWeakness] = useState(false);
  const [insightsClock, setInsightsClock] = useState(Date.now);
  useEffect(() => {
    if (activeTab !== 'insights') return;
    const tick = () => setInsightsClock(Date.now());
    tick();
    const timer = window.setInterval(tick, 15_000);
    return () => window.clearInterval(timer);
  }, [activeTab]);
  const [activeSelfPractice, setActiveSelfPractice] = useState<{
    title: string;
    subtitle?: string;
    items: ErrorBankRecord[];
    batchEndIndex?: number;
  } | null>(null);

  // Unified 6-module payloads
  const [writingTasks, setWritingTasks] = useState<StudentWritingHubTaskItem[]>([]);
  const [structureClinics, setStructureClinics] = useState<StudentStructureClinicItem[]>([]);
  const [speakingTasks, setSpeakingTasks] = useState<StudentSpeakingHubTaskItem[]>([]);
  const [speedTasks, setSpeedTasks] = useState<SpeedReadingTaskRecord[]>([]);
  const [speedAttempts, setSpeedAttempts] = useState<SpeedReadingAttemptRecord[]>([]);
  const [progressTimePreset, setProgressTimePreset] = useState<ProgressTimePreset>('30d');
  const [progressCustomStart, setProgressCustomStart] = useState<string>('');
  const [progressCustomEnd, setProgressCustomEnd] = useState<string>('');
  const [readingBooks, setReadingBooks] = useState<StudentReadingBookSummary[]>([]);
  const worksheetIds = useMemo(() => new Set(readingBooks
    .filter(r => r.book.worksheet_class_id || r.book.content_kind === 'worksheet').map(r => r.book.id)), [readingBooks]);
  const inWorksheet = activeTab === 'reading' && Boolean(readingFocusBookId && worksheetIds.has(readingFocusBookId));
  const [studentIssueReports, setStudentIssueReports] = useState<QuestionIssueReportRecord[]>([]);
  const [listeningRedos, setListeningRedos] = useState<ListeningRedoWithSubmission[]>([]);
  const [videoWorksheets, setVideoWorksheets] = useState<{ studentId: string; items: StudentVideoWorksheetSummary[] } | null>(null);
  const [videoLoading, setVideoLoading] = useState(true);
  const [hasSpeedPractice, setHasSpeedPractice] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [videoWorksheetError, setVideoWorksheetError] = useState<string | null>(null);
  const pendingDeepVideoIdRef = useRef<string | null>(initialDeepLink.videoId);
  const [openVideoWorksheet, setOpenVideoWorksheet] = useState<{ studentId: string; id: string } | null>(null);
  const videoAssignmentId = openVideoWorksheet && openVideoWorksheet.studentId === hubData?.student.id
    ? openVideoWorksheet.id : null;

  useEffect(() => {
    const stuId = hubData?.student.id;
    const pendingVideo = pendingDeepVideoIdRef.current;
    if (!stuId || !pendingVideo) return;
    pendingDeepVideoIdRef.current = null;
    setOpenVideoWorksheet({ studentId: stuId, id: pendingVideo });
  }, [hubData?.student.id]);
  const [activeListeningRedo, setActiveListeningRedo] =
    useState<ListeningRedoWithSubmission | null>(null);
  const [errorRedos, setErrorRedos] = useState<ErrorRedoTaskRecord[]>([]);
  const [journeyRails, setJourneyRails] = useState<StudentJourneyRailRecord[]>([]);
  const [activeErrorRedo, setActiveErrorRedo] = useState<ErrorRedoTaskRecord | null>(
    null
  );

  // Sync StudentHub URL (?tab, ?room, ?bookId) and handle mobile edge-swipe Back safely
  const activeFocusedRoomKind: StudentFocusedRoomKind | null = videoAssignmentId
    ? 'video'
    : activeErrorRedo
      ? 'error_redo'
      : activeListeningRedo
        ? 'listening_redo'
        : activeSelfPractice
          ? 'practice'
          : null;
  useEffect(() => {
    let current = true;
    setDueParaphraseCount(0);
    if (paraphraseStudentId && activeTab === 'assignments' && !activeFocusedRoomKind && !pendingDeepVideoIdRef.current) {
      void fetchDueParaphraseCount(paraphraseStudentId)
        .then(count => { if (current) setDueParaphraseCount(count); }).catch(() => {});
    }
    return () => { current = false; };
  }, [activeTab, activeFocusedRoomKind, paraphraseStudentId]);
  const studentUrlPrevRef = useRef<{
    tab: StudentHubTabId;
    room: StudentFocusedRoomKind | null;
  }>({ tab: activeTab, room: null });

  useEffect(() => {
    if (!hubData) return;
    if (pendingDeepVideoIdRef.current) return;
    const prev = studentUrlPrevRef.current;
    const enteringRoom = prev.room === null && activeFocusedRoomKind !== null;
    const switchingTab = prev.tab !== activeTab && activeFocusedRoomKind === null;
    if (switchingTab || enteringRoom) window.scrollTo({ top: 0, behavior: 'instant' });
    const mode: 'push' | 'replace' = enteringRoom || switchingTab ? 'push' : 'replace';
    studentUrlPrevRef.current = { tab: activeTab, room: activeFocusedRoomKind };
    syncStudentHubUrlState(
      {
        tab: activeTab,
        room: activeFocusedRoomKind,
        bookId: activeTab === 'reading' ? readingFocusBookId : null,
        sectionId: activeTab === 'reading' && readingFocusBookId ? readingFocusSectionId : null,
        videoId: activeFocusedRoomKind === 'video' ? videoAssignmentId : null,
        taskId:
          activeTab === 'writing'
            ? writingFocusTaskId
            : activeTab === 'speaking'
              ? speakingFocusTaskId
              : activeTab === 'speed-reading'
                ? speedReadingFocusTaskId
                : null,
        clinicId: activeTab === 'writing' ? writingInitialClinicId : null,
      },
      mode
    );
  }, [
    hubData,
    activeTab,
    activeFocusedRoomKind,
    readingFocusBookId,
    readingFocusSectionId,
    videoAssignmentId,
    writingFocusTaskId,
    writingInitialClinicId,
    speakingFocusTaskId,
    speedReadingFocusTaskId,
  ]);

  useEffect(() => {
    const onPopState = () => {
      if (parseCurrentRoute().portal !== 'student_hub') return;
      const next = parseStudentHubUrlState();
      const deep = parseStudentDeepLink();
      if (!next.room) {
        setOpenVideoWorksheet(null);
        setActiveErrorRedo(null);
        setActiveListeningRedo(null);
        setActiveSelfPractice(null);
      } else if (next.room === 'video' && deep.videoId && hubData?.student.id) {
        setOpenVideoWorksheet({ studentId: hubData.student.id, id: deep.videoId });
      }
      if (next.tab) {
        studentUrlPrevRef.current = { tab: next.tab, room: next.room };
        setActiveTab(next.tab);
      }
      if (next.tab === 'reading') {
        setReadingFocusBookId(deep.bookId ?? next.bookId);
        setReadingFocusSectionId(deep.sectionId);
      } else if (next.tab === 'writing') {
        setWritingFocusTaskId(deep.taskId);
        setWritingInitialClinicId(deep.clinicId);
        if (deep.clinicId) setWritingInitialSection('clinic');
      } else if (next.tab === 'speaking') {
        setSpeakingFocusTaskId(deep.taskId);
      } else if (next.tab === 'speed-reading') {
        setSpeedReadingFocusTaskId(deep.taskId);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [hubData?.student.id]);
  const [progressResult, setProgressResult] = useState<ProgressCalculationResult | null>(null);
  const [dailyGuidedOpen, setDailyGuidedOpen] = useState(false);
  const [dailyGuidedMode, setDailyGuidedMode] = useState<'run' | 'summary'>('run');
  const [budget, setBudget] = useState<StudyBudget>(15);
  const [today, setToday] = useState(() => getAttemptDateKey());
  useEffect(() => {
    const timer = window.setInterval(() => setToday(getAttemptDateKey()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const [extrasState, setExtrasState] = useState<'loading'|'ready'|'partial'>('loading');
  const [readingBooksState, setReadingBooksState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const extrasRequest = useRef(0);
  const feedbackRequest = useRef(0);
  const readingBooksRequest = useRef(0);
  const prefetchedBooksForStudentRef = useRef<string | null>(null);
  const [dailySessionNonce, setDailySessionNonce] = useState(0);

  // A live session intentionally does not retain the student's PIN.
  const canLoadStudentData = useCallback((pin: string, studentId?: string | null) => {
    const session = getSavedStudentSessionSync();
    if (session && studentId && session.studentId !== studentId) return false;
    return Boolean(pin.trim() || (studentId && session?.sessionToken));
  }, []);

  // Books and StoryScene artwork can render independently of the other tasks.
  const loadReadingBooks = useCallback(
    async (pinToUse: string, stuId?: string | null) => {
      if (!canLoadStudentData(pinToUse, stuId)) return;
      const request = ++readingBooksRequest.current;
      setReadingBooksState('loading');
      try {
        const books = await dataService.getStudentReadingBooks(pinToUse, {
          onSummary: (summaries) => {
            if (request !== readingBooksRequest.current) return;
            setReadingBooks(Array.isArray(summaries) ? summaries : []);
          },
        });
        if (request !== readingBooksRequest.current) return;
        setReadingBooks(Array.isArray(books) ? books : []);
        setReadingBooksState('ready');
      } catch (err) {
        if (request !== readingBooksRequest.current) return;
        console.warn('[StudentHub] Reading books fallback:', err);
        setReadingBooks([]);
        setReadingBooksState('error');
      }
    },
    [canLoadStudentData]
  );

  const loadFeedback = useCallback(async (studentId: string, announceNew = false) => {
    const request = ++feedbackRequest.current;
    try {
      const rows = await feedbackReceiptService.fetchStudentFeedbackNotifications(studentId);
      if (request !== feedbackRequest.current) return;
      const known = knownNotifKeysRef.current;
      const unseen = announceNew && rows.find(row => !row.seen_at && !known.has(`${row.id}:${row.sent_at}`));
      rows.forEach(row => known.add(`${row.id}:${row.sent_at}`));
      setFeedbackNotifications(rows);
      if (unseen) setLiveFeedbackToast(unseen);
    } catch (error) {
      if (request === feedbackRequest.current) console.warn('[StudentHub] Feedback unavailable:', error);
    }
  }, []);

  const loadUnifiedExtras = useCallback(
    async (pinToUse: string, stuId?: string | null) => {
      if (!canLoadStudentData(pinToUse, stuId)) return;
      const request = ++extrasRequest.current;
      setExtrasState('loading');
      if (stuId) {
        // Reports and feedback populate the bell, not the assignment list.
        void loadFeedback(stuId);
        void issueReportService.listStudentReports(stuId)
          .then(rows => {
            if (request === extrasRequest.current) setStudentIssueReports(rows);
          })
          .catch(() => {
            if (request === extrasRequest.current) setStudentIssueReports([]);
          });
        setVideoWorksheetError(null);
        setVideoLoading(true);
        void withTimeout(videoWorksheetService.listStudent(stuId), 8_000, 'Không tải được phiếu video.')
          .then((items) => {
            if (request === extrasRequest.current) setVideoWorksheets({ studentId: stuId, items });
          })
          .catch(() => {
            if (request === extrasRequest.current) setVideoWorksheetError(stuId);
          }).finally(() => {
            if (request === extrasRequest.current) setVideoLoading(false);
          });
        void journeyRailsService
          .fetchStudentRails(stuId)
          .then((rows) => {
            if (request === extrasRequest.current) setJourneyRails(rows);
          })
          .catch(() => {
            if (request === extrasRequest.current) setJourneyRails([]);
          });
      }
      const results = await Promise.allSettled([
        writingService.getStudentWritingHub(pinToUse, {
          studentId: stuId,
        }),
        structureClinicService.getStudentStructureClinics(pinToUse, {
          studentId: stuId ?? undefined,
        }),
        speakingService.getStudentSpeakingHub(pinToUse, {
          studentId: stuId,
        }),
        speedReadingService.getStudentSpeedReadingHub(pinToUse, {
          studentId: stuId,
        }),
        stuId ? listeningRedoService.fetchStudentRedos(stuId) : Promise.resolve([]),
        stuId ? errorRedoService.fetchStudentTasks(stuId) : Promise.resolve([]),
      ]);

      if (request !== extrasRequest.current) return;
      setExtrasState(results.some(r => r.status === 'rejected') ? 'partial' : 'ready');
      const [writingRes, clinicRes, speakingRes, speedRes, lrRes, erRes] = results;

      if (writingRes.status === 'fulfilled' && writingRes.value) {
        setWritingTasks(Array.isArray(writingRes.value.tasks) ? writingRes.value.tasks : []);
      } else {
        if (writingRes.status === 'rejected') {
          console.warn('[StudentHub] Writing hub fallback:', writingRes.reason);
        }
        setWritingTasks([]);
      }

      if (clinicRes.status === 'fulfilled' && clinicRes.value) {
        setStructureClinics(
          Array.isArray(clinicRes.value.clinics) ? clinicRes.value.clinics : []
        );
      } else {
        if (clinicRes.status === 'rejected') {
          console.warn('[StudentHub] Structure clinic fallback:', clinicRes.reason);
        }
        setStructureClinics([]);
      }

      if (speakingRes.status === 'fulfilled' && speakingRes.value) {
        setSpeakingTasks(
          Array.isArray(speakingRes.value.tasks) ? speakingRes.value.tasks : []
        );
      } else {
        if (speakingRes.status === 'rejected') {
          console.warn('[StudentHub] Speaking hub fallback:', speakingRes.reason);
        }
        setSpeakingTasks([]);
      }

      setHasSpeedPractice(speedRes.status === 'fulfilled' && Boolean(speedRes.value?.self_practice_tasks?.length));
      if (speedRes.status === 'fulfilled' && speedRes.value) {
        setSpeedTasks(
          Array.isArray(speedRes.value.assigned_tasks) ? speedRes.value.assigned_tasks : []
        );
        setSpeedAttempts(
          Array.isArray(speedRes.value.attempts) ? speedRes.value.attempts : []
        );
      } else {
        if (speedRes.status === 'rejected') {
          console.warn('[StudentHub] Speed reading fallback:', speedRes.reason);
        }
        setSpeedTasks([]);
        setSpeedAttempts([]);
      }

      if (lrRes.status === 'fulfilled' && Array.isArray(lrRes.value)) {
        setListeningRedos(lrRes.value);
      } else {
        setListeningRedos([]);
      }

      if (erRes.status === 'fulfilled' && Array.isArray(erRes.value)) {
        setErrorRedos(erRes.value);
      } else {
        setErrorRedos([]);
      }
    },
    [canLoadStudentData, loadFeedback]
  );

  // Realtime listener for 2-way Teacher Feedback notifications & Read Receipts
  useEffect(() => {
    const stuId = hubData?.student.id;
    if (!stuId) return;
    const unsub = feedbackReceiptService.subscribeStudentNotifications(
      stuId,
      (payload) => {
        void loadFeedback(stuId, !payload?.row && payload?.eventType === 'BROADCAST');
        const row = payload?.row;
        if (row && !row.seen_at) {
          knownNotifKeysRef.current.add(`${row.id}:${row.sent_at}`);
          setLiveFeedbackToast(row);
        }
      }
    );
    return unsub;
  }, [hubData?.student.id, loadFeedback]);

  const weaknessRequest = useRef(0);
  const milestoneRequest = useRef(0);
  const loadWeaknessProfile = useCallback(
    async (pinToUse: string, stuId?: string | null) => {
      if (!canLoadStudentData(pinToUse, stuId)) return;
      const request = ++weaknessRequest.current;
      setLoadingWeakness(true);
      try {
        const profile = await dataService.getStudentWeaknessProfile(pinToUse, {
          studentId: stuId,
        });
        if (request === weaknessRequest.current) setWeaknessProfile(profile);
      } catch (err) {
        console.warn('[StudentHub] Weakness profile fallback:', err);
      } finally {
        if (request === weaknessRequest.current) setLoadingWeakness(false);
      }
    },
    [canLoadStudentData]
  );

  const loadMilestoneProgress = useCallback(
    async (pinToUse: string, stuId?: string | null) => {
      if (!canLoadStudentData(pinToUse, stuId)) return;
      try {
        const request = ++milestoneRequest.current;
        const res = await dataService.getStudentProgressByPin(pinToUse, {
          studentId: stuId,
        });
        if (request === milestoneRequest.current) setProgressResult(res);
      } catch (err) {
        console.warn('[StudentHub] Milestone progress fallback:', err);
      }
    },
    [canLoadStudentData]
  );

  const activeTabRef = useRef(activeTab);
  const activeStudentRef = useRef(hubData?.student.id);
  activeTabRef.current = activeTab;
  activeStudentRef.current = hubData?.student.id;

  const visitDetail = useMemo(() => {
    if (videoAssignmentId && videoWorksheets?.studentId === hubData?.student.id) {
      const vw = videoWorksheets?.items.find((x) => x.assignment.id === videoAssignmentId);
      return vw ? `Video: ${vw.assignment.title}` : 'Phiếu Video';
    }
    if (activeErrorRedo) return `Làm lại: ${activeErrorRedo.title}`;
    if (activeListeningRedo) return `Nghe 2 bước: ${activeListeningRedo.task.title}`;
    if (activeTab === 'reading' && readingFocusBookId) {
      const rb = readingBooks.find((b) => b.book.id === readingFocusBookId);
      return rb ? `Sách: ${rb.book.title}` : null;
    }
    return null;
  }, [
    videoAssignmentId,
    videoWorksheets,
    hubData?.student.id,
    activeErrorRedo,
    activeListeningRedo,
    activeTab,
    readingFocusBookId,
    readingBooks,
  ]);
  const visitDetailRef = useRef(visitDetail);
  visitDetailRef.current = visitDetail;

  // Ghi nhận lượt vào web + ngữ cảnh bài đang mở; lỗi thì bỏ qua.
  const visitStudentId = hubData?.student.id;
  useEffect(() => {
    if (!visitStudentId) return;
    void visitService.recordStudentVisit({
      tab: activeTab,
      studentId: visitStudentId,
      detail: visitDetail,
    });
  }, [visitStudentId, activeTab, visitDetail]);
  useEffect(() => {
    if (!visitStudentId) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void visitService.recordStudentVisit({
          tab: activeTabRef.current,
          studentId: visitStudentId,
          detail: visitDetailRef.current,
        });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [visitStudentId]);
  const loginWithPin = useCallback(
    async (rawPin: string, silent = false) => {
      const clean = rawPin.trim();
      const hasTokenSession = Boolean(getSavedStudentSessionSync()?.sessionToken);
      if (!clean && !hasTokenSession) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setRecoveryKind(null);
      if (!silent) setLoginError('');
      try {
        if (dataService.isLiveSupabase() && navigator.onLine === false) throw new Error(OFFLINE_LOGIN);
        const data = await withTimeout(
          dataService.loginStudentHub(clean),
          10_000,
          'Kết nối đăng nhập quá thời gian (10 giây). Vui lòng kiểm tra mạng và thử lại.'
        );
        setRefreshFailed(false);
        setHubData({
          ...data,
          assignments: Array.isArray(data.assignments) ? data.assignments : [],
          vocab_cards: Array.isArray(data.vocab_cards) ? data.vocab_cards : [],
          pending_vocab_cards: Array.isArray(data.pending_vocab_cards)
            ? data.pending_vocab_cards
            : [],
          recent_game_sessions: Array.isArray(data.recent_game_sessions)
            ? data.recent_game_sessions
            : [],
          classes: Array.isArray(data.classes) ? data.classes : [],
        });
        const persistedPin = data.session_token ? '' : clean;
        setActivePin(persistedPin);
        setRestoreError('');
        setLoginError('');
        const savedMeta = saveStudentSessionSync({
          studentId: data.student.id,
          pin: persistedPin,
          name: data.student.name,
          teacherId: data.student.teacher_id ?? null,
          ...(data.session_token
            ? {
                sessionToken: data.session_token,
                sessionExpiresAt: data.session_expires_at ?? null,
              }
            : {}),
        });
        setSavedSession(savedMeta);
        if (data.pedagogy_settings?.mastery_streak_threshold === undefined) {
          void dataService
            .fetchStudentPedagogySettings(persistedPin, data.student.id)
            .catch(() => undefined);
        }
        const alreadyPrefetchedBooks = prefetchedBooksForStudentRef.current === data.student.id;
        prefetchedBooksForStudentRef.current = null;
        if (!alreadyPrefetchedBooks) {
          void loadReadingBooks(persistedPin, data.student.id);
        }
        void loadWeaknessProfile(persistedPin, data.student.id);
        void loadUnifiedExtras(persistedPin, data.student.id);
        if (activeTabRef.current !== 'assignments' || activeStudentRef.current === data.student.id) {
          void loadMilestoneProgress(persistedPin, data.student.id);
        }
      } catch (err) {
        prefetchedBooksForStudentRef.current = null;
        const offline = dataService.isLiveSupabase() && navigator.onLine === false;
        setRecoveryKind(offline ? 'offline' : err instanceof StudentLoadTimeout ? 'timeout' : null);
        const msg = offline ? OFFLINE_LOGIN : err instanceof Error ? err.message : 'Mã PIN không chính xác.';
        // TUYỆT ĐỐI KHÔNG gọi clearStudentSession() khi lỗi mạng / timeout!
        // Phiên Học sinh chỉ được xóa duy nhất khi người dùng bấm nút Đăng xuất.
        if (silent || hasActiveStudentSession(getSavedStudentSessionSync())) {
          setRestoreError(msg);
          setRefreshFailed(true);
        } else {
          setLoginError(msg);
        }
      } finally {
        setLoading(false);
      }
    },
    [loadReadingBooks, loadWeaknessProfile, loadUnifiedExtras, loadMilestoneProgress]
  );

  useEffect(() => {
    return subscribeStudentSession((nextSess) => {
      setSavedSession(nextSess);
      if (!nextSess || (activeStudentRef.current && activeStudentRef.current !== nextSess.studentId)) {
        extrasRequest.current++;
        feedbackRequest.current++;
        knownNotifKeysRef.current.clear();
        setFeedbackNotifications([]);
        setLiveFeedbackToast(null);
        setStudentIssueReports([]);
      }
      if (!nextSess) {
        prefetchedBooksForStudentRef.current = null;
        readingBooksRequest.current++;
        setReadingBooks([]);
        setReadingBooksState('idle');
        setOpenVideoWorksheet(null);
        setVideoWorksheets(null);
        setVideoWorksheetError(null);
        clearVideoWorksheetDrafts();
        setHubData(null);
        setActivePin('');
        setPinInput('');
        setRestoreError('');
        setRecoveryKind(null);
        return;
      }
      if (activeStudentRef.current && activeStudentRef.current !== nextSess.studentId) {
        prefetchedBooksForStudentRef.current = null;
        readingBooksRequest.current++;
        setReadingBooks([]);
        setReadingBooksState('idle');
        clearVideoWorksheetDrafts(activeStudentRef.current);
        setOpenVideoWorksheet(null);
        setVideoWorksheets(null);
        setVideoWorksheetError(null);
      }
      setActivePin(nextSess.pin);
      setPinInput(nextSess.pin);
    });
  }, []);

  useEffect(() => {
    if (!hubData || activeTab !== 'assignments') return;
    void loadMilestoneProgress(activePin, hubData.student.id);
  }, [activeTab, hubData?.student.id, activePin, loadMilestoneProgress]);

  useEffect(() => {
    const saved = getSavedStudentSessionSync();
    if (hasActiveStudentSession(saved)) {
      setSavedSession(saved);
      setPinInput(saved!.pin);
      setActivePin(saved!.pin);
      if (saved!.sessionToken && saved!.studentId && prefetchedBooksForStudentRef.current !== saved!.studentId) {
        prefetchedBooksForStudentRef.current = saved!.studentId;
        void loadReadingBooks(saved!.pin, saved!.studentId);
      }
      void loginWithPin(saved!.pin, true);
    } else if (initialPin) {
      void loginWithPin(initialPin);
    } else {
      setLoading(false);
    }
  }, [loginWithPin, loadReadingBooks, initialPin]);

  // Chốt bảo hiểm timeout 10 giây: tự nhả vòng xoay loading nếu bất kỳ tác vụ nào treo bất thường
  useEffect(() => {
    if (!loading || hubData) return;
    const timer = window.setTimeout(() => {
      setLoading(false);
      const offline = dataService.isLiveSupabase() && navigator.onLine === false;
      setRecoveryKind(offline ? 'offline' : 'timeout');
      const msg = offline ? OFFLINE_LOGIN :
        'Kết nối tải Cổng Học sinh mất quá nhiều thời gian (>10 giây). Em hãy bấm Thử tải lại để tiếp tục nhé.';
      if (hasActiveStudentSession(getSavedStudentSessionSync())) {
        setRestoreError((prev) => prev || msg);
      } else {
        setLoginError((prev) => prev || msg);
      }
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [loading, hubData]);

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loginWithPin(pinInput, false);
  };

  const handleLogout = () => {
    extrasRequest.current++;
    feedbackRequest.current++;
    readingBooksRequest.current++;
    prefetchedBooksForStudentRef.current = null;
    weaknessRequest.current++;
    milestoneRequest.current++;
    setReadingBooksState('idle');
    setBudget(15);
    setWeaknessProfile(null);
    setWritingTasks([]); setStructureClinics([]); setSpeakingTasks([]);
    setReadingBooks([]); setSpeedTasks([]); setSpeedAttempts([]);
    setReadingFocusBookId(null); setReadingFocusSectionId(null); setActiveTab('assignments');
    setFeedbackNotifications([]); setStudentIssueReports([]);
    setLiveFeedbackToast(null);
    setActiveFeedbackDetail(null);
    knownNotifKeysRef.current.clear();
    setListeningRedos([]); setErrorRedos([]); setJourneyRails([]);
    setOpenVideoWorksheet(null); setVideoWorksheets(null); setVideoWorksheetError(null);
    clearVideoWorksheetDrafts();
    clearStudentSession();
    setSavedSession(null);
    setHubData(null);
    setProgressResult(null);
    setActivePin('');
    setPinInput('');
    setLoginError('');
    setRestoreError('');
    onNotify?.('Đã đăng xuất khỏi Cổng Học sinh.', 'info');
  };

  const handleRefreshHub = () => {
    if (canLoadStudentData(activePin, hubData?.student.id)) {
      void loginWithPin(activePin, false);
    }
  };

  const dueVocabCount = useMemo(() => {
    if (!hubData) return 0;
    const nowMs = Date.now();
    return hubData.vocab_cards.filter(
      (c) => (c.status ?? 'approved') === 'approved' && Date.parse(c.next_review_at) <= nowMs
    ).length;
  }, [hubData, insightsClock]);

  const publishedAssignments = useMemo(() => {
    if (!hubData) return [];
    return hubData.assignments.filter((a) => (a.status ?? 'published') === 'published');
  }, [hubData?.assignments]);

  const [savedDrafts, setSavedDrafts] = useState<{ student: string; codes: Set<string> }>();
  useEffect(() => {
    const student = hubData?.student.id;
    if (!student) return;
    let cancelled = false;
    void examDraftStore.listDraftCodes(student).then(codes => {
      if (!cancelled) setSavedDrafts({ student, codes });
    });
    return () => { cancelled = true; };
  }, [hubData?.student.id, publishedAssignments]);
  const canResumeExam = (code: string) => Boolean(hubData && (
    (savedDrafts?.student === hubData.student.id && savedDrafts.codes.has(code.trim().toUpperCase())) ||
    hasBrowserDraftForCode(code, hubData.student.id)));

  const examById = useMemo(() => {
    const map = new Map<string, StudentHubAssignmentItem>();
    for (const a of publishedAssignments) {
      map.set(a.id, a);
    }
    return map;
  }, [publishedAssignments]);

  const handleFeedbackReceiptUpdated = useCallback(
    (updated: StudentFeedbackNotificationRecord) => {
      setFeedbackNotifications((prev) => {
        const exists = prev.some((p) => p.id === updated.id);
        return exists
          ? prev.map((p) => (p.id === updated.id ? updated : p))
          : [updated, ...prev];
      });
      setActiveFeedbackDetail((prev) =>
        prev && prev.notification.id === updated.id
          ? { ...prev, notification: updated }
          : prev
      );
    },
    []
  );

  const navigateIssueModule = useCallback((modType: string) => {
    if (modType === 'structure_clinic') {
      setWritingInitialSection('clinic');
      setActiveTab('writing');
    } else if (modType === 'writing') {
      setWritingInitialSection('essays');
      setActiveTab('writing');
    } else if (modType === 'speaking') {
      setActiveTab('speaking');
    } else if (modType === 'extensive_reading') {
      setReadingFocusBookId(null);
      setReadingFocusSectionId(null);
      setActiveTab('reading');
    } else if (modType === 'speed_reading') {
      setActiveTab('speed-reading');
    } else if (modType === 'vocab_srs') {
      setActiveTab('srs');
    } else if (modType === 'weakness_drill') {
      setActiveTab('insights');
    } else {
      setActiveTab('assignments');
    }
  }, []);

  const handleOpenFeedbackNotification = useCallback(
    (notif: StudentFeedbackNotificationRecord) => {
      if (isReadingFeedbackModule(notif.module_type)) {
        const fallbackBook =
          readingBooks.find(
            (b) =>
              b.book.id === notif.container_id ||
              Boolean(b.teacher_notes_by_submission_id?.[notif.source_id]) ||
              Boolean(
                notif.section_key &&
                  b.section_titles_by_id?.[notif.section_key]
              )
          ) ?? null;
        const resolvedBookId = notif.container_id || fallbackBook?.book.id || null;
        const resolvedSectionId =
          notif.section_key ||
          fallbackBook?.teacher_notes_by_submission_id?.[notif.source_id]?.section_id ||
          null;
        if (resolvedBookId) {
          setReadingFocusBookId(resolvedBookId);
        }
        setReadingFocusSectionId(resolvedSectionId);
        setReadingFocusFeedbackToken((t) => t + 1);
        setActiveTab('reading');
        return;
      }
      if (notif.module_type === 'writing') {
        const matchedWriting = writingTasks.find(
          (w) =>
            w.id === notif.container_id ||
            w.submission?.id === notif.source_id ||
            w.submission?.id === notif.section_key
        );
        setWritingInitialSection('essays');
        setWritingInitialClinicId(null);
        setWritingFocusTaskId(matchedWriting?.id ?? notif.container_id ?? null);
        setWritingFocusToken((t) => t + 1);
        setActiveTab('writing');
        return;
      }
      if (notif.module_type === 'structure_clinic') {
        setWritingInitialSection('clinic');
        setWritingInitialClinicId(notif.container_id ?? notif.source_id);
        setWritingFocusTaskId(null);
        setActiveTab('writing');
        return;
      }
      if (notif.module_type === 'speaking') {
        const matchedSpeaking = speakingTasks.find(
          (sp) =>
            sp.id === notif.container_id ||
            sp.submission?.id === notif.source_id ||
            sp.submission?.id === notif.section_key
        );
        setSpeakingFocusTaskId(matchedSpeaking?.id ?? notif.container_id ?? null);
        setSpeakingFocusToken((t) => t + 1);
        setActiveTab('speaking');
        return;
      }
      if (notif.module_type === 'error_redo') {
        const match =
          errorRedos.find(
            (r) => r.id === notif.source_id || r.id === notif.container_id
          ) ?? null;
        if (match) {
          setActiveErrorRedo(match);
          return;
        }
      }
      if (notif.module_type === 'issue_report') {
        const matchedIssue = studentIssueReports.find(
          (r) => r.id === notif.source_id
        );
        const fullReply =
          matchedIssue?.teacher_reply?.trim() ||
          notif.summary_preview?.trim() ||
          'Thầy/Cô đã kiểm tra và xử lý câu hỏi em báo lỗi.';
        setActiveFeedbackDetail({
          notification: notif,
          title: matchedIssue
            ? `Phản hồi báo lỗi · ${matchedIssue.container_title}`
            : notif.title,
          subtitle: matchedIssue
            ? `${ISSUE_MODULE_LABELS[matchedIssue.module_type]} · ${matchedIssue.item_label}`
            : 'Phản hồi báo lỗi đề',
          fullText: fullReply,
          badgeText:
            matchedIssue?.status === 'resolved' ? 'Thầy/Cô đã xử lý' : null,
          actionLabel: matchedIssue ? 'Mở khu vực bài tập liên quan' : null,
          onAction: matchedIssue
            ? () => navigateIssueModule(matchedIssue.module_type)
            : null,
        });
        return;
      }
      if (notif.module_type === 'exam') {
        const matchedAsg = publishedAssignments.find(
          (a) =>
            a.id === notif.container_id ||
            a.code === notif.section_key ||
            a.latest_submission?.id === notif.source_id
        );
        const rawRedo = (
          matchedAsg?.redo_note ||
          matchedAsg?.latest_submission?.redo_note ||
          ''
        ).trim();
        const rawPreview = (notif.summary_preview || '').trim();
        const fullText =
          rawRedo.length > rawPreview.length ? rawRedo : rawPreview || rawRedo;
        const sub = matchedAsg?.latest_submission;
        const scoreMeta = sub?.id === notif.source_id && hasReleasedExamScore(matchedAsg)
          ? `Đúng ${sub.score_correct}/${sub.score_total} câu`
          : undefined;

        setActiveFeedbackDetail({
          notification: notif,
          title: matchedAsg
            ? cleanStudentTaskTitle(matchedAsg.title, matchedAsg.code).title
            : notif.title,
          subtitle: scoreMeta || 'Nhận xét / Đánh giá từ Thầy/Cô',
          fullText,
          badgeText: notif.requires_redo ? 'Cần sửa lại' : null,
          actionLabel: matchedAsg ? 'Mở đề bài / Làm lại ngay' : null,
          onAction: matchedAsg
            ? () =>
                onOpenExam(matchedAsg.code, {
                  studentId: hubData?.student.id ?? studentId ?? null,
                })
            : null,
        });
        return;
      }

      setActiveFeedbackDetail({
        notification: notif,
        title: notif.title,
        fullText: notif.summary_preview || notif.title,
      });
    },
    [
      readingBooks,
      writingTasks,
      speakingTasks,
      errorRedos,
      studentIssueReports,
      publishedAssignments,
      navigateIssueModule,
      onOpenExam,
      hubData?.student.id,
      studentId,
    ]
  );

  const enrolledClassIdSet = useMemo(
    () => new Set((hubData?.classes ?? []).map((c) => c.id)),
    [hubData?.classes]
  );

  const isScopedToCurrentStudent = useCallback(
    (item: {
      status?: string | null;
      target_class_ids?: string[] | null;
      assigned_student_ids?: string[] | null;
    }) => {
      const sid = hubData?.student?.id;
      if (!sid) return false;
      if (item.status && item.status !== 'published') {
        return false;
      }
      if (hubData?.student?.is_test_student || hubData?.student?.is_demo_account) {
        return true;
      }
      const targets = item.target_class_ids ?? [];
      const assigned = item.assigned_student_ids ?? [];
      if (targets.length === 0 && assigned.length === 0) {
        return false;
      }
      return (
        assigned.includes(sid) || targets.some((cid) => enrolledClassIdSet.has(cid))
      );
    },
    [
      hubData?.student?.id,
      hubData?.student?.is_test_student,
      hubData?.student?.is_demo_account,
      enrolledClassIdSet,
    ]
  );

  const scopedWritingTasks = useMemo(
    () => writingTasks.filter((w) => isScopedToCurrentStudent(w)),
    [writingTasks, isScopedToCurrentStudent]
  );

  const scopedStructureClinics = useMemo(() => {
    const sid = hubData?.student?.id;
    if (!sid) return [];
    return structureClinics
      .filter((sc) => isScopedToCurrentStudent(sc))
      .map((sc) => ({
        ...sc,
        teacher_personal_note:
          sc.student_personal_notes?.[sid]?.trim() ||
          sc.teacher_personal_note ||
          null,
      }));
  }, [structureClinics, hubData?.student?.id, isScopedToCurrentStudent]);

  const scopedSpeakingTasks = useMemo(
    () => speakingTasks.filter((sp) => isScopedToCurrentStudent(sp)),
    [speakingTasks, isScopedToCurrentStudent]
  );

  const scopedSpeedTasks = useMemo(
    () => speedTasks.filter((st) => isScopedToCurrentStudent(st)),
    [speedTasks, isScopedToCurrentStudent]
  );

  const scopedReadingBooks = useMemo(
    () =>
      readingBooks.filter((rb) =>
        isScopedToCurrentStudent({
          status: rb.book.status,
          target_class_ids:
            (rb.book as { target_class_ids?: string[] }).target_class_ids ?? [],
          assigned_student_ids: rb.book.assigned_student_ids ?? [],
        })
      ),
    [readingBooks, isScopedToCurrentStudent]
  );

  const unifiedSummary = useMemo(
    () =>
      buildUnifiedStudentTasks({
        assignments: publishedAssignments,
        writingTasks: scopedWritingTasks,
        structureClinics: scopedStructureClinics,
        speakingTasks: scopedSpeakingTasks,
        speedTasks: scopedSpeedTasks,
        speedAttempts,
        readingBooks: scopedReadingBooks,
        listeningRedos,
        errorRedos,
        videoWorksheets: videoWorksheets?.studentId === hubData?.student.id ? videoWorksheets?.items : [],
      }),
    [
      publishedAssignments,
      scopedWritingTasks,
      scopedStructureClinics,
      scopedSpeakingTasks,
      scopedSpeedTasks,
      speedAttempts,
      scopedReadingBooks,
      listeningRedos,
      errorRedos,
      videoWorksheets,
      hubData?.student.id,
    ]
  );

  const enrolledClasses = hubData?.classes ?? [];
  const activeTracks: StudentTrackId[] = useMemo(
    () => resolveStudentActiveTracks(hubData?.student, enrolledClasses),
    [hubData?.student, enrolledClasses]
  );

  const studentTrackGoals = useMemo(
    () => buildStudentTrackGoals(hubData?.student, enrolledClasses),
    [hubData?.student, enrolledClasses]
  );

  useEffect(() => {
    if (activeTracks.length <= 1 && trackFilter !== 'all') {
      setTrackFilter('all');
    }
  }, [activeTracks.length, trackFilter]);

  const availableTaskTracks = useMemo(() => {
    const set = new Set<AssignmentTrack>();
    for (const t of unifiedSummary.tasks) {
      if (
        t.kind !== 'video_worksheet' &&
        t.kind !== 'reading' &&
        t.kind !== 'worksheet'
      ) {
        set.add(t.track);
      }
    }
    return Array.from(set);
  }, [unifiedSummary.tasks]);

  const readingShelf = useMemo(
    () => selectStudentReadingShelf(scopedReadingBooks, feedbackNotifications),
    [scopedReadingBooks, feedbackNotifications]
  );

  const todoTasksCount = unifiedSummary.tasks.filter(t =>
    (t.status === 'not_started' || t.status === 'needs_redo') &&
    !(t.kind === 'reading' && t.targetId && readingShelf.shelfBookIds.has(t.targetId))
  ).length;

  // Preload returning/authenticated student's priority StoryScene image immediately in parallel to data fetches.
  const preloadStudentId = hubData?.student.id ?? savedSession?.studentId;
  useEffect(() => {
    if (!preloadStudentId) return;
    preloadTodaySceneImages(pickTodayScenePreloadEntries(readTodaySceneCache(preloadStudentId)));
  }, [preloadStudentId]);

  // Display saved StoryScene preview strictly scoped to the authenticated student while reading books load.
  const cachedShelfBookPreview = useMemo(() => {
    const stuId = hubData?.student.id;
    if (!stuId) return null;
    return toCachedShelfBookPreview(readTodaySceneCache(stuId));
  }, [hubData?.student.id]);

  const todayTaskGroups = useMemo(() => {
    const groups: Record<AssignmentFilter, UnifiedStudentTask[]> = { todo: [], redo: [], completed: [] };
    for (const task of unifiedSummary.tasks) {
      // Books live in the bookshelf. Reading worksheets still belong in the assignment list.
      if (task.kind === 'reading' && task.targetId && readingShelf.shelfBookIds.has(task.targetId)) continue;
      if (trackFilter !== 'all' && task.track !== trackFilter &&
          task.kind !== 'video_worksheet' && task.kind !== 'reading' && task.kind !== 'worksheet') continue;
      if (task.status === 'not_started') groups.todo.push(task);
      else if (task.status === 'needs_redo') groups.redo.push(task);
      else if (task.status === 'completed' || task.status === 'submitted_pending') groups.completed.push(task);
    }
    return groups;
  }, [unifiedSummary.tasks, trackFilter, readingShelf.shelfBookIds]);

  const handleOpenReadingBookshelf = useCallback(() => {
    setReadingFocusBookId(null);
    setReadingFocusSectionId(null);
    if (hubData && activeTab !== 'reading' && (readingBooksState === 'ready' || readingBooksState === 'error')) {
      void loadReadingBooks(activePin, hubData.student.id);
    }
    setActiveTab('reading');
  }, [activePin, activeTab, hubData?.student.id, loadReadingBooks, readingBooksState]);

  const handleOpenReadingBook = useCallback(
    (bookId: string) => {
      const unreadNotifForBook = feedbackNotifications.find(
        (n) =>
          isReadingFeedbackModule(n.module_type) &&
          !n.seen_at &&
          n.container_id === bookId
      );
      setReadingFocusBookId(bookId);
      setReadingFocusSectionId(unreadNotifForBook?.section_key ?? null);
      if (unreadNotifForBook) {
        setReadingFocusFeedbackToken((t) => t + 1);
      }
      setActiveTab('reading');
    },
    [feedbackNotifications]
  );

  const handleOpenUnifiedTask = useCallback(
    (task: UnifiedStudentTask) => {
      if (task.kind === 'video_worksheet' && task.targetId && hubData?.student.id) {
        setOpenVideoWorksheet({ studentId: hubData.student.id, id: task.targetId });
        return;
      }
      if (task.kind === 'error_redo' && task.targetId) {
        const match =
          errorRedos.find((r) => r.id === task.targetId) ?? null;
        if (match) {
          setActiveErrorRedo(match);
        }
        return;
      }
      if (task.kind === 'listening_redo' && task.targetId) {
        const match =
          listeningRedos.find((r) => r.task.id === task.targetId) ?? null;
        if (match) {
          setActiveListeningRedo(match);
        }
        return;
      }
      if (task.kind === 'exam' && task.examCode) {
        onOpenExam(task.examCode);
        return;
      }
      if (task.kind === 'writing') {
        setWritingFocusTaskId(task.targetId ?? null);
        setWritingInitialSection('essays');
        setWritingInitialClinicId(null);
        setActiveTab('writing');
        return;
      }
      if (task.kind === 'structure_clinic') {
        setWritingInitialSection('clinic');
        setWritingInitialClinicId(task.targetId ?? null);
        setActiveTab('writing');
        return;
      }
      if (task.kind === 'speaking') {
        setSpeakingFocusTaskId(task.targetId ?? null);
        setActiveTab('speaking');
        return;
      }
      if (task.kind === 'speed_reading') {
        setSpeedReadingFocusTaskId(task.targetId ?? null);
        setActiveTab('speed-reading');
        return;
      }
      if (task.kind === 'reading' || task.kind === 'worksheet') {
        if (task.targetId) {
          handleOpenReadingBook(task.targetId);
        } else {
          handleOpenReadingBookshelf();
        }
      }
    },
    [
      onOpenExam,
      listeningRedos,
      errorRedos,
      handleOpenReadingBook,
      handleOpenReadingBookshelf,
      hubData?.student.id,
    ]
  );

  const handleVideoWorksheetSubmitted = (submission: VideoWorksheetSubmission) => {
    const { id, assignment_id, student_id, submitted_at, reviewed_at } = submission;
    const summary = { id, assignment_id, student_id, submitted_at, reviewed_at };
    setVideoWorksheets((previous) => {
      if (!previous || previous.studentId !== submission.student_id) return previous;
      return {
        ...previous,
        items: previous.items.map((item) => item.assignment.id === submission.assignment_id
          ? { ...item, submission: summary } : item),
      };
    });
  };

  const handleCardsUpdated = useCallback((nextCards: VocabCardRecord[]) => {
    setHubData((prev) => (prev ? { ...prev, vocab_cards: nextCards } : prev));
  }, []);

  const handleSessionSaved = useCallback((session: VocabGameSessionRecord) => {
    setHubData((prev) =>
      prev
        ? {
            ...prev,
            recent_game_sessions: [session, ...prev.recent_game_sessions].slice(0, 15),
          }
        : prev
    );
  }, []);

  // Strict frontend defense-in-depth: only expose error items belonging to current student & unmastered
  const ownErrorItems = useMemo(() => {
    const items = weaknessProfile?.error_items ?? [];
    const curStuId = hubData?.student?.id;
    return items.filter(
      (it) => (!curStuId || it.student_id === curStuId) && it.status !== 'mastered'
    );
  }, [weaknessProfile, hubData?.student?.id]);

  const filteredOwnErrorItems = useMemo(() => {
    if (insightsTrackFilter === 'all') return ownErrorItems;
    return ownErrorItems.filter(
      (it) => !it.track || it.track === insightsTrackFilter
    );
  }, [ownErrorItems, insightsTrackFilter]);

  const partHealthScores = useMemo(() => {
    if (!weaknessProfile) return [];
    return computePartHealthScores(
      weaknessProfile.part_stats,
      filteredOwnErrorItems
    );
  }, [weaknessProfile, filteredOwnErrorItems]);

  const rankedWeaknesses = useMemo(() => {
    if (!weaknessProfile) return [];
    const tagMasteryList =
      progressResult?.summary?.error_bank_summary?.tag_mastery_list;
    return rankStudentWeaknesses(filteredOwnErrorItems, 12, tagMasteryList);
  }, [weaknessProfile, filteredOwnErrorItems, progressResult]);

  const topWeakness = rankedWeaknesses[0] ?? null;

  const dailySessionPlan = useMemo(
    () =>
      buildDailyGuidedSessionPlan({
        budget, level: practiceLevel(weaknessProfile?.part_stats ?? []),
        studentId: hubData?.student.id ?? '',
        vocabCards: hubData?.vocab_cards ?? [],
        errorItems: ownErrorItems,
        errorRedos,
        listeningRedos,
        structureClinics: scopedStructureClinics,
        speedTasks: scopedSpeedTasks,
        speedAttempts,
        preferredVocabDirection: hubData?.student.vocab_study_direction,
      }),
    [
      hubData?.student.id,
      hubData?.student.vocab_study_direction,
      hubData?.vocab_cards,
      ownErrorItems,
      errorRedos,
      listeningRedos,
      scopedStructureClinics,
      scopedSpeedTasks,
      speedAttempts,
      dailySessionNonce, budget, today, weaknessProfile,
    ]
  );

  const handleReviewMissedInFlashcard = useCallback((words: string[]) => {
    setSrsFocusWords(words);
    setActiveTab('srs');
  }, []);

  const currentTotalScore =
    (typeof hubData?.student?.current_scores?.toeic === 'number'
      ? hubData.student.current_scores.toeic
      : null) ??
    (hubData?.student?.current_listening ?? 0) + (hubData?.student?.current_reading ?? 0);

  const cumulativeAccuracyPct = useMemo(() => {
    let correct = 0;
    let total = 0;
    for (const a of publishedAssignments) {
      const s = a.latest_submission;
      if (!s || !hasReleasedExamScore(a)) continue;
      correct += s.score_correct;
      total += s.score_total;
    }
    return total > 0 ? Math.round((correct / total) * 100) : null;
  }, [publishedAssignments]);

  const primaryGoalTargetLabel = useMemo(
    () =>
      hubData
        ? formatStudentGoalsHeadline(hubData.student, enrolledClasses)
        : 'TOEIC 600+',
    [hubData, enrolledClasses]
  );

  const writingCompletedCount = useMemo(
    () => scopedWritingTasks.filter((w) => w.submission?.workflow_status === 'completed').length,
    [scopedWritingTasks]
  );
  const speakingCompletedCount = useMemo(
    () => scopedSpeakingTasks.filter((s) => s.submission?.workflow_status === 'completed').length,
    [scopedSpeakingTasks]
  );
  const clinicCompletedCount = useMemo(
    () => scopedStructureClinics.filter((c) => c.submission?.workflow_status === 'completed').length,
    [scopedStructureClinics]
  );
  const readingCompletedCount = useMemo(
    () => readingShelf.allBooks.reduce((sum, b) => sum + b.completedSections, 0),
    [readingShelf.allBooks]
  );

  const primaryJourneyView = useMemo(() => {
    const primaryGoal = studentTrackGoals[0];
    if (!hubData?.student || !primaryGoal) return null;
    return computeJourneyRailViews({
      track: primaryGoal.track,
      goal: primaryGoal,
      student: hubData.student,
      records: journeyRails,
      signals: {
        errorBank: ownErrorItems,
        speedReadingAttempts: speedAttempts,
        writingCompletedCount,
        speakingCompletedCount,
        clinicCompletedCount,
        readingCompletedCount,
      },
    });
  }, [
    studentTrackGoals,
    hubData?.student,
    journeyRails,
    ownErrorItems,
    speedAttempts,
    writingCompletedCount,
    speakingCompletedCount,
    clinicCompletedCount,
    readingCompletedCount,
  ]);

  const handleOpenPinnedJourneyAction = useCallback(
    (action: { type: JourneyActionType; id?: string | null }) => {
      if (action.type === 'exam' && action.id) {
        const matchTask = unifiedSummary.tasks.find(
          (t) => t.kind === 'exam' && t.targetId === action.id
        );
        if (matchTask) {
          handleOpenUnifiedTask(matchTask);
          return;
        }
        setActiveTab('assignments');
        return;
      }
      if (action.type === 'error_redo') {
        const pendingRedo = errorRedos.find((r) => r.workflow_status !== 'completed');
        if (pendingRedo) {
          setActiveErrorRedo(pendingRedo);
          return;
        }
        setActiveTab('insights');
        return;
      }
      if (action.type === 'reading') {
        if (action.id) {
          handleOpenReadingBook(action.id);
        } else if (readingShelf.allBooks.length === 1) {
          handleOpenReadingBook(readingShelf.allBooks[0].bookId);
        } else {
          handleOpenReadingBookshelf();
        }
        return;
      }
      if (action.type === 'speed_reading') {
        setActiveTab('speed-reading');
        return;
      }
      if (action.type === 'writing') {
        setWritingInitialSection('essays');
        setWritingInitialClinicId(null);
        setActiveTab('writing');
        return;
      }
      if (action.type === 'speaking') {
        setActiveTab('speaking');
        return;
      }
      if (action.type === 'srs') {
        setActiveTab('srs');
        return;
      }
      if (action.type === 'insights') {
        setActiveTab('insights');
        return;
      }
      setActiveTab('assignments');
    },
    [
      unifiedSummary.tasks,
      handleOpenUnifiedTask,
      errorRedos,
      handleOpenReadingBook,
      handleOpenReadingBookshelf,
      readingShelf.allBooks,
    ]
  );

  const readingTotalSections = useMemo(
    () => readingShelf.allBooks.reduce((sum, b) => sum + b.totalSections, 0),
    [readingShelf.allBooks]
  );

  const progressTimeRange = useMemo(
    () => resolveProgressTimeRange(today, progressTimePreset, progressCustomStart, progressCustomEnd),
    [today, progressTimePreset, progressCustomStart, progressCustomEnd]
  );

  const progressCohort = useMemo(
    () => buildStudentProgressCohort(publishedAssignments, today, Date.now(), activeTracks),
    [publishedAssignments, today, activeTracks],
  );

  const speedWpmBars: FcBentoMiniBar[] = useMemo(() => {
    const now = Date.now();
    return speedAttempts
      .filter(att => att.student_id === hubData?.student.id &&
        typeof att.wpm_score === 'number' && Number.isFinite(att.wpm_score) && att.wpm_score > 0 &&
        !att.is_suspicious_wpm && Date.parse(att.created_at) <= now)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, 6)
      .map((att, idx) => ({
        label: `Lượt ${idx + 1}`,
        value: att.wpm_score!,
        max: 350,
        display: `${att.wpm_score}`,
        tooltip: `${att.task_title || 'Bài đọc nhanh'} · ${getAttemptDateKey(att.created_at).split('-').reverse().join('/')}`,
      }));
  }, [speedAttempts, hubData?.student.id]);

  const bentoVocabChips = useMemo(() => {
    const cards = hubData?.vocab_cards ?? [];
    if (cards.length === 0) return [];
    const now = Date.now();
    const sorted = cards.toSorted((a, b) => {
      const aDue = new Date(a.next_review_at).getTime() <= now ? 0 : 1;
      const bDue = new Date(b.next_review_at).getTime() <= now ? 0 : 1;
      return aDue - bDue;
    });
    return sorted.slice(0, 10).map((c) => ({
      id: c.id,
      word: c.word,
      meaning: c.toeic_meaning,
    }));
  }, [hubData]);

  const { writtenFeedbackItems, collapsedAutoGradedItems, unreadWrittenCount } =
    useMemo(() => {
      type TimelineRow = FcTimelineItem<
        'all' | 'redo' | 'exam' | 'writing' | 'speaking'
      > & {
        sortIso: string;
        isUnread?: boolean;
      };

      const written: TimelineRow[] = [];
      const autoCollapsed: TimelineRow[] = [];

      // 0. 2-way Teacher Feedback Notifications (Reading / Extensive Reading, Writing, Clinic, Speaking, Exam, Issue)
      for (const n of feedbackNotifications) {
        const isUnread = !n.seen_at;
        const cats: Array<'all' | 'redo' | 'exam' | 'writing' | 'speaking'> =
          n.module_type === 'writing' || n.module_type === 'structure_clinic'
            ? n.requires_redo
              ? ['writing', 'redo']
              : ['writing']
            : n.module_type === 'speaking'
              ? n.requires_redo
                ? ['speaking', 'redo']
                : ['speaking']
              : n.module_type === 'exam' || n.module_type === 'error_redo'
                ? n.requires_redo
                  ? ['exam', 'redo']
                  : ['exam']
                : n.requires_redo
                  ? ['all', 'redo']
                  : ['all'];

        let cleanTitle = n.title;
        let moduleSubtitle = 'Phản hồi từ Thầy/Cô';
        let noteText: string | null = n.summary_preview || null;

        if (isReadingFeedbackModule(n.module_type)) {
          const resolved = extractRealReadingFeedbackQuote(n, [], readingBooks);
          cleanTitle = resolved.displayTitle;
          moduleSubtitle = n.container_id && worksheetIds.has(n.container_id) ? 'Phiếu bài tập' : 'Đọc mở rộng';
          noteText = resolved.quote;
        } else if (n.module_type === 'writing') {
          moduleSubtitle = 'IELTS Writing';
        } else if (n.module_type === 'structure_clinic') {
          moduleSubtitle = 'Phòng khám Cấu trúc';
        } else if (n.module_type === 'speaking') {
          moduleSubtitle = 'Speaking';
        } else if (n.module_type === 'error_redo') {
          moduleSubtitle = 'Làm lại câu yếu';
        } else if (n.module_type === 'issue_report') {
          moduleSubtitle = 'Phản hồi báo lỗi';
        } else {
          cleanTitle = cleanStudentTaskTitle(n.title).title;
          moduleSubtitle = 'Bài tập / Đề thi';
        }

        written.push({
          id: `tl-notif-${n.id}`,
          categories: cats,
          title: cleanTitle,
          subtitle: moduleSubtitle,
          timestamp: new Date(n.sent_at).toLocaleDateString('vi-VN'),
          badge: isUnread
            ? 'Mới chưa xem'
            : n.student_reaction === 'understood'
              ? 'Đã hiểu'
              : n.student_reaction === 'has_question'
                ? 'Đã hỏi thêm'
                : 'Đã xem',
          badgeClass: isUnread
            ? 'bg-fc-primary border-fc-primary text-white'
            : n.student_reaction === 'understood'
              ? 'bg-fc-success-bg border-fc-success/30 text-fc-success-ink'
              : 'bg-white border-fc-divider text-fc-muted',
          isNew: isUnread,
          isUnread,
          note: noteText,
          actionLabel: 'Mở xem lời phê',
          onAction: () => handleOpenFeedbackNotification(n),
          sortIso: n.sent_at ?? n.created_at ?? '',
        });
      }

      const notifExamSubIds = new Set(
        feedbackNotifications
          .filter((n) => n.module_type === 'exam')
          .map((n) => n.source_id)
      );

      for (const a of publishedAssignments) {
        const sub = a.latest_submission;
        if (!sub || notifExamSubIds.has(sub.id)) continue;
        const isRedo = sub.status === 'needs_redo';
        const cleaned = cleanStudentTaskTitle(a.title, a.code);
        const teacherWritten = (sub.redo_note || '').trim();
        const summary = hasReleasedExamScore(a)
          ? `Đúng ${sub.score_correct}/${sub.score_total} câu`
          : 'Bài tập / Đề thi';

        const row: TimelineRow = {
          id: `tl-exam-${a.id}`,
          categories: isRedo ? ['exam', 'redo'] : ['exam'],
          title: cleaned.title,
          subtitle: summary,
          timestamp: new Date(sub.submitted_at).toLocaleDateString('vi-VN'),
          badge: isRedo ? 'Cần sửa lại' : sub.status === 'reviewed' ? 'GV đã duyệt' : 'Đã nộp',
          badgeClass: isRedo
            ? 'bg-fc-error-bg border-fc-error/30 text-fc-error'
            : 'bg-fc-success-bg border-fc-success/30 text-fc-success-ink',
          isNew: isRedo,
          note: teacherWritten || null,
          actionLabel: teacherWritten
            ? 'Mở xem lời phê'
            : isRedo
              ? 'Làm lại ngay'
              : 'Xem lại',
          onAction: () => {
            if (teacherWritten) {
              setActiveFeedbackDetail({
                notification: {
                  id: `synthetic-exam-${sub.id}`,
                  student_id: hubData?.student.id ?? studentId ?? '',
                  module_type: 'exam',
                  source_id: sub.id,
                  container_id: a.id,
                  section_key: a.code,
                  title: cleaned.title,
                  summary_preview: teacherWritten,
                  requires_redo: isRedo,
                  sent_at: sub.submitted_at,
                  seen_at: null,
                  acknowledged_at: null,
                  student_reaction: null,
                  student_followup_note: null,
                  teacher_seen_followup_at: null,
                  created_at: sub.submitted_at,
                  updated_at: sub.submitted_at,
                },
                title: cleaned.title,
                subtitle: summary,
                fullText: teacherWritten,
                badgeText: isRedo ? 'Cần sửa lại' : null,
                actionLabel: isRedo ? 'Làm lại ngay' : 'Mở bài tập',
                onAction: () =>
                  onOpenExam(a.code, {
                    studentId: hubData?.student.id ?? studentId ?? null,
                  }),
              });
              return;
            }
            onOpenExam(a.code, {
              studentId: hubData?.student.id ?? studentId ?? null,
            });
          },
          sortIso: sub.submitted_at ?? '',
        };

        if (isRedo || Boolean(teacherWritten)) {
          written.push(row);
        } else {
          autoCollapsed.push(row);
        }
      }

      for (const w of writingTasks) {
        const sub = w.submission;
        if (!sub) continue;
        if (feedbackNotifications.some((n) => n.module_type === 'writing' && n.source_id === sub.id)) {
          continue;
        }
        const isRedo = sub.workflow_status === 'needs_redo';
        const hasWritten = Boolean(sub.teacher_overall_feedback?.trim());
        if (!isRedo && !hasWritten) continue;
        const band = sub.criteria_scores?.overall_band;
        written.push({
          id: `tl-writing-${w.id}`,
          categories: isRedo ? ['writing', 'redo'] : ['writing'],
          title: w.title,
          subtitle:
            typeof band === 'number'
              ? `IELTS Writing · Band ${band.toFixed(1)}`
              : 'IELTS Writing',
          timestamp: new Date(sub.updated_at).toLocaleDateString('vi-VN'),
          badge: isRedo ? 'Viết lại Bản 2' : PROGRESS_STATUS_META[sub.workflow_status].shortLabel,
          badgeClass: PROGRESS_STATUS_META[sub.workflow_status].badgeClass,
          isNew: isRedo,
          note: sub.teacher_overall_feedback || null,
          actionLabel: 'Mở Writing',
          onAction: () => {
            setWritingInitialSection('essays');
            setActiveTab('writing');
          },
          sortIso: sub.updated_at ?? '',
        });
      }

      for (const sc of structureClinics) {
        const sub = sc.submission;
        if (!sub) continue;
        if (
          feedbackNotifications.some(
            (n) =>
              n.module_type === 'structure_clinic' &&
              (n.source_id === sc.id || n.section_key === sub.id)
          )
        ) {
          continue;
        }
        const isRedo = sub.workflow_status === 'needs_redo';
        const hasWritten = Boolean(sub.teacher_feedback?.trim());
        if (!isRedo && !hasWritten) continue;
        written.push({
          id: `tl-clinic-${sc.id}`,
          categories: isRedo ? ['writing', 'redo'] : ['writing'],
          title: sc.title,
          subtitle: `Phòng khám Cấu trúc · ${sc.target_structure}`,
          timestamp: new Date(sub.updated_at).toLocaleDateString('vi-VN'),
          badge: PROGRESS_STATUS_META[sub.workflow_status].shortLabel,
          badgeClass: PROGRESS_STATUS_META[sub.workflow_status].badgeClass,
          isNew: isRedo,
          note: sub.teacher_feedback || null,
          actionLabel: 'Mở Clinic',
          onAction: () => {
            setWritingInitialSection('clinic');
            setWritingInitialClinicId(sc.id);
            setActiveTab('writing');
          },
          sortIso: sub.updated_at ?? '',
        });
      }

      for (const sp of speakingTasks) {
        const sub = sp.submission;
        if (!sub) continue;
        if (feedbackNotifications.some((n) => n.module_type === 'speaking' && n.source_id === sub.id)) {
          continue;
        }
        const isRedo = sub.workflow_status === 'needs_redo';
        const hasWritten =
          Boolean(sub.teacher_overall_feedback?.trim()) ||
          (sub.timestamp_notes?.length ?? 0) > 0;
        if (!isRedo && !hasWritten) continue;
        written.push({
          id: `tl-speaking-${sp.id}`,
          categories: isRedo ? ['speaking', 'redo'] : ['speaking'],
          title: sp.title,
          subtitle: `Speaking & Shadowing (${sub.timestamp_notes?.length ?? 0} mốc góp ý)`,
          timestamp: new Date(sub.updated_at).toLocaleDateString('vi-VN'),
          badge: PROGRESS_STATUS_META[sub.workflow_status].shortLabel,
          badgeClass: PROGRESS_STATUS_META[sub.workflow_status].badgeClass,
          isNew: isRedo,
          note: sub.teacher_overall_feedback || null,
          actionLabel: 'Nghe góp ý',
          onAction: () => setActiveTab('speaking'),
          sortIso: sub.updated_at ?? '',
        });
      }

      for (const r of studentIssueReports) {
        const hasTeacherAction = r.status !== 'open' || Boolean(r.teacher_reply?.trim());
        if (!hasTeacherAction) continue;
        if (feedbackNotifications.some((n) => n.module_type === 'issue_report' && n.source_id === r.id)) {
          continue;
        }
        const categories: ('all' | 'redo' | 'exam' | 'writing' | 'speaking')[] =
          r.module_type === 'writing' || r.module_type === 'structure_clinic'
            ? ['writing']
            : r.module_type === 'speaking'
              ? ['speaking']
              : r.module_type === 'exam' || r.module_type === 'weakness_drill'
                ? ['exam']
                : ['all'];
        const sortIso = r.resolved_at ?? r.created_at ?? '';
        written.push({
          id: `tl-issue-${r.id}`,
          categories,
          title: `Phản hồi báo lỗi · ${r.container_title}`,
          subtitle: `${ISSUE_MODULE_LABELS[r.module_type]} · ${r.item_label}`,
          timestamp: new Date(sortIso).toLocaleDateString('vi-VN'),
          badge:
            r.status === 'resolved'
              ? 'Thầy/Cô đã xử lý'
              : r.status === 'dismissed'
                ? 'Đã xem'
                : 'Có phản hồi',
          badgeClass:
            r.status === 'resolved'
              ? 'bg-fc-success-bg border-fc-success/30 text-fc-success-ink'
              : 'bg-fc-selected border-fc-selected-border text-fc-pressed',
          isNew: false,
          note: r.teacher_reply || 'Thầy/Cô đã kiểm tra và xử lý câu hỏi em báo lỗi.',
          actionLabel: 'Mở xem lời phê',
          onAction: () => {
            const replyFull =
              r.teacher_reply ||
              'Thầy/Cô đã kiểm tra và xử lý câu hỏi em báo lỗi.';
            setActiveFeedbackDetail({
              notification: {
                id: `synthetic-issue-${r.id}`,
                student_id: hubData?.student.id ?? studentId ?? '',
                module_type: 'issue_report',
                source_id: r.id,
                container_id: r.container_id ?? null,
                section_key: r.module_type,
                title: `Phản hồi báo lỗi · ${r.container_title}`,
                summary_preview: replyFull,
                requires_redo: false,
                sent_at: sortIso,
                seen_at: null,
                acknowledged_at: null,
                student_reaction: null,
                student_followup_note: null,
                teacher_seen_followup_at: null,
                created_at: r.created_at,
                updated_at: sortIso,
              },
              title: `Phản hồi báo lỗi · ${r.container_title}`,
              subtitle: `${ISSUE_MODULE_LABELS[r.module_type]} · ${r.item_label}`,
              fullText: replyFull,
              badgeText: r.status === 'resolved' ? 'Thầy/Cô đã xử lý' : null,
              actionLabel: 'Mở khu vực bài tập liên quan',
              onAction: () => navigateIssueModule(r.module_type),
            });
          },
          sortIso,
        });
      }

      // Unread notifications MUST always rank at the very top
      written.sort((a, b) => {
        const ua = a.isUnread ? 0 : 1;
        const ub = b.isUnread ? 0 : 1;
        if (ua !== ub) return ua - ub;
        return String(b.sortIso ?? '').localeCompare(String(a.sortIso ?? ''));
      });

      autoCollapsed.sort((a, b) =>
        String(b.sortIso ?? '').localeCompare(String(a.sortIso ?? ''))
      );

      return {
        writtenFeedbackItems: written.slice(0, 15),
        collapsedAutoGradedItems: autoCollapsed.slice(0, 10),
        unreadWrittenCount: written.filter((x) => x.isUnread).length,
      };
    }, [
      publishedAssignments,
      writingTasks,
      structureClinics,
      speakingTasks,
      studentIssueReports,
      readingBooks,
      worksheetIds,
      feedbackNotifications,
      handleOpenFeedbackNotification,
      navigateIssueModule,
      hubData?.student.id,
      studentId,
      onOpenExam,
    ]);

  const writingPendingCount = useMemo(
    () =>
      scopedWritingTasks.filter((w) => w.submission?.workflow_status !== 'completed')
        .length +
      scopedStructureClinics.filter(
        (c) => c.submission?.workflow_status !== 'completed'
      ).length,
    [scopedWritingTasks, scopedStructureClinics]
  );

  const speakingPendingCount = useMemo(
    () =>
      scopedSpeakingTasks.filter((s) => s.submission?.workflow_status !== 'completed')
        .length,
    [scopedSpeakingTasks]
  );

  const primaryNavItems: readonly FcPillTabItem<PrimaryNavTab>[] = useMemo(
    () => [
      {
        id: 'assignments',
        label: 'Hôm nay',
        icon: BookOpenCheck,
      },
      {
        id: 'reading',
        label: 'Đọc mở rộng',
        icon: BookOpen,
        badge: readingShelf.activeCount > 0 ? readingShelf.activeCount : null,
      },
      {
        id: 'writing',
        label: 'Kỹ năng',
        icon: PenTool,
        badge:
          writingPendingCount + speakingPendingCount > 0
            ? writingPendingCount + speakingPendingCount
            : null,
      },
      {
        id: 'vocab',
        label: 'Từ vựng',
        icon: Layers,
        badge: dueVocabCount > 0 ? dueVocabCount : null,
      },
      {
        id: 'insights',
        label: 'Tiến độ',
        icon: BarChart3,
      },
    ],
    [dueVocabCount, readingShelf.activeCount, writingPendingCount, speakingPendingCount]
  );

  const mobileNavItems: readonly FcNotchedTabItem<PrimaryNavTab>[] = useMemo(
    () => [
      {
        id: 'assignments',
        label: 'Hôm nay',
        icon: BookOpenCheck,
      },
      {
        id: 'reading',
        label: 'Đọc sách',
        icon: BookOpen,
        badge: readingShelf.activeCount,
      },
      {
        id: 'writing',
        label: 'Kỹ năng',
        icon: PenTool,
        badge: writingPendingCount + speakingPendingCount,
      },
      {
        id: 'vocab',
        label: 'Từ vựng',
        icon: Layers,
        badge: dueVocabCount,
      },
      {
        id: 'insights',
        label: 'Tiến độ',
        icon: BarChart3,
      },
    ],
    [dueVocabCount, readingShelf.activeCount, writingPendingCount, speakingPendingCount]
  );

  const vocabSubTabItems: readonly FcElasticTabItem<'srs' | 'arcade' | 'paraphrase'>[] = useMemo(
    () => [
      {
        id: 'srs',
        label: 'Ôn thẻ',
        icon: Layers,
        badge: dueVocabCount > 0 ? dueVocabCount : null,
      },
      { id: 'paraphrase', label: 'Diễn đạt lại', icon: GitCompareArrows },
      {
        id: 'arcade',
        label: 'Trò chơi',
        icon: Gamepad2,
      },
    ],
    [dueVocabCount]
  );

  const skillSubTabItems: readonly FcElasticTabItem<
    'writing' | 'speaking' | 'speed-reading'
  >[] = useMemo(
    () => [
      {
        id: 'writing',
        label: 'Viết',
        icon: PenTool,
        badge: writingPendingCount > 0 ? writingPendingCount : null,
      },
      {
        id: 'speaking',
        label: 'Nói',
        icon: Mic,
        badge: speakingPendingCount > 0 ? speakingPendingCount : null,
      },
      {
        id: 'speed-reading',
        label: 'Đọc nhanh',
        icon: Zap,
      },
    ],
    [writingPendingCount, speakingPendingCount]
  );

  const trackFilterTabs: readonly FcElasticTabItem<AssignmentTrack | 'all'>[] = useMemo(
    () => [
      { id: 'all', label: 'Tất cả mục tiêu' },
      ...availableTaskTracks.map((tr) => ({
        id: tr,
        label: TRACK_META[tr].shortLabel,
      })),
    ],
    [availableTaskTracks]
  );

  const recommendation = recommendTask(
    unifiedSummary.tasks, budget, canResumeExam, topWeakness?.part ?? ownErrorItems[0]?.part,
  );
  const featuredBook = recommendation.task?.readingProgress;
  const featuredTitle = recommendation.task?.title;
  useEffect(() => {
    const stuId = hubData?.student.id;
    if (!stuId || readingBooksState !== 'ready') return;
    if (!featuredBook) {
      clearTodaySceneCache(stuId);
      return;
    }
    writeTodaySceneCache(stuId, {
      ...featuredBook,
      title: featuredTitle,
      completedSections: featuredBook.completed,
      totalSections: featuredBook.total,
    });
  }, [hubData?.student.id, readingBooksState, featuredBook, featuredTitle]);

  const submittedCount = todayTaskGroups.completed.length;
  const assignedCount = submittedCount + todayTaskGroups.todo.length + todayTaskGroups.redo.length;
  const handleQuickPractice = () => {
    const batch = ownErrorItems.slice(0, 5);
    if (batch.length > 0) {
      setActiveSelfPractice({
        title: `Gói rèn phản xạ nhanh · ${batch.length} câu`,
        subtitle: topWeakness?.prescription.weaknessTitle
          ? toStudentActionableTip(topWeakness.prescription.weaknessTitle)
          : 'Luyện lại các câu em hay sai',
        items: batch,
        batchEndIndex: batch.length,
      });
    }
    setActiveTab('insights');
  };
  const fallbackPractice = ownErrorItems.length > 0
    ? { title: `Luyện lại ${Math.min(5, ownErrorItems.length)} câu hay sai`, label: 'Luyện nhanh', onOpen: handleQuickPractice }
    : hubData?.vocab_cards.length
      ? { title: 'Ôn từ vựng đã học', label: 'Mở luyện từ vựng', onOpen: () => setActiveTab('arcade') }
      : null;

  // The insights panel is the only consumer of the merged session history.
  const progressStudentId = activeTab === 'insights' && !activeSelfPractice
    ? hubData?.student.id : undefined;
  const readyErrors = useMemo(() => {
    if (!progressStudentId) return [];
    return filteredOwnErrorItems.filter(item =>
      examById.get(item.assignment_id ?? '')?.show_result_immediately !== false &&
      !getSpacingLockState(item, insightsClock).locked
    );
  }, [progressStudentId, filteredOwnErrorItems, examById, insightsClock]);
  const topWeaknessTitle = topWeakness?.prescription.weaknessTitle ?? null;
  const recommendedTaskTitle = featuredTitle ?? fallbackPractice?.title ?? null;
  const hasSpeedTasks = hasSpeedPractice || scopedSpeedTasks.length > 0;
  const unifiedProgress = useMemo(() => {
    if (!progressStudentId) return null;
    return buildUnifiedStudentProgress({
      hasSpeedTasks,
      today,
      range: progressTimeRange,
      assignments: publishedAssignments,
      readingBooks: scopedReadingBooks,
      speedAttempts: speedAttempts.filter(a => a.student_id === progressStudentId),
      trackFilter: insightsTrackFilter,
      activeTracks,
      topWeaknessTitle,
      readyErrorCount: readyErrors.length,
      recommendedTaskTitle,
      dueVocabCount,
      readingCompletedSections: readingCompletedCount,
      readingTotalSections,
      assignedCount,
      submittedCount,
    });
  }, [
    progressStudentId, hasSpeedTasks, today, progressTimeRange, publishedAssignments, scopedReadingBooks,
    speedAttempts, insightsTrackFilter, activeTracks, topWeaknessTitle, readyErrors.length, recommendedTaskTitle,
    dueVocabCount, readingCompletedCount, readingTotalSections, assignedCount, submittedCount,
  ]);

  // Loading state on initial restore — render instant dark Explore Today stage for returning students.
  if (loading && !hubData) {
    if (hasActiveStudentSession(savedSession) && activeTab === 'assignments') {
      const firstName = savedSession?.name?.trim().split(/\s+/).at(-1) || 'em';
      return (
        <div className="min-h-screen flex flex-col bg-[var(--fc-explore-canvas)] text-[var(--fc-explore-text)]">
          <main className="flex-1 w-full mx-auto max-w-[1360px] px-4 sm:px-6 pt-4 md:pt-5">
            <div className="student-today">
              <section className="today-focus">
                <div className="today-explore-stage">
                  <div className="today-center-cluster">
                    <div className="today-hero-meta-row">
                      <p className="today-hero-date">Chào {firstName}</p>
                    </div>
                    <StoryScene size="desktop" />
                    <h1 className="today-masthead-title">Hôm nay</h1>
                    <p className="today-masthead-detail" role="status">
                      Đang đồng bộ bài học hôm nay…
                    </p>
                  </div>
                </div>
              </section>
            </div>
          </main>
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-[var(--fc-ui-paper)] flex items-center justify-center p-6 text-sm text-[var(--fc-ui-muted)]">
        Đang mở Cổng tự học Học sinh...
      </div>
    );
  }

  // PIN Login Screen (when not logged in)
  if (!hubData) {
    return <StudentSignIn {...{ onGoToTeacherPortal, handleLoginSubmit, pinInput, setPinInput, savedSession,
      loginError, restoreError, recoveryKind, loading, handleLogout, loginWithPin }} />;
  }

  const primaryNavTab: PrimaryNavTab =
    inWorksheet ? 'assignments'
      : activeTab === 'insights'
        ? 'insights'
        : activeTab === 'srs' || activeTab === 'arcade' || activeTab === 'paraphrase'
          ? 'vocab'
          : activeTab === 'reading'
            ? 'reading'
            : activeTab === 'writing' ||
                activeTab === 'speaking' ||
                activeTab === 'speed-reading'
              ? 'writing'
              : 'assignments';

  const isFocusedRoom = Boolean(activeSelfPractice || videoAssignmentId);
  const isExplorePage = Boolean(
    !isFocusedRoom &&
      !videoAssignmentId &&
      !activeErrorRedo &&
      !activeSelfPractice &&
      !activeListeningRedo &&
      !isAuditionPlaying &&
      (activeTab === 'assignments' ||
        activeTab === 'arcade' ||
        (activeTab === 'reading' && !readingFocusBookId))
  );
  const studentInitials = (() => {
    const parts = (hubData?.student?.name ?? '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'HS';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
  })();

  const handlePrimaryTabChange = (next: PrimaryNavTab) => {
    if (next === 'assignments') {
      if (inWorksheet) {
        setReadingFocusBookId(null);
        setReadingFocusSectionId(null);
        void loadReadingBooks(activePin, hubData.student.id);
        void loadUnifiedExtras(activePin, hubData.student.id);
      }
      setActiveTab('assignments');
      return;
    }
    if (next === 'reading') {
      handleOpenReadingBookshelf();
      return;
    }
    if (next === 'insights') {
      setActiveSelfPractice(null);
      setReadingFocusBookId(null);
      setReadingFocusSectionId(null);
      setActiveTab('insights');
      return;
    }
    if (next === 'vocab') {
      if (activeTab !== 'srs' && activeTab !== 'arcade' && activeTab !== 'paraphrase') {
        setActiveTab('srs');
      }
      return;
    }
    if (inWorksheet) {
      setReadingFocusBookId(null);
      setReadingFocusSectionId(null);
      setActiveTab('writing');
      return;
    }
    if (
      activeTab !== 'writing' &&
      activeTab !== 'speaking' &&
      activeTab !== 'speed-reading'
    ) {
      setActiveTab('writing');
    }
  };

  const firstUnreadFeedback = feedbackNotifications.find((n) => !n.seen_at) ?? null;
  const toastFeedback = liveFeedbackToast && feedbackNotifications.find(n =>
    !n.seen_at && n.id === liveFeedbackToast.id && n.sent_at === liveFeedbackToast.sent_at
  );
  const recent = recentExamReceipt?.studentId === hubData?.student.id &&
    recentExamReceipt && getAttemptDateKey(recentExamReceipt.submittedAt) === today
    ? recentExamReceipt : null;
  const reviewDue = recent?.canSeeResult
    ? (weaknessProfile?.error_items ?? [])
      .filter(item => item.student_id === recent.studentId && item.assignment_id === recent.assignmentId)
      .map(item => getSpacingLockState(item))
      .filter(item => item.locked && item.unlockAtIso)
      .sort((a, b) => a.remainingMs - b.remainingMs)[0]?.unlockAtIso
    : null;
  const hasIncompleteData = readingBooksState === 'error' || videoWorksheetError === hubData.student.id || refreshFailed;
  const loadingTasks = videoLoading || readingBooksState === 'loading' || readingBooksState === 'idle' || extrasState === 'loading';
  const showTaskProgress = extrasState === 'ready' && !loadingTasks && !hasIncompleteData && assignedCount > 0;
  const practiceReady = !loadingTasks && !hasIncompleteData && extrasState === 'ready' && !loadingWeakness && Boolean(weaknessProfile);

  const handleUnifiedProgressAction = (kind: UnifiedProgressActionKind) => {
    if (kind === 'error_drill' && topWeakness) {
      const targetIds = new Set(topWeakness.errorBankIds);
      const ready = readyErrors.filter(item => targetIds.has(item.id));
      if (ready.length > 0) {
        setActiveSelfPractice({
          title: topWeakness.prescription.weaknessTitle,
          subtitle: topWeakness.prescription.studentQuickTip,
          items: ready,
        });
        return;
      }
    }
    if (kind === 'speed_reading') {
      setActiveTab('speed-reading');
      return;
    }
    if (kind === 'reading_book') {
      handleOpenReadingBookshelf();
      return;
    }
    if (kind === 'recommended_task') {
      if (recommendation.task) {
        handleOpenUnifiedTask(recommendation.task);
        return;
      }
      if (fallbackPractice) {
        fallbackPractice.onOpen();
        return;
      }
    }
    if (kind === 'vocab_srs') {
      setActiveTab('srs');
      return;
    }
    setActiveTab('assignments');
  };

  const isDarkExploreUi = isExplorePage && displayPrefs.exploreSurface !== 'light';

  const accountMenuItems: FcAccountMenuItem[] = [
    {
      id: 'refresh',
      label: 'Làm mới dữ liệu',
      subtitle: 'Đồng bộ bài mới & kết quả chấm',
      icon: RefreshCw,
      onClick: handleRefreshHub,
    },
    {
      id: 'assignments',
      label: 'Bài còn lại',
      subtitle: `${todoTasksCount} nhiệm vụ đang chờ`,
      icon: BookOpenCheck,
      onClick: () => setActiveTab('assignments'),
    },
    {
      id: 'insights',
      label: 'Phân tích & Tiến bộ',
      subtitle: 'Biểu đồ điểm, kỹ năng yếu & lỗi sai',
      icon: BarChart3,
      onClick: () => {
        setActiveSelfPractice(null);
        setActiveTab('insights');
      },
    },
    {
      id: 'settings',
      label: 'Cá nhân & Cài đặt',
      subtitle: 'Hồ sơ, cỡ chữ, giao diện & giảm chuyển động',
      icon: SlidersHorizontal,
      onClick: () => setSettingsModalOpen(true),
    },
    {
      id: 'logout',
      label: 'Đăng xuất mã PIN',
      subtitle: 'Đổi tài khoản học sinh khác',
      icon: LogOut,
      tone: 'danger' as const,
      dividerBefore: true,
      onClick: handleLogout,
    },
  ];

  const accountHeaderSlot = (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-1.5">
        {activeTracks.map((tr) => {
          const meta = TRACK_META[tr];
          return (
            <span
              key={tr}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold border ${meta.badgeClass}`}
            >
              {meta.label}
            </span>
          );
        })}
        {studentTrackGoals.map((goal) => {
          const meta = TRACK_META[goal.track];
          return (
            <span
              key={`goal-${goal.track}`}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-bold tabular-nums ${meta.badgeClass}`}
            >
              <Target className="w-3 h-3 shrink-0" />
              {goal.currentLabel
                ? `${goal.label} ${goal.currentLabel} → ${goal.targetLabel}`
                : goal.shortBadge}
            </span>
          );
        })}
      </div>
      <div className="pt-1 border-t border-[var(--fc-ui-divider)]">
        <StudentFontScaleControl compact />
      </div>
      <div className="pt-2 border-t border-[var(--fc-ui-divider)] space-y-2" role="group" aria-label="Tùy chỉnh hiển thị học sinh">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--fc-ui-text)]">Không gian khám phá sáng</p>
            <p className="text-xs text-[var(--fc-ui-muted)]">Đổi nền trang Hôm nay &amp; kệ sách nổi bật</p>
          </div>
          <button
            type="button"
            role="switch"
            data-testid="student-toggle-explore-light"
            aria-checked={displayPrefs.exploreSurface === 'light'}
            aria-label="Không gian khám phá sáng"
            onClick={() =>
              updateDisplayPref({
                exploreSurface: displayPrefs.exploreSurface === 'light' ? 'night' : 'light',
              })
            }
            className={isDarkExploreUi ? 'fc-switch fc-switch--explore' : 'fc-switch'}
          >
            <span className="fc-switch-thumb" aria-hidden="true" />
          </button>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--fc-ui-text)]">Giảm chuyển động</p>
            <p className="text-xs text-[var(--fc-ui-muted)]">Chuyển trạng thái tức thì, giữ tĩnh trang đọc</p>
          </div>
          <button
            type="button"
            role="switch"
            data-testid="student-toggle-reduce-motion"
            aria-checked={displayPrefs.reduceMotion}
            aria-label="Giảm chuyển động"
            onClick={() =>
              updateDisplayPref({
                reduceMotion: !displayPrefs.reduceMotion,
              })
            }
            className={isDarkExploreUi ? 'fc-switch fc-switch--explore' : 'fc-switch'}
          >
            <span className="fc-switch-thumb" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="fc-shell student-studio-shell student-portal-root min-h-screen bg-[var(--fc-ui-paper)] text-[var(--fc-ui-text)] flex flex-col"
      data-fc-mode={isExplorePage ? 'explore' : 'focus'}
    >
      {/* Mobile Header (< md, #412 FcMobileHeader) */}
      {!isAuditionPlaying && (
      <FcMobileHeader
        className="fc-shellbar fc-brandbar"
        title={hubData.student.name}
        subtitle={activeTab === 'assignments' ? 'Cổng học sinh' : `Ôn ${dueVocabCount} từ · Cần làm ${todoTasksCount} bài`}
        headerActionsSlot={videoAssignmentId ? undefined : (
          <div className="flex items-center gap-1.5">
            <StudentFeedbackBell
              worksheetIds={worksheetIds}
              notifications={feedbackNotifications}
              onDismissToast={() => setLiveFeedbackToast(null)}
              onOpenNotification={handleOpenFeedbackNotification}
            />
            <button
              type="button"
              onClick={handleRefreshHub}
              disabled={loading}
              className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-[var(--fc-study-control)] text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
              aria-label="Làm mới dữ liệu"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
        topSlot={accountHeaderSlot}
        items={(videoAssignmentId ? [] : accountMenuItems).map((it): FcMobileHeaderItem => ({
          id: it.id,
          label: it.label,
          subtitle: it.subtitle,
          icon: it.icon,
          tone: it.tone,
          onClick: it.onClick,
        }))}
      />
      )}

      {/* Desktop Student Topbar (>= md) */}
      {!isAuditionPlaying && (
      <header className="student-topbar hidden md:block sticky top-0 z-30" data-testid="student-desktop-topbar">
        <div
          aria-hidden="true"
          className="fc-shellbar fc-brandbar pointer-events-none absolute inset-0"
        />
        <div className="student-topbar-inner relative z-10 mx-auto max-w-[1360px] px-4 sm:px-6">
          {/* Left: Compact Studio Brand (No duplicate student avatar or redundant badges) */}
          <button
            type="button"
            onClick={() => setActiveTab('assignments')}
            className="student-topbar-brand flex items-center gap-2.5 shrink-0 text-left focus-visible:outline-offset-2 group"
            aria-label="Fluency Coach: Hôm nay"
          >
            <img src="/icons/fluency-wordmark.webp?v=20261218" width={610} height={440} alt="" aria-hidden="true" className="h-8 w-10 shrink-0 object-contain sm:h-9 sm:w-[3.15rem]" />
          </button>

          {/* Keep navigation in place even when the workspace changes width. */}
          {!isFocusedRoom ? (
            <div className="student-topbar-nav">
              <FcSlidingPillTabs
                size="sm"
                ariaLabel="Điều hướng học tập"
                items={primaryNavItems}
                value={primaryNavTab}
                onChange={handlePrimaryTabChange}
              />
            </div>
          ) : (
            <div className="student-topbar-nav" hidden />
          )}

          {/* Keep accessibility controls without routes that could discard a draft. */}
          <div className="student-topbar-actions flex items-center gap-2 shrink-0">
            {!videoAssignmentId && <StudentFeedbackBell
              worksheetIds={worksheetIds}
              notifications={feedbackNotifications}
              onDismissToast={() => setLiveFeedbackToast(null)}
              onOpenNotification={handleOpenFeedbackNotification}
            />}

            {!videoAssignmentId && <>
            <button
              type="button"
              onClick={handleRefreshHub}
              disabled={loading}
              className="size-11 inline-flex items-center justify-center rounded-xl text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] transition-colors"
              title="Làm mới dữ liệu"
              aria-label="Làm mới dữ liệu"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <FcAccountMenu
              name={hubData.student.name}
              subtitle={
                enrolledClasses.map((c) => c.name).join(', ') || 'Cổng tự học 1-1'
              }
              online={true}
              headerSlot={accountHeaderSlot}
              items={accountMenuItems}
              compactTrigger
              theme={isDarkExploreUi ? 'explore' : 'light'}
            />
            </>}
          </div>
        </div>
      </header>
      )}

      {!isAuditionPlaying && !videoAssignmentId && toastFeedback && (
        <StudentFeedbackToast
          notification={toastFeedback}
          onDismiss={() => setLiveFeedbackToast(null)}
          onOpen={() => {
            setLiveFeedbackToast(null);
            handleOpenFeedbackNotification(toastFeedback);
          }}
        />
      )}

      {/* Main Content */}
      <main
        className={`flex-1 w-full mx-auto space-y-6 ${
          isFocusedRoom ? 'pb-8' : 'pb-24 md:pb-10'
        } ${
          activeTab === 'reading'
            ? 'max-w-[1440px] px-4 sm:px-6 pt-6'
            : activeErrorRedo || activeSelfPractice || activeListeningRedo
              ? 'max-w-[1400px] px-4 sm:px-6 pt-7'
              : activeTab === 'assignments' ? 'max-w-[1360px] px-4 sm:px-6 pt-4 md:pt-5'
                : 'max-w-[1184px] px-4 sm:px-6 pt-6'
        }`}
      >

        {!isFocusedRoom && activeTab !== 'assignments' && activeTab !== 'insights' && (
          <h1 className="sr-only">{{ reading: 'Đọc mở rộng', speaking: 'Nói', writing: 'Viết', 'speed-reading': 'Đọc nhanh', arcade: 'Trò chơi', srs: 'Ôn thẻ', paraphrase: 'Diễn đạt lại' }[activeTab]}</h1>
        )}
        {refreshFailed && <div role="alert">Chưa cập nhật được. Em đang xem dữ liệu lần trước. <button type="button" className="min-h-11 underline" onClick={handleRefreshHub}>Thử lại</button></div>}
        {videoAssignmentId ? (
          <StudentErrorBoundary key={`video-${videoAssignmentId}`} scope="Xem video & trả lời" compact
            onGoHome={() => setOpenVideoWorksheet(null)}>
            <Suspense fallback={<WorkspacePanelSkeleton title="Đang mở phiếu video…" />}>
              <StudentVideoWorksheet key={`${hubData.student.id}:${videoAssignmentId}`}
                studentId={hubData.student.id} assignmentId={videoAssignmentId}
                onExit={() => setOpenVideoWorksheet(null)} onSubmitted={handleVideoWorksheetSubmitted} />
            </Suspense>
          </StudentErrorBoundary>
        ) : activeErrorRedo ? (
          <StudentErrorBoundary key="error-redo" scope="Làm lại câu yếu chọn lọc" compact>
            <Suspense
              fallback={
                <div className="fc-card p-10 text-center text-sm text-[var(--fc-ui-muted)]">
                  Đang mở Phòng Làm lại câu yếu chọn lọc...
                </div>
              }
            >
              <StudentTargetedRedoPlayer
                task={activeErrorRedo}
                student={hubData.student}
                onCompleted={(res) => {
                  setActiveErrorRedo(res.task);
                  setErrorRedos((prev) =>
                    prev.map((r) => (r.id === res.task.id ? res.task : r))
                  );
                }}
                onExit={() => {
                  setActiveErrorRedo(null);
                  void loadUnifiedExtras(activePin, hubData.student.id);
                  void loadWeaknessProfile(activePin, hubData.student.id);
                }}
                onNotify={onNotify}
              />
            </Suspense>
          </StudentErrorBoundary>
        ) : activeListeningRedo ? (
          <StudentErrorBoundary key="listening-redo" scope="Làm lại Listening 2 bước" compact>
            <Suspense
              fallback={
                <div className="fc-card p-10 text-center text-sm text-[var(--fc-ui-muted)]">
                  Đang mở Phòng Làm lại Listening (2 Bước)...
                </div>
              }
            >
              <StudentListeningRedoPlayer
                initialRecord={activeListeningRedo}
                studentId={hubData.student.id}
                studentName={hubData.student.name}
                onExit={() => {
                  setActiveListeningRedo(null);
                  void loadUnifiedExtras(activePin, hubData.student.id);
                  void loadWeaknessProfile(activePin, hubData.student.id);
                }}
                onRecordUpdated={(updated) => {
                  setActiveListeningRedo(updated);
                  setListeningRedos((prev) =>
                    prev.map((r) => (r.task.id === updated.task.id ? updated : r))
                  );
                }}
                onNotify={onNotify}
              />
            </Suspense>
          </StudentErrorBoundary>
        ) : activeTab === 'insights' ? (
          <StudentErrorBoundary key="insights" scope="Phân tích điểm yếu" compact>
            {activeSelfPractice ? (
            <Suspense fallback={<WorkspacePanelSkeleton title="Đang mở Gói rèn phản xạ nhanh..." />}>
              <SelfPracticeDrill
                title={activeSelfPractice.title}
                subtitle={activeSelfPractice.subtitle}
                items={activeSelfPractice.items}
                pin={activePin}
                studentId={hubData.student.id}
                studentName={hubData.student.name}
                remainingErrorCount={
                  activeSelfPractice.batchEndIndex !== undefined
                    ? Math.max(0, ownErrorItems.length - activeSelfPractice.batchEndIndex)
                    : 0
                }
                onPracticeNextBatch={
                  activeSelfPractice.batchEndIndex !== undefined
                    ? () => {
                        const start = activeSelfPractice.batchEndIndex ?? 0;
                        const nextSlice = ownErrorItems.slice(start, start + 5);
                        if (nextSlice.length === 0) return;
                        setActiveSelfPractice({
                          title: `Gói rèn phản xạ nhanh · ${nextSlice.length} câu tiếp theo`,
                          subtitle: topWeakness?.prescription.weaknessTitle
                            ? toStudentActionableTip(topWeakness.prescription.weaknessTitle)
                            : 'Rèn tập trung 5 câu hay sai để xóa lỗi tận gốc',
                          items: nextSlice,
                          batchEndIndex: start + nextSlice.length,
                        });
                      }
                    : undefined
                }
                onBackToRecommendations={() => {
                  setActiveSelfPractice(null);
                  void loadWeaknessProfile(activePin, hubData.student.id);
                }}
                onAttemptRecorded={(errorBankId, isCorrect, updated) => {
                  setWeaknessProfile((prev) => {
                    if (!prev) return prev;
                    return {
                      ...prev,
                      error_items: prev.error_items
                        .map((it) => {
                        if (it.id !== errorBankId) return it;
                        const threshold = it.mastery_threshold ?? getErrorMasteryThreshold();
                        const nextConsec =
                          updated?.consecutive_correct_count ??
                          (isCorrect ? (it.consecutive_correct_count ?? 0) + 1 : 0);
                        const nextStatus =
                          updated?.status ??
                          (nextConsec >= threshold
                            ? 'mastered'
                            : isCorrect && it.status === 'new'
                              ? 'reviewing'
                              : it.status);
                        return {
                          ...it,
                          consecutive_correct_count: nextConsec,
                          status: nextStatus,
                        };
                      })
                      .filter((it) => it.status !== 'mastered'),
                  };
                });
              }}
              onVocabProposed={(savedCard) =>
                setHubData((prev) => {
                  if (!prev) return prev;
                  if ((savedCard.status ?? 'approved') === 'approved') {
                    const list = prev.vocab_cards ?? [];
                    const exists = list.some((c) => c.id === savedCard.id);
                    return {
                      ...prev,
                      vocab_cards: exists
                        ? list.map((c) => (c.id === savedCard.id ? savedCard : c))
                        : [savedCard, ...list],
                    };
                  }
                  const list = prev.pending_vocab_cards ?? [];
                  const exists = list.some((c) => c.id === savedCard.id);
                  return {
                    ...prev,
                    pending_vocab_cards: exists
                      ? list.map((c) => (c.id === savedCard.id ? savedCard : c))
                      : [savedCard, ...list],
                  };
                })
              }
              onNotify={onNotify}
            />
            </Suspense>
          ) : !unifiedProgress || (loadingWeakness && !weaknessProfile) ? (
            <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-sm text-[var(--fc-ui-muted)]">
              Đang phân tích dữ liệu điểm yếu &amp; đề xuất lộ trình riêng cho em...
            </div>
          ) : (
            <div className="space-y-5">
              <Suspense fallback={<WorkspacePanelSkeleton title="Đang tải Phân tích tiến bộ..." />}>
                <StudentUnifiedProgressPanel
                  result={unifiedProgress}
                  vocabCards={hubData.vocab_cards}
                  dueVocabCount={dueVocabCount}
                  currentLevel={studentTrackGoals.find((goal) => goal.track === 'communication')?.currentLabel}
                  range={progressTimeRange}
                  onPresetChange={(preset) => setProgressTimePreset(preset)}
                  onCustomChange={(start, end) => {
                    setProgressCustomStart(start);
                    setProgressCustomEnd(end);
                    setProgressTimePreset('custom');
                  }}
                  onAction={handleUnifiedProgressAction}
                />
              </Suspense>
              {/* BP09: 3-question synthesis strip (flat surface divided by 1px rules) */}
              <section
                data-testid="student-insights-three-questions"
                aria-label="Tổng hợp tiến bộ theo 3 câu hỏi"
                className="rounded-2xl border border-[var(--fc-ui-divider)] bg-white overflow-hidden grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--fc-ui-divider)]"
              >
                <div className="p-4 sm:p-5 space-y-1.5">
                  <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--fc-study-success-ink)]">
                    1. Em đã tiến bộ ở đâu?
                  </p>
                  <p
                    className="text-xl font-semibold text-[var(--fc-ui-text)] tabular-nums"
                    style={{ fontFamily: 'var(--fc-font-display)' }}
                  >
                    {submittedCount}/{assignedCount} bài đã nộp
                  </p>
                  <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)] leading-relaxed">
                    {cumulativeAccuracyPct !== null
                      ? `Độ chính xác tích lũy ${cumulativeAccuracyPct}% qua các bài đã công bố.`
                      : 'Hoàn thành thêm bài tập để xem xu hướng chính xác.'}
                  </p>
                </div>
                <div className="p-4 sm:p-5 space-y-1.5">
                  <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--fc-study-error)]">
                    2. Em đang gặp khó khăn gì?
                  </p>
                  <p
                    className="text-base sm:text-lg font-semibold text-[var(--fc-ui-text)] leading-snug line-clamp-2"
                    style={{ fontFamily: 'var(--fc-font-display)' }}
                  >
                    {topWeakness?.prescription.weaknessTitle || 'Chưa ghi nhận lỗ hổng lớn'}
                  </p>
                  <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)] tabular-nums">
                    {filteredOwnErrorItems.length > 0
                      ? `${filteredOwnErrorItems.length} câu đang cần ôn lại trong Kho lỗi.`
                      : 'Các câu đã nộp hiện đều đang ở trạng thái tốt.'}
                  </p>
                </div>
                <div className="p-4 sm:p-5 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-bold uppercase tracking-[0.08em] text-[var(--fc-study-primary)]">
                      3. Hôm nay nên luyện gì tiếp?
                    </p>
                    <p
                      className="text-base sm:text-lg font-semibold text-[var(--fc-ui-text)] leading-snug line-clamp-2"
                      style={{ fontFamily: 'var(--fc-font-display)' }}
                    >
                      {recommendation.task?.title || fallbackPractice?.title || 'Ôn nhẹ từ vựng đến hạn'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (recommendation.task) handleOpenUnifiedTask(recommendation.task);
                      else if (fallbackPractice) fallbackPractice.onOpen();
                      else setActiveTab('srs');
                    }}
                    className="fc-press-btn self-start inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white"
                  >
                    <span>
                      {recommendation.task
                        ? 'Mở bài ngay'
                        : fallbackPractice
                          ? fallbackPractice.label
                          : 'Ôn từ vựng'}
                    </span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </section>
              {(hubData.student.active_tracks ?? ['toeic']).length > 1 ? (
                <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-3 flex flex-wrap items-center gap-2 shadow-xs">
                  <span className="text-xs font-bold text-[var(--fc-ui-muted)] px-1">
                    Lọc phân tích theo hệ học:
                  </span>
                  <button
                    type="button"
                    onClick={() => setInsightsTrackFilter('all')}
                    aria-pressed={insightsTrackFilter === 'all'}
                    className={`min-h-11 px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                      insightsTrackFilter === 'all'
                        ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                        : 'bg-[var(--fc-ui-paper)] text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-ui-workspace)]'
                    }`}
                  >
                    Tất cả hệ học
                  </button>
                  {(hubData.student.active_tracks ?? ['toeic']).map((tr) => (
                    <button
                      key={tr}
                      type="button"
                      onClick={() => setInsightsTrackFilter(tr)}
                      aria-pressed={insightsTrackFilter === tr}
                      className={`min-h-11 px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                        insightsTrackFilter === tr
                          ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                          : 'bg-[var(--fc-ui-paper)] text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-ui-workspace)]'
                      }`}
                    >
                      {TRACK_META[tr]?.label ?? tr.toUpperCase()}
                    </button>
                  ))}
                </div>
              ) : null}

              <section aria-labelledby="insights-priority-heading" className="min-w-0 rounded-2xl border border-[var(--fc-ui-divider)] bg-white p-4 sm:p-6">
                <h2 id="insights-priority-heading" className="text-xs font-bold uppercase tracking-wide text-[var(--fc-ui-muted)]">
                  Ưu tiên cải thiện
                </h2>
                {(() => {
                  const nowMs = insightsClock;
                  const releaseAllowed = (item: ErrorBankRecord) => {
                    const assignment = examById.get(item.assignment_id ?? '');
                    return assignment?.show_result_immediately !== false;
                  };
                  const groups = rankedWeaknesses.map(weakness => {
                    const ids = new Set(weakness.errorBankIds);
                    return { weakness, items: filteredOwnErrorItems.filter(item => ids.has(item.id)) };
                  }).filter(group => group.items.length > 0);
                  const readyIndex = groups.findIndex(group =>
                    group.items.some(item => releaseAllowed(item) && !getSpacingLockState(item, nowMs).locked));
                  const primaryIndex = Math.max(0, readyIndex);
                  const ordered = groups.length
                    ? [groups[primaryIndex], ...groups.filter((_, index) => index !== primaryIndex)] : [];
                  const latestScored = publishedAssignments
                    .filter(a => (insightsTrackFilter === 'all' || a.track === insightsTrackFilter) && hasReleasedExamScore(a))
                    .sort((a, b) => Date.parse(b.latest_submission?.submitted_at ?? '') - Date.parse(a.latest_submission?.submitted_at ?? ''))[0];
                  const score = latestScored?.latest_submission;
                  const accuracy = score && score.score_total > 0 ? Math.round(score.score_correct / score.score_total * 100) : null;
                  const renderGroup = ({ weakness: w, items }: (typeof ordered)[number], primary: boolean) => {
                    const title = `Part ${w.part} · ${w.tag === 'p56_conj_prep' ? 'Liên từ và giới từ' :
                      w.prescription.weaknessTitle.replace(/^Part\s+[\d–-]+\s*·\s*/i, '').replace(/Liên từ vs\.? Giới từ/i, 'Liên từ và giới từ')}`;
                    const waitingForRelease = items.some(item => !releaseAllowed(item));
                    const timing = items.filter(releaseAllowed).map(item => ({ item, lock: getSpacingLockState(item, nowMs) }));
                    const readyCount = timing.filter(({ lock }) => !lock.locked).length;
                    const next = timing.filter(({ lock }) => lock.locked && lock.unlockAtIso)
                      .sort((a, b) => a.lock.remainingMs - b.lock.remainingMs)[0]?.lock.unlockAtIso;
                    const nextLabel = next ? formatExamReviewTime(next, new Date(nowMs)) : '';
                    const releasedExplanations = timing
                      .filter(({ item, lock }) => lock.locked && item.assignment_id && item.explanation?.trim() &&
                        hasReleasedExamScore(examById.get(item.assignment_id ?? '')))
                      .map(({ item }) => item);
                    const body = (
                      <div className="space-y-2 pb-3">
                        <p className="text-sm text-[var(--fc-ui-muted)]">{w.prescription.studentQuickTip}</p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          {readyCount > 0 && (
                            <button type="button" aria-label={`Luyện ${readyCount} câu: ${title}`}
                              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--fc-study-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--fc-study-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                              onClick={() => {
                                const ready = items.filter(item => releaseAllowed(item) && !getSpacingLockState(item).locked);
                                if (ready.length) setActiveSelfPractice({
                                  title, subtitle: w.prescription.studentQuickTip, items: ready,
                                });
                              }}>
                              <PlayCircle className="size-4" aria-hidden="true" /> Luyện {readyCount} câu
                            </button>
                          )}
                          {nextLabel && <p className="text-sm text-[var(--fc-ui-muted)]">
                            {readyCount > 0 ? 'Các câu còn lại mở ôn từ' : 'Mở ôn lúc'} {nextLabel}
                          </p>}
                        </div>
                        {waitingForRelease && <p className="text-sm text-[var(--fc-ui-muted)]">Có câu đang chờ giáo viên công bố kết quả.</p>}
                        {releasedExplanations.length > 0 && (
                          <details className="text-sm">
                            <summary className="flex min-h-11 w-fit cursor-pointer items-center font-semibold text-[var(--fc-study-primary)] underline underline-offset-4">
                              Xem lại lời giải ({releasedExplanations.length} câu)
                            </summary>
                            <ul className="divide-y divide-[var(--fc-ui-divider)]">
                              {releasedExplanations.map(item => (
                                <li key={item.id} className="space-y-1 py-3">
                                  <p className="font-semibold">{item.question_text}</p>
                                  <p className="whitespace-pre-line">{item.explanation}</p>
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </div>
                    );
                    if (primary) return <div key={w.key} className="mt-2 space-y-2" data-testid="insights-primary-practice">
                      <h3 className="text-xl font-bold text-[var(--fc-ui-text)]">{title}</h3>
                      {accuracy !== null && (
                        <p className="text-sm text-[var(--fc-ui-muted)]">
                          Độ chính xác bài gần nhất: <strong className="tabular-nums">{accuracy}%</strong>
                          <span> · {score?.score_correct}/{score?.score_total} câu đúng</span>
                        </p>
                      )}
                      {body}
                    </div>;
                    return <details key={w.key} className="border-t border-[var(--fc-ui-divider)]">
                      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-2 text-sm font-semibold text-[var(--fc-ui-text)]">
                        <span>{title}</span>
                        <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--fc-ui-muted)]">
                          {readyCount > 0 ? `${readyCount} câu có thể luyện` : waitingForRelease && !nextLabel ? 'Chờ công bố' : 'Chờ mở ôn'}
                          <span aria-hidden="true">⌄</span>
                        </span>
                      </summary>
                      {body}
                    </details>;
                  };
                  return ordered.length > 0 ? ordered.map((group, index) => renderGroup(group, index === 0)) :
                    <div className="mt-3 space-y-2">
                      <p className="text-sm text-[var(--fc-ui-muted)]">
                        {partHealthScores.some(part => part.level !== 'no_data')
                          ? 'Không có dạng bài nào cần luyện thêm lúc này.'
                          : 'Làm một bài chẩn đoán để biết nên luyện dạng nào trước.'}
                      </p>
                      <button type="button" onClick={() => setActiveTab('assignments')}
                        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--fc-study-primary)] underline underline-offset-4">
                        Xem bài tập được giao <ArrowRight className="size-4" aria-hidden="true" />
                      </button>
                    </div>;
                })()}
              </section>

              {/* Keep long-term goals after actionable practice. */}
              <Suspense fallback={<WorkspacePanelSkeleton title="Đang tải Lộ trình mục tiêu..." />}>
                <MultiTrackRoadmapSection
                  student={hubData.student}
                  enrolledClasses={enrolledClasses}
                  progressResult={progressResult}
                  viewerRole="student"
                  journeyRails={journeyRails}
                  errorBank={ownErrorItems}
                  speedReadingAttempts={speedAttempts}
                  completedTasksCount={unifiedSummary.completedCount}
                  writingCompletedCount={writingCompletedCount}
                  speakingCompletedCount={speakingCompletedCount}
                  clinicCompletedCount={clinicCompletedCount}
                  readingCompletedCount={readingCompletedCount}
                  recentExamAccuracyPct={cumulativeAccuracyPct}
                  onOpenPinnedAction={handleOpenPinnedJourneyAction}
                  onNavigateAction={(target) => {
                    if (target === 'reading') {
                      if (readingShelf.allBooks.length === 1) {
                        handleOpenReadingBook(readingShelf.allBooks[0].bookId);
                      } else {
                        handleOpenReadingBookshelf();
                      }
                      return;
                    }
                    if (
                      target === 'srs' ||
                      target === 'arcade' ||
                      target === 'insights'
                    ) {
                      setActiveTab(target);
                    }
                  }}
                />
              </Suspense>

            </div>
          )}
          </StudentErrorBoundary>
        ) : activeTab === 'assignments' ? (
          <StudentErrorBoundary key="assignments" scope="Danh sách bài tập" compact>
            <div className="student-today">
              <div className="today-start">
                  {readingBooksState === 'error' && (
                    <button className="today-text-action" type="button" onClick={handleRefreshHub}>Chưa tải được sách · Thử lại</button>
                  )}
                  {videoWorksheetError === hubData.student.id && (
                    <button className="today-text-action" type="button" onClick={handleRefreshHub}>
                      Chưa tải được bài video · Thử lại
                    </button>
                  )}
                  {extrasState === 'partial' && (
                    <button className="today-text-action" type="button" onClick={handleRefreshHub}>
                      Một số bài chưa tải được · Thử lại
                    </button>
                  )}

                {/* One next action: resume an exam, open an assignment, or practice. */}
                <DailyGuidedSessionHeroCard
                  studentFirstName={hubData.student.name.trim().split(/\s+/).at(-1) ?? ''}
                  dateLabel={formatVietnameseWeekdayDate(new Date())}
                  onShowAssignments={() => {
                    const feed = document.getElementById('student-today-feed-title');
                    feed?.focus({ preventScroll: true });
                    feed?.scrollIntoView({ block: 'start' });
                  }}
                  plan={dailySessionPlan}
                  submittedCount={submittedCount}
                  assignedCount={showTaskProgress ? assignedCount : 0}
                  recentSubmission={recent ? {
                    label: recent.label,
                    status: recent.canSeeResult ? '' : 'Chờ giáo viên duyệt',
                    reviewTime: reviewDue ? formatExamReviewTime(reviewDue) : '',
                    onReview: recent.canSeeResult ? onReviewRecentExam : undefined,
                  } : undefined}
                  latestUnreadFeedback={
                    firstUnreadFeedback
                      ? {
                          title: firstUnreadFeedback.title || 'Thầy đã gửi góp ý mới',
                          preview: firstUnreadFeedback.summary_preview || '',
                          onOpen: () => void handleOpenFeedbackNotification(firstUnreadFeedback),
                        }
                      : null
                  }
                  recommendation={recommendation}
                  fallbackPractice={fallbackPractice}
                  activeShelfBook={(() => {
                    const topBook = readingShelf.activeBooks[0] ?? readingShelf.allBooks[0];
                    if (topBook) {
                      return {
                        bookId: topBook.bookId,
                        title: topBook.title,
                        author: topBook.author,
                        level: topBook.level,
                        coverUrl: topBook.coverUrl,
                        storySceneUrl: topBook.storySceneUrl,
                        storySceneLayers: topBook.storySceneLayers,
                        completedSections: topBook.completedSections,
                        totalSections: topBook.totalSections,
                        nextSectionTitle: topBook.nextSectionTitle,
                      };
                    }
                    // Immediately show the authenticated student's cached StoryScene preview while books load.
                    return readingBooksState === 'idle' || readingBooksState === 'loading'
                      ? cachedShelfBookPreview
                      : null;
                  })()}
                  dueVocabCount={dueVocabCount}
                  onOpenVocab={() => setActiveTab('srs')}
                  onOpenReading={handleOpenReadingBookshelf}
                  secondaryTask={(() => {
                    const nextTask = todayTaskGroups.todo.find(
                      (t) => t.id !== recommendation.task?.id
                    );
                    if (!nextTask) return null;
                    return {
                      title: nextTask.title,
                      subtitle: nextTask.subtitle,
                      onOpen: () => handleOpenUnifiedTask(nextTask),
                    };
                  })()}
                  onBudget={setBudget}
                  onOpen={handleOpenUnifiedTask}
                  onExtra={() => setActiveTab('srs')}
                  ready={practiceReady}
                  onRefresh={handleRefreshHub}
                  loading={loadingWeakness || loadingTasks}
                  onStartSession={() => {
                    startDailySession(dailySessionPlan);
                    setDailySessionNonce(n => n+1);
                    setDailyGuidedMode('run');
                    setDailyGuidedOpen(true);
                  }}
                  onViewTodaySummary={() => {
                    setDailyGuidedMode('summary');
                    setDailyGuidedOpen(true);
                  }}
                />
              </div>

              <div className="today-workbench">
                <section className="today-feed" aria-labelledby="student-today-feed-title">
                  <TodayTaskFeed
                    key={filterStudentId}
                    progress={showTaskProgress && (
                      <div className="mb-3 flex flex-wrap items-center gap-3 text-xs font-semibold tabular-nums">
                        <span>Đã nộp hoặc hoàn thành {submittedCount}/{assignedCount} bài</span>
                        <div role="progressbar" aria-label="Bài tập đã nộp hoặc hoàn thành" aria-valuemin={0}
                          aria-valuenow={submittedCount} aria-valuemax={assignedCount}
                          className="h-1.5 min-w-20 flex-1 overflow-hidden rounded-full bg-[var(--fc-ui-divider)]">
                          <div className="fc-session-fill h-full origin-left rounded-full bg-[var(--fc-ui-primary)]"
                            style={{ transform: `scaleX(${submittedCount / assignedCount})` }} />
                        </div>
                      </div>
                    )}
                    value={assignFilter}
                    groups={todayTaskGroups}
                    onChange={setAssignFilter}
                    trackFilters={reset => activeTracks.length > 1 && (
                      <div className="today-track-filters">
                        <FcElasticTabs
                          size="sm"
                          items={trackFilterTabs}
                          value={trackFilter}
                          onChange={(next) => {
                            setTrackFilter(next);
                            reset();
                          }}
                        />
                      </div>
                    )}
                  >
                    {(filter, preview, visibleTasks, searching) => {
                      return visibleTasks.length === 0 ? (
                        <p className="today-feed-empty flex items-center gap-3" role="status">
                          {extrasState === 'ready' && <FluencyMascot variant="relaxed" />}
                          {loadingTasks ? 'Đang cập nhật danh sách bài tập…'
                            : extrasState === 'partial' || hasIncompleteData ? 'Danh sách bài tập chưa tải đầy đủ.'
                              : searching ? 'Không tìm thấy bài trong mục này. Em thử tên khác hoặc mã đề nhé.'
                              : filter === 'completed' ? 'Chưa có bài đã nộp hoặc hoàn thành.'
                                : filter === 'redo' ? 'Không có bài cần sửa trong danh sách này.'
                                  : 'Không có bài cần làm trong danh sách này.'}
                        </p>
                      ) : (
                        <ul className="today-ledger">
                          {visibleTasks.map((task, idx) => {
                              const exam = task.kind === 'exam' && task.targetId ? examById.get(task.targetId) : undefined;
                              const examType = exam ? STUDENT_ASSIGNMENT_TYPE_META[exam.type] : null;
                              const kind = COCKPIT_KIND_META[task.kind];
                              const KindIcon = examType ? EXAM_TYPE_ICON_MAP[examType.iconName] : kind.icon;
                              const due = task.dueAt ? formatSmartDueBadge(task.dueAt, task.isOverdue) : null;
                              const hasDraft = task.examCode && canResumeExam(task.examCode) &&
                                (task.status === 'not_started' || task.status === 'needs_redo');
                              const reading = task.readingProgress;
                              const unread = reading && feedbackNotifications.some(n => isReadingFeedbackModule(n.module_type) &&
                                !n.seen_at && n.container_id === reading.bookId);
                              const status = hasDraft ? 'Đang làm dở'
                                : task.status !== 'not_started' ? PROGRESS_STATUS_META[task.status].shortLabel : null;
                              const action = hasDraft ? 'Tiếp tục làm bài' : task.actionLabel;
                              const spokenAction = action === 'Làm bài ngay' ? 'Làm bài' : action;
                              const minutes = task.estimatedMinutes ?? task.timeLimitMinutes;
                              const hasSubtitleDuration = /\b\d+\s*phút\b/.test(task.subtitle);
                              const readingPct = reading
                                ? reading.total > 0
                                  ? Math.min(100, Math.round((reading.completed / reading.total) * 100))
                                  : 0
                                : 0;
                              return (
                                <li
                                  key={task.id}
                                  data-testid={preview ? undefined : `student-task-card-${idx}`}
                                  className={`group today-ledger-row${reading ? ' today-ledger-row--reading' : ''}`}
                                >
                                  {reading ? (
                                    <ReadingBookCover
                                      title={task.title}
                                      coverUrl={reading.coverUrl}
                                      level={reading.level}
                                      size="card"
                                      completedBadge={task.status === 'completed'}
                                      onClick={() => handleOpenUnifiedTask(task)}
                                    />
                                  ) : task.track === 'toeic' && /part[ -]*[67]\b/i.test(`${task.title} ${task.subtitle} ${task.rawCode ?? ''}`) ? (
                                    <img src={readingNotebookArt} width={250} height={272} loading="lazy"
                                      className="today-task-art" alt="" />
                                  ) : (
                                    <span className="today-kind-icon" aria-hidden="true">
                                      <KindIcon className="size-4" />
                                    </span>
                                  )}
                                  <div className="today-task-body">
                                    <div className="today-task-meta">
                                      <span>{examType?.fullLabel ?? kind.label}</span>
                                      {reading?.level && <span>{reading.level}</span>}
                                      {status && (
                                        <Badge
                                          variant="secondary"
                                          data-tone={task.status === 'needs_redo' ? 'attention' : undefined}
                                          className={
                                            task.status === 'needs_redo'
                                              ? 'h-5 px-2 text-xs font-bold bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-fc-error/30'
                                              : task.status === 'completed'
                                                ? 'h-5 px-2 text-xs font-bold bg-fc-success-bg text-fc-success-ink border border-fc-success/30'
                                                : 'h-5 px-2 text-xs font-bold bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-fc-selected-border/70'
                                          }
                                        >
                                          {status}
                                        </Badge>
                                      )}
                                      {unread && (
                                        <Badge
                                          variant="destructive"
                                          data-tone="attention"
                                          className="h-5 px-2 text-xs font-bold bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-fc-error/30"
                                        >
                                          Nhận xét mới
                                        </Badge>
                                      )}
                                      {due && <span data-tone={due.urgent ? 'attention' : undefined}>{due.label}</span>}
                                    </div>
                                    <h3
                                      id={`today-task-title-${task.id}`}
                                      style={reading ? { fontFamily: 'var(--fc-font-display)' } : undefined}
                                    >
                                      {task.title}
                                    </h3>
                                    <p>{task.subtitle}{!hasSubtitleDuration &&
                                      (minutes && minutes > 0 ? ` · Khoảng ${minutes} phút` : ' · Chưa có thời lượng')}</p>
                                    {reading ? (
                                      <div className="space-y-1 pt-0.5">
                                        <p className="today-task-result">
                                          Đã xong {reading.completed}/{reading.total} mục
                                          {(reading.avgWpm ?? 0) > 0 ? ` · ${reading.avgWpm} WPM` : ''}
                                        </p>
                                        <div className="h-1.5 w-full max-w-[220px] rounded-full bg-[var(--fc-ui-workspace)] overflow-hidden">
                                          <div
                                            className="h-full rounded-full bg-[var(--fc-study-primary)] transition-all duration-300"
                                            style={{ width: `${readingPct}%` }}
                                          />
                                        </div>
                                      </div>
                                    ) : task.scoreLabel && (task.kind !== 'exam' || hasReleasedExamScore(exam)) && (
                                      <p className="today-task-result">{task.scoreLabel}</p>
                                    )}
                                    {task.teacherNote && <p className="today-task-note">Thầy/cô: {task.teacherNote}</p>}
                                  </div>
                                  <button type="button" className="today-row-action" onClick={() => handleOpenUnifiedTask(task)}
                                    aria-label={`${spokenAction} ${task.title}`}>
                                    <span>{action}</span><ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                                  </button>
                                </li>
                              );
                          })}
                        </ul>
                      );
                    }}
                  </TodayTaskFeed>

                  <details className="today-secondary-practice">
                    <summary>Luyện thêm từ vựng và câu hay sai</summary>
                    {dueVocabCount === 0 ? (
                      <div className="today-vocab-reminder mb-2">
                        <img src={studyCardsArt} width={360} height={257} alt="" loading="lazy" />
                        <div>
                          <p>Từ vựng của em</p>
                          <button className="today-text-action" type="button" onClick={() => setActiveTab('srs')}>
                            Ôn từ vựng <ArrowRight className="size-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ) : null}
                    <StudentDailyReflexCards
                      dueVocabCount={dueVocabCount}
                      dueParaphraseCount={dueParaphraseCount}
                      onOpenParaphraseDue={() => { setStartDueParaphrase(true); setActiveTab('paraphrase'); }}
                      totalVocabCount={hubData.vocab_cards.length}
                      vocabPreviewChips={bentoVocabChips}
                      activeErrorCount={ownErrorItems.length}
                      topWeaknessTitle={topWeakness?.prescription.weaknessTitle ?? null}
                      onOpenSrs={() => setActiveTab('srs')}
                      onOpenArcade={() => setActiveTab('arcade')}
                      onStartQuickFive={handleQuickPractice}
                      onOpenInsights={() => setActiveTab('insights')}
                    />
                  </details>
                </section>

                <aside className="today-study-shelf" aria-label="Nhận xét mới và đọc mở rộng">
                  {writtenFeedbackItems.length > 0 ? (
                    <section className="today-feedback-strip" aria-labelledby="today-feedback-heading">
                      <div className="today-feedback-head">
                        <h2 id="today-feedback-heading">Nhận xét từ thầy/cô</h2>
                        {unreadWrittenCount > 0 ? (
                          <Badge
                            variant="destructive"
                            className="today-feedback-badge h-5 px-2 text-xs font-bold tabular-nums"
                          >
                            {unreadWrittenCount} mới
                          </Badge>
                        ) : null}
                      </div>
                      <ul className="today-feedback-list">
                        {writtenFeedbackItems.slice(0, 2).map((item) => (
                          <li key={item.id} className="today-feedback-item">
                            <div className="min-w-0">
                              <p className="today-feedback-title">{item.title}</p>
                              <p className="today-feedback-meta">
                                {item.subtitle} · {item.timestamp}
                              </p>
                              {item.note ? (
                                <p className="today-feedback-quote">“{item.note}”</p>
                              ) : null}
                            </div>
                            {item.actionLabel && item.onAction ? (
                              <button
                                type="button"
                                className="today-text-action"
                                onClick={item.onAction}
                              >
                                <span>{item.actionLabel}</span>
                                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                              </button>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                      {writtenFeedbackItems.length > 2 ? (
                        <button
                          type="button"
                          className="today-text-action"
                          onClick={() => {
                            const details = document.getElementById('student-today-performance') as HTMLDetailsElement | null;
                            if (details) {
                              details.open = true;
                              details.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }
                          }}
                        >
                          Xem tất cả {writtenFeedbackItems.length} nhận xét <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                        </button>
                      ) : null}
                    </section>
                  ) : null}
                  {primaryJourneyView?.pinnedGoal ? (
                    <section className="today-weekly-goal-strip" aria-labelledby="today-weekly-goal-heading">
                      <div className="today-weekly-goal-kicker" id="today-weekly-goal-heading">
                        <Flag className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>Mốc nhỏ tuần này · {primaryJourneyView.pinnedGoal.railLabel}</span>
                      </div>
                      <p className="today-weekly-goal-text">
                        “{primaryJourneyView.pinnedGoal.goalText}”
                      </p>
                      <div className="today-weekly-goal-actions">
                        {primaryJourneyView.pinnedGoal.actionType ? (
                          <button
                            type="button"
                            className="today-text-action"
                            onClick={() =>
                              handleOpenPinnedJourneyAction({
                                type: primaryJourneyView.pinnedGoal!.actionType!,
                                id: primaryJourneyView.pinnedGoal!.actionId,
                              })
                            }
                          >
                            <span>{primaryJourneyView.pinnedGoal.actionLabel || 'Luyện mốc này ngay'}</span>
                            <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                          </button>
                        ) : <span />}
                        <button
                          type="button"
                          className="today-sub-link text-xs font-semibold underline underline-offset-4"
                          onClick={() => {
                            const details = document.getElementById('student-today-performance') as HTMLDetailsElement | null;
                            if (details) {
                              details.open = true;
                              details.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }
                          }}
                        >
                          Xem bản đồ
                        </button>
                      </div>
                    </section>
                  ) : null}
                  {dueVocabCount > 0 ? (
                    <div className="today-vocab-compact">
                      <span className="today-vocab-count text-sm font-semibold tabular-nums">
                        {dueVocabCount} từ vựng đến hạn hôm nay
                      </span>
                      <button className="today-text-action" type="button" onClick={() => setActiveTab('srs')}>
                        Ôn ngay <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                  <StudentReadingShelfCard
                    shelf={readingShelf}
                    onOpenBook={handleOpenReadingBook}
                    onOpenBookshelf={handleOpenReadingBookshelf}
                  />
                </aside>

                <details id="student-today-performance" className="today-secondary-practice today-performance">
                  <summary>Tiến độ, lộ trình và nhận xét cũ</summary>
                  <div className="space-y-4 pt-2">
                    {/* Teacher notes and recent performance, not part of the task queue. */}
                    <StudentCockpitSidebar
                      studentId={hubData.student.id}
                      progressCohort={progressCohort}
                      today={today}
                      activeTracks={activeTracks}
                      speedBars={speedWpmBars}
                      feedbackItems={writtenFeedbackItems}
                      collapsedAutoGradedItems={collapsedAutoGradedItems}
                      unreadFeedbackCount={unreadWrittenCount}
                      completedToday={dailySessionPlan.completedTodayTotal}
                      totalToday={
                        dailySessionPlan.completedTodayTotal +
                        dailySessionPlan.remainingTodayTotal
                      }
                      completedTasksCount={unifiedSummary.completedCount}
                      totalTasksCount={unifiedSummary.totalCount}
                      onStartDailyPractice={() => {
                        startDailySession(dailySessionPlan);
                        setDailySessionNonce((n) => n + 1);
                        setDailyGuidedMode('run');
                        setDailyGuidedOpen(true);
                      }}
                      onOpenUnifiedProgress={() => {
                        setActiveSelfPractice(null);
                        setActiveTab('insights');
                      }}
                    />

                    <StudyCoach studentId={hubData.student.id} dateKey={today} errors={ownErrorItems}
                      mastery={progressResult?.summary.error_bank_summary?.tag_mastery_list ?? []}
                      focus={topWeakness?.tagLabel} current={currentTotalScore}
                      target={hubData.student.active_tracks?.includes('toeic') ? hubData.student.target_score : undefined} />

                    {/* Thanh Lộ trình Thu gọn Thông minh (CompactJourneyBar) */}
                    <CompactJourneyBar
                      progressResult={progressResult}
                      goalTargetLabel={primaryGoalTargetLabel}
                      student={hubData.student}
                      enrolledClasses={enrolledClasses}
                      trackGoals={studentTrackGoals}
                      journeyRails={journeyRails}
                      errorBank={ownErrorItems}
                      speedReadingAttempts={speedAttempts}
                      completedTasksCount={unifiedSummary.completedCount}
                      totalTasksCount={unifiedSummary.totalCount}
                      cumulativeAccuracyPct={cumulativeAccuracyPct}
                      writingCompletedCount={writingCompletedCount}
                      speakingCompletedCount={speakingCompletedCount}
                      clinicCompletedCount={clinicCompletedCount}
                      readingCompletedCount={readingCompletedCount}
                      onOpenPinnedAction={handleOpenPinnedJourneyAction}
                      onNavigateAction={(target) => {
                        if (target === 'reading') {
                          if (readingShelf.allBooks.length === 1) {
                            handleOpenReadingBook(readingShelf.allBooks[0].bookId);
                          } else {
                            handleOpenReadingBookshelf();
                          }
                          return;
                        }
                        if (
                          target === 'srs' ||
                          target === 'arcade' ||
                          target === 'insights'
                        ) {
                          setActiveTab(target);
                        }
                      }}
                    />
                  </div>
                </details>
              </div>
            </div>
          </StudentErrorBoundary>
        ) : activeTab === 'srs' || activeTab === 'arcade' || activeTab === 'paraphrase' ? (
          <StudentErrorBoundary key="vocab" scope="Từ vựng" compact>
          <div className="space-y-4">
            {!isAuditionPlaying && (
            <StudentWorkspaceNavBar
              onBackHome={() => handlePrimaryTabChange('assignments')}
              centerSlot={
                <FcElasticTabs
                  items={vocabSubTabItems}
                  value={activeTab}
                  onChange={(sub) => {
                    if (sub !== 'paraphrase') setStartDueParaphrase(false);
                    setActiveTab(sub);
                  }}
                />
              }
              quickLinks={[
                {
                  id: 'reading',
                  label: 'Đọc mở rộng',
                  icon: BookOpen,
                  badge: readingShelf.activeCount > 0 ? readingShelf.activeCount : null,
                  onClick: () => handlePrimaryTabChange('reading'),
                },
                {
                  id: 'writing',
                  label: 'Kỹ năng',
                  icon: PenTool,
                  badge:
                    writingPendingCount + speakingPendingCount > 0
                      ? writingPendingCount + speakingPendingCount
                      : null,
                  onClick: () => handlePrimaryTabChange('writing'),
                },
                {
                  id: 'insights',
                  label: 'Phân tích',
                  icon: BarChart3,
                  onClick: () => {
                    setActiveSelfPractice(null);
                    setActiveTab('insights');
                  },
                },
              ]}
            />
            )}

            {activeTab === 'srs' ? (
              <div className="max-w-3xl mx-auto">
                <Suspense
                  fallback={
                    <div className="fc-card p-8 text-center text-sm text-[var(--fc-ui-muted)]">
                      Đang tải Flashcard SRS...
                    </div>
                  }
                >
                  <StudentVocabPortal
                    embedded
                    studentId={hubData.student.id}
                    embeddedStudent={{
                      id: hubData.student.id,
                      name: hubData.student.name,
                      vocab_study_direction: hubData.student.vocab_study_direction,
                    }}
                    embeddedCards={hubData.vocab_cards}
                    embeddedPendingCards={hubData.pending_vocab_cards ?? []}
                    embeddedPin={activePin}
                    focusWords={srsFocusWords}
                    onClearFocusWords={() => setSrsFocusWords(null)}
                    onCardsChange={handleCardsUpdated}
                    onGoToExamPortal={() => setActiveTab('assignments')}
                    onGoToTeacherPortal={onGoToTeacherPortal}
                    onNotify={onNotify}
                  />
                </Suspense>
              </div>
            ) : activeTab === 'paraphrase' ? (
              <Suspense fallback={<WorkspacePanelSkeleton title="Đang mở Bản đồ Paraphrase..." />}>
                <StudentParaphraseLibrary demo={!dataService.isLiveSupabase()} key={hubData.student.id} studentId={paraphraseStudentId}
                  readOnly={!paraphraseStudentId} initialDue={startDueParaphrase} onDueCount={setDueParaphraseCount} />
              </Suspense>
            ) : (
              <Suspense fallback={<WorkspacePanelSkeleton title="Đang mở Vocab Arcade..." />}>
                <VocabArcadeTab
                  cards={hubData.vocab_cards}
                  pin={activePin}
                  studentId={hubData.student.id}
                  studentName={hubData.student.name}
                  isTestAccount={Boolean(
                    isTestStudentAccount(hubData.student) ||
                      activePin.trim().toUpperCase() === '5678'
                  )}
                  gameSessions={hubData.recent_game_sessions}
                  onSessionSaved={handleSessionSaved}
                  onReviewMissedInFlashcard={handleReviewMissedInFlashcard}
                  onAuditionPlayingChange={setIsAuditionPlaying}
                  onNotify={onNotify}
                />
              </Suspense>
            )}
          </div>
          </StudentErrorBoundary>
        ) : (
          <div className="space-y-4">
            {!inWorksheet && activeTab !== 'reading' && (
              <StudentWorkspaceNavBar
                onBackHome={() => handlePrimaryTabChange('assignments')}
                centerSlot={
                  <FcElasticTabs
                    mobileGrid
                    items={skillSubTabItems}
                    value={
                      activeTab === 'speaking' ||
                      activeTab === 'speed-reading'
                        ? activeTab
                        : 'writing'
                    }
                    onChange={(sub) => {
                      setStartDueParaphrase(false);
                      setActiveTab(sub);
                    }}
                  />
                }
                quickLinks={[
                  {
                    id: 'vocab',
                    label: 'Từ vựng',
                    icon: Layers,
                    badge: dueVocabCount > 0 ? dueVocabCount : null,
                    onClick: () => handlePrimaryTabChange('vocab'),
                  },
                  {
                    id: 'insights',
                    label: 'Phân tích',
                    icon: BarChart3,
                    onClick: () => {
                      setActiveSelfPractice(null);
                      setActiveTab('insights');
                    },
                  },
                ]}
              />
            )}

            <StudentErrorBoundary key={`skills-${activeTab}`} scope="Kỹ năng" compact>
            {activeTab === 'reading' ? (
              <Suspense fallback={<WorkspacePanelSkeleton title={inWorksheet ? 'Đang mở phiếu bài tập...' : 'Đang mở Đọc mở rộng...'} />}>
                <StudentReadingTab
                  key={hubData.student.id + ':' + (readingFocusBookId ?? '')}
                  shelf={{
                    books: readingBooks,
                    state: readingBooksState,
                    refresh: () => void loadReadingBooks(activePin, hubData.student.id),
                  }}
                  onExitBook={() => {
                    setReadingFocusBookId(null);
                    setReadingFocusSectionId(null);
                  }}
                  onWorksheetExit={() => {
                    setReadingFocusBookId(null);
                    setReadingFocusSectionId(null);
                    handlePrimaryTabChange('assignments');
                  }}
                  onWorksheetSubmitted={() => {
                    void loadUnifiedExtras(activePin, hubData.student.id);
                  }}
                  onNavigateTab={(tab) => {
                    setReadingFocusBookId(null);
                    setReadingFocusSectionId(null);
                    if (tab === 'assignments') handlePrimaryTabChange('assignments');
                    else if (tab === 'reading') setActiveTab('reading');
                    else if (tab === 'writing') setActiveTab('writing');
                    else if (tab === 'srs') setActiveTab('srs');
                  }}
                  onOpenSpeedReading={() => {
                    setReadingFocusBookId(null);
                    setReadingFocusSectionId(null);
                    setActiveTab('speed-reading');
                  }}
                  onOpenProgress={() => {
                    setReadingFocusBookId(null);
                    setReadingFocusSectionId(null);
                    setActiveSelfPractice(null);
                    setActiveTab('insights');
                  }}
                  studentInitials={studentInitials}
                  onOpenSettings={() => setSettingsModalOpen(true)}
                  student={{
                    id: hubData.student.id,
                    name: hubData.student.name,
                  }}
                  pin={activePin}
                  initialBookId={readingFocusBookId}
                  initialSectionId={readingFocusSectionId}
                  focusFeedbackToken={readingFocusFeedbackToken}
                  feedbackNotifications={feedbackNotifications}
                  onFeedbackReceiptUpdated={handleFeedbackReceiptUpdated}
                  vocabCards={hubData.vocab_cards}
                  onVocabCardSaved={(savedCard) =>
                    setHubData((prev) => {
                      if (!prev) return prev;
                      if (savedCard.status === 'pending') {
                        const list = prev.pending_vocab_cards ?? [];
                        const existsPending = list.some((c) => c.id === savedCard.id);
                        return {
                          ...prev,
                          pending_vocab_cards: existsPending
                            ? list.map((c) => (c.id === savedCard.id ? savedCard : c))
                            : [savedCard, ...list],
                        };
                      }
                      const exists = prev.vocab_cards.some((c) => c.id === savedCard.id);
                      return {
                        ...prev,
                        vocab_cards: exists
                          ? prev.vocab_cards.map((c) => (c.id === savedCard.id ? savedCard : c))
                          : [savedCard, ...prev.vocab_cards],
                      };
                    })
                  }
                  onNotify={onNotify}
                />
              </Suspense>
            ) : activeTab === 'speed-reading' ? (
              <Suspense
                fallback={
                  <div className="fc-card p-10 text-center text-sm text-[var(--fc-ui-muted)]">
                    Đang mở Trạm Luyện Đọc Nhanh...
                  </div>
                }
              >
                <StudentSpeedReadingTab
                  student={{
                    id: hubData.student.id,
                    name: hubData.student.name,
                  }}
                  pin={activePin}
                  initialTaskId={speedReadingFocusTaskId}
                  onInitialTaskConsumed={() => setSpeedReadingFocusTaskId(null)}
                  onNotify={onNotify}
                />
              </Suspense>
            ) : activeTab === 'writing' ? (
              <Suspense
                fallback={
                  <div className="fc-card p-10 text-center text-sm text-[var(--fc-ui-muted)]">
                    Đang mở Phòng Luyện Viết IELTS Writing...
                  </div>
                }
              >
                <StudentWritingTab
                  student={{
                    id: hubData.student.id,
                    name: hubData.student.name,
                  }}
                  pin={activePin}
                  initialSection={writingInitialSection}
                  initialTaskId={writingFocusTaskId}
                  focusFeedbackToken={writingFocusToken}
                  initialClinicId={writingInitialClinicId}
                  feedbackNotifications={feedbackNotifications}
                  onFeedbackReceiptUpdated={handleFeedbackReceiptUpdated}
                  onInitialClinicConsumed={() => {
                    setWritingInitialSection(undefined);
                    setWritingInitialClinicId(null);
                    setWritingFocusTaskId(null);
                  }}
                  onNotify={onNotify}
                />
              </Suspense>
            ) : (
              <Suspense
                fallback={
                  <div className="fc-card p-10 text-center text-sm text-[var(--fc-ui-muted)]">
                    Đang mở Trung tâm Luyện Nói &amp; Shadowing...
                  </div>
                }
              >
                <StudentSpeakingPortal
                  student={{
                    id: hubData.student.id,
                    name: hubData.student.name,
                  }}
                  pin={activePin}
                  initialTaskId={speakingFocusTaskId}
                  focusFeedbackToken={speakingFocusToken}
                  feedbackNotifications={feedbackNotifications}
                  onFeedbackReceiptUpdated={handleFeedbackReceiptUpdated}
                  onInitialTaskConsumed={() => setSpeakingFocusTaskId(null)}
                  onNotify={onNotify}
                />
              </Suspense>
            )}
            </StudentErrorBoundary>
          </div>
        )}
      </main>

      {/* Mobile study dock (< md, hidden inside focused drills) */}
      {!isFocusedRoom && !isAuditionPlaying && (
        <div className="md:hidden fixed bottom-0 inset-x-0 z-30">
          <FcNotchedTabBar
            items={mobileNavItems}
            value={primaryNavTab}
            onChange={handlePrimaryTabChange}
          />
        </div>
      )}

      {/* Modal Phiên học dẫn dắt 15 phút Hôm nay */}
      {dailyGuidedOpen && hubData ? (
        <Suspense fallback={null}>
          <DailyGuidedSessionModal
            open={dailyGuidedOpen}
            initialMode={dailyGuidedMode}
            plan={dailySessionPlan}
            student={{ id: hubData.student.id, name: hubData.student.name }}
            pin={activePin}
            allVocabCards={hubData.vocab_cards}
            onClose={() => {
              setDailyGuidedOpen(false);
              setDailySessionNonce((n) => n + 1);
              void loadMilestoneProgress(activePin, hubData.student.id);
              void loadWeaknessProfile(activePin, hubData.student.id);
            }}
            onVocabCardsChange={handleCardsUpdated}
            onErrorBankAttemptRecorded={(errorBankId, isCorrect, updated) => {
              setWeaknessProfile((prev) => {
                if (!prev) return prev;
                return {
                  ...prev,
                  error_items: prev.error_items
                    .map((it) => {
                      if (it.id !== errorBankId) return it;
                      const threshold = it.mastery_threshold ?? getErrorMasteryThreshold();
                      const nextConsec =
                        updated?.consecutive_correct_count ??
                        (isCorrect ? (it.consecutive_correct_count ?? 0) + 1 : 0);
                      const nextStatus =
                        updated?.status ??
                        (nextConsec >= threshold
                          ? 'mastered'
                          : isCorrect && it.status === 'new'
                            ? 'reviewing'
                            : it.status);
                      return {
                        ...it,
                        consecutive_correct_count: nextConsec,
                        status: nextStatus,
                      };
                    })
                    .filter((it) => it.status !== 'mastered'),
                };
              });
            }}
            onErrorRedoCompleted={(task) => {
              setErrorRedos((prev) =>
                prev.map((r) => (r.id === task.id ? task : r))
              );
            }}
            onListeningRedoUpdated={(updated) => {
              setListeningRedos((prev) =>
                prev.map((r) => (r.task.id === updated.task.id ? updated : r))
              );
            }}
            onStructureClinicSubmitted={(sub) => {
              setStructureClinics((prev) =>
                prev.map((sc) =>
                  sc.id === sub.clinic_id ? { ...sc, submission: sub } : sc
                )
              );
            }}
            onSpeedAttemptSaved={(attempt) => {
              setSpeedAttempts((prev) => [...prev, attempt]);
            }}
            onOpenExternalStage3Module={(payload) => {
              setDailyGuidedOpen(false);
              setDailySessionNonce((n) => n + 1);
              if (payload.mode === 'reading_redo') {
                setReadingFocusBookId(payload.bookId);
                setActiveTab('reading');
              } else if (payload.mode === 'video_worksheet') {
                setOpenVideoWorksheet({
                  studentId: hubData.student.id,
                  id: payload.assignmentId,
                });
                setActiveTab('assignments');
              } else if (payload.mode === 'writing_rewrite') {
                setWritingFocusTaskId(payload.taskId);
                setWritingFocusToken((t) => t + 1);
                setActiveTab('writing');
              } else if (payload.mode === 'speaking_redo') {
                setSpeakingFocusTaskId(payload.taskId);
                setSpeakingFocusToken((t) => t + 1);
                setActiveTab('speaking');
              }
            }}
            onSessionProgressChanged={() => setDailySessionNonce((n) => n + 1)}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      <StudentFeedbackDetailModal
        detail={activeFeedbackDetail}
        studentId={hubData.student.id}
        onClose={() => setActiveFeedbackDetail(null)}
        onUpdated={handleFeedbackReceiptUpdated}
        onNotify={onNotify}
      />

      {settingsModalOpen ? (
        <Suspense fallback={null}>
          <StudentSettingsModal
            open={settingsModalOpen}
            onClose={() => setSettingsModalOpen(false)}
            studentName={hubData.student.name}
            classNames={enrolledClasses.map((c) => c.name)}
            activeTracks={activeTracks}
            trackGoals={studentTrackGoals}
            isTestStudent={isTestStudentAccount(hubData.student)}
            displayPrefs={displayPrefs}
            onUpdatePrefs={(next) => setDisplayPrefs((prev) => ({ ...prev, ...next }))}
            onLogout={handleLogout}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}
    </div>
  );
};
