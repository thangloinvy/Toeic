import { GitCompareArrows } from 'lucide-react';
import { examDraftStore } from '../../utils/examDraftStore';
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, BookOpen, BookOpenCheck, Gamepad2, Layers, LogOut, Mic, RefreshCw, PenTool, SlidersHorizontal, Target, Zap } from 'lucide-react';
import { StudentSignIn } from './StudentEntry';
import type { FireflyRecoveryKind } from '../mascots/RecoveryFirefly';
import { recommendTask, type StudyBudget } from '../../utils/coaching';
import { type RecentExamReceipt } from './examResultReview';
import { getAttemptDateKey, getSpacingLockState } from '../../utils/transferMasteryEngine';
import { buildUnifiedStudentProgress, type ProgressTimePreset, type UnifiedProgressActionKind } from '../../utils/unifiedStudentProgress';
import { getSavedStudentSessionSync, hasActiveStudentSession } from '../../utils/studentSessionStorage';
import { parseStudentDeepLink } from '../../utils/studentAssignmentLinks';
import { AssignmentTrack, ErrorBankRecord, ErrorRedoTaskRecord, JourneyActionType, ListeningRedoWithSubmission, ProgressCalculationResult, StudentFeedbackNotificationRecord, StudentHubAssignmentItem, StudentHubPayload, StudentJourneyRailRecord, StudentReadingBookSummary, StudentTrackId, StudentWeaknessProfilePayload, TRACK_META, VocabCardRecord, VocabGameSessionRecord, isTestStudentAccount } from '../../types';
import { toStudentActionableTip } from '../../utils/studentCopyFormatter';
import { applyStudentDisplayPrefsToDocument, loadStudentDisplayPrefs, saveStudentDisplayPrefs, subscribeStudentDisplayPrefs, type StudentDisplayPrefs } from '../../utils/studentDisplayPrefs';
import { getErrorMasteryThreshold } from '../../utils/errorMasteryConfig';
import { FcAccountMenu, FcAccountMenuItem, FcElasticTabItem, FcMobileHeader, FcMobileHeaderItem, FcNotchedTabBar, FcNotchedTabItem, FcPillTabItem, FcSlidingPillTabs } from '../ui/patterns';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { WorkspacePanelSkeleton } from '../ui/Skeleton';
import { StudentFontScaleControl } from './StudentFontScaleControl';
import { StudentErrorBoundary } from './StudentErrorBoundary';
import { StoryScene } from './StoryScene';
import { clearTodaySceneCache, writeTodaySceneCache } from '../../utils/studentTodaySceneCache';
import { StudentFeedbackBell, StudentFeedbackToast } from './StudentFeedbackBell';
import { StudentFeedbackDetailModal, type StudentFeedbackDetailContext } from './StudentFeedbackDetailModal';
import { getTodayAssignmentFilter, hasBrowserDraftForCode, type AssignmentFilter, type PrimaryNavTab, type StudentHubTabId } from './studentHubHelpers';
import { useStudentNavigation } from './useStudentNavigation';
import { useStudentHubData } from './useStudentHubData';
import { useStudentVisits } from './useStudentVisits';
import { useStudentSession } from './useStudentSession';
import { useStudentNotifications } from './useStudentNotifications';
import { useStudentAssignments } from './useStudentAssignments';
import { useStudentTaskNavigation } from './useStudentTaskNavigation';
import { useStudentProgress } from './useStudentProgress';
import { useStudentProgressCharts } from './useStudentProgressCharts';
import { useStudentFeedbackTimeline } from './useStudentFeedbackTimeline';
import { StudentInsightsView } from './StudentInsightsView';
import { StudentTodayView } from './StudentTodayView';
import { StudentVocabView } from './StudentVocabView';
import { StudentSkillsView } from './StudentSkillsView';

import './studentToday.css';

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

  const [progressTimePreset, setProgressTimePreset] = useState<ProgressTimePreset>('30d');
  const [progressCustomStart, setProgressCustomStart] = useState<string>('');
  const [progressCustomEnd, setProgressCustomEnd] = useState<string>('');
  const [readingBooks, setReadingBooks] = useState<StudentReadingBookSummary[]>([]);
  const worksheetIds = useMemo(() => new Set(readingBooks
    .filter(r => r.book.worksheet_class_id || r.book.content_kind === 'worksheet').map(r => r.book.id)), [readingBooks]);
  const inWorksheet = activeTab === 'reading' && Boolean(readingFocusBookId && worksheetIds.has(readingFocusBookId));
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

  useStudentNavigation({ videoAssignmentId, activeErrorRedo, activeListeningRedo, activeSelfPractice, setDueParaphraseCount,
    paraphraseStudentId, activeTab, pendingDeepVideoIdRef, hubData, readingFocusBookId,
    readingFocusSectionId, writingFocusTaskId, speakingFocusTaskId, speedReadingFocusTaskId,
    writingInitialClinicId, setOpenVideoWorksheet, setActiveErrorRedo, setActiveListeningRedo,
    setActiveSelfPractice, setActiveTab, setReadingFocusBookId, setReadingFocusSectionId,
    setWritingFocusTaskId, setWritingInitialClinicId, setWritingInitialSection,
    setSpeakingFocusTaskId, setSpeedReadingFocusTaskId });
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

  const { videoWorksheets, loadReadingBooks, loadWeaknessProfile, loadUnifiedExtras, loadMilestoneProgress,
    resetStudentData, setVideoWorksheets, setStructureClinics, setSpeedAttempts, setListeningRedos,
    canLoadStudentData, writingTasks, speakingTasks, studentIssueReports, structureClinics,
    speedTasks, speedAttempts, listeningRedos, hasSpeedPractice, videoLoading } = useStudentHubData({ readingBooksRequest, setReadingBooksState, setReadingBooks, feedbackRequest, knownNotifKeysRef,
    setFeedbackNotifications, setLiveFeedbackToast, extrasRequest, setExtrasState,
    setVideoWorksheetError, setJourneyRails, setErrorRedos, hubData, setLoadingWeakness,
    setWeaknessProfile, setProgressResult });

  const activeTabRef = useRef(activeTab);
  const activeStudentRef = useRef(hubData?.student.id);
  activeTabRef.current = activeTab;
  activeStudentRef.current = hubData?.student.id;

  useStudentVisits({ videoAssignmentId, videoWorksheets, hubData, activeErrorRedo, activeListeningRedo, activeTab,
    readingFocusBookId, readingBooks, activeTabRef });
  const { handleLoginSubmit, handleLogout, loginWithPin, handleRefreshHub } = useStudentSession({ resetStudentData, setLoading, setRecoveryKind, setLoginError, setRefreshFailed, setHubData, setActivePin,
    setRestoreError, setSavedSession, prefetchedBooksForStudentRef, loadReadingBooks,
    loadWeaknessProfile, loadUnifiedExtras, activeTabRef, activeStudentRef, loadMilestoneProgress,
    setOpenVideoWorksheet, setPinInput, hubData, activeTab, activePin, initialPin, loading, pinInput, setBudget, setReadingFocusBookId,
    setReadingFocusSectionId, setActiveTab, setActiveFeedbackDetail, onNotify, canLoadStudentData });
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

  const { handleOpenFeedbackNotification, navigateIssueModule, handleFeedbackReceiptUpdated } = useStudentNotifications({ setFeedbackNotifications, setActiveFeedbackDetail, setWritingInitialSection, setActiveTab,
    setReadingFocusBookId, setReadingFocusSectionId, readingBooks, setReadingFocusFeedbackToken,
    writingTasks, setWritingInitialClinicId, setWritingFocusTaskId, setWritingFocusToken,
    speakingTasks, setSpeakingFocusTaskId, setSpeakingFocusToken, errorRedos, setActiveErrorRedo,
    studentIssueReports, publishedAssignments, onOpenExam, hubData, studentId });
  const { scopedStructureClinics, scopedSpeedTasks, enrolledClasses, scopedWritingTasks, scopedSpeakingTasks,
    readingShelf, studentTrackGoals, unifiedSummary, activeTracks, availableTaskTracks,
    todayTaskGroups, scopedReadingBooks, todoTasksCount, cachedShelfBookPreview } = useStudentAssignments({ hubData, writingTasks, structureClinics, speakingTasks, speedTasks, readingBooks,
    publishedAssignments, speedAttempts, listeningRedos, errorRedos, videoWorksheets, trackFilter,
    setTrackFilter, feedbackNotifications, savedSession });
  const { handleOpenUnifiedTask, handleOpenReadingBook, handleOpenReadingBookshelf,
    handleVideoWorksheetSubmitted } = useStudentTaskNavigation({ setReadingFocusBookId, setReadingFocusSectionId, hubData, activeTab, readingBooksState,
    loadReadingBooks, activePin, setActiveTab, feedbackNotifications, setReadingFocusFeedbackToken,
    setOpenVideoWorksheet, errorRedos, setActiveErrorRedo, listeningRedos, setActiveListeningRedo,
    onOpenExam, setWritingFocusTaskId, setWritingInitialSection, setWritingInitialClinicId,
    setSpeakingFocusTaskId, setSpeedReadingFocusTaskId, setVideoWorksheets });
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

  const { topWeakness, ownErrorItems, filteredOwnErrorItems, readingCompletedCount, cumulativeAccuracyPct,
    rankedWeaknesses, partHealthScores, writingCompletedCount, speakingCompletedCount,
    clinicCompletedCount, dailySessionPlan, primaryJourneyView, currentTotalScore,
    primaryGoalTargetLabel, handleReviewMissedInFlashcard } = useStudentProgress({ weaknessProfile, hubData, insightsTrackFilter, progressResult, budget, errorRedos, listeningRedos,
    scopedStructureClinics, scopedSpeedTasks, speedAttempts, dailySessionNonce, today,
    setSrsFocusWords, setActiveTab, publishedAssignments, enrolledClasses, scopedWritingTasks,
    scopedSpeakingTasks, readingShelf, studentTrackGoals, journeyRails });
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

  const { progressTimeRange, readingTotalSections, bentoVocabChips, progressCohort, speedWpmBars } = useStudentProgressCharts({ readingShelf, today, progressTimePreset, progressCustomStart, progressCustomEnd,
    publishedAssignments, activeTracks, speedAttempts, hubData });
  const { writtenFeedbackItems, unreadWrittenCount, collapsedAutoGradedItems } = useStudentFeedbackTimeline({ feedbackNotifications, readingBooks, worksheetIds, handleOpenFeedbackNotification,
    publishedAssignments, setActiveFeedbackDetail, hubData, studentId, onOpenExam, writingTasks,
    setWritingInitialSection, setActiveTab, structureClinics, setWritingInitialClinicId,
    speakingTasks, studentIssueReports, navigateIssueModule });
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
          (<StudentInsightsView {...{
            activeSelfPractice, activePin, hubData, ownErrorItems, setActiveSelfPractice,
            topWeakness, loadWeaknessProfile, setWeaknessProfile, setHubData, onNotify,
            unifiedProgress, loadingWeakness, weaknessProfile, dueVocabCount, studentTrackGoals,
            progressTimeRange, setProgressTimePreset, setProgressCustomStart, setProgressCustomEnd,
            handleUnifiedProgressAction, submittedCount, assignedCount, cumulativeAccuracyPct,
            filteredOwnErrorItems, recommendation, fallbackPractice, handleOpenUnifiedTask,
            setActiveTab, setInsightsTrackFilter, insightsTrackFilter, insightsClock, examById,
            rankedWeaknesses, publishedAssignments, partHealthScores, enrolledClasses,
            progressResult, journeyRails, speedAttempts, unifiedSummary, writingCompletedCount,
            speakingCompletedCount, clinicCompletedCount, readingCompletedCount,
            handleOpenPinnedJourneyAction, readingShelf, handleOpenReadingBook,
            handleOpenReadingBookshelf }} />)
        ) : activeTab === 'assignments' ? (
          (<StudentTodayView {...{
            readingBooksState, handleRefreshHub, videoWorksheetError, hubData, extrasState,
            dailySessionPlan, submittedCount, showTaskProgress, assignedCount, recent, reviewDue,
            onReviewRecentExam, firstUnreadFeedback, handleOpenFeedbackNotification, recommendation,
            fallbackPractice, readingShelf, cachedShelfBookPreview, dueVocabCount, setActiveTab,
            handleOpenReadingBookshelf, todayTaskGroups, handleOpenUnifiedTask, setBudget,
            practiceReady, loadingWeakness, loadingTasks, setDailySessionNonce, setDailyGuidedMode,
            setDailyGuidedOpen, filterStudentId, assignFilter, setAssignFilter, activeTracks,
            trackFilterTabs, trackFilter, setTrackFilter, hasIncompleteData, examById, canResumeExam,
            feedbackNotifications, dueParaphraseCount, setStartDueParaphrase, bentoVocabChips,
            ownErrorItems, topWeakness, handleQuickPractice, writtenFeedbackItems,
            unreadWrittenCount, primaryJourneyView, handleOpenPinnedJourneyAction,
            handleOpenReadingBook, progressCohort, today, speedWpmBars, collapsedAutoGradedItems,
            unifiedSummary, setActiveSelfPractice, progressResult, currentTotalScore,
            primaryGoalTargetLabel, enrolledClasses, studentTrackGoals, journeyRails, speedAttempts,
            cumulativeAccuracyPct, writingCompletedCount, speakingCompletedCount,
            clinicCompletedCount, readingCompletedCount }} />)
        ) : activeTab === 'srs' || activeTab === 'arcade' || activeTab === 'paraphrase' ? (
          (<StudentVocabView {...{
            isAuditionPlaying, handlePrimaryTabChange, vocabSubTabItems, activeTab,
            setStartDueParaphrase, setActiveTab, readingShelf, writingPendingCount,
            speakingPendingCount, setActiveSelfPractice, hubData, activePin, srsFocusWords,
            setSrsFocusWords, handleCardsUpdated, onGoToTeacherPortal, onNotify, paraphraseStudentId,
            startDueParaphrase, setDueParaphraseCount, handleSessionSaved,
            handleReviewMissedInFlashcard, setIsAuditionPlaying }} />)
        ) : (
          (<StudentSkillsView {...{
            inWorksheet, activeTab, handlePrimaryTabChange, skillSubTabItems, setStartDueParaphrase,
            setActiveTab, dueVocabCount, setActiveSelfPractice, hubData, readingFocusBookId,
            readingBooks, readingBooksState, loadReadingBooks, activePin, setReadingFocusBookId,
            setReadingFocusSectionId, loadUnifiedExtras, studentInitials, setSettingsModalOpen,
            readingFocusSectionId, readingFocusFeedbackToken, feedbackNotifications,
            handleFeedbackReceiptUpdated, setHubData, onNotify, speedReadingFocusTaskId,
            setSpeedReadingFocusTaskId, writingInitialSection, writingFocusTaskId, writingFocusToken,
            writingInitialClinicId, setWritingInitialSection, setWritingInitialClinicId,
            setWritingFocusTaskId, speakingFocusTaskId, speakingFocusToken, setSpeakingFocusTaskId }} />)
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
