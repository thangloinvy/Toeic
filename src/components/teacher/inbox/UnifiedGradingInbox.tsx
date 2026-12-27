import { StudentOutstandingWork } from './StudentOutstandingWork';
import { classDistributionIndex, indexProgress, studentWork, type MatrixTaskColumn } from '../../../utils/classProgressMatrix';
import '../teacherContextWorkbench.css';
import type { QueueFilters, QueueSortOrder, TeacherQueueResult } from '../../../services/modules/teacherGradingQueue';
import { useGradingDetails } from '../../../hooks/useGradingDetails';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ClipboardCheck,
  Copy,
  FileCheck2,
  Flag,
  Headphones,
  Inbox,
  LayoutGrid,
  Mic,
  MoreHorizontal,
  PenTool,
  RefreshCw,
  RotateCcw,
  Search,
  SearchX,
  SlidersHorizontal,
  Stethoscope,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  AssignmentTrack,
  ClassRecord,
  ErrorBankRecord,
  ErrorRedoTaskRecord,
  ErrorTag,
  ListeningRedoWithSubmission,
  NotifyStudentFeedbackInput,
  PROGRESS_STATUS_META,
  ReadingManualEvaluationEntry,
  ReadingSubmissionRecord,
  ScoreCheckpointRecord,
  StudentFeedbackNotificationRecord,
  VocabCardRecord,
  WorkspaceSnapshot,
  isReadingFeedbackModule,
  isTestStudentAccount,
} from '../../../types';
import type { ClassroomProgressStatus, TeacherTab } from '../../../types';
import { TRACK_META } from '../../../types/classTrack';
import { dataService } from '../../../services/dataService';
import { isLiveSupabaseMode } from '../../../services/supabaseClient';
import { issueReportService } from '../../../services/modules/issueReportService';
import type { TeacherInboxModuleData } from '../../../hooks/useTeacherInboxData';
import { getLocalReviewedMap, type ReviewableInboxModule } from '../../../services/modules/inboxReviewService';
import {
  resolveExamProgressStatus,
  resolveReadingMatrixProgressStatus,
} from '../../../utils/progressStatusHelpers';
import { OPEN_ENDED_READING_TYPES } from '../../../utils/pendingGradingAuditor';
import { isManualReadingGradingMode } from '../../../types';
import { evaluateTaskForClassMatrix } from '../../../services/modules/classTrackService';
import {
  extractReadingFeedbackPreview,
  feedbackReceiptService,
} from '../../../services/modules/feedbackReceiptService';
import { summarizeListeningRedoStats } from '../../../services/modules/listeningRedoService';
import {
  formatCompactWaitDurationVi,
  isNeedsTeacherAction,
  normalizeInboxSearchText,
  type InboxReviewState,
  type InboxSkillType,
  type UnifiedInboxItem,
} from '../../../utils/inboxClassifier';
import {
  getReadingWorkflowMeta,
  setReadingWorkflowMeta,
} from '../../../utils/readingFeedbackCodec';
import {
  READING_SECTION_REVIEWED_KEY,
  setActivityExplicitlyGraded,
} from '../../../utils/pendingGradingAuditor';
import { buildStudentHubLink } from '../../../utils/routing';
import { buildReadingRedoZaloMessage } from '../../../utils/targetedRedoQuickBuilder';
import { AnalyzedAnswerRow } from '../../../utils/reporting';
import { formatDateVi } from '../../../utils/srs';
import { ConfirmModal } from '../../ui/ConfirmModal';
import { Modal } from '../../ui/Modal';
import { Badge } from '../../ui/badge';
import { SpotlightCard } from '../../ui/magic';
import { QuickAddVocabDraft, QuickAddVocabModal } from '../../vocab/QuickAddVocabModal';
import { SubmissionReportView } from '../SubmissionReportView';
import { TeacherReadingGradingModal } from '../reading/TeacherReadingGradingModal';
import {
  emptyReadingGradeDraft, getReadingGradeDraftKey, persistReadingGradeDraft, preserveNewReadingGrade,
  readingGradeFromSubmission, readingGradeRevision, sameReadingGrade, type ReadingGradeDraft,
} from '../reading/readingGradeDraft';
import { formatReadingAdvanceSummary } from '../reading/readingGradingStatus';
import { formatPriorityReadingCta } from '../../../utils/readingGradingStudioModel';
import { TeacherGradingDesk } from './TeacherGradingDesk';
import { TeacherMomentumAlertsStrip } from '../TeacherMomentumAlertsStrip';
import { TeacherIssueReportsPanel } from './TeacherIssueReportsPanel';
import { FeedbackReceiptBadge } from '../FeedbackReceiptBadge';
import {
  FcElasticTabs,
  FcPagination,
} from '../../ui/patterns';
import './teacherInbox.css';

interface UnifiedGradingInboxProps {
  teacherId: string;
  workspace: WorkspaceSnapshot;
  moduleData: TeacherInboxModuleData;
  inboxItems: UnifiedInboxItem[];
  queueController?: {
    data?: TeacherQueueResult;
    filters?: QueueFilters | null;
    setFilters: (filters: QueueFilters) => void;
    setMatrix: (active: boolean) => void;
    failed: boolean;
  };
  matrixFailed?: boolean;
  loadingModules: boolean;
  selectedClassId: string | 'all';
  selectedTrack: AssignmentTrack | 'all';
  onSelectClass?: (classId: string | 'all') => void;
  onClearFilters: () => void;
  onNavigateTab: (tab: TeacherTab) => void;
  onOpenWritingClinic?: () => void;
  onOpenWritingSubmission?: (submissionId: string) => void;
  onOpenClinicSubmission?: (submissionId: string) => void;
  onOpenSpeakingSubmission?: (submissionId: string) => void;
  onRefresh: (scope?: 'reading') => void;
  onMarkReviewed: (submissionId: string, teacherFeedback?: string) => Promise<void>;
  onMarkItemReviewed: (
    module: ReviewableInboxModule,
    submissionId: string,
    teacherFeedback?: string
  ) => Promise<void>;
  onBatchMarkReviewed?: (
    items: Array<{ module: ReviewableInboxModule; submissionId: string }>
  ) => Promise<void>;
  onDeleteSubmission?: (submissionId: string) => Promise<void>;
  onUpdateErrorItem: (id: string, patch: Partial<ErrorBankRecord>) => Promise<void>;
  onCreateErrorItemFromRow: (
    studentId: string,
    row: AnalyzedAnswerRow,
    tag?: ErrorTag
  ) => Promise<void>;
  onOpenErrorBankForStudent?: (studentId: string, questionIds?: string[]) => void;
  onSaveVocabCard?: (
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string }
  ) => Promise<void>;
  onQuestionsScriptsUpdated?: (patchByQuestionId: Record<string, string>) => void;
  onPendingTotalChange?: (count: number) => void;
  initialViewMode?: 'inbox' | 'matrix' | 'issues';
  onInitialViewModeConsumed?: () => void;
  initialExamSubmissionId?: string | null;
  onInitialExamSubmissionConsumed?: () => void;
  initialStudentFilterId?: string | null;
  onInitialStudentFilterConsumed?: () => void;
  onOpenIssuesCountChange?: (count: number) => void;
  onMarkFollowupSeen?: (notificationId: string) => Promise<void> | void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

type InboxStatusTab = 'needs_action' | InboxReviewState | 'partially_graded' | 'all';
type InboxSkillFilter = 'all' | InboxSkillType;

const SKILL_BADGE_META: Record<
  InboxSkillType,
  { label: string; icon: React.ComponentType<{ className?: string }>; cls: string }
> = {
  exam: { label: 'Đề thi', icon: FileCheck2, cls: 'bg-fc-workspace text-fc-text' },
  reading: { label: 'Đọc mở rộng', icon: BookOpen, cls: 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]' },
  writing: { label: 'Writing', icon: PenTool, cls: 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]' },
  structure_clinic: {
    label: 'Cấu trúc câu',
    icon: Stethoscope,
    cls: 'bg-fc-success-bg text-fc-success-ink',
  },
  speaking: { label: 'Speaking', icon: Mic, cls: 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]' },
  listening_redo: {
    label: 'Nghe 2 bước',
    icon: Headphones,
    cls: 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]',
  },
  error_redo: {
    label: 'Làm lại câu yếu',
    icon: RotateCcw,
    cls: 'bg-fc-selected text-fc-pressed',
  },
  speed_reading: { label: 'Đọc nhanh', icon: Zap, cls: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]' },
  video_worksheet: { label: 'Video Worksheet', icon: FileCheck2, cls: 'bg-fc-selected text-fc-pressed' },
};

const INBOX_STATUS_LABELS: Record<InboxStatusTab, string> = {
  needs_action: 'Đang chờ chấm',
  needs_manual_grading: 'Chấm tay',
  needs_homework_review: 'Kiểm tra',
  partially_graded: 'Chấm dở',
  waiting_student_redo: 'Chờ làm lại',
  reviewed_completed: 'Đã chấm xong',
  all: 'Tất cả trạng thái',
};

const QUEUE_SORT_OPTIONS: Array<{ value: QueueSortOrder; label: string }> = [
  { value: 'priority', label: 'Ưu tiên chấm' },
  { value: 'oldest', label: 'Chờ lâu nhất' },
  { value: 'newest', label: 'Mới nộp nhất' },
  { value: 'student', label: 'Tên học sinh' },
];

const SKILL_FILTER_ORDER: InboxSkillFilter[] = [
  'all',
  'exam',
  'reading',
  'writing',
  'structure_clinic',
  'speaking',
  'listening_redo',
  'error_redo',
  'speed_reading',
  'video_worksheet',
];

export const UnifiedGradingInbox: React.FC<UnifiedGradingInboxProps> = ({
  teacherId,
  workspace,
  moduleData,
  inboxItems,
  queueController,
  loadingModules,
  matrixFailed,
  selectedClassId,
  selectedTrack,
  onSelectClass,
  onClearFilters,
  onNavigateTab,
  onOpenWritingClinic,
  onOpenWritingSubmission,
  onOpenClinicSubmission,
  onOpenSpeakingSubmission,
  onRefresh,
  onMarkReviewed,
  onMarkItemReviewed,
  onBatchMarkReviewed: _onBatchMarkReviewed,
  onDeleteSubmission,
  onUpdateErrorItem,
  onCreateErrorItemFromRow,
  onOpenErrorBankForStudent,
  onSaveVocabCard,
  onQuestionsScriptsUpdated,
  onPendingTotalChange,
  initialViewMode,
  onInitialViewModeConsumed,
  initialExamSubmissionId,
  onInitialExamSubmissionConsumed,
  initialStudentFilterId,
  onInitialStudentFilterConsumed,
  onOpenIssuesCountChange,
  onMarkFollowupSeen,
  onNotify,
}) => {
  const {
    writingTasks,
    writingSubs,
    speakingTasks,
    speakingSubs,
    speedTasks,
    speedAttempts,
    clinics,
    clinicSubs,
    listeningRedos,
    errorRedos = [],
  } = moduleData;
  const feedbackReceipts = queueController?.data?.receipts ?? moduleData.feedbackReceipts;

  const [viewMode, setViewMode] = useState<'inbox' | 'matrix' | 'issues'>(
    initialViewMode ?? 'inbox'
  );
  const setMatrix = queueController?.setMatrix;
  useEffect(() => {
    if (viewMode !== 'matrix' || !setMatrix) return;
    setMatrix(true);
    return () => setMatrix(false);
  }, [viewMode, setMatrix]);
  const matrixExams = queueController ? moduleData.matrixExams : workspace.submissions;
  const matrixReading = queueController ? moduleData.matrixReading : workspace.readingSubmissions;
  const localReviewedMap = useMemo(
    () => getLocalReviewedMap(),
    [matrixExams, matrixReading, inboxItems]
  );
  const [openIssuesCount, setOpenIssuesCount] = useState<number>(0);

  useEffect(() => {
    if (initialViewMode) {
      setViewMode(initialViewMode);
      onInitialViewModeConsumed?.();
    }
  }, [initialViewMode, onInitialViewModeConsumed]);

  useEffect(() => {
    void issueReportService
      .getOpenCount()
      .then((count) => {
        setOpenIssuesCount(count);
        onOpenIssuesCountChange?.(count);
      })
      .catch(() => undefined);
  }, [onOpenIssuesCountChange]);

  const [inboxSurface, setInboxSurface] = useState<'priority' | 'queue'>('priority');
  const [queueSearch, setQueueSearch] = useState('');
  const [debouncedQueueSearch, setDebouncedQueueSearch] = useState('');
  const [sortBy, setSortBy] = useState<QueueSortOrder>('priority');
  const queueSearchField = React.useRef<HTMLInputElement>(null);
  const queueFiltersSummary = React.useRef<HTMLElement>(null);
  const filtersDetailsRef = React.useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      const el = filtersDetailsRef.current;
      if (el?.open && !el.contains(e.target as Node)) {
        el.open = false;
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const el = filtersDetailsRef.current;
      if (e.key === 'Escape' && el?.open) {
        el.open = false;
        queueFiltersSummary.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);
  const [expandedQueueItem, setExpandedQueueItem] = useState<string | null>(null);
  const [previewQueueId, setPreviewQueueId] = useState<string | null>(null);
  const [focusRow, setFocusRow] = useState<string | null>(null);
  const [savingExamReview, setSavingExamReview] = useState(false);
  const deskOrigin = React.useRef<HTMLElement | null>(null);
  const [statusTab, setStatusTab] = useState<InboxStatusTab>('needs_action');
  const [skillFilter, setSkillFilter] = useState<InboxSkillFilter>('all');
  const [bookFilter, setBookFilter] = useState<string>('all');
  const [deskRailCollapsed, setDeskRailCollapsed] = useState<boolean>(false);
  const [onlyUnseenFeedback, setOnlyUnseenFeedback] = useState<boolean>(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQueueSearch(queueSearch.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [queueSearch]);
  const toggleUnseenFeedback = () => {
    setOnlyUnseenFeedback(!onlyUnseenFeedback);
    if (!onlyUnseenFeedback && statusTab === 'needs_action') setStatusTab('all');
  };
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [showDemoItems, setShowDemoItems] = useState<boolean>(false);
  const [inboxPage, setInboxPage] = useState(1);
  const [homeworkQuickNotes, setHomeworkQuickNotes] = useState<Record<string, string>>({});
  const [approvingItemId, setApprovingItemId] = useState<string | null>(null);

  const [selectedExamSubmissionId, setSelectedExamSubmissionId] = useState<
    string | null
  >(null);

  useEffect(() => {
    if (initialExamSubmissionId) {
      setViewMode('inbox');
      setSelectedExamSubmissionId(initialExamSubmissionId);
      onInitialExamSubmissionConsumed?.();
    }
  }, [initialExamSubmissionId, onInitialExamSubmissionConsumed]);

  useEffect(() => {
    if (initialStudentFilterId) {
      setViewMode('inbox');
      setStatusTab('needs_action');
      setSkillFilter('all');
      setSelectedStudentId(initialStudentFilterId);
      const targetStu = workspace.students.find((s) => s.id === initialStudentFilterId);
      if (isTestStudentAccount(targetStu)) {
        setShowDemoItems(true);
      }
      onInitialStudentFilterConsumed?.();
    }
  }, [initialStudentFilterId, workspace.students, onInitialStudentFilterConsumed]);
  const [deleteExamSubTarget, setDeleteExamSubTarget] = useState<string | null>(
    null
  );
  const [selectedListeningRedo, setSelectedListeningRedo] =
    useState<ListeningRedoWithSubmission | null>(null);
  const [selectedErrorRedo, setSelectedErrorRedo] =
    useState<ErrorRedoTaskRecord | null>(null);

  // Inline Reading Grading Modal state
  const [activeReadingGradeItem, setActiveReadingGradeItem] =
    useState<UnifiedInboxItem | null>(null);
  const [readingDraft, setReadingDraft] = useState<ReadingGradeDraft>(emptyReadingGradeDraft);
  const draftRef = React.useRef(readingDraft);
  const [savingReadingReview, setSavingReadingReview] = useState(false);
  const readingWriteLock = React.useRef(false);
  const openReadingId = React.useRef<string | null>(null);
  const readingWriteTarget = React.useRef<'server' | 'demo'>('demo');
  const readingLocalTimer = React.useRef<number | null>(null);
  const readingDrafts = React.useRef(new Map<string, ReadingGradeDraft>());
  const confirmedReading = React.useRef(new Map<string, { row: ReadingSubmissionRecord; target: 'server' | 'demo' }>());
  const [localGrade, setLocalGrade] = useState<{ id: string; revision: string; restored?: boolean } | null>(null);
  const [readingAdvanceNotice, setReadingAdvanceNotice] = useState<{
    to: string;
    text: string;
    previousItem: UnifiedInboxItem;
    previousStudentName: string;
  } | null>(null);
  const [examAdvanceNotice, setExamAdvanceNotice] = useState<{
    to: string;
    text: string;
    previousSubId: string;
    previousStudentName: string;
  } | null>(null);
  const [failedNotifRetry, setFailedNotifRetry] = useState<{
    input: NotifyStudentFeedbackInput;
    studentName: string;
    message: string;
    retrying: boolean;
  } | null>(null);
  const [readingFailures, setReadingFailures] = useState<Record<string, string | undefined>>({});
  function updateReadingDraft(draft: ReadingGradeDraft) {
    draftRef.current = draft;
    setReadingDraft(draft);
  }
  const changeReadingFeedback = (feedbackDraft: string) => updateReadingDraft({ ...draftRef.current, feedbackDraft });
  function changeReadingField<K extends 'itemNotesDraft' | 'manualEvaluationsDraft'>(
    field: K, value: ReadingGradeDraft[K] | ((current: ReadingGradeDraft[K]) => ReadingGradeDraft[K])
  ) {
    const next = typeof value === 'function' ? value(draftRef.current[field]) : value;
    updateReadingDraft({ ...draftRef.current, [field]: next });
  }
  const [quickVocabDraft, setQuickVocabDraft] =
    useState<QuickAddVocabDraft | null>(null);

  // Class Matrix selector & anti-overload controls
  const activeClasses = useMemo(
    () => (workspace.classes ?? []).filter((c) => !c.is_archived),
    [workspace.classes]
  );
  const [matrixClassId, setMatrixClassId] = useState<string>('');
  const [includeIndividualTasks, setIncludeIndividualTasks] = useState(true);
  const [matrixTimeScope, setMatrixTimeScope] = useState<
    'active' | 'last_14d' | 'last_30d' | 'overdue_or_missing' | 'all'
  >('active');
  const [matrixSkillFilter, setMatrixSkillFilter] = useState<
    'all' | 'writing_clinic' | 'speaking' | 'speed_reading' | 'exam' | 'reading' | 'listening_redo' | 'error_redo' | 'video_worksheet'
  >('all');
  const [matrixSearch, setMatrixSearch] = useState('');
  const [matrixPage, setMatrixPage] = useState(0);

  useEffect(() => {
    if (selectedClassId !== 'all') {
      setMatrixClassId(selectedClassId);
    } else {
      setMatrixClassId(current => activeClasses.some(c => c.id === current) ? current : activeClasses[0]?.id ?? '');
    }
  }, [selectedClassId, activeClasses]);

  useEffect(() => {
    setMatrixPage(0);
  }, [
    matrixClassId,
    includeIndividualTasks,
    matrixTimeScope,
    matrixSkillFilter,
    matrixSearch,
  ]);

  const studentMap = useMemo(
    () => new Map(workspace.students.map((s) => [s.id, s])),
    [workspace.students]
  );
  const filters = useMemo<QueueFilters>(() => ({
    classId: selectedClassId, track: selectedTrack, studentId: selectedStudentId,
    showTests: showDemoItems, skill: skillFilter, status: statusTab, unseen: onlyUnseenFeedback, page: inboxPage,
    search: debouncedQueueSearch || undefined,
    sort: sortBy !== 'priority' ? sortBy : undefined,
  }), [selectedClassId, selectedTrack, selectedStudentId, showDemoItems, skillFilter, statusTab, onlyUnseenFeedback, inboxPage, debouncedQueueSearch, sortBy]);
  const setServerFilters = queueController?.setFilters;
  useEffect(() => { setServerFilters?.(filters); }, [setServerFilters, filters]);
  const server = queueController?.filters === filters ? queueController.data : undefined;
  const localItems = useMemo(() => setServerFilters ? [] : inboxItems, [setServerFilters, inboxItems]);

  const classMemberStudentIds = useMemo(() => {
    if (selectedClassId === 'all') return null;
    return new Set(
      (workspace.classMembers ?? [])
        .filter((m) => m.class_id === selectedClassId)
        .map((m) => m.student_id)
    );
  }, [workspace.classMembers, selectedClassId]);

  const matchesTrackFilter = (track: string): boolean => {
    if (selectedTrack === 'all' || selectedTrack === 'speed_reading') return true;
    if (track === 'general') return true;
    return track === selectedTrack;
  };

  // Real items vs Demo toggle counts
  const localGlobalCount = useMemo(
    () =>
      localItems.filter(
        (item) => !item.isDemoStudent && isNeedsTeacherAction(item.reviewState)
      ).length,
    [localItems]
  );

  const realNeedsActionGlobalCount = queueController?.data?.globalPending ?? localGlobalCount;
  useEffect(() => {
    onPendingTotalChange?.(realNeedsActionGlobalCount);
  }, [realNeedsActionGlobalCount, onPendingTotalChange]);

  // Class + Track scoped items (before Demo & Student filters)
  const classAndTrackScopedItems = useMemo(() => {
    return localItems.filter((item) => {
      if (classMemberStudentIds && !classMemberStudentIds.has(item.studentId)) {
        return false;
      }
      return matchesTrackFilter(item.track);
    });
  }, [localItems, classMemberStudentIds, selectedTrack]);

  const localDemoCount = useMemo(
    () => classAndTrackScopedItems.filter((i) => i.isDemoStudent).length,
    [classAndTrackScopedItems]
  );

  const visibleScopeItems = useMemo(
    () =>
      showDemoItems
        ? classAndTrackScopedItems
        : classAndTrackScopedItems.filter((i) => !i.isDemoStudent),
    [classAndTrackScopedItems, showDemoItems]
  );

  // Items pending outside the currently filtered Class / Track
  const localOutside = useMemo(() => {
    if (selectedClassId === 'all' && selectedTrack === 'all') {
      return { count: 0, sampleNames: [] as string[] };
    }
    const inCurrentIds = new Set(visibleScopeItems.map((i) => i.id));
    const hidden = localItems.filter(
      (item) =>
        (showDemoItems || !item.isDemoStudent) &&
        isNeedsTeacherAction(item.reviewState) &&
        !inCurrentIds.has(item.id)
    );
    const names = Array.from(new Set(hidden.map((i) => i.studentName))).slice(0, 3);
    return { count: hidden.length, sampleNames: names };
  }, [
    localItems,
    visibleScopeItems,
    selectedClassId,
    selectedTrack,
    showDemoItems,
  ]);
  const hiddenDemoCount = server?.hiddenTests ?? localDemoCount;
  const otherScopePendingMeta = server ? { count: server.outside, sampleNames: server.sampleNames } : localOutside;
  const otherScopeNeedsActionCount = otherScopePendingMeta.count;

  // Student-filtered items within class/track/demo scope
  const studentScopedItems = useMemo(() => {
    if (!selectedStudentId) return visibleScopeItems;
    return visibleScopeItems.filter((i) => i.studentId === selectedStudentId);
  }, [visibleScopeItems, selectedStudentId]);

  // Clear selectedStudentId if student no longer exists in scope
  useEffect(() => {
    if (
      selectedStudentId &&
      (setServerFilters ? server?.hasStudent === false : !visibleScopeItems.some((i) => i.studentId === selectedStudentId))
    ) {
      setSelectedStudentId(null);
    }
  }, [selectedStudentId, visibleScopeItems, setServerFilters, server]);

  // Tier 2 Per-Skill Pending Badges (in current class/track/demo/student scope)
  const skillBadges = useMemo(() => {
    if (server) return new Map(Object.entries(server.badges));
    const map = new Map<
      InboxSkillFilter,
      { pending: number; hasManual: boolean; total: number }
    >();
    for (const sk of SKILL_FILTER_ORDER) {
      map.set(sk, { pending: 0, hasManual: false, total: 0 });
    }
    for (const item of studentScopedItems) {
      const cur = map.get(item.skill)!;
      cur.total += 1;
      const allCur = map.get('all')!;
      allCur.total += 1;
      if (isNeedsTeacherAction(item.reviewState)) {
        cur.pending += 1;
        allCur.pending += 1;
        if (item.reviewState === 'needs_manual_grading') {
          cur.hasManual = true;
          allCur.hasManual = true;
        }
      }
    }
    return map;
  }, [studentScopedItems, server]);

  const findReceiptForItem = useMemo(() => {
    return (item: UnifiedInboxItem): StudentFeedbackNotificationRecord | null => {
      return (
        feedbackReceipts.find((r) => {
          if (r.student_id !== item.studentId) return false;
          if (item.skill === 'reading') {
            return (
              isReadingFeedbackModule(r.module_type) &&
              (r.source_id === item.readingSubmission?.id ||
                r.source_id === item.rawSubmissionId ||
                (item.readingSection && r.section_key === item.readingSection.id))
            );
          }
          if (item.skill === 'structure_clinic') {
            return (
              r.module_type === 'structure_clinic' &&
              (r.section_key === item.rawSubmissionId ||
                r.source_id === item.rawSubmissionId ||
                r.source_id === item.clinicSubmissionId)
            );
          }
          return (
            r.module_type === item.skill &&
            r.source_id === item.rawSubmissionId
          );
        }) ?? null
      );
    };
  }, [feedbackReceipts]);

  const localUnseenCount = useMemo(
    () =>
      studentScopedItems.filter((item) => {
        const rec = findReceiptForItem(item);
        return Boolean(rec && !rec.seen_at);
      }).length,
    [studentScopedItems, findReceiptForItem]
  );

  // Final 2D Filtered Items (Tier 1 x Tier 2 + optional unseen feedback + cross-page search)
  const normalizedQueueQuery = useMemo(
    () => normalizeInboxSearchText(queueSearch),
    [queueSearch]
  );

  const scopedItems = useMemo(() => {
    return studentScopedItems.filter((item) => {
      if (skillFilter !== 'all' && item.skill !== skillFilter) return false;
      if (onlyUnseenFeedback) {
        const rec = findReceiptForItem(item);
        if (!rec || rec.seen_at) return false;
      }
      if (normalizedQueueQuery) {
        const haystack = normalizeInboxSearchText(`${item.studentName} ${item.title}`);
        if (!haystack.includes(normalizedQueueQuery)) return false;
      }
      return true;
    });
  }, [studentScopedItems, skillFilter, onlyUnseenFeedback, findReceiptForItem, normalizedQueueQuery]);

  // Base count before search (used to distinguish empty search vs empty scope)
  const preSearchCountInScope = useMemo(() => {
    if (server) return server.counts.all;
    return studentScopedItems.filter((item) => {
      if (skillFilter !== 'all' && item.skill !== skillFilter) return false;
      if (onlyUnseenFeedback) {
        const rec = findReceiptForItem(item);
        if (!rec || rec.seen_at) return false;
      }
      return true;
    }).length;
  }, [server, studentScopedItems, skillFilter, onlyUnseenFeedback, findReceiptForItem]);

  // Context needs-action items & Digest summary grouped by student
  const contextNeedsActionItems = useMemo(
    () => scopedItems.filter((i) => isNeedsTeacherAction(i.reviewState)),
    [scopedItems]
  );

  const unseenFeedbackCountInScope = server?.unseenCount ?? localUnseenCount;
  const digestStudents = useMemo(() => {
    if (server) return server.digest.map(entry => ({
      ...entry,
      summaryText: Object.entries(entry.skills)
        .map(([sk, cnt]) => `${cnt} ${SKILL_BADGE_META[sk as InboxSkillType].label}`).join(', '),
    }));
    const byStudent = new Map<
      string,
      {
        studentId: string;
        studentName: string;
        isTestStudent: boolean;
        total: number;
        skills: Map<InboxSkillType, number>;
      }
    >();
    for (const item of contextNeedsActionItems) {
      const entry = byStudent.get(item.studentId) ?? {
        studentId: item.studentId,
        studentName: item.studentName,
        isTestStudent: item.isTestStudent || item.isDemoStudent,
        total: 0,
        skills: new Map<InboxSkillType, number>(),
      };
      entry.total += 1;
      entry.skills.set(item.skill, (entry.skills.get(item.skill) ?? 0) + 1);
      byStudent.set(item.studentId, entry);
    }
    return Array.from(byStudent.values())
      .sort((a, b) => b.total - a.total)
      .map((entry) => ({
        ...entry,
        summaryText: Array.from(entry.skills.entries())
          .map(([sk, cnt]) => `${cnt} ${SKILL_BADGE_META[sk].label}`)
          .join(', '),
      }));
  }, [contextNeedsActionItems, server]);

  // Tier 1 Status Counts (respecting Class, Track, Demo, Student & Search filters)
  const tier1Counts = useMemo(() => {
    if (server) {
      return {
        needs_action: server.counts.needs_action,
        needs_manual_grading: server.counts.needs_manual_grading,
        needs_homework_review: server.counts.needs_homework_review,
        partially_graded: server.counts.partially_graded ?? 0,
        waiting_student_redo: server.counts.waiting_student_redo,
        reviewed_completed: server.counts.reviewed_completed,
        all: server.counts.all,
      };
    }
    let manual = 0;
    let homework = 0;
    let partial = 0;
    let redo = 0;
    let done = 0;
    for (const item of scopedItems) {
      if (isNeedsTeacherAction(item.reviewState) && item.isPartial) partial += 1;
      if (item.reviewState === 'needs_manual_grading') manual += 1;
      else if (item.reviewState === 'needs_homework_review') homework += 1;
      else if (item.reviewState === 'waiting_student_redo') redo += 1;
      else done += 1;
    }
    return {
      needs_action: manual + homework,
      needs_manual_grading: manual,
      needs_homework_review: homework,
      partially_graded: partial,
      waiting_student_redo: redo,
      reviewed_completed: done,
      all: scopedItems.length,
    };
  }, [scopedItems, server]);

  const compareQueueItems = React.useCallback(
    (a: UnifiedInboxItem, b: UnifiedInboxItem) => {
      if (sortBy === 'oldest') {
        return a.submittedAt.localeCompare(b.submittedAt) || a.id.localeCompare(b.id);
      }
      if (sortBy === 'newest') {
        return b.submittedAt.localeCompare(a.submittedAt) || a.id.localeCompare(b.id);
      }
      if (sortBy === 'student') {
        return (
          a.studentName.localeCompare(b.studentName, 'vi') ||
          Number(b.reviewState === 'needs_manual_grading') -
            Number(a.reviewState === 'needs_manual_grading') ||
          b.submittedAt.localeCompare(a.submittedAt)
        );
      }
      const priorityRank = (st: InboxReviewState) =>
        st === 'needs_manual_grading'
          ? 1
          : st === 'needs_homework_review'
            ? 2
            : st === 'waiting_student_redo'
              ? 3
              : 4;
      return (
        priorityRank(a.reviewState) - priorityRank(b.reviewState) ||
        b.submittedAt.localeCompare(a.submittedAt) ||
        a.id.localeCompare(b.id)
      );
    },
    [sortBy]
  );

  const localFilteredItems = useMemo(() => {
    const base =
      statusTab === 'all'
        ? scopedItems
        : statusTab === 'needs_action'
          ? contextNeedsActionItems
          : statusTab === 'partially_graded'
            ? contextNeedsActionItems.filter((i) => Boolean(i.isPartial))
            : scopedItems.filter((i) => i.reviewState === statusTab);
    return [...base].sort(compareQueueItems);
  }, [scopedItems, statusTab, contextNeedsActionItems, compareQueueItems]);
  const advanceCandidates = server?.next ?? localFilteredItems;

  const openedAt = React.useRef(0);
  const [examTimes, setExamTimes] = useState<number[]>([]);
  useEffect(() => {
    if (selectedExamSubmissionId) openedAt.current = performance.now();
  }, [selectedExamSubmissionId]);
  const [reviewTimes, setReviewTimes] = useState<number[]>([]);
  const sortedTimes = [...reviewTimes, ...examTimes].sort((a,b) => a - b);
  const middle = Math.floor(sortedTimes.length / 2);
  const medianSeconds = sortedTimes.length % 2 ? sortedTimes[middle]
    : Math.round((sortedTimes[middle - 1] + sortedTimes[middle]) / 2);
  const nextReading = advanceCandidates.find(item =>
    item.reviewState === 'needs_manual_grading' && item.readingSubmission && item.readingSection &&
    item.readingSubmission.id !== activeReadingGradeItem?.readingSubmission?.id &&
    studentMap.has(item.studentId));

  const readingSub = activeReadingGradeItem?.readingSubmission;
  const readingId = readingSub?.id;
  const latestConfirmation = readingId ? confirmedReading.current.get(readingId) : undefined;
  const readingBaseline = latestConfirmation?.row ?? readingSub;
  const readingDirty = readingBaseline ? !sameReadingGrade(readingDraft, readingGradeFromSubmission(readingBaseline)) : false;
  const readingRevision = readingGradeRevision(readingDraft);
  const localIsCurrent = localGrade?.id === readingId && localGrade?.revision === readingRevision;
  const readingFailure = readingId ? readingFailures[readingId] : undefined;
  const draftMessage = localIsCurrent ? 'Đã lưu nháp trên thiết bị này' : 'Thay đổi chưa lưu';
  const advanceMessage = readingAdvanceNotice?.to === readingId ? readingAdvanceNotice?.text : undefined;
  const readingSaveStatus = savingReadingReview
    ? { tone: 'pending' as const, text: readingWriteTarget.current === 'server' ? 'Đang lưu lên máy chủ…' : 'Đang lưu trong Demo…' }
    : readingFailure
      ? { tone: 'caution' as const, text: readingFailure + (readingDirty ? ' · ' + draftMessage : '') }
      : readingDirty
        ? { tone: localIsCurrent ? 'local' as const : 'caution' as const,
            text: (latestConfirmation?.target === 'server' ? 'Máy chủ đã lưu phiên bản trước · ' : advanceMessage ? advanceMessage + ' · ' : '') + draftMessage }
        : latestConfirmation
          ? { tone: 'confirmed' as const, text: latestConfirmation.target === 'server'
              ? 'Đã lưu trên máy chủ' : 'Đã xử lý bản chấm trong Demo' }
          : advanceMessage
            ? { tone: 'confirmed' as const, text: advanceMessage + ' · Bài này không có thay đổi chưa lưu' }
            : { tone: 'idle' as const, text: 'Không có thay đổi chưa lưu' };

  // Embedded studio owns its cache. The standalone Reading modal keeps its existing cache behavior.
  useEffect(() => {
    if (!readingId || !readingDirty) return;
    const timer = window.setTimeout(() => {
      if (draftRef.current !== readingDraft) return;
      const ok = persistReadingGradeDraft(readingId, readingDraft);
      setLocalGrade(prev => ok ? {
        id: readingId, revision: readingRevision, restored: prev?.id === readingId && prev.restored,
      } : null);
    }, 250);
    readingLocalTimer.current = timer;
    return () => window.clearTimeout(timer);
  }, [readingId, readingDirty, readingDraft, readingRevision]);

  useEffect(() => {
    if (!readingDirty && readingId && localGrade?.id === readingId) {
      clearReadingLocal(readingId);
      setLocalGrade(null);
    }
  }, [readingDirty, readingId, localGrade]);

  function clearReadingLocal(id: string) {
    readingDrafts.current.delete(id);
    try { window.localStorage.removeItem(getReadingGradeDraftKey(id)); } catch { /* optional storage */ }
  }

  // Flush before switching, even if the quiet local debounce has not yet fired.
  const flushReadingDraft = () => {
    if (!readingId || !readingBaseline) return;
    const draft = draftRef.current;
    if (sameReadingGrade(draft, readingGradeFromSubmission(readingBaseline))) {
      clearReadingLocal(readingId);
      return;
    }
    readingDrafts.current.set(readingId, draft);
    persistReadingGradeDraft(readingId, draft);
  };

  const handleOpenReadingGrading = (item: UnifiedInboxItem) => {
    const sub = item.readingSubmission;
    if (!sub) {
      onNavigateTab('reading');
      return;
    }
    openReadingId.current = sub.id;
    setReadingAdvanceNotice(null);
    const confirmed = confirmedReading.current.get(sub.id);
    const selected = confirmed && Date.parse(confirmed.row.updated_at) >= Date.parse(sub.updated_at) ? confirmed.row : sub;
    if (selected === sub && confirmed?.row !== sub) confirmedReading.current.delete(sub.id);
    const base = readingGradeFromSubmission(selected);
    let cached: ReadingGradeDraft | null = null;
    try {
      const raw = window.localStorage.getItem(getReadingGradeDraftKey(sub.id));
      const parsed = raw ? JSON.parse(raw) as Partial<ReadingGradeDraft> : null;
      if (parsed && typeof parsed.feedbackDraft === 'string' && parsed.itemNotesDraft &&
          typeof parsed.itemNotesDraft === 'object' && !Array.isArray(parsed.itemNotesDraft)) {
        cached = {
          feedbackDraft: parsed.feedbackDraft, itemNotesDraft: parsed.itemNotesDraft,
          manualEvaluationsDraft: parsed.manualEvaluationsDraft ?? base.manualEvaluationsDraft,
        };
      }
    } catch {
      // malformed or unavailable local storage is not evidence of a saved draft
    }
    const draft = readingDrafts.current.get(sub.id) ?? cached ?? base;
    updateReadingDraft(draft);
    const restored = cached !== null && !sameReadingGrade(base, draft);
    setLocalGrade(restored && cached && sameReadingGrade(cached, draft)
      ? { id: sub.id, revision: readingGradeRevision(draft), restored: true } : null);
    openedAt.current = performance.now();
    setActiveReadingGradeItem({ ...item, readingSubmission: selected });
  };

  const discardRestoredGrade = () => {
    if (!readingId || !readingBaseline) return;
    clearReadingLocal(readingId);
    setReadingFailures(prev => ({ ...prev, [readingId]: undefined }));
    updateReadingDraft(readingGradeFromSubmission(readingBaseline));
    setLocalGrade(null);
  };

  const handleSaveInlineReadingReview = async (options?: {
    advance?: boolean;
    redoRequired?: boolean;
    copyZalo?: boolean;
    markAllRemainingGraded?: boolean;
    keepPendingPartial?: boolean;
    overrideItemNotes?: Record<string, unknown>;
    manualEvaluations?: Record<string, ReadingManualEvaluationEntry>;
  }) => {
    const sub = activeReadingGradeItem?.readingSubmission;
    if (!sub || readingWriteLock.current) return;
    readingWriteLock.current = true;
    const sent = draftRef.current;
    const target = isLiveSupabaseMode() ? 'server' : 'demo';
    readingWriteTarget.current = target;
    setReadingFailures(prev => ({ ...prev, [sub.id]: undefined }));
    setSavingReadingReview(true);
    const redoRequired = Boolean(options?.redoRequired);
    const prevMeta = getReadingWorkflowMeta(sent.itemNotesDraft);
    const nowIso = new Date().toISOString();
    let workingNotes: Record<string, unknown> = {
      ...(options?.overrideItemNotes ?? sent.itemNotesDraft),
    };
    if (options?.markAllRemainingGraded) {
      for (const actId of activeReadingGradeItem?.readingAudit?.ungradedActivityIds ?? []) {
        workingNotes = setActivityExplicitlyGraded(workingNotes, actId, true);
      }
      workingNotes[READING_SECTION_REVIEWED_KEY] = nowIso;
    } else if (!options?.keepPendingPartial && activeReadingGradeItem?.readingAudit?.answeredOpenCount === 0) {
      workingNotes[READING_SECTION_REVIEWED_KEY] = nowIso;
    }

    const nextNotes = setReadingWorkflowMeta(workingNotes, {
      redo_required: redoRequired,
      requested_at: redoRequired ? nowIso : prevMeta?.requested_at,
      resolved_at: redoRequired ? undefined : nowIso,
    });
    const nextManualEvaluations =
      options?.manualEvaluations ?? sent.manualEvaluationsDraft;
    const gradingStatus = options?.keepPendingPartial ? 'pending_review' : 'teacher_graded';
    try {
      const saved = await dataService.reviewReadingSubmission({
        submissionId: sub.id,
        teacherFeedback: sent.feedbackDraft,
        teacherItemNotes: nextNotes,
        manualEvaluations: nextManualEvaluations,
        gradingStatus,
        redoRequired,
      });
      if (openReadingId.current !== sub.id) return;
      const acknowledged = readingGradeFromSubmission(saved);
      if (saved.id !== sub.id || (target === 'server' && (
        (!options?.keepPendingPartial && saved.status !== 'reviewed') ||
        saved.grading_status !== gradingStatus ||
        !sameReadingGrade(acknowledged, {
          feedbackDraft: sent.feedbackDraft.trim(), itemNotesDraft: nextNotes, manualEvaluationsDraft: nextManualEvaluations,
        })
      ))) {
        throw new Error('Chưa xác nhận được toàn bộ thay đổi. Bản nháp vẫn được giữ.');
      }

      const bookTitle = activeReadingGradeItem?.readingBookTitle;
      const secTitle = activeReadingGradeItem?.readingSection?.title;
      const prevStudentName =
        studentMap.get(sub.student_id)?.name ?? activeReadingGradeItem?.studentName ?? 'học sinh';
      let notifFailedMsg: string | null = null;

      // CRITICAL: Only publish actions send student notifications; temporary draft saves NEVER notify!
      if (!options?.keepPendingPartial) {
        const preview =
          extractReadingFeedbackPreview(sent.feedbackDraft, nextNotes) ||
          (redoRequired
            ? 'Thầy/cô yêu cầu em xem sửa lỗi & viết lại câu chuẩn.'
            : 'Thầy/cô đã chấm và nhận xét bài đọc mở rộng.');
        const notifTitle =
          bookTitle && secTitle
            ? `${bookTitle} · ${secTitle}`
            : activeReadingGradeItem?.title || secTitle || bookTitle || 'Đọc mở rộng';
        const notifInput: NotifyStudentFeedbackInput = {
          studentId: sub.student_id,
          moduleType: 'reading',
          sourceId: sub.id,
          containerId: activeReadingGradeItem?.readingBookId ?? sub.book_id,
          sectionKey: sub.section_id,
          title: notifTitle,
          summaryPreview: preview,
          requiresRedo: redoRequired,
        };
        try {
          await feedbackReceiptService.notifyStudentOfTeacherFeedback(notifInput);
          setFailedNotifRetry(null);
        } catch (notifErr) {
          notifFailedMsg =
            notifErr instanceof Error && notifErr.message
              ? notifErr.message
              : 'Không thể gửi thông báo cho học sinh.';
          setFailedNotifRetry({
            input: notifInput,
            studentName: prevStudentName,
            message: notifFailedMsg,
            retrying: false,
          });
        }
      }
      if (readingLocalTimer.current !== null) window.clearTimeout(readingLocalTimer.current);
      confirmedReading.current.set(sub.id, { row: saved, target });
      const latest = draftRef.current;
      if (!sameReadingGrade(sent, latest)) {
        // Do not close or advance a row while the teacher has unsent edits.
        const newer = preserveNewReadingGrade(sent, latest, acknowledged);
        updateReadingDraft(newer);
        const dirty = !sameReadingGrade(newer, acknowledged);
        if (dirty) {
          readingDrafts.current.set(sub.id, newer);
          setLocalGrade(persistReadingGradeDraft(sub.id, newer)
            ? { id: sub.id, revision: readingGradeRevision(newer) } : null);
        } else {
          clearReadingLocal(sub.id);
          setLocalGrade(null);
        }
        onRefresh('reading');
        return;
      }
      clearReadingLocal(sub.id);
      if (!options?.keepPendingPartial) {
        const seconds = Math.round((performance.now() - openedAt.current) / 1000);
        setReviewTimes(prev => [...prev.slice(-49), seconds]);
      }
      if (options?.copyZalo) {
        const targetStudent = studentMap.get(sub.student_id);
        const zaloMsg = buildReadingRedoZaloMessage({
          studentName: targetStudent?.name ?? activeReadingGradeItem?.studentName ?? 'em',
          studentPin: targetStudent?.pin_code,
          bookTitle: bookTitle ?? 'Đọc mở rộng',
          sectionTitle: secTitle ?? activeReadingGradeItem?.title ?? 'Bài đọc',
          feedback: sent.feedbackDraft,
          hubUrl: buildStudentHubLink(),
        });
        try {
          await navigator.clipboard?.writeText(zaloMsg);
        } catch {
          // non-blocking clipboard fallback
        }
      }
      if (options?.advance && nextReading?.readingSubmission) {
        const previousSnapshot: UnifiedInboxItem = {
          ...activeReadingGradeItem!,
          readingSubmission: saved,
        };
        const resultSummary = formatReadingAdvanceSummary(nextManualEvaluations, redoRequired);
        const nextStudentName =
          studentMap.get(nextReading.studentId)?.name ?? nextReading.studentName;
        handleOpenReadingGrading(nextReading);
        setReadingAdvanceNotice({
          to: nextReading.readingSubmission.id,
          previousItem: previousSnapshot,
          previousStudentName: prevStudentName,
          text:
            target === 'server'
              ? options?.copyZalo
                ? `Đã lưu bài chấm trước trên máy chủ: ${prevStudentName} (${resultSummary}, đã copy Zalo) → Đang mở ${nextStudentName}`
                : `Đã lưu bài chấm trước trên máy chủ: ${prevStudentName} (${resultSummary}) → Đang mở ${nextStudentName}`
              : `Đã lưu ${prevStudentName} (${resultSummary}) trong Demo → Đang mở ${nextStudentName}`,
        });
      } else if (notifFailedMsg) {
        onNotify(
          `Đã lưu bài của ${prevStudentName}, nhưng gửi thông báo thất bại: ${notifFailedMsg}`,
          'error'
        );
      } else {
        openReadingId.current = null;
        setActiveReadingGradeItem(null);
        onNotify(
          options?.keepPendingPartial
            ? `Đã lưu tạm bản nháp của ${prevStudentName} (chưa gửi thông báo cho học sinh).`
            : target === 'demo'
              ? `Đã trả bài ${prevStudentName} trong Demo.`
              : redoRequired
                ? (options?.copyZalo
                    ? `Đã yêu cầu ${prevStudentName} sửa lại & copy tin nhắn Zalo!`
                    : `Đã lưu yêu cầu ${prevStudentName} sửa lại.`)
                : `Đã trả bài và gửi phản hồi cho ${prevStudentName}.`,
          'success'
        );
      }
      onRefresh('reading');
    } catch (err) {
      const message = err instanceof Error && err.message ? 'Không lưu được: ' + err.message : 'Không lưu được nhận xét.';
      setReadingFailures(prev => ({ ...prev, [sub.id]: message }));
    } finally {
      readingWriteLock.current = false;
      setSavingReadingReview(false);
    }
  };

  const handleQuickApproveHomework = async (item: UnifiedInboxItem) => {
    const quickNote = (homeworkQuickNotes[item.id] ?? '').trim();
    setApprovingItemId(item.id);
    try {
      if (item.skill === 'exam' && item.examSubmissionId) {
        await onMarkReviewed(item.examSubmissionId, quickNote || undefined);
      } else if (item.reviewModule) {
        await onMarkItemReviewed(
          item.reviewModule,
          item.rawSubmissionId,
          quickNote || undefined
        );
      }
      setHomeworkQuickNotes((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      onNotify(`✓ Đã xác nhận chấm "${item.title}" của ${item.studentName}.`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể xác nhận đã chấm.',
        'error'
      );
    } finally {
      setApprovingItemId(null);
    }
  };

  const handleOpenInboxItem = (item: UnifiedInboxItem) => {
    if (!selectedExamSubmissionId && !activeReadingGradeItem &&
      (item.examSubmissionId || (item.readingSubmission && item.readingSection))) {
      deskOrigin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    if (item.skill === 'reading' && item.readingSubmission) {
      handleOpenReadingGrading(item);
      return;
    }
    if (item.skill === 'exam' && item.examSubmissionId) {
      setSelectedExamSubmissionId(item.examSubmissionId);
      return;
    }
    if (item.skill === 'listening_redo' && item.listeningRedoRecord) {
      setSelectedListeningRedo(item.listeningRedoRecord);
      return;
    }
    if (item.skill === 'error_redo' && item.errorRedoRecord) {
      setSelectedErrorRedo(item.errorRedoRecord);
      return;
    }
    if (item.skill === 'writing') {
      if (item.writingSubmissionId && onOpenWritingSubmission) {
        onOpenWritingSubmission(item.writingSubmissionId);
      } else {
        onNavigateTab('writing');
      }
      return;
    }
    if (item.skill === 'structure_clinic') {
      if (item.clinicSubmissionId && onOpenClinicSubmission) {
        onOpenClinicSubmission(item.clinicSubmissionId);
      } else if (onOpenWritingClinic) {
        onOpenWritingClinic();
      } else {
        onNavigateTab('writing');
      }
      return;
    }
    if (item.skill === 'speaking') {
      if (item.speakingSubmissionId && onOpenSpeakingSubmission) {
        onOpenSpeakingSubmission(item.speakingSubmissionId);
      } else {
        onNavigateTab('speaking');
      }
      return;
    }
    onNavigateTab(item.targetTab);
  };

  // ---------------- Class Progress Matrix Data ----------------
  const matrixClass: ClassRecord | null =
    activeClasses.find((c) => c.id === matrixClassId) ?? activeClasses[0] ?? null;

  const matrixStudents = useMemo(() => {
    if (!matrixClass) return [];
    const memberIds = new Set(
      (workspace.classMembers ?? [])
        .filter((m) => m.class_id === matrixClass.id)
        .map((m) => m.student_id)
    );
    return workspace.students.filter(
      (s) => !isTestStudentAccount(s) && memberIds.has(s.id)
    );
  }, [matrixClass, workspace.classMembers, workspace.students]);

  const [matrixNow, setMatrixNow] = useState(Date.now);
  useEffect(() => {
    if (viewMode !== 'matrix') return;
    setMatrixNow(Date.now());
    const timer = window.setInterval(() => setMatrixNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [viewMode]);
  const [studentScope, setStudentScope] = useState({ classId: '', id: '' });
  const focusStudent = studentScope.classId === matrixClass?.id
    ? matrixStudents.find(s => s.id === studentScope.id) : undefined;
  const selectStudent = (id: string) => {
    setStudentScope({ classId: matrixClass?.id ?? '', id });
    setMatrixPage(0);
    setMatrixSearch('');
    setMatrixSkillFilter('all');
    setMatrixTimeScope('active');
    setIncludeIndividualTasks(true);
  };
  const matrixBusy = loadingModules || Boolean(queueController && (!matrixReading || !matrixExams || !moduleData.matrixVideos));
  const matrixBlocked = matrixBusy || matrixFailed;
  const allMatrixColumns = useMemo<MatrixTaskColumn[]>(() => {
    if (!matrixClass || viewMode !== 'matrix') return [];
    const cols: MatrixTaskColumn[] = [];
    const nowMs = matrixNow;
    const distributions = classDistributionIndex(workspace.contentDistributions ?? [], matrixClass.id,
      matrixStudents, includeIndividualTasks, nowMs);
    const latestExam = indexProgress(matrixExams ?? [], s => s.assignment_id, s => s.submitted_at);
    const writing = indexProgress(writingSubs, s => s.task_id);
    const speaking = indexProgress(speakingSubs, s => s.task_id);
    const clinic = indexProgress(clinicSubs, s => s.clinic_id);
    const speed = indexProgress(speedAttempts, s => s.task_id, s => s.created_at);
    const reading = indexProgress(matrixReading ?? [], s => s.section_id);

    // 1. Exams (Strictly scoped: legacy open links with empty class/student are excluded)
    for (const a of workspace.assignments) {
      if ((a.status ?? 'published') !== 'published') continue;
      const scope = evaluateTaskForClassMatrix({
        matrixClass,
        classMembers: matrixStudents,
        task: {
          targetClassIds: a.target_class_ids,
          assignedStudentIds: a.assigned_student_ids,
          legacyStudentId: a.student_id,
          track: a.track,
        },
        includeIndividualTasks,
      });
      const recipients = distributions.get('exam:' + a.id);
      if (recipients ? !recipients.size : !scope.includeInMatrix) continue;

      cols.push({
        key: `ex-${a.id}`,
        skill: 'exam',
        title: a.title,
        dueAt: a.due_at,
        createdAt: a.created_at,
        getCell: (studentId) => {
          if (recipients ? !recipients.has(studentId) : !scope.assignedToWholeClass && !scope.assignedStudentIds.has(studentId)) {
            return { status: 'not_assigned', label: '', overdue: false };
          }
          const dueAt = recipients ? recipients.get(studentId) ?? null : a.due_at;
          const dueMs = dueAt ? Date.parse(dueAt) : NaN;
          const latest = latestExam(a.id, studentId);
          const status: ClassroomProgressStatus = resolveExamProgressStatus(
            latest,
            latest ? localReviewedMap[`exam:${latest.id}`] : null
          );
          const overdue =
            !Number.isNaN(dueMs) &&
            nowMs > dueMs &&
            (status === 'not_started' || status === 'needs_redo');
          return {
            status,
            dueAt,
            label: latest ? `${latest.score_correct}/${latest.score_total}` : '',
            overdue,
          };
        },
      });
    }

    // 2. Writing
    for (const wt of writingTasks) {
      if (wt.status !== 'published') continue;
      const scope = evaluateTaskForClassMatrix({
        matrixClass,
        classMembers: matrixStudents,
        task: {
          targetClassIds: wt.target_class_ids,
          assignedStudentIds: wt.assigned_student_ids,
          track: wt.track,
        },
        includeIndividualTasks,
      });
      if (!scope.includeInMatrix) continue;

      const dueMs = wt.due_at ? new Date(wt.due_at).getTime() : NaN;
      cols.push({
        key: `wr-${wt.id}`,
        skill: 'writing',
        title: wt.title,
        dueAt: wt.due_at,
        createdAt: wt.created_at,
        getCell: (studentId) => {
          if (!scope.assignedToWholeClass && !scope.assignedStudentIds.has(studentId)) {
            return { status: 'not_assigned', label: '', overdue: false };
          }
          const sub = writing(wt.id, studentId);
          const status: ClassroomProgressStatus = sub
            ? sub.workflow_status
            : 'not_started';
          const overdue =
            !Number.isNaN(dueMs) &&
            nowMs > dueMs &&
            (status === 'not_started' || status === 'needs_redo');
          const band = sub?.criteria_scores?.overall_band;
          return {
            status,
            label: typeof band === 'number' ? `B${band.toFixed(1)}` : '',
            overdue,
          };
        },
      });
    }

    // 3. Structure Clinics
    for (const sc of clinics) {
      if (sc.status !== 'published') continue;
      const scope = evaluateTaskForClassMatrix({
        matrixClass,
        classMembers: matrixStudents,
        task: {
          targetClassIds: sc.target_class_ids,
          assignedStudentIds: sc.assigned_student_ids,
          track: sc.track,
        },
        includeIndividualTasks,
      });
      if (!scope.includeInMatrix) continue;

      const dueMs = sc.due_at ? new Date(sc.due_at).getTime() : NaN;
      cols.push({
        key: `sc-${sc.id}`,
        skill: 'structure_clinic',
        title: `Cấu trúc: ${sc.target_structure}`,
        dueAt: sc.due_at,
        createdAt: sc.created_at,
        getCell: (studentId) => {
          if (!scope.assignedToWholeClass && !scope.assignedStudentIds.has(studentId)) {
            return { status: 'not_assigned', label: '', overdue: false };
          }
          const sub = clinic(sc.id, studentId);
          const status: ClassroomProgressStatus = sub
            ? sub.workflow_status
            : 'not_started';
          const overdue =
            !Number.isNaN(dueMs) &&
            nowMs > dueMs &&
            (status === 'not_started' || status === 'needs_redo');
          return {
            status,
            label: sub ? `${sub.student_sentences?.length ?? 0} câu` : '',
            overdue,
          };
        },
      });
    }

    // 4. Speaking
    for (const spk of speakingTasks) {
      if (spk.status !== 'published') continue;
      const scope = evaluateTaskForClassMatrix({
        matrixClass,
        classMembers: matrixStudents,
        task: {
          targetClassIds: spk.target_class_ids,
          assignedStudentIds: spk.assigned_student_ids,
          track: spk.track,
        },
        includeIndividualTasks,
      });
      if (!scope.includeInMatrix) continue;

      const dueMs = spk.due_at ? new Date(spk.due_at).getTime() : NaN;
      cols.push({
        key: `sp-${spk.id}`,
        skill: 'speaking',
        title: spk.title,
        dueAt: spk.due_at,
        createdAt: spk.created_at,
        getCell: (studentId) => {
          if (!scope.assignedToWholeClass && !scope.assignedStudentIds.has(studentId)) {
            return { status: 'not_assigned', label: '', overdue: false };
          }
          const sub = speaking(spk.id, studentId);
          const status: ClassroomProgressStatus = sub
            ? sub.workflow_status
            : 'not_started';
          const overdue =
            !Number.isNaN(dueMs) &&
            nowMs > dueMs &&
            (status === 'not_started' || status === 'needs_redo');
          const band = sub?.rubric_scores?.overall_band;
          return {
            status,
            label: typeof band === 'number' ? `B${band.toFixed(1)}` : '',
            overdue,
          };
        },
      });
    }

    // 5. Speed Reading
    for (const sr of speedTasks) {
      if (sr.status !== 'published') continue;
      const scope = evaluateTaskForClassMatrix({
        matrixClass,
        classMembers: matrixStudents,
        task: {
          targetClassIds: sr.target_class_ids,
          assignedStudentIds: sr.assigned_student_ids,
          track: sr.track,
        },
        includeIndividualTasks,
      });
      if (!scope.includeInMatrix) continue;

      const dueMs = sr.due_at ? new Date(sr.due_at).getTime() : NaN;
      cols.push({
        key: `sr-${sr.id}`,
        skill: 'speed_reading',
        title: sr.title,
        dueAt: sr.due_at,
        createdAt: sr.created_at,
        getCell: (studentId) => {
          if (!scope.assignedToWholeClass && !scope.assignedStudentIds.has(studentId)) {
            return { status: 'not_assigned', label: '', overdue: false };
          }
          const latest = speed(sr.id, studentId);
          const status: ClassroomProgressStatus = latest
            ? 'completed'
            : 'not_started';
          const overdue = !Number.isNaN(dueMs) && nowMs > dueMs && !latest;
          return {
            status,
            label: latest?.wpm_score
              ? `${latest.wpm_score}wpm`
              : latest?.pacer_max_wpm
                ? `P${latest.pacer_max_wpm}`
                : '',
            overdue,
          };
        },
      });
    }

    // 6. Extensive Reading & Worksheets (scoped via assigned_student_ids, worksheet_class_id & published waves)
    const rBooksMap = new Map(
      (workspace.readingBooks ?? []).map((b) => [b.id, b])
    );
    const manualSections = new Set((workspace.readingActivities ?? [])
      .filter(a => isManualReadingGradingMode(a.grading_mode) ||
        OPEN_ENDED_READING_TYPES.has(String(a.activity_type ?? '').toLowerCase()))
      .map(a => a.section_id));
    const rosterByBook = new Map<string, Map<string, string | null>>();
    for (const book of rBooksMap.values()) {
      if (book.status !== 'published') continue;
      const waves = distributions.get('reading:' + book.id);
      const roster = new Map(waves);
      // Legacy class worksheets use a frozen roster, not all current members.
      const legacy = book.worksheet_class_id ? book.worksheet_class_id === matrixClass.id
        : !waves && includeIndividualTasks;
      if (legacy) {
        const direct = new Set(book.assigned_student_ids);
        for (const { id } of matrixStudents) if (direct.has(id) && !roster.has(id)) roster.set(id, null);
      }
      if (roster.size) rosterByBook.set(book.id, roster);
    }
    for (const sec of workspace.readingSections ?? []) {
      const book = rBooksMap.get(sec.book_id);
      const roster = rosterByBook.get(sec.book_id);
      if (!book || !roster || sec.is_unlocked === false) continue;
      const needsTeacher = manualSections.has(sec.id);
      cols.push({
        key: 'rd-' + sec.id,
        skill: 'reading',
        title: book.title + ' · ' + sec.title,
        createdAt: book.created_at,
        getCell: (studentId) => {
          if (!roster.has(studentId)) return { status: 'not_assigned', label: '', overdue: false };
          const dueAt = roster.get(studentId) ?? null;
          const sub = reading(sec.id, studentId);
          const status = resolveReadingMatrixProgressStatus(sub, {
            needsTeacher,
            localReviewedAt: sub?.id ? localReviewedMap[`reading:${sub.id}`] : null,
          });
          return {
            status,
            label: sub ? `${sub.auto_score ?? 0}/${sub.auto_total ?? 0}` : '',
            draft: sub?.status === 'in_progress' && !sub.submitted_at,
            dueAt,
            overdue: Boolean(dueAt && nowMs > Date.parse(dueAt) && (status === 'not_started' || status === 'needs_redo')),
          };
        },
      });
    }

    // 7. Listening 2-Step Redos
    for (const lr of listeningRedos) {
      const scope = evaluateTaskForClassMatrix({
        matrixClass,
        classMembers: matrixStudents,
        task: {
          assignedStudentIds: [lr.task.student_id],
          track: lr.task.track,
        },
        includeIndividualTasks,
      });
      if (!scope.includeInMatrix) continue;
      const st = summarizeListeningRedoStats(lr);
      const dueMs = lr.task.due_at ? new Date(lr.task.due_at).getTime() : NaN;
      cols.push({
        key: `lr-${lr.task.id}`,
        skill: 'listening_redo',
        title: lr.task.title,
        dueAt: lr.task.due_at,
        createdAt: lr.task.created_at,
        getCell: (studentId) => {
          if (studentId !== lr.task.student_id) {
            return { status: 'not_assigned', label: '', overdue: false };
          }
          const status: ClassroomProgressStatus =
            lr.task.workflow_status === 'completed' ? 'completed' : 'needs_redo';
          const overdue =
            !Number.isNaN(dueMs) && nowMs > dueMs && status !== 'completed';
          return {
            status,
            label: `${st.completedCount}/${st.totalCount}`,
            overdue,
          };
        },
      });
    }

    if (includeIndividualTasks) {
      const members = new Set(matrixStudents.map(s => s.id));
      for (const task of errorRedos) {
        if (!members.has(task.student_id)) continue;
        const done = task.workflow_status === 'completed';
        cols.push({
          key: 'redo-' + task.id, skill: 'error_redo', title: task.title,
          createdAt: task.created_at, dueAt: task.due_at,
          getCell: id => ({
            status: id !== task.student_id ? 'not_assigned' : done ? 'completed' : 'needs_redo',
            label: done ? task.score_correct + '/' + task.score_total : '',
            overdue: Boolean(!done && task.due_at && nowMs > Date.parse(task.due_at)),
          }),
        });
      }
    }
    for (const video of moduleData.matrixVideos ?? []) {
      if (video.class_id !== matrixClass.id) continue;
      cols.push({
        key: 'video-' + video.id, skill: 'video_worksheet', title: video.title, createdAt: video.created_at,
        getCell: id => ({
          status: !Object.hasOwn(video.progress, id) ? 'not_started'
            : video.progress[id] ? 'completed' : 'submitted_pending',
          label: '', overdue: false,
        }),
      });
    }
    return cols.sort((a, b) => {
      const ta = new Date(a.dueAt || a.createdAt || 0).getTime();
      const tb = new Date(b.dueAt || b.createdAt || 0).getTime();
      return tb - ta;
    });
  }, [
    viewMode,
    matrixClass,
    matrixStudents,
    includeIndividualTasks,
    workspace.assignments,
    matrixExams,
    matrixNow,
    moduleData.matrixVideos,
    workspace.readingBooks,
    workspace.readingSections,
    workspace.readingActivities,
    workspace.contentDistributions,
    matrixReading,
    localReviewedMap,
    writingTasks,
    writingSubs,
    speakingTasks,
    speakingSubs,
    speedTasks,
    speedAttempts,
    clinics,
    clinicSubs,
    listeningRedos,
    errorRedos,
  ]);

  const personal = useMemo(() => focusStudent ? studentWork(allMatrixColumns, focusStudent.id) : null,
    [focusStudent, allMatrixColumns]);
  const filteredMatrixColumns = useMemo(() => {
    if (focusStudent) return [];
    const nowMs = matrixNow;
    const q = matrixSearch.trim().toLowerCase();

    return allMatrixColumns.filter((col) => {
      if (matrixSkillFilter !== 'all') {
        if (matrixSkillFilter === 'writing_clinic') {
          if (col.skill !== 'writing' && col.skill !== 'structure_clinic') {
            return false;
          }
        } else if (col.skill !== matrixSkillFilter) {
          return false;
        }
      }

      if (q && !col.title.toLowerCase().includes(q)) {
        return false;
      }

      if (matrixTimeScope === 'all') return true;

      if (matrixTimeScope === 'last_14d' || matrixTimeScope === 'last_30d') {
        const refMs = new Date(col.createdAt || col.dueAt || 0).getTime();
        if (Number.isNaN(refMs) || refMs === 0) return true;
        const limitDays = matrixTimeScope === 'last_14d' ? 14 : 30;
        return nowMs - refMs <= limitDays * 86400_000;
      }

      const assignedCells = matrixStudents
        .map((stu) => col.getCell(stu.id))
        .filter((cell) => cell.status !== 'not_assigned');

      if (matrixTimeScope === 'overdue_or_missing') {
        return assignedCells.some(
          (c) => c.overdue || c.status === 'not_started' || c.status === 'needs_redo'
        );
      }

      // Default: 'active' (Đang mở / Cần hoàn thành)
      if (assignedCells.length === 0) {
        const dueMs = col.dueAt ? new Date(col.dueAt).getTime() : NaN;
        return Number.isNaN(dueMs) || dueMs >= nowMs;
      }
      return assignedCells.some((c) => c.status !== 'completed');
    });
  }, [
    allMatrixColumns,
    matrixNow,
    focusStudent,
    matrixStudents,
    matrixSkillFilter,
    matrixSearch,
    matrixTimeScope,
  ]);

  const INBOX_PAGE_SIZE = 15;
  const totalInboxPages = Math.max(
    1,
    Math.ceil(tier1Counts[statusTab] / INBOX_PAGE_SIZE)
  );
  const safeInboxPage = Math.min(inboxPage, totalInboxPages);
  const pagedInboxItems = useMemo(
    () =>
      server?.page ?? localFilteredItems.slice(
        (safeInboxPage - 1) * INBOX_PAGE_SIZE,
        safeInboxPage * INBOX_PAGE_SIZE
      ),
    [server, localFilteredItems, safeInboxPage]
  );

  const availableReadingBooks = useMemo(() => {
    const names = new Set<string>();
    for (const item of inboxItems) {
      if (item.skill === 'reading' && item.readingBookTitle?.trim()) {
        names.add(item.readingBookTitle.trim());
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [inboxItems]);

  const queueItems = useMemo(() => {
    let base = pagedInboxItems;
    if (server && !server.supportsSearch && normalizedQueueQuery) {
      base = base.filter((item) =>
        normalizeInboxSearchText(`${item.studentName} ${item.title}`).includes(normalizedQueueQuery)
      );
    }
    if (bookFilter !== 'all') {
      base = base.filter((item) => item.skill === 'reading' && item.readingBookTitle?.trim() === bookFilter);
    }
    return server && !server.supportsSearch ? [...base].sort(compareQueueItems) : base;
  }, [server, pagedInboxItems, normalizedQueueQuery, bookFilter, compareQueueItems]);
  useEffect(() => {
    if (inboxSurface !== 'queue' || !focusRow) return;
    const card = document.getElementById(`inbox-item-${focusRow}`);
    card?.querySelector<HTMLButtonElement>('[data-inbox-primary-action]')?.focus();
    setFocusRow(null);
  }, [focusRow, inboxSurface]);
  const backToQueue = () => {
    if (savingReadingReview || savingExamReview) return;
    if (activeReadingGradeItem) flushReadingDraft();
    openReadingId.current = null;
    setReadingAdvanceNotice(null);
    setSelectedExamSubmissionId(null);
    setActiveReadingGradeItem(null);
    const origin = deskOrigin.current;
    deskOrigin.current = null;
    window.requestAnimationFrame(() => {
      const target = origin?.isConnected ? origin : document.querySelector<HTMLElement>('[data-testid="inbox-next-priority"], [data-testid="inbox-surface-heading"]');
      target?.focus({ preventScroll: true });
    });
  };
  const pickDeskItem = (item: UnifiedInboxItem) => {
    if (savingReadingReview || savingExamReview) return;
    if (activeReadingGradeItem) flushReadingDraft();
    openReadingId.current = null;
    setReadingAdvanceNotice(null);
    setActiveReadingGradeItem(null);
    setSelectedExamSubmissionId(null);
    handleOpenInboxItem(item);
  };
  const queueStatus = (item: UnifiedInboxItem) => {
    if (item.isPartial && isNeedsTeacherAction(item.reviewState)) return 'Chấm dở';
    return ({
      needs_manual_grading: 'Chưa chấm',
      needs_homework_review: 'Kiểm tra',
      waiting_student_redo: 'Chờ làm lại',
      reviewed_completed: 'Đã chấm',
    })[item.reviewState];
  };
  const queueSkill = (item: UnifiedInboxItem) => SKILL_BADGE_META[item.skill].label;

  // Use the actual page, not the unfiltered bell data or the SQL candidates
  // (which only cover exam and reading). Never offer a stale or hidden row.
  const nextPriorityItem = !loadingModules ? (
    pagedInboxItems.find(item => item.reviewState === 'needs_manual_grading')
    ?? pagedInboxItems.find(item => item.reviewState === 'needs_homework_review')
  ) : undefined;
  const queueReady = !queueController || Boolean(server);
  const queueFailed = Boolean(queueController?.failed);
  const countsReady = queueReady && !loadingModules && !queueFailed;
  const {
    needs_action: pendingCount,
    needs_manual_grading: manualCount,
    needs_homework_review: reviewCount,
    partially_graded: partialCount,
  } = tier1Counts;
  const selectedClassName = selectedClassId === 'all'
    ? 'Tất cả lớp' : workspace.classes?.find(item => item.id === selectedClassId)?.name ?? 'Lớp đang chọn';
  const selectedTrackName = selectedTrack === 'all' ? '' : TRACK_META[selectedTrack]?.label;
  const selectedStudentName = selectedStudentId ? studentMap.get(selectedStudentId)?.name ?? 'Học sinh đang chọn' : '';
  const scopeLabel = [selectedClassName, selectedTrackName, selectedStudentName].filter(Boolean).join(' · ');
  const hasInboxFilters = statusTab !== 'needs_action' || skillFilter !== 'all' || bookFilter !== 'all'
    || Boolean(selectedStudentId) || onlyUnseenFeedback || showDemoItems || sortBy !== 'priority';
  const resetInboxFilters = () => {
    setStatusTab('needs_action');
    setSkillFilter('all');
    setBookFilter('all');
    setSelectedStudentId(null);
    setOnlyUnseenFeedback(false);
    setShowDemoItems(false);
    setSortBy('priority');
    setQueueSearch('');
    setDebouncedQueueSearch('');
  };
  // Empty filtered search: cross-page inside the selected class scope.
  const draftSearch = queueSearch.trim();
  const clearQueueSearch = () => {
    setQueueSearch('');
    setDebouncedQueueSearch('');
    queueSearchField.current?.focus();
  };
  const refineQueue = (update: () => void) => {
    update();
    queueFiltersSummary.current?.focus();
  };
  const emptyState = (() => {
    if (!countsReady || queueItems.length > 0) return null;

    if (draftSearch && preSearchCountInScope > 0) {
      return {
        kind: 'search' as const,
        title: 'Không tìm thấy học sinh hoặc bài tập khớp trong lớp đang chọn.',
        detail: 'Xóa từ khóa để giữ nguyên các bộ lọc và xem lại toàn bộ danh sách.',
        action: { label: `Xóa từ khóa · Xem ${preSearchCountInScope} bài`, run: clearQueueSearch },
      };
    }

    const withAllStates = tier1Counts.all;
    if (statusTab !== 'all' && withAllStates > 0 && tier1Counts[statusTab] === 0) {
      return {
        kind: 'filtered' as const,
        title: statusTab === 'needs_action' ? 'Không có bài đang chờ xử lý.' : 'Không có bài ở trạng thái này.',
        detail: draftSearch ? 'Xóa từ khóa và xem mọi trạng thái, vẫn giữ nguyên lớp, lộ trình, kỹ năng và học sinh đã chọn.'
          : 'Mở rộng trạng thái bài nộp, vẫn giữ nguyên lớp, lộ trình, kỹ năng và học sinh đã chọn.',
        action: {
          label: draftSearch ? `Bỏ từ khóa · Xem ${withAllStates} bài` : `Xem mọi trạng thái · ${withAllStates} bài`,
          run: () => refineQueue(() => { setStatusTab('all'); setQueueSearch(''); setDebouncedQueueSearch(''); }),
        },
      };
    }

    if (onlyUnseenFeedback) {
      return {
        kind: 'filtered' as const,
        title: 'Không có bài nộp khớp bộ lọc này.',
        detail: 'Bỏ riêng bộ lọc nhận xét chưa đọc để xem lại hàng đợi trong cùng phạm vi.',
        action: { label: 'Bỏ lọc nhận xét chưa đọc', run: () => refineQueue(() => setOnlyUnseenFeedback(false)) },
      };
    }

    const allSkills = skillBadges.get('all');
    const otherSkillMatches = statusTab === 'needs_action' ? (allSkills?.pending ?? 0)
      : statusTab === 'all' ? (allSkills?.total ?? 0) : 0;
    if (skillFilter !== 'all') {
      return {
        kind: 'filtered' as const,
        title: 'Không có bài nộp khớp bộ lọc này.',
        detail: 'Mở rộng kỹ năng, vẫn giữ nguyên lớp, lộ trình và các bộ lọc còn lại.',
        action: {
          label: otherSkillMatches > 0 && !draftSearch ? `Tất cả kỹ năng · ${otherSkillMatches} bài` : 'Bỏ lọc kỹ năng',
          run: () => refineQueue(() => setSkillFilter('all')),
        },
      };
    }

    return {
      kind: 'none' as const,
      title: 'Chưa có bài nộp trong phạm vi này.',
      detail: draftSearch ? 'Không có bài nộp khớp từ khóa trong lớp đang chọn.'
        : 'Chưa có dữ liệu khớp lớp, lộ trình và bộ lọc hiện tại.',
      action: draftSearch ? { label: 'Xóa từ khóa', run: clearQueueSearch } : null,
    };
  })();

  const openPriorityItem = (item: UnifiedInboxItem) => {
    // If the normal row action can open this submission, reuse it.
    const direct =
      (item.skill === 'exam' && item.examSubmissionId) ||
      (item.skill === 'reading' && item.readingSubmission && item.readingSection && studentMap.has(item.studentId)) ||
      (item.skill === 'listening_redo' && item.listeningRedoRecord) ||
      (item.skill === 'error_redo' && item.errorRedoRecord) ||
      (item.skill === 'writing' && item.writingSubmissionId && onOpenWritingSubmission) ||
      (item.skill === 'structure_clinic' && item.clinicSubmissionId && onOpenClinicSubmission) ||
      (item.skill === 'speaking' && item.speakingSubmissionId && onOpenSpeakingSubmission);
    if (direct) {
      handleOpenInboxItem(item);
      return;
    }
    // Modules without a specific deep-link still get their real row review control.
    setQueueSearch('');
    setInboxSurface('queue');
    setFocusRow(item.id);
  };

  useEffect(() => {
    setInboxPage(1);
  }, [statusTab, skillFilter, selectedStudentId, showDemoItems, selectedClassId, selectedTrack, onlyUnseenFeedback, debouncedQueueSearch, sortBy]);

  const MATRIX_PAGE_SIZE = 8;
  const totalMatrixPages = Math.max(
    1,
    Math.ceil(filteredMatrixColumns.length / MATRIX_PAGE_SIZE)
  );
  const safeMatrixPage = Math.min(matrixPage, totalMatrixPages - 1);
  const matrixColumns = useMemo(
    () =>
      filteredMatrixColumns.slice(
        safeMatrixPage * MATRIX_PAGE_SIZE,
        (safeMatrixPage + 1) * MATRIX_PAGE_SIZE
      ),
    [filteredMatrixColumns, safeMatrixPage]
  );

  const handleCopyMatrixZaloReminder = async () => {
    if (!matrixClass || matrixBlocked || focusStudent) return;
    const lines: string[] = [
      `📌 NHẮC TIẾN ĐỘ BÀI TẬP LỚP ${matrixClass.name.toUpperCase()}`,
      `🔗 Cổng Học sinh: ${buildStudentHubLink()}`,
      '',
    ];
    let hasMissing = false;
    for (const col of filteredMatrixColumns) {
      const notDone: string[] = [];
      const redo: string[] = [];
      for (const stu of matrixStudents) {
        const cell = col.getCell(stu.id);
        if (cell.status === 'not_assigned') continue;
        const name = cell.dueAt ? stu.name + ' (hạn ' + new Date(cell.dueAt).toLocaleString('vi-VN') + ')' : stu.name;
        if (cell.status === 'not_started') notDone.push(name);
        else if (cell.status === 'needs_redo') redo.push(name);
      }
      if (notDone.length > 0 || redo.length > 0) {
        hasMissing = true;
        const dueStr = col.dueAt && col.skill !== 'exam'
          ? ` (Hạn ${new Date(col.dueAt).toLocaleDateString('vi-VN')})`
          : '';
        lines.push(`📘 ${col.title}${dueStr}:`);
        if (notDone.length > 0) lines.push(`  • Chưa nộp: ${notDone.join(', ')}`);
        if (redo.length > 0) lines.push(`  • Cần sửa (Redo): ${redo.join(', ')}`);
      }
    }
    if (!hasMissing) {
      onNotify('Không có bài cần nhắc trong bộ lọc đang chọn.', 'info');
      return;
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onNotify('Đã copy tin nhắn nhắc bài cả lớp chuẩn Zalo!', 'success');
    } catch {
      onNotify('Không copy được tự động.', 'error');
    }
  };

  // Inline Exam Report View if opened
  const [lastReviewedExam, setLastReviewedExam] = useState<string | null>(null);
  const details = useGradingDetails(selectedExamSubmissionId ?? undefined, activeReadingGradeItem?.readingSection?.id);
  const examHistory = queueController ? details.data?.submissions ?? [] : workspace.submissions;
  const selectedExamSub = selectedExamSubmissionId
    ? examHistory.find((s) => s.id === selectedExamSubmissionId) ?? null
    : null;
  const selectedExamInboxItem = selectedExamSub
    ? inboxItems.find((i) => i.examSubmissionId === selectedExamSub.id) ?? null
    : null;

  const nextExam = advanceCandidates.find(item => item.skill === 'exam' && item.examSubmissionId &&
    item.examSubmissionId !== selectedExamSubmissionId && isNeedsTeacherAction(item.reviewState));
  const deskCurrentId = activeReadingGradeItem?.id ?? selectedExamInboxItem?.id
    ?? queueItems.find(item => item.examSubmissionId === selectedExamSubmissionId)?.id ?? String(selectedExamSubmissionId);
  const deskQueue = countsReady ? queueItems
    : activeReadingGradeItem ? [activeReadingGradeItem] : selectedExamInboxItem ? [selectedExamInboxItem] : [];
  const deskCurrentIdx = deskQueue.findIndex((item) => item.id === deskCurrentId);
  const prevDeskItem = deskCurrentIdx > 0 ? deskQueue[deskCurrentIdx - 1] : null;
  const activeDeskItem = deskCurrentIdx >= 0 ? deskQueue[deskCurrentIdx] : (activeReadingGradeItem ?? selectedExamInboxItem);
  const studioTitle = activeDeskItem
    ? `${activeDeskItem.studentName} · ${activeDeskItem.title}`
    : undefined;
  const deskProps = {
    scopeLabel, returnLabel: inboxSurface === 'queue' ? 'Hàng đợi' : 'Bài ưu tiên',
    studioTitle,
    currentKey: deskCurrentId, queue: deskQueue,
    queueLabel: countsReady ? `${manualCount} cần chấm tay · ${reviewCount} cần kiểm tra` : 'Đang cập nhật hàng đợi',
    resolveSkill: queueSkill, resolveStatus: queueStatus, onPick: pickDeskItem,
    forceRailCollapsed: deskRailCollapsed,
    onRailCollapsedChange: setDeskRailCollapsed,
    onBack: backToQueue, busy: savingReadingReview || savingExamReview,
  };
  if (selectedExamSubmissionId && details.required && !details.data) {
    return (
      <TeacherGradingDesk {...deskProps}>
        <div role="status" className="p-6 text-sm">
          {details.failed ? <>Không tải được chi tiết. <button type="button" className="fc-button px-3" onClick={details.retry}>Thử lại</button></> : 'Đang mở bài nộp…'}
        </div>
      </TeacherGradingDesk>
    );
  }

  if (selectedExamSub) {
    const assignment = workspace.assignments.find(
      (a) => a.id === selectedExamSub.assignment_id
    );
    const student = workspace.students.find(
      (s) => s.id === selectedExamSub.student_id
    );
    if (assignment && student) {
      const isAlreadyReviewed =
        selectedExamInboxItem?.reviewState === 'reviewed_completed' || lastReviewedExam === selectedExamSub.id ||
        selectedExamSub.status === 'reviewed' || Boolean(selectedExamSub.teacher_reviewed_at);
      const studentClassNames = (workspace.classMembers ?? [])
        .filter((m) => m.student_id === student.id)
        .map(
          (m) =>
            (workspace.classes ?? []).find((c) => c.id === m.class_id)?.name ?? ''
        )
        .filter(Boolean);
      const studentAllSubmissions = examHistory.filter(
        (s) => s.student_id === student.id
      );

      return (
        <TeacherGradingDesk {...deskProps}>
        <div className="min-w-0 space-y-3 px-3 py-3 pb-24 sm:px-6 sm:pb-6">
          {examAdvanceNotice && examAdvanceNotice.to === selectedExamSub.id ? (
            <div
              role="status"
              data-testid="exam-advance-banner"
              className="fc-studio-publish-banner rounded-xl border border-[var(--fc-study-success)]/30 bg-[var(--fc-study-success-bg)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fc-study-success-ink)]"
            >
              <span className="font-semibold">{examAdvanceNotice.text}</span>
              <button
                type="button"
                onClick={() => {
                  const prevId = examAdvanceNotice.previousSubId;
                  setExamAdvanceNotice(null);
                  setSelectedExamSubmissionId(prevId);
                }}
                className="inline-flex min-h-9 items-center rounded-lg border border-[var(--fc-study-success)]/35 bg-white px-3 text-xs font-bold text-[var(--fc-study-success-ink)] hover:bg-[var(--fc-ui-workspace)]"
              >
                Mở lại bài của {examAdvanceNotice.previousStudentName}
              </button>
            </div>
          ) : null}
          <SubmissionReportView
            embedded
            key={selectedExamSub.id}
            teacherId={teacherId}
            submission={selectedExamSub}
            assignment={assignment}
            allAssignments={workspace.assignments}
            existingErrorRedos={errorRedos}
            student={student}
            studentClassNames={studentClassNames}
            studentAllSubmissions={studentAllSubmissions}
            isReviewed={isAlreadyReviewed}
            allowReviewNext={Boolean(nextExam)}
            onQuickAssignRedoAndAdvance={async ({ advance }) => {
              onRefresh();
              if (advance && nextExam?.examSubmissionId) {
                setSelectedExamSubmissionId(nextExam.examSubmissionId);
              }
            }}
            onMarkReviewed={async advance => {
              setSavingExamReview(true);
              try {
                await onMarkReviewed(selectedExamSub.id);
                setLastReviewedExam(selectedExamSub.id);
              } catch {
                onNotify('Chưa thể lưu kết quả. Vui lòng thử lại.', 'error');
                return;
              } finally {
                setSavingExamReview(false);
              }
              const seconds = Math.round((performance.now() - openedAt.current) / 1000);
              setExamTimes(prev => [...prev.slice(-49), seconds]);
              const scoreLbl = `${selectedExamSub.score_correct}/${selectedExamSub.score_total}`;
              if (advance && nextExam?.examSubmissionId) {
                const nextStu = studentMap.get(nextExam.studentId)?.name ?? nextExam.studentName;
                setExamAdvanceNotice({
                  to: nextExam.examSubmissionId,
                  previousSubId: selectedExamSub.id,
                  previousStudentName: student.name,
                  text: `Đã duyệt bài của ${student.name} (${scoreLbl}) → Đang mở bài của ${nextStu}`,
                });
                setSelectedExamSubmissionId(nextExam.examSubmissionId);
              } else {
                onNotify(
                  `Đã duyệt bài "${assignment.title}" của ${student.name} (${scoreLbl}).`,
                  'success'
                );
              }
            }}
            questions={workspace.questions.filter(
              (q) => q.assignment_id === selectedExamSub.assignment_id
            )}
            workspaceQuestions={workspace.questions}
            answers={details.data?.answers ?? []}
            errorBank={workspace.errorBank}
            students={workspace.students}
            vocabCards={workspace.vocabCards}
            checkpoints={workspace.checkpoints as ScoreCheckpointRecord[]}
            onBack={backToQueue}
            onUpdateErrorItem={onUpdateErrorItem}
            onCreateErrorItemFromRow={(row, tag) =>
              onCreateErrorItemFromRow(student.id, row, tag)
            }
            onSaveVocabCard={onSaveVocabCard}
            onQuestionsScriptsUpdated={onQuestionsScriptsUpdated}
            onOpenErrorBankForStudent={
              onOpenErrorBankForStudent
                ? (sid, qIds) => {
                    setSelectedExamSubmissionId(null);
                    onOpenErrorBankForStudent(sid, qIds);
                  }
                : undefined
            }
            onReloadWorkspace={onRefresh}
            onNotify={(m) => onNotify(m)}
          />
        </div>
        </TeacherGradingDesk>
      );
    }
  }

  return (
    <div className="min-w-0 space-y-2.5 sm:space-y-3">
      {/* Header + Mode Switcher (non-inbox views only; inbox integrates compact controls) */}
      {viewMode !== 'inbox' ? (
        <div className="min-w-0 flex flex-wrap items-center justify-between gap-2 fc-panel fc-inbox-heading p-3 sm:p-4">
          <div className="flex min-w-0 items-center gap-3">
            <div aria-hidden="true" className="fc-monogram">
              <Inbox className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="fc-kicker mb-0.5">Bàn làm việc giáo viên</p>
              <h1 className="fc-heading">{viewMode === 'matrix' ? 'Ma trận tiến độ lớp' : 'Báo lỗi & góp ý đề'}</h1>
            </div>
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              aria-label="Chế độ hộp thư"
              className="fc-field min-w-0 flex-1 pl-3 pr-8 text-sm sm:hidden"
              value={viewMode}
              onChange={e => setViewMode(e.target.value as typeof viewMode)}
            >
              <option value="inbox">Hộp thư chấm bài</option>
              <option value="matrix">Ma trận tiến độ lớp</option>
              <option value="issues">Báo lỗi &amp; góp ý đề{openIssuesCount > 0 ? ` (${openIssuesCount})` : ''}</option>
            </select>
            <div className="hidden max-w-full overflow-x-auto sm:block">
              <FcElasticTabs
                size="sm"
                items={[
                  { id: 'inbox' as const, label: 'Hộp thư chấm bài', icon: ClipboardCheck },
                  { id: 'matrix' as const, label: 'Ma trận Tiến độ Lớp', icon: LayoutGrid },
                  {
                    id: 'issues' as const,
                    label: 'Báo lỗi & Góp ý Đề',
                    icon: Flag,
                    badge: openIssuesCount > 0 ? openIssuesCount : null,
                  },
                ]}
                value={viewMode}
                onChange={(mode) => setViewMode(mode)}
              />
            </div>

            <button
              type="button"
              onClick={() => onRefresh()}
              className="fc-button inline-flex min-h-10 items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingModules ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* ===================== VIEW 1: TEACHER TODAY + COMPACT QUEUE ===================== */}
      {viewMode === 'inbox' ? (
        <div className="min-w-0 space-y-2.5 sm:space-y-3">
          {inboxSurface === 'priority' ? (
            <section aria-label="Ưu tiên chấm bài" data-testid="teacher-work-center" className="min-w-0 space-y-2.5">
              {/* Compact single-row page heading + mode switcher */}
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <h1 tabIndex={-1} data-testid="inbox-surface-heading" className="text-lg sm:text-xl font-bold tracking-tight text-[var(--fc-ui-text)]">
                    Hôm nay cần chấm gì?
                  </h1>
                  <span className="text-xs font-medium text-[var(--fc-ui-muted)]" data-testid="teacher-inbox-scope">
                    {scopeLabel}
                  </span>
                </div>

                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <select
                    aria-label="Chế độ hộp thư"
                    className="fc-field min-h-10 min-w-0 flex-1 pl-3 pr-8 text-xs sm:hidden"
                    value={viewMode}
                    onChange={e => setViewMode(e.target.value as typeof viewMode)}
                  >
                    <option value="inbox">Hộp thư chấm bài</option>
                    <option value="matrix">Ma trận tiến độ lớp</option>
                    <option value="issues">Báo lỗi &amp; góp ý đề{openIssuesCount > 0 ? ` (${openIssuesCount})` : ''}</option>
                  </select>
                  <div className="hidden max-w-full overflow-x-auto sm:block">
                    <FcElasticTabs
                      size="sm"
                      items={[
                        { id: 'inbox' as const, label: 'Hộp thư chấm bài', icon: ClipboardCheck },
                        { id: 'matrix' as const, label: 'Ma trận Tiến độ Lớp', icon: LayoutGrid },
                        {
                          id: 'issues' as const,
                          label: 'Báo lỗi & Góp ý Đề',
                          icon: Flag,
                          badge: openIssuesCount > 0 ? openIssuesCount : null,
                        },
                      ]}
                      value={viewMode}
                      onChange={(mode) => setViewMode(mode)}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onRefresh()}
                    className="fc-button inline-flex min-h-10 items-center gap-1.5 px-3 text-xs"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingModules ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">Làm mới</span>
                  </button>
                </div>
              </div>

              {/* Compact 100–120px Priority Hero Banner */}
              <SpotlightCard
                surface="dark"
                tone="indigo"
                data-testid="teacher-priority-hero"
                className="px-4 py-3 sm:px-5 sm:py-3.5"
              >
                <div className="flex min-w-0 flex-col gap-2.5 md:flex-row md:items-center md:justify-between md:gap-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-fc-selected">
                        Bài ưu tiên
                      </span>
                      {countsReady && nextPriorityItem ? (
                        <>
                          <Badge className="bg-white/15 text-fc-selected border border-white/20 text-[11px] font-semibold py-0">
                            {queueSkill(nextPriorityItem)}
                          </Badge>
                          <span className="text-[11px] font-medium text-[var(--fc-explore-muted)] tabular-nums">
                            {queueStatus(nextPriorityItem)} · {formatCompactWaitDurationVi(nextPriorityItem.submittedAt).label}
                          </span>
                        </>
                      ) : null}
                    </div>

                    {countsReady && nextPriorityItem ? (
                      <>
                        <h2 className="truncate text-base sm:text-lg font-bold leading-snug text-white">
                          {nextPriorityItem.studentName}
                          {nextPriorityItem.isTestStudent || nextPriorityItem.isDemoStudent ? ' (Test)' : ''}
                          {' — '}
                          {nextPriorityItem.title}
                        </h2>
                        <p className="truncate text-xs sm:text-sm text-[var(--fc-explore-muted)]">
                          {nextPriorityItem.readingAudit?.ungradedPartTitles?.length
                            ? `Còn thiếu: ${nextPriorityItem.readingAudit.ungradedPartTitles.join(', ')}`
                            : nextPriorityItem.warningLabel || nextPriorityItem.scoreLabel || 'Sẵn sàng mở chấm ngay'}
                        </p>
                      </>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2.5" role={!countsReady ? 'status' : undefined}>
                        <p className="text-sm font-semibold text-white">
                          {queueFailed
                            ? 'Chưa tải được hộp thư.'
                            : !countsReady
                              ? 'Đang cập nhật bài nộp…'
                              : pendingCount > 0
                                ? 'Trang này không có bài cần xử lý.'
                                : 'Không có bài cần xử lý trong phạm vi này.'}
                        </p>
                        {countsReady && pendingCount > 0 ? (
                          <button
                            type="button"
                            data-variant="inverse"
                            className="fc-button min-h-9 px-3 text-xs"
                            onClick={() => { setStatusTab('needs_action'); setInboxPage(1); }}
                          >
                            Xem bài đang chờ
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {/* Primary CTA + "Xem hàng đợi (N)" side by side */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                    {countsReady && nextPriorityItem ? (
                      <button
                        type="button"
                        data-testid="inbox-next-priority"
                        data-variant="accent"
                        className="fc-button inline-flex min-h-11 max-w-full items-center justify-center gap-2 px-4 text-sm whitespace-nowrap shadow-md focus-visible:outline-white"
                        onClick={() => openPriorityItem(nextPriorityItem)}
                      >
                        <span className="truncate">{formatPriorityReadingCta(nextPriorityItem)}</span>
                        <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                      </button>
                    ) : null}

                    <button
                      type="button"
                      data-testid="teacher-open-queue"
                      onClick={() => {
                        setInboxSurface('queue');
                        window.requestAnimationFrame(() =>
                          document.querySelector<HTMLElement>('[data-testid="inbox-surface-heading"]')?.focus()
                        );
                      }}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[var(--fc-radius-button)] border border-white/25 bg-white/10 px-3.5 text-sm font-semibold text-white whitespace-nowrap hover:bg-white/20 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      <span>Xem hàng đợi{countsReady ? ` (${pendingCount})` : ''}</span>
                    </button>
                  </div>
                </div>
              </SpotlightCard>

              {/* Out-of-scope notice when current class/track has 0 pending */}
              {countsReady && (selectedClassId !== 'all' || selectedTrack !== 'all') &&
              pendingCount === 0 && otherScopeNeedsActionCount > 0 ? (
                <div className="fc-card flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5" data-tone="caution">
                  <p className="flex min-w-0 items-center gap-2 text-sm text-[var(--fc-ui-text)]">
                    <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--fc-study-pending)]" />
                    <span><strong>{otherScopeNeedsActionCount} bài cần xử lý</strong> ở lớp hoặc lộ trình khác.</span>
                  </p>
                  <button
                    type="button"
                    className="fc-button min-h-10 px-3 text-xs"
                    onClick={() => {
                      onClearFilters();
                      resetInboxFilters();
                    }}
                  >
                    Xem tất cả lớp
                  </button>
                </div>
              ) : null}

              {/* Immediate Queue Preview Strip (single source of pending count) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                  {countsReady ? (
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <h2 className="text-sm font-bold text-[var(--fc-ui-text)]">Còn lại trong hàng đợi</h2>
                      <p aria-live="polite" className="text-xs font-semibold text-[var(--fc-ui-muted)] tabular-nums">
                        {manualCount} bài cần chấm tay · {reviewCount} bài cần kiểm tra
                      </p>
                    </div>
                  ) : (
                    <span className="text-xs text-[var(--fc-ui-muted)]">Đang cập nhật hàng đợi…</span>
                  )}

                  {countsReady && pendingCount > 0 ? (
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lối tắt lọc bài">
                      <button
                        type="button"
                        className="fc-chip min-h-9 px-2.5 text-xs"
                        data-testid="teacher-manual-filter"
                        aria-pressed={statusTab === 'needs_manual_grading'}
                        disabled={manualCount === 0}
                        onClick={() =>
                          setStatusTab(
                            statusTab === 'needs_manual_grading' ? 'needs_action' : 'needs_manual_grading'
                          )
                        }
                      >
                        Cần chấm tay
                      </button>
                      <button
                        type="button"
                        className="fc-chip min-h-9 px-2.5 text-xs"
                        data-testid="teacher-review-filter"
                        aria-pressed={statusTab === 'needs_homework_review'}
                        disabled={reviewCount === 0}
                        onClick={() =>
                          setStatusTab(
                            statusTab === 'needs_homework_review' ? 'needs_action' : 'needs_homework_review'
                          )
                        }
                      >
                        Cần kiểm tra
                      </button>
                    </div>
                  ) : null}
                </div>

                {countsReady ? (
                  <ol
                    className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] divide-y divide-[var(--fc-ui-divider)] overflow-hidden"
                    data-testid="teacher-queue-preview"
                  >
                    {pagedInboxItems
                      .filter((item) => item.id !== nextPriorityItem?.id && isNeedsTeacherAction(item.reviewState))
                      .slice(0, 5)
                      .map((item) => {
                        const wait = formatCompactWaitDurationVi(item.submittedAt);
                        const isManual = item.reviewState === 'needs_manual_grading';
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => openPriorityItem(item)}
                              className="group flex min-h-11 w-full min-w-0 items-center gap-3 px-3.5 py-2 text-left text-sm hover:bg-[var(--fc-ui-workspace)] transition-colors"
                            >
                              <span className="w-28 shrink-0 truncate font-semibold text-[var(--fc-ui-text)]">
                                {item.studentName}
                                {item.isDemoStudent || item.isTestStudent ? ' (Test)' : ''}
                              </span>
                              <span className="min-w-0 flex-1 truncate text-[var(--fc-ui-muted)]">
                                {item.title}
                              </span>
                              <span className="hidden sm:inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[var(--fc-ui-text)]">
                                <span
                                  aria-hidden="true"
                                  className={`h-2 w-2 rounded-full ${
                                    item.isPartial
                                      ? 'bg-[var(--fc-study-pending)]'
                                      : isManual
                                        ? 'bg-[var(--fc-study-error)]'
                                        : 'bg-[var(--fc-study-primary)]'
                                  }`}
                                />
                                {queueStatus(item)}
                              </span>
                              <span className="hidden md:inline shrink-0 w-16 text-right text-xs tabular-nums text-[var(--fc-ui-muted)]">
                                {wait.label}
                              </span>
                              <ArrowRight
                                aria-hidden="true"
                                className="h-4 w-4 shrink-0 text-[var(--fc-ui-muted)] transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none"
                              />
                            </button>
                          </li>
                        );
                      })}
                  </ol>
                ) : null}
              </div>

              {/* Momentum alerts moved OUT of grading flow & collapsed to 1 row by default */}
              <TeacherMomentumAlertsStrip
                selectedClassId={selectedClassId}
                onSelectStudent={(stuId) => {
                  setSelectedStudentId(stuId);
                  setInboxSurface('queue');
                }}
                onNotify={onNotify}
              />
            </section>
          ) : (
            <section aria-label="Hộp thư chấm bài" data-testid="teacher-work-center" className="min-w-0 space-y-2.5">
              {/* Pinned compact sticky header: Title + Tabs + Single-row Search & Filters */}
              <div className="sticky top-14 z-20 -mx-4 px-4 sm:-mx-6 sm:px-6 pt-1 pb-2 bg-[var(--fc-ui-paper)]/96 backdrop-blur-xs border-b border-[var(--fc-ui-divider)] space-y-2">
                {/* Row 1: Title + Count + Mode switch */}
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <button
                      type="button"
                      className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)] hover:text-[var(--fc-ui-text)] transition-colors"
                      onClick={() => {
                        setInboxSurface('priority');
                        setQueueSearch('');
                        setDebouncedQueueSearch('');
                        window.requestAnimationFrame(() =>
                          document.querySelector<HTMLElement>('[data-testid="inbox-surface-heading"]')?.focus()
                        );
                      }}
                    >
                      <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Hôm nay</span>
                    </button>
                    <h1 tabIndex={-1} data-testid="inbox-surface-heading" className="text-lg font-bold tracking-tight text-[var(--fc-ui-text)] truncate">
                      Hộp thư chấm bài
                    </h1>
                    <span className="hidden sm:inline text-xs text-[var(--fc-ui-muted)] truncate" data-testid="teacher-inbox-scope">
                      {scopeLabel}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {countsReady ? (
                      <p aria-live="polite" className="text-sm font-bold text-[var(--fc-ui-text)] tabular-nums">
                        {pendingCount} bài đang chờ
                      </p>
                    ) : null}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Ma trận tiến độ lớp"
                        onClick={() => setViewMode('matrix')}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] px-2.5 text-xs font-semibold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Ma trận</span>
                      </button>
                      <button
                        type="button"
                        aria-label="Báo lỗi và góp ý"
                        onClick={() => setViewMode('issues')}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] px-2.5 text-xs font-semibold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Báo lỗi{openIssuesCount > 0 ? ` (${openIssuesCount})` : ''}</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRefresh()}
                      aria-label="Làm mới hàng đợi"
                      className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingModules ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>

                {/* Row 2: Primary Status Tabs ([Tất cả 8] [Chấm tay 2] [Kiểm tra 6] [Chấm dở]) */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Phân loại hàng đợi">
                    {(
                      [
                        { id: 'needs_action' as const, label: 'Tất cả', count: pendingCount, testId: 'teacher-all-filter' },
                        { id: 'needs_manual_grading' as const, label: 'Chấm tay', count: manualCount, testId: 'teacher-manual-filter' },
                        { id: 'needs_homework_review' as const, label: 'Kiểm tra', count: reviewCount, testId: 'teacher-review-filter' },
                        { id: 'partially_graded' as const, label: 'Chấm dở', count: partialCount, testId: 'teacher-partial-filter' },
                      ] as const
                    ).map((tab) => {
                      const active = statusTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          data-testid={tab.testId}
                          aria-pressed={active}
                          onClick={() => setStatusTab(tab.id)}
                          className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors tabular-nums ${
                            active
                              ? 'bg-[var(--fc-study-text)] text-white border-[var(--fc-study-text)]'
                              : 'bg-[var(--fc-ui-surface)] text-[var(--fc-ui-text)] border-[var(--fc-ui-divider)] hover:bg-[var(--fc-ui-workspace)]'
                          }`}
                        >
                          <span>{tab.label}</span>
                          {countsReady && (tab.count > 0 || tab.id !== 'partially_graded') ? (
                            <span
                              className={`text-[11px] font-bold ${
                                active ? 'text-white/85' : 'text-[var(--fc-ui-muted)]'
                              }`}
                            >
                              {tab.count}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}

                    {statusTab === 'waiting_student_redo' || statusTab === 'reviewed_completed' || statusTab === 'all' ? (
                      <button
                        type="button"
                        onClick={() => setStatusTab('needs_action')}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] px-2.5 text-xs font-semibold text-[var(--fc-study-primary)]"
                      >
                        <span>{INBOX_STATUS_LABELS[statusTab]}</span>
                        <span aria-hidden="true">×</span>
                      </button>
                    ) : null}
                  </div>

                  {countsReady && sortedTimes.length > 0 ? (
                    <span className="hidden lg:inline text-xs text-[var(--fc-ui-muted)] tabular-nums">
                      Trung vị {medianSeconds}s/bài · {sortedTimes.length} đã chấm
                    </span>
                  ) : null}
                </div>

                {/* Row 3: Single-row Search + Class + Skill + Sort + More filters */}
                <div className="flex min-w-0 flex-wrap items-center gap-2 md:flex-nowrap">
                  <label className="relative block min-w-[180px] flex-1">
                    <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fc-ui-muted)]" />
                    <input
                      ref={queueSearchField}
                      type="search"
                      value={queueSearch}
                      onChange={(event) => setQueueSearch(event.target.value)}
                      aria-label="Tìm học sinh, bài tập"
                      placeholder="Tìm học sinh, bài tập..."
                      className="h-9 w-full rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] pl-8 pr-3 text-sm text-[var(--fc-ui-text)] placeholder:text-[var(--fc-ui-muted)] focus:border-[var(--fc-study-primary)] focus:outline-none"
                    />
                  </label>

                  {onSelectClass ? (
                    <select
                      aria-label="Lọc theo lớp"
                      value={selectedClassId}
                      onChange={(e) => onSelectClass(e.target.value)}
                      className="h-9 shrink-0 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] max-w-[160px]"
                    >
                      <option value="all">Lớp: Tất cả</option>
                      {activeClasses.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name}
                        </option>
                      ))}
                    </select>
                  ) : null}

                  {availableReadingBooks.length > 0 ? (
                    <select
                      aria-label="Lọc theo đầu sách"
                      data-testid="inbox-book-filter"
                      value={bookFilter}
                      onChange={(e) => setBookFilter(e.target.value)}
                      className="h-9 shrink-0 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] max-w-[170px]"
                    >
                      <option value="all">Sách: Tất cả</option>
                      {availableReadingBooks.map((book) => (
                        <option key={book} value={book}>
                          {book}
                        </option>
                      ))}
                    </select>
                  ) : null}

                  <select
                    aria-label="Loại bài"
                    value={skillFilter}
                    onChange={(e) => setSkillFilter(e.target.value as InboxSkillFilter)}
                    className="h-9 shrink-0 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] max-w-[160px]"
                  >
                    {SKILL_FILTER_ORDER.map((sk) => (
                      <option key={sk} value={sk}>
                        {sk === 'all' ? 'Loại bài: Tất cả' : SKILL_BADGE_META[sk].label}
                        {(skillBadges.get(sk)?.pending ?? 0) > 0 && sk !== 'all'
                          ? ` (${skillBadges.get(sk)?.pending})`
                          : ''}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Sắp xếp"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as QueueSortOrder)}
                    className="h-9 shrink-0 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] px-2.5 text-xs font-semibold text-[var(--fc-ui-text)]"
                  >
                    {QUEUE_SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <details
                    ref={filtersDetailsRef}
                    data-testid="teacher-inbox-filters"
                    className="relative shrink-0"
                  >
                    <summary
                      ref={queueFiltersSummary}
                      className="flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fc-study-primary)] [&::-webkit-details-marker]:hidden"
                    >
                      <SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Khác</span>
                      <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
                    </summary>
                    <div className="fc-popover absolute right-0 z-30 mt-1.5 w-72 max-w-[calc(100vw-2rem)] space-y-2.5 p-3">
                      <label className="grid gap-1 text-xs font-semibold text-fc-text">
                        Trạng thái mở rộng
                        <select
                          className="fc-field block w-full px-2.5 text-sm"
                          aria-label="Trạng thái bài nộp"
                          value={statusTab}
                          onChange={(e) => setStatusTab(e.target.value as InboxStatusTab)}
                        >
                          {Object.entries(INBOX_STATUS_LABELS).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                              {countsReady ? ` (${tier1Counts[value as InboxStatusTab]})` : ''}
                            </option>
                          ))}
                        </select>
                      </label>

                      {digestStudents.length > 0 || selectedStudentId ? (
                        <label className="grid gap-1 text-xs font-semibold text-fc-text">
                          Học sinh cần xử lý
                          <select
                            className="fc-field block w-full px-2.5 text-sm"
                            aria-label="Học sinh cần xử lý"
                            value={selectedStudentId ?? ''}
                            onChange={(e) => setSelectedStudentId(e.target.value || null)}
                          >
                            <option value="">Tất cả học sinh</option>
                            {selectedStudentId &&
                            !digestStudents.some((s) => s.studentId === selectedStudentId) ? (
                              <option value={selectedStudentId}>
                                {studentMap.get(selectedStudentId)?.name ?? 'Học sinh đã chọn'}
                              </option>
                            ) : null}
                            {digestStudents.map((student) => (
                              <option key={student.studentId} value={student.studentId}>
                                {student.studentName}
                                {student.isTestStudent ? ' (Test)' : ''}
                                {student.summaryText ? ` · ${student.summaryText}` : ''}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : null}

                      <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs font-semibold text-fc-text">
                        <input
                          type="checkbox"
                          data-testid="inbox-unseen-feedback-filter"
                          checked={onlyUnseenFeedback}
                          onChange={toggleUnseenFeedback}
                        />
                        Nhận xét chưa đọc{countsReady ? ` (${unseenFeedbackCountInScope})` : ''}
                      </label>

                      {hiddenDemoCount > 0 || showDemoItems ? (
                        <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs font-semibold text-fc-text">
                          <input
                            type="checkbox"
                            checked={showDemoItems}
                            onChange={() => setShowDemoItems((v) => !v)}
                          />
                          Hiện bài HS Test ({hiddenDemoCount})
                        </label>
                      ) : null}

                      {hasInboxFilters ? (
                        <button
                          type="button"
                          className="fc-button w-full px-3 text-xs"
                          onClick={resetInboxFilters}
                        >
                          Đặt lại bộ lọc
                        </button>
                      ) : null}
                    </div>
                  </details>
                </div>
              </div>

              {/* Out-of-scope banner */}
              {countsReady && (selectedClassId !== 'all' || selectedTrack !== 'all') &&
              pendingCount === 0 && otherScopeNeedsActionCount > 0 ? (
                <div className="fc-card flex flex-wrap items-center justify-between gap-2 px-3 py-2" data-tone="caution">
                  <p className="flex min-w-0 items-center gap-2 text-sm text-[var(--fc-ui-text)]">
                    <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--fc-study-pending)]" />
                    <span><strong>{otherScopeNeedsActionCount} bài cần xử lý</strong> ở lớp hoặc lộ trình khác.</span>
                  </p>
                  <button
                    type="button"
                    className="fc-button min-h-10 px-3 text-xs"
                    onClick={() => {
                      onClearFilters();
                      resetInboxFilters();
                    }}
                  >
                    Xem tất cả lớp
                  </button>
                </div>
              ) : null}

              {/* Responsive Queue Table */}
              <section aria-label="Danh sách bài nộp" data-testid="teacher-flat-queue" className="min-w-0">
                {queueFailed ? (
                  <div role="status" data-testid="teacher-queue-error" className="fc-panel mb-2 flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                    <span>
                      {queueReady && queueItems.length
                        ? 'Không thể cập nhật. Các bài bên dưới là dữ liệu đã tải trước đó.'
                        : 'Chưa tải được hàng đợi để xác nhận kết quả.'}
                    </span>
                    <button type="button" className="fc-button px-3 text-xs" onClick={() => onRefresh()}>
                      Thử lại
                    </button>
                  </div>
                ) : !countsReady && !queueItems.length ? (
                  <p role="status" className="px-1 py-3 text-sm text-[var(--fc-ui-muted)]">
                    Đang tải bài nộp…
                  </p>
                ) : null}

                {queueItems.length ? (
                  <div className={`fc-context-workbench fc-context-workbench--queue${queueItems.some(q=>q.id===previewQueueId)?' fc-context-workbench--queue-open':''}`}>
                  <div role="region" aria-labelledby="queue-table-caption" className="fc-queue-table-wrap">
                    <table className="fc-queue-table">
                      <caption id="queue-table-caption" className="sr-only">
                        Danh sách bài nộp đang chờ chấm
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col" className="fc-qcol-student">Học sinh</th>
                          <th scope="col" className="fc-qcol-title">Bài làm</th>
                          <th scope="col" className="fc-qcol-status">Trạng thái</th>
                          <th scope="col" className="fc-qcol-wait">Chờ</th>
                          <th scope="col" className="fc-qcol-action">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {queueItems.map((item) => {
                          const waiting = formatCompactWaitDurationVi(item.submittedAt);
                          const isManual = item.reviewState === 'needs_manual_grading';
                          const isHomework = item.reviewState === 'needs_homework_review';
                          const priority = countsReady && item.id === nextPriorityItem?.id;
                          const receipt = findReceiptForItem(item);
                          const isExpanded = expandedQueueItem === item.id;
                          const rowExtras =
                            isHomework ||
                            Boolean(item.previewSnippet) ||
                            receipt ||
                            (item.skill === 'exam' && item.examSubmissionId && onDeleteSubmission);
                          return (
                            <React.Fragment key={item.id}>
                              <tr
                                id={`inbox-item-${item.id}`}
                                className={`fc-queue-row ${priority ? 'fc-queue-row-priority' : ''}`}
                              >
                                <th scope="row" className="fc-qcol-student text-left font-bold">
                                  <span className="block truncate" title={item.studentName}>
                                    {item.studentName}
                                    {item.isDemoStudent || item.isTestStudent ? (
                                      <span className="ml-1 fc-badge">Test</span>
                                    ) : null}
                                  </span>
                                </th>
                                <td className="fc-qcol-title min-w-0">
                                  <div className="min-w-0">
                                    <button type="button" aria-pressed={previewQueueId===item.id} onClick={()=>setPreviewQueueId(item.id)} className="fc-context-workbench__select block text-left text-sm font-semibold" title={item.title}>{item.title}</button>
                                    <p className="truncate text-xs text-[var(--fc-ui-muted)]">
                                      {queueSkill(item)}
                                      {isManual ? (
                                        <span className="ml-1.5 inline-flex items-center rounded bg-[var(--fc-study-error-bg)] px-1.5 py-0.2 text-[10px] font-bold text-[var(--fc-study-error)]">
                                          Cần GV chấm
                                        </span>
                                      ) : isHomework ? (
                                        <span className="ml-1.5 inline-flex items-center rounded bg-[var(--fc-study-selected)] px-1.5 py-0.2 text-[10px] font-bold text-[var(--fc-study-primary)]">
                                          Tự chấm · kiểm tra
                                        </span>
                                      ) : null}
                                      {item.readingAudit?.ungradedOpenCount ? (
                                        <span className="ml-1.5 font-semibold text-[var(--fc-study-pending)] tabular-nums">
                                          · {item.readingAudit.ungradedOpenCount} phần tự luận
                                        </span>
                                      ) : null}
                                      {item.scoreLabel ? ` · ${item.scoreLabel}` : ''}
                                      {item.warningLabel ? ` · ${item.warningLabel}` : ''}
                                    </p>
                                  </div>
                                </td>
                                <td className="fc-qcol-status whitespace-nowrap text-xs font-semibold">
                                  <span
                                    aria-hidden="true"
                                    className={`mr-1.5 inline-block h-2 w-2 rounded-full ${
                                      item.isPartial
                                        ? 'bg-[var(--fc-study-pending)]'
                                        : isManual
                                          ? 'bg-[var(--fc-study-error)]'
                                          : isHomework
                                            ? 'bg-[var(--fc-study-primary)]'
                                            : item.reviewState === 'reviewed_completed'
                                              ? 'bg-[var(--fc-study-success)]'
                                              : 'bg-[var(--fc-ui-muted)]'
                                    }`}
                                  />
                                  {queueStatus(item)}
                                </td>
                                <td
                                  className={`fc-qcol-wait whitespace-nowrap text-xs tabular-nums ${
                                    waiting.isUrgent
                                      ? 'font-semibold text-[var(--fc-study-pending)]'
                                      : 'text-[var(--fc-ui-muted)]'
                                  }`}
                                  title={formatDateVi(item.submittedAt)}
                                >
                                  {waiting.label}
                                </td>
                                <td className="fc-qcol-action">
                                  <div className="flex items-center justify-end gap-1">
                                    <button
                                      type="button"
                                      data-inbox-primary-action
                                      data-variant={priority ? 'accent' : 'ghost'}
                                      className="fc-button inline-flex min-h-11 items-center justify-center gap-1 px-2.5 text-xs whitespace-nowrap"
                                      onClick={() => handleOpenInboxItem(item)}
                                    >
                                      {isManual ? 'Mở bài chấm' : 'Mở bài làm'}
                                      <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                                    </button>
                                    {rowExtras ? (
                                      <button
                                        type="button"
                                        data-variant="ghost"
                                        className="fc-button inline-flex min-h-11 min-w-10 shrink-0 items-center justify-center"
                                        aria-label={`Chi tiết bài nộp của ${item.studentName}`}
                                        aria-expanded={isExpanded}
                                        aria-controls={`inbox-extra-${item.id}`}
                                        onClick={() => setExpandedQueueItem(isExpanded ? null : item.id)}
                                      >
                                        <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
                                      </button>
                                    ) : null}
                                  </div>
                                </td>
                              </tr>
                              {rowExtras && isExpanded ? (
                                <tr id={`inbox-extra-${item.id}`} className="fc-queue-row-extra">
                                  <td colSpan={5}>
                                    <div className="min-w-0 space-y-2">
                                      {item.classNames.length ? (
                                        <p className="text-xs text-[var(--fc-ui-muted)]">{item.classNames.join(', ')}</p>
                                      ) : null}
                                      {item.previewSnippet ? (
                                        <p className="break-words text-xs text-[var(--fc-ui-muted)]">{item.previewSnippet}</p>
                                      ) : null}
                                      {receipt ? (
                                        <FeedbackReceiptBadge receipt={receipt} studentName={item.studentName} mode="compact" />
                                      ) : null}
                                      {isHomework ? (
                                        <div className="flex flex-wrap items-center gap-2">
                                          <input
                                            type="text"
                                            aria-label="Lời dặn cho học sinh (không bắt buộc)"
                                            placeholder="Ghi lời dặn (không bắt buộc)…"
                                            className="fc-field min-w-0 flex-[1_1_14rem] px-3 text-sm"
                                            value={homeworkQuickNotes[item.id] ?? ''}
                                            onChange={(e) =>
                                              setHomeworkQuickNotes((prev) => ({
                                                ...prev,
                                                [item.id]: e.target.value,
                                              }))
                                            }
                                          />
                                          <button
                                            type="button"
                                            data-variant="primary"
                                            className="fc-button px-3 text-xs"
                                            onClick={() => void handleQuickApproveHomework(item)}
                                            disabled={approvingItemId === item.id}
                                          >
                                            {approvingItemId === item.id ? 'Đang lưu…' : 'Đánh dấu Đã chấm'}
                                          </button>
                                          {onOpenErrorBankForStudent && item.skill === 'exam' ? (
                                            <button
                                              type="button"
                                              className="fc-link px-2 text-xs"
                                              onClick={() => onOpenErrorBankForStudent(item.studentId)}
                                            >
                                              Kho Câu yếu
                                            </button>
                                          ) : null}
                                        </div>
                                      ) : null}
                                      {item.skill === 'exam' && item.examSubmissionId && onDeleteSubmission ? (
                                        <button
                                          type="button"
                                          className="fc-button inline-flex items-center gap-2 px-2.5 text-xs"
                                          onClick={() => setDeleteExamSubTarget(item.examSubmissionId!)}
                                        >
                                          <Trash2 aria-hidden="true" className="h-4 w-4" /> Xóa lượt nộp
                                        </button>
                                      ) : null}
                                    </div>
                                  </td>
                                </tr>
                              ) : null}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {(() => { const preview=queueItems.find(q=>q.id===previewQueueId); return preview && <aside className="fc-context-workbench__detail" data-testid="inbox-context-preview" aria-label="Xem bài đang chọn"><div className="flex items-center justify-between gap-2"><span className="fc-context-workbench__kicker">{preview.studentName} · {queueSkill(preview)}</span><button type="button" className="fc-button min-h-11 px-2 text-xs" onClick={()=>setPreviewQueueId(null)}>Đóng xem trước</button></div><h3>{preview.title}</h3><div className="fc-context-workbench__dark"><p>{preview.previewSnippet || 'Mở bài để xem nội dung đầy đủ.'}</p><small>{queueStatus(preview)}{preview.scoreLabel ? ` · ${preview.scoreLabel}` : ''}</small></div><h4>Phản hồi</h4><p>Chọn mở bài để xem nội dung và ghi nhận xét cho đúng lần nộp, không gửi điểm từ bản xem trước.</p><button type="button" className="fc-button min-h-11 px-3" data-variant="primary" onClick={()=>handleOpenInboxItem(preview)}>Mở trình chấm</button></aside>; })()}
                  </div>
                ) : emptyState ? (
                  <div
                    className="fc-panel grid min-w-0 gap-3 px-4 py-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:px-5"
                    data-testid={`teacher-queue-empty-${emptyState.kind}`}
                  >
                    <span aria-hidden="true" className="fc-marker h-10 w-10">
                      {emptyState.kind === 'search' ? <SearchX className="h-5 w-5" /> : <Inbox className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0">
                      <div role="status">
                        <h2 className="text-base font-semibold text-[var(--fc-ui-text)]">{emptyState.title}</h2>
                        <p className="mt-1 text-sm text-[var(--fc-ui-muted)]">{emptyState.detail}</p>
                      </div>
                      {emptyState.action ? (
                        <button
                          type="button"
                          className="fc-button mt-3 max-w-full px-3 text-sm"
                          onClick={emptyState.action.run}
                        >
                          {emptyState.action.label}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {queueReady && totalInboxPages > 1 ? (
                  <div className="flex justify-center py-3">
                    <FcPagination currentPage={safeInboxPage} totalPages={totalInboxPages} onPageChange={setInboxPage} />
                  </div>
                ) : null}
              </section>
            </section>
          )}
        </div>
      ) : null}

      {/* ===================== VIEW 2: GOOGLE CLASSROOM PROGRESS MATRIX ===================== */}
      {viewMode === 'matrix' ? (
        <div className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-fc-divider pb-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-semibold text-fc-muted">
                Xem Sổ tiến độ Lớp:
              </span>
              {activeClasses.length > 0 ? (
                <select
                  value={matrixClass?.id ?? ''}
                  aria-label="Lớp trong sổ tiến độ"
                  onChange={(e) => {
                    selectStudent('');
                    setMatrixClassId(e.target.value);
                    onSelectClass?.(e.target.value);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                >
                  {activeClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs text-fc-muted">Chưa có lớp học</span>
              )}
              {matrixClass && matrixStudents.length > 0 && (
                <label className="flex flex-wrap items-center gap-2 text-xs font-semibold text-fc-text">
                  Bài chưa hoàn thành
                  <select aria-label="Theo dõi bài chưa hoàn thành theo học sinh"
                    value={focusStudent?.id ?? ''} onChange={e => selectStudent(e.target.value)}
                    className="min-h-10 max-w-full rounded-lg border border-fc-divider bg-white px-3 text-sm">
                    <option value="">Cả lớp</option>
                    {matrixStudents.map(stu => <option key={stu.id} value={stu.id}>{stu.name}</option>)}
                  </select>
                </label>
              )}
              {matrixClass && !focusStudent ? (
                <span className="text-xs text-fc-muted">
                  ({matrixStudents.length} HS · {filteredMatrixColumns.length} đầu bài phù hợp)
                </span>
              ) : null}
            </div>

            {matrixClass && !focusStudent ? (
              <button
                type="button"
                disabled={matrixBlocked || !filteredMatrixColumns.length || !matrixStudents.length}
                onClick={() => void handleCopyMatrixZaloReminder()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-xs font-semibold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Sao chép lời nhắc cả lớp</span>
              </button>
            ) : null}
          </div>

          {matrixFailed ? (
            <div role="alert" className="text-sm text-fc-error">Thiếu dữ liệu tiến độ. Hãy làm mới để kiểm tra trước khi nhắc bài.</div>
          ) : matrixBusy ? <div role="status" className="text-sm text-fc-muted">Đang cập nhật tiến độ…</div> : null}
          {focusStudent && personal && !matrixBlocked && (
            <StudentOutstandingWork skillLabels={SKILL_BADGE_META} name={focusStudent.name} work={personal} onBack={() => selectStudent('')}
              hubLink={buildStudentHubLink()} onNotify={onNotify} />
          )}
          {matrixClass && !focusStudent ? (
            <div className="bg-[var(--fc-study-workspace)]/80 border border-[var(--fc-ui-divider)]/80 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Thời gian và tình trạng bài"
                  value={matrixTimeScope}
                  onChange={(e) =>
                    setMatrixTimeScope(e.target.value as typeof matrixTimeScope)
                  }
                  className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-[var(--fc-ui-divider)] rounded-lg text-fc-text"
                >
                  <option value="active">Đang mở / Cần hoàn thành</option>
                  <option value="last_14d">14 ngày gần đây</option>
                  <option value="last_30d">30 ngày gần đây</option>
                  <option value="overdue_or_missing">Bài còn nợ / Quá hạn</option>
                  <option value="all">Tất cả bài của lớp</option>
                </select>

                <select
                  aria-label="Kỹ năng của bài"
                  value={matrixSkillFilter}
                  onChange={(e) =>
                    setMatrixSkillFilter(e.target.value as typeof matrixSkillFilter)
                  }
                  className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-[var(--fc-ui-divider)] rounded-lg text-fc-text"
                >
                  <option value="all">Tất cả kỹ năng</option>
                  <option value="writing_clinic">Writing &amp; Cấu trúc</option>
                  <option value="speaking">Speaking</option>
                  <option value="speed_reading">Đọc nhanh</option>
                  <option value="exam">Đề thi</option>
                  <option value="listening_redo">Làm lại Listening (2 bước)</option>
                  <option value="error_redo">Làm lại câu yếu chọn lọc</option>
                  <option value="reading">Đọc mở rộng</option>
                  <option value="video_worksheet">Phiếu video</option>
                </select>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-fc-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    aria-label="Tìm tên bài trong ma trận"
                    value={matrixSearch}
                    onChange={(e) => setMatrixSearch(e.target.value)}
                    placeholder="Tìm nhanh tên bài..."
                    className="pl-8 pr-2.5 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg w-44 focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]/20"
                  />
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-fc-text cursor-pointer px-2 py-1 rounded-lg bg-white border border-[var(--fc-ui-divider)]">
                  <input
                    type="checkbox"
                    checked={includeIndividualTasks}
                    onChange={(e) => setIncludeIndividualTasks(e.target.checked)}
                    className="rounded border-fc-control text-[var(--fc-study-primary)]"
                  />
                  <span>Hiện cả bài giao riêng lẻ cho HS trong lớp</span>
                </label>
              </div>

              {filteredMatrixColumns.length > MATRIX_PAGE_SIZE ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[var(--fc-ui-muted)] tabular-nums">
                    Trang cột {safeMatrixPage + 1}/{totalMatrixPages}
                  </span>
                  <FcPagination
                    currentPage={safeMatrixPage + 1}
                    totalPages={totalMatrixPages}
                    onPageChange={(page) => setMatrixPage(page - 1)}
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          {focusStudent || matrixBlocked ? null : !matrixClass ? (
            <div className="py-10 text-center space-y-2 text-xs text-fc-muted">
              <div>Bạn chưa tạo lớp học nào.</div>
              <button
                type="button"
                onClick={() => onNavigateTab('classes')}
                className="px-3.5 py-2 rounded-lg bg-[var(--fc-study-primary)] text-white font-semibold"
              >
                Mở không gian Lớp học để tạo lớp
              </button>
            </div>
          ) : matrixStudents.length === 0 || filteredMatrixColumns.length === 0 ? (
            <div className="py-10 text-center space-y-2 text-xs text-fc-muted">
              <div>
                {matrixStudents.length === 0
                  ? `Lớp "${matrixClass.name}" chưa có học viên.`
                  : `Không có đầu bài nào giao riêng cho lớp "${matrixClass.name}" trong bộ lọc hiện tại (đề link tự do không gắn lớp đã được ẩn).`}
              </div>
              {matrixStudents.length > 0 && allMatrixColumns.length > 0 && matrixTimeScope !== 'all' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMatrixTimeScope('all');
                    setMatrixSkillFilter('all');
                    setMatrixSearch('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white border border-[var(--fc-ui-divider)] font-semibold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
                >
                  Xem tất cả {allMatrixColumns.length} bài của lớp
                </button>
              ) : null}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/90">
                    <th className="py-2.5 px-3 text-left font-bold text-fc-text sticky left-0 z-20 bg-[var(--fc-study-workspace)] min-w-[160px] shadow-[1px_0_0_0_#e2e8f0]">
                      Học viên
                    </th>
                    {matrixColumns.map((col) => {
                      const sk = SKILL_BADGE_META[col.skill];
                      return (
                        <th
                          key={col.key}
                          className="py-2 px-2.5 text-left font-semibold text-fc-text min-w-[140px]"
                        >
                          <div className="text-[10px] font-bold text-[var(--fc-study-primary)]">
                            {sk.label}
                          </div>
                          <div className="max-w-[180px] break-words" title={col.title}>
                            {col.title}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-fc-divider">
                  {matrixStudents.map((stu) => (
                    <tr key={stu.id} className="hover:bg-[var(--fc-study-workspace)]/60">
                      <td className="py-2.5 px-3 font-semibold text-[var(--fc-ui-text)] sticky left-0 z-10 bg-white shadow-[1px_0_0_0_#f1f5f9]">
                        <button type="button" className="min-h-9 text-left font-bold text-fc-pressed hover:underline"
                          aria-label={'Bài chưa hoàn thành của ' + stu.name}
                          onClick={() => selectStudent(stu.id)}>{stu.name} →</button>
                      </td>
                      {matrixColumns.map((col) => {
                        const cell = col.getCell(stu.id);
                        if (cell.status === 'not_assigned') {
                          return (
                            <td key={col.key} className="py-2 px-2.5">
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--fc-study-workspace)] text-fc-muted border border-[var(--fc-ui-divider)]/70"
                                title="Bài giao riêng cho học viên khác trong lớp"
                              >
                                — Không giao
                              </span>
                            </td>
                          );
                        }
                        const meta = PROGRESS_STATUS_META[cell.status];
                        return (
                          <td key={col.key} className="py-2 px-2.5">
                            <div className="flex flex-col items-start gap-0.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.badgeClass}`}
                              >
                                <span>{cell.draft ? 'Đang làm dở' : meta.shortLabel}</span>
                                {cell.label ? (
                                  <span className="tabular-nums">
                                    · {cell.label}
                                  </span>
                                ) : null}
                              </span>
                              {cell.dueAt && <span className="text-fc-muted">Hạn {new Date(cell.dueAt).toLocaleString('vi-VN')}</span>}
                              {cell.overdue ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[var(--fc-study-error)]">
                                  <AlertTriangle className="w-2.5 h-2.5" /> Quá hạn
                                </span>
                              ) : null}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* ===================== VIEW 3: QUESTION ISSUE REPORTS INBOX ===================== */}
      {viewMode === 'issues' ? (
        <TeacherIssueReportsPanel
          classes={workspace.classes ?? []}
          classMembers={workspace.classMembers ?? []}
          onNavigateTab={onNavigateTab}
          onOpenWritingClinic={onOpenWritingClinic}
          onOpenCountChange={(count) => {
            setOpenIssuesCount(count);
            onOpenIssuesCountChange?.(count);
          }}
          onNotify={onNotify}
        />
      ) : null}

      <ConfirmModal
        open={Boolean(deleteExamSubTarget)}
        onCancel={() => setDeleteExamSubTarget(null)}
        onConfirm={async () => {
          if (deleteExamSubTarget && onDeleteSubmission) {
            await onDeleteSubmission(deleteExamSubTarget);
          }
          setDeleteExamSubTarget(null);
        }}
        title="Xóa lượt nộp bài này?"
        message="Lượt làm bài này của học sinh sẽ bị xóa khỏi bảng bài nộp."
        confirmLabel="Xóa bài nộp"
        variant="danger"
      />

      {/* Detail Modal for Listening 2-Step Redo */}
      <Modal
        open={Boolean(selectedListeningRedo)}
        onClose={() => setSelectedListeningRedo(null)}
        title={selectedListeningRedo?.task.title ?? 'Chi tiết Làm lại Listening'}
        subtitle={
          selectedListeningRedo
            ? `Học viên: ${
                studentMap.get(selectedListeningRedo.task.student_id)?.name ??
                'Học sinh'
              }`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {selectedListeningRedo ? (
          <div className="space-y-3">
            {(() => {
              const st = summarizeListeningRedoStats(selectedListeningRedo);
              return (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
                    <div className="text-fc-muted">Hoàn thành</div>
                    <div className="text-base font-extrabold text-[var(--fc-ui-text)] mt-0.5 tabular-nums">
                      {st.completedCount}/{st.totalCount} câu
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
                    <div className="text-fc-muted">Nghe lại TB</div>
                    <div className="text-base font-extrabold text-[var(--fc-ui-primary)] mt-0.5 tabular-nums">
                      {st.avgAudioReplays} lượt/câu
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25">
                    <div className="text-[var(--fc-study-pending)]">Chép lại tự lực</div>
                    <div className="text-base font-extrabold text-[var(--fc-study-pending)] mt-0.5 tabular-nums">
                      {st.cleanRetryItemCount} câu
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25">
                    <div className="text-[var(--fc-study-success-ink)]">Đúng lần 1 B2</div>
                    <div className="text-base font-extrabold text-[var(--fc-study-success-ink)] mt-0.5 tabular-nums">
                      {st.firstTryCorrectCount}/{st.totalCount} câu
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
              {selectedListeningRedo.task.items.map((item, idx) => {
                const prog =
                  selectedListeningRedo.submission?.item_progress?.[
                    item.question_id
                  ];
                const done = Boolean(prog?.step1_passed && prog?.step2_passed);
                return (
                  <div
                    key={`${item.question_id}-${idx}`}
                    className={`rounded-xl border p-3.5 space-y-1.5 text-xs ${
                      done
                        ? 'bg-[var(--fc-study-success-bg)]/40 border-[var(--fc-study-success)]/25'
                        : 'bg-white border-[var(--fc-ui-divider)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-[var(--fc-ui-text)]">
                        {item.part_label}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {prog ? (
                          <>
                            <span className="px-2 py-0.5 rounded-full bg-fc-workspace text-fc-text font-bold tabular-nums">
                              Nghe {prog.audio_replay_count}x
                            </span>
                            {(prog.clean_retry_count ?? 0) > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] font-bold">
                                Vòng chép lại tự lực ({prog.clean_retry_count}x)
                              </span>
                            ) : null}
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold ${
                                prog.step2_first_try_correct
                                  ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
                                  : 'bg-fc-selected text-[var(--fc-study-primary)]'
                              }`}
                            >
                              {prog.step2_first_try_correct
                                ? 'Đúng ngay lần 1 Bước 2'
                                : `Bước 2: ${prog.step2_attempts} lần chọn`}
                            </span>
                          </>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/25 font-bold">
                            Chưa làm xong
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-fc-muted">
                      <b>Câu chốt:</b> {item.target_dictation_sentence}
                    </div>
                    {prog?.final_typed_sentence ? (
                      <div className="text-fc-text bg-white px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)]">
                        <b>HS đã gõ:</b> {prog.final_typed_sentence}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {selectedListeningRedo.task.workflow_status === 'completed' ? (
              <div className="flex justify-end gap-2 pt-2 border-t border-fc-divider">
                <button
                  type="button"
                  onClick={async () => {
                    const targetId =
                      selectedListeningRedo.submission?.id ??
                      selectedListeningRedo.task.id;
                    await onMarkItemReviewed('listening_redo', targetId);
                    onNotify(
                      'Đã xác nhận kiểm duyệt bài Làm lại Listening!',
                      'success'
                    );
                    setSelectedListeningRedo(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs font-bold"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Đã duyệt bài Nghe 2 bước</span>
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* Targeted Error Redo Detail Modal */}
      <Modal
        open={Boolean(selectedErrorRedo)}
        onClose={() => setSelectedErrorRedo(null)}
        title={
          selectedErrorRedo
            ? `Chi tiết Làm lại chọn lọc · ${selectedErrorRedo.title}`
            : 'Chi tiết Làm lại chọn lọc'
        }
        maxWidthClass="max-w-3xl"
      >
        {selectedErrorRedo ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
                <div className="text-fc-muted">Trạng thái</div>
                <div className="text-sm font-extrabold text-[var(--fc-ui-text)] mt-0.5">
                  {selectedErrorRedo.workflow_status === 'completed'
                    ? 'Đã hoàn thành'
                    : 'Chờ học sinh làm'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-fc-selected border border-fc-selected-border">
                <div className="text-fc-hover">Kết quả đúng</div>
                <div className="text-base font-extrabold text-fc-pressed mt-0.5 tabular-nums">
                  {selectedErrorRedo.score_correct ?? 0}/
                  {selectedErrorRedo.score_total || selectedErrorRedo.items.length} câu
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
                <div className="text-fc-muted">Xáo trộn A–D</div>
                <div className="text-sm font-extrabold text-[var(--fc-ui-text)] mt-0.5">
                  {selectedErrorRedo.shuffle_options ? 'Có bật' : 'Tắt'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
                <div className="text-fc-muted">Trích bằng chứng</div>
                <div className="text-sm font-extrabold text-[var(--fc-ui-text)] mt-0.5">
                  {selectedErrorRedo.require_evidence ? 'Có yêu cầu' : 'Không'}
                </div>
              </div>
            </div>

            <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
              {selectedErrorRedo.items.map((item, idx) => {
                const ans =
                  selectedErrorRedo.student_answers?.[item.error_bank_id] ??
                  (item.question_id
                    ? selectedErrorRedo.student_answers?.[item.question_id]
                    : undefined);
                return (
                  <div
                    key={item.error_bank_id || item.question_id || idx}
                    className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                      ans
                        ? ans.is_correct
                          ? 'bg-[var(--fc-study-success-bg)]/40 border-[var(--fc-study-success)]/25'
                          : 'bg-[var(--fc-study-error-bg)]/40 border-[var(--fc-study-error)]/25'
                        : 'bg-[var(--fc-study-workspace)] border-[var(--fc-ui-divider)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-[var(--fc-ui-text)]">
                        Câu #{idx + 1} · Part {item.part}
                        {item.source_label ? ` · ${item.source_label}` : ''}
                      </span>
                      {ans ? (
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold ${
                            ans.is_correct
                              ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
                              : 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]'
                          }`}
                        >
                          {ans.is_correct ? '✓ Đúng' : '✕ Sai'} · HS chọn gốc ({ans.selected_original_key ?? ans.selected_display_letter ?? '—'}) / Chuẩn ({item.correct_option})
                        </span>
                      ) : (
                        <span className="text-fc-muted">Chưa làm</span>
                      )}
                    </div>
                    <p className="text-fc-text font-medium">{item.question_text}</p>
                    {ans?.evidence_quote ? (
                      <div className="px-2.5 py-1.5 rounded-lg bg-white border border-[var(--fc-ui-divider)] text-fc-text">
                        <strong>Bằng chứng HS trích:</strong> “{ans.evidence_quote}”
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {selectedErrorRedo.workflow_status === 'completed' ? (
              <div className="flex justify-end gap-2 pt-2 border-t border-fc-divider">
                <button
                  type="button"
                  onClick={async () => {
                    await onMarkItemReviewed('error_redo', selectedErrorRedo.id);
                    onNotify(
                      'Đã xác nhận kiểm tra bài Làm lại chọn lọc!',
                      'success'
                    );
                    setSelectedErrorRedo(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs font-bold"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>✓ Đánh dấu Đã kiểm tra</span>
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* Inline Reading Studio Grading Modal */}
      {activeReadingGradeItem &&
      activeReadingGradeItem.readingSubmission &&
      activeReadingGradeItem.readingSection &&
      studentMap.get(activeReadingGradeItem.studentId) ? (
        <TeacherGradingDesk {...deskProps} suspended={Boolean(quickVocabDraft)}>
          {details.required && !details.data ? (
            <div role="status" className="p-6 text-sm">
              {details.failed ? <>Không tải được chi tiết. <button type="button" className="fc-button px-3" onClick={details.retry}>Thử lại</button></> : 'Đang mở bài nộp…'}
            </div>
          ) : (
        <TeacherReadingGradingModal
          embedded
          shortcutsPaused={Boolean(quickVocabDraft)}
          key={activeReadingGradeItem.readingSubmission.id}
          allowSaveNext={Boolean(nextReading)}
          open
          bookTitle={activeReadingGradeItem.readingBookTitle ?? 'Đọc mở rộng'}
          section={details.data?.section ?? activeReadingGradeItem.readingSection}
          student={studentMap.get(activeReadingGradeItem.studentId)!}
          submission={readingBaseline ?? activeReadingGradeItem.readingSubmission}
          feedbackReceipt={findReceiptForItem(activeReadingGradeItem)}
          onMarkFollowupSeen={onMarkFollowupSeen}
          activities={details.data?.activities ?? []}
          initialFocusActivityId={activeReadingGradeItem.firstUngradedActivityId ?? null}
          feedbackDraft={readingDraft.feedbackDraft}
          itemNotesDraft={readingDraft.itemNotesDraft}
          manualEvaluationsDraft={readingDraft.manualEvaluationsDraft}
          savingReview={savingReadingReview}
          isDirtyDraft={readingDirty}
          isLocalDraftSaved={localIsCurrent}
          saveErrorMessage={readingFailure ?? null}
          advanceBanner={
            readingAdvanceNotice && readingAdvanceNotice.to === activeReadingGradeItem.readingSubmission.id
              ? {
                  text: readingAdvanceNotice.text,
                  previousStudentName: readingAdvanceNotice.previousStudentName,
                  onReopenPrevious: () => {
                    const prev = readingAdvanceNotice.previousItem;
                    setReadingAdvanceNotice(null);
                    handleOpenReadingGrading(prev);
                  },
                }
              : null
          }
          failedNotificationBanner={
            failedNotifRetry
              ? {
                  studentName: failedNotifRetry.studentName,
                  message: failedNotifRetry.message,
                  retrying: failedNotifRetry.retrying,
                  onDismiss: () => setFailedNotifRetry(null),
                  onRetry: () => {
                    setFailedNotifRetry((cur) => (cur ? { ...cur, retrying: true } : null));
                    void feedbackReceiptService
                      .notifyStudentOfTeacherFeedback(failedNotifRetry.input)
                      .then(() => {
                        setFailedNotifRetry(null);
                        onNotify(`Đã gửi lại thông báo cho ${failedNotifRetry.studentName}!`, 'success');
                      })
                      .catch((err) => {
                        setFailedNotifRetry((cur) =>
                          cur
                            ? {
                                ...cur,
                                retrying: false,
                                message:
                                  err instanceof Error ? err.message : 'Gửi thông báo thất bại.',
                              }
                            : null
                        );
                      });
                  },
                }
              : null
          }
          embeddedSaveStatus={readingSaveStatus}
          onDiscardEmbeddedDraft={localGrade?.restored && readingDirty ? discardRestoredGrade : undefined}
          hasPrevInQueue={Boolean(prevDeskItem)}
          hasNextPendingInQueue={false}
          onChangeFeedbackDraft={changeReadingFeedback}
          onChangeItemNotesDraft={value => changeReadingField('itemNotesDraft', value)}
          onChangeManualEvaluationsDraft={value => changeReadingField('manualEvaluationsDraft', value)}
          onSaveReview={handleSaveInlineReadingReview}
          onNavigatePrev={() => {
            if (prevDeskItem) pickDeskItem(prevDeskItem);
          }}
          onNavigateNextPending={() => undefined}
          onRequestReset={() => undefined}
          onRequestQuickVocab={(draft) => setQuickVocabDraft(draft)}
          onRequestCollapseRail={(collapsed) => setDeskRailCollapsed(collapsed)}
          onNotify={onNotify}
          onClose={backToQueue}
        />
          )}
        </TeacherGradingDesk>
      ) : null}

      <QuickAddVocabModal
        open={Boolean(quickVocabDraft)}
        draft={quickVocabDraft}
        students={workspace.students}
        defaultStudentId={activeReadingGradeItem?.studentId}
        mode="teacher"
        existingVocabCards={workspace.vocabCards}
        vocabLibrary={workspace.vocabLibrary}
        onClose={() => setQuickVocabDraft(null)}
        onSave={async (card) => {
          if (!onSaveVocabCard) throw new Error('Không thể lưu thẻ trong phiên này.');
          await onSaveVocabCard(card);
        }}
      />
    </div>
  );
};
