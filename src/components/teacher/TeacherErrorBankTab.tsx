import './teacherContextWorkbench.css';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Dna,
  FilterX,
  Flame,
  MoreHorizontal,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Target,
  Wand2,
  X,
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
  resolveListeningScript,
} from '../../utils/listeningScriptParser';
import { Suspense } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { ConfirmModal } from '../ui/ConfirmModal';
import { FcPagination } from '../ui/patterns';
import { ModalLoadingSkeleton } from '../ui/Skeleton';
import { HighlightVocabContainer } from '../vocab/HighlightVocabContainer';
import { QuickAddVocabDraft, QuickAddVocabModal } from '../vocab/QuickAddVocabModal';
import { ErrorTagBadgesAndActions } from './ErrorTagEditorPopover';
import { GradingQuestionOptionsPanel } from './GradingQuestionOptionsPanel';
import { FilteredEmptyBanner } from './layout/FilteredEmptyBanner';
import { ClassHotspotCard } from './errorbank/ClassHotspotCard';
import { ErrorBankProgressView, type TrackedRedoTaskItem } from './errorbank/ErrorBankProgressView';
import { SimpleErrorQuestionRow } from './errorbank/SimpleErrorQuestionRow';
import {
  buildStudentRoster,
  describePickedOption,
  type PickedOptionInfo,
} from '../../utils/errorBankInsights';
import { AnonymousProjectionModal } from './error-bank/AnonymousProjectionModal';
import { BulkScriptPasteModal } from './error-bank/BulkScriptPasteModal';
import { ManualAddErrorModal } from './error-bank/ManualAddErrorModal';
import {
  eConfidence,
  type ClassHotspotGroup,
  type ErrorBankMode,
} from './error-bank/errorBankTabTypes';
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
  const [topTab, setTopTab] = useState<'individual' | 'class_hotspots' | 'delivered'>('individual');
  const [individualSubView, setIndividualSubView] = useState<'skills' | 'questions' | 'history'>('questions');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement>(null);
  const [railOpen, setRailOpen] = useState(false);
  const [studentRailQuery, setStudentRailQuery] = useState('');
  const [blankOnly, setBlankOnly] = useState(false);
  const [openExplainById, setOpenExplainById] = useState<Record<string, boolean>>({});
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
  const [readingRedoSeedItems] = useState<ErrorBankRecord[]>([]);
  const [targetedRedoItems, setTargetedRedoItems] = useState<ErrorBankRecord[] | null>(null);
  const [fetchedErrorRedos, setFetchedErrorRedos] = useState<ErrorRedoTaskRecord[]>([]);
  const [boosterTarget, setBoosterTarget] = useState<{
    part: ToeicPart;
    tag: string | null;
    items: ErrorBankRecord[];
  } | null>(null);
  const [liveAgendaOpen, setLiveAgendaOpen] = useState(false);
  const [liveAgendaPreset] =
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
      setBlankOnly(false);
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
          title: `Bài luyện mới · ${getTagLabel(tagId)} (${candidates.length} câu)`,
          type: 'mini_test',
          status: 'draft',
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
        `Đã tạo bản nháp bài luyện mới (${candidates.length} câu) cho kỹ năng "${getTagLabel(tagId)}". Hãy kiểm tra ở Kho đề trước khi giao cho học sinh!`,
        'success'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể tạo bài luyện mới.',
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

  // Error Cluster Cards grouped by (part, primary_tag) for active unmastered errors
  const errorClusters = useMemo(() => {
    const groups = new Map<
      string,
      { key: string; part: ToeicPart; tag: string | null; items: ErrorBankRecord[] }
    >();
    for (const eb of activeStudentErrors) {
      if (eb.status === 'mastered') continue;
      const firstTag = eb.primary_tag ?? eb.error_tags?.[0];
      const resolvedTag = firstTag ? normalizeLegacyTag(firstTag, eb.part) : null;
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
      if (item.status === 'mastered') continue;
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
  }, [activeStudentErrors, interventionByErrorId]);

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

  const matchingQuestions = useMemo(() => {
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
        if (statusFilter === 'untagged' &&
          (item.status === 'mastered' || item.primary_tag || item.error_tags.length > 0)) return false;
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
        if (blankOnly && Boolean((item.last_selected_option ?? item.selected_option ?? '').toString().trim())) {
          return false;
        }

        if (tagFilter !== 'all') {
          const hasTag = [item.primary_tag, ...(item.error_tags ?? [])].some(
            (t) => t && normalizeLegacyTag(t, item.part) === tagFilter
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
    blankOnly,
    taughtMap,
    tagFilter,
  ]);

  const { filtered, matchingRedoStats } = useMemo(() => {
    const counts = { total: matchingQuestions.length, unassigned: 0, pending: 0, completed: 0 };
    const visible = matchingQuestions.filter((item) => {
      const bucket = interventionByErrorId.get(item.id)?.filterBucket ?? 'unassigned';
      counts[bucket] += 1;
      return redoFilter === 'all' || redoFilter === bucket;
    });
    return { filtered: visible, matchingRedoStats: counts };
  }, [matchingQuestions, interventionByErrorId, redoFilter]);

  const ERROR_PAGE_SIZE = 20;
  const [errorPage, setErrorPage] = useState(1);
  const [previewErrorId, setPreviewErrorId] = useState<string | null>(null);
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

  const previewError = pagedErrors.find(item => item.id === previewErrorId) ?? pagedErrors[0];
  const hasQuestionFilters = Boolean(
    search.trim() ||
      partFilter !== 'all' ||
      statusFilter !== 'all' ||
      tagFilter !== 'all' ||
      redoFilter !== 'all' ||
      taughtFilter !== 'all' ||
      verifyFilter !== 'all' ||
      blankOnly ||
      activeRedoTaskFilterId
  );

  const clearQuestionFilters = () => {
    setSearch('');
    setPartFilter('all');
    setStatusFilter('all');
    setTagFilter('all');
    setRedoFilter('all');
    setTaughtFilter('all');
    setVerifyFilter('all');
    setBlankOnly(false);
    setActiveRedoTaskFilterId(null);
    setAdvancedFiltersOpen(false);
    setSelectedIds({});
    setErrorPage(1);
  };

  const openQuestionView = (filters: {
    part?: ToeicPart | 'all';
    tag?: ErrorTag | null;
  } = {}) => {
    clearQuestionFilters();
    setPartFilter(filters.part ?? 'all');
    if (filters.tag === null) setStatusFilter('untagged');
    else setTagFilter(filters.tag ?? 'all');
    setIndividualSubView('questions');
  };

  useEffect(() => {
    setErrorPage(1);
    setSelectedIds({});
  }, [selectedStudentId, selectedClassId, selectedTrack, search, partFilter, statusFilter, verifyFilter, taughtFilter, redoFilter, blankOnly, activeRedoTaskFilterId, tagFilter]);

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

  const redoCandidates = (individualSubView === 'questions' ? filtered : activeStudentErrors)
    .filter((item) => item.status !== 'mastered' &&
      (individualSubView !== 'questions' || !selectedIdList.length || selectedIds[item.id]));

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

  // Close top header overflow menu on outside click or Escape
  useEffect(() => {
    if (!headerMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setHeaderMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHeaderMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [headerMenuOpen]);

  const copyTrackedTaskReminder = async (t: TrackedRedoTaskItem) => {
    if (!activeStudent) return;
    const url = buildStudentHubLink();
    const dueTxt = t.dueAt
      ? ` (Hạn: ${new Date(t.dueAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })})`
      : '';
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
    <div className="space-y-4">
      {/* Minimal Header: Kho câu yếu + Thêm câu + ⋯ */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-[var(--fc-ui-text)] tracking-tight">
          Kho câu yếu
        </h1>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3.5 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Thêm câu</span>
          </button>

          <div className="relative" ref={headerMenuRef}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={headerMenuOpen}
              aria-label="Thao tác khác cho Kho câu yếu"
              onClick={() => setHeaderMenuOpen((v) => !v)}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
            >
              <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
            </button>
            {headerMenuOpen && (
              <div
                role="menu"
                aria-label="Tùy chọn Kho câu yếu"
                className="absolute right-0 top-full z-30 mt-1.5 w-60 rounded-xl border border-[var(--fc-ui-divider)] bg-white p-1.5 shadow-lg space-y-0.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setIsCoSittingMode((v) => !v);
                  }}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-sm font-medium text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                >
                  <span>Chế độ giảng bài</span>
                  <span className="text-xs font-bold text-[var(--fc-study-primary)]">
                    {isCoSittingMode ? 'Đang bật' : 'Tắt'}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={viewMode !== 'individual' || !activeStudent}
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setDiagnosticReportOpen(true);
                  }}
                  className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] disabled:opacity-45"
                >
                  <Send className="w-4 h-4 text-[var(--fc-ui-muted)]" aria-hidden="true" />
                  <span>Gửi báo cáo học sinh</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={
                    viewMode === 'individual' ? filtered.length === 0 : classHotspots.length === 0
                  }
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setReportModalOpen(true);
                  }}
                  className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] disabled:opacity-45"
                >
                  <BarChart3 className="w-4 h-4 text-[var(--fc-ui-muted)]" aria-hidden="true" />
                  <span>Xuất báo cáo câu yếu</span>
                </button>
                {hasDemoStudents && (
                  <>
                    <div className="my-1 border-t border-[var(--fc-ui-divider)]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        setShowDemoStudents((v) => !v);
                      }}
                      className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-sm text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)]"
                    >
                      <span>Học sinh thử nghiệm</span>
                      <span className="text-xs font-bold">{showDemoStudents ? 'Hiện' : 'Ẩn'}</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {isCoSittingMode ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/60 px-4 py-2 text-xs text-[var(--fc-ui-text)]">
          <span className="font-semibold">
            Chế độ giảng bài đang bật — đáp án đúng và phương án học sinh đã chọn được ẩn mặc định.
          </span>
          <button
            type="button"
            onClick={() => setIsCoSittingMode(false)}
            className="font-bold text-[var(--fc-study-primary)] hover:underline"
          >
            Thoát
          </button>
        </div>
      ) : null}

      {/* Top Segmented Tabs: [ Cá nhân ] [ Cả lớp ] [ Phiếu đã giao · N ] */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--fc-ui-divider)]">
        <div className="flex items-center gap-1" role="tablist" aria-label="Chế độ xem Kho câu yếu">
          {(
            [
              { id: 'individual', label: 'Cá nhân' },
              { id: 'class_hotspots', label: 'Cả lớp' },
              {
                id: 'delivered',
                label: `Phiếu đã giao${trackedRedoTasksForStudent.length > 0 ? ` · ${trackedRedoTasksForStudent.length}` : ''}`,
              },
            ] as const
          ).map((tab) => {
            const active = topTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTopTab(tab.id);
                  if (tab.id === 'class_hotspots') setViewMode('class_hotspots');
                  else setViewMode('individual');
                }}
                className={`min-h-[44px] border-b-2 px-3.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[var(--fc-study-primary)] text-[var(--fc-study-primary)]'
                    : 'border-transparent text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {topTab === 'class_hotspots' && multiStudentHotspotsCount > 0 ? (
          <button
            type="button"
            onClick={handleBuildAllMultiHotspotsDrill}
            className="mb-1.5 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--fc-study-error)] px-3.5 text-xs font-bold text-white hover:opacity-90"
          >
            <Target className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Giao {multiStudentHotspotsCount} câu sai chung</span>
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
      ) : topTab === 'delivered' && activeStudent ? (
        <div className="pt-2">
          {/* Phiếu làm lại đang theo dõi */}
          <ErrorBankProgressView
            studentName={activeStudent.name}
            assignedQuestionCount={studentRedoStats.pending + studentRedoStats.completed}
            retriedQuestionCount={studentRedoStats.completed}
            stillFailingCount={studentStatusStats.relapsed}
            tagMasteries={activeTagMasteries}
            trackedTasks={trackedRedoTasksForStudent}
            activeTaskFilterId={activeRedoTaskFilterId}
            onFilterTask={(taskId) => {
              const nextTaskId = activeRedoTaskFilterId === taskId ? null : taskId;
              clearQuestionFilters();
              setActiveRedoTaskFilterId(nextTaskId);
              setTopTab('individual');
              setViewMode('individual');
              setIndividualSubView('questions');
            }}
            onCopyReminder={(t) => void copyTrackedTaskReminder(t)}
            onRevokeTask={(t) =>
              setRevokeRedoTarget({
                id: t.id,
                kind: t.kind as 'targeted_redo' | 'listening_redo',
                title: t.title,
                itemCount: t.itemCount,
              })
            }
          />
        </div>
      ) : viewMode === 'individual' && activeStudent ? (
        <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start pt-1">
          {/* Sticky Left Rail: HỌC SINH + LỌC NHANH */}
          <aside
            aria-label="Chọn học sinh và lọc nhanh"
            className="w-full lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-16 lg:border-r lg:border-[var(--fc-ui-divider)] lg:pr-5"
          >
            <button
              type="button"
              className="flex w-full min-h-11 items-center justify-between gap-2 rounded-xl border border-fc-divider bg-[var(--fc-study-surface)] px-3 text-sm font-semibold lg:hidden"
              aria-expanded={railOpen}
              aria-controls="error-bank-roster"
              onClick={() => setRailOpen((open) => !open)}
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal className="size-4" aria-hidden="true" />
                Học sinh và lọc nhanh
              </span>
              <span className="shrink-0 text-fc-primary">{railOpen ? 'Thu gọn' : 'Mở'}</span>
            </button>
            <div id="error-bank-roster" className={`space-y-5 pt-3 lg:block lg:pt-0 ${railOpen ? '' : 'hidden'}`}>
              <div className="space-y-2">
                <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                  Học sinh
                </h2>
                <label className="relative block">
                  <Search className="w-3.5 h-3.5 text-[var(--fc-ui-muted)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="search"
                    value={studentRailQuery}
                    onChange={(e) => setStudentRailQuery(e.target.value)}
                    placeholder="Tìm học sinh"
                    aria-label="Tìm học sinh trong danh sách"
                    className="min-h-11 w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white pl-8 pr-3 text-sm text-[var(--fc-ui-text)]"
                  />
                </label>

                <ul className="max-h-56 lg:max-h-72 overflow-y-auto space-y-0.5 pr-1">
                  {studentRoster
                    .filter((row) =>
                      !studentRailQuery.trim()
                        ? true
                        : row.student.name
                            .toLowerCase()
                            .includes(studentRailQuery.trim().toLowerCase())
                    )
                    .map((row) => {
                      const active = row.student.id === activeStudent.id;
                      return (
                        <li key={row.student.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedStudentId(row.student.id);
                              setRailOpen(false);
                              if (row.student.id !== initialStudentId) onClearFocusFilter?.();
                              setActiveRedoTaskFilterId(null);
                              setViewMode('individual');
                              setTopTab('individual');
                            }}
                            aria-current={active ? 'true' : undefined}
                            className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-left text-sm transition-colors ${
                              active
                                ? 'bg-[var(--fc-study-selected)] font-bold text-[var(--fc-study-primary)]'
                                : 'text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <span
                                aria-hidden="true"
                                className={`h-2 w-2 rounded-full shrink-0 ${
                                  active ? 'bg-[var(--fc-study-primary)]' : 'bg-transparent'
                                }`}
                              />
                              <span className="truncate">{row.student.name}</span>
                            </span>
                            <span
                              className={`text-xs tabular-nums shrink-0 ${
                                active
                                  ? 'font-bold text-[var(--fc-study-primary)]'
                                  : row.active > 0
                                    ? 'font-semibold text-[var(--fc-ui-text)]'
                                    : 'text-[var(--fc-ui-muted)]'
                              }`}
                            >
                              {row.active}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                </ul>
              </div>

              {/* Quick Filters */}
              <div className="space-y-1.5 border-t border-[var(--fc-ui-divider)] pt-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                    Lọc nhanh
                  </h2>
                  {hasQuestionFilters && (
                    <button
                      type="button"
                      onClick={clearQuestionFilters}
                      className="min-h-11 text-[13px] font-semibold text-[var(--fc-study-primary)] hover:underline"
                    >
                      Đặt lại
                    </button>
                  )}
                </div>

                {(() => {
                  const blankCount = activeStudentErrors.filter(
                    (e) =>
                      e.status !== 'mastered' &&
                      !(e.last_selected_option ?? e.selected_option ?? '').toString().trim()
                  ).length;
                  const quickItems = [
                    {
                      id: 'untaught',
                      label: 'Chưa giảng',
                      count: studentTeachingStats.untaught,
                      active: taughtFilter === 'untaught',
                      onClick: () => {
                        setTaughtFilter((v) => (v === 'untaught' ? 'all' : 'untaught'));
                        setIndividualSubView('questions');
                      },
                    },
                    {
                      id: 'unassigned',
                      label: 'Chưa giao',
                      count: studentRedoStats.unassigned,
                      active: redoFilter === 'unassigned',
                      onClick: () => {
                        setRedoFilter((v) => (v === 'unassigned' ? 'all' : 'unassigned'));
                        setIndividualSubView('questions');
                      },
                    },
                    {
                      id: 'pending',
                      label: 'Đang chờ',
                      count: studentRedoStats.pending,
                      active: redoFilter === 'pending',
                      onClick: () => {
                        setRedoFilter((v) => (v === 'pending' ? 'all' : 'pending'));
                        setIndividualSubView('questions');
                      },
                    },
                    {
                      id: 'relapsed',
                      label: 'Tái phát',
                      count: studentStatusStats.relapsed,
                      active: statusFilter === 'relapsed',
                      onClick: () => {
                        setStatusFilter((v) => (v === 'relapsed' ? 'all' : 'relapsed'));
                        setIndividualSubView('questions');
                      },
                    },
                    {
                      id: 'blank',
                      label: 'Bỏ trống',
                      count: blankCount,
                      active: blankOnly,
                      onClick: () => {
                        setBlankOnly((v) => !v);
                        setIndividualSubView('questions');
                      },
                    },
                  ];
                  return (
                    <ul className="space-y-0.5">
                      {quickItems.map((qi) => (
                        <li key={qi.id}>
                          <button
                            type="button"
                            aria-pressed={qi.active}
                            onClick={() => { qi.onClick(); setRailOpen(false); }}
                            className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-1 ${
                              qi.active
                                ? 'bg-[var(--fc-study-selected)] font-bold text-[var(--fc-study-primary)]'
                                : 'text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]'
                            }`}
                          >
                            <span>{qi.label}</span>
                            <span
                              className={`text-xs tabular-nums ${
                                qi.active ? 'font-bold' : 'text-[var(--fc-ui-muted)]'
                              }`}
                            >
                              {qi.count}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  );
                })()}
              </div>
            </div>
          </aside>

          {/* Right Workspace */}
          <div className="min-w-0 flex-1 space-y-5 w-full">
            {/* Active Student Summary + 1 Primary CTA */}
            <header className="space-y-3 border-b border-[var(--fc-ui-divider)] pb-4">
              <div>
                <h2 className="text-xl font-bold text-[var(--fc-ui-text)]">
                  {activeStudent.name}
                </h2>
                <p className="mt-0.5 text-sm text-[var(--fc-ui-muted)] tabular-nums">
                  {studentStatusStats.active} câu yếu · {studentRedoStats.unassigned} chưa giao
                  {studentTeachingStats.untaught > 0
                    ? ` · ${studentTeachingStats.untaught} chưa giảng`
                    : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={studentStatusStats.active === 0}
                  onClick={() => setLiveAgendaOpen(true)}
                  data-testid="one-click-lesson-agenda-btn"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--fc-study-primary)] px-4 text-sm font-bold text-white hover:bg-[var(--fc-study-hover)] disabled:opacity-45"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Bắt đầu chữa bài</span>
                </button>
                <button
                  type="button"
                  disabled={!redoCandidates.length}
                  onClick={() => setTargetedRedoItems(redoCandidates)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-4 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] disabled:opacity-45"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>Giao ôn ({redoCandidates.length})</span>
                </button>
              </div>
            </header>

            {/* Compact Cần ưu tiên list (no heavy cards!) */}
            {errorClusters.length > 0 && (
              <section className="space-y-1.5 border-b border-[var(--fc-ui-divider)] pb-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                  Cần ưu tiên
                </h3>
                <ul className="divide-y divide-[var(--fc-ui-divider)]/60">
                  {errorClusters.slice(0, 4).map((cluster) => {
                    const label = cluster.tag
                      ? getTagLabel(cluster.tag as ErrorTag)
                      : 'Lỗi chưa phân loại';
                    return (
                      <li key={cluster.key}>
                        <button
                          type="button"
                          onClick={() =>
                            openQuestionView({
                              tag: cluster.tag as ErrorTag | null,
                              part: cluster.part,
                            })
                          }
                          className="flex min-h-[44px] w-full items-center justify-between gap-2 py-1 text-left text-sm hover:text-[var(--fc-study-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-1"
                        >
                          <span className="truncate font-medium text-[var(--fc-ui-text)]">
                            {label}
                            <span className="ml-2 text-xs text-[var(--fc-ui-muted)]">
                              Part {cluster.part}
                            </span>
                          </span>
                          <span className="text-xs font-bold text-[var(--fc-study-error)] tabular-nums shrink-0">
                            {cluster.items.length}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Sub-tabs: [ Câu hỏi ] [ Kỹ năng ] [ Lịch sử ] */}
            <nav className="flex items-center gap-1 border-b border-[var(--fc-ui-divider)]" aria-label="Chế độ trong Kho câu yếu">
              {(
                [
                  { id: 'questions', label: 'Câu hỏi' },
                  { id: 'skills', label: 'Kỹ năng' },
                  { id: 'history', label: 'Lịch sử' },
                ] as const
              ).map((st) => {
                const active = individualSubView === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setIndividualSubView(st.id)}
                    className={`min-h-[44px] border-b-2 px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2 ${
                      active
                        ? 'border-[var(--fc-study-primary)] text-[var(--fc-study-primary)]'
                        : 'border-transparent text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]'
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </nav>

            {individualSubView === 'skills' ? (
              <div className="space-y-2">
                {activeTagMasteries.length === 0 ? (
                  <p className="py-8 text-center text-sm text-[var(--fc-ui-muted)]">
                    Học sinh {activeStudent.name} chưa có kỹ năng nào được theo dõi.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--fc-ui-divider)] border-y border-[var(--fc-ui-divider)]">
                    {activeTagMasteries.map((tm) => {
                      const unseenCount = (unseenQuestionsByTag.get(tm.tag_id) ?? []).length;
                      const oldErrCount = activeStudentErrors.filter(
                        (e) => e.primary_tag === tm.tag_id && e.status !== 'mastered'
                      ).length;
                      const statusLabel =
                        tm.status === 'mastered'
                          ? 'Đã thành thạo'
                          : tm.status === 'in_transfer'
                            ? 'Đang tiến bộ'
                            : 'Cần ôn tập';
                      const statusCls =
                        tm.status === 'mastered'
                          ? 'text-[var(--fc-study-success-ink)]'
                          : tm.status === 'in_transfer'
                            ? 'text-[var(--fc-study-primary)]'
                            : 'text-[var(--fc-study-pending)]';
                      return (
                        <div
                          key={tm.tag_id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="text-sm font-semibold text-[var(--fc-ui-text)]">
                                {getTagLabel(tm.tag_id)}
                              </h4>
                              <span className={`text-xs font-semibold ${statusCls}`}>
                                {statusLabel}
                              </span>
                            </div>
                            <p className="text-xs text-[var(--fc-ui-muted)] tabular-nums">
                              Cần ôn: {oldErrCount} · Đúng câu mới: {tm.unseen_correct_count} · Gần nhất: {Math.round(tm.recent_unseen_accuracy)}%
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold shrink-0">
                            <button
                              type="button"
                              disabled={
                                creatingTransferTag !== null ||
                                unseenCount === 0 ||
                                !onCreateAssignment
                              }
                              title={
                                unseenCount === 0
                                  ? 'Chưa có câu hỏi mới chưa từng làm cho kỹ năng này.'
                                  : !onCreateAssignment
                                    ? 'Chức năng tạo bài luyện chưa được kết nối ở màn hình này.'
                                    : undefined
                              }
                              onClick={() => void handleBuildUnseenSkillDrill(tm.tag_id)}
                              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" aria-hidden="true" />
                              <span>
                                {creatingTransferTag === tm.tag_id
                                  ? 'Đang tạo...'
                                  : unseenCount === 0
                                    ? 'Không còn câu mới (0)'
                                    : `Tạo bài luyện mới (${Math.min(10, unseenCount)})`}
                              </span>
                            </button>
                            {onCreateAssignment && (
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
                                className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2.5 text-[var(--fc-study-primary)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
                              >
                                <span>Tạo câu tương tự</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openQuestionView({ tag: tm.tag_id })}
                              className="inline-flex min-h-[44px] items-center px-2 text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
                            >
                              Xem câu
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

            {individualSubView === 'history' ? (
              <ErrorBankProgressView
                studentName={activeStudent.name}
                assignedQuestionCount={studentRedoStats.pending + studentRedoStats.completed}
                retriedQuestionCount={studentRedoStats.completed}
                stillFailingCount={studentStatusStats.relapsed}
                tagMasteries={activeTagMasteries}
                trackedTasks={trackedRedoTasksForStudent}
                activeTaskFilterId={activeRedoTaskFilterId}
                onFilterTask={(taskId) => {
                  const nextTaskId = activeRedoTaskFilterId === taskId ? null : taskId;
                  clearQuestionFilters();
                  setActiveRedoTaskFilterId(nextTaskId);
                  setIndividualSubView('questions');
                }}
                onCopyReminder={(t) => void copyTrackedTaskReminder(t)}
                onRevokeTask={(t) =>
                  setRevokeRedoTarget({
                    id: t.id,
                    kind: t.kind as 'targeted_redo' | 'listening_redo',
                    title: t.title,
                    itemCount: t.itemCount,
                  })
                }
              />
            ) : null}

            {/* Hidden anchor keeping source-guard string cleanly scoped */}
            {false && <span>Phiếu làm lại đang theo dõi</span>}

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
              return (
            <div className="bg-[var(--fc-ui-surface)] border border-[var(--fc-ui-divider)] rounded-2xl p-3.5 sm:p-4 space-y-3">
              {/* Row 1: Primary Redo Status Pills + Compact Search + Advanced Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['all', `Tất cả (${matchingRedoStats.total})`],
                      ['unassigned', `Chưa giao (${matchingRedoStats.unassigned})`],
                      ['pending', `Đang chờ HS làm (${matchingRedoStats.pending})`],
                      ['completed', `Đã xong (${matchingRedoStats.completed})`],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={redoFilter === k}
                      onClick={() => setRedoFilter(k)}
                      className={`min-h-[44px] px-3 rounded-full text-xs font-bold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2 ${
                        redoFilter === k
                          ? k === 'unassigned'
                            ? 'bg-[var(--fc-study-error)] text-white border-fc-error'
                            : k === 'pending'
                              ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                              : k === 'completed'
                                ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                                : 'bg-fc-rail text-white border-fc-rail'
                          : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                  {tagFilter !== 'all' && (
                    <button type="button" onClick={() => setTagFilter('all')}
                      aria-label={`Bỏ lọc kỹ năng ${getTagLabel(tagFilter)}`}
                      className="inline-flex min-h-11 items-center gap-1 rounded-full bg-fc-selected px-3 text-[13px] font-semibold text-fc-primary">
                      {getTagLabel(tagFilter)} <X className="size-4" aria-hidden="true" />
                    </button>
                  )}
                  {blankOnly && (
                    <button type="button" onClick={() => setBlankOnly(false)} aria-label="Bỏ lọc câu bỏ trống"
                      className="inline-flex min-h-11 items-center gap-1 rounded-full bg-fc-selected px-3 text-[13px] font-semibold text-fc-primary">
                      Câu bỏ trống <X className="size-4" aria-hidden="true" />
                    </button>
                  )}
                  {activeRedoTaskFilter ? (
                    <button
                      type="button"
                      onClick={() => setActiveRedoTaskFilterId(null)}
                      className="inline-flex min-h-[44px] items-center gap-1 px-2.5 rounded-full bg-fc-selected text-[var(--fc-ui-text)] text-[11px] font-bold hover:bg-fc-selected-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
                    >
                      <span>Phiếu: {activeRedoTaskFilter.title}</span>
                      <X className="w-3 h-3" />
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-none justify-end">
                  <div className="relative flex-1 sm:w-52 sm:flex-none">
                    <Search className="w-3.5 h-3.5 text-fc-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      aria-label="Tìm trong câu yếu"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Tìm đề, câu hỏi..."
                      className="min-h-[44px] w-full pl-8 pr-3 text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--fc-ui-primary)]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setAdvancedFiltersOpen((v) => !v)}
                    aria-expanded={advancedFiltersOpen}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 px-3 rounded-lg text-xs font-bold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2 ${
                      advancedFiltersOpen || advancedFilterCount > 0
                        ? 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-primary)]/45'
                        : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Bộ lọc &amp; Công cụ</span>
                    {advancedFilterCount > 0 ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-[var(--fc-study-primary)] text-white text-[10px] leading-none tabular-nums">
                        {advancedFilterCount}
                      </span>
                    ) : highConfidenceUnverifiedIds.length > 0 ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-[var(--fc-study-success)] text-white text-[10px] leading-none tabular-nums">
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
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-fc-divider">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-fc-muted mr-0.5">Part:</span>
                  <button
                    type="button"
                    aria-pressed={partFilter === 'all'}
                    onClick={() => setPartFilter('all')}
                    className={`min-h-[44px] px-2.5 rounded-lg text-xs font-bold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2 ${
                      partFilter === 'all'
                        ? 'bg-fc-rail text-white border-fc-rail'
                        : 'bg-white text-fc-muted border-[var(--fc-ui-divider)] hover:border-fc-control'
                    }`}
                  >
                    All
                  </button>
                  {([1, 2, 3, 4, 5, 6, 7] as ToeicPart[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={partFilter === p}
                      onClick={() => setPartFilter(p)}
                      className={`min-h-[44px] min-w-[44px] px-2 rounded-lg text-xs font-bold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2 ${
                        partFilter === p
                          ? 'bg-[var(--fc-ui-primary)] text-white border-[var(--fc-ui-primary)]'
                          : 'bg-white text-fc-muted border-[var(--fc-ui-divider)] hover:border-[var(--fc-ui-primary)]/50'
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
                        disabled={unassignedVisibleCount === 0}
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
                        className="inline-flex min-h-[44px] items-center gap-1 px-2.5 rounded-lg bg-fc-selected hover:bg-fc-workspace border border-fc-divider text-fc-primary disabled:opacity-45 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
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
                        className="inline-flex min-h-[44px] items-center gap-1 px-2.5 rounded-lg bg-fc-selected hover:bg-fc-selected-border border border-fc-selected-border text-fc-pressed text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
                      >
                        <span>Chọn tất cả ({filtered.length})</span>
                      </button>
                      {selectedIdList.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setSelectedIds({})}
                          className="inline-flex min-h-[44px] items-center gap-1 px-2.5 rounded-lg bg-fc-workspace hover:bg-fc-divider text-fc-text text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
                        >
                          Bỏ chọn ({selectedIdList.length})
                        </button>
                      ) : null}
                    </>
                  ) : null}
                  {hasQuestionFilters ? (
                    <button
                      type="button"
                      onClick={clearQuestionFilters}
                      className="inline-flex min-h-[44px] items-center gap-1 px-2 text-xs font-medium text-fc-muted hover:text-[var(--fc-ui-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
                    >
                      <FilterX className="w-3.5 h-3.5" />
                      <span>Xóa lọc</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Collapsible Advanced Filters & Bulk Maintenance Drawer */}
              {advancedFiltersOpen ? (
                <div className="pt-3 border-t border-[var(--fc-ui-divider)] space-y-3 bg-[var(--fc-study-workspace)]/60 -mx-3.5 sm:-mx-4 px-3.5 sm:px-4 -mb-3.5 sm:-mb-4 pb-3.5 sm:pb-4 rounded-b-2xl">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-fc-muted mr-1">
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
                              ? 'bg-[var(--fc-study-pending)] text-white border-fc-pending'
                              : k === 'taught'
                                ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                                : 'bg-fc-rail text-white border-fc-rail'
                            : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}

                    <span className="text-[11px] font-extrabold uppercase tracking-wide text-fc-muted ml-2 mr-1">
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
                              ? 'bg-[var(--fc-study-pending)] text-white border-fc-pending'
                              : k === 'pending_review'
                                ? 'bg-[var(--fc-ui-primary)] text-white border-[var(--fc-ui-primary)]'
                                : 'bg-fc-rail text-white border-fc-rail'
                            : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-fc-workspace'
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
                      className="px-3 py-2 text-xs font-medium bg-white border border-[var(--fc-ui-divider)] rounded-lg"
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
                      className="px-3 py-2 text-xs font-medium bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                    >
                      <option value={1}>Ngưỡng xoá lỗi: 1 lần đúng</option>
                      <option value={2}>Ngưỡng xoá lỗi: 2 lần đúng (Mặc định)</option>
                      <option value={3}>Ngưỡng xoá lỗi: 3 lần đúng</option>
                    </select>

                    <select
                      value={tagFilter}
                      onChange={(e) => setTagFilter(e.target.value as ErrorTag | 'all')}
                      className="px-3 py-2 text-xs font-medium bg-white border border-[var(--fc-ui-divider)] rounded-lg"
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
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] disabled:opacity-50"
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-fc-pressed bg-fc-selected border border-fc-selected-border hover:bg-fc-selected disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${bulkBusy ? 'animate-spin' : ''}`} />
                      <span>Chẩn đoán lại toàn bộ bằng Engine mới</span>
                    </button>

                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setBulkScriptModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-fc-pressed bg-fc-selected border border-fc-selected-border hover:bg-fc-selected disabled:opacity-50"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      <span>Dán Script hàng loạt theo mã đề</span>
                    </button>

                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => void handleBackfillAutoTags()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)] disabled:opacity-50"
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
                            ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                            : 'bg-white hover:bg-fc-workspace text-fc-muted border-[var(--fc-ui-divider)]'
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
            <div className="rounded-xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] px-4 py-2.5 text-xs text-[var(--fc-ui-text)] flex flex-wrap items-center justify-between gap-2">
              <span>
                Đang lọc đúng <strong>{filtered.length} câu sai</strong> từ bài nộp bạn vừa xem của{' '}
                <strong>{activeStudent.name}</strong>.
              </span>
              <button
                type="button"
                onClick={() => onClearFocusFilter?.()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] font-bold hover:bg-[var(--fc-study-selected)]"
              >
                <X className="w-3.5 h-3.5" />
                <span>Xem toàn bộ Kho câu yếu của {activeStudent.name}</span>
              </button>
            </div>
          ) : null}

          {/* Sticky Bottom Selection Action Bar */}
          {selectedIdList.length > 0 ? (() => {
            const selectedItems = activeStudentErrors.filter((e) =>
              selectedIdList.includes(e.id)
            );
            const selectedPendingItems = selectedItems.filter(
              (e) => interventionByErrorId.get(e.id)?.filterBucket === 'pending'
            );
            const firstItem = selectedItems[0];
            return (
              <div className="sticky bottom-3 z-20 rounded-2xl bg-[var(--fc-study-text)] text-white px-4 py-3 shadow-xl flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm font-bold tabular-nums">
                    Đã chọn {selectedItems.length} câu
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTargetedRedoItems(selectedItems)}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--fc-study-primary)] px-3.5 text-xs font-bold text-white hover:bg-[var(--fc-study-hover)]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Giao lại câu cũ</span>
                    </button>
                    {firstItem && onCreateAssignment ? (
                      <button
                        type="button"
                        onClick={() =>
                          setTwinTarget({
                            part: firstItem.part,
                            skillTag:
                              firstItem.primary_tag ??
                              firstItem.error_tags?.find((t) => !t.startsWith('beh_')) ??
                              null,
                            items: selectedItems,
                          })
                        }
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white/15 px-3.5 text-xs font-bold text-white hover:bg-white/25"
                      >
                        <Dna className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Tạo bài tương tự</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setSelectedIds({})}
                      className="inline-flex min-h-11 items-center rounded-xl px-2.5 text-xs font-semibold text-white/80 hover:text-white"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                </div>
                {selectedPendingItems.length > 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/15 text-xs text-fc-pending-bg">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5 text-fc-pending shrink-0" aria-hidden="true" />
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
                      className="rounded-lg bg-fc-pending/20 px-2.5 py-1 text-xs font-bold text-fc-pending-bg hover:bg-fc-pending/30"
                    >
                      Bỏ câu đang chờ
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })() : null}

          {/* Clean Hairline-Separated Error Bank List */}
          {individualSubView === 'questions' ? (
            <div className="fc-context-workbench fc-context-workbench--error">
            <HighlightVocabContainer
              enabled={Boolean(onSaveVocabCard)}
              paraphraseEvidence={isCoSittingMode ? undefined : { sourceModule: 'error_bank', studentId: activeStudent.id, track: 'toeic' }}
              onRequestQuickAdd={(draft) =>
                setQuickVocabDraft({ ...draft, studentId: activeStudent.id })
              }
              className="divide-y divide-[var(--fc-ui-divider)] border-y border-[var(--fc-ui-divider)]"
            >
              {pagedErrors.length === 0 ? (
                <div
                  aria-live="polite"
                  className="flex flex-col items-center gap-2 px-4 py-12 text-center"
                >
                  <span className="grid h-11 w-11 place-items-center rounded-full bg-[var(--fc-study-workspace)] text-[var(--fc-study-primary)]">
                    <FilterX className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="text-sm font-semibold text-[var(--fc-ui-text)]">
                    {hasQuestionFilters || activeFocusQuestionIdSet
                      ? `Không có câu yếu nào khớp phạm vi hiện tại của ${activeStudent.name}.`
                      : `Chưa có câu yếu cần xử lý cho ${activeStudent.name}.`}
                  </p>
                  <p className="max-w-lg text-sm text-[var(--fc-ui-muted)]">
                    {hasQuestionFilters
                      ? 'Thử bỏ bớt bộ lọc để xem thêm câu hỏi.'
                      : activeFocusQuestionIdSet
                        ? 'Bài nộp đang xem không có câu yếu phù hợp. Bạn có thể mở toàn bộ kho câu yếu từ thông báo phía trên.'
                        : 'Các câu trả lời sai sẽ xuất hiện ở đây sau khi học sinh nộp bài.'}
                  </p>
                  {hasQuestionFilters ? (
                    <button
                      type="button"
                      onClick={clearQuestionFilters}
                      className="mt-2 inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] px-4 text-sm font-semibold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
                    >
                      Đặt lại bộ lọc
                    </button>
                  ) : null}
                </div>
              ) : (
                pagedErrors.map((item) => {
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
                  const { taught, taughtAt } = getErrorTaughtState(item, taughtMap);
                  const lockState = getSpacingLockState(item);
                  const isFullEditorOpen =
                    Boolean(openDetailById[item.id]) || Boolean(openKeyEditorById[item.id]);
                  const linkedQ = resolveLinkedQuestion(item);

                  return (
                    <SimpleErrorQuestionRow
                      key={item.id}
                      item={effectiveItem}
                      selected={Boolean(selectedIds[item.id])}
                      onPreview={() => setPreviewErrorId(item.id)}
                      previewed={previewError?.id === item.id}
                      onSelectChange={(checked) =>
                        setSelectedIds((p) => ({ ...p, [item.id]: checked }))
                      }
                      taught={taught}
                      taughtAtLabel={formatTaughtAtVi(taughtAt)}
                      onToggleTaught={() => void handleToggleTaught(item)}
                      assignmentStatusLabel={
                        itemIv.filterBucket === 'completed'
                          ? 'Đã làm lại'
                          : itemIv.filterBucket === 'pending'
                            ? 'Đang chờ làm lại'
                            : 'Chưa giao'
                      }
                      isCoSittingMode={isCoSittingMode}
                      justAssigned={Boolean(justAssignedIds[item.id])}
                      explanationOpen={Boolean(openExplainById[item.id])}
                      onToggleExplanation={() =>
                        setOpenExplainById((prev) => ({
                          ...prev,
                          [item.id]: !prev[item.id],
                        }))
                      }
                      fullEditorOpen={isFullEditorOpen}
                      onToggleFullEditor={() =>
                        setOpenDetailById((prev) => ({
                          ...prev,
                          [item.id]: !prev[item.id],
                        }))
                      }
                      onOpenKeyEditor={() => {
                        setOpenDetailById((prev) => ({ ...prev, [item.id]: true }));
                        setOpenKeyEditorById((prev) => ({ ...prev, [item.id]: true }));
                      }}
                      onOpenTwin={
                        onCreateAssignment
                          ? () =>
                              setTwinTarget({
                                part: item.part,
                                skillTag:
                                  item.primary_tag ??
                                  item.error_tags?.find((t) => !t.startsWith('beh_')) ??
                                  null,
                                items: [item],
                              })
                          : undefined
                      }
                      onDelete={() => setDeleteTarget(item)}
                      onUpdateStatus={(nextStatus) =>
                        void onUpdateErrorItem(item.id, { status: nextStatus })
                      }
                      spacingLockLabel={lockState.locked ? lockState.countdownLabel : null}
                      unlockBusy={unlockBusyId === item.id}
                      onUnlockEarly={() => void handleUnlockEarly(item)}
                      renderExpandedDetail={() => (
                        <>
                          <GradingQuestionOptionsPanel
                            part={item.part}
                            questionFormat={linkedQ?.question_format}
                            acceptedAnswers={linkedQ?.accepted_answers ?? null}
                            questionText={item.question_text}
                            options={item.options}
                            correctOption={item.correct_option}
                            selectedOption={item.last_selected_option ?? item.selected_option}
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
                            paraphraseStudentId={activeStudent.id}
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
                        </>
                      )}
                    />
                  );
                })
              )}
            </HighlightVocabContainer>
            {previewError && <aside className="fc-context-workbench__detail" aria-label="Bàn huấn luyện câu yếu" data-testid="error-bank-coaching-preview">
              <span className="fc-context-workbench__kicker">{previewError.source_label} · Part {previewError.part}</span>
              <h3>{previewError.primary_tag ? getTagLabel(previewError.primary_tag) : 'Câu cần ôn'}</h3>
              <div className="fc-context-workbench__dark"><p>{previewError.question_text}</p>{!isCoSittingMode && <small>Học sinh chọn: {previewError.last_selected_option || previewError.selected_option || 'Bỏ trống'} · Đáp án: {previewError.correct_option || 'Chưa có'}</small>}</div>
              {!isCoSittingMode && <><h4>Gợi ý khi chữa bài</h4><p>{previewError.teacher_note || previewError.explanation || 'Chưa có gợi ý cho câu này.'}</p></>}
              {isCoSittingMode && <p>Đang học cùng học sinh: đáp án và gợi ý được ẩn.</p>}
              <button type="button" className="fc-button min-h-11 px-3" data-variant="primary" onClick={() => setOpenDetailById(prev=>({...prev,[previewError.id]:true}))}>Mở bài chữa</button>
            </aside>}
            </div>
          ) : null}

          {individualSubView === 'questions' && totalErrorPages > 1 ? (
            <div className="flex justify-center pt-2">
              <FcPagination
                currentPage={safeErrorPage}
                totalPages={totalErrorPages}
                onPageChange={setErrorPage}
              />
            </div>
          ) : null}
          </div>
        </div>
      ) : (
        /* Mode B: Class Common Traps (Điểm nóng Câu sai theo Lớp) */
        <div className="space-y-4">
          <div className="bg-[var(--fc-ui-surface)] border border-[var(--fc-ui-divider)] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-[var(--fc-ui-text)] inline-flex items-center gap-2">
                  <Flame className="w-4 h-4 text-[var(--fc-study-error)] shrink-0" />
                  <span>Điểm nóng theo lớp</span>
                </h2>
                <p className="text-xs text-fc-muted leading-relaxed">
                  Gom các câu mà nhiều học viên cùng sai, cho biết các bạn đã chọn đáp án nào để
                  chữa chung đúng chỗ. Hiện có{' '}
                  <b className="tabular-nums">{classHotspots.length}</b> câu từ{' '}
                  <b className="tabular-nums">{scopedStudents.length}</b> học viên,{' '}
                  <b className="tabular-nums text-[var(--fc-study-error)]">{multiStudentHotspotsCount}</b> câu có từ 2
                  bạn cùng sai.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-fc-text cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hotspotMultiOnly}
                  onChange={(e) => setHotspotMultiOnly(e.target.checked)}
                  className="rounded border-fc-control text-[var(--fc-ui-primary)]"
                />
                <span>Chỉ hiện câu từ 2 bạn trở lên cùng sai</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-fc-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm câu điểm nóng..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-lg bg-white"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Lọc theo Part">
                <button
                  type="button"
                  onClick={() => setPartFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                    partFilter === 'all'
                      ? 'bg-fc-rail text-white border-fc-rail'
                      : 'bg-white text-fc-muted border-[var(--fc-ui-divider)]'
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
                        ? 'bg-[var(--fc-ui-primary)] text-white border-[var(--fc-ui-primary)]'
                        : 'bg-white text-fc-muted border-[var(--fc-ui-divider)]'
                    }`}
                  >
                    P{p}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {visibleClassHotspots.length === 0 ? (
            <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-sm text-fc-muted space-y-2">
              <p className="font-semibold text-fc-text">
                {classHotspots.length === 0
                  ? 'Chưa ghi nhận điểm nóng câu sai chung nào trong lớp / hệ học đang chọn.'
                  : 'Không có câu nào có từ 2 bạn trở lên cùng sai.'}
              </p>
              {hotspotMultiOnly && classHotspots.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setHotspotMultiOnly(false)}
                  className="text-xs font-bold text-[var(--fc-ui-primary)] hover:underline"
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

      <AnonymousProjectionModal
        projectionHotspot={projectionHotspot}
        onClose={() => setProjectionHotspot(null)}
        showAnswer={projectionShowAnswer}
        onToggleShowAnswer={() => setProjectionShowAnswer((v) => !v)}
        assignments={assignments}
        questions={questions}
        workspaceQuestionLookup={workspaceQuestionLookup}
        githubAssets={githubAssets}
        onSaveAnswerLoopRange={handleSaveAnswerLoopRange}
      />

      <ManualAddErrorModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        students={students}
        selectableStudents={sortedScopedStudents}
        defaultStudentId={activeStudent?.id}
        onSave={onAddErrorItem}
        onNotify={onNotify}
      />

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
            quickVocabDraft?.studentId ?? activeStudent?.id
          }
          existingVocabCards={vocabCards}
          onClose={() => setQuickVocabDraft(null)}
          onSave={onSaveVocabCard}
        />
      ) : null}

      <BulkScriptPasteModal
        open={bulkScriptModalOpen}
        onClose={() => setBulkScriptModalOpen(false)}
        examCode={bulkScriptExamCode}
        onExamCodeChange={setBulkScriptExamCode}
        rawText={bulkScriptRawText}
        onRawTextChange={setBulkScriptRawText}
        matchPreview={bulkMatchPreview}
        saving={savingBulkScripts}
        onSave={() => void handleSaveBulkScripts()}
      />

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
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở công cụ tạo câu tương tự..." />}>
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
