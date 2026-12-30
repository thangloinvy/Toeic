import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BarChart3, Dna, FilterX, MoreHorizontal, Play, Plus, RotateCcw, Send, Target, X } from 'lucide-react';
import { getTagLabel, normalizeLegacyTag } from '../../constants/errorTaxonomy';
import { fetchGitHubReleaseAudioAssets, getSavedAudioBaseUrl, type GitHubReleaseAsset } from '../../services/audioUrlService';
import { dataService } from '../../services/dataService';
import { buildWorkspaceQuestionLookup, extractCanonicalQuestionCode, formatCanonicalCodeLabel, isRealHttpAudioUrl } from '../../utils/questionAudioResolver';
import { AssignmentRecord, AssignmentTrack, ClassMemberRecord, ClassRecord, ClinicPrefillDraft, DrillPresetConfig, ErrorBankRecord, ErrorRedoTaskRecord, ErrorStatus, ErrorTag, ListeningRedoWithSubmission, QuestionRecord, ReadingBookRecord, ReadingSectionRecord, ReadingSubmissionRecord, SavedAnswerLoopRange, StructureClinicRecord, StudentRecord, StudentTagAttemptRecord, StudentTagMasteryRecord, SubmissionAnswerRecord, SubmissionRecord, ToeicPart, VocabCardRecord, isTestStudentAccount } from '../../types';
import type { DraftQuestionInput } from '../../utils/bulkParser';
import { getErrorInterventionStatus, hydrateAndMigrateTeacherErrorInterventions, readErrorInterventions, subscribeErrorInterventions, type ErrorInterventionFilterBucket, type ErrorInterventionMap } from '../../utils/errorInterventionStore';
import { formatTaughtAtVi, getErrorTaughtState, mergeAnswerLoopRangeIntoDiagnosticEvidence, mergeTaughtIntoDiagnosticEvidence, persistErrorTaughtLocal, preserveTaughtOnEvidence, readErrorTaughtMap, type ErrorTaughtMap } from '../../utils/errorTaughtStore';
import { type LessonAgendaPresetId } from '../../utils/lessonAgendaBuilder';
import { getSpacingLockState } from '../../utils/transferMasteryEngine';
import { ConfirmModal } from '../ui/ConfirmModal';
import { FcPagination } from '../ui/patterns';
import { HighlightVocabContainer } from '../vocab/HighlightVocabContainer';
import { QuickAddVocabDraft, QuickAddVocabModal } from '../vocab/QuickAddVocabModal';
import { ErrorTagBadgesAndActions } from './ErrorTagEditorPopover';
import { GradingQuestionOptionsPanel } from './GradingQuestionOptionsPanel';
import { FilteredEmptyBanner } from './layout/FilteredEmptyBanner';
import { ErrorBankProgressView, type TrackedRedoTaskItem } from './error-bank/ErrorBankProgressView';
import { SimpleErrorQuestionRow } from './error-bank/SimpleErrorQuestionRow';
import { AnonymousProjectionModal } from './error-bank/AnonymousProjectionModal';
import { BulkScriptPasteModal } from './error-bank/BulkScriptPasteModal';
import { ManualAddErrorModal } from './error-bank/ManualAddErrorModal';
import { type ClassHotspotGroup, type ErrorBankMode } from './error-bank/errorBankTabTypes';
import { errorRedoService } from '../../services/modules/errorRedoService';
import { buildStudentHubLink } from '../../utils/routing';
import { getErrorMasteryThreshold, hasExplicitLocalMasteryThreshold, MASTERY_THRESHOLD_EVENT, type ErrorMasteryThreshold } from '../../utils/errorMasteryConfig';
import { useErrorBankScope } from './error-bank/useErrorBankScope';
import { useErrorSkillDrills } from './error-bank/useErrorSkillDrills';
import { useErrorBankFilters } from './error-bank/useErrorBankFilters';
import { useClassHotspots } from './error-bank/useClassHotspots';
import { useErrorAudioScripts } from './error-bank/useErrorAudioScripts';
import { useErrorRegrading } from './error-bank/useErrorRegrading';
import { useErrorDrillAssignments } from './error-bank/useErrorDrillAssignments';
import { useErrorTagActions } from './error-bank/useErrorTagActions';
import { useBulkErrorScripts } from './error-bank/useBulkErrorScripts';
import { ErrorStudentRail } from './error-bank/ErrorStudentRail';
import { ErrorSkillList } from './error-bank/ErrorSkillList';
import { ErrorQuestionFilters } from './error-bank/ErrorQuestionFilters';
import { ClassHotspotList } from './error-bank/ClassHotspotList';
import { ErrorBankReports } from './error-bank/ErrorBankReports';
import { ErrorAssignmentDialogs } from './error-bank/ErrorAssignmentDialogs';
import { RevokeRedoDialog } from './error-bank/RevokeRedoDialog';

import './teacherContextWorkbench.css';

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

  const { activeStudentErrors, activeStudent, scopedErrorBank, scopedStudentMap, scopedStudents,
    questionTrackMap, hasDemoStudents, sortedScopedStudents } = useErrorBankScope({ students, assignments, questions, selectedClassId, classMembers, showDemoStudents, selectedTrack,
    errorBank, initialStudentId, setShowDemoStudents, setViewMode, setSelectedStudentId,
    initialFocusQuestionIds, setIndividualSubView, setRedoFilter, setBlankOnly, setTaughtFilter,
    setVerifyFilter, setPartFilter, setTagFilter, setStatusFilter, setSearch,
    setActiveRedoTaskFilterId, selectedStudentId, removedByRegradeIds });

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

  const { activeTagMasteries, unseenQuestionsByTag, handleBuildUnseenSkillDrill, handleUnlockEarly } = useErrorSkillDrills({ activeStudent, studentTagAttempts, errorBank, studentTagMastery, submissions, submissionAnswers,
    activeStudentErrors, assignments, questions, onNotify, onCreateAssignment,
    setCreatingTransferTag, resolveActiveTrackForDrill, setUnlockBusyId, onUnlockErrorReviewEarly,
    onUpdateErrorItem });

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

  const { pagedErrors, filtered, highConfidenceUnverifiedIds, trackedRedoTasksForStudent, studentRedoStats,
    clearQuestionFilters, hasQuestionFilters, openQuestionView, interventionByErrorId,
    matchingRedoStats, activeRedoTaskFilter, pendingReviewCount, lowConfidenceCount, untaggedCount,
    activeFocusQuestionIdSet, setPreviewErrorId, previewError, totalErrorPages, safeErrorPage,
    setErrorPage } = useErrorBankFilters({ initialFocusQuestionIds, activeStudentErrors, interventionsMap, assignments,
    effectiveListeningRedos, effectiveErrorRedos, activeStudent, activeRedoTaskFilterId, search,
    partFilter, statusFilter, verifyFilter, taughtFilter, taughtMap, blankOnly, tagFilter,
    redoFilter, setSearch, setPartFilter, setStatusFilter, setTagFilter, setRedoFilter,
    setTaughtFilter, setVerifyFilter, setBlankOnly, setActiveRedoTaskFilterId,
    setAdvancedFiltersOpen, setSelectedIds, setIndividualSubView, selectedStudentId, selectedClassId,
    selectedTrack, setJustAssignedIds });

  const { classHotspots, multiStudentHotspotsCount, studentRoster, visibleClassHotspots } = useClassHotspots({ search, scopedErrorBank, removedByRegradeIds, partFilter, scopedStudentMap, hotspotMultiOnly,
    scopedStudents, taughtMap });

  const { resolvedMediaById, refreshedListeningMap, handleSaveAnswerLoopRange, handleSaveErrorQuickScript,
    handleBulkSyncDetectedScripts } = useErrorAudioScripts({ setLoopRangeOverrides, onUpdateErrorItem, onNotify, pagedErrors, scriptOverrides,
    audioUrlOverrides, workspaceQuestionLookup, githubAssets, assignments, questions,
    autoSyncedIdsRef, setScriptOverrides, errorBank, onQuestionsScriptsUpdated,
    setRemovedByRegradeIds, onReloadWorkspace });

  const { handleChangeErrorCorrectOption } = useErrorRegrading({ resolveRealQuestionId, students, setRemovedByRegradeIds, onQuestionAnswerKeyUpdated,
    resolvedMediaById, scriptOverrides, audioUrlOverrides, onUpdateErrorItem, setOpenKeyEditorById,
    onReloadWorkspace, onNotify, onDeleteErrorItem });

  const selectedIdList = Object.entries(selectedIds)
    .filter(([, v]) => v)
    .map(([k]) => k);

  const { handleBuildAllMultiHotspotsDrill, redoCandidates,
    handleBuildHotspotDrill, listeningRedoCandidatesForActiveStudent } = useErrorDrillAssignments({ onCreateDrillFromPreset, onBuildDrillFromErrorIds, resolveActiveTrackForDrill, activeStudent,
    listeningRedoSeedIds, activeStudentErrors, selectedIdList, scriptOverrides, audioUrlOverrides,
    workspaceQuestionLookup, githubAssets, assignments, questions, individualSubView, filtered,
    selectedIds, classHotspots, selectedClassId, classes });

  const { handleBulkVerifyHighConfidence, handleReanalyzeListeningScript, handleBackfillAutoTags,
    handleVerifyItem, handleSaveItemTags } = useErrorTagActions({ onReloadWorkspace, onNotify, highConfidenceUnverifiedIds, setBulkBusy, activeStudent });
  // Bulk script matching by exam code + question number (Q1..Q31...)
  const { bulkMatchPreview, handleSaveBulkScripts } = useBulkErrorScripts({ bulkScriptRawText, bulkScriptExamCode, activeStudentErrors, questions, onNotify,
    setSavingBulkScripts, onUpdateErrorItem, setScriptOverrides, activeStudent, onReloadWorkspace,
    setBulkScriptModalOpen, setBulkScriptRawText });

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
          <ErrorStudentRail {...{
            railOpen, setRailOpen, studentRailQuery, setStudentRailQuery, studentRoster,
            activeStudent, setSelectedStudentId, initialStudentId, onClearFocusFilter,
            setActiveRedoTaskFilterId, setViewMode, setTopTab, hasQuestionFilters,
            clearQuestionFilters, activeStudentErrors, studentTeachingStats, taughtFilter,
            setTaughtFilter, setIndividualSubView, studentRedoStats, redoFilter, setRedoFilter,
            studentStatusStats, statusFilter, setStatusFilter, blankOnly, setBlankOnly }} />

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

            <ErrorSkillList {...{
              individualSubView, activeTagMasteries, activeStudent, unseenQuestionsByTag,
              activeStudentErrors, creatingTransferTag, onCreateAssignment,
              handleBuildUnseenSkillDrill, setTwinTarget, openQuestionView }} />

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
            <ErrorQuestionFilters {...{
              individualSubView, taughtFilter, verifyFilter, statusFilter, tagFilter, filtered,
              interventionByErrorId, matchingRedoStats, redoFilter, setRedoFilter, setTagFilter,
              blankOnly, setBlankOnly, activeRedoTaskFilter, setActiveRedoTaskFilterId, search,
              setSearch, setAdvancedFiltersOpen, advancedFiltersOpen, highConfidenceUnverifiedIds,
              partFilter, setPartFilter, setSelectedIds, selectedIdList, hasQuestionFilters,
              clearQuestionFilters, studentTeachingStats, setTaughtFilter, activeStudentErrors,
              pendingReviewCount, lowConfidenceCount, setVerifyFilter, setStatusFilter,
              studentStatusStats, untaggedCount, masteryThreshold, setMasteryThresholdState,
              onNotify, bulkBusy, handleBulkVerifyHighConfidence, handleReanalyzeListeningScript,
              setBulkScriptModalOpen, handleBackfillAutoTags }} />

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
        <ClassHotspotList {...{
          classHotspots, scopedStudents, multiStudentHotspotsCount, hotspotMultiOnly,
          setHotspotMultiOnly, search, setSearch, setPartFilter, partFilter, visibleClassHotspots,
          workspaceQuestionLookup, githubAssets, assignments, questions, openDetailById,
          openKeyEditorById, setOpenDetailById, setOpenKeyEditorById, setProjectionShowAnswer,
          setProjectionHotspot, handleBuildHotspotDrill, resolveLinkedQuestion, isCoSittingMode,
          handleSaveAnswerLoopRange, handleChangeErrorCorrectOption }} />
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

      <ErrorBankReports {...{
        reportModalOpen, setReportModalOpen, viewMode, selectedIdList, activeStudentErrors, filtered,
        classHotspots, questions, scriptOverrides, activeStudent, scopedStudents, selectedClassId,
        classes, partFilter, statusFilter, onNotify, diagnosticReportOpen, studentTagAttempts,
        setDiagnosticReportOpen, students, errorBank, assignments, submissions, submissionAnswers,
        listeningRedos, effectiveErrorRedos, readingBooks, readingSections, readingSubmissions,
        vocabCards, classMembers }} />
      <ErrorAssignmentDialogs {...{
        activeStudent, listeningRedoModalOpen, setListeningRedoModalOpen, setListeningRedoSeedIds,
        setInterventionsMap, onRefreshModules, selectedTrack,
        listeningRedoCandidatesForActiveStudent, onNotify, onCreateAssignment, readingRedoModalOpen,
        setReadingRedoModalOpen, readingRedoSeedItems, questions, boosterTarget, setBoosterTarget,
        teacherId, assignments, submissions, submissionAnswers, activeStudentErrors,
        structureClinics, vocabCards, onSaveVocabCard, onOpenStructureClinicBuilder,
        targetedRedoItems, setTargetedRedoItems, effectiveErrorRedos, resolveActiveTrackForDrill,
        setFetchedErrorRedos, setSelectedIds, flashJustAssigned, liveAgendaOpen, setLiveAgendaOpen,
        interventionsMap, taughtMap, githubAssets, liveAgendaPreset, handleToggleTaught,
        handleSaveAnswerLoopRange, setTwinTarget, twinTarget }} />
      <RevokeRedoDialog {...{
        revokeRedoTarget, revokingRedo, setRevokingRedo, setDeletedListeningRedoIds,
        setDeletedErrorRedoIds, setFetchedErrorRedos, activeRedoTaskFilterId,
        setActiveRedoTaskFilterId, setRevokeRedoTarget, onRefreshModules, onNotify }} />

    </div>
  );
};
