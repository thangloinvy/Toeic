import { LessonCoachPanel } from './LessonCoachPanel';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ClipboardPaste,
  Clock,
  Copy,
  Dna,
  Eye,
  EyeOff,
  FilterX,
  Flame,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
  Unlock,
  UserCheck,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  ALL_ERROR_TAG_IDS,
  ERROR_TAXONOMY,
  getTagLabel,
  normalizeLegacyTag,
} from '../../constants/errorTaxonomy';
import {
  fetchGitHubReleaseAudioAssets,
  getSavedAudioBaseUrl,
  type GitHubReleaseAsset,
} from '../../services/audioUrlService';
import { dataService } from '../../services/dataService';
import {
  buildWorkspaceQuestionLookup,
  extractCanonicalQuestionCode,
  formatCanonicalCodeLabel,
  isRealHttpAudioUrl,
  parseBulkListeningScriptsByQuestionNumber,
  resolveQuestionRealAudioAndScript,
  type ParsedBulkScriptEntry,
} from '../../utils/questionAudioResolver';
import {
  AnswerOption,
  AssignmentRecord,
  AssignmentTrack,
  ClassMemberRecord,
  ClassRecord,
  ClinicPrefillDraft,
  DrillPresetConfig,
  ErrorBankRecord,
  ErrorRedoTaskRecord,
  ErrorStatus,
  ErrorTag,
  ErrorTagId,
  getChoicesForPart,
  ListeningRedoWithSubmission,
  QuestionRecord,
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingSubmissionRecord,
  SavedAnswerLoopRange,
  StructureClinicRecord,
  StudentRecord,
  StudentTagAttemptRecord,
  StudentTagMasteryRecord,
  StudentTrackId,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TagMasteryStatus,
  ToeicPart,
  TRACK_META,
  VocabCardRecord,
  isTestStudentAccount,
} from '../../types';
import type { DraftQuestionInput } from '../../utils/bulkParser';
import {
  getErrorInterventionStatus,
  hydrateAndMigrateTeacherErrorInterventions,
  readErrorInterventions,
  subscribeErrorInterventions,
  type ErrorInterventionFilterBucket,
  type ErrorInterventionMap,
  type ErrorInterventionStatusResult,
} from '../../utils/errorInterventionStore';
import { resolveQuestionAudioUrl } from '../../utils/audioSourceResolver';
import {
  formatTaughtAtVi,
  getErrorTaughtState,
  mergeAnswerLoopRangeIntoDiagnosticEvidence,
  mergeTaughtIntoDiagnosticEvidence,
  persistErrorTaughtLocal,
  preserveTaughtOnEvidence,
  readErrorTaughtMap,
  type ErrorTaughtMap,
} from '../../utils/errorTaughtStore';
import {
  LESSON_AGENDA_PRESETS,
  type LessonAgendaPresetId,
} from '../../utils/lessonAgendaBuilder';
import {
  AutoTagOutput,
  autoTagErrorQuestion,
  classifyQuestionTargetTags,
  shouldAutoRefreshListeningDiagnosis,
} from '../../utils/errorAutoTagger';
import {
  getSpacingLockState,
  recomputeAllStudentTagMastery,
} from '../../utils/transferMasteryEngine';
import {
  extractExplicitAnswerKeyFromScript,
  isPlaceholderListeningQuestionText,
  parsePart2Script,
  resolveListeningScript,
} from '../../utils/listeningScriptParser';
import { rankStudentWeaknesses } from '../../utils/recommendationEngine';
import { Suspense } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { ConfirmModal } from '../ui/ConfirmModal';
import { LucianElasticTabs, LucianPagination } from '../ui/lucian';
import { Modal } from '../ui/Modal';
import { ModalLoadingSkeleton } from '../ui/Skeleton';
import { SmartAnswerLoopAudioPlayer } from '../ui/SmartAnswerLoopAudioPlayer';
import { HighlightVocabContainer } from '../vocab/HighlightVocabContainer';
import { QuickAddVocabDraft, QuickAddVocabModal } from '../vocab/QuickAddVocabModal';
import { ErrorTagBadgesAndActions } from './ErrorTagEditorPopover';
import { GradingQuestionOptionsPanel } from './GradingQuestionOptionsPanel';
import { FilteredEmptyBanner } from './layout/FilteredEmptyBanner';
import { ClassHotspotCard } from './errorbank/ClassHotspotCard';
import { ErrorBankOverview } from './errorbank/ErrorBankOverview';
import { PersonalProfileHeader } from './errorbank/PersonalProfileHeader';
import {
  buildStudentRoster,
  describePickedOption,
  summarizeRoster,
  type PickedOptionInfo,
} from '../../utils/errorBankInsights';
import type { ListeningRedoCandidateInput } from './listening-redo/AssignListeningRedoModal';

const ErrorBankReportModal = lazyWithRetry(
  () => import('./ErrorBankReportModal').then((m) => ({ default: m.ErrorBankReportModal })),
  'ErrorBankReportModal',
);
const StudentDiagnosticReportModal = lazyWithRetry(
  () =>
    import('./StudentDiagnosticReportModal').then((m) => ({
      default: m.StudentDiagnosticReportModal,
    })),
  'StudentDiagnosticReportModal',
);
const AssignListeningRedoModal = lazyWithRetry(
  () =>
    import('./listening-redo/AssignListeningRedoModal').then((m) => ({
      default: m.AssignListeningRedoModal,
    })),
  'AssignListeningRedoModal',
);
const AssignReadingRedoModal = lazyWithRetry(
  () =>
    import('./AssignReadingRedoModal').then((m) => ({
      default: m.AssignReadingRedoModal,
    })),
  'AssignReadingRedoModal',
);
const AssignTargetedRedoModal = lazyWithRetry(
  () =>
    import('./AssignTargetedRedoModal').then((m) => ({
      default: m.AssignTargetedRedoModal,
    })),
  'AssignTargetedRedoModal',
);
const TargetedBoosterModal = lazyWithRetry(
  () =>
    import('./TargetedBoosterModal').then((m) => ({
      default: m.TargetedBoosterModal,
    })),
  'TargetedBoosterModal',
);
const LiveErrorTeachingModal = lazyWithRetry(
  () =>
    import('./LiveErrorTeachingModal').then((m) => ({
      default: m.LiveErrorTeachingModal,
    })),
  'LiveErrorTeachingModal',
);
const TwinQuestionGeneratorModal = lazyWithRetry(
  () =>
    import('./TwinQuestionGeneratorModal').then((m) => ({
      default: m.TwinQuestionGeneratorModal,
    })),
  'TwinQuestionGeneratorModal',
);
import { errorRedoService } from '../../services/modules/errorRedoService';
import { listeningRedoService } from '../../services/modules/listeningRedoService';
import { buildStudentHubLink } from '../../utils/routing';
import {
  formatErrorMasteryProgress,
  getErrorMasteryThreshold,
  hasExplicitLocalMasteryThreshold,
  MASTERY_THRESHOLD_EVENT,
  setErrorMasteryThreshold,
  type ErrorMasteryThreshold,
} from '../../utils/errorMasteryConfig';

interface TeacherErrorBankTabProps {
  teacherId?: string;
  errorBank: ErrorBankRecord[];
  students: StudentRecord[];
  assignments?: AssignmentRecord[];
  questions?: QuestionRecord[];
  submissions?: SubmissionRecord[];
  submissionAnswers?: SubmissionAnswerRecord[];
  studentTagAttempts?: StudentTagAttemptRecord[];
  studentTagMastery?: StudentTagMasteryRecord[];
  listeningRedos?: ListeningRedoWithSubmission[];
  errorRedos?: ErrorRedoTaskRecord[];
  readingBooks?: ReadingBookRecord[];
  readingSections?: ReadingSectionRecord[];
  readingSubmissions?: ReadingSubmissionRecord[];
  structureClinics?: StructureClinicRecord[];
  classes?: ClassRecord[];
  classMembers?: ClassMemberRecord[];
  selectedClassId?: string | 'all';
  selectedTrack?: AssignmentTrack | 'all';
  onClearFilters?: () => void;
  vocabCards?: VocabCardRecord[];
  initialPartFilter?: ToeicPart | 'all';
  initialStudentId?: string | null;
  initialFocusQuestionIds?: string[] | null;
  onClearFocusFilter?: () => void;
  onCreateAssignment?: (
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: DraftQuestionInput[]
  ) => Promise<AssignmentRecord>;
  onOpenStructureClinicBuilder?: (prefill: ClinicPrefillDraft) => void;
  onRefreshModules?: () => void;
  onSaveVocabCard?: (
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string }
  ) => Promise<void>;
  onAddErrorItem: (item: Omit<ErrorBankRecord, 'id' | 'created_at'>) => Promise<void>;
  onUpdateErrorItem: (id: string, patch: Partial<ErrorBankRecord>) => Promise<void>;
  onDeleteErrorItem: (id: string) => Promise<void>;
  onBuildDrillFromErrorIds: (ids: string[]) => void;
  onUnlockErrorReviewEarly?: (errorId: string) => Promise<void>;
  onCreateDrillFromPreset?: (preset: DrillPresetConfig) => void;
  onReloadWorkspace?: () => Promise<void>;
  onQuestionsScriptsUpdated?: (patchByQuestionId: Record<string, string>) => void;
  onQuestionAnswerKeyUpdated?: (payload: {
    updatedQuestionIds: string[];
    newCorrectOption: string;
    acceptedAnswers?: string[];
    canonicalCode?: string | null;
    removedErrorBankIds?: string[];
  }) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

type ErrorBankMode = 'individual' | 'class_hotspots';

interface ClassHotspotGroup {
  key: string;
  questionId: string | null;
  part: ToeicPart;
  sourceLabel: string;
  questionText: string;
  options: Record<string, string>;
  correctOption: string;
  passageText?: string | null;
  audioScript?: string | null;
  audioUrl?: string | null;
  explanation: string;
  evidenceSentence?: string | null;
  items: ErrorBankRecord[];
  uniqueStudents: Array<{
    student: StudentRecord;
    pickedOption: string;
    pickInfo: PickedOptionInfo;
    wrongCount: number;
  }>;
  topWrongOption: string | null;
  topWrongCount: number;
  totalMissCount: number;
}

const STATUS_BADGE: Record<ErrorStatus, { label: string; cls: string }> = {
  new: { label: 'Mới sai', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  reviewing: { label: 'Đang ôn tập', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  resolved: { label: 'Đã xử lý câu cũ', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  mastered: { label: 'Đã làm chủ', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  relapsed: { label: 'Tái phát cần vá', cls: 'bg-rose-100 text-rose-900 border-rose-300' },
};

const TAG_MASTERY_STYLE: Record<
  TagMasteryStatus,
  { label: string; cardCls: string; badgeCls: string }
> = {
  relapsed: {
    label: 'Tái phát · Vá gấp',
    cardCls: 'border-rose-300 bg-rose-50/70',
    badgeCls: 'bg-rose-600 text-white border-rose-700',
  },
  weak: {
    label: 'Còn yếu',
    cardCls: 'border-slate-200 bg-white',
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  resolved_only: {
    label: 'Mới sửa câu cũ (chưa Transfer)',
    cardCls: 'border-sky-200 bg-sky-50/50',
    badgeCls: 'bg-sky-100 text-sky-900 border-sky-200',
  },
  in_transfer: {
    label: 'Đang chuyển giao câu MỚI',
    cardCls: 'border-amber-200 bg-amber-50/50',
    badgeCls: 'bg-amber-100 text-amber-900 border-amber-200',
  },
  mastered: {
    label: 'Đã làm chủ (Transfer-Verified)',
    cardCls: 'border-emerald-200 bg-emerald-50/50',
    badgeCls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
};

export const TeacherErrorBankTab: React.FC<TeacherErrorBankTabProps> = ({
  teacherId = '',
  errorBank,
  students,
  assignments = [],
  questions = [],
  submissions = [],
  submissionAnswers = [],
  studentTagAttempts = [],
  studentTagMastery = [],
  listeningRedos = [],
  errorRedos = [],
  readingBooks,
  readingSections,
  readingSubmissions,
  structureClinics = [],
  classes = [],
  classMembers = [],
  selectedClassId = 'all',
  selectedTrack = 'all',
  onClearFilters,
  vocabCards = [],
  initialPartFilter = 'all',
  initialStudentId = null,
  initialFocusQuestionIds = null,
  onClearFocusFilter,
  onCreateAssignment,
  onOpenStructureClinicBuilder,
  onRefreshModules,
  onSaveVocabCard,
  onAddErrorItem,
  onUpdateErrorItem,
  onDeleteErrorItem,
  onBuildDrillFromErrorIds,
  onUnlockErrorReviewEarly,
  onCreateDrillFromPreset,
  onReloadWorkspace,
  onQuestionsScriptsUpdated,
  onQuestionAnswerKeyUpdated,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<ErrorBankMode>('individual');
  const [individualSubView, setIndividualSubView] = useState<'skills' | 'questions'>('skills');
  const [unlockBusyId, setUnlockBusyId] = useState<string | null>(null);
  const [creatingTransferTag, setCreatingTransferTag] = useState<string | null>(null);
  const [showDemoStudents, setShowDemoStudents] = useState<boolean>(() =>
    Boolean(
      initialStudentId &&
        isTestStudentAccount(students.find((s) => s.id === initialStudentId))
    )
  );
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    () => initialStudentId ?? ''
  );
  const [projectionHotspot, setProjectionHotspot] =
    useState<ClassHotspotGroup | null>(null);
  const [projectionShowAnswer, setProjectionShowAnswer] = useState(false);
  const [isCoSittingMode, setIsCoSittingMode] = useState(false);
  const [loopRangeOverrides, setLoopRangeOverrides] = useState<
    Record<string, SavedAnswerLoopRange | null>
  >({});

  const [quickVocabDraft, setQuickVocabDraft] = useState<
    (QuickAddVocabDraft & { studentId?: string }) | null
  >(null);
  const [search, setSearch] = useState('');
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
  const [partFilter, setPartFilter] = useState<ToeicPart | 'all'>(initialPartFilter);
  const [statusFilter, setStatusFilter] = useState<ErrorStatus | 'untagged' | 'all'>('all');
  const [verifyFilter, setVerifyFilter] = useState<
    'all' | 'pending_review' | 'low_confidence' | 'verified'
  >('all');
  const [tagFilter, setTagFilter] = useState<ErrorTag | 'all'>('all');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [bulkBusy, setBulkBusy] = useState(false);
  const [scriptOverrides, setScriptOverrides] = useState<Record<string, string>>({});
  const [audioUrlOverrides, setAudioUrlOverrides] = useState<Record<string, string>>({});
  const [githubAssets, setGithubAssets] = useState<GitHubReleaseAsset[]>([]);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [diagnosticReportOpen, setDiagnosticReportOpen] = useState(false);
  const [listeningRedoModalOpen, setListeningRedoModalOpen] = useState(false);
  const [listeningRedoSeedIds, setListeningRedoSeedIds] = useState<string[] | null>(null);
  const [readingRedoModalOpen, setReadingRedoModalOpen] = useState(false);
  const [readingRedoSeedItems, setReadingRedoSeedItems] = useState<ErrorBankRecord[]>([]);
  const [targetedRedoItems, setTargetedRedoItems] = useState<ErrorBankRecord[] | null>(null);
  const [fetchedErrorRedos, setFetchedErrorRedos] = useState<ErrorRedoTaskRecord[]>([]);
  const [boosterTarget, setBoosterTarget] = useState<{
    part: ToeicPart;
    tag: string | null;
    items: ErrorBankRecord[];
  } | null>(null);
  const [liveAgendaOpen, setLiveAgendaOpen] = useState(false);
  const [liveAgendaPreset, setLiveAgendaPreset] =
    useState<LessonAgendaPresetId>('standard_30m');
  const [twinTarget, setTwinTarget] = useState<{
    deadline?: number;
    part: ToeicPart;
    skillTag: string | null;
    items: ErrorBankRecord[];
  } | null>(null);
  const [interventionsMap, setInterventionsMap] = useState<ErrorInterventionMap>(() =>
    readErrorInterventions()
  );

  // Cloud sync + One-Time Silent Migration cho Lịch sử Can thiệp Câu yếu
  useEffect(() => {
    const unsub = subscribeErrorInterventions((nextMap) => {
      setInterventionsMap(nextMap);
    });
    if (teacherId) {
      void hydrateAndMigrateTeacherErrorInterventions(teacherId)
        .then((merged) => {
          setInterventionsMap(merged);
        })
        .catch(() => {
          // Non-blocking fallback
        });
    }
    return unsub;
  }, [teacherId]);

  // Đồng bộ Cấu hình Ngưỡng Thành thạo từ Cloud
  useEffect(() => {
    let active = true;
    void dataService
      .fetchTeacherPedagogySettings()
      .then((res) => {
        if (!active) return;
        if (!res.has_cloud_row && hasExplicitLocalMasteryThreshold()) {
          const localVal = getErrorMasteryThreshold();
          setMasteryThresholdState(localVal);
          void dataService.saveTeacherPedagogySettings(localVal);
        } else {
          setMasteryThresholdState(res.mastery_streak_threshold);
        }
      })
      .catch(() => {
        // Non-blocking fallback
      });
    return () => {
      active = false;
    };
  }, [teacherId]);

  useEffect(() => {
    let cancelled = false;
    errorRedoService
      .fetchTeacherTasks(teacherId || undefined)
      .then((rows) => {
        if (!cancelled) setFetchedErrorRedos(rows);
      })
      .catch(() => {
        // Non-blocking fallback
      });
    return () => {
      cancelled = true;
    };
  }, [teacherId, errorRedos]);

  const [deletedErrorRedoIds, setDeletedErrorRedoIds] = useState<Record<string, boolean>>({});
  const [deletedListeningRedoIds, setDeletedListeningRedoIds] = useState<Record<string, boolean>>({});
  const effectiveErrorRedos = useMemo(() => {
    const byId = new Map<string, ErrorRedoTaskRecord>();
    fetchedErrorRedos.forEach((r) => {
      if (!deletedErrorRedoIds[r.id]) byId.set(r.id, r);
    });
    errorRedos.forEach((r) => {
      if (!deletedErrorRedoIds[r.id]) byId.set(r.id, r);
    });
    return Array.from(byId.values());
  }, [errorRedos, fetchedErrorRedos, deletedErrorRedoIds]);
  const effectiveListeningRedos = useMemo(
    () => listeningRedos.filter((lr) => !deletedListeningRedoIds[lr.task.id]),
    [listeningRedos, deletedListeningRedoIds]
  );
  const [redoFilter, setRedoFilter] = useState<'all' | ErrorInterventionFilterBucket>('all');
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);
  const [activeRedoTaskFilterId, setActiveRedoTaskFilterId] = useState<string | null>(null);
  const [redoStripOpen, setRedoStripOpen] = useState(false);
  const [justAssignedIds, setJustAssignedIds] = useState<Record<string, boolean>>({});
  const justAssignedTimerRef = useRef<number | null>(null);
  const [revokeRedoTarget, setRevokeRedoTarget] = useState<{
    id: string;
    kind: 'targeted_redo' | 'listening_redo';
    title: string;
    itemCount: number;
  } | null>(null);
  const [revokingRedo, setRevokingRedo] = useState(false);

  const flashJustAssigned = (ids: string[]) => {
    if (ids.length === 0) return;
    const map: Record<string, boolean> = {};
    ids.forEach((id) => {
      map[id] = true;
    });
    setJustAssignedIds(map);
    setRedoStripOpen(true);
    if (justAssignedTimerRef.current !== null) {
      window.clearTimeout(justAssignedTimerRef.current);
    }
    justAssignedTimerRef.current = window.setTimeout(() => {
      setJustAssignedIds({});
      justAssignedTimerRef.current = null;
    }, 9000);
  };

  useEffect(() => {
    return () => {
      if (justAssignedTimerRef.current !== null) {
        window.clearTimeout(justAssignedTimerRef.current);
      }
    };
  }, []);
  const [bulkScriptModalOpen, setBulkScriptModalOpen] = useState(false);
  const [bulkScriptExamCode, setBulkScriptExamCode] = useState('');
  const [bulkScriptRawText, setBulkScriptRawText] = useState('');
  const [savingBulkScripts, setSavingBulkScripts] = useState(false);
  const autoSyncedIdsRef = useRef<Set<string>>(new Set());
  const [taughtMap, setTaughtMap] = useState<ErrorTaughtMap>(() => readErrorTaughtMap());
  const [taughtFilter, setTaughtFilter] = useState<'all' | 'untaught' | 'taught'>('all');
  const [removedByRegradeIds, setRemovedByRegradeIds] = useState<Record<string, boolean>>({});
  const [openKeyEditorById, setOpenKeyEditorById] = useState<Record<string, boolean>>({});
  const [openDetailById, setOpenDetailById] = useState<Record<string, boolean>>({});
  const [hotspotMultiOnly, setHotspotMultiOnly] = useState(false);

  const questionsById = useMemo(
    () => new Map(questions.map((q) => [q.id, q])),
    [questions]
  );

  const resolveLinkedQuestion = (item: ErrorBankRecord): QuestionRecord | undefined => {
    if (item.question_id && questionsById.has(item.question_id)) {
      return questionsById.get(item.question_id);
    }
    const itemCanonical = formatCanonicalCodeLabel(
      extractCanonicalQuestionCode(item.source_label, item.question_text, item.audio_url)
    )?.toLowerCase();
    if (itemCanonical) {
      const byCode = questions.find((q) => {
        if (q.part !== item.part) return false;
        const qCode = formatCanonicalCodeLabel(
          extractCanonicalQuestionCode(q.source_label, q.question_text, q.audio_url)
        )?.toLowerCase();
        return qCode === itemCanonical;
      });
      if (byCode) return byCode;
    }
    const normSource = item.source_label.trim().toLowerCase();
    return questions.find(
      (q) => q.part === item.part && q.source_label.trim().toLowerCase() === normSource
    );
  };

  const resolveRealQuestionId = (item: ErrorBankRecord): string | null => {
    if (item.question_id) return item.question_id;
    return resolveLinkedQuestion(item)?.id ?? null;
  };

  const workspaceQuestionLookup = useMemo(
    () => buildWorkspaceQuestionLookup(questions),
    [questions]
  );

  useEffect(() => {
    const baseUrl = getSavedAudioBaseUrl();
    const hasUnresolvedListening = errorBank.some(
      (eb) => eb.part <= 4 && !isRealHttpAudioUrl(eb.audio_url)
    );
    if (!baseUrl || !hasUnresolvedListening || githubAssets.length > 0) return;
    let cancelled = false;
    void fetchGitHubReleaseAudioAssets(baseUrl)
      .then((res) => {
        if (!cancelled && res.assets?.length) {
          setGithubAssets(res.assets);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [errorBank, githubAssets.length]);

  useEffect(() => {
    setPartFilter(initialPartFilter);
  }, [initialPartFilter]);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ErrorBankRecord | null>(null);

  // Manual quick-add form
  const [mStudentId, setMStudentId] = useState(
    students.find((s) => !isTestStudentAccount(s))?.id ?? students[0]?.id ?? ''
  );
  const [mSource, setMSource] = useState('ETS 2022 – Test 2 – Q');
  const [mPart, setMPart] = useState<ToeicPart>(5);
  const [mQuestion, setMQuestion] = useState('');
  const [mOptions, setMOptions] = useState<Record<AnswerOption, string>>({
    A: '',
    B: '',
    C: '',
    D: '',
  });
  const [mCorrect, setMCorrect] = useState<AnswerOption>('A');
  const [mSelected, setMSelected] = useState<AnswerOption>('B');
  const [mTags, setMTags] = useState<ErrorTag[]>(['p56_trap_one_word_trick']);
  const [mNote, setMNote] = useState('');

  const hasDemoStudents = useMemo(
    () => students.some((s) => isTestStudentAccount(s)),
    [students]
  );

  // Lookup map: question_id -> assignment track
  const questionTrackMap = useMemo(() => {
    const assignTrack = new Map<string, AssignmentTrack>();
    for (const a of assignments) {
      assignTrack.set(a.id, a.track ?? 'toeic');
    }
    const qTrack = new Map<string, AssignmentTrack>();
    for (const q of questions) {
      const t = assignTrack.get(q.assignment_id);
      if (t) qTrack.set(q.id, t);
    }
    return qTrack;
  }, [assignments, questions]);

  // Scoped students matching Topbar class + track + demo filter
  const scopedStudents = useMemo(() => {
    const classSet =
      selectedClassId !== 'all'
        ? new Set(
            classMembers
              .filter((m) => m.class_id === selectedClassId)
              .map((m) => m.student_id)
          )
        : null;

    return students.filter((s) => {
      if (!showDemoStudents && isTestStudentAccount(s)) return false;
      if (classSet && !classSet.has(s.id)) return false;
      if (
        selectedTrack !== 'all' &&
        selectedTrack !== 'speed_reading' &&
        !(s.active_tracks ?? ['toeic']).includes(selectedTrack as StudentTrackId)
      ) {
        return false;
      }
      return true;
    });
  }, [students, classMembers, selectedClassId, selectedTrack, showDemoStudents]);

  const scopedStudentMap = useMemo(
    () => new Map(scopedStudents.map((s) => [s.id, s])),
    [scopedStudents]
  );

  // Scoped error bank strictly isolated to students & track in current Topbar selection
  const scopedErrorBank = useMemo(() => {
    return errorBank.filter((eb) => {
      const stu = scopedStudentMap.get(eb.student_id);
      if (!stu) return false;
      if (selectedTrack !== 'all' && selectedTrack !== 'speed_reading') {
        const resolvedTrack =
          eb.track ??
          (eb.question_id ? questionTrackMap.get(eb.question_id) : undefined);
        if (resolvedTrack && resolvedTrack !== selectedTrack) {
          return false;
        }
      }
      return true;
    });
  }, [errorBank, scopedStudentMap, selectedTrack, questionTrackMap]);

  // Count active (unmastered) errors per student in scope
  const studentCountsMap = useMemo(() => {
    const counts = new Map<string, { active: number; total: number }>();
    for (const stu of scopedStudents) {
      counts.set(stu.id, { active: 0, total: 0 });
    }
    for (const eb of scopedErrorBank) {
      const cur = counts.get(eb.student_id);
      if (!cur) continue;
      cur.total += 1;
      if (eb.status !== 'mastered') cur.active += 1;
    }
    return counts;
  }, [scopedStudents, scopedErrorBank]);

  const sortedScopedStudents = useMemo(() => {
    return scopedStudents.toSorted((a, b) => {
      const ca = studentCountsMap.get(a.id)?.active ?? 0;
      const cb = studentCountsMap.get(b.id)?.active ?? 0;
      if (cb !== ca) return cb - ca;
      return a.name.localeCompare(b.name, 'vi');
    });
  }, [scopedStudents, studentCountsMap]);

  // Sync initialStudentId & initialFocusQuestionIds jump from SubmissionReportView / Inbox
  useEffect(() => {
    if (!initialStudentId) return;
    const stu = students.find((s) => s.id === initialStudentId);
    if (isTestStudentAccount(stu)) {
      setShowDemoStudents(true);
    }
    setViewMode('individual');
    setSelectedStudentId(initialStudentId);
    if (initialFocusQuestionIds && initialFocusQuestionIds.length > 0) {
      setIndividualSubView('questions');
      setRedoFilter('all');
      setTaughtFilter('all');
      setVerifyFilter('all');
      setPartFilter('all');
      setTagFilter('all');
      setStatusFilter('all');
      setSearch('');
      setActiveRedoTaskFilterId(null);
    }
  }, [initialStudentId, initialFocusQuestionIds, students]);

  // Ensure selectedStudentId always stays inside scopedStudents (default to first student with active errors)
  useEffect(() => {
    if (sortedScopedStudents.length === 0) {
      if (selectedStudentId) setSelectedStudentId('');
      return;
    }
    if (!selectedStudentId || !scopedStudentMap.has(selectedStudentId)) {
      if (initialStudentId && scopedStudentMap.has(initialStudentId)) {
        setSelectedStudentId(initialStudentId);
      } else {
        setSelectedStudentId(sortedScopedStudents[0].id);
      }
    }
  }, [sortedScopedStudents, scopedStudentMap, selectedStudentId, initialStudentId]);

  useEffect(() => {
    if (selectedStudentId) {
      setMStudentId(selectedStudentId);
    }
  }, [selectedStudentId]);

  const activeStudent = scopedStudentMap.get(selectedStudentId) ?? null;

  // Errors strictly isolated to the selected student (Mode A)
  const activeStudentErrors = useMemo(() => {
    if (!activeStudent) return [];
    return scopedErrorBank.filter(
      (e) => e.student_id === activeStudent.id && !removedByRegradeIds[e.id]
    );
  }, [scopedErrorBank, activeStudent, removedByRegradeIds]);

  const studentStatusStats = useMemo(() => {
    let newest = 0;
    let reviewing = 0;
    let resolved = 0;
    let mastered = 0;
    let relapsed = 0;
    for (const eb of activeStudentErrors) {
      if (eb.status === 'mastered') mastered += 1;
      else if (eb.status === 'resolved') resolved += 1;
      else if (eb.status === 'relapsed') relapsed += 1;
      else if (eb.status === 'reviewing') reviewing += 1;
      else newest += 1;
    }
    return {
      newest,
      reviewing,
      resolved,
      mastered,
      relapsed,
      active: newest + reviewing + relapsed,
    };
  }, [activeStudentErrors]);

  const activeTagMasteries = useMemo(() => {
    if (!activeStudent) return [];
    const { tagMasteries } = recomputeAllStudentTagMastery(
      activeStudent.id,
      studentTagAttempts,
      errorBank,
      studentTagMastery
    );
    const rankOrder: Record<TagMasteryStatus, number> = {
      relapsed: 0,
      weak: 1,
      resolved_only: 2,
      in_transfer: 3,
      mastered: 4,
    };
    return tagMasteries.toSorted(
      (a, b) =>
        rankOrder[a.status] - rankOrder[b.status] ||
        b.unseen_wrong_count - a.unseen_wrong_count
    );
  }, [activeStudent, studentTagAttempts, errorBank, studentTagMastery]);

  const seenQuestionIdsForActiveStudent = useMemo(() => {
    const ids = new Set<string>();
    if (!activeStudent) return ids;
    const stuSubIds = new Set(
      submissions.filter((s) => s.student_id === activeStudent.id).map((s) => s.id)
    );
    for (const sa of submissionAnswers) {
      if (stuSubIds.has(sa.submission_id)) ids.add(sa.question_id);
    }
    for (const eb of activeStudentErrors) {
      if (eb.question_id) ids.add(eb.question_id);
    }
    return ids;
  }, [activeStudent, submissions, submissionAnswers, activeStudentErrors]);

  const unseenQuestionsByTag = useMemo(() => {
    const map = new Map<ErrorTagId, QuestionRecord[]>();
    if (!activeStudent) return map;
    const publishedAssignIds = new Set(
      assignments
        .filter((a) => (a.status ?? 'published') === 'published')
        .map((a) => a.id)
    );
    for (const q of questions) {
      if (!publishedAssignIds.has(q.assignment_id)) continue;
      if (seenQuestionIdsForActiveStudent.has(q.id)) continue;
      const tags = classifyQuestionTargetTags(q);
      for (const t of tags) {
        const arr = map.get(t) ?? [];
        arr.push(q);
        map.set(t, arr);
      }
    }
    return map;
  }, [activeStudent, assignments, questions, seenQuestionIdsForActiveStudent]);

  const handleBuildUnseenSkillDrill = async (tagId: ErrorTagId) => {
    if (!activeStudent) return;
    const candidates = (unseenQuestionsByTag.get(tagId) ?? []).slice(0, 10);
    if (candidates.length === 0) {
      onNotify?.(
        `Chưa có câu hỏi MỚI (chưa từng làm) nào khớp kỹ năng "${getTagLabel(tagId)}" trong Ngân hàng đề. Hãy thêm đề mới ở tab Đề luyện tập.`,
        'info'
      );
      return;
    }
    if (!onCreateAssignment) {
      onNotify?.(
        `Tìm thấy ${candidates.length} câu hỏi MỚI cho kỹ năng "${getTagLabel(tagId)}" nhưng chưa kết nối tạo đề trực tiếp.`,
        'info'
      );
      return;
    }
    setCreatingTransferTag(tagId);
    try {
      const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
      await onCreateAssignment(
        {
          code: `XFER-${rnd}`,
          title: `Drill câu MỚI · ${getTagLabel(tagId)} (${candidates.length} câu)`,
          type: 'mini_test',
          status: 'published',
          track: resolveActiveTrackForDrill(activeStudentErrors),
          module_type: 'standard_exam',
          student_id: activeStudent.id,
          assigned_student_ids: [activeStudent.id],
          time_limit_minutes: Math.max(8, candidates.length * 2),
          show_result_immediately: true,
        },
        candidates.map((q) => ({
          part: q.part,
          group_id: q.group_id ?? null,
          source_label: q.source_label,
          passage_text: q.passage_text ?? null,
          audio_script: q.audio_script ?? null,
          audio_url: q.audio_url ?? null,
          question_text: q.question_text,
          options: q.options,
          correct_option: q.correct_option,
          explanation: q.explanation,
          evidence_sentence: q.evidence_sentence ?? null,
          target_tags: q.target_tags?.length ? q.target_tags : [tagId],
        }))
      );
      onNotify?.(
        `Đã tạo bài Drill ${candidates.length} câu MỚI (chưa từng làm) cho kỹ năng "${getTagLabel(tagId)}"!`,
        'success'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể tạo bài Drill câu mới.',
        'error'
      );
    } finally {
      setCreatingTransferTag(null);
    }
  };

  const handleUnlockEarly = async (item: ErrorBankRecord) => {
    setUnlockBusyId(item.id);
    try {
      if (onUnlockErrorReviewEarly) {
        await onUnlockErrorReviewEarly(item.id);
      } else {
        const nowIso = new Date().toISOString();
        await onUpdateErrorItem(item.id, { unlock_review_at: nowIso });
        onNotify?.('Đã mở khóa sớm câu yếu để học sinh làm lại ngay.', 'success');
      }
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể mở khóa sớm câu yếu.',
        'error'
      );
    } finally {
      setUnlockBusyId(null);
    }
  };

  const studentTeachingStats = useMemo(() => {
    let untaught = 0;
    let taught = 0;
    for (const eb of activeStudentErrors) {
      if (getErrorTaughtState(eb, taughtMap).taught) taught += 1;
      else untaught += 1;
    }
    return { untaught, taught, total: activeStudentErrors.length };
  }, [activeStudentErrors, taughtMap]);

  const handleToggleTaught = async (item: ErrorBankRecord) => {
    const cur = getErrorTaughtState(item, taughtMap);
    const nextTaught = !cur.taught;
    const nextAt = nextTaught ? new Date().toISOString() : null;
    const nextMap = persistErrorTaughtLocal(item, nextTaught, nextAt);
    setTaughtMap(nextMap);

    const nextEvidence = mergeTaughtIntoDiagnosticEvidence(
      item.diagnostic_evidence,
      nextTaught,
      nextAt
    );
    try {
      await onUpdateErrorItem(item.id, { diagnostic_evidence: nextEvidence });
    } catch {
      // Đã lưu localStorage an toàn ngay cả khi mạng hoặc RLS tạm thời lỗi
    }
    onNotify?.(
      nextTaught
        ? 'Đã đánh dấu: Đã giảng cho HS trên lớp.'
        : 'Đã chuyển lại: Chưa giảng cho HS.',
      'info'
    );
  };

  const studentTopWeaknesses = useMemo(
    () => rankStudentWeaknesses(activeStudentErrors, 3, activeTagMasteries),
    [activeStudentErrors, activeTagMasteries]
  );

  // Error Cluster Cards grouped by (part, primary_tag) for active unmastered errors
  const errorClusters = useMemo(() => {
    const groups = new Map<
      string,
      { key: string; part: ToeicPart; tag: string | null; items: ErrorBankRecord[] }
    >();
    for (const eb of activeStudentErrors) {
      if (eb.status === 'mastered') continue;
      const resolvedTag = eb.primary_tag ?? eb.error_tags?.[0] ?? null;
      const key = `${eb.part}::${resolvedTag ?? 'unclassified'}`;
      const existing = groups.get(key) ?? {
        key,
        part: eb.part,
        tag: resolvedTag,
        items: [],
      };
      existing.items.push(eb);
      groups.set(key, existing);
    }
    return Array.from(groups.values())
      .sort((a, b) => b.items.length - a.items.length || a.part - b.part)
      .slice(0, 6);
  }, [activeStudentErrors]);

  const activeFocusQuestionIdSet = useMemo(
    () =>
      initialFocusQuestionIds && initialFocusQuestionIds.length > 0
        ? new Set(initialFocusQuestionIds)
        : null,
    [initialFocusQuestionIds]
  );

  const pendingReviewCount = useMemo(
    () => activeStudentErrors.filter((e) => !e.tag_verified).length,
    [activeStudentErrors]
  );
  const lowConfidenceCount = useMemo(
    () =>
      activeStudentErrors.filter(
        (e) =>
          !e.tag_verified &&
          ((e.error_tags ?? []).length === 0 || Number(e.auto_confidence ?? 0) < 0.65)
      ).length,
    [activeStudentErrors]
  );
  const highConfidenceUnverifiedIds = useMemo(
    () =>
      activeStudentErrors
        .filter(
          (e) =>
            !e.tag_verified &&
            (e.error_tags ?? []).length > 0 &&
            Number(e.auto_confidence ?? 0) >= 0.85
        )
        .map((e) => e.id),
    [activeStudentErrors]
  );

  const interventionByErrorId = useMemo(() => {
    const map = new Map<string, ErrorInterventionStatusResult>();
    for (const item of activeStudentErrors) {
      map.set(
        item.id,
        getErrorInterventionStatus(
          item,
          interventionsMap,
          assignments,
          effectiveListeningRedos,
          effectiveErrorRedos
        )
      );
    }
    return map;
  }, [
    activeStudentErrors,
    interventionsMap,
    assignments,
    effectiveListeningRedos,
    effectiveErrorRedos,
  ]);

  const studentRedoStats = useMemo(() => {
    let unassigned = 0;
    let pending = 0;
    let completed = 0;
    for (const item of activeStudentErrors) {
      if (statusFilter === 'all' && item.status === 'mastered') continue;
      const bucket = interventionByErrorId.get(item.id)?.filterBucket ?? 'unassigned';
      if (bucket === 'pending') pending += 1;
      else if (bucket === 'completed') completed += 1;
      else unassigned += 1;
    }
    return {
      total: unassigned + pending + completed,
      unassigned,
      pending,
      completed,
    };
  }, [activeStudentErrors, interventionByErrorId, statusFilter]);

  const trackedRedoTasksForStudent = useMemo(() => {
    if (!activeStudent) return [];
    const targeted = effectiveErrorRedos
      .filter((t) => t.student_id === activeStudent.id)
      .map((t) => ({
        id: t.id,
        kind: 'targeted_redo' as const,
        kindLabel: 'Chọn lọc',
        title: t.title,
        workflowStatus: t.workflow_status,
        createdAt: t.created_at,
        dueAt: t.due_at ?? null,
        completedAt: t.completed_at ?? null,
        itemCount: t.items.length,
        scoreText:
          t.workflow_status === 'completed'
            ? `${t.score_correct}/${t.score_total || t.items.length}`
            : null,
        isOverdue:
          t.workflow_status !== 'completed' &&
          Boolean(t.due_at) &&
          Number.isFinite(Date.parse(t.due_at!)) &&
          Date.parse(t.due_at!) < Date.now(),
        errorBankIds: new Set(t.items.map((it) => it.error_bank_id).filter(Boolean)),
        questionIds: new Set(
          t.items.map((it) => it.question_id).filter((q): q is string => Boolean(q))
        ),
      }));
    const listening = effectiveListeningRedos
      .filter((lr) => lr.task.student_id === activeStudent.id)
      .map((lr) => ({
        id: lr.task.id,
        kind: 'listening_redo' as const,
        kindLabel: 'Nghe 2 bước',
        title: lr.task.title,
        workflowStatus: lr.task.workflow_status,
        createdAt: lr.task.created_at,
        dueAt: lr.task.due_at ?? null,
        completedAt: lr.task.completed_at ?? lr.submission?.submitted_at ?? lr.submission?.updated_at ?? null,
        itemCount: lr.task.items.length,
        scoreText: null as string | null,
        isOverdue:
          lr.task.workflow_status !== 'completed' &&
          Boolean(lr.task.due_at) &&
          Number.isFinite(Date.parse(lr.task.due_at!)) &&
          Date.parse(lr.task.due_at!) < Date.now(),
        errorBankIds: new Set<string>(),
        questionIds: new Set(
          lr.task.items.map((it) => it.question_id).filter((q): q is string => Boolean(q))
        ),
      }));
    return [...targeted, ...listening].sort((a, b) => {
      const aDone = a.workflowStatus === 'completed' ? 1 : 0;
      const bDone = b.workflowStatus === 'completed' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [activeStudent, effectiveErrorRedos, effectiveListeningRedos]);

  const activeRedoTaskFilter = useMemo(
    () =>
      activeRedoTaskFilterId
        ? trackedRedoTasksForStudent.find((t) => t.id === activeRedoTaskFilterId) ?? null
        : null,
    [activeRedoTaskFilterId, trackedRedoTasksForStudent]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const bucketRank: Record<ErrorInterventionFilterBucket, number> = {
      unassigned: 0,
      pending: 1,
      completed: 2,
    };
    return activeStudentErrors
      .filter((item) => {
        if (
          activeFocusQuestionIdSet &&
          (!item.question_id || !activeFocusQuestionIdSet.has(item.question_id))
        ) {
          return false;
        }
        if (activeRedoTaskFilter) {
          const hitEb = activeRedoTaskFilter.errorBankIds.has(item.id);
          const hitQ =
            Boolean(item.question_id) && activeRedoTaskFilter.questionIds.has(item.question_id!);
          if (!hitEb && !hitQ) return false;
        }
        if (partFilter !== 'all' && item.part !== partFilter) return false;
        if (statusFilter === 'all' && item.status === 'mastered') return false;
        if (statusFilter === 'untagged' && item.error_tags.length > 0) return false;
        if (
          statusFilter !== 'all' &&
          statusFilter !== 'untagged' &&
          item.status !== statusFilter
        ) {
          return false;
        }
        if (verifyFilter === 'pending_review' && item.tag_verified) return false;
        if (
          verifyFilter === 'low_confidence' &&
          (item.tag_verified ||
            ((item.error_tags ?? []).length > 0 &&
              Number(eConfidence(item)) >= 0.65))
        ) {
          return false;
        }
        if (verifyFilter === 'verified' && !item.tag_verified) return false;
        if (taughtFilter !== 'all') {
          const isTaught = getErrorTaughtState(item, taughtMap).taught;
          if (taughtFilter === 'taught' && !isTaught) return false;
          if (taughtFilter === 'untaught' && isTaught) return false;
        }
        if (redoFilter !== 'all') {
          const bucket = interventionByErrorId.get(item.id)?.filterBucket ?? 'unassigned';
          if (bucket !== redoFilter) return false;
        }

        if (tagFilter !== 'all') {
          const hasTag = (item.error_tags ?? []).some(
            (t) => normalizeLegacyTag(t, item.part) === tagFilter
          );
          if (!hasTag) return false;
        }
        if (q) {
          const hay = `${item.source_label} ${item.question_text} ${item.teacher_note} ${item.auto_tag_reason ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ra = bucketRank[interventionByErrorId.get(a.id)?.filterBucket ?? 'unassigned'];
        const rb = bucketRank[interventionByErrorId.get(b.id)?.filterBucket ?? 'unassigned'];
        if (ra !== rb) return ra - rb;
        if (verifyFilter === 'pending_review' || verifyFilter === 'low_confidence') {
          return Number(a.auto_confidence ?? 0) - Number(b.auto_confidence ?? 0);
        }
        return (b.updated_at || b.created_at).localeCompare(
          a.updated_at || a.created_at
        );
      });
  }, [
    activeStudentErrors,
    activeFocusQuestionIdSet,
    activeRedoTaskFilter,
    interventionByErrorId,
    search,
    partFilter,
    statusFilter,
    verifyFilter,
    taughtFilter,
    redoFilter,
    taughtMap,
    tagFilter,
  ]);

  const ERROR_PAGE_SIZE = 20;
  const [errorPage, setErrorPage] = useState(1);
  const totalErrorPages = Math.max(
    1,
    Math.ceil(filtered.length / ERROR_PAGE_SIZE)
  );
  const safeErrorPage = Math.min(errorPage, totalErrorPages);
  const pagedErrors = useMemo(
    () =>
      filtered.slice(
        (safeErrorPage - 1) * ERROR_PAGE_SIZE,
        safeErrorPage * ERROR_PAGE_SIZE
      ),
    [filtered, safeErrorPage]
  );

  useEffect(() => {
    setErrorPage(1);
    setSelectedIds({});
  }, [selectedStudentId, selectedClassId, selectedTrack, search, partFilter, statusFilter, verifyFilter, taughtFilter, redoFilter, activeRedoTaskFilterId, tagFilter]);

  useEffect(() => {
    setActiveRedoTaskFilterId(null);
    setJustAssignedIds({});
  }, [selectedStudentId]);

  // Mode B: Group active errors across scoped students to discover Class Common Traps
  const classHotspots = useMemo<ClassHotspotGroup[]>(() => {
    const qLower = search.trim().toLowerCase();
    const groups = new Map<string, ErrorBankRecord[]>();

    for (const eb of scopedErrorBank) {
      if (eb.status === 'mastered' || removedByRegradeIds[eb.id]) continue;
      if (partFilter !== 'all' && eb.part !== partFilter) continue;
      if (qLower) {
        const hay = `${eb.source_label} ${eb.question_text} ${eb.explanation}`.toLowerCase();
        if (!hay.includes(qLower)) continue;
      }
      const key =
        eb.question_id ||
        `txt::${eb.part}::${eb.question_text.trim().toLowerCase().slice(0, 120)}`;
      const arr = groups.get(key) ?? [];
      arr.push(eb);
      groups.set(key, arr);
    }

    const out: ClassHotspotGroup[] = [];
    for (const [key, items] of groups.entries()) {
      const rep = items[0];
      const byStu = new Map<
        string,
        {
          student: StudentRecord;
          pickedOption: string;
          pickInfo: PickedOptionInfo;
          wrongCount: number;
        }
      >();
      const wrongOptFreq = new Map<string, number>();
      let totalMissCount = 0;

      for (const eb of items) {
        const stu = scopedStudentMap.get(eb.student_id);
        if (!stu) continue;
        totalMissCount += Math.max(1, eb.wrong_count ?? 1);
        const picked =
          (eb.last_selected_option ?? eb.selected_option ?? '').trim() || '—';
        if (picked !== '—' && picked !== eb.correct_option) {
          wrongOptFreq.set(picked, (wrongOptFreq.get(picked) ?? 0) + 1);
        }
        if (!byStu.has(stu.id)) {
          byStu.set(stu.id, {
            student: stu,
            pickedOption: picked,
            pickInfo: describePickedOption(eb),
            wrongCount: Math.max(1, eb.wrong_count ?? 1),
          });
        }
      }

      const uniqueStudents = Array.from(byStu.values());
      if (uniqueStudents.length === 0) continue;

      let topWrongOption: string | null = null;
      let topWrongCount = 0;
      for (const [opt, cnt] of wrongOptFreq.entries()) {
        if (cnt > topWrongCount) {
          topWrongOption = opt;
          topWrongCount = cnt;
        }
      }

      out.push({
        key,
        questionId: rep.question_id ?? null,
        part: rep.part,
        sourceLabel: rep.source_label,
        questionText: rep.question_text,
        options: rep.options,
        correctOption: rep.correct_option,
        passageText: rep.passage_text ?? null,
        audioScript: rep.audio_script ?? null,
        audioUrl: rep.audio_url ?? null,
        explanation: rep.explanation,
        evidenceSentence: rep.evidence_sentence ?? null,
        items,
        uniqueStudents,
        topWrongOption,
        topWrongCount,
        totalMissCount,
      });
    }

    return out.sort((a, b) => {
      if (b.uniqueStudents.length !== a.uniqueStudents.length) {
        return b.uniqueStudents.length - a.uniqueStudents.length;
      }
      return b.totalMissCount - a.totalMissCount;
    });
  }, [scopedErrorBank, scopedStudentMap, partFilter, search]);

  const multiStudentHotspotsCount = useMemo(
    () => classHotspots.filter((h) => h.uniqueStudents.length >= 2).length,
    [classHotspots]
  );

  const visibleClassHotspots = useMemo(
    () =>
      hotspotMultiOnly
        ? classHotspots.filter((h) => h.uniqueStudents.length >= 2)
        : classHotspots,
    [classHotspots, hotspotMultiOnly]
  );

  const hotspotCountByStudent = useMemo(() => {
    const map = new Map<string, number>();
    for (const h of classHotspots) {
      if (h.uniqueStudents.length < 2) continue;
      for (const u of h.uniqueStudents) {
        map.set(u.student.id, (map.get(u.student.id) ?? 0) + 1);
      }
    }
    return map;
  }, [classHotspots]);

  const studentRoster = useMemo(
    () =>
      buildStudentRoster({
        students: scopedStudents,
        errors: scopedErrorBank.filter((e) => !removedByRegradeIds[e.id]),
        isTaught: (eb) => getErrorTaughtState(eb, taughtMap).taught,
        hotspotCountByStudent,
      }),
    [scopedStudents, scopedErrorBank, removedByRegradeIds, taughtMap, hotspotCountByStudent]
  );
  const rosterTotals = useMemo(() => summarizeRoster(studentRoster), [studentRoster]);

  const handleSaveAnswerLoopRange = async (
    item: ErrorBankRecord,
    range: SavedAnswerLoopRange | null
  ) => {
    setLoopRangeOverrides((prev) => ({ ...prev, [item.id]: range }));
    const nextEvidence = mergeAnswerLoopRangeIntoDiagnosticEvidence(
      item.diagnostic_evidence,
      range
    );
    try {
      await onUpdateErrorItem(item.id, { diagnostic_evidence: nextEvidence });
    } catch {
      // Đã lưu an toàn vào localStorage (audio_loop_segments_v1)
    }
    if (range) {
      onNotify?.('✓ Đã nhớ mốc câu đáp án cho câu nghe này.', 'info');
    }
  };
  // Auto-refresh stale Listening auto_tag_reason using latest parser/script & Tier 1-4 cross-lookup
  const resolvedMediaById = useMemo(() => {
    const map = new Map<
      string,
      { audioUrl: string | null; rawScript: string | null; resolvedScript: string }
    >();
    for (const item of pagedErrors) {
      if (item.part > 4) continue;
      const directOverrideScript =
        scriptOverrides[item.id] !== undefined
          ? scriptOverrides[item.id] || null
          : item.audio_script ?? null;
      const directOverrideAudio =
        audioUrlOverrides[item.id] !== undefined
          ? audioUrlOverrides[item.id] || null
          : item.audio_url ?? null;

      const crossMedia = resolveQuestionRealAudioAndScript(
        {
          id: item.id,
          question_id: item.question_id,
          part: item.part,
          source_label: item.source_label,
          question_text: item.question_text,
          audio_url: directOverrideAudio,
          audio_script: directOverrideScript,
        },
        workspaceQuestionLookup,
        githubAssets
      );

      const resolvedTier4Audio = resolveQuestionAudioUrl(
        {
          id: item.id,
          question_id: item.question_id,
          assignment_id: item.assignment_id,
          group_id: item.group_id,
          part: item.part,
          source_label: item.source_label,
          question_text: item.question_text,
          audio_url: directOverrideAudio ?? crossMedia.audioUrl,
          audio_script: directOverrideScript,
        },
        assignments,
        {
          allQuestions: questions,
          workspaceLookup: workspaceQuestionLookup,
          githubAssets,
        }
      );

      const rawScript =
        directOverrideScript?.trim() || crossMedia.inheritedScript || null;
      const effectiveAudioUrl =
        resolvedTier4Audio ?? crossMedia.audioUrl ?? directOverrideAudio ?? null;

      const resolved = resolveListeningScript({
        part: item.part,
        group_id: item.group_id,
        question_text: item.question_text,
        passage_text: item.passage_text,
        audio_script: rawScript,
        audio_url: effectiveAudioUrl,
        explanation: item.explanation,
        options: item.options,
      });
      map.set(item.id, {
        audioUrl: effectiveAudioUrl,
        rawScript,
        resolvedScript: resolved.script,
      });
    }
    return map;
  }, [
    pagedErrors,
    scriptOverrides,
    audioUrlOverrides,
    assignments,
    questions,
    workspaceQuestionLookup,
    githubAssets,
  ]);

  const refreshedListeningMap = useMemo(() => {
    const map = new Map<
      string,
      { resolvedScript: string; rawScript: string | null; audioUrl: string | null; diag: AutoTagOutput }
    >();
    for (const item of pagedErrors) {
      if (item.part > 4) continue;
      const media = resolvedMediaById.get(item.id);
      const rawScript = media?.rawScript ?? item.audio_script ?? null;
      const effectiveAudioUrl = media?.audioUrl ?? item.audio_url ?? null;
      const resolvedScript = media?.resolvedScript ?? '';

      if (
        !shouldAutoRefreshListeningDiagnosis(
          item.part,
          item.auto_tag_reason,
          item.diagnostic_evidence,
          resolvedScript
        )
      ) {
        continue;
      }

      const diag = autoTagErrorQuestion({
        part: item.part,
        group_id: item.group_id,
        question_text: item.question_text,
        passage_text: item.passage_text,
        audio_script: rawScript,
        audio_url: effectiveAudioUrl,
        options: item.options,
        correct_option: item.correct_option,
        explanation: item.explanation,
        evidence_sentence: item.evidence_sentence,
        source_label: item.source_label,
        selected_option: item.last_selected_option ?? item.selected_option ?? null,
        is_correct: false,
        is_lucky_guess: Boolean(item.last_is_lucky_guess),
        time_spent_seconds: item.last_time_spent_seconds ?? 0,
      });
      map.set(item.id, {
        resolvedScript,
        rawScript,
        audioUrl: effectiveAudioUrl,
        diag,
      });
    }
    return map;
  }, [pagedErrors, resolvedMediaById]);

  useEffect(() => {
    for (const item of pagedErrors) {
      if (item.part > 4) continue;
      const refreshed = refreshedListeningMap.get(item.id);
      if (!refreshed) continue;

      const { diag, resolvedScript, rawScript } = refreshed;
      const changedReason = diag.auto_tag_reason !== (item.auto_tag_reason ?? '');
      const changedMode =
        (diag.diagnostic_evidence?.script_mode ?? null) !==
        (item.diagnostic_evidence?.script_mode ?? null);
      const improvedConfidence =
        diag.auto_confidence > (item.auto_confidence ?? 0);

      if (!changedReason && !changedMode && !improvedConfidence) continue;

      const syncKey = `${item.id}::${resolvedScript}::${diag.auto_tag_reason}`;
      if (autoSyncedIdsRef.current.has(syncKey)) continue;
      autoSyncedIdsRef.current.add(syncKey);

      const preservedEv = preserveTaughtOnEvidence(
        diag.diagnostic_evidence ?? null,
        item.diagnostic_evidence
      );
      const patch: Partial<ErrorBankRecord> = item.tag_verified
        ? {
            audio_script: rawScript,
            auto_tags: diag.error_tags,
            auto_confidence: diag.auto_confidence,
            auto_tag_reason: diag.auto_tag_reason,
            diagnostic_evidence: preservedEv,
          }
        : {
            audio_script: rawScript,
            error_tags: diag.error_tags,
            auto_tags: diag.error_tags,
            primary_tag: diag.primary_tag,
            auto_confidence: diag.auto_confidence,
            auto_tag_reason: diag.auto_tag_reason,
            diagnostic_evidence: preservedEv,
            sub_skill: diag.sub_skill,
          };
      void onUpdateErrorItem(item.id, patch).catch(() => undefined);
    }
  }, [pagedErrors, refreshedListeningMap, onUpdateErrorItem]);

  const handleSaveErrorQuickScript = async (
    item: ErrorBankRecord,
    nextScript: string
  ) => {
    const cleanScript = nextScript.trim();
    const canonical = extractCanonicalQuestionCode(
      item.source_label,
      item.question_text,
      item.audio_url
    );
    const codeLabel = canonical ? formatCanonicalCodeLabel(canonical) : null;

    let syncedIds: string[] = [];
    if (item.question_id) {
      const saveResult = await dataService.updateQuestionAudioScript(
        item.question_id,
        cleanScript || null,
        codeLabel
      );
      syncedIds = saveResult.syncedQuestionIds;
    } else if (codeLabel && cleanScript) {
      const bulkRes = await dataService.bulkSyncAudioScriptsByCode([
        { code: codeLabel, audio_script: cleanScript },
      ]);
      syncedIds = Object.keys(bulkRes.syncedByQuestionId);
    }

    // Chỉ cập nhật UI sau khi đã lưu DB thành công (giữ nguyên bản nháp nếu lưu lỗi)
    const syncedSet = new Set(syncedIds);
    if (item.question_id) syncedSet.add(item.question_id);

    setScriptOverrides((prev) => {
      const next = { ...prev, [item.id]: cleanScript };
      errorBank.forEach((eb) => {
        if (eb.question_id && syncedSet.has(eb.question_id)) {
          next[eb.id] = cleanScript;
        }
      });
      return next;
    });

    if (syncedSet.size > 0) {
      const patchByQId: Record<string, string> = {};
      syncedSet.forEach((qid) => {
        patchByQId[qid] = cleanScript;
      });
      onQuestionsScriptsUpdated?.(patchByQId);
    }

    let activeCorrectOpt = item.correct_option;
    let autoKeyMsg = '';
    const explicitKey = cleanScript ? extractExplicitAnswerKeyFromScript(cleanScript) : null;
    if (
      explicitKey &&
      !(item.part === 2 && explicitKey === 'D') &&
      explicitKey !== String(item.correct_option ?? '').trim().toUpperCase()
    ) {
      if (item.question_id) {
        const regradeRes = await dataService.updateQuestionKeyAndRegrade(
          item.question_id,
          explicitKey,
          true
        );
        activeCorrectOpt = regradeRes.newCorrectOption;
        autoKeyMsg = ` · Tự động đổi key sang (${regradeRes.newCorrectOption}) & chấm lại điểm!`;
        const picked = String(item.last_selected_option ?? item.selected_option ?? '')
          .trim()
          .toUpperCase();
        if (picked === regradeRes.newCorrectOption && !item.last_is_lucky_guess) {
          setRemovedByRegradeIds((prev) => ({ ...prev, [item.id]: true }));
          await onReloadWorkspace?.();
          onNotify?.(
            `✓ Đã lưu Script, đổi đáp án chuẩn sang (${regradeRes.newCorrectOption}) và gỡ lỗi oan khỏi Kho câu yếu!`
          );
          return;
        }
      }
    }

    const diag = autoTagErrorQuestion({
      part: item.part,
      group_id: item.group_id,
      question_text: item.question_text,
      passage_text: item.passage_text,
      audio_script: cleanScript || null,
      audio_url: item.audio_url,
      options: item.options,
      correct_option: activeCorrectOpt,
      explanation: item.explanation,
      evidence_sentence: item.evidence_sentence,
      source_label: item.source_label,
      selected_option: item.last_selected_option ?? item.selected_option ?? null,
      is_correct: false,
      is_lucky_guess: Boolean(item.last_is_lucky_guess),
      time_spent_seconds: item.part <= 4 ? 0 : item.last_time_spent_seconds ?? 0,
    });

    // BẮT BUỘC ghi đè làm sạch nhãn lỗi theo kết quả phân tích Script mới nhất (kể cả câu từng chốt/sửa trước khi có Script)
    const mergedEvidence = preserveTaughtOnEvidence(
      diag.diagnostic_evidence ?? null,
      item.diagnostic_evidence
    );
    const patch: Partial<ErrorBankRecord> = {
      audio_script: cleanScript || null,
      correct_option: activeCorrectOpt,
      error_tags: diag.error_tags,
      auto_tags: diag.error_tags,
      primary_tag: diag.primary_tag,
      auto_confidence: diag.auto_confidence,
      auto_tag_reason: diag.auto_tag_reason,
      diagnostic_evidence: mergedEvidence,
      sub_skill: diag.sub_skill,
      tag_source: 'auto',
      tag_verified: false,
    };

    await onUpdateErrorItem(item.id, patch);
    if (autoKeyMsg) {
      await onReloadWorkspace?.();
    }
    onNotify?.(
      (syncedSet.size > 1
        ? `Đã lưu & đồng bộ Audio Script cho ${syncedSet.size} câu cùng mã!`
        : 'Đã lưu Audio Script và phân tích lại lỗi câu này!') + autoKeyMsg
    );
  };

  const handleChangeErrorCorrectOption = async (
    item: ErrorBankRecord,
    newKey: string,
    opts?: { isTextEntry?: boolean; acceptedAnswersInput?: string; editorStateKey?: string }
  ) => {
    try {
      const realQuestionId = resolveRealQuestionId(item);
      const isTextEntry = Boolean(opts?.isTextEntry);
      const parsedAccepted = isTextEntry
        ? (opts?.acceptedAnswersInput ?? newKey)
            .split('/')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      const effectiveNewKey = isTextEntry
        ? parsedAccepted[0] ?? newKey.trim()
        : newKey.trim().toUpperCase();

      const stuName =
        students.find((s) => s.id === item.student_id)?.name ?? 'Học sinh';
      const pickedRaw = String(item.last_selected_option ?? item.selected_option ?? '').trim();
      const studentNowCorrect = isTextEntry
        ? parsedAccepted.some((a) => a.toLowerCase() === pickedRaw.toLowerCase()) &&
          !item.last_is_lucky_guess
        : pickedRaw.toUpperCase() === effectiveNewKey && !item.last_is_lucky_guess;

      if (realQuestionId) {
        const regradeRes = await dataService.updateQuestionKeyAndRegrade(
          realQuestionId,
          effectiveNewKey,
          true,
          opts
        );

        const resolvedKey = regradeRes.newCorrectOption;
        const nextAccepted = regradeRes.acceptedAnswers;
        const removedSet = new Set(regradeRes.removedErrorBankIds ?? []);
        if (studentNowCorrect) removedSet.add(item.id);

        if (removedSet.size > 0) {
          setRemovedByRegradeIds((prev) => {
            const next = { ...prev };
            removedSet.forEach((id) => {
              next[id] = true;
            });
            return next;
          });
        }

        // Cập nhật ngay state toàn cục ở TeacherShell (không cần F5 trang)
        onQuestionAnswerKeyUpdated?.({
          updatedQuestionIds: regradeRes.updatedQuestionIds,
          newCorrectOption: resolvedKey,
          acceptedAnswers: nextAccepted,
          canonicalCode: regradeRes.canonicalCode,
          removedErrorBankIds: Array.from(removedSet),
        });

        // Nếu HS vẫn sai theo đáp án mới -> tự động phân tích lại lỗi ngay theo đáp án chuẩn mới
        if (!studentNowCorrect) {
          const mediaResolved = resolvedMediaById.get(item.id);
          const rawScript =
            mediaResolved?.rawScript ??
            (scriptOverrides[item.id] !== undefined
              ? scriptOverrides[item.id] || null
              : item.audio_script ?? null);
          const effectiveAudioUrl =
            mediaResolved?.audioUrl ??
            (audioUrlOverrides[item.id] !== undefined
              ? audioUrlOverrides[item.id] || null
              : item.audio_url ?? null);

          const reDiag = autoTagErrorQuestion({
            part: item.part,
            group_id: item.group_id,
            question_text: item.question_text,
            passage_text: item.passage_text,
            audio_script: rawScript,
            audio_url: effectiveAudioUrl,
            options: item.options,
            correct_option: resolvedKey,
            explanation: item.explanation,
            evidence_sentence: item.evidence_sentence,
            source_label: item.source_label,
            selected_option: item.last_selected_option ?? item.selected_option ?? null,
            is_correct: false,
            is_lucky_guess: Boolean(item.last_is_lucky_guess),
            time_spent_seconds: item.last_time_spent_seconds ?? 0,
          });

          await onUpdateErrorItem(item.id, {
            correct_option: resolvedKey,
            error_tags: reDiag.error_tags,
            auto_tags: reDiag.error_tags,
            primary_tag: reDiag.primary_tag,
            auto_confidence: reDiag.auto_confidence,
            auto_tag_reason: reDiag.auto_tag_reason,
            diagnostic_evidence: reDiag.diagnostic_evidence ?? null,
            sub_skill: reDiag.sub_skill,
          }).catch(() => undefined);
        }

        setOpenKeyEditorById((prev) => ({
          ...prev,
          [item.id]: false,
          ...(opts?.editorStateKey ? { [opts.editorStateKey]: false } : {}),
        }));

        await onReloadWorkspace?.();

        if (studentNowCorrect) {
          onNotify?.(
            `✓ Đã đổi đáp án chuẩn sang (${resolvedKey})! ${stuName} đã chọn đúng câu này — Hệ thống đã cộng trả lại điểm bài nộp và gỡ câu lỗi oan khỏi Kho câu yếu!`,
            'success'
          );
        } else {
          onNotify?.(
            `✓ Đã đổi đáp án chuẩn sang (${resolvedKey}) và phân tích lại nguyên nhân lỗi cho ${stuName}.`,
            'success'
          );
        }
        return;
      }

      // Fallback cho câu yếu nhập tay chưa gắn với bảng questions
      if (studentNowCorrect) {
        await onDeleteErrorItem(item.id);
        setRemovedByRegradeIds((prev) => ({ ...prev, [item.id]: true }));
        setOpenKeyEditorById((prev) => ({
          ...prev,
          [item.id]: false,
          ...(opts?.editorStateKey ? { [opts.editorStateKey]: false } : {}),
        }));
        onNotify?.(
          `✓ Đã đổi đáp án chuẩn sang (${effectiveNewKey})! ${stuName} đã chọn đúng câu này nên đã gỡ khỏi Kho câu yếu!`,
          'success'
        );
        return;
      }

      const reDiag = autoTagErrorQuestion({
        part: item.part,
        group_id: item.group_id,
        question_text: item.question_text,
        passage_text: item.passage_text,
        audio_script: scriptOverrides[item.id] ?? item.audio_script ?? null,
        audio_url: audioUrlOverrides[item.id] ?? item.audio_url ?? null,
        options: item.options,
        correct_option: effectiveNewKey,
        explanation: item.explanation,
        evidence_sentence: item.evidence_sentence,
        source_label: item.source_label,
        selected_option: item.last_selected_option ?? item.selected_option ?? null,
        is_correct: false,
        is_lucky_guess: Boolean(item.last_is_lucky_guess),
        time_spent_seconds: item.last_time_spent_seconds ?? 0,
      });

      await onUpdateErrorItem(item.id, {
        correct_option: effectiveNewKey,
        error_tags: reDiag.error_tags,
        auto_tags: reDiag.error_tags,
        primary_tag: reDiag.primary_tag,
        auto_confidence: reDiag.auto_confidence,
        auto_tag_reason: reDiag.auto_tag_reason,
        diagnostic_evidence: reDiag.diagnostic_evidence ?? null,
        sub_skill: reDiag.sub_skill,
      });
      setOpenKeyEditorById((prev) => ({
        ...prev,
        [item.id]: false,
        ...(opts?.editorStateKey ? { [opts.editorStateKey]: false } : {}),
      }));
      onNotify?.(`✓ Đã cập nhật đáp án chuẩn của câu yếu sang (${effectiveNewKey}).`, 'success');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Không thể cập nhật đáp án chuẩn.';
      onNotify?.(`Lỗi sửa đáp án đề: ${message}`, 'error');
      throw err;
    }
  };

  const handleBulkSyncDetectedScripts = async (
    entries: ParsedBulkScriptEntry[]
  ) => {
    if (entries.length === 0) return;
    const payload = entries.map((e) => ({
      code: e.canonicalCode || `Q${e.qKey}`,
      audio_script: e.script,
    }));
    const res = await dataService.bulkSyncAudioScriptsByCode(payload);
    if (Object.keys(res.syncedByQuestionId).length > 0) {
      onQuestionsScriptsUpdated?.(res.syncedByQuestionId);
      setScriptOverrides((prev) => {
        const next = { ...prev };
        errorBank.forEach((eb) => {
          if (eb.question_id && res.syncedByQuestionId[eb.question_id] !== undefined) {
            next[eb.id] = res.syncedByQuestionId[eb.question_id];
          }
        });
        return next;
      });
    }
    await onReloadWorkspace?.();
    onNotify?.(
      `Đã tách & đồng bộ Audio Script cho ${res.updatedQuestions} câu (${res.updatedErrorBank} câu yếu)!`
    );
  };

  const untaggedCount = activeStudentErrors.filter(
    (e) => e.error_tags.length === 0
  ).length;
  const selectedIdList = Object.entries(selectedIds)
    .filter(([, v]) => v)
    .map(([k]) => k);

  const launchLockedDrill = (preset: DrillPresetConfig) => {
    if (onCreateDrillFromPreset) {
      onCreateDrillFromPreset(preset);
    } else {
      onBuildDrillFromErrorIds(preset.errorBankIds);
    }
  };

  const resolveActiveTrackForDrill = (
    items: ErrorBankRecord[]
  ): AssignmentTrack => {
    if (selectedTrack !== 'all' && selectedTrack !== 'speed_reading') {
      return selectedTrack;
    }
    const first = items[0];
    const fromQ =
      first?.track ??
      (first?.question_id ? questionTrackMap.get(first.question_id) : undefined);
    if (fromQ && fromQ !== 'speed_reading') return fromQ;
    return 'toeic';
  };

  const listeningRedoCandidatesForActiveStudent = useMemo<
    ListeningRedoCandidateInput[]
  >(() => {
    if (!activeStudent) return [];
    const pool =
      listeningRedoSeedIds && listeningRedoSeedIds.length > 0
        ? activeStudentErrors.filter(
            (e) => listeningRedoSeedIds.includes(e.id) && e.part <= 4
          )
        : selectedIdList.length > 0
          ? activeStudentErrors.filter(
              (e) => selectedIdList.includes(e.id) && e.part <= 4
            )
          : activeStudentErrors.filter(
              (e) => e.status !== 'mastered' && e.part <= 4
            );

    return pool.map((item, idx) => {
      const overrideScript =
        scriptOverrides[item.id] !== undefined
          ? scriptOverrides[item.id]
          : item.audio_script ?? null;
      const overrideAudio =
        audioUrlOverrides[item.id] !== undefined
          ? audioUrlOverrides[item.id]
          : item.audio_url ?? null;
      const crossMedia = resolveQuestionRealAudioAndScript(
        {
          id: item.id,
          question_id: item.question_id,
          part: item.part,
          source_label: item.source_label,
          question_text: item.question_text,
          audio_url: overrideAudio,
          audio_script: overrideScript,
        },
        workspaceQuestionLookup,
        githubAssets
      );
      const resolvedTier4 = resolveQuestionAudioUrl(
        {
          id: item.id,
          question_id: item.question_id,
          assignment_id: item.assignment_id,
          group_id: item.group_id,
          part: item.part,
          source_label: item.source_label,
          question_text: item.question_text,
          audio_url: overrideAudio ?? crossMedia.audioUrl,
          audio_script: overrideScript,
        },
        assignments,
        {
          allQuestions: questions,
          workspaceLookup: workspaceQuestionLookup,
          githubAssets,
        }
      );
      const rawScript =
        overrideScript?.trim() || crossMedia.inheritedScript || null;
      const effectiveAudioUrl = resolvedTier4 ?? crossMedia.audioUrl ?? overrideAudio ?? null;
      const resolved = resolveListeningScript({
        part: item.part,
        group_id: item.group_id,
        question_text: item.question_text,
        passage_text: item.passage_text,
        audio_script: rawScript,
        audio_url: effectiveAudioUrl,
        explanation: item.explanation,
        options: item.options,
      });

      return {
        question_id: item.question_id || item.id,
        question_order: idx + 1,
        part: item.part,
        part_label: `Part ${item.part} · ${item.source_label || `Câu #${idx + 1}`}`,
        audio_url: effectiveAudioUrl,
        audio_script: resolved.script || rawScript || '',
        passage_text: item.passage_text ?? null,
        evidence_sentence: item.evidence_sentence ?? null,
        question_text: item.question_text,
        options: item.options ?? {},
        correct_option: item.correct_option,
        original_wrong_option:
          item.last_selected_option ?? item.selected_option ?? null,
        explanation: item.explanation ?? null,
        source_label: item.source_label ?? null,
      };
    });
  }, [
    activeStudent,
    listeningRedoSeedIds,
    selectedIdList,
    activeStudentErrors,
    scriptOverrides,
    audioUrlOverrides,
    workspaceQuestionLookup,
    githubAssets,
  ]);

  const handleOpenClusterRedo = (itemsToRedo: ErrorBankRecord[]) => {
    if (!activeStudent || itemsToRedo.length === 0) return;
    setTargetedRedoItems(itemsToRedo);
  };

  const handleBuildPersonalStudentDrill = () => {
    if (!activeStudent) return;
    const picked =
      selectedIdList.length > 0
        ? activeStudentErrors.filter((e) => selectedIdList.includes(e.id))
        : filtered.filter((e) => e.status !== 'mastered');
    const finalItems =
      picked.length > 0
        ? picked
        : activeStudentErrors.filter((e) => e.status !== 'mastered');
    if (finalItems.length === 0) {
      onNotify?.(
        `${activeStudent.name} hiện không còn câu yếu chưa làm chủ để tạo bài.`,
        'info'
      );
      return;
    }
    launchLockedDrill({
      title: `Chữa dứt điểm Câu yếu — Riêng cho ${activeStudent.name} (${finalItems.length} câu)`,
      timeLimitMinutes: Math.max(10, finalItems.length * 2),
      errorBankIds: finalItems.map((f) => f.id),
      studentId: activeStudent.id,
      assignedStudentIds: [activeStudent.id],
      lockToAssignedStudents: true,
      track: resolveActiveTrackForDrill(finalItems),
    });
  };

  const handleBuildHotspotDrill = (hotspot: ClassHotspotGroup) => {
    const stuIds = hotspot.uniqueStudents.map((u) => u.student.id);
    if (stuIds.length === 0) return;
    const stuNames = hotspot.uniqueStudents
      .slice(0, 3)
      .map((u) => u.student.name)
      .join(', ');
    const moreSuffix =
      hotspot.uniqueStudents.length > 3
        ? ` +${hotspot.uniqueStudents.length - 3} bạn`
        : '';

    launchLockedDrill({
      title: `Ôn Điểm nóng (${hotspot.sourceLabel}) — Cho ${stuNames}${moreSuffix}`,
      timeLimitMinutes: 10,
      errorBankIds: [hotspot.items[0].id],
      studentId: stuIds[0],
      assignedStudentIds: stuIds,
      lockToAssignedStudents: true,
      track: resolveActiveTrackForDrill(hotspot.items),
    });
  };

  const handleBuildAllMultiHotspotsDrill = () => {
    const multi = classHotspots.filter((h) => h.uniqueStudents.length >= 2);
    if (multi.length === 0) return;
    const repIds = multi.map((h) => h.items[0].id);
    const affectedStuIds = Array.from(
      new Set(
        multi.flatMap((h) => h.uniqueStudents.map((u) => u.student.id))
      )
    );
    const clsName =
      selectedClassId !== 'all'
        ? classes.find((c) => c.id === selectedClassId)?.name ?? 'Lớp'
        : 'Các bạn bị sai';

    launchLockedDrill({
      title: `Chữa Điểm nóng ${clsName} (${multi.length} câu hay sai chung)`,
      timeLimitMinutes: Math.max(10, multi.length * 2),
      errorBankIds: repIds,
      studentId: affectedStuIds[0],
      assignedStudentIds: affectedStuIds,
      lockToAssignedStudents: true,
      track: resolveActiveTrackForDrill(multi.flatMap((m) => m.items)),
    });
  };

  const handleVerifyItem = async (id: string) => {
    await dataService.verifyErrorBankItem(id, true);
    if (onReloadWorkspace) await onReloadWorkspace();
    onNotify?.('Đã xác nhận nhãn lỗi!');
  };

  const handleSaveItemTags = async (
    id: string,
    payload: {
      error_tags: ErrorTag[];
      primary_tag?: ErrorTag | null;
      teacher_note?: string;
    }
  ) => {
    await dataService.updateErrorBankTags(id, payload);
    if (onReloadWorkspace) await onReloadWorkspace();
    onNotify?.('Đã lưu và xác nhận nhãn lỗi giáo viên!');
  };

  const handleBulkVerifyHighConfidence = async () => {
    if (highConfidenceUnverifiedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const count = await dataService.bulkVerifyErrorBankItems(
        highConfidenceUnverifiedIds
      );
      if (onReloadWorkspace) await onReloadWorkspace();
      onNotify?.(`Đã duyệt nhanh ${count} câu có độ tin cậy cao (≥85%)!`);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể duyệt hàng loạt.',
        'error'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBackfillAutoTags = async () => {
    setBulkBusy(true);
    try {
      const count = await dataService.backfillAutoTagsForStudent(
        activeStudent?.id
      );
      if (onReloadWorkspace) await onReloadWorkspace();
      onNotify?.(
        count > 0
          ? `Đã tự động gắn nhãn cho ${count} câu lỗi của ${activeStudent?.name ?? 'học sinh'}.`
          : 'Tất cả câu lỗi hiện có đều đã được duyệt hoặc gắn nhãn đầy đủ.'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể tự động gắn nhãn câu cũ.',
        'error'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleReanalyzeListeningScript = async () => {
    setBulkBusy(true);
    try {
      const count = await dataService.reanalyzeListeningErrorsFromScript({
        studentId: activeStudent?.id,
        includeLowConfidenceVerified: true,
        forceUpgradeEngineV2: true,
      });
      if (onReloadWorkspace) await onReloadWorkspace();
      onNotify?.(
        count > 0
          ? `Đã chẩn đoán lại ${count} câu Listening bằng Engine Ngữ dụng học đa tầng v2!`
          : 'Không có câu lỗi Listening nào cần chẩn đoán lại.'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể phân tích lại lỗi Listening.',
        'error'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  // Bulk script matching by exam code + question number (Q1..Q31...)
  const bulkMatchPreview = useMemo(() => {
    const parsed = parseBulkListeningScriptsByQuestionNumber(bulkScriptRawText);
    if (parsed.length === 0) return [];
    const examFilter = bulkScriptExamCode.trim().toLowerCase();
    const examCanonical = examFilter
      ? extractCanonicalQuestionCode(`${examFilter}-Q1`, '', '')
      : null;

    const targetPool = activeStudentErrors.filter((eb) => eb.part <= 4);
    const matchesCode = (sourceLabel?: string | null, questionText?: string | null) => {
      if (!examFilter) return true;
      const hay = `${sourceLabel ?? ''} ${questionText ?? ''}`.toLowerCase();
      if (hay.includes(examFilter)) return true;
      if (examCanonical?.year && examCanonical?.testNum) {
        const c = extractCanonicalQuestionCode(sourceLabel, questionText);
        return c.year === examCanonical.year && c.testNum === examCanonical.testNum;
      }
      return false;
    };

    return parsed.map((entry) => {
      const matchedErrors = targetPool.filter((eb) => {
        if (!matchesCode(eb.source_label, eb.question_text)) return false;
        const c = extractCanonicalQuestionCode(
          eb.source_label,
          eb.question_text,
          eb.audio_url
        );
        return c.qKey === entry.qKey;
      });
      const matchedQuestions = questions.filter((q) => {
        if (q.part > 4) return false;
        if (!matchesCode(q.source_label, q.question_text)) return false;
        const c = extractCanonicalQuestionCode(q.source_label, q.question_text, q.audio_url);
        return c.qKey === entry.qKey;
      });
      return {
        ...entry,
        matchedErrors,
        matchedQuestions,
      };
    });
  }, [bulkScriptRawText, bulkScriptExamCode, activeStudentErrors, questions]);

  const handleSaveBulkScripts = async () => {
    const actionable = bulkMatchPreview.filter(
      (m) => m.matchedErrors.length > 0 || m.matchedQuestions.length > 0
    );
    if (actionable.length === 0) {
      onNotify?.(
        'Chưa khớp được câu hỏi nào trong danh sách Listening. Hãy kiểm tra lại mã đề hoặc đánh số câu (Q7, 7., Question 7...).',
        'error'
      );
      return;
    }

    setSavingBulkScripts(true);
    try {
      const updatedQIds = new Set<string>();
      const nextOverrides: Record<string, string> = {};

      for (const match of actionable) {
        for (const q of match.matchedQuestions) {
          if (!updatedQIds.has(q.id)) {
            await dataService.updateQuestionAudioScript(q.id, match.script);
            updatedQIds.add(q.id);
          }
        }
        for (const eb of match.matchedErrors) {
          nextOverrides[eb.id] = match.script;
          if (eb.question_id && !updatedQIds.has(eb.question_id)) {
            await dataService.updateQuestionAudioScript(eb.question_id, match.script);
            updatedQIds.add(eb.question_id);
          } else {
            await onUpdateErrorItem(eb.id, { audio_script: match.script });
          }
        }
      }

      setScriptOverrides((prev) => ({ ...prev, ...nextOverrides }));
      const reanalyzedCount = await dataService.reanalyzeListeningErrorsFromScript({
        studentId: activeStudent?.id,
        includeLowConfidenceVerified: true,
        forceUpgradeEngineV2: true,
      });
      if (onReloadWorkspace) await onReloadWorkspace();

      setBulkScriptModalOpen(false);
      setBulkScriptRawText('');
      onNotify?.(
        `Đã gắn Script cho ${actionable.length} câu hỏi và tự động chẩn đoán lại ${reanalyzedCount} câu yếu!`
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể lưu Script hàng loạt.',
        'error'
      );
    } finally {
      setSavingBulkScripts(false);
    }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mQuestion.trim()) return;
    const targetStu =
      mStudentId || activeStudent?.id || sortedScopedStudents[0]?.id || students[0]?.id || '';
    if (!targetStu) {
      onNotify?.('Vui lòng chọn học sinh sở hữu câu yếu.', 'error');
      return;
    }
    await onAddErrorItem({
      student_id: targetStu,
      question_id: null,
      source_label: mSource.trim() || 'ETS Manual',
      part: mPart,
      question_text: mQuestion.trim(),
      passage_text: null,
      options: {
        A: mOptions.A.trim() || 'Option A',
        B: mOptions.B.trim() || 'Option B',
        C: mOptions.C.trim() || 'Option C',
        D: mPart === 2 ? '' : mOptions.D.trim() || 'Option D',
      },
      correct_option: mPart === 2 && mCorrect === 'D' ? 'A' : mCorrect,
      selected_option: mPart === 2 && mSelected === 'D' ? 'A' : mSelected,
      explanation: mNote.trim(),
      evidence_sentence: null,
      error_tags: mTags,
      teacher_note: mNote.trim(),
      status: 'new',
      consecutive_correct_count: 0,
      visual_chunks: [],
    });
    setAddModalOpen(false);
    setMQuestion('');
    setMNote('');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Kho Câu yếu Cá nhân hóa &amp; Điểm nóng Lớp
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Cô lập 100% theo từng học sinh ({scopedStudents.length} học viên trong phạm vi •{' '}
            <b className="text-[var(--ux-accent)]">
              {scopedErrorBank.filter((e) => e.status !== 'mastered').length} câu chưa làm chủ
            </b>
            )
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewMode === 'individual' && activeStudent ? (
            <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 p-1 shadow-sm">
              <button
                type="button"
                disabled={studentStatusStats.active === 0}
                onClick={() => setLiveAgendaOpen(true)}
                data-testid="one-click-lesson-agenda-btn"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold text-slate-950 bg-amber-300 hover:bg-amber-200 disabled:opacity-50 transition-colors"
                title="Tự động xếp hạng câu tái phát, đổi Đúng→Sai, khoanh đại & khựng thời gian thành giáo án dạy 1:1 kèm Smart Audio Loop"
              >
                <Zap className="w-4 h-4" />
                <span>Soạn tự động Ca dạy 1:1 Hôm nay</span>
              </button>
              {(['short_15m', 'standard_30m', 'deep_45m'] as const).map((pid) => {
                const cfg = LESSON_AGENDA_PRESETS[pid];
                const isSel = liveAgendaPreset === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    disabled={studentStatusStats.active === 0}
                    onClick={() => {
                      setLiveAgendaPreset(pid);
                      setLiveAgendaOpen(true);
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-extrabold transition-colors disabled:opacity-45 ${
                      isSel
                        ? 'bg-slate-950 text-amber-300'
                        : 'text-white/95 hover:bg-white/20'
                    }`}
                  >
                    {cfg.durationMinutes}p
                  </button>
                );
              })}
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => setIsCoSittingMode((v) => !v)}
            aria-pressed={isCoSittingMode}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-colors ${
              isCoSittingMode
                ? 'bg-violet-600 text-white border-violet-700 shadow-xs'
                : 'bg-white text-slate-800 border-slate-300 hover:border-violet-400 hover:text-violet-800'
            }`}
            title="Ẩn đáp án đúng, bài làm cũ & gợi ý chữ cái để ngồi giảng 1:1 trực tiếp cạnh học sinh"
          >
            <span>🙈 Chế độ Ngồi cạnh HS</span>
            {isCoSittingMode ? (
              <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[10px]">
                ĐANG BẬT
              </span>
            ) : null}
          </button>

          {hasDemoStudents ? (
            <button
              type="button"
              onClick={() => setShowDemoStudents((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                showDemoStudents
                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                  : 'bg-white text-slate-600 border-[var(--ux-line)] hover:border-slate-300'
              }`}
              title="Bật để kiểm tra các tài khoản Học sinh Thử nghiệm"
            >
              <span>{showDemoStudents ? 'Đang hiện HS thử nghiệm' : 'Ẩn HS thử nghiệm'}</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setDiagnosticReportOpen(true)}
            disabled={viewMode !== 'individual' || !activeStudent}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-2xs disabled:opacity-45 transition-colors"
            title="Mở bản dữ liệu thuần túy 5 lớp (không thêm lời khuyên) để gửi/copy/tải CSV-JSON"
          >
            <Send className="w-4 h-4" />
            <span>Gửi báo cáo</span>
          </button>

          <button
            type="button"
            onClick={() => setReportModalOpen(true)}
            disabled={
              viewMode === 'individual'
                ? filtered.length === 0
                : classHotspots.length === 0
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-bold text-slate-900 bg-white border border-slate-300 hover:border-[var(--ux-accent)] hover:text-[var(--ux-accent)] rounded-xl shadow-2xs disabled:opacity-45 transition-colors"
          >
            <BarChart3 className="w-4 h-4 text-[var(--ux-accent)]" />
            <span>
              Xuất Báo cáo Câu yếu
              {viewMode === 'individual' && selectedIdList.length > 0
                ? ` (${selectedIdList.length} câu chọn)`
                : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[var(--ux-accent)] rounded-xl hover:opacity-95 shadow-2xs"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm câu yếu</span>
          </button>
        </div>
      </div>

      {isCoSittingMode ? (
        <div className="rounded-xl border border-violet-200 bg-violet-50/90 px-4 py-2.5 text-xs text-violet-950 flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">
            🙈 <b>Chế độ Ngồi cạnh HS (1:1 Offline) đang bật:</b> Toàn bộ đáp án đúng, nút chọn đáp án và bẫy đã chọn đều được ẩn; trình nghe chỉ hiển thị nút <b>🔁 Lặp đoạn trọng tâm</b>.
          </span>
          <button
            type="button"
            onClick={() => setIsCoSittingMode(false)}
            className="px-2.5 py-1 rounded-lg bg-white border border-violet-300 text-violet-800 font-bold hover:bg-violet-100"
          >
            Thoát ẩn đáp án
          </button>
        </div>
      ) : null}

      <ErrorBankOverview
        totals={rosterTotals}
        roster={studentRoster}
        multiHotspotCount={multiStudentHotspotsCount}
        selectedStudentId={viewMode === 'individual' ? (activeStudent?.id ?? null) : null}
        scopeLabel={
          selectedClassId !== 'all'
            ? classes.find((c) => c.id === selectedClassId)?.name
            : undefined
        }
        onSelectStudent={(id) => {
          setSelectedStudentId(id);
          if (id !== initialStudentId) {
            onClearFocusFilter?.();
          }
          setViewMode('individual');
        }}
        onOpenHotspots={() => setViewMode('class_hotspots')}
      />

      {/* Mode Switcher (Lucian #270 Elastic Tabs) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LucianElasticTabs
          value={viewMode}
          onChange={setViewMode}
          items={[
            {
              id: 'individual',
              label: 'Hồ sơ Câu yếu Cá nhân',
              icon: UserCheck,
              badge: activeStudent ? studentStatusStats.active : 0,
            },
            {
              id: 'class_hotspots',
              label: 'Điểm nóng Câu sai theo Lớp',
              icon: Flame,
              badge: multiStudentHotspotsCount || classHotspots.length,
            },
          ]}
        />

        {viewMode === 'class_hotspots' && multiStudentHotspotsCount > 0 ? (
          <button
            type="button"
            onClick={handleBuildAllMultiHotspotsDrill}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-2xs"
          >
            <Target className="w-3.5 h-3.5" />
            <span>
              Giao bài tổng hợp {multiStudentHotspotsCount} Điểm nóng cho đúng các bạn bị sai
            </span>
          </button>
        ) : null}
      </div>

      {sortedScopedStudents.length === 0 ? (
        <FilteredEmptyBanner
          selectedClassId={selectedClassId}
          selectedTrack={selectedTrack}
          classes={classes}
          entityLabel="học viên / câu lỗi"
          onResetFilters={onClearFilters}
        />
      ) : viewMode === 'individual' && activeStudent ? (
        <>
          <LessonCoachPanel studentId={activeStudent.id} attempts={studentTagAttempts}
            submissions={submissions} submissionAnswers={submissionAnswers} questions={questions}
            assignments={assignments} errorBank={activeStudentErrors} preset={liveAgendaPreset}
            interventionsMap={interventionsMap} taughtMap={taughtMap}
            onPrepare={onCreateAssignment ? row => setTwinTarget({
              items: [row.source], part: row.source.part, skillTag: row.tag, deadline: row.deadline,
            }) : undefined} />
          {/* Personal Diagnostic Summary Banner + 1-Click Personal Drill */}
          <div className="rounded-2xl border border-[var(--ux-line)] bg-gradient-to-br from-white via-[#FAF9F7] to-[#F3F1FC] p-4 sm:p-5 space-y-4 shadow-2xs">
            <PersonalProfileHeader
              student={activeStudent}
              trackLabels={(activeStudent.active_tracks ?? ['toeic']).map(
                (tr) => TRACK_META[tr]?.label ?? tr.toUpperCase()
              )}
              stats={studentStatusStats}
              teaching={studentTeachingStats}
              priorityHint={
                studentTopWeaknesses[0]
                  ? `Part ${studentTopWeaknesses[0].part} · ${studentTopWeaknesses[0].prescription.weaknessTitle}`
                  : null
              }
              listeningRedoCount={listeningRedoCandidatesForActiveStudent.length}
              onListeningRedo={() => {
                setListeningRedoSeedIds(null);
                setListeningRedoModalOpen(true);
              }}
              onReadingRedo={() => {
                const activeList = activeStudentErrors.filter((f) => f.status !== 'mastered');
                const readingItems =
                  selectedIdList.length > 0
                    ? activeStudentErrors.filter(
                        (e) => selectedIdList.includes(e.id) && e.part >= 5
                      )
                    : activeList.filter((e) => e.part >= 5);
                if (readingItems.length > 0 && onCreateAssignment) {
                  setReadingRedoSeedItems(readingItems);
                  setReadingRedoModalOpen(true);
                } else {
                  handleBuildPersonalStudentDrill();
                }
              }}
            />

            {/* Cụm Lỗi Trọng tâm (Error Cluster Cards) + Dual Remediation Buttons */}
            {errorClusters.length > 0 ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold uppercase tracking-wide text-slate-600">
                  <span>
                    Cụm lỗi trọng tâm của {activeStudent.name} · Chọn can thiệp kép
                  </span>
                  {studentTopWeaknesses[0] ? (
                    <span className="text-[11px] font-semibold normal-case text-indigo-700">
                      Ưu tiên xử lý: Part {studentTopWeaknesses[0].part} ·{' '}
                      {studentTopWeaknesses[0].prescription.weaknessTitle}
                    </span>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {errorClusters.map((cluster, idx) => {
                    const clusterTagLabel = cluster.tag
                      ? getTagLabel(cluster.tag as ErrorTag)
                      : 'Lỗi chưa phân loại';
                    const clusterPendingCount = cluster.items.filter(
                      (it) => interventionByErrorId.get(it.id)?.filterBucket === 'pending'
                    ).length;
                    const clusterUnassignedCount = cluster.items.length - clusterPendingCount;
                    return (
                      <div
                        key={cluster.key}
                        className="rounded-xl bg-white border border-[var(--ux-line)] p-3.5 flex flex-col justify-between gap-3 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11px] font-extrabold text-[var(--ux-accent)] uppercase">
                              Cụm #{idx + 1} · Part {cluster.part}
                            </div>
                            <div className="text-xs sm:text-[13px] font-bold text-slate-900 mt-0.5 break-words">
                              {clusterTagLabel}
                            </div>
                          </div>
                          <div className="shrink-0 flex flex-col items-end gap-1">
                            <span className="px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-extrabold tabular-nums">
                              {cluster.items.length} câu sai
                            </span>
                            {clusterPendingCount > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-bold tabular-nums">
                                {clusterPendingCount} đang chờ HS
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => {
                              const targetItems =
                                clusterPendingCount > 0 && clusterUnassignedCount > 0
                                  ? cluster.items.filter(
                                      (it) =>
                                        interventionByErrorId.get(it.id)?.filterBucket !== 'pending'
                                    )
                                  : cluster.items;
                              handleOpenClusterRedo(targetItems);
                            }}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[11px] font-extrabold transition-colors"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>
                              {clusterPendingCount > 0 && clusterUnassignedCount > 0
                                ? `Giao lại ${clusterUnassignedCount} câu chưa giao`
                                : clusterPendingCount > 0 && clusterUnassignedCount === 0
                                  ? 'Đã giao · Giao lại lần nữa'
                                  : 'Yêu cầu Làm lại câu sai'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setBoosterTarget({
                                part: cluster.part,
                                tag: cluster.tag,
                                items: cluster.items,
                              })
                            }
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold transition-colors"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Giao Bài tập Bổ sung</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-[#F2FBF7] border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
                {activeStudent.name} chưa có câu yếu nào cần xử lý trong bộ lọc hiện tại.
              </div>
            )}
          </div>

            {/* Chế độ xem 2 tầng cho Giáo viên: Theo Kỹ năng (mặc định) vs Theo Câu hỏi cũ */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[var(--ux-line)] rounded-2xl p-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIndividualSubView('skills')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-colors ${
                    individualSubView === 'skills'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Target className="w-3.5 h-3.5" />
                  <span>Theo Kỹ năng · Transfer Mastery ({activeTagMasteries.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIndividualSubView('questions')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-colors ${
                    individualSubView === 'questions'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Theo Câu hỏi cũ · Resolved Queue ({activeStudentErrors.length})</span>
                </button>
              </div>
              <span className="text-[11px] text-slate-500 font-medium px-2">
                Làm chủ thật (15%) chỉ tính khi vượt qua câu MỚI (Unseen) qua ≥ 2 ngày khác nhau
              </span>
            </div>

            {individualSubView === 'skills' ? (
              <div className="bg-[var(--ux-surface)] border border-[var(--ux-line)] rounded-2xl p-4 space-y-3">
                {activeTagMasteries.length === 0 ? (
                  <p className="text-sm text-slate-500 text-center py-6">
                    Học sinh {activeStudent.name} chưa có nhãn kỹ năng nào được theo dõi.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {activeTagMasteries.map((tm) => {
                      const style = TAG_MASTERY_STYLE[tm.status];
                      const unseenCount = (unseenQuestionsByTag.get(tm.tag_id) ?? []).length;
                      const oldErrCount = activeStudentErrors.filter(
                        (e) => e.primary_tag === tm.tag_id && e.status !== 'mastered'
                      ).length;
                      return (
                        <div
                          key={tm.tag_id}
                          className={`rounded-2xl border p-4 space-y-2.5 flex flex-col justify-between ${style.cardCls}`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                                {getTagLabel(tm.tag_id)}
                              </h4>
                              <span
                                className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${style.badgeCls}`}
                              >
                                {style.label}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-2 text-[11px] text-slate-700 font-semibold tabular-nums">
                              <span>Câu cũ tồn: {oldErrCount}</span>
                              <span>· Câu MỚI đúng: {tm.unseen_correct_count}</span>
                              <span>· Số ngày: {tm.unseen_distinct_days}/2</span>
                              <span>· Gần nhất: {Math.round(tm.recent_unseen_accuracy)}%</span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={creatingTransferTag === tm.tag_id}
                              onClick={() => void handleBuildUnseenSkillDrill(tm.tag_id)}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11.5px] font-bold"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>
                                {creatingTransferTag === tm.tag_id
                                  ? 'Đang tạo...'
                                  : `Tạo Drill câu MỚI vá kỹ năng này (${unseenCount})`}
                              </span>
                            </button>
                            {onCreateAssignment ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const matchingErrors = activeStudentErrors.filter(
                                    (e) =>
                                      e.primary_tag === tm.tag_id ||
                                      (e.error_tags ?? []).includes(tm.tag_id)
                                  );
                                  const fallbackPart: ToeicPart =
                                    matchingErrors[0]?.part ??
                                    (tm.tag_id.startsWith('p1_')
                                      ? 1
                                      : tm.tag_id.startsWith('p2_')
                                        ? 2
                                        : tm.tag_id.startsWith('p34_')
                                          ? 3
                                          : tm.tag_id.startsWith('p7_')
                                            ? 7
                                            : 5);
                                  setTwinTarget({
                                    part: fallbackPart,
                                    skillTag: tm.tag_id,
                                    items:
                                      matchingErrors.length > 0
                                        ? matchingErrors
                                        : activeStudentErrors.slice(0, 2),
                                  });
                                }}
                                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold shadow-2xs"
                                title="Tạo 2–3 Câu hỏi Song sinh MỚI 100% gắn đúng skill_tag để kiểm chứng Tầng 3 Transfer Mastery"
                              >
                                <Dna className="w-3.5 h-3.5" />
                                <span>Tạo Câu hỏi Song sinh (Kiểm chứng Tầng 3)</span>
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => {
                                setTagFilter(tm.tag_id);
                                setStatusFilter('all');
                                setIndividualSubView('questions');
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-bold"
                            >
                              Xem câu cũ
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

            {/* Dải thu gọn "Phiếu làm lại đang theo dõi" */}
            {trackedRedoTasksForStudent.length > 0 ? (() => {
              const pendingTasksCount = trackedRedoTasksForStudent.filter(
                (t) => t.workflowStatus === 'assigned'
              ).length;
              const inProgressTasksCount = trackedRedoTasksForStudent.filter(
                (t) => t.workflowStatus === 'in_progress'
              ).length;
              const doneTasksCount = trackedRedoTasksForStudent.filter(
                (t) => t.workflowStatus === 'completed'
              ).length;
              const formatShortDate = (iso: string | null | undefined) => {
                if (!iso) return '';
                const d = new Date(iso);
                if (!Number.isFinite(d.getTime())) return '';
                return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
              };
              const copyRedoReminder = async (t: (typeof trackedRedoTasksForStudent)[number]) => {
                const url = buildStudentHubLink();
                const dueTxt = t.dueAt ? ` (Hạn: ${formatShortDate(t.dueAt)})` : '';
                const msg =
                  `Chào ${activeStudent.name}, thầy/cô đã giao phiếu "${t.title}" (${t.itemCount} câu)${dueTxt}.\n` +
                  `Em vào làm lại giúp thầy/cô tại: ${url} (PIN: ${activeStudent.pin_code})`;
                try {
                  await navigator.clipboard.writeText(msg);
                  onNotify?.('Đã copy tin nhắn & link nhắc học sinh qua Zalo!', 'success');
                } catch {
                  onNotify?.('Không copy tự động được, bạn vui lòng copy thủ công.', 'error');
                }
              };
              return (
                <div className="bg-indigo-50/50 border border-indigo-200 rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setRedoStripOpen((v) => !v)}
                    className="w-full px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-indigo-50/90 transition-colors"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <RotateCcw className="w-3.5 h-3.5 text-indigo-700" />
                      <span className="font-extrabold text-indigo-950">
                        Phiếu làm lại đang theo dõi ({trackedRedoTasksForStudent.length})
                      </span>
                      {pendingTasksCount > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold tabular-nums">
                          Chờ HS: {pendingTasksCount}
                        </span>
                      ) : null}
                      {inProgressTasksCount > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 text-[11px] font-bold tabular-nums">
                          Đang làm: {inProgressTasksCount}
                        </span>
                      ) : null}
                      {doneTasksCount > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[11px] font-bold tabular-nums">
                          Đã xong: {doneTasksCount}
                        </span>
                      ) : null}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700">
                      <span>{redoStripOpen ? 'Thu gọn' : 'Xem & thao tác'}</span>
                      {redoStripOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </span>
                  </button>

                  {redoStripOpen ? (
                    <div className="border-t border-indigo-200/70 bg-white divide-y divide-slate-100">
                      {trackedRedoTasksForStudent.map((t) => {
                        const isFiltered = activeRedoTaskFilterId === t.id;
                        const statusMeta =
                          t.workflowStatus === 'completed'
                            ? {
                                label: t.scoreText ? `✓ Đã nộp (${t.scoreText})` : '✓ Đã hoàn thành',
                                cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
                              }
                            : t.isOverdue
                              ? {
                                  label: '⚠ Quá hạn',
                                  cls: 'bg-rose-50 text-rose-800 border-rose-200',
                                }
                              : t.workflowStatus === 'in_progress'
                                ? {
                                    label: '◔ Đang làm',
                                    cls: 'bg-sky-50 text-sky-800 border-sky-200',
                                  }
                                : {
                                    label: '⏳ Chờ HS làm',
                                    cls: 'bg-amber-50 text-amber-900 border-amber-200',
                                  };
                        return (
                          <div
                            key={`${t.kind}-${t.id}`}
                            className={`px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                              isFiltered ? 'bg-indigo-50/60' : ''
                            }`}
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                                  {t.kindLabel}
                                </span>
                                <span className="font-bold text-slate-900 truncate">{t.title}</span>
                                <span className={`px-2 py-0.5 rounded-full border text-[10.5px] font-bold ${statusMeta.cls}`}>
                                  {statusMeta.label}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                {t.itemCount} câu · Giao {formatShortDate(t.createdAt) || '—'}
                                {t.dueAt ? ` · Hạn ${formatShortDate(t.dueAt)}` : ''}
                                {t.completedAt ? ` · Nộp ${formatShortDate(t.completedAt)}` : ''}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveRedoTaskFilterId((cur) => (cur === t.id ? null : t.id));
                                  setRedoFilter('all');
                                  setIndividualSubView('questions');
                                }}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                                  isFiltered
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                                }`}
                              >
                                {isFiltered ? 'Đang lọc phiếu' : 'Lọc câu'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void copyRedoReminder(t)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-bold"
                                title="Copy tin nhắn & link nhắc học sinh qua Zalo"
                              >
                                <Copy className="w-3 h-3" />
                                <span>Copy Zalo</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setRevokeRedoTarget({
                                    id: t.id,
                                    kind: t.kind,
                                    title: t.title,
                                    itemCount: t.itemCount,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 text-[11px] font-bold"
                                title="Thu hồi / Xóa phiếu này"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Thu hồi</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })() : null}

            {/* Individual Filters — Streamlined primary bar + collapsible advanced drawer */}
            {individualSubView === 'questions' ? (() => {
              const advancedFilterCount =
                (taughtFilter !== 'all' ? 1 : 0) +
                (verifyFilter !== 'all' ? 1 : 0) +
                (statusFilter !== 'all' ? 1 : 0) +
                (tagFilter !== 'all' ? 1 : 0);
              const unassignedVisibleCount = filtered.filter(
                (e) =>
                  (interventionByErrorId.get(e.id)?.filterBucket ?? 'unassigned') ===
                  'unassigned'
              ).length;
              const hasAnyActiveFilter = Boolean(
                search ||
                  partFilter !== 'all' ||
                  statusFilter !== 'all' ||
                  tagFilter !== 'all' ||
                  redoFilter !== 'all' ||
                  taughtFilter !== 'all' ||
                  verifyFilter !== 'all' ||
                  activeRedoTaskFilterId
              );
              return (
            <div className="bg-[var(--ux-surface)] border border-[var(--ux-line)] rounded-2xl p-3.5 sm:p-4 space-y-3">
              {/* Row 1: Primary Redo Status Pills + Compact Search + Advanced Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['all', `Tất cả (${studentRedoStats.total})`],
                      ['unassigned', `Chưa giao (${studentRedoStats.unassigned})`],
                      ['pending', `Đang chờ HS làm (${studentRedoStats.pending})`],
                      ['completed', `Đã xong (${studentRedoStats.completed})`],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setRedoFilter(k)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                        redoFilter === k
                          ? k === 'unassigned'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : k === 'pending'
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : k === 'completed'
                                ? 'bg-[#119C72] text-white border-[#119C72]'
                                : 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-[var(--ux-line)] hover:bg-slate-50'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                  {activeRedoTaskFilter ? (
                    <button
                      type="button"
                      onClick={() => setActiveRedoTaskFilterId(null)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-900 text-[11px] font-bold hover:bg-indigo-200"
                    >
                      <span>Phiếu: {activeRedoTaskFilter.title}</span>
                      <X className="w-3 h-3" />
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-none justify-end">
                  <div className="relative flex-1 sm:w-52 sm:flex-none">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Tìm đề, câu hỏi..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--ux-accent)]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setAdvancedFiltersOpen((v) => !v)}
                    aria-expanded={advancedFiltersOpen}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                      advancedFiltersOpen || advancedFilterCount > 0
                        ? 'bg-indigo-50 text-indigo-800 border-indigo-300'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Bộ lọc &amp; Công cụ</span>
                    {advancedFilterCount > 0 ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] leading-none tabular-nums">
                        {advancedFilterCount}
                      </span>
                    ) : highConfidenceUnverifiedIds.length > 0 ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] leading-none tabular-nums">
                        {highConfidenceUnverifiedIds.length}
                      </span>
                    ) : null}
                    {advancedFiltersOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Row 2: Part Chips + Quick Selection Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-500 mr-0.5">Part:</span>
                  <button
                    type="button"
                    onClick={() => setPartFilter('all')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                      partFilter === 'all'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    All
                  </button>
                  {([1, 2, 3, 4, 5, 6, 7] as ToeicPart[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPartFilter(p)}
                      className={`px-2 py-1 rounded-lg text-xs font-bold border transition-colors ${
                        partFilter === p
                          ? 'bg-[var(--ux-accent)] text-white border-[var(--ux-accent)]'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-[var(--ux-accent)]/50'
                      }`}
                    >
                      P{p}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {filtered.length > 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const next: Record<string, boolean> = {};
                          filtered.forEach((e) => {
                            if (
                              (interventionByErrorId.get(e.id)?.filterBucket ?? 'unassigned') ===
                              'unassigned'
                            ) {
                              next[e.id] = true;
                            }
                          });
                          setSelectedIds(next);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-xs font-bold transition-colors"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Chọn câu chưa giao ({unassignedVisibleCount})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next: Record<string, boolean> = {};
                          filtered.forEach((e) => {
                            next[e.id] = true;
                          });
                          setSelectedIds(next);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-800 text-xs font-bold transition-colors"
                      >
                        <span>Chọn tất cả ({filtered.length})</span>
                      </button>
                      {selectedIdList.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setSelectedIds({})}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
                        >
                          Bỏ chọn ({selectedIdList.length})
                        </button>
                      ) : null}
                    </>
                  ) : null}
                  {hasAnyActiveFilter ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setPartFilter('all');
                        setStatusFilter('all');
                        setTagFilter('all');
                        setRedoFilter('all');
                        setTaughtFilter('all');
                        setVerifyFilter('all');
                        setActiveRedoTaskFilterId(null);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900"
                    >
                      <FilterX className="w-3.5 h-3.5" />
                      <span>Xóa lọc</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Collapsible Advanced Filters & Bulk Maintenance Drawer */}
              {advancedFiltersOpen ? (
                <div className="pt-3 border-t border-slate-200 space-y-3 bg-slate-50/60 -mx-3.5 sm:-mx-4 px-3.5 sm:px-4 -mb-3.5 sm:-mb-4 pb-3.5 sm:pb-4 rounded-b-2xl">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500 mr-1">
                      Tiến độ giảng:
                    </span>
                    {(
                      [
                        ['all', `Tất cả (${studentTeachingStats.total})`],
                        ['untaught', `Chưa giảng (${studentTeachingStats.untaught})`],
                        ['taught', `Đã giảng (${studentTeachingStats.taught})`],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setTaughtFilter(k)}
                        className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-colors ${
                          taughtFilter === k
                            ? k === 'untaught'
                              ? 'bg-amber-500 text-slate-950 border-amber-500'
                              : k === 'taught'
                                ? 'bg-[#119C72] text-white border-[#119C72]'
                                : 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-[var(--ux-line)] hover:bg-slate-50'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}

                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500 ml-2 mr-1">
                      Kiểm duyệt nhãn:
                    </span>
                    {(
                      [
                        ['all', `Tất cả (${activeStudentErrors.length})`],
                        ['pending_review', `Chờ duyệt (${pendingReviewCount})`],
                        ['low_confidence', `Tin cậy thấp (${lowConfidenceCount})`],
                        ['verified', `Đã chốt (${activeStudentErrors.length - pendingReviewCount})`],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setVerifyFilter(k)}
                        className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-colors ${
                          verifyFilter === k
                            ? k === 'low_confidence'
                              ? 'bg-amber-500 text-slate-950 border-amber-500'
                              : k === 'pending_review'
                                ? 'bg-[var(--ux-accent)] text-white border-[var(--ux-accent)]'
                                : 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select
                      value={statusFilter}
                      onChange={(e) =>
                        setStatusFilter(e.target.value as ErrorStatus | 'untagged' | 'all')
                      }
                      className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg"
                    >
                      <option value="all">Câu yếu đang hoạt động ({studentStatusStats.active})</option>
                      <option value="untagged">Chưa có nhãn ({untaggedCount})</option>
                      <option value="new">Mới sai ({studentStatusStats.newest})</option>
                      <option value="reviewing">Đang ôn tập ({studentStatusStats.reviewing})</option>
                      <option value="resolved">Đã xử lý câu cũ ({studentStatusStats.resolved})</option>
                      <option value="relapsed">Tái phát cần vá ({studentStatusStats.relapsed})</option>
                      <option value="mastered">Lưu trữ đã làm chủ ({studentStatusStats.mastered})</option>
                    </select>

                    <select
                      value={masteryThreshold}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        const safe: ErrorMasteryThreshold = val === 1 || val === 3 ? val : 2;
                        setErrorMasteryThreshold(safe);
                        setMasteryThresholdState(safe);
                        void dataService
                          .saveTeacherPedagogySettings(safe)
                          .catch((err) =>
                            console.warn('[TeacherErrorBankTab] Save mastery threshold warning:', err)
                          );
                        onNotify?.(`Đã đặt ngưỡng xoá lỗi: Đúng ${safe} lần liên tiếp (đã đồng bộ Cloud).`);
                      }}
                      title="Số lần học sinh làm đúng liên tiếp để tự động xoá khỏi Kho Câu yếu"
                      className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg"
                    >
                      <option value={1}>Ngưỡng xoá lỗi: 1 lần đúng</option>
                      <option value={2}>Ngưỡng xoá lỗi: 2 lần đúng (Mặc định)</option>
                      <option value={3}>Ngưỡng xoá lỗi: 3 lần đúng</option>
                    </select>

                    <select
                      value={tagFilter}
                      onChange={(e) => setTagFilter(e.target.value as ErrorTag | 'all')}
                      className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg"
                    >
                      <option value="all">Tất cả nhãn lỗi</option>
                      {ALL_ERROR_TAG_IDS.map((t) => (
                        <option key={t} value={t}>
                          {ERROR_TAXONOMY[t].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {highConfidenceUnverifiedIds.length > 0 ? (
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => void handleBulkVerifyHighConfidence()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>
                          Duyệt nhanh tin cậy cao (≥85%) · {highConfidenceUnverifiedIds.length}
                        </span>
                      </button>
                    ) : null}

                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => void handleReanalyzeListeningScript()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-sky-800 bg-sky-50 border border-sky-200 hover:bg-sky-100 disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${bulkBusy ? 'animate-spin' : ''}`} />
                      <span>Chẩn đoán lại toàn bộ bằng Engine mới</span>
                    </button>

                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setBulkScriptModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-violet-800 bg-violet-50 border border-violet-200 hover:bg-violet-100 disabled:opacity-50"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      <span>Dán Script hàng loạt theo mã đề</span>
                    </button>

                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => void handleBackfillAutoTags()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 disabled:opacity-50"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>Tự động gắn nhãn câu cũ</span>
                    </button>

                    {studentStatusStats.mastered > 0 || statusFilter === 'mastered' ? (
                      <button
                        type="button"
                        onClick={() =>
                          setStatusFilter((prev) => (prev === 'mastered' ? 'all' : 'mastered'))
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          statusFilter === 'mastered'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                        title="Xem hoặc thoát danh sách câu đã được học sinh làm đúng đủ ngưỡng và tự động xoá lỗi"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {statusFilter === 'mastered'
                            ? `Đang xem Lưu trữ (${studentStatusStats.mastered})`
                            : `Lưu trữ đã xoá lỗi (${studentStatusStats.mastered})`}
                        </span>
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
              );
            })() : null}

          {/* Focus question filter banner (when jumping from SubmissionReportView) */}
          {activeFocusQuestionIdSet ? (
            <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-4 py-2.5 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
              <span>
                Đang lọc đúng <strong>{filtered.length} câu sai</strong> từ bài nộp bạn vừa xem của{' '}
                <strong>{activeStudent.name}</strong>.
              </span>
              <button
                type="button"
                onClick={() => onClearFocusFilter?.()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700 font-bold hover:bg-indigo-100"
              >
                <X className="w-3.5 h-3.5" />
                <span>Xem toàn bộ Kho câu yếu của {activeStudent.name}</span>
              </button>
            </div>
          ) : null}

          {/* Floating / Selected Items Dual Remediation Bar */}
          {selectedIdList.length > 0 ? (() => {
            const selectedItems = activeStudentErrors.filter((e) =>
              selectedIdList.includes(e.id)
            );
            const selectedPendingItems = selectedItems.filter(
              (e) => interventionByErrorId.get(e.id)?.filterBucket === 'pending'
            );
            const firstItem = selectedItems[0];
            return (
              <div className="sticky top-3 z-20 rounded-2xl bg-[#16151B] text-white px-4 py-3 shadow-lg flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs sm:text-sm font-bold">
                    Đã chọn <span className="text-amber-300">{selectedItems.length} câu yếu</span> của {activeStudent.name}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTargetedRedoItems(selectedItems)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-extrabold shadow-xs"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>↺ Giao Làm lại {selectedItems.length} câu đã chọn</span>
                    </button>
                  {firstItem ? (
                    <button
                      type="button"
                      onClick={() =>
                        setBoosterTarget({
                          part: firstItem.part,
                          tag:
                            firstItem.primary_tag ??
                            firstItem.error_tags?.[0] ??
                            null,
                          items: selectedItems,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Giao Bài tập Bổ sung</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setSelectedIds({})}
                    className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold"
                  >
                    Bỏ chọn
                  </button>
                  </div>
                </div>
                {selectedPendingItems.length > 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/15 text-[11.5px] text-amber-200">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      Có {selectedPendingItems.length} câu đang chờ HS làm lại (tránh giao trùng).
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const pendingIds = new Set(selectedPendingItems.map((e) => e.id));
                        setSelectedIds((prev) => {
                          const next: Record<string, boolean> = {};
                          for (const [k, v] of Object.entries(prev)) {
                            if (v && !pendingIds.has(k)) next[k] = true;
                          }
                          return next;
                        });
                      }}
                      className="px-2.5 py-0.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-amber-100 font-bold"
                    >
                      Bỏ câu đang chờ
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })() : null}

          {/* Individual Error Bank List */}
          {individualSubView === 'questions' ? (
          <HighlightVocabContainer
            enabled={Boolean(onSaveVocabCard)}
            onRequestQuickAdd={(draft) =>
              setQuickVocabDraft({ ...draft, studentId: activeStudent.id })
            }
            className="space-y-3"
          >
            {pagedErrors.length === 0 ? (
              <div className="bg-white border border-[var(--ux-line)] rounded-2xl p-10 text-center text-sm text-slate-500">
                Không có câu yếu nào khớp bộ lọc cho <b>{activeStudent.name}</b>.
              </div>
            ) : (
              pagedErrors.map((item) => {
                const st = STATUS_BADGE[item.status];
                const waitingTag = item.error_tags.length === 0;
                const mediaResolved = resolvedMediaById.get(item.id);
                const rawScript =
                  mediaResolved?.rawScript ??
                  (scriptOverrides[item.id] !== undefined
                    ? scriptOverrides[item.id] || null
                    : item.audio_script ?? null);
                const resolvedAudioUrl =
                  mediaResolved?.audioUrl ??
                  (audioUrlOverrides[item.id] !== undefined
                    ? audioUrlOverrides[item.id] || null
                    : item.audio_url ?? null);
                const resolved =
                  item.part <= 4
                    ? {
                        script: mediaResolved?.resolvedScript ?? '',
                        source: 'audio_script' as const,
                      }
                    : { script: '', source: 'none' as const };
                const refreshed = refreshedListeningMap.get(item.id)?.diag;
                const effectiveItem: ErrorBankRecord = refreshed
                  ? {
                      ...item,
                      audio_url: resolvedAudioUrl,
                      audio_script: rawScript,
                      primary_tag: item.tag_verified
                        ? item.primary_tag
                        : refreshed.primary_tag,
                      error_tags: item.tag_verified
                        ? item.error_tags
                        : refreshed.error_tags,
                      auto_tags: refreshed.error_tags,
                      auto_confidence: refreshed.auto_confidence,
                      auto_tag_reason: refreshed.auto_tag_reason,
                      diagnostic_evidence: preserveTaughtOnEvidence(
                        refreshed.diagnostic_evidence ?? null,
                        item.diagnostic_evidence
                      ),
                    }
                  : { ...item, audio_url: resolvedAudioUrl, audio_script: rawScript };

                const effectiveDiagnosticEvidence =
                  loopRangeOverrides[item.id] !== undefined
                    ? mergeAnswerLoopRangeIntoDiagnosticEvidence(
                        effectiveItem.diagnostic_evidence,
                        loopRangeOverrides[item.id] ?? null
                      )
                    : effectiveItem.diagnostic_evidence;

                const itemCanonical =
                  item.part <= 4
                    ? extractCanonicalQuestionCode(
                        item.source_label,
                        item.question_text,
                        resolvedAudioUrl
                      )
                    : null;

                const itemIv =
                  interventionByErrorId.get(item.id) ??
                  getErrorInterventionStatus(
                    item,
                    interventionsMap,
                    assignments,
                    effectiveListeningRedos,
                    effectiveErrorRedos
                  );
                const isPendingRedo = itemIv.filterBucket === 'pending';
                const isCompletedRedo = itemIv.filterBucket === 'completed';
                const isJustAssigned = Boolean(justAssignedIds[item.id]);
                const formatShortMetaDate = (iso: string | null | undefined) => {
                  if (!iso) return '';
                  const d = new Date(iso);
                  if (!Number.isFinite(d.getTime())) return '';
                  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
                };

                return (
                  <div
                    key={item.id}
                    data-vocab-source={item.source_label}
                    className={`border rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xs transition-colors ${
                      isJustAssigned
                        ? 'bg-indigo-50/45 border-indigo-400 ring-2 ring-indigo-200'
                        : isPendingRedo
                          ? 'bg-slate-50/85 border-indigo-200/80 opacity-[0.88]'
                          : isCompletedRedo
                            ? 'bg-emerald-50/20 border-emerald-200/75 opacity-[0.9]'
                            : 'bg-white border-[var(--ux-line)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedIds[item.id])}
                          onChange={(e) =>
                            setSelectedIds((p) => ({
                              ...p,
                              [item.id]: e.target.checked,
                            }))
                          }
                          className="w-4 h-4 rounded border-slate-300 text-[var(--ux-accent)]"
                          title="Chọn câu này để tạo bài chữa riêng"
                        />
                        <span className="px-2 py-0.5 text-xs font-bold bg-slate-900 text-white rounded">
                          Part {item.part}
                        </span>
                        <span className="text-xs font-semibold text-slate-800">
                          {item.source_label}
                        </span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 tabular-nums">
                          Sai {Math.max(1, item.wrong_count ?? 1)} lần
                        </span>
                        {item.part >= 5 &&
                        typeof item.last_time_spent_seconds === 'number' &&
                        item.last_time_spent_seconds > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 tabular-nums">
                            <Clock className="w-3 h-3" />
                            {item.last_time_spent_seconds}s
                          </span>
                        ) : null}
                        {waitingTag ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 rounded-full">
                            <Sparkles className="w-3 h-3" /> Chờ gắn nhãn
                          </span>
                        ) : null}
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold tabular-nums">
                          Đúng liên tiếp: {item.consecutive_correct_count}/2
                        </span>

                        {isJustAssigned ? (
                          <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full font-extrabold bg-indigo-600 text-white animate-pulse">
                            ✨ Vừa giao
                          </span>
                        ) : null}
                        <span
                          title={itemIv.detailLabel ?? undefined}
                          className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${
                            itemIv.status === 'mastered' || itemIv.filterBucket === 'completed'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : itemIv.isOverdue
                                ? 'bg-rose-50 text-rose-800 border-rose-300'
                                : itemIv.status === 'assigned'
                                  ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {itemIv.badgeLabel}
                        </span>
                      </div>

                    {itemIv.taskTitle && itemIv.status === 'assigned' ? (
                      <div
                        className={`w-full order-last rounded-xl px-3 py-2 text-[11.5px] flex flex-wrap items-center justify-between gap-2 border ${
                          itemIv.isOverdue
                            ? 'bg-rose-50/70 border-rose-200 text-rose-900'
                            : itemIv.filterBucket === 'completed'
                              ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                              : 'bg-indigo-50/60 border-indigo-200 text-indigo-900'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                          <span className="font-bold truncate">Phiếu: {itemIv.taskTitle}</span>
                          <span className="text-[11px] opacity-80 tabular-nums">
                            {itemIv.assignedAt ? `Giao ${formatShortMetaDate(itemIv.assignedAt)}` : ''}
                            {itemIv.dueAt ? ` · Hạn ${formatShortMetaDate(itemIv.dueAt)}` : ''}
                            {itemIv.completedAt ? ` · Nộp ${formatShortMetaDate(itemIv.completedAt)}` : ''}
                            {itemIv.workflowStatus === 'completed' &&
                            itemIv.scoreCorrect !== null &&
                            itemIv.scoreCorrect !== undefined &&
                            itemIv.scoreTotal
                              ? ` · Điểm ${itemIv.scoreCorrect}/${itemIv.scoreTotal}`
                              : ''}
                          </span>
                        </div>
                        {itemIv.taskId ? (
                          <button
                            type="button"
                            onClick={() => {
                              setRedoStripOpen(true);
                              setActiveRedoTaskFilterId((cur) =>
                                cur === itemIv.taskId ? null : (itemIv.taskId ?? null)
                              );
                            }}
                            className="shrink-0 text-[11px] font-bold underline hover:opacity-80"
                          >
                            {activeRedoTaskFilterId === itemIv.taskId ? 'Bỏ lọc phiếu' : 'Lọc phiếu này'}
                          </button>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2">
                        {(() => {
                          const { taught, taughtAt } = getErrorTaughtState(item, taughtMap);
                          const formattedAt = formatTaughtAtVi(taughtAt);
                          return (
                            <button
                              type="button"
                              onClick={() => void handleToggleTaught(item)}
                              title={
                                taught
                                  ? formattedAt
                                    ? `Đã giảng cho HS lúc ${formattedAt} · Bấm để chuyển lại Chưa giảng`
                                    : 'Đã giảng cho HS · Bấm để chuyển lại Chưa giảng'
                                  : 'Bấm để đánh dấu đã giải thích câu này cho học sinh trong buổi học'
                              }
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold transition-colors ${
                                taught
                                  ? 'bg-[#EBFBF5] text-[#0D6E50] border border-[#119C72]/45 hover:bg-[#DCF7EC]'
                                  : 'border border-dashed border-amber-300 bg-amber-50/60 text-amber-800 hover:bg-amber-100/70'
                              }`}
                            >
                              {taught ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#119C72]" />
                              ) : (
                                <Circle className="w-3 h-3" />
                              )}
                              <span>{taught ? 'Đã giảng cho HS' : 'Chưa giảng cho HS'}</span>
                            </button>
                          );
                        })()}

                        {(() => {
                          const prog = formatErrorMasteryProgress(
                            item.consecutive_correct_count,
                            item.mastery_threshold ?? masteryThreshold
                          );
                          return (
                            <span
                              title={`Học sinh cần làm đúng ${prog.threshold} lần liên tiếp để tự động xoá lỗi`}
                              className={`text-[11px] font-bold px-2.5 py-1 rounded-full border tabular-nums ${
                                item.status === 'mastered' || prog.isMastered
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-slate-50 text-slate-700 border-slate-200'
                              }`}
                            >
                              {prog.label}
                            </span>
                          );
                        })()}

                        <select
                          value={item.status}
                          onChange={(e) =>
                            void onUpdateErrorItem(item.id, {
                              status: e.target.value as ErrorStatus,
                            })
                          }
                          title={`Trạng thái 3 tầng của học sinh (Tầng 1: Resolved câu cũ · Tầng 2: Mastered trên câu mới · Tầng 3: Relapsed)`}
                          className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${st.cls}`}
                        >
                          <option value="new">Mới sai</option>
                          <option value="reviewing">Đang ôn tập</option>
                          <option value="resolved">Đã xử lý câu cũ (Resolved)</option>
                          <option value="relapsed">Tái phát cần vá (Relapsed)</option>
                          <option value="mastered">Đã làm chủ (Mastered)</option>
                        </select>

                        {(() => {
                          const lockState = getSpacingLockState(item);
                          if (!lockState.locked) return null;
                          return (
                            <button
                              type="button"
                              disabled={unlockBusyId === item.id}
                              onClick={() => void handleUnlockEarly(item)}
                              title={`Đang khóa giãn cách 24h (${lockState.countdownLabel}). Bấm để mở khóa cho HS làm lại ngay trên lớp.`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200 disabled:opacity-50"
                            >
                              <Unlock className="w-3 h-3" />
                              <span>
                                {unlockBusyId === item.id
                                  ? 'Đang mở...'
                                  : `Mở khóa sớm (GV) · ${lockState.countdownLabel}`}
                              </span>
                            </button>
                          );
                        })()}

                        {!isCoSittingMode ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenKeyEditorById((prev) => ({
                                ...prev,
                                [item.id]: !prev[item.id],
                              }));
                            }}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border transition-colors ${
                              openKeyEditorById[item.id]
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                            }`}
                            title="Sửa đáp án chuẩn của câu hỏi này & tự động chấm lại điểm"
                          >
                            <span>🔑 Sửa đáp án đề (đang là: {item.correct_option || '?'})</span>
                          </button>
                        ) : null}

                        {onCreateAssignment ? (
                          <button
                            type="button"
                            onClick={() =>
                              setTwinTarget({
                                part: item.part,
                                skillTag:
                                  item.primary_tag ??
                                  item.error_tags?.find((t) => !t.startsWith('beh_')) ??
                                  null,
                                items: [item],
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-violet-50 text-violet-800 border border-violet-200 hover:bg-violet-100 transition-colors"
                            title="Tạo 2–3 Câu hỏi Song sinh MỚI 100% cùng bẫy & skill_tag để kiểm chứng Tầng 3"
                          >
                            <Dna className="w-3.5 h-3.5" />
                            <span>Câu hỏi Song sinh (Tầng 3)</span>
                          </button>
                        ) : null}

                        <span className="h-4 w-px bg-slate-200 mx-0.5" aria-hidden="true" />

                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-slate-500 hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 rounded-lg transition-colors"
                          title={`Gỡ khỏi danh sách câu yếu của ${activeStudent.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Gỡ</span>
                        </button>
                      </div>
                    </div>

                    {(() => {
                      const linkedQ = resolveLinkedQuestion(item);
                      return (
                        <GradingQuestionOptionsPanel
                          part={item.part}
                          questionFormat={linkedQ?.question_format}
                          acceptedAnswers={linkedQ?.accepted_answers ?? null}
                          questionText={item.question_text}
                          options={item.options}
                          correctOption={item.correct_option}
                          selectedOption={
                            item.last_selected_option ?? item.selected_option
                          }
                          isCorrect={false}
                          audioUrl={resolvedAudioUrl}
                          audioScript={rawScript}
                          resolvedScript={resolved.script}
                          passageText={item.passage_text}
                          explanation={item.explanation}
                          evidenceSentence={item.evidence_sentence}
                          diagnosticEvidence={effectiveDiagnosticEvidence}
                          primaryTag={effectiveItem.primary_tag}
                          autoTagReason={effectiveItem.auto_tag_reason}
                          showDiagnosisCallout={item.part <= 4}
                          canEditScript={item.part <= 4}
                          questionNumber={itemCanonical?.qKey ?? null}
                          isCoSittingMode={isCoSittingMode}
                          paraphraseSource="error_bank"
                          questionId={item.question_id ?? null}
                          errorItemId={item.id}
                          canonicalCode={
                            itemCanonical?.fullCode ?? itemCanonical?.testCode ?? null
                          }
                          onSaveAnswerLoopRange={(range) =>
                            handleSaveAnswerLoopRange(item, range)
                          }
                          onSaveQuickScript={(nextScript) =>
                            handleSaveErrorQuickScript(item, nextScript)
                          }
                          onBulkSyncDetectedScripts={
                            item.part <= 4 ? handleBulkSyncDetectedScripts : undefined
                          }
                          externalKeyPickerOpen={Boolean(openKeyEditorById[item.id])}
                          onExternalKeyPickerOpenChange={(open) =>
                            setOpenKeyEditorById((prev) => ({
                              ...prev,
                              [item.id]: open,
                            }))
                          }
                          showBottomKeyButton={false}
                          onChangeCorrectOption={(newOpt) =>
                            handleChangeErrorCorrectOption(item, newOpt)
                          }
                          onChangeAcceptedAnswers={(rawAcc) =>
                            handleChangeErrorCorrectOption(item, rawAcc, {
                              isTextEntry: true,
                              acceptedAnswersInput: rawAcc,
                            })
                          }
                          canEditAudioUrl={item.part <= 4}
                          onSaveQuickAudioUrl={async (nextUrl) => {
                            const clean = nextUrl.trim();
                            setAudioUrlOverrides((prev) => ({ ...prev, [item.id]: clean }));
                            await dataService.updateQuestionAudioUrl(
                              item.question_id ?? null,
                              clean || null,
                              item.id
                            );
                            onNotify?.('Đã lưu link MP3 gốc cho câu này!');
                          }}
                        />
                      );
                    })()}

                    <div className="pt-1">
                      <ErrorTagBadgesAndActions
                        item={effectiveItem}
                        resolvedScript={resolved.script}
                        telemetry={{
                          isLuckyGuess: effectiveItem.last_is_lucky_guess,
                          isUnanswered: !effectiveItem.selected_option,
                          timeSpentSeconds:
                            effectiveItem.part >= 5
                              ? effectiveItem.last_time_spent_seconds ?? 0
                              : 0,
                        }}
                        onVerify={handleVerifyItem}
                        onSaveTags={handleSaveItemTags}
                      />
                    </div>

                    {item.teacher_note ? (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                        <b>Ghi chú GV:</b> {item.teacher_note}
                      </p>
                    ) : null}
                  </div>
                );
              })
            )}
          </HighlightVocabContainer>
          ) : null}

          {individualSubView === 'questions' && totalErrorPages > 1 ? (
            <div className="flex justify-center pt-2">
              <LucianPagination
                currentPage={safeErrorPage}
                totalPages={totalErrorPages}
                onPageChange={setErrorPage}
              />
            </div>
          ) : null}
        </>
      ) : (
        /* Mode B: Class Common Traps (Điểm nóng Câu sai theo Lớp) */
        <div className="space-y-4">
          <div className="bg-[var(--ux-surface)] border border-[var(--ux-line)] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-slate-900 inline-flex items-center gap-2">
                  <Flame className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Điểm nóng theo lớp</span>
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Gom các câu mà nhiều học viên cùng sai, cho biết các bạn đã chọn đáp án nào để
                  chữa chung đúng chỗ. Hiện có{' '}
                  <b className="tabular-nums">{classHotspots.length}</b> câu từ{' '}
                  <b className="tabular-nums">{scopedStudents.length}</b> học viên,{' '}
                  <b className="tabular-nums text-rose-700">{multiStudentHotspotsCount}</b> câu có từ 2
                  bạn cùng sai.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hotspotMultiOnly}
                  onChange={(e) => setHotspotMultiOnly(e.target.checked)}
                  className="rounded border-slate-300 text-[var(--ux-accent)]"
                />
                <span>Chỉ hiện câu từ 2 bạn trở lên cùng sai</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm câu điểm nóng..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Lọc theo Part">
                <button
                  type="button"
                  onClick={() => setPartFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                    partFilter === 'all'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  Tất cả Part
                </button>
                {([1, 2, 3, 4, 5, 6, 7] as ToeicPart[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPartFilter(p)}
                    className={`px-2 py-1 rounded-lg text-xs font-bold border ${
                      partFilter === p
                        ? 'bg-[var(--ux-accent)] text-white border-[var(--ux-accent)]'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    P{p}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {visibleClassHotspots.length === 0 ? (
            <div className="bg-white border border-[var(--ux-line)] rounded-2xl p-10 text-center text-sm text-slate-500 space-y-2">
              <p className="font-semibold text-slate-700">
                {classHotspots.length === 0
                  ? 'Chưa ghi nhận điểm nóng câu sai chung nào trong lớp / hệ học đang chọn.'
                  : 'Không có câu nào có từ 2 bạn trở lên cùng sai.'}
              </p>
              {hotspotMultiOnly && classHotspots.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setHotspotMultiOnly(false)}
                  className="text-xs font-bold text-[var(--ux-accent)] hover:underline"
                >
                  Hiện cả các câu mới 1 bạn sai ({classHotspots.length})
                </button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3.5">
              {visibleClassHotspots.map((hotspot, hIdx) => {
                const crossHotspotMedia =
                  hotspot.part <= 4
                    ? resolveQuestionRealAudioAndScript(
                        {
                          id: hotspot.items[0]?.id,
                          question_id: hotspot.questionId,
                          part: hotspot.part,
                          source_label: hotspot.sourceLabel,
                          question_text: hotspot.questionText,
                          audio_url: hotspot.audioUrl,
                          audio_script: hotspot.audioScript,
                        },
                        workspaceQuestionLookup,
                        githubAssets
                      )
                    : null;
                const repHotspotItem = hotspot.items[0];
                const resolvedTier4HotspotAudio =
                  hotspot.part <= 4
                    ? resolveQuestionAudioUrl(
                        {
                          id: repHotspotItem?.id,
                          question_id: hotspot.questionId,
                          assignment_id: repHotspotItem?.assignment_id,
                          group_id: repHotspotItem?.group_id,
                          part: hotspot.part,
                          source_label: hotspot.sourceLabel,
                          question_text: hotspot.questionText,
                          audio_url: crossHotspotMedia?.audioUrl ?? hotspot.audioUrl,
                          audio_script: hotspot.audioScript,
                        },
                        assignments,
                        {
                          allQuestions: questions,
                          workspaceLookup: workspaceQuestionLookup,
                          githubAssets,
                        }
                      )
                    : null;
                const hotspotAudioUrl =
                  resolvedTier4HotspotAudio ??
                  crossHotspotMedia?.audioUrl ??
                  hotspot.audioUrl ??
                  null;
                const hotspotRawScript =
                  hotspot.audioScript?.trim() ||
                  crossHotspotMedia?.inheritedScript ||
                  null;
                const resolved =
                  hotspot.part <= 4
                    ? resolveListeningScript({
                        part: hotspot.part,
                        question_text: hotspot.questionText,
                        passage_text: hotspot.passageText,
                        audio_script: hotspotRawScript,
                        audio_url: hotspotAudioUrl,
                        explanation: hotspot.explanation,
                        options: hotspot.options,
                      })
                    : { script: '', source: 'none' as const };

                return (
                  <ClassHotspotCard
                    key={hotspot.key}
                    rank={hIdx + 1}
                    hotspot={hotspot}
                    picks={hotspot.uniqueStudents.map((u) => ({
                      student: u.student,
                      info: u.pickInfo,
                      wrongCount: u.wrongCount,
                    }))}
                    classSize={scopedStudents.length}
                    expanded={Boolean(openDetailById[hotspot.key])}
                    keyEditorOpen={Boolean(openKeyEditorById[hotspot.key])}
                    onToggleExpanded={() =>
                      setOpenDetailById((prev) => {
                        const nextOpen = !(prev[hotspot.key] || openKeyEditorById[hotspot.key]);
                        if (!nextOpen) {
                          setOpenKeyEditorById((k) => ({ ...k, [hotspot.key]: false }));
                        }
                        return { ...prev, [hotspot.key]: nextOpen };
                      })
                    }
                    onToggleKeyEditor={() =>
                      setOpenKeyEditorById((prev) => ({
                        ...prev,
                        [hotspot.key]: !prev[hotspot.key],
                      }))
                    }
                    onProject={() => {
                      setProjectionShowAnswer(false);
                      setProjectionHotspot(hotspot);
                    }}
                    onBuildDrill={() => handleBuildHotspotDrill(hotspot)}
                  >
                    {(() => {
                      const repItem = hotspot.items[0];
                      const linkedHotspotQ = repItem ? resolveLinkedQuestion(repItem) : undefined;
                      const hotspotCanonical = extractCanonicalQuestionCode(
                        hotspot.sourceLabel,
                        hotspot.questionText,
                        hotspotAudioUrl
                      );
                      return (
                        <GradingQuestionOptionsPanel
                          part={hotspot.part}
                          questionFormat={linkedHotspotQ?.question_format}
                          acceptedAnswers={linkedHotspotQ?.accepted_answers ?? null}
                          questionText={hotspot.questionText}
                          options={hotspot.options}
                          correctOption={hotspot.correctOption}
                          selectedOption={hotspot.topWrongOption}
                          isCorrect={false}
                          audioUrl={hotspotAudioUrl}
                          audioScript={hotspotRawScript}
                          resolvedScript={resolved.script}
                          passageText={hotspot.passageText}
                          explanation={hotspot.explanation}
                          evidenceSentence={hotspot.evidenceSentence}
                          showDiagnosisCallout={false}
                          canEditScript={false}
                          isCoSittingMode={isCoSittingMode}
                          paraphraseSource="error_bank"
                          questionId={hotspot.questionId}
                          errorItemId={repItem?.id ?? null}
                          canonicalCode={
                            hotspotCanonical.fullCode ?? hotspotCanonical.testCode ?? null
                          }
                          onSaveAnswerLoopRange={
                            repItem
                              ? (range) => handleSaveAnswerLoopRange(repItem, range)
                              : undefined
                          }
                          externalKeyPickerOpen={Boolean(openKeyEditorById[hotspot.key])}
                          onExternalKeyPickerOpenChange={(open) =>
                            setOpenKeyEditorById((prev) => ({
                              ...prev,
                              [hotspot.key]: open,
                            }))
                          }
                          showBottomKeyButton={false}
                          onChangeCorrectOption={
                            repItem
                              ? (newOpt) =>
                                  handleChangeErrorCorrectOption(repItem, newOpt, {
                                    editorStateKey: hotspot.key,
                                  })
                              : undefined
                          }
                          onChangeAcceptedAnswers={
                            repItem
                              ? (rawAcc) =>
                                  handleChangeErrorCorrectOption(repItem, rawAcc, {
                                    isTextEntry: true,
                                    acceptedAnswersInput: rawAcc,
                                    editorStateKey: hotspot.key,
                                  })
                              : undefined
                          }
                        />
                      );
                    })()}
                  </ClassHotspotCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Anonymous Classroom Projection Modal (Hides ALL student names) */}
      <Modal
        open={Boolean(projectionHotspot)}
        onClose={() => setProjectionHotspot(null)}
        title={`Chiếu chữa chung trên lớp · Part ${projectionHotspot?.part ?? ''}`}
        subtitle={
          projectionHotspot
            ? `${projectionHotspot.sourceLabel} (Chế độ ẩn danh học sinh — chữ lớn dễ trình chiếu)`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {projectionHotspot ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-800 border border-rose-200">
                <Flame className="w-3.5 h-3.5" />
                <span>
                  Câu hỏi cần thảo luận ({projectionHotspot.uniqueStudents.length} bạn mắc bẫy
                  {projectionHotspot.topWrongOption
                    ? ` · nhiều nhất chọn (${projectionHotspot.topWrongOption})`
                    : ''}
                  )
                </span>
              </span>

              <button
                type="button"
                onClick={() => setProjectionShowAnswer((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                  projectionShowAnswer
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {projectionShowAnswer ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Ẩn đáp án</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <span>Hiện đáp án &amp; Giải thích</span>
                  </>
                )}
              </button>
            </div>

            {projectionHotspot.passageText ? (
              <div className="rounded-xl bg-[var(--ux-page)] border border-[var(--ux-line)] p-4 text-base leading-relaxed text-slate-800 whitespace-pre-line max-h-60 overflow-y-auto clean-scroll">
                <div className="text-xs font-extrabold uppercase text-[var(--ux-accent)] mb-1 flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Ngữ cảnh / Đoạn văn</span>
                </div>
                {projectionHotspot.passageText}
              </div>
            ) : null}

            {(() => {
              const p2 =
                projectionHotspot.part === 2
                  ? parsePart2Script(
                      resolveListeningScript({
                        part: projectionHotspot.part,
                        question_text: projectionHotspot.questionText,
                        passage_text: projectionHotspot.passageText,
                        audio_script: projectionHotspot.audioScript,
                        audio_url: projectionHotspot.audioUrl,
                        explanation: projectionHotspot.explanation,
                        options: projectionHotspot.options,
                      }).script
                    )
                  : null;
              const stemText =
                projectionHotspot.part === 2 && p2?.promptText
                  ? p2.promptText
                  : !isPlaceholderListeningQuestionText(
                        projectionHotspot.questionText
                      )
                    ? projectionHotspot.questionText
                    : 'Nghe và chọn phương án chính xác nhất:';

              const projRep = projectionHotspot.items[0];
              const projResolvedAudioUrl =
                projectionHotspot.part <= 4
                  ? resolveQuestionAudioUrl(
                      {
                        id: projRep?.id,
                        question_id: projectionHotspot.questionId,
                        assignment_id: projRep?.assignment_id,
                        group_id: projRep?.group_id,
                        part: projectionHotspot.part,
                        source_label: projectionHotspot.sourceLabel,
                        question_text: projectionHotspot.questionText,
                        audio_url: projectionHotspot.audioUrl,
                        audio_script: projectionHotspot.audioScript,
                      },
                      assignments,
                      {
                        allQuestions: questions,
                        workspaceLookup: workspaceQuestionLookup,
                        githubAssets,
                      }
                    )
                  : null;
              const projCanonical = extractCanonicalQuestionCode(
                projectionHotspot.sourceLabel,
                projectionHotspot.questionText,
                projResolvedAudioUrl
              );

              return (
                <>
                  {projectionHotspot.part <= 4 && projResolvedAudioUrl ? (
                    <SmartAnswerLoopAudioPlayer
                      src={projResolvedAudioUrl}
                      part={projectionHotspot.part}
                      audioScript={projectionHotspot.audioScript}
                      options={projectionHotspot.options}
                      correctOption={projectionHotspot.correctOption}
                      selectedOption={projectionHotspot.topWrongOption}
                      explanation={projectionHotspot.explanation}
                      evidenceSentence={projectionHotspot.evidenceSentence}
                      diagnosticEvidence={projRep?.diagnostic_evidence}
                      questionId={projectionHotspot.questionId}
                      errorItemId={projRep?.id ?? null}
                      canonicalCode={
                        projCanonical.fullCode ?? projCanonical.testCode ?? null
                      }
                      isCoSittingMode={!projectionShowAnswer}
                      label="Trình nghe chữa bài trên lớp (hỗ trợ lặp A–B)"
                      compact
                      onSaveLoopRange={
                        projRep
                          ? (range) => handleSaveAnswerLoopRange(projRep, range)
                          : undefined
                      }
                    />
                  ) : null}
                  <div className="text-lg sm:text-xl font-bold text-slate-900 leading-relaxed">
                    {stemText}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {getChoicesForPart(projectionHotspot.part).map((opt) => {
                      const optText =
                        projectionHotspot.part === 2 && opt !== 'D' && p2?.responses[opt]
                          ? p2.responses[opt]
                          : projectionHotspot.options[opt];
                      const isCor =
                        projectionShowAnswer && opt === projectionHotspot.correctOption;
                      return (
                        <div
                          key={opt}
                          className={`rounded-xl border px-4 py-3 text-base sm:text-lg leading-relaxed ${
                            isCor
                              ? 'bg-[#F2FBF7] border-2 border-[#119C72] text-[#0D6E50] font-bold'
                              : 'bg-white border-slate-200 text-slate-800'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span>
                              <b className="mr-1.5">({opt})</b>
                              {optText || `Phương án ${opt}`}
                            </span>
                            {isCor ? <Check className="w-5 h-5 shrink-0 mt-0.5" /> : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              );
            })()}

            {projectionShowAnswer && projectionHotspot.explanation ? (
              <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4 text-sm sm:text-base leading-relaxed text-emerald-950 whitespace-pre-line">
                <b>Giải thích chuẩn:</b> {projectionHotspot.explanation}
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* Add Manual Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Thêm câu yếu thủ công vào Error Bank"
      >
        <form onSubmit={handleSaveManual} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Học sinh
              </label>
              <select
                value={mStudentId}
                onChange={(e) => setMStudentId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {(sortedScopedStudents.length > 0
                  ? sortedScopedStudents
                  : students
                ).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nguồn đề
              </label>
              <input
                type="text"
                value={mSource}
                onChange={(e) => setMSource(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Part
            </label>
            <div className="grid grid-cols-7 gap-1">
              {([1, 2, 3, 4, 5, 6, 7] as ToeicPart[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setMPart(p)}
                  className={`py-1.5 text-xs font-bold rounded border ${
                    mPart === p
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  P{p}
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={2}
            required
            value={mQuestion}
            onChange={(e) => setMQuestion(e.target.value)}
            placeholder="Nội dung câu hỏi tiếng Anh *"
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />

          <div
            className={`grid gap-2 ${
              mPart === 2 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'
            }`}
          >
            {getChoicesForPart(mPart).map((opt) => (
              <input
                key={opt}
                type="text"
                value={mOptions[opt]}
                onChange={(e) =>
                  setMOptions((p) => ({ ...p, [opt]: e.target.value }))
                }
                placeholder={`Đáp án ${opt}`}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Đáp án đúng
              </label>
              <select
                value={mPart === 2 && mCorrect === 'D' ? 'A' : mCorrect}
                onChange={(e) => setMCorrect(e.target.value as AnswerOption)}
                className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {getChoicesForPart(mPart).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                HS chọn
              </label>
              <select
                value={mPart === 2 && mSelected === 'D' ? 'A' : mSelected}
                onChange={(e) => setMSelected(e.target.value as AnswerOption)}
                className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {getChoicesForPart(mPart).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nhãn lỗi
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_ERROR_TAG_IDS.slice(0, 14).map((t) => {
                const active = mTags.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() =>
                      setMTags((prev) =>
                        prev.includes(t)
                          ? prev.filter((x) => x !== t)
                          : [...prev, t]
                      )
                    }
                    className={`px-2.5 py-1 rounded-full text-xs border ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {getTagLabel(t)}
                  </button>
                );
              })}
            </div>
          </div>

          <input
            type="text"
            value={mNote}
            onChange={(e) => setMNote(e.target.value)}
            placeholder="Ghi chú quy tắc sửa..."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
            >
              Lưu vào Error Bank
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={
          deleteTarget
            ? `Gỡ câu này khỏi Kho câu yếu của ${
                scopedStudentMap.get(deleteTarget.student_id)?.name ??
                activeStudent?.name ??
                'học sinh'
              }?`
            : 'Gỡ khỏi Kho câu yếu?'
        }
        message={
          deleteTarget
            ? `Chỉ bỏ câu này khỏi danh sách bắt buộc ôn lại của ${
                scopedStudentMap.get(deleteTarget.student_id)?.name ??
                activeStudent?.name ??
                'học sinh'
              } (dùng khi em làm sai do bấm nhầm hoặc không cần ôn lại nữa). Câu hỏi gốc trong Kho đề và điểm bài thi cũ vẫn được giữ nguyên 100%.`
            : ''
        }
        confirmLabel="Gỡ khỏi danh sách ôn"
        cancelLabel="Hủy"
        onConfirm={() => {
          if (deleteTarget) void onDeleteErrorItem(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      {onSaveVocabCard ? (
        <QuickAddVocabModal
          open={Boolean(quickVocabDraft)}
          draft={quickVocabDraft}
          students={students}
          defaultStudentId={
            activeStudent?.id ?? sortedScopedStudents[0]?.id ?? students[0]?.id
          }
          existingVocabCards={vocabCards}
          onClose={() => setQuickVocabDraft(null)}
          onSave={onSaveVocabCard}
        />
      ) : null}

      {/* Bulk Script Paste Modal (Match Q1..Q31 by Exam Code & Reanalyze with Engine v2) */}
      <Modal
        open={bulkScriptModalOpen}
        onClose={() => setBulkScriptModalOpen(false)}
        title="Dán Audio Script hàng loạt theo mã đề"
        subtitle="Dán nguyên Transcript của nhiều câu (VD: Q7..Q31 hoặc 7..31) — hệ thống tự ghép đúng câu hỏi Listening bị thiếu Script và chạy lại Engine chẩn đoán mới!"
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Mã đề cần khớp (tùy chọn — VD: 2022-T1, ETS 2022 - Test 1)
              </label>
              <input
                type="text"
                value={bulkScriptExamCode}
                onChange={(e) => setBulkScriptExamCode(e.target.value)}
                placeholder="Để trống để tự khớp theo số câu Q7, Q21... của học sinh đang chọn"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--ux-accent)]"
              />
            </div>
            <div className="text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              Nhận diện được: <b>{bulkMatchPreview.length}</b> đoạn • Khớp sẵn:{' '}
              <b className="text-emerald-700">
                {
                  bulkMatchPreview.filter(
                    (m) => m.matchedErrors.length > 0 || m.matchedQuestions.length > 0
                  ).length
                }
              </b>{' '}
              câu
            </div>
          </div>

          <textarea
            rows={10}
            value={bulkScriptRawText}
            onChange={(e) => setBulkScriptRawText(e.target.value)}
            placeholder={`Ví dụ:\n7. Do you have the images from the graphics department?\n(A) OK, that won't be a problem.\n(B) I went to the photo lab.\n(C) Let me check my folder.\n\n21. Would you like ice cream or cake?\n(A) Yes, two scoops.\n(B) Yes, I liked it.\n(C) Either is fine with me.`}
            className="w-full p-3 text-xs sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--ux-accent)] leading-relaxed"
          />

          {bulkMatchPreview.length > 0 ? (
            <div className="max-h-40 overflow-y-auto clean-scroll rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
              {bulkMatchPreview.map((m, idx) => {
                const hitCount = m.matchedErrors.length + m.matchedQuestions.length;
                return (
                  <div
                    key={`${m.qKey}-${idx}`}
                    className="px-3 py-2 flex items-center justify-between gap-2 bg-white"
                  >
                    <div className="min-w-0 truncate">
                      <b className="text-indigo-800 mr-1.5">Q{m.qKey}</b>
                      <span className="text-slate-600 truncate">
                        {m.script.split('\n')[0]}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full font-bold ${
                        hitCount > 0
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {hitCount > 0
                        ? `Khớp ${m.matchedErrors.length} lỗi / ${m.matchedQuestions.length} câu`
                        : 'Chưa thấy câu khớp'}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={savingBulkScripts}
              onClick={() => setBulkScriptModalOpen(false)}
              className="px-4 py-2 rounded-lg text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={savingBulkScripts || bulkMatchPreview.length === 0}
              onClick={() => void handleSaveBulkScripts()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-white bg-[var(--ux-accent)] hover:opacity-95 disabled:opacity-45"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {savingBulkScripts
                  ? 'Đang ghép Script & Chẩn đoán...'
                  : 'Lưu Script hàng loạt & Chẩn đoán Engine mới'}
              </span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Full-Text Error Bank Report Export Modal (Markdown / Zalo / Print A4 / CSV) */}
      {reportModalOpen ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Báo cáo Kho Câu Yếu..." />}>
          <ErrorBankReportModal
            open={reportModalOpen}
            onClose={() => setReportModalOpen(false)}
            items={
              viewMode === 'individual'
                ? selectedIdList.length > 0
                  ? activeStudentErrors.filter((e) => selectedIdList.includes(e.id))
                  : filtered
                : classHotspots.map((h) => h.items[0]).filter(Boolean)
            }
            workspaceQuestions={questions}
            scriptOverrides={scriptOverrides}
            meta={{
              title:
                viewMode === 'individual' && activeStudent
                  ? `Báo cáo Câu yếu · ${activeStudent.name}`
                  : 'Báo cáo Điểm nóng Câu sai theo Lớp',
              studentName:
                viewMode === 'individual'
                  ? activeStudent?.name
                  : `Tổng hợp Lớp (${scopedStudents.length} học viên)`,
              classLabel:
                selectedClassId !== 'all'
                  ? classes.find((c) => c.id === selectedClassId)?.name
                  : undefined,
              filterSummary: [
                partFilter !== 'all' ? `Part ${partFilter}` : 'Tất cả các Part',
                statusFilter !== 'all' ? `Trạng thái: ${statusFilter}` : null,
                selectedIdList.length > 0
                  ? `Chọn thủ công ${selectedIdList.length} câu`
                  : null,
              ]
                .filter(Boolean)
                .join(' • '),
              generatedAtLabel: new Date().toLocaleDateString('vi-VN'),
            }}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      {diagnosticReportOpen ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Báo cáo Chẩn đoán 5 Lớp..." />}>
          <StudentDiagnosticReportModal
            studentTagAttempts={studentTagAttempts}
            open={diagnosticReportOpen}
            onClose={() => setDiagnosticReportOpen(false)}
            student={activeStudent}
            allStudents={students}
            errorBank={errorBank}
            assignments={assignments}
            questions={questions}
            submissions={submissions}
            submissionAnswers={submissionAnswers}
            listeningRedos={listeningRedos}
            errorRedos={effectiveErrorRedos}
            readingBooks={readingBooks}
            readingSections={readingSections}
            readingSubmissions={readingSubmissions}
            vocabCards={vocabCards}
            classes={classes}
            classMembers={classMembers}
            selectedErrorIds={selectedIdList.length > 0 ? selectedIdList : undefined}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      {activeStudent && listeningRedoModalOpen ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Giao bài Nghe yếu..." />}>
          <AssignListeningRedoModal
            open={listeningRedoModalOpen}
            onClose={() => {
              setListeningRedoModalOpen(false);
              setListeningRedoSeedIds(null);
              setInterventionsMap(readErrorInterventions());
              onRefreshModules?.();
            }}
            student={activeStudent}
            defaultTitle={`Làm lại Câu Nghe yếu · ${activeStudent.name}`}
            track={
              selectedTrack !== 'all' && selectedTrack !== 'speed_reading'
                ? selectedTrack
                : 'toeic'
            }
            candidates={listeningRedoCandidatesForActiveStudent}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      {activeStudent && onCreateAssignment && readingRedoModalOpen ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Giao bài Đọc yếu..." />}>
          <AssignReadingRedoModal
            open={readingRedoModalOpen}
            onClose={() => setReadingRedoModalOpen(false)}
            student={activeStudent}
            items={readingRedoSeedItems}
            allQuestions={questions}
            onCreateAssignment={onCreateAssignment}
            onAssigned={() => {
              setInterventionsMap(readErrorInterventions());
              onRefreshModules?.();
            }}
            onNotify={(m, t) => onNotify?.(m, t)}
          />
        </Suspense>
      ) : null}

      {activeStudent && boosterTarget && onCreateAssignment ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Booster..." />}>
          <TargetedBoosterModal
            open={Boolean(boosterTarget)}
            onClose={() => setBoosterTarget(null)}
            teacherId={teacherId}
            student={activeStudent}
            targetPart={boosterTarget.part}
            targetTag={boosterTarget.tag}
            sourceErrors={boosterTarget.items}
            allQuestions={questions}
            allAssignments={assignments}
            studentSubmissions={submissions}
            studentSubmissionAnswers={submissionAnswers}
            studentErrorBank={activeStudentErrors}
            structureClinics={structureClinics}
            vocabCards={vocabCards}
            onCreateAssignment={onCreateAssignment}
            onSaveVocabCard={onSaveVocabCard}
            onOpenStructureClinicBuilder={onOpenStructureClinicBuilder}
            onRefreshModules={onRefreshModules}
            onAssigned={() => {
              setInterventionsMap(readErrorInterventions());
              onRefreshModules?.();
            }}
            onNotify={(m, t) => onNotify?.(m, t)}
          />
        </Suspense>
      ) : null}

      {activeStudent && targetedRedoItems && targetedRedoItems.length > 0 ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Giao làm lại câu sai..." />}>
          <AssignTargetedRedoModal
            open={true}
            onClose={() => setTargetedRedoItems(null)}
            teacherId={teacherId}
            student={activeStudent}
            selectedErrors={targetedRedoItems}
            allAssignments={assignments}
            allQuestions={questions}
            existingErrorRedos={effectiveErrorRedos}
            track={resolveActiveTrackForDrill(targetedRedoItems)}
            onAssigned={(created) => {
              const assignedItemIds = created.items
                .map((it) => it.error_bank_id)
                .filter(Boolean);
              setFetchedErrorRedos((prev) => [
                created,
                ...prev.filter((r) => r.id !== created.id),
              ]);
              setInterventionsMap(readErrorInterventions());
              setSelectedIds({});
              setTargetedRedoItems(null);
              flashJustAssigned(assignedItemIds);
              onRefreshModules?.();
            }}
            onNotify={(m, t) => onNotify?.(m, t)}
          />
        </Suspense>
      ) : null}

      {activeStudent && liveAgendaOpen ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang soạn Giáo án Ca dạy 1:1..." />}>
          <LiveErrorTeachingModal
            open={liveAgendaOpen}
            onClose={() => setLiveAgendaOpen(false)}
            student={activeStudent}
            errorBank={activeStudentErrors}
            questions={questions}
            assignments={assignments}
            submissions={submissions}
            submissionAnswers={submissionAnswers}
            interventionsMap={interventionsMap}
            taughtMap={taughtMap}
            githubAssets={githubAssets}
            initialPreset={liveAgendaPreset}
            onToggleTaught={handleToggleTaught}
            onSaveLoopRange={handleSaveAnswerLoopRange}
            onInterventionRecorded={() => {
              setInterventionsMap(readErrorInterventions());
              onRefreshModules?.();
            }}
            onOpenTwinGenerator={
              onCreateAssignment
                ? (target) => setTwinTarget(target)
                : undefined
            }
            onNotify={(m, t) => onNotify?.(m, t)}
          />
        </Suspense>
      ) : null}

      {activeStudent && twinTarget && onCreateAssignment ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Trợ lý Câu hỏi Song sinh..." />}>
          <TwinQuestionGeneratorModal
            open={Boolean(twinTarget)}
            onClose={() => setTwinTarget(null)}
            student={activeStudent}
            deadline={twinTarget.deadline}
            targetPart={twinTarget.part}
            targetSkillTag={twinTarget.skillTag}
            sourceErrors={twinTarget.items}
            track={resolveActiveTrackForDrill(twinTarget.items)}
            onCreateAssignment={onCreateAssignment}
            onAssigned={() => {
              setInterventionsMap(readErrorInterventions());
              onRefreshModules?.();
            }}
            onNotify={(m, t) => onNotify?.(m, t)}
          />
        </Suspense>
      ) : null}
      <ConfirmModal
        open={Boolean(revokeRedoTarget)}
        title="Thu hồi phiếu làm lại câu sai?"
        message={
          revokeRedoTarget
            ? `Phiếu "${revokeRedoTarget.title}" (${revokeRedoTarget.itemCount} câu) sẽ bị xóa. Các câu sai bên trong sẽ quay lại trạng thái "Chưa giao" để bạn giao lại khi cần.`
            : ''
        }
        confirmLabel={revokingRedo ? 'Đang thu hồi...' : 'Thu hồi phiếu'}
        onConfirm={async () => {
          if (!revokeRedoTarget) return;
          setRevokingRedo(true);
          try {
            if (revokeRedoTarget.kind === 'listening_redo') {
              await listeningRedoService.deleteTask(revokeRedoTarget.id);
              setDeletedListeningRedoIds((prev) => ({ ...prev, [revokeRedoTarget.id]: true }));
            } else {
              await errorRedoService.deleteTask(revokeRedoTarget.id);
              setDeletedErrorRedoIds((prev) => ({ ...prev, [revokeRedoTarget.id]: true }));
              setFetchedErrorRedos((prev) => prev.filter((r) => r.id !== revokeRedoTarget.id));
            }
            if (activeRedoTaskFilterId === revokeRedoTarget.id) {
              setActiveRedoTaskFilterId(null);
            }
            setRevokeRedoTarget(null);
            onRefreshModules?.();
            onNotify?.('Đã thu hồi phiếu — các câu sai đã quay lại đầu danh sách "Chưa giao".', 'info');
          } catch (err) {
            onNotify?.(
              err instanceof Error ? err.message : 'Không thể thu hồi phiếu làm lại.',
              'error'
            );
          } finally {
            setRevokingRedo(false);
          }
        }}
        onCancel={() => {
          if (!revokingRedo) setRevokeRedoTarget(null);
        }}
      />

    </div>
  );
};

function eConfidence(item: ErrorBankRecord): number {
  return Number(item.auto_confidence ?? 0);
}
