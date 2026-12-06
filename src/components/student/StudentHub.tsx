import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  Gamepad2,
  GraduationCap,
  KeyRound,
  Layers,
  LayoutGrid,
  List,
  LogOut,
  Mic,
  PlayCircle,
  RefreshCw,
  PenTool,
  RotateCcw,
  Sparkles,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  clearStudentSession,
  dataService,
  getExamDraftStorageKey,
  loadStudentSession,
  saveStudentSession,
} from '../../services/dataService';
import { writingService } from '../../services/modules/writingService';
import { structureClinicService } from '../../services/modules/structureClinicService';
import { speakingService } from '../../services/modules/speakingService';
import { speedReadingService } from '../../services/modules/speedReadingService';
import {
  ASSIGNMENT_TYPE_LABELS,
  AssignmentTrack,
  ErrorBankRecord,
  PROGRESS_STATUS_META,
  SpeedReadingAttemptRecord,
  SpeedReadingTaskRecord,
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
} from '../../types';
import {
  buildUnifiedStudentTasks,
  UnifiedStudentTask,
  UnifiedStudentTaskKind,
} from '../../utils/studentUnifiedTasks';
import {
  LucianAccountMenu,
  LucianAccountMenuItem,
  LucianAnnouncementItem,
  LucianAnnouncementPill,
  LucianBentoMiniBar,
  LucianBentoTrackBar,
  LucianElasticTabItem,
  LucianElasticTabs,
  LucianFilterTimeline,
  LucianKanbanBoard,
  LucianKanbanCard,
  LucianKanbanColumn,
  LucianLivingBento,
  LucianMobileHeader,
  LucianMobileHeaderItem,
  LucianNotchedTabBar,
  LucianNotchedTabItem,
  LucianPillTabItem,
  LucianSlidingPillTabs,
  LucianSnapCarousel,
  LucianTimelineItem,
} from '../ui/lucian';
import {
  computePartHealthScores,
  rankStudentWeaknesses,
} from '../../utils/recommendationEngine';
import { SelfPracticeDrill } from '../SelfPracticeDrill';
import { StudentReadingTab } from '../reading/StudentReadingTab';
import { VocabArcadeTab } from '../vocab/arcade/VocabArcadeTab';
import { StudentFontScaleControl } from './StudentFontScaleControl';
import { StudentErrorBoundary } from './StudentErrorBoundary';

const StudentVocabPortal = React.lazy(() =>
  import('./StudentVocabPortal').then((m) => ({ default: m.StudentVocabPortal }))
);

const StudentSpeedReadingTab = React.lazy(() =>
  import('../speed-reading/StudentSpeedReadingTab').then((m) => ({
    default: m.StudentSpeedReadingTab,
  }))
);
const StudentWritingTab = React.lazy(() =>
  import('../writing/StudentWritingTab').then((m) => ({
    default: m.StudentWritingTab,
  }))
);
const StudentSpeakingPortal = React.lazy(() =>
  import('../speaking/StudentSpeakingPortal').then((m) => ({
    default: m.StudentSpeakingPortal,
  }))
);
import { StudentTodayMission } from './StudentTodayMission';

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
type AssignmentFilter = 'todo' | 'completed' | 'all';

const TASK_KIND_BADGE_META: Record<
  UnifiedStudentTaskKind,
  { label: string; badgeClass: string }
> = {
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

interface StudentHubProps {
  studentId?: string | null;
  bookId?: string | null;
  isPreviewMode?: boolean;
  onOpenExam: (code: string, options?: { preview?: boolean }) => void;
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
  isPreviewMode = false,
  onOpenExam,
  onGoToTeacherPortal,
  onNotify,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [activePin, setActivePin] = useState('');
  const [loading, setLoading] = useState(true);
  const [loginError, setLoginError] = useState('');
  const [hubData, setHubData] = useState<StudentHubPayload | null>(null);

  const [activeTab, setActiveTab] = useState<StudentHubTabId>(
    bookId ? 'reading' : 'assignments'
  );
  const [assignFilter, setAssignFilter] = useState<AssignmentFilter>('todo');
  const [trackFilter, setTrackFilter] = useState<AssignmentTrack | 'all'>('all');
  const [taskViewMode, setTaskViewMode] = useState<'cards' | 'kanban'>('cards');
  const [kanbanOverrides, setKanbanOverrides] = useState<
    Record<string, 'todo' | 'redo' | 'done'>
  >({});
  const [timelineFilter, setTimelineFilter] = useState<
    'all' | 'redo' | 'exam' | 'writing' | 'speaking'
  >('all');
  const [writingInitialSection, setWritingInitialSection] = useState<
    'essays' | 'clinic' | undefined
  >(undefined);
  const [writingInitialClinicId, setWritingInitialClinicId] = useState<string | null>(
    null
  );
  const [readingFocusBookId, setReadingFocusBookId] = useState<string | null>(bookId);
  const [srsFocusWords, setSrsFocusWords] = useState<string[] | null>(null);
  const [weaknessProfile, setWeaknessProfile] =
    useState<StudentWeaknessProfilePayload | null>(null);
  const [loadingWeakness, setLoadingWeakness] = useState(false);
  const [activeSelfPractice, setActiveSelfPractice] = useState<{
    title: string;
    subtitle?: string;
    items: ErrorBankRecord[];
  } | null>(null);

  // Unified 6-module payloads
  const [writingTasks, setWritingTasks] = useState<StudentWritingHubTaskItem[]>([]);
  const [structureClinics, setStructureClinics] = useState<StudentStructureClinicItem[]>([]);
  const [speakingTasks, setSpeakingTasks] = useState<StudentSpeakingHubTaskItem[]>([]);
  const [speedTasks, setSpeedTasks] = useState<SpeedReadingTaskRecord[]>([]);
  const [speedAttempts, setSpeedAttempts] = useState<SpeedReadingAttemptRecord[]>([]);
  const [readingBooks, setReadingBooks] = useState<StudentReadingBookSummary[]>([]);

  const loadUnifiedExtras = useCallback(
    async (pinToUse: string, stuId?: string | null) => {
      if (!isPreviewMode && !pinToUse.trim()) return;
      const results = await Promise.allSettled([
        writingService.getStudentWritingHub(pinToUse, {
          isPreview: isPreviewMode,
          studentId: stuId,
        }),
        structureClinicService.getStudentStructureClinics(pinToUse, {
          isPreview: isPreviewMode,
          studentId: stuId ?? undefined,
        }),
        speakingService.getStudentSpeakingHub(pinToUse, {
          isPreview: isPreviewMode,
          studentId: stuId,
        }),
        speedReadingService.getStudentSpeedReadingHub(pinToUse, {
          isPreview: isPreviewMode,
          studentId: stuId,
        }),
        dataService.getStudentReadingBooks(pinToUse, {
          isPreview: isPreviewMode,
          studentId: stuId,
        }),
      ]);

      const [writingRes, clinicRes, speakingRes, speedRes, readingRes] = results;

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
    },
    [isPreviewMode]
  );

  const loadWeaknessProfile = useCallback(
    async (pinToUse: string, stuId?: string | null) => {
      if (!isPreviewMode && !pinToUse.trim()) return;
      setLoadingWeakness(true);
      try {
        const profile = await dataService.getStudentWeaknessProfile(pinToUse, {
          isPreview: isPreviewMode,
          studentId: stuId,
        });
        setWeaknessProfile(profile);
      } catch (err) {
        console.warn('[StudentHub] Weakness profile fallback:', err);
      } finally {
        setLoadingWeakness(false);
      }
    },
    [isPreviewMode]
  );

  const fetchPreviewHub = useCallback(async () => {
    setLoading(true);
    setLoginError('');
    try {
      const data = await withTimeout(
        dataService.getTeacherStudentHubPreview(studentId),
        10_000,
        'Kết nối tải chế độ Xem thử quá thời gian (10 giây). Vui lòng thử lại.'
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
      void loadWeaknessProfile('', data.student.id);
      void loadUnifiedExtras('', data.student.id);
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Không thể mở Xem thử Cổng Học sinh.'
      );
    } finally {
      setLoading(false);
    }
  }, [studentId, loadWeaknessProfile, loadUnifiedExtras]);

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
        saveStudentSession(data.student.id, clean);
        void loadWeaknessProfile(clean, data.student.id);
        void loadUnifiedExtras(clean, data.student.id);
      } catch (err) {
        clearStudentSession();
        if (!silent) {
          setLoginError(
            err instanceof Error ? err.message : 'Mã PIN không chính xác.'
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [loadWeaknessProfile, loadUnifiedExtras]
  );

  useEffect(() => {
    if (isPreviewMode) {
      void fetchPreviewHub();
      return;
    }
    const saved = loadStudentSession();
    if (saved?.pin) {
      setPinInput(saved.pin);
      void loginWithPin(saved.pin, true);
    } else {
      setLoading(false);
    }
  }, [isPreviewMode, fetchPreviewHub, loginWithPin]);

  // Chốt bảo hiểm timeout 10 giây: tự nhả vòng xoay loading nếu bất kỳ tác vụ nào treo bất thường
  useEffect(() => {
    if (!loading || hubData) return;
    const timer = window.setTimeout(() => {
      setLoading(false);
      setLoginError((prev) =>
        prev ||
        'Kết nối tải Cổng Học sinh mất quá nhiều thời gian (>10 giây). Em hãy thử nhập lại mã PIN hoặc làm mới trang nhé.'
      );
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [loading, hubData]);

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loginWithPin(pinInput, false);
  };

  const handleLogout = () => {
    clearStudentSession();
    setHubData(null);
    setActivePin('');
    setPinInput('');
    setLoginError('');
    onNotify?.('Đã đăng xuất khỏi Cổng Học sinh.', 'info');
  };

  const handleRefreshHub = () => {
    if (isPreviewMode) {
      void fetchPreviewHub();
    } else if (activePin) {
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

  const unifiedSummary = useMemo(
    () =>
      buildUnifiedStudentTasks({
        assignments: publishedAssignments,
        writingTasks,
        structureClinics,
        speakingTasks,
        speedTasks,
        speedAttempts,
        readingBooks,
      }),
    [
      publishedAssignments,
      writingTasks,
      structureClinics,
      speakingTasks,
      speedTasks,
      speedAttempts,
      readingBooks,
    ]
  );

  const activeTracks: StudentTrackId[] = useMemo(() => {
    const raw = hubData?.student.active_tracks;
    return raw && raw.length > 0 ? raw : ['toeic'];
  }, [hubData?.student.active_tracks]);

  const hasToeicTrack = activeTracks.includes('toeic');
  const enrolledClasses = hubData?.classes ?? [];

  const availableTaskTracks = useMemo(() => {
    const set = new Set<AssignmentTrack>();
    for (const t of unifiedSummary.tasks) {
      set.add(t.track);
    }
    return Array.from(set);
  }, [unifiedSummary.tasks]);

  const todoTasksCount = unifiedSummary.todoCount;

  const needsRedoTasks = useMemo(
    () => unifiedSummary.tasks.filter((t) => t.status === 'needs_redo'),
    [unifiedSummary.tasks]
  );

  const soonDeadlineTasks = useMemo(() => {
    const now = Date.now();
    const soonLimit = now + 48 * 3600 * 1000;
    return unifiedSummary.tasks.filter((t) => {
      if (!t.dueAt) return false;
      if (t.status !== 'not_started' && t.status !== 'needs_redo') return false;
      const dueMs = new Date(t.dueAt).getTime();
      return !Number.isNaN(dueMs) && dueMs <= soonLimit;
    });
  }, [unifiedSummary.tasks]);

  const filteredUnifiedTasks = useMemo(() => {
    return unifiedSummary.tasks.filter((t) => {
      if (trackFilter !== 'all' && t.track !== trackFilter) {
        return false;
      }
      if (assignFilter === 'todo') {
        return t.status === 'not_started' || t.status === 'needs_redo';
      }
      if (assignFilter === 'completed') {
        return t.status === 'completed' || t.status === 'submitted_pending';
      }
      return true;
    });
  }, [unifiedSummary.tasks, assignFilter, trackFilter]);

  const handleOpenUnifiedTask = useCallback(
    (task: UnifiedStudentTask) => {
      if (task.kind === 'exam' && task.examCode) {
        onOpenExam(task.examCode, { preview: isPreviewMode });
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
        setReadingFocusBookId(task.targetId ?? null);
        setActiveTab('reading');
      }
    },
    [isPreviewMode, onOpenExam]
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

  const partHealthScores = useMemo(() => {
    if (!weaknessProfile) return [];
    return computePartHealthScores(
      weaknessProfile.part_stats,
      weaknessProfile.error_items
    );
  }, [weaknessProfile]);

  const rankedWeaknesses = useMemo(() => {
    if (!weaknessProfile) return [];
    return rankStudentWeaknesses(weaknessProfile.error_items, 3);
  }, [weaknessProfile]);

  const topWeakness = rankedWeaknesses[0] ?? null;

  const handleReviewMissedInFlashcard = useCallback((words: string[]) => {
    setSrsFocusWords(words);
    setActiveTab('srs');
  }, []);

  const currentTotalScore =
    (hubData?.student?.current_listening ?? 0) + (hubData?.student?.current_reading ?? 0);
  const targetScore = Math.max(100, hubData?.student?.target_score ?? 600);
  const progressPercent = Math.min(
    100,
    Math.max(8, Math.round((currentTotalScore / targetScore) * 100))
  );

  const announcementItems: LucianAnnouncementItem[] = useMemo(() => {
    if (!hubData) return [];
    const list: LucianAnnouncementItem[] = [];
    if (needsRedoTasks.length > 0) {
      const firstRedo = needsRedoTasks[0];
      list.push({
        id: 'redo-urgent',
        tag: `Cần sửa lại (${needsRedoTasks.length})`,
        text: `${firstRedo.title}${firstRedo.teacherNote ? ` — "${firstRedo.teacherNote}"` : ''}`,
        actionLabel: 'Sửa ngay',
        tone: 'danger',
        onAction: () => handleOpenUnifiedTask(firstRedo),
      });
    }
    if (soonDeadlineTasks.length > 0) {
      const firstDue = soonDeadlineTasks[0];
      list.push({
        id: 'due-soon',
        tag: `Sắp hết hạn (${soonDeadlineTasks.length})`,
        text: `${firstDue.title}`,
        actionLabel: 'Làm ngay',
        tone: 'warn',
        onAction: () => handleOpenUnifiedTask(firstDue),
      });
    }
    if (dueVocabCount > 0) {
      list.push({
        id: 'vocab-srs',
        tag: `Từ vựng SRS`,
        text: `Có ${dueVocabCount} thẻ từ vựng đến lịch ôn hôm nay để giữ trí nhớ sâu.`,
        actionLabel: 'Ôn ngay',
        tone: 'accent',
        onAction: () => setActiveTab('srs'),
      });
    }
    if (list.length === 0) {
      list.push({
        id: 'all-good',
        tag: 'Nhịp học tốt',
        text: 'Em đã hoàn thành hết nhiệm vụ gấp hôm nay! Thử luyện phản xạ ở Đọc nhanh hoặc Trò chơi Từ vựng nhé.',
        actionLabel: 'Luyện thêm',
        tone: 'mint',
        onAction: () => setActiveTab('arcade'),
      });
    }
    return list;
  }, [hubData, needsRedoTasks, soonDeadlineTasks, dueVocabCount, handleOpenUnifiedTask]);

  const bentoTrackBars: LucianBentoTrackBar[] = useMemo(() => {
    if (!hubData) return [];
    const bars: LucianBentoTrackBar[] = [];
    if (hasToeicTrack) {
      bars.push({
        id: 'toeic',
        label: 'TOEIC 2 Kỹ năng',
        currentLabel: String(currentTotalScore),
        targetLabel: String(hubData.student.target_score ?? 600),
        percent: progressPercent,
        accentHex: '#6A57F2',
      });
    }
    if (activeTracks.includes('ielts') && hubData.student.track_targets?.ielts) {
      const cur = Number(hubData.student.track_targets.ielts.current_overall ?? 5);
      const tgt = Number(hubData.student.track_targets.ielts.target_overall ?? 7);
      bars.push({
        id: 'ielts',
        label: 'IELTS Overall',
        currentLabel: String(hubData.student.track_targets.ielts.current_overall ?? '—'),
        targetLabel: String(hubData.student.track_targets.ielts.target_overall ?? '—'),
        percent: tgt > 0 ? Math.round((cur / tgt) * 100) : 60,
        accentHex: '#D93A55',
      });
    }
    if (activeTracks.includes('thptqg') && hubData.student.track_targets?.thptqg) {
      const cur = Number(hubData.student.track_targets.thptqg.current_score ?? 6);
      const tgt = Number(hubData.student.track_targets.thptqg.target_score ?? 9);
      bars.push({
        id: 'thptqg',
        label: 'THPT Quốc Gia',
        currentLabel: String(hubData.student.track_targets.thptqg.current_score ?? '—'),
        targetLabel: `${hubData.student.track_targets.thptqg.target_score ?? '—'}/10`,
        percent: tgt > 0 ? Math.round((cur / tgt) * 100) : 65,
        accentHex: '#119C72',
      });
    }
    if (bars.length === 0) {
      bars.push({
        id: 'overall-tasks',
        label: 'Tiến độ nhiệm vụ',
        currentLabel: `${unifiedSummary.completedCount} bài`,
        targetLabel: `${unifiedSummary.totalCount} bài`,
        percent:
          unifiedSummary.totalCount > 0
            ? Math.round(
                (unifiedSummary.completedCount / unifiedSummary.totalCount) * 100
              )
            : 100,
      });
    }
    return bars;
  }, [
    hubData,
    activeTracks,
    hasToeicTrack,
    currentTotalScore,
    progressPercent,
    unifiedSummary.completedCount,
    unifiedSummary.totalCount,
  ]);

  const bentoRecentBars: LucianBentoMiniBar[] = useMemo(() => {
    const bars: LucianBentoMiniBar[] = [];
    for (const a of publishedAssignments) {
      const s = a.latest_submission;
      if (!s || !s.score_total) continue;
      const pct = Math.round((s.score_correct / s.score_total) * 100);
      bars.push({
        label: a.code,
        value: pct,
        max: 100,
        display: `${pct}%`,
      });
      if (bars.length >= 4) break;
    }
    for (const att of speedAttempts.slice(0, Math.max(0, 5 - bars.length))) {
      bars.push({
        label: 'WPM',
        value: att.wpm_score ?? 150,
        max: 350,
        display: `${att.wpm_score ?? 0}`,
      });
    }
    return bars;
  }, [publishedAssignments, speedAttempts]);

  const bentoVocabChips = useMemo(() => {
    const cards = hubData?.vocab_cards ?? [];
    if (cards.length === 0) return [];
    const now = Date.now();
    const sorted = [...cards].sort((a, b) => {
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

  const carouselShelfItems = useMemo(() => {
    const vocabCount = hubData?.vocab_cards?.length ?? 0;
    const list: Array<{
      id: string;
      kindLabel: string;
      title: string;
      subtitle: string;
      badgeClass: string;
      actionLabel: string;
      onOpen: () => void;
    }> = [];

    for (const rb of readingBooks) {
      list.push({
        id: `shelf-rb-${rb.book.id}`,
        kindLabel: 'Đọc mở rộng',
        title: rb.book.title,
        subtitle: `Hoàn thành ${rb.completed_sections}/${rb.total_sections} mục đọc`,
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        actionLabel: 'Mở sách ngay',
        onOpen: () => {
          setReadingFocusBookId(rb.book.id);
          setActiveTab('reading');
        },
      });
    }

    for (const sr of speedTasks) {
      list.push({
        id: `shelf-sr-${sr.id}`,
        kindLabel: 'Đọc nhanh Speed Lab',
        title: sr.title,
        subtitle: `${sr.word_count} từ • Mục tiêu ${sr.pacer_config?.target_wpm ?? 220} WPM`,
        badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
        actionLabel: 'Luyện tốc độ',
        onOpen: () => setActiveTab('speed-reading'),
      });
    }

    list.push({
      id: 'shelf-arcade',
      kindLabel: 'Trò chơi Từ vựng',
      title: 'Đấu trường Arcade Từ vựng',
      subtitle: `${vocabCount} thẻ từ sẵn sàng cho Thiên thạch, Ghép thẻ & Tìm chữ`,
      badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
      actionLabel: 'Vào chơi ngay',
      onOpen: () => setActiveTab('arcade'),
    });

    return list;
  }, [readingBooks, speedTasks, hubData]);

  const kanbanColumns: LucianKanbanColumn<'todo' | 'redo' | 'done'>[] = useMemo(
    () => [
      { id: 'todo', title: 'Cần làm', tone: 'violet' },
      { id: 'redo', title: 'Cần sửa lại (Redo)', tone: 'rose' },
      { id: 'done', title: 'Đã hoàn thành', tone: 'mint', isDoneColumn: true },
    ],
    []
  );

  const kanbanCards: LucianKanbanCard<'todo' | 'redo' | 'done'>[] = useMemo(() => {
    return unifiedSummary.tasks
      .filter((t) => trackFilter === 'all' || t.track === trackFilter)
      .map((t) => {
        const defaultCol: 'todo' | 'redo' | 'done' =
          t.status === 'needs_redo'
            ? 'redo'
            : t.status === 'completed' || t.status === 'submitted_pending'
              ? 'done'
              : 'todo';
        const colId = kanbanOverrides[t.id] ?? defaultCol;
        const kindMeta = TASK_KIND_BADGE_META[t.kind];
        return {
          id: t.id,
          columnId: colId,
          title: t.title,
          subtitle: t.subtitle,
          badge: kindMeta.label,
          badgeClass: kindMeta.badgeClass,
          meta: t.scoreLabel ?? undefined,
          note: t.teacherNote,
          actionLabel: t.actionLabel,
          onOpen: () => handleOpenUnifiedTask(t),
        };
      });
  }, [unifiedSummary.tasks, trackFilter, kanbanOverrides, handleOpenUnifiedTask]);

  const feedbackTimelineItems: LucianTimelineItem<
    'all' | 'redo' | 'exam' | 'writing' | 'speaking'
  >[] = useMemo(() => {
    const items: Array<
      LucianTimelineItem<'all' | 'redo' | 'exam' | 'writing' | 'speaking'> & {
        sortIso: string;
      }
    > = [];

    for (const a of publishedAssignments) {
      const sub = a.latest_submission;
      if (!sub) continue;
      const isRedo = sub.status === 'needs_redo';
      items.push({
        id: `tl-exam-${a.id}`,
        categories: isRedo ? ['exam', 'redo'] : ['exam'],
        title: a.title,
        subtitle: `Đề ${a.code} · Đúng ${sub.score_correct}/${sub.score_total} câu`,
        timestamp: new Date(sub.submitted_at).toLocaleDateString('vi-VN'),
        badge: isRedo ? 'Cần sửa Redo' : sub.status === 'reviewed' ? 'GV đã duyệt' : 'Đã nộp',
        badgeClass: isRedo
          ? 'bg-rose-50 border-rose-200 text-rose-800'
          : 'bg-emerald-50 border-emerald-200 text-emerald-800',
        isNew: isRedo,
        note: sub.redo_note || null,
        actionLabel: isRedo ? 'Làm lại ngay' : 'Xem lại',
        onAction: () => onOpenExam(a.code, { preview: isPreviewMode }),
        sortIso: sub.submitted_at,
      });
    }

    for (const w of writingTasks) {
      const sub = w.submission;
      if (!sub) continue;
      const isRedo = sub.workflow_status === 'needs_redo';
      const band = sub.criteria_scores?.overall_band;
      items.push({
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
      const isRedo = sub.workflow_status === 'needs_redo';
      items.push({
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
      const isRedo = sub.workflow_status === 'needs_redo';
      items.push({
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

    return items
      .sort((a, b) => b.sortIso.localeCompare(a.sortIso))
      .slice(0, 20);
  }, [
    publishedAssignments,
    writingTasks,
    structureClinics,
    speakingTasks,
    onOpenExam,
    isPreviewMode,
  ]);

  const primaryNavItems: readonly LucianPillTabItem<PrimaryNavTab>[] = useMemo(
    () => [
      {
        id: 'assignments',
        label: 'Bài tập',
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
        label: 'Kỹ năng',
        icon: Sparkles,
      },
      {
        id: 'insights',
        label: 'Phân tích',
        icon: BarChart3,
        badge: rankedWeaknesses.length > 0 ? rankedWeaknesses.length : null,
      },
    ],
    [todoTasksCount, dueVocabCount, rankedWeaknesses.length]
  );

  const mobileNavItems: readonly LucianNotchedTabItem<PrimaryNavTab>[] = useMemo(
    () => [
      {
        id: 'assignments',
        label: 'Bài tập',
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
        badge: rankedWeaknesses.length,
      },
    ],
    [todoTasksCount, dueVocabCount, rankedWeaknesses.length]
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
        id: 'completed',
        label: 'Đã nộp / Xong',
        badge: unifiedSummary.completedCount,
      },
      {
        id: 'all',
        label: 'Tất cả',
        badge: unifiedSummary.totalCount,
      },
    ],
    [unifiedSummary.todoCount, unifiedSummary.completedCount, unifiedSummary.totalCount]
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

  const viewModeTabs: readonly LucianElasticTabItem<'cards' | 'kanban'>[] = useMemo(
    () => [
      { id: 'cards', label: 'Thẻ danh sách', icon: List },
      { id: 'kanban', label: 'Bảng Kanban', icon: LayoutGrid },
    ],
    []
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
            {isPreviewMode ? (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
                <div className="text-xs font-bold text-amber-950">
                  Không tải được phiên Xem thử Cổng Học sinh
                </div>
                <p className="text-xs text-amber-900 leading-relaxed">
                  {loginError || 'Có thể giáo viên chưa tạo học sinh nào hoặc kết nối Supabase đang bận.'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void fetchPreviewHub()}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                  >
                    Thử tải lại Xem thử
                  </button>
                  <button
                    type="button"
                    onClick={onGoToTeacherPortal}
                    className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-950 text-xs font-bold"
                  >
                    Về Cổng Giáo viên
                  </button>
                </div>
              </div>
            ) : null}

            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Đăng nhập bằng Mã PIN
              </h1>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Chỉ cần nhập mã PIN 4 số do giáo viên cấp 1 lần — trình duyệt sẽ tự lưu để lần sau vào thẳng không cần gõ lại.
              </p>
            </div>

            {!isPreviewMode && loginError ? (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 space-y-1.5">
                <div>{loginError}</div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-[11px] font-bold text-rose-900 underline"
                >
                  Xóa phiên cũ &amp; Nhập lại mã PIN khác
                </button>
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Mã PIN học sinh
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  inputMode="numeric"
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
                <div className="flex items-center justify-between mt-2">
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
    ...(isPreviewMode
      ? [
          {
            id: 'back-teacher',
            label: 'Về Cổng Giáo viên',
            subtitle: 'Thoát chế độ Xem thử',
            icon: ArrowRight,
            tone: 'accent' as const,
            dividerBefore: true,
            onClick: onGoToTeacherPortal,
          },
        ]
      : [
          {
            id: 'logout',
            label: 'Đăng xuất mã PIN',
            subtitle: 'Đổi tài khoản học sinh khác',
            icon: LogOut,
            tone: 'danger' as const,
            dividerBefore: true,
            onClick: handleLogout,
          },
        ]),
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
            TOEIC {currentTotalScore}/{hubData.student.target_score}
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
      {/* Teacher Preview Banner */}
      {isPreviewMode ? (
        <div className="bg-amber-400 text-slate-950 px-4 sm:px-6 py-2 border-b border-amber-600/30">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold inline-flex items-center gap-1.5">
              <Eye className="w-4 h-4 shrink-0" />
              <span>
                Đang ở chế độ Xem thử Cổng Học sinh (Preview) — Điểm chơi game và bài làm thử không lưu vào CSDL
              </span>
            </span>
            <button
              type="button"
              onClick={onGoToTeacherPortal}
              className="px-2.5 py-1 rounded-lg bg-white/90 hover:bg-white text-slate-900 font-bold border border-amber-700/20"
            >
              Về Cổng Giáo viên
            </button>
          </div>
        </div>
      ) : null}

      {/* Mobile Header (< md, #412 LucianMobileHeader) */}
      <LucianMobileHeader
        title={hubData.student.name}
        subtitle={`Ôn ${dueVocabCount} từ · Cần làm ${todoTasksCount} bài`}
        headerActionsSlot={
          <button
            type="button"
            onClick={handleRefreshHub}
            disabled={loading}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-[var(--ux-line-2)] text-[var(--ux-ink)] hover:bg-[var(--ux-surface-2)]"
            aria-label="Làm mới dữ liệu"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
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

      {/* Compact Warm Paper Desktop Student Header (>= md) */}
      <header className="hidden md:block relative sticky top-0 z-20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[var(--ux-surface)]/95 backdrop-blur-md border-b border-[var(--ux-border)]"
        />
        <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-[var(--ux-ink)] text-white flex items-center justify-center font-extrabold text-sm shrink-0 shadow-xs">
                {hubData.student.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base font-extrabold text-[var(--ux-ink)] truncate">
                    {hubData.student.name}
                  </h1>
                  {enrolledClasses.map((cls) => {
                    const opt = getClassColorOption(cls.color);
                    return (
                      <span
                        key={cls.id}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${opt.pillClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`} />
                        {cls.name}
                      </span>
                    );
                  })}
                  {hasToeicTrack && (
                    <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 tabular-nums">
                      <Target className="w-3 h-3 text-emerald-600" />
                      <span>
                        TOEIC {currentTotalScore} / {hubData.student.target_score} ({progressPercent}%)
                      </span>
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm text-[var(--ux-muted)] mt-0.5">
                  <span className="text-[var(--ux-accent)] font-bold">
                    Ôn hôm nay: {dueVocabCount} từ
                  </span>
                  <span>•</span>
                  <span className="text-amber-800 font-bold">
                    Cần làm / Redo: {todoTasksCount} bài
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRefreshHub}
                disabled={loading}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-xl text-[var(--ux-muted)] hover:text-[var(--ux-ink)] hover:bg-[var(--ux-hover)] border border-[var(--ux-border)] transition-colors"
                title="Làm mới dữ liệu"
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

          {/* Desktop 4-Tab Sliding Pill Switcher (>= md, hidden inside focused drills) */}
          {!isFocusedRoom && (
            <div className="hidden md:flex items-center justify-between gap-3">
              <LucianSlidingPillTabs
                items={primaryNavItems}
                value={primaryNavTab}
                onChange={handlePrimaryTabChange}
              />
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex-1 w-full mx-auto px-4 sm:px-6 py-6 space-y-5 ${
          isFocusedRoom ? 'pb-8' : 'pb-24 md:pb-8'
        } ${activeSelfPractice ? 'max-w-[1360px]' : 'max-w-5xl'}`}
      >
        {/* #414 Announcement Ticker Pill */}
        {!isFocusedRoom ? (
          <div className="flex justify-start">
            <LucianAnnouncementPill items={announcementItems} />
          </div>
        ) : null}

        {/* Quick Priority Weakness Banner */}
        {!activeSelfPractice && hasToeicTrack && topWeakness && activeTab !== 'insights' ? (
          <div className="lucian-card p-4 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-[var(--ux-accent-soft)] via-[var(--ux-card)] to-amber-50/70">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[var(--ux-accent)] text-white flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ux-accent)]">
                  Kỹ năng cần ưu tiên nhất tuần này
                </div>
                <div className="text-sm font-extrabold text-[var(--ux-ink)] mt-0.5">
                  {topWeakness.prescription.weaknessTitle}{' '}
                  <span className="text-xs font-semibold text-rose-700">
                    (Còn {topWeakness.activeErrorCount} câu yếu)
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('insights')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--ux-accent)] hover:bg-[var(--ux-accent-hover)] text-white text-xs font-bold shrink-0 transition-colors"
            >
              <span>Xem gợi ý &amp; Tự luyện ngay</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}

        {activeTab === 'insights' ? (
          <StudentErrorBoundary key="insights" scope="Phân tích điểm yếu" compact>
            {activeSelfPractice ? (
            <SelfPracticeDrill
              title={activeSelfPractice.title}
              subtitle={activeSelfPractice.subtitle}
              items={activeSelfPractice.items}
              pin={activePin}
              isPreviewMode={isPreviewMode}
              onBackToRecommendations={() => {
                setActiveSelfPractice(null);
                void loadWeaknessProfile(activePin, hubData.student.id);
              }}
              onVocabProposed={(savedCard) =>
                setHubData((prev) => {
                  if (!prev) return prev;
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
          ) : loadingWeakness && !weaknessProfile ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              Đang phân tích dữ liệu điểm yếu &amp; đề xuất lộ trình riêng cho em...
            </div>
          ) : (
            <div className="space-y-5">
              {/* Khối 1: Bản đồ kỹ năng của Em */}
              {(() => {
                const testedParts = partHealthScores.filter((p) => p.level !== 'no_data');
                const strongParts = testedParts.filter((p) => p.effectiveAccuracy >= 75);
                const weakParts = testedParts.filter(
                  (p) => p.effectiveAccuracy < 70 || p.luckyGuessCount >= 2
                );

                if (
                  testedParts.length === 0 &&
                  (weaknessProfile?.error_items.length ?? 0) === 0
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

                    {/* Khối 2: Top 3 Dạng bài Em nên luyện thêm ngay */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                      <div>
                        <h2 className="text-base font-extrabold text-slate-900">
                          Top 3 Dạng bài Em nên luyện thêm ngay
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Hệ thống tự tổng hợp từ các câu em làm sai hoặc đánh dấu khoanh đại gần đây.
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
                              w.tag === 'rc_vocab_polysemy' ||
                              w.tag === 'rc_vocab_context';
                            const matchingPendingAsg =
                              weaknessProfile?.pending_assignments.find((a) =>
                                a.parts.includes(w.part)
                              ) ?? null;
                            const groupErrorItems = (
                              weaknessProfile?.error_items ?? []
                            ).filter((it) => w.errorBankIds.includes(it.id));

                            return (
                              <div
                                key={w.key}
                                className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-300 text-xs font-extrabold">
                                      Ưu tiên #{idx + 1} · Part {w.part}
                                    </span>
                                    <span className="text-sm sm:text-base font-extrabold text-slate-900">
                                      {w.prescription.weaknessTitle}
                                    </span>
                                  </div>
                                  <span className="px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-xs font-bold text-slate-700 tabular-nums">
                                    Còn {w.activeErrorCount} câu cần chinh phục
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
                                        Tự luyện lại {groupErrorItems.length} câu yếu này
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
                                      onClick={() =>
                                        onOpenExam(matchingPendingAsg.code, {
                                          preview: isPreviewMode,
                                        })
                                      }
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
          <div className="space-y-5">
            <StudentTodayMission
              studentId={hubData.student.id}
              pin={activePin}
              isPreviewMode={isPreviewMode}
              assignments={publishedAssignments}
              dueVocabCount={dueVocabCount}
              activeErrorCount={weaknessProfile?.error_items.length ?? 0}
              onOpenExam={onOpenExam}
              onOpenStructureClinic={(clinicId) => {
                setWritingInitialSection('clinic');
                setWritingInitialClinicId(clinicId);
                setActiveTab('writing');
              }}
              onSelectTab={(tab) => setActiveTab(tab)}
            />

            {/* Redo Required Alert Banner (All 6 Modules) */}
            {needsRedoTasks.length > 0 && (
              <div className="bg-rose-50 border border-rose-300 rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-rose-900">
                  <RotateCcw className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    Giáo viên yêu cầu em sửa / làm lại ({needsRedoTasks.length} bài Redo)
                  </span>
                </div>
                <div className="space-y-2">
                  {needsRedoTasks.map((task) => (
                    <div
                      key={task.id}
                      className="bg-white border border-rose-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-bold text-slate-900">{task.title}</div>
                        {task.teacherNote ? (
                          <div className="text-rose-800">
                            Lời nhắn GV: {task.teacherNote}
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenUnifiedTask(task)}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold shrink-0"
                      >
                        {task.actionLabel}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Upcoming / Overdue Deadline Alert Banner (All 6 Modules) */}
            {soonDeadlineTasks.length > 0 && (
              <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-amber-950 font-semibold">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Có <b>{soonDeadlineTasks.length} bài tập</b> sắp đến hạn hoặc đã quá hạn:{' '}
                    {soonDeadlineTasks.map((t) => t.title).join(', ')}
                  </span>
                </div>
              </div>
            )}

            {/* #214 Living Bento Student Overview */}
            <LucianLivingBento
              teacherNote={
                needsRedoTasks[0]
                  ? {
                      author: `Bài cần sửa lại (${needsRedoTasks.length})`,
                      text:
                        needsRedoTasks[0].teacherNote ||
                        `Giáo viên đang chờ em nộp bản sửa cho "${needsRedoTasks[0].title}".`,
                      onClick: () => handleOpenUnifiedTask(needsRedoTasks[0]),
                    }
                  : {
                      author: 'Góc tự học mỗi ngày',
                      text:
                        todoTasksCount > 0
                          ? `Hôm nay em còn ${todoTasksCount} nhiệm vụ đang mở và ${dueVocabCount} từ vựng SRS cần ôn nhẹ 5 phút.`
                          : 'Tuyệt vời! Em đã hoàn tất các bài bắt buộc. Thử rèn tốc độ Đọc nhanh hoặc đấu Arcade Từ vựng nhé!',
                      onClick:
                        todoTasksCount === 0
                          ? () => setActiveTab('speed-reading')
                          : undefined,
                    }
              }
              trackProgress={bentoTrackBars}
              recentBars={bentoRecentBars}
              masteryShield={{
                title: 'Kho Câu Yếu & Clinic',
                subtitle: `${weaknessProfile?.error_items.length ?? 0} câu yếu cần luyện phản xạ`,
                activeCount: weaknessProfile?.error_items.length ?? 0,
                masteredLabel:
                  rankedWeaknesses.length === 0
                    ? 'Phong độ ổn định'
                    : `Ưu tiên #1: ${rankedWeaknesses[0].prescription.weaknessTitle}`,
                onClick: () => setActiveTab('insights'),
              }}
              vocabMarquee={bentoVocabChips}
              onOpenVocab={() => setActiveTab('srs')}
            />

            {/* Quick Filter Bar + Card/Kanban Mode Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {taskViewMode === 'cards' ? (
                  <LucianElasticTabs
                    items={cardFilterTabs}
                    value={assignFilter}
                    onChange={(id) => setAssignFilter(id)}
                  />
                ) : null}

                {(availableTaskTracks.length > 1 || activeTracks.length > 1) && (
                  <LucianElasticTabs
                    size="sm"
                    items={trackFilterTabs}
                    value={trackFilter}
                    onChange={(tr) => setTrackFilter(tr)}
                  />
                )}
              </div>

              <LucianElasticTabs
                size="sm"
                items={viewModeTabs}
                value={taskViewMode}
                onChange={(mode) => setTaskViewMode(mode)}
              />
            </div>

            {taskViewMode === 'kanban' ? (
              <LucianKanbanBoard
                columns={kanbanColumns}
                cards={kanbanCards}
                onMoveCard={(cardId, toCol) => {
                  setKanbanOverrides((prev) => ({ ...prev, [cardId]: toCol }));
                }}
              />
            ) : filteredUnifiedTasks.length === 0 ? (
              <div className="lucian-card p-10 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                <div className="text-sm font-bold text-[var(--ux-ink)]">
                  {assignFilter === 'todo'
                    ? 'Tuyệt vời! Bạn đã hoàn thành hết các bài tập hiện có.'
                    : 'Chưa có bài tập nào trong mục này.'}
                </div>
                <p className="text-xs text-[var(--ux-muted)]">
                  Trong lúc chờ bài tập mới, bạn có thể sang tab Từ vựng (Flashcard SRS / Trò chơi) hoặc Kỹ năng để luyện phản xạ nhé!
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredUnifiedTasks.map((task) => {
                  const examItem =
                    task.kind === 'exam' && task.targetId
                      ? examById.get(task.targetId)
                      : undefined;
                  const hasDraft =
                    !isPreviewMode &&
                    Boolean(task.examCode && hasBrowserDraftForCode(task.examCode));
                  const statusMeta = PROGRESS_STATUS_META[task.status];
                  const trackMeta = TRACK_META[task.track ?? 'toeic'];
                  const kindMeta = TASK_KIND_BADGE_META[task.kind];

                  return (
                    <div
                      key={task.id}
                      className={`lucian-card p-5 flex flex-col justify-between gap-4 transition-all ${
                        task.status === 'needs_redo'
                          ? 'border-rose-300 ring-1 ring-rose-100'
                          : ''
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${trackMeta.badgeClass}`}
                            >
                              {trackMeta.shortLabel}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${kindMeta.badgeClass}`}
                            >
                              {examItem
                                ? ASSIGNMENT_TYPE_LABELS[examItem.type] ?? kindMeta.label
                                : kindMeta.label}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {hasDraft && task.status === 'not_started' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-900">
                                <span>Đang làm dở</span>
                              </span>
                            ) : (
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold tabular-nums ${statusMeta.badgeClass}`}
                              >
                                {task.status === 'completed' && (
                                  <CheckCircle2 className="w-3 h-3" />
                                )}
                                <span>
                                  {statusMeta.shortLabel}
                                  {task.scoreLabel ? ` · ${task.scoreLabel}` : ''}
                                </span>
                              </span>
                            )}
                            {task.isOverdue && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                                Quá hạn
                              </span>
                            )}
                          </div>
                        </div>

                        <div>
                          <h3 className="text-base sm:text-lg font-extrabold text-[var(--ux-ink)] leading-snug">
                            {task.title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--ux-muted)] mt-1.5 tabular-nums">
                            {task.kind === 'exam' && task.timeLimitMinutes ? (
                              <>
                                <Clock className="w-4 h-4 shrink-0" />
                                <span>{task.subtitle}</span>
                              </>
                            ) : (
                              <span>{task.subtitle}</span>
                            )}
                          </div>
                        </div>

                        {task.dueAt && (
                          <div
                            className={`text-sm font-medium ${
                              task.isOverdue
                                ? 'text-rose-800 font-bold'
                                : 'text-[var(--ux-muted)]'
                            }`}
                          >
                            Hạn nộp:{' '}
                            {new Date(task.dueAt).toLocaleString('vi-VN', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        )}

                        {task.teacherNote ? (
                          <div
                            className={`p-3 rounded-xl border text-sm leading-relaxed ${
                              task.status === 'needs_redo'
                                ? 'bg-rose-50 border-rose-200 text-rose-950'
                                : 'bg-amber-50/80 border-amber-200 text-amber-950'
                            }`}
                          >
                            <b>Lời nhắn GV:</b> {task.teacherNote}
                          </div>
                        ) : null}

                        {examItem?.latest_submission ? (
                          <div className="text-xs text-[var(--ux-muted)] pt-0.5">
                            Nộp gần nhất:{' '}
                            {new Date(
                              examItem.latest_submission.submitted_at
                            ).toLocaleString('vi-VN', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleOpenUnifiedTask(task)}
                        className={`w-full min-h-[48px] py-3 px-4 rounded-xl text-base font-bold inline-flex items-center justify-center gap-2 transition-colors ${
                          task.status === 'needs_redo'
                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                            : hasDraft
                              ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                              : task.status === 'completed' ||
                                  task.status === 'submitted_pending'
                                ? 'bg-[var(--ux-surface)] hover:bg-[var(--ux-hover)] text-[var(--ux-ink)] border border-[var(--ux-border)]'
                                : 'bg-[var(--ux-accent)] hover:bg-[var(--ux-accent-hover)] text-white'
                        }`}
                      >
                        <PlayCircle className="w-4 h-4" />
                        <span>
                          {hasDraft && task.status === 'not_started'
                            ? 'Tiếp tục làm bài'
                            : task.actionLabel}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* #339 Drag-and-Snap Quick Launch Shelf */}
            <LucianSnapCarousel
              title="Kệ Học liệu Mở nhanh"
              subtitle="Kéo lướt sang ngang để mở nhanh Đọc mở rộng, Đọc nhanh Speed Lab & Trò chơi Từ vựng"
              items={carouselShelfItems}
              getKey={(item) => item.id}
              renderItem={(item) => (
                <div className="lucian-card p-5 h-full flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full text-[12px] font-bold border ${item.badgeClass}`}
                    >
                      {item.kindLabel}
                    </span>
                    <h4 className="text-[16.5px] font-extrabold text-[var(--ux-ink)] leading-snug line-clamp-2">
                      {item.title}
                    </h4>
                    <p className="text-[13.5px] text-[var(--ux-ink-2)] leading-relaxed">
                      {item.subtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={item.onOpen}
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[var(--ux-surface-2)] hover:bg-[var(--ux-accent)] text-[var(--ux-ink)] hover:text-white text-[13.5px] font-bold transition-colors"
                  >
                    {item.actionLabel} →
                  </button>
                </div>
              )}
            />

            {/* #271 Filterable Teacher Feedback & Submission History Timeline */}
            <LucianFilterTimeline
              title="Nhật ký Nhận xét Giáo viên & Lịch sử nộp bài"
              subtitle="Lọc mượt các bài đã nộp và góp ý sửa bài (Redo) từ Giáo viên"
              filters={[
                { id: 'all', label: 'Tất cả', count: feedbackTimelineItems.length },
                {
                  id: 'redo',
                  label: 'Cần sửa Redo',
                  count: feedbackTimelineItems.filter((i) =>
                    i.categories.includes('redo')
                  ).length,
                },
                {
                  id: 'exam',
                  label: 'Đề thi',
                  count: feedbackTimelineItems.filter((i) =>
                    i.categories.includes('exam')
                  ).length,
                },
                {
                  id: 'writing',
                  label: 'Writing & Clinic',
                  count: feedbackTimelineItems.filter((i) =>
                    i.categories.includes('writing')
                  ).length,
                },
                {
                  id: 'speaking',
                  label: 'Speaking',
                  count: feedbackTimelineItems.filter((i) =>
                    i.categories.includes('speaking')
                  ).length,
                },
              ]}
              activeFilter={timelineFilter}
              onFilterChange={setTimelineFilter}
              items={feedbackTimelineItems}
              emptyMessage="Chưa có lịch sử nộp bài hoặc nhận xét giáo viên nào."
            />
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
                    isPreviewMode={isPreviewMode}
                    embeddedStudent={{
                      id: hubData.student.id,
                      name: hubData.student.name,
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
              <VocabArcadeTab
                cards={hubData.vocab_cards}
                pin={activePin}
                isPreviewMode={isPreviewMode}
                gameSessions={hubData.recent_game_sessions}
                onSessionSaved={handleSessionSaved}
                onReviewMissedInFlashcard={handleReviewMissedInFlashcard}
                onNotify={onNotify}
              />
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
                onChange={(sub) => setActiveTab(sub)}
              />
            </div>

            {activeTab === 'reading' ? (
              <StudentReadingTab
                student={{
                  id: hubData.student.id,
                  name: hubData.student.name,
                }}
                pin={activePin}
                isPreviewMode={isPreviewMode}
                initialBookId={readingFocusBookId}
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
                  isPreviewMode={isPreviewMode}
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
                  isPreviewMode={isPreviewMode}
                  initialSection={writingInitialSection}
                  initialClinicId={writingInitialClinicId}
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
                  isPreviewMode={isPreviewMode}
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
    </div>
  );
};
