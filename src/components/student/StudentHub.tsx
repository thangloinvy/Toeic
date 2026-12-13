import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  FileText,
  Flame,
  Gamepad2,
  Gauge,
  GraduationCap,
  Headphones,
  KeyRound,
  Layers,
  LogOut,
  Mic,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  PenTool,
  Sparkles,
  Stethoscope,
  Target,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  clearStudentSession,
  dataService,
  getExamDraftStorageKey,
} from '../../services/dataService';
import {
  clearForceDemoMode,
  isForceDemoEnabled,
  isSupabaseConfigured,
} from '../../services/supabaseClient';
import {
  getSavedStudentSessionSync,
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
import { feedbackReceiptService } from '../../services/modules/feedbackReceiptService';
import {
  extractRealReadingFeedbackQuote,
} from '../../services/modules/feedbackReceiptService';
import {
  AssignmentTrack,
  ErrorBankRecord,
  ErrorRedoTaskRecord,
  ISSUE_MODULE_LABELS,
  ListeningRedoWithSubmission,
  PROGRESS_STATUS_META,
  ProgressCalculationResult,
  QuestionIssueReportRecord,
  SpeedReadingAttemptRecord,
  SpeedReadingTaskRecord,
  StudentFeedbackNotificationRecord,
  StudentHubAssignmentItem,
  StudentHubPayload,
  StudentReadingBookSummary,
  StudentSpeakingHubTaskItem,
  StudentStructureClinicItem,
  StudentTrackId,
  StudentWeaknessProfilePayload,
  StudentWritingHubTaskItem,
  TRACK_META,
  VocabCardRecord,
  VocabGameSessionRecord,
  getClassColorOption,
  isReadingFeedbackModule,
} from '../../types';
import {
  STUDENT_ASSIGNMENT_TYPE_META,
  cleanStudentTaskTitle,
  formatChartAxisTwoLine,
  toStudentActionableTip,
  type StudentAssignmentIconName,
} from '../../utils/studentCopyFormatter';
import {
  buildUnifiedStudentTasks,
  UnifiedStudentTask,
  UnifiedStudentTaskKind,
} from '../../utils/studentUnifiedTasks';
import {
  formatErrorMasteryProgress,
  getErrorMasteryThreshold,
  MASTERY_THRESHOLD_EVENT,
  type ErrorMasteryThreshold,
} from '../../utils/errorMasteryConfig';
import {
  LucianAccountMenu,
  LucianAccountMenuItem,
  LucianAnnouncementItem,
  LucianAnnouncementPill,
  LucianBentoMiniBar,
  LucianElasticTabItem,
  LucianElasticTabs,
  LucianMobileHeader,
  LucianMobileHeaderItem,
  LucianNotchedTabBar,
  LucianNotchedTabItem,
  LucianPillTabItem,
  LucianSlidingPillTabs,
  LucianTimelineItem,
} from '../ui/lucian';
import {
  computePartHealthScores,
  rankStudentWeaknesses,
} from '../../utils/recommendationEngine';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { WorkspacePanelSkeleton } from '../ui/Skeleton';
import { StudentFontScaleControl } from './StudentFontScaleControl';
import { StudentErrorBoundary } from './StudentErrorBoundary';
import { ReadingBookCover } from '../reading/ReadingBookCover';

const StudentVocabPortal = lazyWithRetry(
  () => import('./StudentVocabPortal').then((m) => ({ default: m.StudentVocabPortal })),
  'StudentVocabPortal',
);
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
const MilestoneRoadmapCard = lazyWithRetry(
  () => import('../MilestoneRoadmapCard').then((m) => ({ default: m.MilestoneRoadmapCard })),
  'MilestoneRoadmapCard',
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
const DailyGuidedSessionModal = lazyWithRetry(
  () =>
    import('./DailyGuidedSessionModal').then((m) => ({
      default: m.DailyGuidedSessionModal,
    })),
  'DailyGuidedSessionModal',
);
import { buildDailyGuidedSessionPlan } from '../../utils/dailySessionPlanner';
import { DailyGuidedSessionHeroCard } from './DailyGuidedSessionHeroCard';
import { StudentDailyReflexCards } from './StudentDailyReflexCards';
import { StudentCockpitSidebar } from './StudentCockpitSidebar';
import { StudentFeedbackBell } from './StudentFeedbackBell';
import {
  StudentFeedbackDetailModal,
  type StudentFeedbackDetailContext,
} from './StudentFeedbackDetailModal';
import { CompactJourneyBar } from './CompactJourneyBar';

export type StudentHubTabId =
  | 'assignments'
  | 'insights'
  | 'srs'
  | 'arcade'
  | 'reading'
  | 'speed-reading'
  | 'writing'
  | 'speaking';
type PrimaryNavTab = 'assignments' | 'vocab' | 'skills' | 'insights';
type AssignmentFilter = 'todo' | 'redo' | 'completed';

const COCKPIT_KIND_META: Record<
  UnifiedStudentTaskKind,
  {
    label: string;
    badgeClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  error_redo: {
    label: 'Làm lại câu yếu',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200/80',
    icon: RotateCcw,
  },
  listening_redo: {
    label: 'Nghe 2 bước (Redo)',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200/80',
    icon: Headphones,
  },
  exam: {
    label: 'Đề thi',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200/80',
    icon: FileText,
  },
  writing: {
    label: 'IELTS Writing',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200/80',
    icon: PenTool,
  },
  structure_clinic: {
    label: 'Phòng khám Cấu trúc',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200/80',
    icon: Stethoscope,
  },
  speaking: {
    label: 'Speaking',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200/80',
    icon: Mic,
  },
  speed_reading: {
    label: 'Đọc nhanh',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200/80',
    icon: Zap,
  },
  reading: {
    label: 'Đọc mở rộng',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200/80',
    icon: BookOpen,
  },
};

function getTimeOfDayGreeting(hour: number): string {
  if (hour < 11) return 'Chào buổi sáng';
  if (hour < 14) return 'Chào buổi trưa';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

function getStudentFirstName(fullName: string): string {
  const clean = (fullName ?? '').trim();
  if (!clean) return 'Em';
  const parts = clean.split(/\s+/);
  return parts[parts.length - 1] || clean;
}

function formatVietnameseWeekdayDate(d: Date): string {
  const days = [
    'Chủ nhật',
    'Thứ Hai',
    'Thứ Ba',
    'Thứ Tư',
    'Thứ Năm',
    'Thứ Sáu',
    'Thứ Bảy',
  ];
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${days[d.getDay()] ?? ''}, ${dd}/${mm}`;
}

function formatSmartDueBadge(
  dueAt: string,
  isOverdue: boolean
): { label: string; urgent: boolean } {
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) {
    return { label: 'Có hạn nộp', urgent: false };
  }
  const now = new Date();
  const timeStr = due.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const isSameDay =
    due.getFullYear() === now.getFullYear() &&
    due.getMonth() === now.getMonth() &&
    due.getDate() === now.getDate();
  const dateStr = `${String(due.getDate()).padStart(2, '0')}/${String(
    due.getMonth() + 1
  ).padStart(2, '0')}`;

  if (isOverdue) {
    return {
      label: isSameDay ? `Quá hạn: ${timeStr} hôm nay` : `Quá hạn: ${timeStr} · ${dateStr}`,
      urgent: true,
    };
  }
  const diffMs = due.getTime() - now.getTime();
  if (diffMs <= 24 * 3600 * 1000) {
    return {
      label: isSameDay ? `Hạn: ${timeStr} hôm nay` : `Hạn: ${timeStr} · ${dateStr}`,
      urgent: true,
    };
  }
  return {
    label: `Hạn: ${timeStr} · ${dateStr}`,
    urgent: false,
  };
}

const TASK_KIND_BADGE_META: Record<
  UnifiedStudentTaskKind,
  { label: string; badgeClass: string }
> = {
  error_redo: {
    label: 'Làm lại câu yếu',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
  },
  listening_redo: {
    label: 'Làm lại Listening',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  exam: {
    label: 'Bài thi / Đề',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  writing: {
    label: 'IELTS Writing',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
  },
  structure_clinic: {
    label: 'Phòng khám Cấu trúc',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  speaking: {
    label: 'Speaking',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  speed_reading: {
    label: 'Đọc nhanh',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  reading: {
    label: 'Đọc mở rộng',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
};

const EXAM_TYPE_ICON_MAP: Record<
  StudentAssignmentIconName,
  React.ComponentType<{ className?: string }>
> = {
  zap: Zap,
  target: Target,
  trophy: Trophy,
  'file-text': FileText,
};

interface StudentHubProps {
  studentId?: string | null;
  bookId?: string | null;
  onOpenExam: (
    code: string,
    options?: { studentId?: string | null }
  ) => void;
  onGoToTeacherPortal: () => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function hasBrowserDraftForCode(code: string): boolean {
  if (typeof window === 'undefined' || !code.trim()) return false;
  try {
    return window.localStorage.getItem(getExamDraftStorageKey(code)) !== null;
  } catch {
    return false;
  }
}

async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  timeoutMessage: string
): Promise<T> {
  let timer: number | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = window.setTimeout(() => {
          reject(new Error(timeoutMessage));
        }, ms);
      }),
    ]);
  } finally {
    if (timer !== null) {
      window.clearTimeout(timer);
    }
  }
}

export const StudentHub: React.FC<StudentHubProps> = ({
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
    Boolean(getSavedStudentSessionSync()?.pin)
  );
  const [loginError, setLoginError] = useState('');
  const [restoreError, setRestoreError] = useState('');
  const [hubData, setHubData] = useState<StudentHubPayload | null>(null);

  const [activeTab, setActiveTab] = useState<StudentHubTabId>(
    bookId ? 'reading' : 'assignments'
  );
  const [assignFilter, setAssignFilter] = useState<AssignmentFilter>('todo');
  const [trackFilter, setTrackFilter] = useState<AssignmentTrack | 'all'>('all');
  const [writingInitialSection, setWritingInitialSection] = useState<
    'essays' | 'clinic' | undefined
  >(undefined);
  const [writingInitialClinicId, setWritingInitialClinicId] = useState<string | null>(
    null
  );
  const [writingFocusTaskId, setWritingFocusTaskId] = useState<string | null>(null);
  const [writingFocusToken, setWritingFocusToken] = useState<number>(0);
  const [speakingFocusTaskId, setSpeakingFocusTaskId] = useState<string | null>(null);
  const [speakingFocusToken, setSpeakingFocusToken] = useState<number>(0);
  const [readingFocusBookId, setReadingFocusBookId] = useState<string | null>(bookId);
  const [readingFocusSectionId, setReadingFocusSectionId] = useState<string | null>(null);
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
  const [masteryThreshold, setMasteryThresholdState] = useState<ErrorMasteryThreshold>(() =>
    getErrorMasteryThreshold()
  );
  useEffect(() => {
    const sync = () => setMasteryThresholdState(getErrorMasteryThreshold());
    window.addEventListener(MASTERY_THRESHOLD_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(MASTERY_THRESHOLD_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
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
  const [readingBooks, setReadingBooks] = useState<StudentReadingBookSummary[]>([]);
  const [studentIssueReports, setStudentIssueReports] = useState<QuestionIssueReportRecord[]>([]);
  const [listeningRedos, setListeningRedos] = useState<ListeningRedoWithSubmission[]>([]);
  const [activeListeningRedo, setActiveListeningRedo] =
    useState<ListeningRedoWithSubmission | null>(null);
  const [errorRedos, setErrorRedos] = useState<ErrorRedoTaskRecord[]>([]);
  const [activeErrorRedo, setActiveErrorRedo] = useState<ErrorRedoTaskRecord | null>(
    null
  );
  const [progressResult, setProgressResult] = useState<ProgressCalculationResult | null>(null);
  const [dailyGuidedOpen, setDailyGuidedOpen] = useState(false);
  const [dailyGuidedMode, setDailyGuidedMode] = useState<'run' | 'summary'>('run');
  const [dailySessionNonce, setDailySessionNonce] = useState(0);

  const loadUnifiedExtras = useCallback(
    async (pinToUse: string, stuId?: string | null) => {
      if (!pinToUse.trim()) return;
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
        dataService.getStudentReadingBooks(pinToUse),
        stuId ? issueReportService.listStudentReports(stuId) : Promise.resolve([]),
        stuId ? listeningRedoService.fetchStudentRedos(stuId) : Promise.resolve([]),
        stuId ? errorRedoService.fetchStudentTasks(stuId) : Promise.resolve([]),
        stuId
          ? feedbackReceiptService.fetchStudentFeedbackNotifications(stuId)
          : Promise.resolve([]),
      ]);

      const [writingRes, clinicRes, speakingRes, speedRes, readingRes, issueRes, lrRes, erRes, notifRes] = results;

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

      if (readingRes.status === 'fulfilled' && Array.isArray(readingRes.value)) {
        setReadingBooks(readingRes.value);
      } else {
        if (readingRes.status === 'rejected') {
          console.warn('[StudentHub] Reading books fallback:', readingRes.reason);
        }
        setReadingBooks([]);
      }

      if (issueRes.status === 'fulfilled' && Array.isArray(issueRes.value)) {
        setStudentIssueReports(issueRes.value);
      } else {
        setStudentIssueReports([]);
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

      if (notifRes.status === 'fulfilled' && Array.isArray(notifRes.value)) {
        notifRes.value.forEach((n) => {
          knownNotifKeysRef.current.add(`${n.id}:${n.sent_at}`);
        });
        setFeedbackNotifications(notifRes.value);
      } else {
        setFeedbackNotifications([]);
      }
    },
    []
  );

  // Realtime listener for 2-way Teacher Feedback notifications & Read Receipts
  useEffect(() => {
    const stuId = hubData?.student.id;
    if (!stuId) return;
    const unsub = feedbackReceiptService.subscribeStudentNotifications(
      stuId,
      (payload) => {
        void feedbackReceiptService
          .fetchStudentFeedbackNotifications(stuId)
          .then((rows) => {
            const newlyArrivedUnseen = rows.find(
              (r) => !r.seen_at && !knownNotifKeysRef.current.has(`${r.id}:${r.sent_at}`)
            );
            rows.forEach((r) => {
              knownNotifKeysRef.current.add(`${r.id}:${r.sent_at}`);
            });
            setFeedbackNotifications(rows);
            if (!payload?.row && payload?.eventType === 'BROADCAST' && newlyArrivedUnseen) {
              setLiveFeedbackToast(newlyArrivedUnseen);
            }
          })
          .catch(() => {});
        const row = payload?.row;
        if (row && !row.seen_at) {
          knownNotifKeysRef.current.add(`${row.id}:${row.sent_at}`);
          setLiveFeedbackToast(row);
        }
      }
    );
    return unsub;
  }, [hubData?.student.id]);

  const loadWeaknessProfile = useCallback(
    async (pinToUse: string, _stuId?: string | null) => {
      if (!pinToUse.trim()) return;
      setLoadingWeakness(true);
      try {
        const profile = await dataService.getStudentWeaknessProfile(pinToUse);
        setWeaknessProfile(profile);
      } catch (err) {
        console.warn('[StudentHub] Weakness profile fallback:', err);
      } finally {
        setLoadingWeakness(false);
      }
    },
    []
  );

  const loadMilestoneProgress = useCallback(
    async (pinToUse: string, stuId?: string | null) => {
      if (!pinToUse.trim()) return;
      try {
        const res = await dataService.getStudentProgressByPin(pinToUse, {
          studentId: stuId,
        });
        setProgressResult(res);
      } catch (err) {
        console.warn('[StudentHub] Milestone progress fallback:', err);
      }
    },
    []
  );

  const loginWithPin = useCallback(
    async (rawPin: string, silent = false) => {
      const clean = rawPin.trim();
      if (!clean) {
        setLoading(false);
        return;
      }
      setLoading(true);
      if (!silent) setLoginError('');
      try {
        const data = await withTimeout(
          dataService.loginStudentHub(clean),
          10_000,
          'Kết nối đăng nhập quá thời gian (10 giây). Vui lòng kiểm tra mạng và thử lại.'
        );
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
        setActivePin(clean);
        setRestoreError('');
        setLoginError('');
        const savedMeta = saveStudentSessionSync({
          studentId: data.student.id,
          pin: clean,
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
            .fetchStudentPedagogySettings(clean, data.student.id)
            .catch(() => undefined);
        }
        void loadWeaknessProfile(clean, data.student.id);
        void loadUnifiedExtras(clean, data.student.id);
        void loadMilestoneProgress(clean, data.student.id);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Mã PIN không chính xác.';
        // TUYỆT ĐỐI KHÔNG gọi clearStudentSession() khi lỗi mạng / timeout!
        // Phiên Học sinh chỉ được xóa duy nhất khi người dùng bấm nút Đăng xuất.
        if (silent || Boolean(getSavedStudentSessionSync()?.pin)) {
          setRestoreError(msg);
        } else {
          setLoginError(msg);
        }
      } finally {
        setLoading(false);
      }
    },
    [loadWeaknessProfile, loadUnifiedExtras, loadMilestoneProgress]
  );

  useEffect(() => {
    return subscribeStudentSession((nextSess) => {
      setSavedSession(nextSess);
      if (!nextSess) {
        setHubData(null);
        setActivePin('');
        setPinInput('');
        setRestoreError('');
        return;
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
    if (saved?.pin) {
      setSavedSession(saved);
      setPinInput(saved.pin);
      setActivePin(saved.pin);
      void loginWithPin(saved.pin, true);
    } else {
      setLoading(false);
    }
  }, [loginWithPin]);

  // Chốt bảo hiểm timeout 10 giây: tự nhả vòng xoay loading nếu bất kỳ tác vụ nào treo bất thường
  useEffect(() => {
    if (!loading || hubData) return;
    const timer = window.setTimeout(() => {
      setLoading(false);
      const msg =
        'Kết nối tải Cổng Học sinh mất quá nhiều thời gian (>10 giây). Em hãy bấm Thử tải lại để tiếp tục nhé.';
      if (getSavedStudentSessionSync()?.pin) {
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
    if (activePin) {
      void loginWithPin(activePin, false);
    }
  };

  const dueVocabCount = useMemo(() => {
    if (!hubData) return 0;
    const nowMs = Date.now();
    return hubData.vocab_cards.filter(
      (c) => new Date(c.next_review_at).getTime() <= nowMs
    ).length;
  }, [hubData]);

  const publishedAssignments = useMemo(() => {
    if (!hubData) return [];
    return hubData.assignments.filter((a) => (a.status ?? 'published') === 'published');
  }, [hubData]);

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
        const scoreMeta = sub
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
      const targets = item.target_class_ids ?? [];
      const assigned = item.assigned_student_ids ?? [];
      if (targets.length === 0 && assigned.length === 0) {
        return Boolean(
          hubData?.student?.is_test_student || hubData?.student?.is_demo_account
        );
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
    ]
  );

  const pendingListeningRedos = useMemo(
    () => listeningRedos.filter((r) => r.task.workflow_status !== 'completed'),
    [listeningRedos]
  );

  const activeTracks: StudentTrackId[] = useMemo(() => {
    const raw = hubData?.student.active_tracks;
    return raw && raw.length > 0 ? raw : ['toeic'];
  }, [hubData?.student.active_tracks]);

  const hasToeicTrack = activeTracks.includes('toeic');
  const enrolledClasses = hubData?.classes ?? [];

  useEffect(() => {
    if (activeTracks.length <= 1 && trackFilter !== 'all') {
      setTrackFilter('all');
    }
  }, [activeTracks.length, trackFilter]);

  const availableTaskTracks = useMemo(() => {
    const set = new Set<AssignmentTrack>();
    for (const t of unifiedSummary.tasks) {
      set.add(t.track);
    }
    return Array.from(set);
  }, [unifiedSummary.tasks]);

  const todoTasksCount = unifiedSummary.todoCount;

  const filteredUnifiedTasks = useMemo(() => {
    return unifiedSummary.tasks.filter((t) => {
      if (trackFilter !== 'all' && t.track !== trackFilter) {
        return false;
      }
      if (assignFilter === 'todo') {
        return t.status === 'not_started' || t.status === 'needs_redo';
      }
      if (assignFilter === 'redo') {
        return t.status === 'needs_redo';
      }
      return t.status === 'completed' || t.status === 'submitted_pending';
    });
  }, [unifiedSummary.tasks, assignFilter, trackFilter]);

  const handleOpenUnifiedTask = useCallback(
    (task: UnifiedStudentTask) => {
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
        setActiveTab('speaking');
        return;
      }
      if (task.kind === 'speed_reading') {
        setActiveTab('speed-reading');
        return;
      }
      if (task.kind === 'reading') {
        const unreadNotifForBook = feedbackNotifications.find(
          (n) =>
            isReadingFeedbackModule(n.module_type) &&
            !n.seen_at &&
            n.container_id === (task.targetId ?? null)
        );
        setReadingFocusBookId(task.targetId ?? null);
        setReadingFocusSectionId(unreadNotifForBook?.section_key ?? null);
        if (unreadNotifForBook) {
          setReadingFocusFeedbackToken((t) => t + 1);
        }
        setActiveTab('reading');
      }
    },
    [onOpenExam, listeningRedos, errorRedos, feedbackNotifications]
  );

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
      dailySessionNonce,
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
      if (!s || !s.score_total) continue;
      correct += s.score_correct;
      total += s.score_total;
    }
    return total > 0 ? Math.round((correct / total) * 100) : null;
  }, [publishedAssignments]);

  const primaryGoalTargetLabel = useMemo(() => {
    if (!hubData) return 'TOEIC 600+';
    const stu = hubData.student;
    if (hasToeicTrack) {
      const target = stu.target_score > 0 ? stu.target_score : 600;
      return `TOEIC ${target}+`;
    }
    if (activeTracks.includes('ielts')) {
      const target = stu.track_targets?.ielts?.target_overall ?? 6.5;
      return `IELTS ${target > 0 ? target.toFixed(1) : '6.5'}`;
    }
    if (activeTracks.includes('thptqg')) {
      const target = stu.track_targets?.thptqg?.target_score ?? 8.5;
      return `THPT ${target > 0 ? target.toFixed(1) : '8.5'}/10`;
    }
    return stu.track_targets?.communication?.target_goal || 'Mục tiêu cá nhân';
  }, [hubData, hasToeicTrack, activeTracks]);

  const practiceRecentBars: LucianBentoMiniBar[] = useMemo(() => {
    const completedList = publishedAssignments
      .filter((a) => a.latest_submission && a.latest_submission.score_total > 0)
      .sort((a, b) =>
        (a.latest_submission?.submitted_at ?? '').localeCompare(
          b.latest_submission?.submitted_at ?? ''
        )
      )
      .slice(-6);

    return completedList.map((a, idx) => {
      const s = a.latest_submission!;
      const pct = Math.round((s.score_correct / s.score_total) * 100);
      const cleaned = cleanStudentTaskTitle(a.title, a.code);
      const isLatest = idx === completedList.length - 1;
      const twoLine = formatChartAxisTwoLine(
        cleaned.title,
        a.code,
        s.submitted_at,
        isLatest
      );
      const fullDate = s.submitted_at
        ? new Date(s.submitted_at).toLocaleDateString('vi-VN')
        : '';

      return {
        label: twoLine.label,
        subLabel: twoLine.subLabel,
        value: pct,
        max: 100,
        display: `${pct}%`,
        isLatest,
        tooltip: `${cleaned.title} · Đúng ${s.score_correct}/${s.score_total} câu (${pct}%)${fullDate ? ` · ${fullDate}` : ''}`,
      };
    });
  }, [publishedAssignments]);

  const speedWpmBars: LucianBentoMiniBar[] = useMemo(() => {
    return speedAttempts.slice(0, 6).map((att, idx, arr) => ({
      label: `Lượt ${idx + 1}`,
      subLabel: idx === arr.length - 1 ? 'Mới' : undefined,
      value: att.wpm_score ?? 150,
      max: 350,
      display: `${att.wpm_score ?? 0}`,
      isLatest: idx === arr.length - 1,
      tooltip: `Đọc nhanh · ${att.wpm_score ?? 0} WPM`,
    }));
  }, [speedAttempts]);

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
      type TimelineRow = LucianTimelineItem<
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
          moduleSubtitle = 'Đọc mở rộng';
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
            ? 'bg-violet-600 border-violet-600 text-white'
            : n.student_reaction === 'understood'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-white border-slate-200 text-slate-600',
          isNew: isUnread,
          isUnread,
          note: noteText,
          actionLabel: 'Mở xem lời phê',
          onAction: () => handleOpenFeedbackNotification(n),
          sortIso: n.sent_at,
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

        const row: TimelineRow = {
          id: `tl-exam-${a.id}`,
          categories: isRedo ? ['exam', 'redo'] : ['exam'],
          title: cleaned.title,
          subtitle: `Đúng ${sub.score_correct}/${sub.score_total} câu`,
          timestamp: new Date(sub.submitted_at).toLocaleDateString('vi-VN'),
          badge: isRedo ? 'Cần sửa lại' : sub.status === 'reviewed' ? 'GV đã duyệt' : 'Đã nộp',
          badgeClass: isRedo
            ? 'bg-rose-50 border-rose-200 text-rose-800'
            : 'bg-emerald-50 border-emerald-200 text-emerald-800',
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
                subtitle: `Đúng ${sub.score_correct}/${sub.score_total} câu`,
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
          sortIso: sub.submitted_at,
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
          sortIso: sub.updated_at,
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
          sortIso: sub.updated_at,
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
          sortIso: sub.updated_at,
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
        const sortIso = r.resolved_at ?? r.created_at;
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
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-indigo-50 border-indigo-200 text-indigo-800',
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
        return b.sortIso.localeCompare(a.sortIso);
      });

      autoCollapsed.sort((a, b) => b.sortIso.localeCompare(a.sortIso));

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
      feedbackNotifications,
      handleOpenFeedbackNotification,
      navigateIssueModule,
      hubData?.student.id,
      studentId,
      onOpenExam,
    ]);

  const primaryNavItems: readonly LucianPillTabItem<PrimaryNavTab>[] = useMemo(
    () => [
      {
        id: 'assignments',
        label: 'Hôm nay',
        icon: BookOpenCheck,
        badge: todoTasksCount > 0 ? todoTasksCount : null,
      },
      {
        id: 'vocab',
        label: 'Từ vựng',
        icon: Layers,
        badge: dueVocabCount > 0 ? dueVocabCount : null,
      },
      {
        id: 'skills',
        label: 'Luyện kỹ năng',
        icon: Sparkles,
      },
      {
        id: 'insights',
        label: 'Phân tích',
        icon: BarChart3,
      },
    ],
    [todoTasksCount, dueVocabCount]
  );

  const mobileNavItems: readonly LucianNotchedTabItem<PrimaryNavTab>[] = useMemo(
    () => [
      {
        id: 'assignments',
        label: 'Hôm nay',
        icon: BookOpenCheck,
        badge: todoTasksCount,
      },
      {
        id: 'vocab',
        label: 'Từ vựng',
        icon: Layers,
        badge: dueVocabCount,
      },
      {
        id: 'skills',
        label: 'Kỹ năng',
        icon: Sparkles,
      },
      {
        id: 'insights',
        label: 'Phân tích',
        icon: BarChart3,
      },
    ],
    [todoTasksCount, dueVocabCount]
  );

  const vocabSubTabItems: readonly LucianElasticTabItem<'srs' | 'arcade'>[] = useMemo(
    () => [
      {
        id: 'srs',
        label: 'Flashcard SRS',
        icon: Layers,
        badge: dueVocabCount > 0 ? dueVocabCount : null,
      },
      {
        id: 'arcade',
        label: 'Trò chơi Từ vựng',
        icon: Gamepad2,
      },
    ],
    [dueVocabCount]
  );

  const skillSubTabItems: readonly LucianElasticTabItem<
    'writing' | 'speaking' | 'reading' | 'speed-reading'
  >[] = useMemo(
    () => [
      {
        id: 'writing',
        label: 'Writing & Clinic',
        icon: PenTool,
        badge:
          writingTasks.filter((w) => w.submission?.workflow_status !== 'completed')
            .length +
            structureClinics.filter(
              (c) => c.submission?.workflow_status !== 'completed'
            ).length || null,
      },
      {
        id: 'speaking',
        label: 'Speaking',
        icon: Mic,
        badge:
          speakingTasks.filter((s) => s.submission?.workflow_status !== 'completed')
            .length || null,
      },
      {
        id: 'reading',
        label: 'Đọc mở rộng',
        icon: BookOpen,
      },
      {
        id: 'speed-reading',
        label: 'Đọc nhanh',
        icon: Zap,
      },
    ],
    [writingTasks, structureClinics, speakingTasks]
  );

  const cardFilterTabs: readonly LucianElasticTabItem<AssignmentFilter>[] = useMemo(
    () => [
      {
        id: 'todo',
        label: 'Cần làm',
        badge: unifiedSummary.todoCount,
      },
      {
        id: 'redo',
        label: 'Cần sửa lại',
        badge: unifiedSummary.redoCount,
      },
      {
        id: 'completed',
        label: 'Đã xong',
        badge: unifiedSummary.completedCount,
      },
    ],
    [unifiedSummary.todoCount, unifiedSummary.redoCount, unifiedSummary.completedCount]
  );

  const trackFilterTabs: readonly LucianElasticTabItem<AssignmentTrack | 'all'>[] = useMemo(
    () => [
      { id: 'all', label: 'Tất cả mục tiêu' },
      ...availableTaskTracks.map((tr) => ({
        id: tr,
        label: TRACK_META[tr].shortLabel,
      })),
    ],
    [availableTaskTracks]
  );

  // Loading state on initial restore
  if (loading && !hubData) {
    return (
      <div className="min-h-screen bg-[var(--ux-page)] flex items-center justify-center p-6 text-sm text-[var(--ux-muted)]">
        Đang mở Cổng tự học Học sinh...
      </div>
    );
  }

  // PIN Login Screen (when not logged in)
  if (!hubData) {
    return (
      <div className="min-h-screen bg-[var(--ux-page)] flex flex-col justify-between p-4 sm:p-6">
        <div className="max-w-md w-full mx-auto mt-10 sm:mt-16 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <div className="text-base font-extrabold text-slate-900">
                  Cổng Tự Học Học Sinh
                </div>
                <div className="text-xs text-slate-500">
                  Làm bài tập • Flashcard SRS • Trò chơi Từ vựng
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onGoToTeacherPortal}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900"
            >
              Cổng Giáo viên →
            </button>
          </div>

          <form
            onSubmit={handleLoginSubmit}
            className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4"
          >
            {savedSession?.pin && restoreError ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
                <div className="text-xs font-bold text-amber-950">
                  Phiên đăng nhập của em ({savedSession.name || 'Học sinh'}) vẫn được giữ an toàn
                </div>
                <p className="text-xs text-amber-900 leading-relaxed">{restoreError}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void loginWithPin(savedSession.pin, true)}
                    className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                  >
                    Thử tải lại dữ liệu
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="px-3 py-2 rounded-lg bg-white border border-amber-300 text-amber-950 text-xs font-semibold"
                  >
                    Đăng xuất tài khoản khác
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <h1 className="text-lg font-bold text-slate-900">
                    Đăng nhập bằng Mã PIN
                  </h1>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Chỉ cần nhập mã PIN 4 số do giáo viên cấp 1 lần — trình duyệt sẽ tự lưu để lần sau vào thẳng không cần gõ lại.
                  </p>
                </div>

                {loginError ? (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 space-y-1.5">
                    <div>{loginError}</div>
                  </div>
                ) : null}

                <div>
                  <label
                    htmlFor="student-hub-pin"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Mã PIN học sinh
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="student-hub-pin"
                      name="pin"
                      type="password"
                      inputMode="numeric"
                      autoComplete="current-password"
                      enterKeyHint="done"
                      maxLength={8}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      placeholder="••••"
                      autoFocus
                      required
                      className="w-full pl-10 pr-4 py-3 text-lg tracking-[0.35em] font-extrabold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  {!dataService.isLiveSupabase() ? (
                    <div className="mt-2 space-y-2">
                      {isForceDemoEnabled() && isSupabaseConfigured() ? (
                        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-amber-900">
                            Trình duyệt đang giữ Chế độ Demo cũ nên chưa đăng nhập tài khoản thật.
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              clearForceDemoMode();
                              setLoginError('');
                              window.location.reload();
                            }}
                            className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"
                          >
                            Chuyển về Supabase Live
                          </button>
                        </div>
                      ) : null}
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-slate-500">
                          Mã PIN Demo (Minh Khôi): <b>4601</b>
                        </span>
                        <button
                          type="button"
                          onClick={() => setPinInput('4601')}
                          className="text-[11px] font-bold text-indigo-600 hover:underline"
                        >
                          Điền nhanh 4601
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>

                <button
                  type="submit"
                  disabled={loading || !pinInput.trim()}
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-sm font-bold text-white inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>{loading ? 'Đang đăng nhập...' : 'Vào Cổng Học sinh'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </>
            )}
          </form>
        </div>

        <div className="text-center text-xs text-slate-400 py-4">
          TOEIC 1-1 CBT Coach • Không gian tự học cá nhân hóa
        </div>
      </div>
    );
  }

  const primaryNavTab: PrimaryNavTab =
    activeTab === 'srs' || activeTab === 'arcade'
      ? 'vocab'
      : activeTab === 'writing' ||
          activeTab === 'speaking' ||
          activeTab === 'reading' ||
          activeTab === 'speed-reading'
        ? 'skills'
        : activeTab === 'insights'
          ? 'insights'
          : 'assignments';

  const isFocusedRoom = Boolean(activeSelfPractice);

  const handlePrimaryTabChange = (next: PrimaryNavTab) => {
    if (next === 'assignments') {
      setActiveTab('assignments');
      return;
    }
    if (next === 'vocab') {
      if (activeTab !== 'srs' && activeTab !== 'arcade') {
        setActiveTab('srs');
      }
      return;
    }
    if (next === 'skills') {
      if (
        activeTab !== 'writing' &&
        activeTab !== 'speaking' &&
        activeTab !== 'reading' &&
        activeTab !== 'speed-reading'
      ) {
        setActiveTab('writing');
      }
      return;
    }
    setActiveSelfPractice(null);
    setActiveTab('insights');
  };

  const accountMenuItems: LucianAccountMenuItem[] = [
    {
      id: 'refresh',
      label: 'Làm mới dữ liệu',
      subtitle: 'Đồng bộ bài mới & kết quả chấm',
      icon: RefreshCw,
      onClick: handleRefreshHub,
    },
    {
      id: 'assignments',
      label: 'Bài tập cần làm',
      subtitle: `${todoTasksCount} nhiệm vụ đang chờ`,
      icon: BookOpenCheck,
      onClick: () => setActiveTab('assignments'),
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
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${meta.badgeClass}`}
            >
              {meta.label}
            </span>
          );
        })}
        {hasToeicTrack && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 tabular-nums">
            <Target className="w-3 h-3 text-emerald-600" />
            {currentTotalScore > 0
              ? `TOEIC ${currentTotalScore}/${hubData.student.target_score}`
              : `Đích TOEIC ${hubData.student.target_score}`}
          </span>
        )}
        {activeTracks.includes('ielts') && hubData.student.track_targets?.ielts && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-800 tabular-nums">
            <Target className="w-3 h-3 text-rose-600" />
            IELTS {hubData.student.track_targets.ielts.current_overall ?? '—'} →{' '}
            {hubData.student.track_targets.ielts.target_overall ?? '—'}
          </span>
        )}
        {activeTracks.includes('thptqg') && hubData.student.track_targets?.thptqg && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 tabular-nums">
            <Target className="w-3 h-3 text-emerald-600" />
            THPT QG {hubData.student.track_targets.thptqg.current_score ?? '—'} →{' '}
            {hubData.student.track_targets.thptqg.target_score ?? '—'}/10
          </span>
        )}
        {activeTracks.includes('communication') &&
          hubData.student.track_targets?.communication && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-900">
              <Target className="w-3 h-3 text-amber-600" />
              {hubData.student.track_targets.communication.current_level} →{' '}
              {hubData.student.track_targets.communication.target_goal}
            </span>
          )}
      </div>
      <div className="pt-1 border-t border-[var(--ux-border)]">
        <StudentFontScaleControl compact />
      </div>
    </div>
  );

  return (
    <div className="student-portal-root min-h-screen bg-[var(--ux-page)] text-[var(--ux-ink)] flex flex-col">
      {/* Mobile Header (< md, #412 LucianMobileHeader) */}
      <LucianMobileHeader
        title={hubData.student.name}
        subtitle={`Ôn ${dueVocabCount} từ · Cần làm ${todoTasksCount} bài`}
        headerActionsSlot={
          <div className="flex items-center gap-1.5">
            <StudentFeedbackBell
              notifications={feedbackNotifications}
              toastNotification={liveFeedbackToast}
              onDismissToast={() => setLiveFeedbackToast(null)}
              onOpenNotification={handleOpenFeedbackNotification}
              compact
            />
            <button
              type="button"
              onClick={handleRefreshHub}
              disabled={loading}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-[var(--ux-line-2)] text-[var(--ux-ink)] hover:bg-[var(--ux-surface-2)]"
              aria-label="Làm mới dữ liệu"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        }
        topSlot={accountHeaderSlot}
        items={accountMenuItems.map((it): LucianMobileHeaderItem => ({
          id: it.id,
          label: it.label,
          subtitle: it.subtitle,
          icon: it.icon,
          tone: it.tone,
          onClick: it.onClick,
        }))}
      />

      {/* Single-Row 64px Glass Desktop Student Topbar (>= md) */}
      <header className="hidden md:block sticky top-0 z-30 h-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[var(--ux-surface)]/90 backdrop-blur-md border-b border-[var(--ux-line)]"
        />
        <div
          className={`relative z-10 mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 ${
            activeTab === 'reading'
              ? 'max-w-[1440px] lg:px-8'
              : activeTab === 'writing' || activeSelfPractice
                ? 'max-w-[1380px] lg:px-10'
                : 'max-w-6xl'
          }`}
        >
          {/* Left: Compact Studio Brand (No duplicate student avatar or redundant badges) */}
          <button
            type="button"
            onClick={() => setActiveTab('assignments')}
            className="flex items-center gap-2.5 shrink-0 text-left focus:outline-none group"
          >
            <div className="w-9 h-9 rounded-xl bg-[#16151B] text-white flex items-center justify-center shadow-2xs group-hover:scale-105 transition-transform">
              <GraduationCap className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="hidden lg:block leading-tight">
              <div className="text-sm font-extrabold tracking-tight text-[var(--ux-ink)]">
                Coach Studio
              </div>
              <div className="text-[11px] font-medium text-[var(--ux-ink-2)]">
                Không gian Tự học
              </div>
            </div>
          </button>

          {/* Center: Single-row 4-Tab Pill Switcher */}
          {!isFocusedRoom ? (
            <div className="flex items-center justify-center min-w-0">
              <LucianSlidingPillTabs
                size="sm"
                items={primaryNavItems}
                value={primaryNavTab}
                onChange={handlePrimaryTabChange}
              />
            </div>
          ) : (
            <div />
          )}

          {/* Right: Feedback Bell + A-/A+ Font Stepper + Subtle Refresh + Single Account Menu */}
          <div className="flex items-center gap-2 shrink-0">
            <StudentFeedbackBell
              notifications={feedbackNotifications}
              toastNotification={liveFeedbackToast}
              onDismissToast={() => setLiveFeedbackToast(null)}
              onOpenNotification={handleOpenFeedbackNotification}
            />

            <StudentFontScaleControl stepperOnly />

            <button
              type="button"
              onClick={handleRefreshHub}
              disabled={loading}
              className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-[var(--ux-ink-2)] hover:text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] border border-[var(--ux-line)] bg-[var(--ux-surface)] transition-colors"
              title="Làm mới dữ liệu"
              aria-label="Làm mới dữ liệu"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <LucianAccountMenu
              name={hubData.student.name}
              subtitle={
                enrolledClasses.map((c) => c.name).join(', ') || 'Cổng tự học 1-1'
              }
              online={true}
              headerSlot={accountHeaderSlot}
              items={accountMenuItems}
              compactTrigger
            />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex-1 w-full mx-auto space-y-6 ${
          isFocusedRoom ? 'pb-8' : 'pb-24 md:pb-10'
        } ${
          activeTab === 'writing'
            ? 'max-w-[1380px] px-0 pt-0'
            : activeTab === 'reading'
              ? 'max-w-[1440px] px-4 sm:px-6 pt-6'
              : activeErrorRedo
                ? 'max-w-[1400px] px-4 sm:px-6 pt-7'
                : activeSelfPractice || activeListeningRedo
                  ? 'max-w-[1360px] px-4 sm:px-6 pt-7'
                  : 'max-w-6xl px-4 sm:px-6 pt-7'
        }`}
      >

        {activeErrorRedo ? (
          <StudentErrorBoundary key="error-redo" scope="Làm lại câu yếu chọn lọc" compact>
            <Suspense
              fallback={
                <div className="lucian-card p-10 text-center text-sm text-[var(--ux-muted)]">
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
                <div className="lucian-card p-10 text-center text-sm text-[var(--ux-muted)]">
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
          ) : loadingWeakness && !weaknessProfile ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              Đang phân tích dữ liệu điểm yếu &amp; đề xuất lộ trình riêng cho em...
            </div>
          ) : (
            <div className="space-y-5">
              {(hubData.student.active_tracks ?? ['toeic']).length > 1 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-extrabold text-slate-600 px-1">
                    Lọc phân tích theo hệ học:
                  </span>
                  <button
                    type="button"
                    onClick={() => setInsightsTrackFilter('all')}
                    className={`px-3 py-1 rounded-full text-xs font-bold border ${
                      insightsTrackFilter === 'all'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    Tất cả hệ học
                  </button>
                  {(hubData.student.active_tracks ?? ['toeic']).map((tr) => (
                    <button
                      key={tr}
                      type="button"
                      onClick={() => setInsightsTrackFilter(tr)}
                      className={`px-3 py-1 rounded-full text-xs font-bold border ${
                        insightsTrackFilter === tr
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {TRACK_META[tr]?.label ?? tr.toUpperCase()}
                    </button>
                  ))}
                </div>
              ) : null}

              {/* Khối 1: Bản đồ kỹ năng của Em */}
              {(() => {
                const testedParts = partHealthScores.filter((p) => p.level !== 'no_data');
                const strongParts = testedParts.filter((p) => p.effectiveAccuracy >= 75);
                const weakParts = testedParts.filter(
                  (p) => p.effectiveAccuracy < 70 || p.luckyGuessCount >= 2
                );

                if (
                  testedParts.length === 0 &&
                  filteredOwnErrorItems.length === 0
                ) {
                  return (
                    <div className="bg-white border border-indigo-200 rounded-2xl p-8 text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                        <Sparkles className="w-6 h-6" />
                      </div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        Chưa có dữ liệu chẩn đoán điểm yếu
                      </h2>
                      <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                        Hãy hoàn thành bài chẩn đoán đầu tiên để hệ thống phân tích điểm yếu và gợi ý lộ trình luyện tập riêng cho em.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('assignments')}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold"
                      >
                        <span>Xem Bài tập được giao</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  );
                }

                return (
                  <>
                    {hasToeicTrack ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="bg-white border border-emerald-200 rounded-2xl p-5 space-y-3">
                          <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-900">
                            <TrendingUp className="w-4 h-4 text-emerald-600" />
                            <span>Điểm mạnh đang giữ phong độ</span>
                          </div>
                          {strongParts.length === 0 ? (
                            <p className="text-xs text-slate-500">
                              Cố gắng lên! Khi em đạt từ 75% trở lên ở một Part, Part đó sẽ sáng xanh ở đây.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {strongParts.map((p) => (
                                <span
                                  key={p.part}
                                  className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900 tabular-nums"
                                >
                                  Part {p.part} · {p.effectiveAccuracy}% chính xác
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="bg-white border border-amber-200 rounded-2xl p-5 space-y-3">
                          <div className="flex items-center gap-2 text-sm font-extrabold text-amber-950">
                            <Flame className="w-4 h-4 text-rose-600" />
                            <span>Phần cần ưu tiên cải thiện</span>
                          </div>
                          {weakParts.length === 0 ? (
                            <p className="text-xs text-emerald-700 font-semibold">
                              Tuyệt vời! Hiện không có Part nào dưới ngưỡng 70%.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {weakParts.map((p) => (
                                <span
                                  key={p.part}
                                  className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-900 tabular-nums"
                                >
                                  Part {p.part} · {p.effectiveAccuracy}% ({p.activeErrorCount} câu yếu)
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="bg-white border border-indigo-200 rounded-2xl p-5 space-y-3">
                        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                          <Target className="w-4 h-4 text-indigo-600" />
                          <span>Lộ trình &amp; Mục tiêu cá nhân của Em</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                          {activeTracks.includes('ielts') && (
                            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1">
                              <div className="font-bold text-rose-900">IELTS Academic / General</div>
                              <div className="text-rose-800">
                                Hiện tại: <b>{hubData.student.track_targets?.ielts?.current_overall ?? '—'}</b> → Mục tiêu:{' '}
                                <b>{hubData.student.track_targets?.ielts?.target_overall ?? '—'}</b>
                              </div>
                            </div>
                          )}
                          {activeTracks.includes('thptqg') && (
                            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
                              <div className="font-bold text-emerald-900">Tiếng Anh THPT Quốc gia</div>
                              <div className="text-emerald-800">
                                Hiện tại: <b>{hubData.student.track_targets?.thptqg?.current_score ?? '—'}</b> → Mục tiêu:{' '}
                                <b>{hubData.student.track_targets?.thptqg?.target_score ?? '—'}/10</b>
                              </div>
                            </div>
                          )}
                          {activeTracks.includes('communication') && (
                            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1">
                              <div className="font-bold text-amber-950">Giao tiếp &amp; Phản xạ</div>
                              <div className="text-amber-900">
                                {hubData.student.track_targets?.communication?.current_level ?? 'Cơ bản'} →{' '}
                                <b>{hubData.student.track_targets?.communication?.target_goal ?? 'Giao tiếp tự tin'}</b>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Khối 1: Lộ trình 0% -> 100% đầy đủ + Bản đồ kỹ năng */}
                    {progressResult ? (
                      <Suspense fallback={<WorkspacePanelSkeleton title="Đang tải Lộ trình 0% -> 100%..." />}>
                        <MilestoneRoadmapCard
                          result={progressResult}
                          viewerRole="student"
                          completedTasksCount={unifiedSummary.completedCount}
                          onNavigateAction={(target) => {
                            if (
                              target === 'srs' ||
                              target === 'arcade' ||
                              target === 'insights' ||
                              target === 'reading'
                            ) {
                              setActiveTab(target);
                            }
                          }}
                        />
                      </Suspense>
                    ) : null}

                    {/* Khối 2: Các câu & dạng bài em cần luyện thêm */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                      <div>
                        <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                          <Flame className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                          <span>Các câu &amp; dạng bài em cần luyện thêm</span>
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Hệ thống tự gom theo từng Part &amp; dạng bài từ các câu sai hoặc đánh dấu khoanh đại. Làm đúng {masteryThreshold} lần liên tiếp, câu yếu sẽ tự động được xoá khỏi danh sách này.
                        </p>
                      </div>

                      {rankedWeaknesses.length === 0 ? (
                        <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
                          <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                          <div className="text-sm font-extrabold text-emerald-950">
                            Chúc mừng! Em đã chinh phục hết các câu yếu hiện có!
                          </div>
                          <p className="text-xs text-emerald-800">
                            Hãy tiếp tục ôn Flashcard SRS ({dueVocabCount} từ đến hạn) hoặc chơi game từ vựng để tăng tốc độ phản xạ nhé.
                          </p>
                          <div className="flex flex-wrap justify-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setActiveTab('srs')}
                              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                            >
                              Ôn Flashcard SRS ({dueVocabCount} từ)
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveTab('arcade')}
                              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                            >
                              Chơi Game Từ vựng
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3.5">
                          {rankedWeaknesses.map((w, idx) => {
                            const isVocabWeakness =
                              w.tag === 'p56_vocab_context' ||
                              w.tag === 'p56_collocation_phrasal' ||
                              w.tag === 'p1_key_vocab' ||
                              w.tag === 'p2_key_vocab_phrasal';
                            const matchingPendingAsg =
                              weaknessProfile?.pending_assignments.find((a) =>
                                a.parts.includes(w.part)
                              ) ?? null;
                            const groupErrorItems = filteredOwnErrorItems.filter((it) =>
                              w.errorBankIds.includes(it.id)
                            );
                            const minConsec =
                              groupErrorItems.length > 0
                                ? Math.min(
                                    ...groupErrorItems.map(
                                      (it) => it.consecutive_correct_count ?? 0
                                    )
                                  )
                                : 0;
                            const groupProg = formatErrorMasteryProgress(
                              minConsec,
                              masteryThreshold
                            );

                            return (
                              <div
                                key={w.key}
                                className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    {w.isRelapsed ? (
                                      <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white border border-rose-700 text-xs font-extrabold">
                                        Tái phát · Vá ngay (#{idx + 1})
                                      </span>
                                    ) : (
                                      <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-300 text-xs font-extrabold">
                                        Ưu tiên #{idx + 1} · Part {w.part}
                                      </span>
                                    )}
                                    <span className="text-sm sm:text-base font-extrabold text-slate-900">
                                      Part {w.part} · {w.prescription.weaknessTitle} ({w.activeErrorCount} câu)
                                    </span>
                                  </div>
                                  <span className="px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-xs font-bold text-slate-700 tabular-nums">
                                    {groupProg.label}
                                  </span>
                                </div>

                                <div className="space-y-1.5 text-xs sm:text-sm bg-white p-3.5 rounded-xl border border-slate-200/80">
                                  <p className="text-emerald-900">
                                    <b>Mẹo làm nhanh:</b> {w.prescription.studentQuickTip}
                                  </p>
                                  <p className="text-slate-700">
                                    <b>Dạng bài khuyên làm thêm:</b>{' '}
                                    {w.prescription.recommendedDrillType}
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                  {groupErrorItems.length > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setActiveSelfPractice({
                                          title: w.prescription.weaknessTitle,
                                          subtitle: w.prescription.studentQuickTip,
                                          items: groupErrorItems,
                                        })
                                      }
                                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-extrabold shadow-2xs"
                                    >
                                      <PlayCircle className="w-4 h-4" />
                                      <span>
                                        Luyện ngay dạng này → ({groupErrorItems.length} câu)
                                      </span>
                                    </button>
                                  ) : null}

                                  {isVocabWeakness ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => setActiveTab('srs')}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                                      >
                                        <Layers className="w-3.5 h-3.5" />
                                        <span>Ôn Flashcard SRS ({dueVocabCount} từ)</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setActiveTab('arcade')}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                                      >
                                        <Gamepad2 className="w-3.5 h-3.5" />
                                        <span>Chơi Thiên thạch / Ghép thẻ</span>
                                      </button>
                                    </>
                                  ) : null}

                                  {matchingPendingAsg ? (
                                    <button
                                      type="button"
                                      onClick={() => onOpenExam(matchingPendingAsg.code)}
                                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-bold"
                                    >
                                      <span>
                                        Làm bài tập GV đã giao ({matchingPendingAsg.code}) →
                                      </span>
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          )}
          </StudentErrorBoundary>
        ) : activeTab === 'assignments' ? (
          <StudentErrorBoundary key="assignments" scope="Danh sách bài tập" compact>
            <div className="space-y-4">
              {/* Compact Warm Greeting Header (Single Merged Class/Track Pill) */}
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#16151B]">
                    {getTimeOfDayGreeting(new Date().getHours())},{' '}
                    {getStudentFirstName(hubData.student.name)}
                  </h1>
                  {(() => {
                    const cls = enrolledClasses[0];
                    if (cls) {
                      const opt = getClassColorOption(cls.color);
                      const cleanClsName = cls.name.trim();
                      const displayLabel = /^lớp\s/i.test(cleanClsName)
                        ? cleanClsName
                        : `Lớp ${cleanClsName}`;
                      return (
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${opt.pillClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`} />
                          {displayLabel}
                        </span>
                      );
                    }
                    return activeTracks.slice(0, 1).map((tr) => {
                      const tMeta = TRACK_META[tr];
                      return (
                        <span
                          key={`greet-${tr}`}
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${tMeta.badgeClass}`}
                        >
                          {tMeta.shortLabel}
                        </span>
                      );
                    });
                  })()}
                </div>
                <p className="text-xs sm:text-sm text-[var(--ux-ink-2)]">
                  <span>{formatVietnameseWeekdayDate(new Date())} · </span>
                  {todoTasksCount > 0 ? (
                    <span>
                      Em có{' '}
                      <strong className="text-[#16151B] font-extrabold">
                        {todoTasksCount} nhiệm vụ
                      </strong>{' '}
                      cần hoàn thành hôm nay
                      {unifiedSummary.redoCount > 0
                        ? ` (${unifiedSummary.redoCount} bài thầy/cô nhắc sửa lại).`
                        : '.'}
                    </span>
                  ) : (
                    <span>
                      Mọi bài tập đã hoàn tất — sẵn sàng bứt phá điểm số!
                    </span>
                  )}
                </p>
              </div>

              {/* Hero Card: Phiên học 15 phút Hôm nay (Chống ngộp #1) */}
              <DailyGuidedSessionHeroCard
                plan={dailySessionPlan}
                onStartSession={() => {
                  setDailyGuidedMode('run');
                  setDailyGuidedOpen(true);
                }}
                onViewTodaySummary={() => {
                  setDailyGuidedMode('summary');
                  setDailyGuidedOpen(true);
                }}
              />

              {/* Thanh Lộ trình Thu gọn Thông minh (CompactJourneyBar) */}
              <CompactJourneyBar
                progressResult={progressResult}
                goalTargetLabel={primaryGoalTargetLabel}
                completedTasksCount={unifiedSummary.completedCount}
                totalTasksCount={unifiedSummary.totalCount}
                cumulativeAccuracyPct={cumulativeAccuracyPct}
                onNavigateAction={(target) => {
                  if (
                    target === 'srs' ||
                    target === 'arcade' ||
                    target === 'insights' ||
                    target === 'reading'
                  ) {
                    if (target === 'reading') {
                      setReadingFocusSectionId(null);
                    }
                    setActiveTab(target);
                  }
                }}
              />

              {/* Announcement Pill for Pending 2-Step Listening Redos */}
              {pendingListeningRedos.length > 0 ? (
                <div className="max-w-xl">
                  <LucianAnnouncementPill
                    items={pendingListeningRedos.map(
                      (lr): LucianAnnouncementItem => {
                        const done = lr.submission?.completed_count ?? 0;
                        const total =
                          lr.submission?.total_count || lr.task.items.length;
                        return {
                          id: `lr-pill-${lr.task.id}`,
                          tag: 'Làm lại Listening',
                          text: `${lr.task.title} (${done}/${total} câu · 2 bước)`,
                          actionLabel: 'Làm ngay',
                          tone: 'warn',
                          onAction: () => setActiveListeningRedo(lr),
                        };
                      }
                    )}
                  />
                </div>
              ) : null}

              {/* 2-Column Asymmetric Focus Cockpit */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Column (8/12): Focused Task Feed + 2 Daily Reflex Cards */}
                <div className="lg:col-span-8 space-y-5 min-w-0">
                  {/* Top Filter Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <LucianElasticTabs
                        items={cardFilterTabs}
                        value={assignFilter}
                        onChange={(id) => setAssignFilter(id)}
                      />

                      {activeTracks.length > 1 && (
                        <LucianElasticTabs
                          size="sm"
                          items={trackFilterTabs}
                          value={trackFilter}
                          onChange={(tr) => setTrackFilter(tr)}
                        />
                      )}
                    </div>
                  </div>

                  {/* Single-Occurrence Task Feed */}
                  {filteredUnifiedTasks.length === 0 ? (
                    <div className="bg-white rounded-[22px] p-10 text-center space-y-2.5 shadow-[0_2px_10px_-3px_rgba(22,21,27,0.06)] ring-1 ring-[var(--ux-line)]">
                      <CheckCircle2 className="w-8 h-8 text-[var(--ux-mint)] mx-auto" />
                      <div className="text-base font-bold text-[#16151B]">
                        {assignFilter === 'todo'
                          ? 'Tuyệt vời! Em đã hoàn thành hết các bài tập cần làm.'
                          : assignFilter === 'redo'
                            ? 'Không có bài tập nào cần sửa lại.'
                            : 'Chưa có bài tập nào đã hoàn thành.'}
                      </div>
                      <p className="text-xs sm:text-sm text-[var(--ux-ink-2)]">
                        Em có thể rèn thêm từ vựng SRS hoặc luyện kỹ năng ở 2 thẻ phản xạ ngay bên dưới nhé!
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {assignFilter === 'todo' && filteredUnifiedTasks.length > 0 ? (() => {
                        const totalEstimatedMinutes = filteredUnifiedTasks.reduce(
                          (acc, t) =>
                            acc + (t.estimatedMinutes ?? t.timeLimitMinutes ?? 10),
                          0
                        );
                        return (
                          <div
                            data-testid="today-duration-summary"
                            className="rounded-xl bg-slate-50 border border-slate-200/90 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="inline-flex items-center gap-1.5 flex-wrap">
                              <Target className="w-4 h-4 text-violet-600 shrink-0" aria-hidden="true" />
                              <span>
                                Hôm nay em có{' '}
                                <strong className="text-slate-900 font-extrabold">
                                  {filteredUnifiedTasks.length} nhiệm vụ
                                </strong>{' '}
                                · Tổng thời gian khoảng{' '}
                                <strong className="text-violet-700 font-extrabold">
                                  {totalEstimatedMinutes} phút
                                </strong>
                              </span>
                            </span>
                            <span className="text-[11px] font-bold text-slate-500">
                              Sắp xếp theo thứ tự luyện từ cơ bản → kiểm tra chốt buổi
                            </span>
                          </div>
                        );
                      })() : null}

                      {filteredUnifiedTasks.map((task, idx) => {
                        const examItem =
                          task.kind === 'exam' && task.targetId
                            ? examById.get(task.targetId)
                            : undefined;
                        const hasDraft = Boolean(
                          task.examCode && hasBrowserDraftForCode(task.examCode)
                        );
                        const statusMeta = PROGRESS_STATUS_META[task.status];
                        const examMeta = examItem
                          ? STUDENT_ASSIGNMENT_TYPE_META[examItem.type]
                          : null;
                        const kindMeta = examMeta
                          ? {
                              label: examMeta.fullLabel,
                              badgeClass: examMeta.badgeClass,
                              icon: EXAM_TYPE_ICON_MAP[examMeta.iconName],
                            }
                          : COCKPIT_KIND_META[task.kind] ?? {
                              label: TASK_KIND_BADGE_META[task.kind].label,
                              badgeClass: TASK_KIND_BADGE_META[task.kind].badgeClass,
                              icon: FileText,
                            };
                        const KindIcon = kindMeta.icon;
                        const dueBadge = task.dueAt
                          ? formatSmartDueBadge(task.dueAt, task.isOverdue)
                          : null;

                        const isPriorityFirst =
                          assignFilter === 'todo' &&
                          (idx === 0 || task.status === 'needs_redo');

                        if (task.kind === 'reading' && task.readingProgress) {
                          const rp = task.readingProgress;
                          const isBookRedo = task.status === 'needs_redo';
                          const isBookDone = task.status === 'completed';
                          const hasUnreadBookFeedback = feedbackNotifications.some(
                            (n) =>
                              isReadingFeedbackModule(n.module_type) &&
                              !n.seen_at &&
                              n.container_id === rp.bookId
                          );
                          const bookCardTone = isBookRedo
                            ? 'bg-gradient-to-br from-rose-50/60 via-white to-white ring-2 ring-rose-300 hover:ring-rose-400'
                            : isBookDone
                              ? 'bg-gradient-to-br from-emerald-50/50 via-white to-white ring-1 ring-emerald-200 hover:ring-emerald-300'
                              : isPriorityFirst
                                ? 'bg-gradient-to-br from-indigo-50/75 via-white to-violet-50/30 ring-2 ring-violet-300 hover:ring-violet-400'
                                : 'bg-gradient-to-br from-indigo-50/55 via-white to-white ring-1 ring-[var(--ux-line)] hover:ring-indigo-300';

                          return (
                            <div
                              key={task.id}
                              data-testid={`student-task-card-${idx}`}
                              className={`group rounded-[22px] p-4 sm:p-5 shadow-[0_2px_12px_-3px_rgba(22,21,27,0.08)] transition-all duration-200 hover:-translate-y-0.5 space-y-3.5 ${bookCardTone}`}
                            >
                              <div className="flex items-start gap-3.5 sm:gap-5">
                                {/* Left: Tactile 2:3 Book Cover */}
                                <ReadingBookCover
                                  title={task.title}
                                  coverUrl={rp.coverUrl}
                                  level={rp.level}
                                  size="card"
                                  completedBadge={isBookDone}
                                  onClick={() => handleOpenUnifiedTask(task)}
                                />

                                {/* Right: Editorial Meta, Next Step & Progress */}
                                <div className="min-w-0 flex-1 flex flex-col justify-between gap-2.5">
                                  {/* Meta Badges Row */}
                                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                    {isPriorityFirst && idx === 0 && !isBookRedo ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-600 text-white text-[11px] font-extrabold shadow-2xs">
                                        <Sparkles className="w-3 h-3" aria-hidden="true" />
                                        <span>Ưu tiên làm trước</span>
                                      </span>
                                    ) : null}

                                    <span
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-bold ${kindMeta.badgeClass}`}
                                    >
                                      {KindIcon ? (
                                        <KindIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                      ) : null}
                                      <span>{kindMeta.label}</span>
                                    </span>

                                    {rp.level ? (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200/80 text-[11px] font-bold text-indigo-700">
                                        {rp.level}
                                      </span>
                                    ) : null}

                                    {hasUnreadBookFeedback ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-600 text-white text-[11px] font-extrabold shadow-2xs animate-pulse">
                                        💬 Nhận xét mới
                                      </span>
                                    ) : null}

                                    {isBookRedo || isBookDone ? (
                                      <span
                                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-bold tabular-nums ${statusMeta.badgeClass}`}
                                      >
                                        {isBookDone ? (
                                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                        ) : null}
                                        <span>
                                          {statusMeta.shortLabel}
                                          {task.scoreLabel ? ` · ${task.scoreLabel}` : ''}
                                        </span>
                                      </span>
                                    ) : null}
                                  </div>

                                  {/* Clickable Book Title & Next Chapter Cue */}
                                  <div className="space-y-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenUnifiedTask(task)}
                                      className="text-left group/title focus-visible:outline-none focus-visible:underline block"
                                    >
                                      <h3 className="text-[17px] sm:text-[20px] font-extrabold text-[#16151B] leading-snug group-hover/title:text-indigo-700 transition-colors">
                                        {task.title}
                                      </h3>
                                    </button>

                                    <div
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs sm:text-sm font-semibold max-w-full ${
                                        isBookRedo
                                          ? 'bg-rose-50/90 border-rose-200 text-rose-800'
                                          : isBookDone
                                            ? 'bg-emerald-50/80 border-emerald-200 text-emerald-800'
                                            : 'bg-indigo-50/75 border-indigo-100 text-indigo-900/85'
                                      }`}
                                    >
                                      <BookOpen className="w-3.5 h-3.5 shrink-0 opacity-80" aria-hidden="true" />
                                      <span className="truncate">{task.subtitle}</span>
                                    </div>
                                  </div>

                                  {/* Progress Bar + WPM + CTA */}
                                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1">
                                    <div className="flex-1 min-w-0 space-y-1.5">
                                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <span className="font-bold text-slate-700 tabular-nums">
                                          Đã xong {rp.completed}/{rp.total} mục
                                        </span>
                                        <div className="flex items-center gap-2">
                                          {(rp.avgWpm ?? 0) > 0 ? (
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-extrabold text-indigo-700 tabular-nums">
                                              <Gauge className="w-3 h-3" aria-hidden="true" />
                                              <span>{rp.avgWpm} WPM</span>
                                            </span>
                                          ) : null}
                                          <span
                                            className={`font-extrabold tabular-nums ${
                                              isBookDone ? 'text-emerald-700' : 'text-indigo-700'
                                            }`}
                                          >
                                            {rp.pct}%
                                          </span>
                                        </div>
                                      </div>
                                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                                        <div
                                          style={{ width: `${rp.pct}%` }}
                                          className={`h-full rounded-full transition-all duration-500 ${
                                            isBookDone
                                              ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                                              : 'bg-gradient-to-r from-indigo-500 to-violet-500'
                                          }`}
                                        />
                                      </div>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => handleOpenUnifiedTask(task)}
                                      className={`inline-flex items-center justify-center gap-2 px-4 sm:px-5 h-10 sm:h-11 rounded-xl text-sm font-semibold shrink-0 transition-all ${
                                        isBookRedo
                                          ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-sm'
                                          : isBookDone
                                            ? 'bg-[var(--ux-surface-2)] hover:bg-[var(--ux-surface-3)] text-[#16151B] border border-[var(--ux-line)] shadow-none'
                                            : isPriorityFirst
                                              ? 'bg-[var(--ux-accent)] hover:brightness-110 text-white shadow-sm'
                                              : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'
                                      }`}
                                    >
                                      <span>{task.actionLabel}</span>
                                      <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                                    </button>
                                  </div>
                                </div>
                              </div>

                              {/* Optional Teacher Note Quote Inside Book Card */}
                              {task.teacherNote ? (
                                <div
                                  className={`px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm leading-relaxed ${
                                    isBookRedo
                                      ? 'bg-rose-50/70 border-rose-200 text-rose-950'
                                      : 'bg-[var(--ux-surface-2)]/80 border-[var(--ux-line)] text-slate-700'
                                  }`}
                                >
                                  <span className="font-bold text-[#16151B]">Nhắn nhủ từ thầy/cô: </span>
                                  {task.teacherNote}
                                </div>
                              ) : null}
                            </div>
                          );
                        }

                        return (
                          <div
                            key={task.id}
                            data-testid={`student-task-card-${idx}`}
                            className={`bg-white rounded-[22px] p-5 sm:p-6 shadow-[0_2px_10px_-3px_rgba(22,21,27,0.06)] transition-all duration-200 hover:-translate-y-0.5 space-y-4 ${
                              task.status === 'needs_redo'
                                ? 'ring-2 ring-rose-300 hover:ring-rose-400'
                                : isPriorityFirst
                                  ? 'ring-2 ring-violet-300 hover:ring-violet-400'
                                  : 'ring-1 ring-[var(--ux-line)] hover:ring-[var(--ux-accent)]/40'
                            }`}
                          >
                            {/* Row 1: Priority + Kind Pill + Status Pill | Smart Due Badge */}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                {isPriorityFirst && idx === 0 && task.status !== 'needs_redo' ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-violet-600 text-white text-[11px] font-extrabold shadow-2xs">
                                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                                    <span>Ưu tiên làm trước</span>
                                  </span>
                                ) : null}

                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold ${kindMeta.badgeClass}`}
                                >
                                  {KindIcon ? (
                                    <KindIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  ) : null}
                                  <span>{kindMeta.label}</span>
                                </span>

                                {hasDraft && task.status === 'not_started' ? (
                                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-100 border border-amber-300 text-xs font-bold text-amber-900">
                                    Đang làm dở
                                  </span>
                                ) : task.status === 'needs_redo' ||
                                  task.status === 'completed' ||
                                  task.status === 'submitted_pending' ||
                                  task.scoreLabel ? (
                                  <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-bold tabular-nums ${statusMeta.badgeClass}`}
                                  >
                                    {task.status === 'completed' ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    ) : null}
                                    <span>
                                      {statusMeta.shortLabel}
                                      {task.scoreLabel ? ` · ${task.scoreLabel}` : ''}
                                    </span>
                                  </span>
                                ) : null}
                              </div>

                              {dueBadge ? (
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold tabular-nums ${
                                    task.isOverdue
                                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                      : dueBadge.urgent
                                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                        : 'bg-[var(--ux-surface-2)] text-[var(--ux-ink-2)] border border-[var(--ux-line)]'
                                  }`}
                                >
                                  <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span>{dueBadge.label}</span>
                                </span>
                              ) : null}
                            </div>

                            {/* Row 2: Main Title + Subtitle + CTA */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                              <div className="min-w-0 space-y-1">
                                <h3 className="text-[18px] sm:text-[20px] font-bold text-[#16151B] leading-snug">
                                  {task.title}
                                </h3>
                                <p className="text-sm text-[var(--ux-ink-2)]">
                                  {task.subtitle}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleOpenUnifiedTask(task)}
                                className={`inline-flex items-center justify-center gap-2 px-5 h-11 rounded-xl text-sm font-semibold shrink-0 transition-all ${
                                  task.status === 'needs_redo'
                                    ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-sm'
                                    : hasDraft && task.status === 'not_started'
                                      ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-sm'
                                      : task.status === 'completed' ||
                                          task.status === 'submitted_pending'
                                        ? 'bg-[var(--ux-surface-2)] hover:bg-[var(--ux-surface-3)] text-[#16151B] border border-[var(--ux-line)] shadow-none'
                                        : isPriorityFirst
                                          ? 'bg-[var(--ux-accent)] hover:brightness-110 text-white shadow-sm'
                                          : 'bg-white hover:bg-violet-50 text-violet-700 border border-violet-300 shadow-none'
                                }`}
                              >
                                <span>
                                  {hasDraft && task.status === 'not_started'
                                    ? 'Tiếp tục làm bài'
                                    : isPriorityFirst && task.kind === 'exam' && task.status === 'not_started'
                                      ? 'Bắt đầu làm ngay'
                                      : !isPriorityFirst && task.kind === 'exam' && task.status === 'not_started'
                                        ? 'Làm tiếp theo'
                                        : task.actionLabel}
                                </span>
                                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                              </button>
                            </div>

                            {/* Optional Teacher Note Quote Inside Card */}
                            {task.teacherNote ? (
                              <div
                                className={`px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm leading-relaxed ${
                                  task.status === 'needs_redo'
                                    ? 'bg-rose-50/70 border-rose-200 text-rose-950'
                                    : 'bg-[var(--ux-surface-2)]/80 border-[var(--ux-line)] text-slate-700'
                                }`}
                              >
                                <span className="font-bold text-[#16151B]">Nhắn nhủ từ thầy/cô: </span>
                                {task.teacherNote}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Daily Reflex 2-Card Section */}
                  <StudentDailyReflexCards
                    dueVocabCount={dueVocabCount}
                    totalVocabCount={hubData.vocab_cards.length}
                    vocabPreviewChips={bentoVocabChips}
                    activeErrorCount={ownErrorItems.length}
                    topWeaknessTitle={topWeakness?.prescription.weaknessTitle ?? null}
                    onOpenSrs={() => setActiveTab('srs')}
                    onOpenArcade={() => setActiveTab('arcade')}
                    onStartQuickFive={() => {
                      const batch = ownErrorItems.slice(0, 5);
                      if (batch.length === 0) {
                        setActiveTab('insights');
                        return;
                      }
                      setActiveSelfPractice({
                        title: `Gói rèn phản xạ nhanh · ${batch.length} câu`,
                        subtitle: topWeakness?.prescription.weaknessTitle
                          ? toStudentActionableTip(topWeakness.prescription.weaknessTitle)
                          : 'Rèn tập trung 5 câu hay sai để xóa lỗi tận gốc',
                        items: batch,
                        batchEndIndex: batch.length,
                      });
                      setActiveTab('insights');
                    }}
                    onOpenInsights={() => setActiveTab('insights')}
                  />
                </div>

                {/* Right Column (4/12): Concise Teacher Feedback Box + Mini Performance Chart */}
                <StudentCockpitSidebar
                  recentBars={practiceRecentBars}
                  speedBars={speedWpmBars}
                  feedbackItems={writtenFeedbackItems}
                  collapsedAutoGradedItems={collapsedAutoGradedItems}
                  unreadFeedbackCount={unreadWrittenCount}
                />
              </div>
            </div>
          </StudentErrorBoundary>
        ) : activeTab === 'srs' || activeTab === 'arcade' ? (
          <StudentErrorBoundary key="vocab" scope="Từ vựng & Arcade" compact>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <LucianElasticTabs
                items={vocabSubTabItems}
                value={activeTab}
                onChange={(sub) => setActiveTab(sub)}
              />
            </div>

            {activeTab === 'srs' ? (
              <div className="max-w-3xl mx-auto">
                <Suspense
                  fallback={
                    <div className="lucian-card p-8 text-center text-sm text-[var(--ux-muted)]">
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
            ) : (
              <Suspense fallback={<WorkspacePanelSkeleton title="Đang mở Vocab Arcade..." />}>
                <VocabArcadeTab
                  cards={hubData.vocab_cards}
                  pin={activePin}
                  studentId={hubData.student.id}
                  studentName={hubData.student.name}
                  gameSessions={hubData.recent_game_sessions}
                  onSessionSaved={handleSessionSaved}
                  onReviewMissedInFlashcard={handleReviewMissedInFlashcard}
                  onNotify={onNotify}
                />
              </Suspense>
            )}
          </div>
          </StudentErrorBoundary>
        ) : (
          <StudentErrorBoundary key={`skills-${activeTab}`} scope="Kỹ năng" compact>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <LucianElasticTabs
                items={skillSubTabItems}
                value={
                  activeTab === 'speaking' ||
                  activeTab === 'reading' ||
                  activeTab === 'speed-reading'
                    ? activeTab
                    : 'writing'
                }
                onChange={(sub) => {
                  if (sub === 'reading') {
                    setReadingFocusSectionId(null);
                  }
                  setActiveTab(sub);
                }}
              />
            </div>

            {activeTab === 'reading' ? (
              <Suspense fallback={<WorkspacePanelSkeleton title="Đang mở Đọc mở rộng..." />}>
                <StudentReadingTab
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
                  <div className="lucian-card p-10 text-center text-sm text-[var(--ux-muted)]">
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
                  onNotify={onNotify}
                />
              </Suspense>
            ) : activeTab === 'writing' ? (
              <Suspense
                fallback={
                  <div className="lucian-card p-10 text-center text-sm text-[var(--ux-muted)]">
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
                  }}
                  onNotify={onNotify}
                />
              </Suspense>
            ) : (
              <Suspense
                fallback={
                  <div className="lucian-card p-10 text-center text-sm text-[var(--ux-muted)]">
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
                  onNotify={onNotify}
                />
              </Suspense>
            )}
          </div>
          </StudentErrorBoundary>
        )}
      </main>

      {/* Mobile Bottom Cutout Dock (< md, hidden inside focused drills) */}
      {!isFocusedRoom && (
        <div className="md:hidden fixed bottom-0 inset-x-0 z-30">
          <LucianNotchedTabBar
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
    </div>
  );
};
