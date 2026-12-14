import type { QueueFilters, TeacherQueueResult } from '../../../services/modules/teacherGradingQueue';
import { useGradingDetails } from '../../../hooks/useGradingDetails';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  BookOpen,
  Check,
  ClipboardCheck,
  ChevronDown,
  SlidersHorizontal,
  Clock,
  Copy,
  Eye,
  FileCheck2,
  Flag,
  Headphones,
  Inbox,
  LayoutGrid,
  Mic,
  PenTool,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Stethoscope,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  AssignmentTrack,
  ClassRecord,
  ErrorBankRecord,
  ErrorRedoTaskRecord,
  ErrorTag,
  ListeningRedoWithSubmission,
  PROGRESS_STATUS_META,
  ReadingManualEvaluationEntry,
  ScoreCheckpointRecord,
  StudentFeedbackNotificationRecord,
  VocabCardRecord,
  WorkspaceSnapshot,
  isReadingFeedbackModule,
  isTestStudentAccount,
} from '../../../types';
import type { ClassroomProgressStatus, TeacherTab } from '../../../types';
import { dataService } from '../../../services/dataService';
import { issueReportService } from '../../../services/modules/issueReportService';
import type { TeacherInboxModuleData } from '../../../hooks/useTeacherInboxData';
import type { ReviewableInboxModule } from '../../../services/modules/inboxReviewService';
import { evaluateTaskForClassMatrix } from '../../../services/modules/classTrackService';
import {
  extractReadingFeedbackPreview,
  feedbackReceiptService,
} from '../../../services/modules/feedbackReceiptService';
import { summarizeListeningRedoStats } from '../../../services/modules/listeningRedoService';
import {
  INBOX_REVIEW_STATE_META,
  formatWaitDurationVi,
  isNeedsTeacherAction,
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
import { AnalyzedAnswerRow } from '../../../utils/reporting';
import { formatDateVi } from '../../../utils/srs';
import { ConfirmModal } from '../../ui/ConfirmModal';
import { Modal } from '../../ui/Modal';
import { QuickAddVocabDraft, QuickAddVocabModal } from '../../vocab/QuickAddVocabModal';
import { SubmissionReportView } from '../SubmissionReportView';
import {
  TeacherReadingGradingModal,
  getReadingGradeDraftKey,
} from '../reading/TeacherReadingGradingModal';
import { TeacherIssueReportsPanel } from './TeacherIssueReportsPanel';
import { FeedbackReceiptBadge } from '../FeedbackReceiptBadge';
import {
  LucianBreadcrumb,
  LucianElasticTabs,
  LucianPagination,
} from '../../ui/lucian';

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
  loadingModules: boolean;
  selectedClassId: string | 'all';
  selectedTrack: AssignmentTrack | 'all';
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

type InboxStatusTab = 'needs_action' | InboxReviewState | 'all';
type InboxSkillFilter = 'all' | InboxSkillType;

const SKILL_BADGE_META: Record<
  InboxSkillType,
  { label: string; icon: React.ComponentType<{ className?: string }>; cls: string }
> = {
  exam: { label: 'Đề thi', icon: FileCheck2, cls: 'bg-slate-100 text-slate-700' },
  reading: { label: 'Đọc mở rộng', icon: BookOpen, cls: 'bg-emerald-50 text-emerald-700' },
  writing: { label: 'Writing', icon: PenTool, cls: 'bg-indigo-50 text-indigo-700' },
  structure_clinic: {
    label: 'Cấu trúc câu',
    icon: Stethoscope,
    cls: 'bg-teal-50 text-teal-800',
  },
  speaking: { label: 'Speaking', icon: Mic, cls: 'bg-rose-50 text-rose-700' },
  listening_redo: {
    label: 'Nghe 2 bước',
    icon: Headphones,
    cls: 'bg-indigo-50 text-indigo-800',
  },
  error_redo: {
    label: 'Làm lại câu yếu',
    icon: RotateCcw,
    cls: 'bg-violet-50 text-violet-800',
  },
  speed_reading: { label: 'Đọc nhanh', icon: Zap, cls: 'bg-amber-50 text-amber-800' },
};

const INBOX_STATUS_LABELS: Record<InboxStatusTab, string> = {
  needs_action: 'Cần chấm & kiểm tra',
  needs_manual_grading: 'Cần chấm tay',
  needs_homework_review: 'Cần kiểm tra',
  waiting_student_redo: 'Chờ học sinh làm lại',
  reviewed_completed: 'Đã chấm xong',
  all: 'Tất cả trạng thái',
};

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
];

export const UnifiedGradingInbox: React.FC<UnifiedGradingInboxProps> = ({
  teacherId: _teacherId,
  workspace,
  moduleData,
  inboxItems,
  queueController,
  loadingModules,
  selectedClassId,
  selectedTrack,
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

  const [statusTab, setStatusTab] = useState<InboxStatusTab>('needs_action');
  const [skillFilter, setSkillFilter] = useState<InboxSkillFilter>('all');
  const [onlyUnseenFeedback, setOnlyUnseenFeedback] = useState<boolean>(false);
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
  const [readingFeedbackDraft, setReadingFeedbackDraft] = useState('');
  const [readingItemNotesDraft, setReadingItemNotesDraft] = useState<
    Record<string, unknown>
  >({});
  const [readingManualEvalsDraft, setReadingManualEvalsDraft] = useState<
    Record<string, ReadingManualEvaluationEntry>
  >({});
  const [savingReadingReview, setSavingReadingReview] = useState(false);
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
    'all' | 'writing_clinic' | 'speaking' | 'speed_reading' | 'exam' | 'reading' | 'listening_redo' | 'error_redo'
  >('all');
  const [matrixSearch, setMatrixSearch] = useState('');
  const [matrixPage, setMatrixPage] = useState(0);

  useEffect(() => {
    if (selectedClassId !== 'all') {
      setMatrixClassId(selectedClassId);
    } else if (!matrixClassId && activeClasses[0]) {
      setMatrixClassId(activeClasses[0].id);
    }
  }, [selectedClassId, activeClasses, matrixClassId]);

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
  }), [selectedClassId, selectedTrack, selectedStudentId, showDemoItems, skillFilter, statusTab, onlyUnseenFeedback, inboxPage]);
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

  // Final 2D Filtered Items (Tier 1 x Tier 2 + optional unseen feedback filter)
  const scopedItems = useMemo(() => {
    return studentScopedItems.filter((item) => {
      if (skillFilter !== 'all' && item.skill !== skillFilter) return false;
      if (onlyUnseenFeedback) {
        const rec = findReceiptForItem(item);
        if (!rec || rec.seen_at) return false;
      }
      return true;
    });
  }, [studentScopedItems, skillFilter, onlyUnseenFeedback, findReceiptForItem]);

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

  // Tier 1 Status Counts (respecting Class, Track, Demo & Student filters)
  const tier1Counts = useMemo(() => {
    if (server) return server.counts;
    let manual = 0;
    let homework = 0;
    let redo = 0;
    let done = 0;
    for (const item of scopedItems) {
      if (item.reviewState === 'needs_manual_grading') manual += 1;
      else if (item.reviewState === 'needs_homework_review') homework += 1;
      else if (item.reviewState === 'waiting_student_redo') redo += 1;
      else done += 1;
    }
    return {
      needs_action: manual + homework,
      needs_manual_grading: manual,
      needs_homework_review: homework,
      waiting_student_redo: redo,
      reviewed_completed: done,
      all: scopedItems.length,
    };
  }, [scopedItems, server]);

  const localFilteredItems = useMemo(() => {
    if (statusTab === 'all') return scopedItems;
    if (statusTab !== 'needs_action') return scopedItems.filter(i => i.reviewState === statusTab);
    return [...contextNeedsActionItems].sort((a, b) =>
      Number(b.reviewState === 'needs_manual_grading') - Number(a.reviewState === 'needs_manual_grading'));
  }, [scopedItems, statusTab, contextNeedsActionItems]);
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

  const handleOpenReadingGrading = (item: UnifiedInboxItem) => {
    const sub = item.readingSubmission;
    if (!sub) {
      onNavigateTab('reading');
      return;
    }
    let nextFeedback = sub.teacher_feedback ?? '';
    let nextNotes: Record<string, unknown> = { ...(sub.teacher_item_notes ?? {}) };
    try {
      const raw = window.localStorage.getItem(getReadingGradeDraftKey(sub.id));
      if (raw) {
        const parsed = JSON.parse(raw) as {
          feedbackDraft?: string;
          itemNotesDraft?: Record<string, unknown>;
        };
        if (typeof parsed.feedbackDraft === 'string') {
          nextFeedback = parsed.feedbackDraft;
        }
        if (parsed.itemNotesDraft && typeof parsed.itemNotesDraft === 'object') {
          nextNotes = parsed.itemNotesDraft;
        }
      }
    } catch {
      // ignore draft parse errors
    }
    setReadingFeedbackDraft(nextFeedback);
    setReadingItemNotesDraft(nextNotes);
    setReadingManualEvalsDraft({ ...(sub.manual_evaluations ?? {}) });
    openedAt.current = performance.now();
    setActiveReadingGradeItem(item);
  };

  const handleSaveInlineReadingReview = async (options?: {
    advance?: boolean;
    redoRequired?: boolean;
    markAllRemainingGraded?: boolean;
    keepPendingPartial?: boolean;
    overrideItemNotes?: Record<string, unknown>;
    manualEvaluations?: Record<string, ReadingManualEvaluationEntry>;
  }) => {
    const sub = activeReadingGradeItem?.readingSubmission;
    if (!sub) return;
    setSavingReadingReview(true);
    const redoRequired = Boolean(options?.redoRequired);
    const prevMeta = getReadingWorkflowMeta(readingItemNotesDraft);
    const nowIso = new Date().toISOString();
    let workingNotes: Record<string, unknown> = {
      ...(options?.overrideItemNotes ?? readingItemNotesDraft),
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
      options?.manualEvaluations ?? readingManualEvalsDraft;
    try {
      await dataService.reviewReadingSubmission({
        submissionId: sub.id,
        teacherFeedback: readingFeedbackDraft,
        teacherItemNotes: nextNotes,
        manualEvaluations: nextManualEvaluations,
        gradingStatus: options?.keepPendingPartial
          ? 'pending_review'
          : 'teacher_graded',
        redoRequired,
      });
      const preview =
        extractReadingFeedbackPreview(readingFeedbackDraft, nextNotes) ||
        (redoRequired
          ? 'Thầy/cô yêu cầu em xem sửa lỗi & viết lại câu chuẩn.'
          : 'Thầy/cô đã chấm và nhận xét bài đọc mở rộng.');
      const bookTitle = activeReadingGradeItem?.readingBookTitle;
      const secTitle = activeReadingGradeItem?.readingSection?.title;
      const notifTitle =
        bookTitle && secTitle
          ? `${bookTitle} · ${secTitle}`
          : activeReadingGradeItem?.title || secTitle || bookTitle || 'Đọc mở rộng';
      void feedbackReceiptService
        .notifyStudentOfTeacherFeedback({
          studentId: sub.student_id,
          moduleType: 'reading',
          sourceId: sub.id,
          containerId: activeReadingGradeItem?.readingBookId ?? sub.book_id,
          sectionKey: sub.section_id,
          title: notifTitle,
          summaryPreview: preview,
          requiresRedo: redoRequired,
        })
        .catch(() => {});
      try {
        window.localStorage.removeItem(getReadingGradeDraftKey(sub.id));
      } catch {
        // ignore
      }
      if (!options?.keepPendingPartial) {
        const seconds = Math.round((performance.now() - openedAt.current) / 1000);
        setReviewTimes(prev => [...prev.slice(-49), seconds]);
      }
      if (options?.advance && nextReading) handleOpenReadingGrading(nextReading);
      else setActiveReadingGradeItem(null);
      onRefresh('reading');
      onNotify(
        redoRequired
          ? 'Đã đánh dấu Yêu cầu HS sửa lại & gửi phản hồi Đọc mở rộng!'
          : options?.keepPendingPartial
            ? 'Đã lưu tạm nhận xét (các phần chưa chấm vẫn tiếp tục được nhắc trên Hộp thư)!'
            : 'Đã hoàn tất chấm & gửi nhận xét Đọc mở rộng!',
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Lỗi lưu nhận xét Đọc mở rộng.',
        'error'
      );
    } finally {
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

  type MatrixCellStatus = ClassroomProgressStatus | 'not_assigned';

  interface MatrixTaskColumn {
    key: string;
    skill: InboxSkillType;
    title: string;
    dueAt?: string | null;
    createdAt?: string | null;
    getCell: (studentId: string) => {
      status: MatrixCellStatus;
      label: string;
      overdue: boolean;
    };
  }

  const allMatrixColumns = useMemo<MatrixTaskColumn[]>(() => {
    if (!matrixClass || viewMode !== 'matrix') return [];
    const cols: MatrixTaskColumn[] = [];
    const nowMs = Date.now();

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
      if (!scope.includeInMatrix) continue;

      const dueMs = a.due_at ? new Date(a.due_at).getTime() : NaN;
      cols.push({
        key: `ex-${a.id}`,
        skill: 'exam',
        title: a.title,
        dueAt: a.due_at,
        createdAt: a.created_at,
        getCell: (studentId) => {
          if (!scope.assignedToWholeClass && !scope.assignedStudentIds.has(studentId)) {
            return { status: 'not_assigned', label: '', overdue: false };
          }
          const latest = (matrixExams ?? [])
            .filter((s) => s.assignment_id === a.id && s.student_id === studentId)
            .sort((x, y) => y.submitted_at.localeCompare(x.submitted_at))[0];
          const status: ClassroomProgressStatus = !latest
            ? 'not_started'
            : latest.status === 'needs_redo'
              ? 'needs_redo'
              : latest.status === 'reviewed'
                ? 'completed'
                : 'submitted_pending';
          const overdue =
            !Number.isNaN(dueMs) &&
            nowMs > dueMs &&
            (status === 'not_started' || status === 'needs_redo');
          return {
            status,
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
          const sub = writingSubs.find(
            (s) => s.task_id === wt.id && s.student_id === studentId
          );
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
          const sub = clinicSubs.find(
            (s) => s.clinic_id === sc.id && s.student_id === studentId
          );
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
          const sub = speakingSubs.find(
            (s) => s.task_id === spk.id && s.student_id === studentId
          );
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
          const latest = speedAttempts
            .filter((a) => a.task_id === sr.id && a.student_id === studentId)
            .sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
          const status: ClassroomProgressStatus = latest
            ? 'completed'
            : 'not_started';
          const overdue = !Number.isNaN(dueMs) && nowMs > dueMs && !latest;
          return {
            status,
            label: latest?.wpm_score ? `${latest.wpm_score}wpm` : '',
            overdue,
          };
        },
      });
    }

    // 6. Extensive Reading (scoped via parent book's assigned_student_ids)
    const rBooksMap = new Map(
      (workspace.readingBooks ?? []).map((b) => [b.id, b])
    );
    const rActs = workspace.readingActivities ?? [];
    for (const sec of workspace.readingSections ?? []) {
      const book = rBooksMap.get(sec.book_id);
      if (!book || book.status !== 'published') continue;
      const scope = evaluateTaskForClassMatrix({
        matrixClass,
        classMembers: matrixStudents,
        task: {
          assignedStudentIds: book.assigned_student_ids,
          track: 'general',
        },
        includeIndividualTasks,
      });
      if (!scope.includeInMatrix) continue;

      const needsTeacher = rActs.some(
        (a) => a.section_id === sec.id && a.grading_mode === 'teacher_review'
      );
      cols.push({
        key: `rd-${sec.id}`,
        skill: 'reading',
        title: `${book.title} · ${sec.title}`,
        dueAt: null,
        createdAt: book.created_at,
        getCell: (studentId) => {
          if (!scope.assignedToWholeClass && !scope.assignedStudentIds.has(studentId)) {
            return { status: 'not_assigned', label: '', overdue: false };
          }
          const sub = (matrixReading ?? []).find(
            (s) => s.section_id === sec.id && s.student_id === studentId
          );
          const status: ClassroomProgressStatus = !sub
            ? 'not_started'
            : sub.status === 'submitted' && needsTeacher
              ? 'submitted_pending'
              : sub.status === 'submitted' || sub.status === 'reviewed'
                ? 'completed'
                : 'not_started';
          return {
            status,
            label: sub ? `${sub.auto_score ?? 0}/${sub.auto_total ?? 0}` : '',
            overdue: false,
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
    workspace.readingBooks,
    workspace.readingSections,
    workspace.readingActivities,
    matrixReading,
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

  const filteredMatrixColumns = useMemo(() => {
    const nowMs = Date.now();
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

  // Use the actual page, not the unfiltered bell data or the SQL candidates
  // (which only cover exam and reading). Never offer a stale or hidden row.
  const nextPriorityItem = !loadingModules ? (
    pagedInboxItems.find(item => item.reviewState === 'needs_manual_grading')
    ?? pagedInboxItems.find(item => item.reviewState === 'needs_homework_review')
  ) : undefined;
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
    // E.g. speed reading: focus the exact row, where the existing review action lives.
    const card = document.getElementById(`inbox-item-${item.id}`);
    card?.scrollIntoView({ block: 'center' });
    card?.querySelector<HTMLButtonElement>('[data-inbox-primary-action]')?.focus({ preventScroll: true });
  };

  const splitNeedsActionBlocks = {
    manualItems: pagedInboxItems.filter(i => i.reviewState === 'needs_manual_grading'),
    homeworkItems: pagedInboxItems.filter(i => i.reviewState === 'needs_homework_review'),
  };

  useEffect(() => {
    setInboxPage(1);
  }, [statusTab, skillFilter, selectedStudentId, showDemoItems, selectedClassId, selectedTrack, onlyUnseenFeedback]);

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
    if (!matrixClass) return;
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
        if (cell.status === 'not_started') notDone.push(stu.name);
        else if (cell.status === 'needs_redo') redo.push(stu.name);
      }
      if (notDone.length > 0 || redo.length > 0) {
        hasMissing = true;
        const dueStr = col.dueAt
          ? ` (Hạn ${new Date(col.dueAt).toLocaleDateString('vi-VN')})`
          : '';
        lines.push(`📘 ${col.title}${dueStr}:`);
        if (notDone.length > 0) lines.push(`  • Chưa nộp: ${notDone.join(', ')}`);
        if (redo.length > 0) lines.push(`  • Cần sửa (Redo): ${redo.join(', ')}`);
      }
    }
    if (!hasMissing) {
      lines.push('✅ Tuyệt vời! Cả lớp đã hoàn thành đầy đủ các bài tập đang giao.');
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
  if (details.required && !details.data) {
    return <div role="status" className="rounded-2xl bg-white p-6 text-sm">
      {details.failed ? <>Không tải được chi tiết. <button type="button" className="font-bold underline"
        onClick={details.retry}>Thử lại</button></> : 'Đang mở bài nộp…'}
      <button type="button" className="ml-4 font-bold" onClick={() => {
        setSelectedExamSubmissionId(null);
        setActiveReadingGradeItem(null);
      }}>Quay lại hộp thư</button>
    </div>;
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
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <LucianBreadcrumb
              homeLabel="Hộp thư Chấm bài"
              onHomeClick={() => setSelectedExamSubmissionId(null)}
              items={[
                {
                  id: 'inbox',
                  label: 'Hộp thư Chấm bài',
                  onClick: () => setSelectedExamSubmissionId(null),
                },
                { id: `asg-${assignment.id}`, label: assignment.title },
                { id: `stu-${student.id}`, label: student.name, current: true },
              ]}
            />
          </div>
          <SubmissionReportView
            key={selectedExamSub.id}
            submission={selectedExamSub}
            assignment={assignment}
            student={student}
            studentClassNames={studentClassNames}
            studentAllSubmissions={studentAllSubmissions}
            isReviewed={isAlreadyReviewed}
            allowReviewNext={Boolean(nextExam)}
            onMarkReviewed={async advance => {
              try {
                await onMarkReviewed(selectedExamSub.id);
                setLastReviewedExam(selectedExamSub.id);
              } catch {
                onNotify('Chưa thể lưu kết quả. Vui lòng thử lại.', 'error');
                return;
              }
              const seconds = Math.round((performance.now() - openedAt.current) / 1000);
              setExamTimes(prev => [...prev.slice(-49), seconds]);
              if (advance && nextExam?.examSubmissionId) setSelectedExamSubmissionId(nextExam.examSubmissionId);
              onNotify(
                `Đã duyệt bài "${assignment.title}" của ${student.name}.`,
                'success'
              );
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
            onBack={() => setSelectedExamSubmissionId(null)}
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
      );
    }
  }

  return (
    <div className="min-w-0 space-y-3 sm:space-y-5">
      {/* Header + Mode Switcher */}
      <div className="min-w-0 bg-white border border-slate-200/80 rounded-2xl p-3 sm:p-5 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Inbox className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900">
              Hộp thư Chấm bài<span className="hidden sm:inline"> Hợp nhất &amp; Ma trận Tiến độ Lớp</span>
            </h1>
            <p className="text-xs text-slate-500">
              {loadingModules ? 'Đang cập nhật bài nộp…' : realNeedsActionGlobalCount > 0
                ? `Đang có ${realNeedsActionGlobalCount} bài cần thầy/cô chấm điểm hoặc kiểm duyệt trên toàn hệ thống.`
                : 'Chưa có bài cần chấm trong dữ liệu đã tải.'}
              {sortedTimes.length > 0 && <span className="block">
                Trung vị chấm đề và bài đọc trong phiên · {medianSeconds} giây/bài ({sortedTimes.length} bài)
              </span>}
            </p>
          </div>
        </div>

        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
          <select
            aria-label="Chế độ hộp thư"
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 sm:hidden"
            value={viewMode}
            onChange={e => setViewMode(e.target.value as typeof viewMode)}
          >
            <option value="inbox">Hộp thư chấm bài</option>
            <option value="matrix">Ma trận tiến độ lớp</option>
            <option value="issues">Báo lỗi &amp; góp ý đề{openIssuesCount > 0 ? ` (${openIssuesCount})` : ''}</option>
          </select>
          <div className="hidden max-w-full overflow-x-auto sm:block">
          <LucianElasticTabs
            size="sm"
            items={[
              {
                id: 'inbox' as const,
                label: 'Hộp thư chấm bài',
                icon: ClipboardCheck,
                badge:
                  realNeedsActionGlobalCount > 0
                    ? realNeedsActionGlobalCount
                    : null,
              },
              {
                id: 'matrix' as const,
                label: 'Ma trận Tiến độ Lớp',
                icon: LayoutGrid,
              },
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
            className="inline-flex min-h-11 sm:min-h-0 items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingModules ? 'animate-spin' : ''}`}
            />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* ===================== VIEW 1: 2-TIER UNIFIED GRADING INBOX ===================== */}
      {viewMode === 'inbox' ? (
        <div className="min-w-0 space-y-3 sm:space-y-4">
          {(!queueController || server) && (tier1Counts.needs_action > 0 || selectedStudentId) ? (
            <section aria-label="Ưu tiên chấm bài" className="min-w-0 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3 sm:p-4">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                    <BellRing aria-hidden="true" className="h-4 w-4 shrink-0" />
                    {tier1Counts.needs_manual_grading} bài cần chấm tay · {tier1Counts.needs_homework_review} bài cần kiểm tra
                  </p>
                  {nextPriorityItem ? (
                    <p className="truncate text-xs text-slate-700" title={`${nextPriorityItem.title} · ${nextPriorityItem.studentName}`}>
                      {nextPriorityItem.title} · {nextPriorityItem.studentName}
                    </p>
                  ) : null}
                </div>
                {nextPriorityItem ? (
                  <button
                    type="button"
                    data-testid="inbox-next-priority"
                    className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-700 px-3 text-sm font-bold text-white hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 sm:w-auto"
                    onClick={() => openPriorityItem(nextPriorityItem)}
                  >
                    {nextPriorityItem.reviewState === 'needs_manual_grading' ? 'Chấm bài tiếp theo' : 'Kiểm tra bài tiếp theo'}
                    <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                  </button>
                ) : selectedStudentId ? (
                  <button type="button" className="min-h-11 rounded-xl px-2 text-xs font-bold text-indigo-700 hover:underline sm:hidden"
                    onClick={() => setSelectedStudentId(null)}>Bỏ lọc học sinh</button>
                ) : null}
              </div>
            </section>
          ) : null}

          {/* 1. Cross-Class Smart Alert when filtered class has 0 pending items */}
          {(selectedClassId !== 'all' || selectedTrack !== 'all') &&
          tier1Counts.needs_action === 0 &&
          otherScopeNeedsActionCount > 0 ? (
            <div className="rounded-2xl bg-amber-50 border border-amber-300/80 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">
                    🔔 Bạn còn{' '}
                    <strong className="text-rose-700">
                      {otherScopeNeedsActionCount} bài chưa chấm
                    </strong>{' '}
                    của học sinh ở lớp / lộ trình khác
                    {otherScopePendingMeta.sampleNames.length > 0
                      ? ` (VD: ${otherScopePendingMeta.sampleNames.join(', ')})`
                      : ''}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClearFilters();
                  setStatusTab('needs_action');
                  setSkillFilter('all');
                  setSelectedStudentId(null);
                }}
                className="min-h-11 sm:min-h-0 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-2xs"
              >
                Bấm hiển thị tất cả →
              </button>
            </div>
          ) : null}

          {/* Per-student shortcuts remain visible on desktop; mobile uses the filter select. */}
          {(digestStudents.length > 0 || selectedStudentId) ? (
            <div className="hidden min-w-0 rounded-2xl border border-amber-200/90 bg-[#FFFDF7] p-4 shadow-2xs sm:block">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  {digestStudents.map((ds) => {
                    const activeStu = selectedStudentId === ds.studentId;
                    return (
                      <button
                        key={ds.studentId}
                        type="button"
                        onClick={() =>
                          setSelectedStudentId(activeStu ? null : ds.studentId)
                        }
                        className={`inline-flex min-w-0 max-w-full flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-colors ${
                          activeStu
                            ? 'bg-[#6A57F2] text-white border-[#6A57F2]'
                            : 'bg-white text-slate-800 border-amber-200 hover:border-indigo-300'
                        }`}
                      >
                        <span className="min-w-0 break-words font-bold">{ds.studentName}</span>
                        {ds.isTestStudent ? (
                          <span className="px-1 py-0.5 rounded bg-violet-100 text-violet-800 border border-violet-300 text-[9px] font-extrabold leading-none">
                            TEST
                          </span>
                        ) : null}
                        <span
                          className={
                            activeStu ? 'min-w-0 break-words text-white/85' : 'min-w-0 break-words text-slate-500'
                          }
                        >
                          ({ds.summaryText})
                        </span>
                      </button>
                    );
                  })}
                  {selectedStudentId ? (
                    <button
                      type="button"
                      onClick={() => setSelectedStudentId(null)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                    >
                      <X className="w-3 h-3" />
                      <span>Bỏ lọc HS</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          <details className="group min-w-0 rounded-2xl border border-slate-200 bg-white sm:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-2xl px-3 text-xs text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 [&::-webkit-details-marker]:hidden">
              <SlidersHorizontal aria-hidden="true" className="h-4 w-4 shrink-0" />
              <strong className="shrink-0 text-slate-900">Bộ lọc</strong>
              <span className="min-w-0 flex-1 truncate">{INBOX_STATUS_LABELS[statusTab]}{skillFilter !== 'all' ? ` · ${SKILL_BADGE_META[skillFilter].label}` : ''}</span>
              <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 group-open:rotate-180" />
            </summary>
            <div className="grid min-w-0 gap-2 border-t border-slate-100 px-3 py-2.5">
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-slate-800">
                Trạng thái bài nộp
                <select className="block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-normal"
                  aria-label="Trạng thái bài nộp" value={statusTab} onChange={e => setStatusTab(e.target.value as InboxStatusTab)}>
                  {Object.entries(INBOX_STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}{server || !queueController ? ` (${tier1Counts[value as InboxStatusTab]})` : ''}</option>
                  ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-slate-800">
                Kỹ năng
                <select className="block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-normal"
                  aria-label="Kỹ năng" value={skillFilter} onChange={e => setSkillFilter(e.target.value as InboxSkillFilter)}>
                  {SKILL_FILTER_ORDER.map(sk => (
                    <option key={sk} value={sk}>{sk === 'all' ? 'Tất cả kỹ năng' : SKILL_BADGE_META[sk].label}{(skillBadges.get(sk)?.pending ?? 0) > 0 ? ` (${skillBadges.get(sk)?.pending})` : ''}</option>
                  ))}
                </select>
              </label>
              {digestStudents.length > 0 || selectedStudentId ? (
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-slate-800">
                  Học sinh cần xử lý
                  <select className="block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-normal"
                    aria-label="Học sinh cần xử lý" value={selectedStudentId ?? ''} onChange={e => setSelectedStudentId(e.target.value || null)}>
                    <option value="">Tất cả học sinh trong bộ lọc</option>
                    {selectedStudentId && !digestStudents.some(student => student.studentId === selectedStudentId) ?
                      <option value={selectedStudentId}>{studentMap.get(selectedStudentId)?.name ?? 'Học sinh đã chọn'}</option> : null}
                    {digestStudents.map(student => <option key={student.studentId} value={student.studentId}>
                      {student.studentName}{student.isTestStudent ? ' (Test)' : ''}
                    </option>)}
                  </select>
                </label>
              ) : null}
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
                <input type="checkbox" checked={onlyUnseenFeedback} onChange={toggleUnseenFeedback} />
                Nhận xét học sinh chưa đọc ({unseenFeedbackCountInScope})
              </label>
              {hiddenDemoCount > 0 || showDemoItems ? (
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
                  <input type="checkbox" checked={showDemoItems} onChange={() => setShowDemoItems(v => !v)} />
                  Hiện bài của học sinh Test ({hiddenDemoCount})
                </label>
              ) : null}
            </div>
          </details>

          {/* 3. Tier 1: Review Status Tabs + Demo Toggle */}
          <div className="hidden min-w-0 bg-white border border-[var(--ux-line)] rounded-2xl p-4 shadow-2xs space-y-3 sm:block">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="overflow-x-auto max-w-full">
                <LucianElasticTabs
                  size="sm"
                  value={statusTab}
                  onChange={setStatusTab}
                  items={[
                    {
                      id: 'needs_action' as const,
                      label: '🔔 Cần chấm & Kiểm tra',
                      badge: tier1Counts.needs_action,
                    },
                    {
                      id: 'needs_manual_grading' as const,
                      label: '✍️ Tự luận & Đọc mở rộng',
                      badge: tier1Counts.needs_manual_grading,
                    },
                    {
                      id: 'needs_homework_review' as const,
                      label: '📋 Bài tập về nhà mới nộp',
                      badge: tier1Counts.needs_homework_review,
                    },
                    {
                      id: 'waiting_student_redo' as const,
                      label: 'Chờ HS làm lại',
                      badge: tier1Counts.waiting_student_redo,
                    },
                    {
                      id: 'reviewed_completed' as const,
                      label: 'Đã chấm xong',
                      badge: tier1Counts.reviewed_completed,
                    },
                    {
                      id: 'all' as const,
                      label: 'Tất cả',
                      badge: tier1Counts.all,
                    },
                  ]}
                />
              </div>

              {hiddenDemoCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setShowDemoItems((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-600"
                >
                  <span>
                    {showDemoItems
                      ? `Đang hiện ${hiddenDemoCount} bài Học sinh Test`
                      : `Đang ẩn ${hiddenDemoCount} bài Học sinh Test`}
                  </span>
                  <span className="font-bold text-indigo-600 underline">
                    {showDemoItems ? 'Ẩn' : 'Hiện'}
                  </span>
                </button>
              ) : null}
            </div>

            {/* 4. Tier 2: Combined 2D Skill Filter Chips + Per-Skill Unread Badges */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
              {SKILL_FILTER_ORDER.map((sk) => {
                const active = skillFilter === sk;
                const info = skillBadges.get(sk) ?? {
                  pending: 0,
                  hasManual: false,
                  total: 0,
                };
                const label =
                  sk === 'all' ? 'Tất cả kỹ năng' : SKILL_BADGE_META[sk].label;
                return (
                  <button
                    key={sk}
                    type="button"
                    onClick={() => setSkillFilter(sk)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                      active
                        ? 'bg-[#16151B] text-white border-[#16151B] shadow-2xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-white hover:border-slate-300'
                    }`}
                  >
                    <span>{label}</span>
                    {info.pending > 0 ? (
                      <span
                        className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-extrabold tabular-nums ${
                          info.hasManual
                            ? 'bg-rose-500 text-white'
                            : 'bg-amber-500 text-white'
                        }`}
                        title={`${info.pending} bài chưa chấm / chưa duyệt`}
                      >
                        {info.pending}
                      </span>
                    ) : info.total > 0 ? (
                      <span
                        className={`text-[10px] font-semibold tabular-nums ${
                          active ? 'text-white/75' : 'text-slate-400'
                        }`}
                      >
                        {info.total}
                      </span>
                    ) : null}
                  </button>
                );
              })}

              <button
                type="button"
                data-testid="inbox-unseen-feedback-filter"
                onClick={toggleUnseenFeedback}
                aria-pressed={onlyUnseenFeedback}
                className={`ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                  onlyUnseenFeedback
                    ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                    : 'bg-amber-50/75 text-amber-950 border-amber-200 hover:bg-amber-100'
                }`}
                title="Lọc nhanh các bài đã gửi lời phê nhưng học sinh chưa mở xem"
              >
                <span>⚪ Nhận xét HS chưa đọc ({unseenFeedbackCountInScope})</span>
              </button>
            </div>
          </div>

          {statusTab === 'needs_homework_review' ? (
            <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-4 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
              <span>
                <b>Bài tập về nhà mới nộp</b> được máy chấm sẵn điểm trắc nghiệm và tự gom câu sai sang{' '}
                <b>Kho Câu yếu</b>. Bấm <b>✓ Đánh dấu Đã chấm</b> (hoặc gửi lời dặn 1 dòng) sau khi kiểm tra để hoàn tất nhắc việc.
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab('error-bank')}
                className="inline-flex items-center gap-1 font-bold text-indigo-700 hover:underline"
              >
                <span>Sang Kho Câu yếu</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : null}

          {/* 5. Submission Cards List */}
          {queueController && !server ? (
            <div role="status" className="rounded-xl bg-white p-6 text-center text-sm">
              {queueController.failed ? 'Không tải được hộp thư. Vui lòng thử lại.' : 'Đang tải hộp thư…'}
            </div>
          ) : pagedInboxItems.length === 0 ? (
            <div className="bg-white border border-[var(--ux-line)] rounded-2xl p-10 text-center space-y-3 shadow-2xs">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                {statusTab === 'needs_action' || statusTab === 'needs_manual_grading' ? (
                  <Sparkles className="w-6 h-6" />
                ) : (
                  <Check className="w-5 h-5" />
                )}
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900">
                {statusTab === 'needs_action' || statusTab === 'needs_manual_grading'
                  ? 'Inbox Zero — Tuyệt vời! Không còn bài nào chờ thầy/cô chấm hay kiểm tra 🎉'
                  : 'Không có bài nộp nào khớp bộ lọc đang chọn.'}
              </div>
              {statusTab === 'needs_action' ? (
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Mọi bài tự luận Writing, Speaking, Cấu trúc, Đọc mở rộng và Bài tập về nhà đều đã được xử lý gọn.
                </p>
              ) : null}
              {statusTab === 'needs_action' && tier1Counts.all > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setStatusTab('all');
                    setSkillFilter('all');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                >
                  <span>Xem tất cả {tier1Counts.all} bài đã nộp</span>
                </button>
              ) : null}
            </div>
          ) : (() => {
            const renderCard = (item: UnifiedInboxItem) => {
              const skillMeta = SKILL_BADGE_META[item.skill];
              const SkillIcon = skillMeta.icon;
              const stateMeta = INBOX_REVIEW_STATE_META[item.reviewState];
              const waitMeta = formatWaitDurationVi(item.submittedAt);
              const isPending = isNeedsTeacherAction(item.reviewState);
              const isHomework = item.reviewState === 'needs_homework_review';
              const isReadingPartial =
                item.skill === 'reading' &&
                item.readingAudit?.state === 'partially_graded';
              const itemReceipt = findReceiptForItem(item);

              return (
                <div
                  key={item.id}
                  id={`inbox-item-${item.id}`}
                  className={`min-w-0 bg-white rounded-2xl border p-4 sm:p-5 transition-all shadow-2xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${
                    item.reviewState === 'needs_manual_grading'
                      ? isReadingPartial
                        ? 'border-orange-300 hover:border-orange-400'
                        : 'border-rose-200/90 hover:border-rose-300'
                      : isHomework
                        ? 'border-amber-200/90 hover:border-amber-300'
                        : 'border-[var(--ux-line)] hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${
                          isReadingPartial
                            ? 'bg-orange-50 border-orange-200 text-orange-800'
                            : stateMeta.badgeClass
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isReadingPartial ? 'bg-orange-500' : stateMeta.dotClass
                          }`}
                        />
                        {isReadingPartial ? 'Chấm dở · Còn phần' : stateMeta.label}
                      </span>

                      <span className="text-sm font-extrabold text-[#16151B]">
                        {item.studentName}
                      </span>

                      {item.isTestStudent || item.isDemoStudent ? (
                        <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 border border-violet-300 text-[10px] font-extrabold tracking-wide">
                          TEST
                        </span>
                      ) : null}

                      {item.classNames.map((cn) => (
                        <span
                          key={`${item.id}-cls-${cn}`}
                          className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold"
                        >
                          {cn}
                        </span>
                      ))}

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${skillMeta.cls}`}
                      >
                        <SkillIcon className="w-3 h-3" />
                        <span>
                          {item.skill === 'reading' &&
                          item.reviewState === 'needs_manual_grading'
                            ? 'Đọc mở rộng • Chờ chấm tự luận'
                            : skillMeta.label}
                        </span>
                      </span>

                      {itemReceipt ? (
                        <FeedbackReceiptBadge
                          receipt={itemReceipt}
                          studentName={item.studentName}
                          mode="compact"
                        />
                      ) : null}

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                          isPending && waitMeta.isUrgent
                            ? 'bg-rose-50 text-rose-700 border border-rose-200 font-bold'
                            : 'text-slate-500'
                        }`}
                        title={formatDateVi(item.submittedAt)}
                      >
                        <Clock className="w-3 h-3" />
                        <span>
                          {isPending && waitMeta.isUrgent
                            ? `Chờ chấm · ${waitMeta.label}`
                            : `${waitMeta.label} (${formatDateVi(item.submittedAt)})`}
                        </span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <h3 className="text-sm sm:text-[15px] font-bold text-slate-900">
                        {item.title}
                      </h3>
                      <span className="text-xs font-semibold text-slate-600 tabular-nums">
                        {item.scoreLabel}
                      </span>
                      {item.warningLabel ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                            isReadingPartial
                              ? 'bg-orange-50 border-orange-200 text-orange-800'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>{item.warningLabel}</span>
                        </span>
                      ) : null}
                    </div>

                    {item.previewSnippet ? (
                      <div className="px-3 py-2 rounded-xl bg-slate-50/90 border border-slate-200/70 text-xs text-slate-700 leading-relaxed line-clamp-2">
                        {item.previewSnippet}
                      </div>
                    ) : null}

                    {isHomework ? (
                      <div className="pt-1 flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={homeworkQuickNotes[item.id] ?? ''}
                          onChange={(e) =>
                            setHomeworkQuickNotes((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          placeholder="Gõ nhanh 1 dòng lời dặn cho HS (tùy chọn)..."
                          aria-label="Lời dặn cho học sinh (không bắt buộc)"
                          className="min-h-11 sm:min-h-0 min-w-0 w-full flex-auto sm:w-auto sm:min-w-[220px] sm:flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                        />
                        {onOpenErrorBankForStudent && item.skill === 'exam' ? (
                          <button
                            type="button"
                            onClick={() => onOpenErrorBankForStudent(item.studentId)}
                            className="inline-flex min-h-11 sm:min-h-0 items-center gap-1 text-xs font-bold text-indigo-700 hover:underline px-1.5"
                          >
                            <span>Kho Câu yếu</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {item.reviewState === 'needs_manual_grading' ? (
                      <button
                        type="button"
                        onClick={() => handleOpenInboxItem(item)}
                        data-inbox-primary-action
                        className="inline-flex min-h-11 sm:min-h-0 items-center gap-1.5 px-4 py-2 rounded-xl bg-[#6A57F2] hover:bg-[#5845E0] text-white text-xs font-bold shadow-2xs transition-colors"
                      >
                        <span>
                          {item.skill === 'reading' && item.firstUngradedActivityId
                            ? '✍️ Mở chấm phần còn lại'
                            : 'Chấm & Nhận xét ngay'}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    ) : isHomework ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenInboxItem(item)}
                          className="inline-flex min-h-11 sm:min-h-0 items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>🔍 Xem chi tiết</span>
                        </button>
                        <button
                          type="button"
                          data-inbox-primary-action
                          disabled={approvingItemId === item.id}
                          onClick={() => void handleQuickApproveHomework(item)}
                          className="inline-flex min-h-11 sm:min-h-0 items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-2xs transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>
                            {approvingItemId === item.id
                              ? 'Đang lưu...'
                              : '✓ Đánh dấu Đã chấm'}
                          </span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleOpenInboxItem(item)}
                        className="inline-flex min-h-11 sm:min-h-0 items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Xem bài</span>
                      </button>
                    )}

                    {item.skill === 'exam' &&
                    item.examSubmissionId &&
                    onDeleteSubmission ? (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteExamSubTarget(item.examSubmissionId!)
                        }
                        className="inline-flex min-h-11 min-w-11 items-center justify-center p-2 sm:min-h-0 sm:min-w-0 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                        title="Xóa lượt nộp này"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            };

            if (statusTab === 'needs_action') {
              return (
                <div className="space-y-5">
                  {splitNeedsActionBlocks.manualItems.length > 0 ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between px-1">
                        <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">
                          ✍️ Bài Tự luận &amp; Đọc mở rộng chưa chấm / chấm dở ({splitNeedsActionBlocks.manualItems.length})
                        </h3>
                      </div>
                      <div className="space-y-2.5">
                        {splitNeedsActionBlocks.manualItems.map(renderCard)}
                      </div>
                    </div>
                  ) : null}

                  {splitNeedsActionBlocks.homeworkItems.length > 0 ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between px-1">
                        <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">
                          📋 Bài tập về nhà mới nộp (Chờ GV kiểm tra) ({splitNeedsActionBlocks.homeworkItems.length})
                        </h3>
                      </div>
                      <div className="space-y-2.5">
                        {splitNeedsActionBlocks.homeworkItems.map(renderCard)}
                      </div>
                    </div>
                  ) : null}
                  {totalInboxPages > 1 && <LucianPagination currentPage={safeInboxPage}
                    totalPages={totalInboxPages} onPageChange={setInboxPage} />}
                </div>
              );
            }

            return (
              <div className="space-y-3">
                {pagedInboxItems.map(renderCard)}

                {totalInboxPages > 1 ? (
                  <div className="flex justify-center pt-1">
                    <LucianPagination
                      currentPage={safeInboxPage}
                      totalPages={totalInboxPages}
                      onPageChange={setInboxPage}
                    />
                  </div>
                ) : null}
              </div>
            );
          })()}
        </div>
      ) : null}

      {/* ===================== VIEW 2: GOOGLE CLASSROOM PROGRESS MATRIX ===================== */}
      {viewMode === 'matrix' ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-semibold text-slate-600">
                Xem Sổ tiến độ Lớp:
              </span>
              {activeClasses.length > 0 ? (
                <select
                  value={matrixClass?.id ?? ''}
                  onChange={(e) => setMatrixClassId(e.target.value)}
                  className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg"
                >
                  {activeClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs text-slate-400">Chưa có lớp học</span>
              )}
              {matrixClass ? (
                <span className="text-xs text-slate-500">
                  ({matrixStudents.length} HS · {filteredMatrixColumns.length} đầu bài phù hợp)
                </span>
              ) : null}
            </div>

            {matrixClass ? (
              <button
                type="button"
                onClick={() => void handleCopyMatrixZaloReminder()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Nhắc bài Zalo theo Lớp</span>
              </button>
            ) : null}
          </div>

          {/* Anti-Overload Matrix Filters + Individual Toggle + Column Pagination */}
          {matrixClass ? (
            <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={matrixTimeScope}
                  onChange={(e) =>
                    setMatrixTimeScope(e.target.value as typeof matrixTimeScope)
                  }
                  className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg text-slate-800"
                >
                  <option value="active">Đang mở / Cần hoàn thành</option>
                  <option value="last_14d">14 ngày gần đây</option>
                  <option value="last_30d">30 ngày gần đây</option>
                  <option value="overdue_or_missing">Bài còn nợ / Quá hạn</option>
                  <option value="all">Tất cả bài của lớp</option>
                </select>

                <select
                  value={matrixSkillFilter}
                  onChange={(e) =>
                    setMatrixSkillFilter(e.target.value as typeof matrixSkillFilter)
                  }
                  className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg text-slate-800"
                >
                  <option value="all">Tất cả kỹ năng</option>
                  <option value="writing_clinic">Writing &amp; Cấu trúc</option>
                  <option value="speaking">Speaking</option>
                  <option value="speed_reading">Đọc nhanh</option>
                  <option value="exam">Đề thi</option>
                  <option value="listening_redo">Làm lại Listening (2 bước)</option>
                  <option value="error_redo">Làm lại câu yếu chọn lọc</option>
                  <option value="reading">Đọc mở rộng</option>
                </select>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={matrixSearch}
                    onChange={(e) => setMatrixSearch(e.target.value)}
                    placeholder="Tìm nhanh tên bài..."
                    className="pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg w-44 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer px-2 py-1 rounded-lg bg-white border border-slate-200">
                  <input
                    type="checkbox"
                    checked={includeIndividualTasks}
                    onChange={(e) => setIncludeIndividualTasks(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Hiện cả bài giao riêng lẻ cho HS trong lớp</span>
                </label>
              </div>

              {filteredMatrixColumns.length > MATRIX_PAGE_SIZE ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[var(--ux-muted)] tabular-nums">
                    Trang cột {safeMatrixPage + 1}/{totalMatrixPages}
                  </span>
                  <LucianPagination
                    currentPage={safeMatrixPage + 1}
                    totalPages={totalMatrixPages}
                    onPageChange={(page) => setMatrixPage(page - 1)}
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          {!matrixClass ? (
            <div className="py-10 text-center space-y-2 text-xs text-slate-500">
              <div>Bạn chưa tạo lớp học nào.</div>
              <button
                type="button"
                onClick={() => onNavigateTab('classes')}
                className="px-3.5 py-2 rounded-lg bg-indigo-600 text-white font-semibold"
              >
                Mở không gian Lớp học để tạo lớp
              </button>
            </div>
          ) : matrixStudents.length === 0 || filteredMatrixColumns.length === 0 ? (
            <div className="py-10 text-center space-y-2 text-xs text-slate-500">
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
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 font-semibold text-indigo-600 hover:bg-indigo-50"
                >
                  Xem tất cả {allMatrixColumns.length} bài của lớp
                </button>
              ) : null}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90">
                    <th className="py-2.5 px-3 text-left font-bold text-slate-700 sticky left-0 z-20 bg-slate-50 min-w-[160px] shadow-[1px_0_0_0_#e2e8f0]">
                      Học viên
                    </th>
                    {matrixColumns.map((col) => {
                      const sk = SKILL_BADGE_META[col.skill];
                      return (
                        <th
                          key={col.key}
                          className="py-2 px-2.5 text-left font-semibold text-slate-700 min-w-[140px]"
                        >
                          <div className="text-[10px] font-bold text-indigo-600">
                            {sk.label}
                          </div>
                          <div className="truncate max-w-[150px]" title={col.title}>
                            {col.title}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {matrixStudents.map((stu) => (
                    <tr key={stu.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-3 font-semibold text-slate-900 sticky left-0 z-10 bg-white shadow-[1px_0_0_0_#f1f5f9]">
                        {stu.name}
                      </td>
                      {matrixColumns.map((col) => {
                        const cell = col.getCell(stu.id);
                        if (cell.status === 'not_assigned') {
                          return (
                            <td key={col.key} className="py-2 px-2.5">
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-50 text-slate-400 border border-slate-200/70"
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
                                <span>{meta.shortLabel}</span>
                                {cell.label ? (
                                  <span className="tabular-nums">
                                    · {cell.label}
                                  </span>
                                ) : null}
                              </span>
                              {cell.overdue ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-600">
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
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Hoàn thành</div>
                    <div className="text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
                      {st.completedCount}/{st.totalCount} câu
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Nghe lại TB</div>
                    <div className="text-base font-extrabold text-[var(--ux-accent)] mt-0.5 tabular-nums">
                      {st.avgAudioReplays} lượt/câu
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                    <div className="text-amber-800">Chép lại tự lực</div>
                    <div className="text-base font-extrabold text-amber-950 mt-0.5 tabular-nums">
                      {st.cleanRetryItemCount} câu
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                    <div className="text-emerald-800">Đúng lần 1 B2</div>
                    <div className="text-base font-extrabold text-emerald-950 mt-0.5 tabular-nums">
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
                        ? 'bg-emerald-50/40 border-emerald-200'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-slate-900">
                        {item.part_label}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {prog ? (
                          <>
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold tabular-nums">
                              Nghe {prog.audio_replay_count}x
                            </span>
                            {(prog.clean_retry_count ?? 0) > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                                Vòng chép lại tự lực ({prog.clean_retry_count}x)
                              </span>
                            ) : null}
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold ${
                                prog.step2_first_try_correct
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-indigo-100 text-indigo-800'
                              }`}
                            >
                              {prog.step2_first_try_correct
                                ? 'Đúng ngay lần 1 Bước 2'
                                : `Bước 2: ${prog.step2_attempts} lần chọn`}
                            </span>
                          </>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                            Chưa làm xong
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-slate-600">
                      <b>Câu chốt:</b> {item.target_dictation_sentence}
                    </div>
                    {prog?.final_typed_sentence ? (
                      <div className="text-slate-800 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
                        <b>HS đã gõ:</b> {prog.final_typed_sentence}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {selectedListeningRedo.task.workflow_status === 'completed' ? (
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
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
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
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
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Trạng thái</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {selectedErrorRedo.workflow_status === 'completed'
                    ? 'Đã hoàn thành'
                    : 'Chờ học sinh làm'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-violet-50 border border-violet-200">
                <div className="text-violet-700">Kết quả đúng</div>
                <div className="text-base font-extrabold text-violet-950 mt-0.5 tabular-nums">
                  {selectedErrorRedo.score_correct ?? 0}/
                  {selectedErrorRedo.score_total || selectedErrorRedo.items.length} câu
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Xáo trộn A–D</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {selectedErrorRedo.shuffle_options ? 'Có bật' : 'Tắt'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Trích bằng chứng</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">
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
                          ? 'bg-emerald-50/40 border-emerald-200'
                          : 'bg-rose-50/40 border-rose-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-slate-900">
                        Câu #{idx + 1} · Part {item.part}
                        {item.source_label ? ` · ${item.source_label}` : ''}
                      </span>
                      {ans ? (
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold ${
                            ans.is_correct
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {ans.is_correct ? '✓ Đúng' : '✕ Sai'} · HS chọn gốc ({ans.selected_original_key ?? ans.selected_display_letter ?? '—'}) / Chuẩn ({item.correct_option})
                        </span>
                      ) : (
                        <span className="text-slate-500">Chưa làm</span>
                      )}
                    </div>
                    <p className="text-slate-800 font-medium">{item.question_text}</p>
                    {ans?.evidence_quote ? (
                      <div className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700">
                        <strong>Bằng chứng HS trích:</strong> “{ans.evidence_quote}”
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {selectedErrorRedo.workflow_status === 'completed' ? (
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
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
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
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
        <TeacherReadingGradingModal
          key={activeReadingGradeItem.readingSubmission.id}
          allowSaveNext={Boolean(nextReading)}
          open
          bookTitle={activeReadingGradeItem.readingBookTitle ?? 'Đọc mở rộng'}
          section={details.data?.section ?? activeReadingGradeItem.readingSection}
          student={studentMap.get(activeReadingGradeItem.studentId)!}
          submission={activeReadingGradeItem.readingSubmission}
          feedbackReceipt={findReceiptForItem(activeReadingGradeItem)}
          onMarkFollowupSeen={onMarkFollowupSeen}
          activities={details.data?.activities ?? []}
          initialFocusActivityId={activeReadingGradeItem.firstUngradedActivityId ?? null}
          feedbackDraft={readingFeedbackDraft}
          itemNotesDraft={readingItemNotesDraft}
          manualEvaluationsDraft={readingManualEvalsDraft}
          savingReview={savingReadingReview}
          hasPrevInQueue={false}
          hasNextPendingInQueue={false}
          onChangeFeedbackDraft={setReadingFeedbackDraft}
          onChangeItemNotesDraft={setReadingItemNotesDraft}
          onChangeManualEvaluationsDraft={setReadingManualEvalsDraft}
          onSaveReview={handleSaveInlineReadingReview}
          onNavigatePrev={() => undefined}
          onNavigateNextPending={() => undefined}
          onRequestReset={() => undefined}
          onRequestQuickVocab={(draft) => setQuickVocabDraft(draft)}
          onNotify={onNotify}
          onClose={() => setActiveReadingGradeItem(null)}
        />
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
          if (!onSaveVocabCard) return;
          await onSaveVocabCard(card);
          setQuickVocabDraft(null);
          onNotify('Đã lưu thẻ từ vựng cho học sinh!', 'success');
        }}
      />
    </div>
  );
};
