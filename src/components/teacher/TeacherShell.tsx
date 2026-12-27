import { matchesProgressTrack } from '../../utils/classProgressMatrix';
import { TeacherCapture } from '../vocab/TeacherCapture';
import { recordFailure } from '../../utils/diagnostics';
import { WorkspaceCache } from '../../services/pagedQuery';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { ModalLoadingSkeleton, WorkspacePanelSkeleton } from '../ui/Skeleton';
import { TeacherSidebar } from './layout/TeacherSidebar';
import { TeacherTopbar } from './layout/TeacherTopbar';
import { TeacherCommandPalette } from './layout/TeacherCommandPalette';
import { classTrackService } from '../../services/modules/classTrackService';
import { issueReportService } from '../../services/modules/issueReportService';
import { useTeacherInboxData } from '../../hooks/useTeacherInboxData';
import { clearStudentFontScaleFromDocument } from '../student/StudentFontScaleControl';
import type { AssignmentTrack, StudentTrackId } from '../../types';

const SIDEBAR_COLLAPSED_KEY = 'teacher_sidebar_collapsed_v1';

const AssignmentsTab = lazyWithRetry(
  () => import('./AssignmentsTab').then((m) => ({ default: m.AssignmentsTab })),
  'AssignmentsTab',
);
const TeacherErrorBankTab = lazyWithRetry(
  () => import('./TeacherErrorBankTab').then((m) => ({ default: m.TeacherErrorBankTab })),
  'TeacherErrorBankTab',
);
const TeacherAnalyticsTab = lazyWithRetry(
  () => import('./TeacherAnalyticsTab').then((m) => ({ default: m.TeacherAnalyticsTab })),
  'TeacherAnalyticsTab',
);
const TeacherVocabTab = lazyWithRetry(
  () => import('./TeacherVocabTab').then((m) => ({ default: m.TeacherVocabTab })),
  'TeacherVocabTab',
);
const TeacherReadingTab = lazyWithRetry(
  () => import('./TeacherReadingTab').then((m) => ({ default: m.TeacherReadingTab })),
  'TeacherReadingTab',
);
const TeacherSpeedReadingTab = lazyWithRetry(
  () =>
    import('../speed-reading/TeacherSpeedReadingTab').then((m) => ({
      default: m.TeacherSpeedReadingTab,
    })),
  'TeacherSpeedReadingTab',
);
const TeacherWritingStudio = lazyWithRetry(
  () =>
    import('../writing/TeacherWritingStudio').then((m) => ({
      default: m.TeacherWritingStudio,
    })),
  'TeacherWritingStudio',
);
const TeacherSpeakingHubTab = lazyWithRetry(
  () =>
    import('../speaking/TeacherSpeakingHubTab').then((m) => ({
      default: m.TeacherSpeakingHubTab,
    })),
  'TeacherSpeakingHubTab',
);
const TeacherClassesWorkspace = lazyWithRetry(
  () =>
    import('./classes/TeacherClassesWorkspace').then((m) => ({
      default: m.TeacherClassesWorkspace,
    })),
  'TeacherClassesWorkspace',
);
const UnifiedGradingInbox = lazyWithRetry(
  () =>
    import('./inbox/UnifiedGradingInbox').then((m) => ({
      default: m.UnifiedGradingInbox,
    })),
  'UnifiedGradingInbox',
);
const ClassManagerModal = lazyWithRetry(
  () => import('./classes/ClassManagerModal').then((m) => ({ default: m.ClassManagerModal })),
  'ClassManagerModal',
);
const StudentAiReportModal = lazyWithRetry(
  () => import('./StudentAiReportModal').then((m) => ({ default: m.StudentAiReportModal })),
  'StudentAiReportModal',
);
const SupabaseSettingsModal = lazyWithRetry(
  () => import('./SupabaseSettingsModal').then((m) => ({ default: m.SupabaseSettingsModal })),
  'SupabaseSettingsModal',
);
import { dataService } from '../../services/dataService';
import { getSupabaseClient } from '../../services/supabaseClient';
import { feedbackReceiptService } from '../../services/modules/feedbackReceiptService';
import {
  AssignmentFolderRecord,
  AssignmentRecord,
  AssignmentStatus,
  DrillPresetConfig,
  ErrorBankRecord,
  ErrorTag,
  ResetAssignmentResult,
  ScoreCheckpointRecord,
  TeacherProfile,
  TeacherTab,
  ToeicPart,
  VocabBulkImportItem,
  VocabBulkImportMode,
  VocabBulkImportResult,
  VocabCardRecord,
  WorkspaceSnapshot,
  isReadingFeedbackModule,
  isTestStudentAccount,
} from '../../types';
import { DraftQuestionInput, EditableQuestionDraft } from '../../utils/bulkParser';
import { AnalyzedAnswerRow } from '../../utils/reporting';
import {
  buildStudentHubLink,
  parseCurrentRoute,
  parseTeacherUrlState,
  syncTeacherUrlState,
} from '../../utils/routing';
import { getTodayDateString } from '../../utils/srs';
import { ConfirmModal } from '../ui/ConfirmModal';

interface TeacherShellProps {
  teacher: TeacherProfile;
  onSignOut: () => void;
  onOpenStudentLink: (code: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const TeacherShell: React.FC<TeacherShellProps> = ({
  teacher,
  onSignOut,
  onOpenStudentLink,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<TeacherTab>(
    () => parseTeacherUrlState().tab ?? 'submissions'
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const sidebarTheme = activeTab === 'assignments' ? 'dark' : 'light';
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [focusedAnalyticsStudentId, setFocusedAnalyticsStudentId] = useState<
    string | null
  >(null);
  const [unifiedPendingCount, setUnifiedPendingCount] = useState<number | null>(
    null
  );
  const [openIssuesCount, setOpenIssuesCount] = useState<number>(0);
  const [initialProgress, setInitialProgress] = useState<{classId: string; id: string}>();
  const [inboxInitialViewMode, setInboxInitialViewMode] = useState<
    'inbox' | 'matrix' | 'issues' | undefined
  >(undefined);
  const [inboxFocusExamSubId, setInboxFocusExamSubId] = useState<string | null>(null);
  const [inboxFocusStudentId, setInboxFocusStudentId] = useState<string | null>(null);
  const [returnToWorksheets, setReturnToWorksheets] = useState(false);
  const [worksheetId, setWorksheetId] = useState<string | null>(null);
  useEffect(() => { if (activeTab !== 'assignments') { setWorksheetId(null); setReturnToWorksheets(false); } }, [activeTab]);
  const [readingFocusTarget, setReadingFocusTarget] = useState<{
    studentId: string;
    bookId: string;
    sectionId: string;
    focusActivityId?: string | null;
  } | null>(null);
  const [writingFocusSubId, setWritingFocusSubId] = useState<string | null>(null);
  const [clinicFocusSubId, setClinicFocusSubId] = useState<string | null>(null);
  const [speakingFocusSubId, setSpeakingFocusSubId] = useState<string | null>(null);
  const [workspace, applySnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [preselectedErrorIds, setPreselectedErrorIds] = useState<string[] | undefined>(undefined);
  const [drillPreset, setDrillPreset] = useState<DrillPresetConfig | null>(null);
  const [errorBankPartFilter, setErrorBankPartFilter] = useState<ToeicPart | 'all'>('all');
  const [errorBankFocus, setErrorBankFocus] = useState<{
    studentId: string;
    questionIds?: string[];
  } | null>(null);
  const [builderOpenFromErrorBank, setBuilderOpenFromErrorBank] = useState(false);

  const handleOpenErrorBankForStudent = (studentId: string, questionIds?: string[]) => {
    setErrorBankFocus({ studentId, questionIds });
    setActiveTab('error-bank');
  };

  const [supabaseModalOpen, setSupabaseModalOpen] = useState(false);
  const [aiReportOpen, setAiReportOpen] = useState(false);
  const [resetDemoOpen, setResetDemoOpen] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState<string | 'all'>(
    () => parseTeacherUrlState().classId ?? 'all'
  );
  const teacherPrevTabRef = useRef<TeacherTab>(activeTab);
  useEffect(() => {
    const mode = teacherPrevTabRef.current !== activeTab ? 'push' : 'replace';
    teacherPrevTabRef.current = activeTab;
    syncTeacherUrlState({ tab: activeTab, classId: selectedClassId }, mode);
  }, [activeTab, selectedClassId]);
  useEffect(() => {
    const onPopState = () => {
      if (parseCurrentRoute().portal !== 'teacher') return;
      const next = parseTeacherUrlState();
      if (next.tab) {
        teacherPrevTabRef.current = next.tab;
        setActiveTab(next.tab);
      }
      setSelectedClassId(next.classId ?? 'all');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [selectedTrack, setSelectedTrack] = useState<AssignmentTrack | 'all'>('all');
  const [writingInitialSubTab, setWritingInitialSubTab] = useState<
    'grading' | 'tasks' | 'tags_bank' | 'clinic' | undefined
  >(undefined);
  const [classManagerOpen, setClassManagerOpen] = useState(false);
  const [mobileMenuOrigin, setMobileMenuOrigin] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const [confirmResetDemoStudentOpen, setConfirmResetDemoStudentOpen] = useState(false);

  const demoStudent = useMemo(
    () =>
      workspace?.students.find((s) => isTestStudentAccount(s)) ??
      null,
    [workspace?.students]
  );

  const handleQuickOpenDemoStudent = async () => {
    setDemoBusy(true);
    try {
      const stu = await classTrackService.createOrGetDemoStudent(teacher.id);
      await loadWorkspace();
      const hubUrl = buildStudentHubLink();
      window.open(hubUrl, '_blank', 'noopener,noreferrer');
      onNotify(
        `Đã mở Cổng Học sinh — đăng nhập bằng PIN Thử nghiệm: ${stu.pin_code}`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể tạo/mở HS Thử nghiệm.',
        'error'
      );
    } finally {
      setDemoBusy(false);
    }
  };

  const handleConfirmResetDemoStudent = async () => {
    if (!demoStudent) {
      setConfirmResetDemoStudentOpen(false);
      return;
    }
    setDemoBusy(true);
    try {
      const res = await classTrackService.resetTestStudentData(demoStudent.id);
      await loadWorkspace();
      void refreshModuleData();
      setConfirmResetDemoStudentOpen(false);
      onNotify(
        `Đã reset HS Thử nghiệm: ${res.deleted_submissions} bài nộp, ${res.deleted_error_bank} lỗi, ${res.deleted_games} game.`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể reset HS Thử nghiệm.',
        'error'
      );
    } finally {
      setDemoBusy(false);
    }
  };
  const [seedingCloud, setSeedingCloud] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [legacyQueue, setLegacyQueue] = useState(false);
  const onMissingQueue = useCallback(() => setLegacyQueue(true), []);
  const serverQueue = dataService.isLiveSupabase() && !legacyQueue;
  const inboxOnly = activeTab === 'submissions' && serverQueue;
  const inboxOnlyRef = useRef(inboxOnly);
  inboxOnlyRef.current = inboxOnly;
  // Keep a single persistent WorkspaceCache per teacher so switching tabs NEVER discards already-loaded tables
  const cache = useMemo(() => new WorkspaceCache(), [teacher.id]);
  const fullWorkspaceCacheRef = useRef<WorkspaceCache | null>(null);
  const [loadedCache, setLoadedCache] = useState<WorkspaceCache | null>(null);
  const workspaceRequest = useRef(0);
  // Local mutations make the cached server snapshot stale.
  const setWorkspace: typeof applySnapshot = useCallback(update => {
    cache.invalidate();
    applySnapshot(update);
  }, [cache]);
  const runWorkspaceLoad = useCallback(async (invalidateTables?: readonly string[] | 'all') => {
    const request = ++workspaceRequest.current;
    if (invalidateTables === 'all') {
      cache.invalidate();
    } else if (Array.isArray(invalidateTables)) {
      cache.invalidate(invalidateTables);
    }
    const effectiveInboxOnly = inboxOnlyRef.current && fullWorkspaceCacheRef.current !== cache;
    try {
      setLoadError('');
      const snap = await dataService.fetchWorkspace(cache, effectiveInboxOnly);
      if (request !== workspaceRequest.current) return;
      if (!effectiveInboxOnly) fullWorkspaceCacheRef.current = cache;
      setLoadedCache(cache);
      applySnapshot(snap);
      if (Array.isArray(invalidateTables)) return;
      void issueReportService
        .getOpenCount()
        .then(setOpenIssuesCount)
        .catch(() => undefined);
    } catch (err) {
      recordFailure('workspace', err);
      if (request === workspaceRequest.current) setLoadError(err instanceof Error ? err.message : 'Không thể tải dữ liệu.');
    } finally {
      if (request === workspaceRequest.current) setLoading(false);
    }
  }, [cache]);
  const loadWorkspace = useCallback(async (tables?: readonly string[]) => {
    await runWorkspaceLoad(tables ?? 'all');
  }, [runWorkspaceLoad]);

  const {
    queueController,
    moduleData: inboxModuleData,
    loadingModules: loadingInboxModules,
    failedModules,
    allInboxItems,
    openIssueReports,
    openIssuesCount: inboxOpenIssuesCount,
    feedbackReceipts,
    unseenFollowupQuestions,
    markFollowupSeen,
    globalNeedsActionCount,
    pendingReadingActionCount,
    pendingCountByStudentId,
    pendingGroupsByStudent,
    bellDetails,
    refreshModuleData,
    markItemReviewed,
    batchMarkReviewed,
  } = useTeacherInboxData({
    serverQueue,
    inboxActive: inboxOnly,
    errorBank: activeTab === 'error-bank',
    readingTab: activeTab === 'reading',
    onMissingQueue,
    teacherId: teacher.id,
    workspace,
    onReloadWorkspace: loadWorkspace,
    onNotify,
  });

  const setProgressActive = queueController?.setMatrix;
  useEffect(() => {
    if (activeTab !== 'classes' || !setProgressActive) return;
    setProgressActive(true);
    return () => setProgressActive(false);
  }, [activeTab, setProgressActive]);

  const openStudentProgress = (classId: string, id: string) => {
    setSelectedClassId(classId);
    setInboxFocusStudentId(null);
    setInitialProgress({classId, id});
    setInboxInitialViewMode('matrix');
    setActiveTab('submissions');
  };

  useEffect(() => {
    clearStudentFontScaleFromDocument();
    void runWorkspaceLoad();
  }, [teacher.id, inboxOnly, runWorkspaceLoad]);

  // Đồng bộ 2 chiều real-time: Kho Câu yếu (error_bank), Từ vựng chung (vocab_cards / vocab_library)
  useEffect(() => {
    let reloadTimer: number | null = null;
    const pending = new Set<string>();
    const scheduleReload = (table?: string) => {
      if (table) pending.add(table);
      if (reloadTimer !== null) window.clearTimeout(reloadTimer);
      reloadTimer = window.setTimeout(() => {
        void loadWorkspace(pending.size ? [...pending] : undefined);
        pending.clear();
      }, 450);
    };

    const onStorage = (e: StorageEvent) => {
      if (
        !e.key ||
        e.key.includes('toeic_cbt_demo_store') ||
        e.key.includes('toeic_error_mastery_threshold')
      ) {
        scheduleReload();
      }
    };
    window.addEventListener('storage', onStorage);

    let channel: ReturnType<NonNullable<ReturnType<typeof getSupabaseClient>>['channel']> | null =
      null;
    const client = dataService.isLiveSupabase() ? getSupabaseClient() : null;
    if (client) {
      channel = client
        .channel(`teacher-closed-loop-sync-${teacher.id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'error_bank' },
          () => scheduleReload('error_bank')
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'vocab_cards' },
          () => scheduleReload('vocab_cards')
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'vocab_library' },
          () => scheduleReload('vocab_library')
        )
        .subscribe();
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      if (reloadTimer !== null) window.clearTimeout(reloadTimer);
      if (channel && client) {
        void client.removeChannel(channel);
      }
    };
  }, [teacher.id, loadWorkspace]);

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }
      if (key === 'b') {
        const target = e.target as HTMLElement | null;
        const isTyping =
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable);
        if (isTyping) return;
        e.preventDefault();
        toggleSidebarCollapse();
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  const handleCopyStudentPortalLink = () => {
    const link = buildStudentHubLink();
    const msg = `Link Cổng Tự Học Fluency Coach (xem bài tập, học Flashcard SRS & luyện kỹ năng):\n• ${link}\nEm đăng nhập bằng mã PIN cá nhân hoặc link đăng nhập 1-chạm giáo viên đã gửi riêng nhé.`;
    navigator.clipboard
      ?.writeText(msg)
      .then(() =>
        onNotify('Đã copy Link chung Cổng Học sinh (không kèm PIN cá nhân) để gửi cho lớp!')
      )
      .catch(() => onNotify(`Link Cổng Học sinh: ${link}`, 'info'));
  };

  const handleOpenStudentPortalLink = () => {
    const hubUrl = buildStudentHubLink();
    window.open(hubUrl, '_blank', 'noopener');
  };

  const handleClearGlobalFilters = () => {
    setSelectedClassId('all');
    setSelectedTrack('all');
  };

  const handlePatchWorkspace = (
    updater: (prev: WorkspaceSnapshot) => WorkspaceSnapshot
  ) => {
    setWorkspace((prev) => (prev ? updater(prev) : prev));
  };

  const pendingReadingReviews = pendingReadingActionCount;

  const sidebarInboxBadge =
    workspace ? globalNeedsActionCount : unifiedPendingCount ?? 0;

  const pendingVocabRequestsCount =
    workspace?.vocabCards.filter((c) => c.status === 'pending').length ?? 0;

  const errorBankBadgeSummary = useMemo<{ count: number; tooltip: string }>(() => {
    if (!workspace) {
      return {
        count: 0,
        tooltip: 'Kho Câu yếu — Chưa có dữ liệu',
      };
    }
    const realStudents = new Map(
      workspace.students
        .filter((s) => !isTestStudentAccount(s))
        .map((s) => [s.id, s])
    );
    const classMemberSet =
      selectedClassId !== 'all'
        ? new Set(
            (workspace.classMembers ?? [])
              .filter((m) => m.class_id === selectedClassId)
              .map((m) => m.student_id)
          )
        : null;
    const qAssignTrackById = new Map<string, AssignmentTrack>();
    const assignTrackById = new Map(
      workspace.assignments.map((a) => [a.id, a.track ?? 'toeic'])
    );
    for (const q of workspace.questions) {
      const tr = assignTrackById.get(q.assignment_id);
      if (tr) qAssignTrackById.set(q.id, tr);
    }

    const perStudentCounts = new Map<string, { name: string; count: number }>();
    let totalCount = 0;

    for (const e of workspace.errorBank) {
      if (e.status === 'mastered') continue;
      const stu = realStudents.get(e.student_id);
      if (!stu) continue;
      if (classMemberSet && !classMemberSet.has(stu.id)) continue;
      if (selectedTrack !== 'all' && selectedTrack !== 'speed_reading') {
        const ebTrack =
          e.track ??
          (e.question_id ? qAssignTrackById.get(e.question_id) : undefined);
        if (ebTrack) {
          if (ebTrack !== selectedTrack) continue;
        } else if (
          !(stu.active_tracks ?? ['toeic']).includes(
            selectedTrack as StudentTrackId
          )
        ) {
          continue;
        }
      }
      totalCount += 1;
      const cur = perStudentCounts.get(stu.id) ?? { name: stu.name, count: 0 };
      cur.count += 1;
      perStudentCounts.set(stu.id, cur);
    }

    const sortedPerStudent = Array.from(perStudentCounts.values()).sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'vi')
    );

    const tooltip =
      totalCount > 0
        ? `${totalCount} câu yếu học sinh chưa làm chủ · ${sortedPerStudent
            .map((s) => `${s.name} (${s.count})`)
            .join(', ')}`
        : '0 câu yếu học sinh chưa làm chủ trong phạm vi đang chọn';

    return { count: totalCount, tooltip };
  }, [workspace, selectedClassId, selectedTrack]);

  const handleMarkReviewed = async (subId: string, teacherFeedback?: string) => {
    await dataService.markSubmissionReviewed(subId, teacherFeedback);
    const cleanFb = teacherFeedback?.trim();
    const nowIso = new Date().toISOString();
    const matchedSub = workspace?.submissions.find((s) => s.id === subId)
      ?? allInboxItems.find(item => item.examSubmissionId === subId)?.examSummary;
    const matchedAsg = matchedSub
      ? workspace?.assignments.find((a) => a.id === matchedSub.assignment_id)
      : null;
    if (matchedSub && cleanFb) {
      void feedbackReceiptService
        .notifyStudentOfTeacherFeedback({
          studentId: matchedSub.student_id,
          moduleType: 'exam',
          sourceId: matchedSub.id,
          containerId: matchedSub.assignment_id,
          sectionKey: matchedAsg?.code ?? matchedSub.assignment_id,
          title: matchedAsg?.title ?? 'Bài tập / Đề thi',
          summaryPreview: cleanFb,
          requiresRedo: matchedSub.status === 'needs_redo',
        })
        .catch(() => {});
    }
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            submissions: prev.submissions.map((s) =>
              s.id === subId
                ? {
                    ...s,
                    status: s.status === 'submitted' ? 'reviewed' : s.status,
                    teacher_reviewed_at: nowIso,
                    ...(cleanFb ? { teacher_feedback: cleanFb } : {}),
                  }
                : s
            ),
          }
        : prev
    );
    if (serverQueue) {
      void refreshModuleData(['submissions']);
    }
  };

  const openActivityDesk = (id: string) => {
    const book = workspace?.readingBooks?.find(b => b.id === id);
    const worksheet = Boolean(book?.worksheet_class_id || book?.content_kind === 'worksheet');
    setWorksheetId(worksheet ? id : null);
    setActiveTab(worksheet ? 'assignments' : 'reading');
  };

  const handleOpenPendingItemFromBell = (item: (typeof allInboxItems)[number]) => {
    handleClearGlobalFilters();
    if (item.skill === 'reading' && item.readingSection) {
      setReadingFocusTarget({
        studentId: item.studentId,
        bookId: item.readingBookId ?? item.readingSection.book_id,
        sectionId: item.readingSection.id,
        focusActivityId: item.firstUngradedActivityId ?? null,
      });
      openActivityDesk(item.readingBookId ?? item.readingSection.book_id);
      return;
    }
    if (item.skill === 'exam' && item.examSubmissionId) {
      setInboxFocusExamSubId(item.examSubmissionId);
      setActiveTab('submissions');
      return;
    }
    if (item.skill === 'writing') {
      setWritingInitialSubTab('grading');
      setWritingFocusSubId(item.writingSubmissionId ?? null);
      setActiveTab('writing');
      return;
    }
    if (item.skill === 'structure_clinic') {
      setWritingInitialSubTab('clinic');
      setClinicFocusSubId(item.clinicSubmissionId ?? null);
      setActiveTab('writing');
      return;
    }
    if (item.skill === 'speaking') {
      setSpeakingFocusSubId(item.speakingSubmissionId ?? null);
      setActiveTab('speaking');
      return;
    }
    if (item.skill === 'speed_reading') {
      setActiveTab('speed-reading');
      return;
    }
    setInboxFocusStudentId(item.studentId);
    setActiveTab('submissions');
  };

  const handleQuickApprovePendingItem = async (
    item: (typeof allInboxItems)[number]
  ) => {
    if (!item.reviewModule) return;
    if (item.reviewModule === 'exam') {
      await handleMarkReviewed(item.rawSubmissionId);
    } else {
      await markItemReviewed(item.reviewModule, item.rawSubmissionId);
    }
    onNotify(`Đã xác nhận chấm "${item.title}" của ${item.studentName}.`, 'success');
  };

  const handleUpdateErrorItem = async (id: string, patch: Partial<ErrorBankRecord>) => {
    const updated = await dataService.updateErrorBankItem(id, patch);
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            errorBank: prev.errorBank.map((e) => (e.id === id ? updated : e)),
          }
        : prev
    );
  };

  const handleCreateErrorItemFromRow = async (
    studentId: string,
    row: AnalyzedAnswerRow,
    tag?: ErrorTag
  ) => {
    const created = await dataService.addErrorBankItem(teacher.id, {
      student_id: studentId,
      question_id: row.question.id,
      source_label: row.question.source_label,
      part: row.question.part,
      question_text: row.question.question_text,
      passage_text: row.question.passage_text ?? null,
      options: row.question.options,
      correct_option: row.question.correct_option,
      selected_option: row.answer.selected_option,
      explanation: row.question.explanation,
      evidence_sentence: row.question.evidence_sentence ?? null,
      error_tags: tag ? [tag] : [],
      teacher_note: '',
      status: 'new',
      consecutive_correct_count: 0,
      visual_chunks: [],
    });
    setWorkspace((prev) =>
      prev ? { ...prev, errorBank: [created, ...prev.errorBank] } : prev
    );
    onNotify('Đã thêm câu vào Kho Câu yếu.');
  };

  const handleCreateAssignment = async (
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: DraftQuestionInput[]
  ) => {
    const res = await dataService.createAssignmentWithQuestions(
      teacher.id,
      assignment,
      questions
    );
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            assignments: [res.assignment, ...prev.assignments],
            questions: [...prev.questions, ...res.questions],
          }
        : prev
    );
    onNotify(`Đã tạo bài "${res.assignment.title}" (Mã: ${res.assignment.code}).`);
    return res.assignment;
  };

  const handleUpdateAssignment = async (
    assignmentId: string,
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: EditableQuestionDraft[]
  ) => {
    const res = await dataService.updateAssignmentWithQuestions(
      teacher.id,
      assignmentId,
      assignment,
      questions
    );
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            assignments: prev.assignments.map((a) =>
              a.id === assignmentId ? res.assignment : a
            ),
            questions: [
              ...prev.questions.filter((q) => q.assignment_id !== assignmentId),
              ...res.questions,
            ],
          }
        : prev
    );
    onNotify(`Đã cập nhật bài "${res.assignment.title}" (${res.questions.length} câu).`);
    return res.assignment;
  };

  const handleDeleteAssignment = async (id: string) => {
    await dataService.deleteAssignment(id);
    await loadWorkspace();
    onNotify('Đã xóa bài tập.', 'info');
  };

  const handleUpdateAssignmentStatus = async (
    assignmentId: string,
    status: AssignmentStatus
  ) => {
    const updated = await dataService.updateAssignmentStatus(assignmentId, status);
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            assignments: prev.assignments.map((a) =>
              a.id === assignmentId ? updated : a
            ),
          }
        : prev
    );
    return updated;
  };

  const handleResetAssignmentData = async (
    assignmentId: string,
    assignmentCode?: string
  ): Promise<ResetAssignmentResult> => {
    const res = await dataService.resetAssignmentData(assignmentId, assignmentCode);
    await loadWorkspace();
    return res;
  };

  const handleDeleteSingleSubmission = async (submissionId: string) => {
    await dataService.deleteSingleSubmission(submissionId);
    await loadWorkspace();
    onNotify('Đã xóa lượt nộp bài.', 'info');
  };

  const handleUpsertFolder = async (
    folder: Omit<AssignmentFolderRecord, 'id' | 'created_at'> & { id?: string }
  ) => {
    const prevFolder = folder.id
      ? workspace?.folders.find((f) => f.id === folder.id)
      : undefined;
    const saved = await dataService.upsertAssignmentFolder(teacher.id, folder);
    setWorkspace((prev) => {
      if (!prev) return prev;
      const exists = prev.folders.some((f) => f.id === saved.id);
      return {
        ...prev,
        folders: exists
          ? prev.folders.map((f) => (f.id === saved.id ? saved : f))
          : [...prev.folders, saved],
      };
    });
    if (!prevFolder) {
      onNotify(`Đã tạo thư mục "${saved.name}".`);
    } else if ((prevFolder.parent_id ?? null) !== (saved.parent_id ?? null)) {
      onNotify(
        saved.parent_id
          ? `Đã chuyển thư mục "${saved.name}" vào thư mục cha.`
          : `Đã đưa thư mục "${saved.name}" ra ngoài thư mục gốc.`
      );
    } else if (prevFolder.name !== saved.name) {
      onNotify(`Đã đổi tên thư mục "${saved.name}".`);
    } else {
      onNotify(`Đã cập nhật vị trí thư mục "${saved.name}".`);
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    await dataService.deleteAssignmentFolder(folderId);
    await loadWorkspace();
    onNotify('Đã xóa thư mục (các bài tập bên trong chuyển về Chưa phân loại).', 'info');
  };

  const handleMoveAssignmentToFolder = async (
    assignmentId: string,
    folderId: string | null
  ) => {
    const updated = await dataService.moveAssignmentToFolder(assignmentId, folderId);
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            assignments: prev.assignments.map((a) =>
              a.id === assignmentId ? updated : a
            ),
          }
        : prev
    );
    onNotify('Đã chuyển thư mục cho bài tập.');
  };

  const handleSaveVocabCard = async (
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string },
    preserveLibrary = false
  ) => {
    const saved = await dataService.upsertVocabCard(teacher.id, card, { preserveLibrary });
    await loadWorkspace(['vocab_cards', 'vocab_library']);
    const recipient = workspace?.students.find(s => s.id === saved.student_id);
    onNotify(`${card.id ? 'Đã cập nhật' : 'Đã thêm'} “${saved.word}” vào SRS${recipient ? ' của ' + recipient.name : ''}.`);
  };

  const saveQuickCard = (card: Parameters<typeof handleSaveVocabCard>[0]) => handleSaveVocabCard(card, true);

  const handleBulkImportVocab = async (
    studentId: string,
    cards: VocabBulkImportItem[],
    mode: VocabBulkImportMode
  ): Promise<VocabBulkImportResult> => {
    const res = await dataService.bulkAddVocabCards(teacher.id, studentId, cards, mode);
    await loadWorkspace();
    onNotify(
      `Đã thêm mới ${res.added} từ, cập nhật ${res.updated} từ, bỏ qua ${res.skipped} từ trùng.`
    );
    return res;
  };

  const handleExportJson = async () => {
    let jsonStr: string;
    try {
      jsonStr = dataService.isLiveSupabase()
        ? JSON.stringify(await dataService.fetchWorkspace(), null, 2)
        : (await import('../../services/demoStore')).exportDemoSnapshotJson();
    } catch {
      onNotify('Chưa tải đủ dữ liệu để xuất tệp. Vui lòng thử lại.', 'error');
      return;
    }
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fluency-coach-backup-${getTodayDateString()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Đã xuất tệp sao lưu JSON.');
  };

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const { importDemoSnapshotJson } = await import('../../services/demoStore');
        const snap = importDemoSnapshotJson(String(reader.result ?? ''));
        setWorkspace(snap);
        onNotify('Đã khôi phục dữ liệu từ tệp JSON!');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Lỗi đọc file JSON.', 'error');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fc-shell min-h-screen bg-[var(--fc-ui-paper)] text-[var(--fc-ui-text)] flex">
      {/* Hidden Demo JSON Import Input */}
      {!dataService.isLiveSupabase() ? (
        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              handleImportFile(f);
              e.target.value = '';
            }
          }}
        />
      ) : null}

      {/* Left Collapsible Navigation Sidebar */}
      <TeacherSidebar
        teacher={teacher}
        activeTab={activeTab === 'paraphrase' ? 'vocab' : activeTab}
        onSelectTab={tab => { setWorksheetId(null); setActiveTab(tab); }}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        sidebarTheme={sidebarTheme}
        mobileOpen={mobileSidebarOpen}
        mobileOrigin={mobileMenuOrigin}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        badges={{
          unreadSubmissions: sidebarInboxBadge,
          pendingErrorTagReviewCount: errorBankBadgeSummary.count,
          pendingVocabRequestsCount,
          pendingReadingReviews,
        }}
        badgeTooltips={{
          pendingErrorTagReviewCount: errorBankBadgeSummary.tooltip,
          pendingReadingReviews:
            pendingReadingReviews > 0
              ? `${pendingReadingReviews} bài Đọc mở rộng của học sinh thật đang chờ thầy/cô chấm hoặc nhận xét (câu tự luận/mở chưa có nhận xét). Mở "Hộp thư chấm bài" và lọc kỹ năng Đọc để xem.`
              : undefined,
        }}
        isLiveSupabase={dataService.isLiveSupabase()}
        onOpenSupabaseSettings={() => setSupabaseModalOpen(true)}
        onExportJson={handleExportJson}
        onImportJsonClick={() => importInputRef.current?.click()}
        onOpenResetDemo={() => setResetDemoOpen(true)}
        onSignOut={onSignOut}
      />

      {/* Right Main Column: Slim Topbar + Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <TeacherTopbar
          teacher={teacher}
          isLiveSupabase={dataService.isLiveSupabase()}
          sidebarTheme={sidebarTheme}
          pendingGradingCount={sidebarInboxBadge}
          pendingGroupsByStudent={pendingGroupsByStudent}
          bellDetails={bellDetails}
          openIssueReports={openIssueReports}
          unseenFollowupQuestions={unseenFollowupQuestions.map((r) => ({
            receipt: r,
            studentName:
              workspace?.students.find((s) => s.id === r.student_id)?.name ??
              'Học sinh',
          }))}
          onOpenFollowupQuestion={(receipt) => {
            handleClearGlobalFilters();
            if (isReadingFeedbackModule(receipt.module_type) && receipt.container_id && receipt.section_key) {
              setReadingFocusTarget({
                studentId: receipt.student_id,
                bookId: receipt.container_id,
                sectionId: receipt.section_key,
              });
              openActivityDesk(receipt.container_id);
              return;
            }
            if (receipt.module_type === 'writing') {
              setWritingInitialSubTab('grading');
              setWritingFocusSubId(receipt.source_id);
              setActiveTab('writing');
              return;
            }
            if (receipt.module_type === 'speaking') {
              setSpeakingFocusSubId(receipt.source_id);
              setActiveTab('speaking');
              return;
            }
            setInboxFocusStudentId(receipt.student_id);
            setActiveTab('submissions');
          }}
          onMarkFollowupSeen={markFollowupSeen}
          pendingVocabCount={pendingVocabRequestsCount}
          openIssueCount={openIssuesCount || inboxOpenIssuesCount}
          onNavigateTab={setActiveTab}
          onSelectPendingItem={handleOpenPendingItemFromBell}
          onQuickApprovePendingItem={handleQuickApprovePendingItem}
          onOpenIssuesTab={() => {
            setInboxInitialViewMode('issues');
            setActiveTab('submissions');
          }}
          classes={workspace?.classes ?? []}
          classMembers={workspace?.classMembers ?? []}
          students={workspace?.students ?? []}
          selectedClassId={selectedClassId}
          onSelectClass={id => {
            const group = workspace?.classes?.find(c => c.id === id);
            if (group && !matchesProgressTrack(group, selectedTrack)) setSelectedTrack('all');
            setSelectedClassId(id);
          }}
          selectedTrack={selectedTrack}
          onSelectTrack={track => {
            const group = workspace?.classes?.find(c => c.id === selectedClassId);
            if (group && !matchesProgressTrack(group, track)) setSelectedClassId('all');
            setSelectedTrack(track);
          }}
          onOpenClassManager={() => setClassManagerOpen(true)}
          onOpenMobileSidebar={(origin) => {
            setMobileMenuOrigin(origin ?? null);
            setMobileSidebarOpen(true);
          }}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onQuickCreateTab={(target) => {
            if (target === 'clinic') {
              setWritingInitialSubTab('clinic');
              setActiveTab('writing');
            } else if (target === 'writing') {
              setWritingInitialSubTab('tasks');
              setActiveTab('writing');
            } else {
              setActiveTab(target);
            }
          }}
          onCopyStudentPortalLink={handleCopyStudentPortalLink}
          onOpenStudentPortalLink={handleOpenStudentPortalLink}
          demoStudent={demoStudent}
          demoBusy={demoBusy}
          onQuickOpenDemoStudent={() => void handleQuickOpenDemoStudent()}
          onQuickResetDemoStudent={() => setConfirmResetDemoStudentOpen(true)}
          onOpenAiReport={() => setAiReportOpen(true)}
          onOpenSupabaseSettings={() => setSupabaseModalOpen(true)}
          onExportJson={handleExportJson}
          onImportJsonClick={() => importInputRef.current?.click()}
          onOpenResetDemo={() => setResetDemoOpen(true)}
          onSignOut={onSignOut}
        />

        <main className="teacher-workspace flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-2.5 sm:pt-3 pb-8">
        {failedModules.length > 0 && <div role="status" className="mb-3 rounded-xl bg-[var(--fc-study-pending-bg)] p-3 text-sm text-[var(--fc-study-pending)]">
          Chưa thể cập nhật. Dữ liệu hiện có có thể chưa đầy đủ.
          {failedModules.map(({ key, label }) => <button key={key} type="button"
            className="ml-3 font-semibold underline" onClick={() => void refreshModuleData([key])}>Thử lại · {label}</button>)}
        </div>}
        {loadError && <div role="alert" className="mb-3 rounded-xl bg-[var(--fc-study-error-bg)] p-3 text-[var(--fc-study-error)]">
          {loadError} <button className="font-bold underline" onClick={() => void loadWorkspace()}>Tải lại</button>
        </div>}
        {loading || (!loadError && loadedCache !== cache) ? (
          <div className="bg-white border border-[var(--fc-ui-divider)] rounded-xl p-12 text-center text-sm text-fc-muted">
            Đang tải dữ liệu Cổng Giáo viên...
          </div>
        ) : workspace && loadedCache === cache ? (
          <TeacherCapture workspace={workspace} onSave={saveQuickCard} notify={onNotify}>
            {dataService.isLiveSupabase() && workspace.students.length === 0 ? (
              <div className="mb-5 bg-fc-selected border border-fc-selected-border rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-fc-pressed">
                    Kết nối Supabase Live thành công!
                  </div>
                  <p className="text-xs text-fc-pressed mt-0.5">
                    Tài khoản của bạn chưa có học sinh và bài tập mẫu. Bạn có thể bấm nút bên cạnh để tạo ngay học sinh Minh Khôi (460 → 600, PIN 4601), bài HW-460 và 8 từ vựng mẫu lên Cloud.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={seedingCloud}
                  onClick={async () => {
                    setSeedingCloud(true);
                    try {
                      await dataService.seedInitialCloudData(teacher.id);
                      await loadWorkspace();
                      onNotify('Đã khởi tạo dữ liệu mẫu trên Supabase Cloud!');
                    } catch (err) {
                      onNotify(
                        err instanceof Error ? err.message : 'Lỗi khởi tạo dữ liệu Supabase.',
                        'error'
                      );
                    } finally {
                      setSeedingCloud(false);
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-fc-primary rounded-lg hover:bg-fc-hover disabled:opacity-50 shrink-0"
                >
                  {seedingCloud ? 'Đang khởi tạo...' : 'Khởi tạo dữ liệu mẫu lên Supabase'}
                </button>
              </div>
            ) : null}

            {activeTab === 'classes' ? (
              <Suspense
                fallback={
                  <WorkspacePanelSkeleton title="Đang tải Không gian Lớp học & Học viên..." />
                }
              >
                <TeacherClassesWorkspace
                  progressSource={{workspace, moduleData: inboxModuleData, server: Boolean(queueController),
                    loadingModules: loadingInboxModules, selectedTrack,
                    matrixFailed: Boolean(loadError || workspace.progressIncomplete || failedModules.length)}}
                  onOpenProgress={openStudentProgress}
                  teacherId={teacher.id}
                  classes={workspace.classes ?? []}
                  classMembers={workspace.classMembers ?? []}
                  students={workspace.students}
                  pendingCountByStudentId={pendingCountByStudentId}
                  selectedClassId={selectedClassId}
                  selectedTrack={selectedTrack}
                  onSelectClass={setSelectedClassId}
                  onClearFilters={handleClearGlobalFilters}
                  onWorkspacePatch={handlePatchWorkspace}
                  onReloadWorkspace={loadWorkspace}
                  onRefreshModules={() => void refreshModuleData()}
                  onJumpToStudentAnalytics={(stuId) => {
                    setFocusedAnalyticsStudentId(stuId);
                    setActiveTab('analytics');
                  }}
                  onOpenPendingForStudent={(stuId) => {
                    handleClearGlobalFilters();
                    setInboxFocusStudentId(stuId);
                    setActiveTab('submissions');
                  }}
                  onNotify={(m, t) => onNotify(m, t)}
                />
              </Suspense>
            ) : null}

            {activeTab === 'submissions' ? (
              <Suspense
                fallback={<WorkspacePanelSkeleton title="Đang tải Hộp thư Chấm bài Hợp nhất..." />}
              >
                <UnifiedGradingInbox
                  teacherId={teacher.id}
                  workspace={workspace}
                  moduleData={inboxModuleData}
                  inboxItems={allInboxItems}
                  queueController={queueController}
                  loadingModules={loadingInboxModules}
                  matrixFailed={Boolean(loadError || workspace.progressIncomplete || failedModules.length)}
                  selectedClassId={selectedClassId}
                  selectedTrack={selectedTrack}
                  onSelectClass={setSelectedClassId}
                  onClearFilters={handleClearGlobalFilters}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                  onOpenWritingClinic={() => {
                    setWritingInitialSubTab('clinic');
                    setActiveTab('writing');
                  }}
                  onOpenWritingSubmission={(subId) => {
                    setWritingInitialSubTab('grading');
                    setWritingFocusSubId(subId);
                    setActiveTab('writing');
                  }}
                  onOpenClinicSubmission={(subId) => {
                    setWritingInitialSubTab('clinic');
                    setClinicFocusSubId(subId);
                    setActiveTab('writing');
                  }}
                  onOpenSpeakingSubmission={(subId) => {
                    setSpeakingFocusSubId(subId);
                    setActiveTab('speaking');
                  }}
                  onRefresh={(scope) => {
                    if (scope === 'reading') {
                      void loadWorkspace(['reading_submissions']);
                      void refreshModuleData(['reading_submissions', 'receipts']);
                      return;
                    }
                    void loadWorkspace();
                    void refreshModuleData();
                  }}
                  onMarkReviewed={handleMarkReviewed}
                  onMarkItemReviewed={markItemReviewed}
                  onBatchMarkReviewed={batchMarkReviewed}
                  onMarkFollowupSeen={markFollowupSeen}
                  initialExamSubmissionId={inboxFocusExamSubId}
                  onInitialExamSubmissionConsumed={() => setInboxFocusExamSubId(null)}
                  initialStudentFilterId={inboxFocusStudentId}
                  onInitialStudentFilterConsumed={() => setInboxFocusStudentId(null)}
                  onDeleteSubmission={handleDeleteSingleSubmission}
                  onUpdateErrorItem={handleUpdateErrorItem}
                  onCreateErrorItemFromRow={handleCreateErrorItemFromRow}
                  onOpenErrorBankForStudent={handleOpenErrorBankForStudent}
                  onSaveVocabCard={saveQuickCard}
                  onQuestionsScriptsUpdated={(patchByQId) => {
                    setWorkspace((prev) =>
                      prev
                        ? {
                            ...prev,
                            questions: prev.questions.map((q) =>
                              patchByQId[q.id] !== undefined
                                ? {
                                    ...q,
                                    audio_script: patchByQId[q.id],
                                    audioScript: patchByQId[q.id],
                                  }
                                : q
                            ),
                            errorBank: prev.errorBank.map((eb) =>
                              eb.question_id && patchByQId[eb.question_id] !== undefined
                                ? { ...eb, audio_script: patchByQId[eb.question_id] }
                                : eb
                            ),
                          }
                        : prev
                    );
                  }}
                  onPendingTotalChange={setUnifiedPendingCount}
                  initialViewMode={inboxInitialViewMode}
                  initialProgress={initialProgress}
                  onInitialViewModeConsumed={() => {
                    setInboxInitialViewMode(undefined);
                    setInitialProgress(undefined);
                  }}
                  onOpenIssuesCountChange={setOpenIssuesCount}
                  onNotify={(m, t) => onNotify(m, t)}
                />
              </Suspense>
            ) : null}

            {activeTab === 'assignments' && !worksheetId ? (
              <Suspense fallback={<WorkspacePanelSkeleton title="Đang tải Kho Bài tập & Đề thi..." />}>
                <AssignmentsTab
                  onOpenProgress={openStudentProgress}
                  teacherId={teacher.id}
                  startOnWorksheets={returnToWorksheets}
                  onOpenWorksheet={setWorksheetId}
                  workspace={workspace}
                  selectedClassId={selectedClassId}
                  selectedTrack={selectedTrack}
                  onClearFilters={handleClearGlobalFilters}
                  onReloadWorkspace={loadWorkspace}
                  preselectedErrorIds={preselectedErrorIds}
                  drillPreset={drillPreset}
                  builderOpenExternal={builderOpenFromErrorBank}
                  onCloseBuilderExternal={() => {
                    setBuilderOpenFromErrorBank(false);
                    setPreselectedErrorIds(undefined);
                    setDrillPreset(null);
                  }}
                  onCreateAssignment={handleCreateAssignment}
                  onUpdateAssignment={handleUpdateAssignment}
                  onDeleteAssignment={handleDeleteAssignment}
                  onUpdateAssignmentStatus={handleUpdateAssignmentStatus}
                  onResetAssignmentData={handleResetAssignmentData}
                  onUpsertFolder={handleUpsertFolder}
                  onDeleteFolder={handleDeleteFolder}
                  onMoveAssignmentToFolder={handleMoveAssignmentToFolder}
                  onOpenStudentLink={onOpenStudentLink}
                  onNotify={(m, type) => onNotify(m, type)}
                />
              </Suspense>
            ) : null}

            {activeTab === 'error-bank' ? (
              <Suspense fallback={<WorkspacePanelSkeleton title="Đang tải Kho Câu Yếu..." />}>
                <TeacherErrorBankTab
                teacherId={teacher.id}
                errorBank={workspace.errorBank}
                students={workspace.students}
                assignments={workspace.assignments}
                questions={workspace.questions}
                submissions={workspace.submissions}
                submissionAnswers={workspace.submissionAnswers}
                studentTagAttempts={workspace.studentTagAttempts ?? []}
                studentTagMastery={workspace.studentTagMastery ?? []}
                listeningRedos={inboxModuleData.listeningRedos}
                errorRedos={inboxModuleData.errorRedos}
                readingBooks={workspace.readingBooks}
                readingSections={workspace.readingSections}
                readingSubmissions={workspace.readingSubmissions}
                structureClinics={inboxModuleData.clinics}
                classes={workspace.classes ?? []}
                classMembers={workspace.classMembers ?? []}
                selectedClassId={selectedClassId}
                selectedTrack={selectedTrack}
                onClearFilters={handleClearGlobalFilters}
                vocabCards={workspace.vocabCards}
                initialPartFilter={errorBankPartFilter}
                initialStudentId={errorBankFocus?.studentId ?? null}
                initialFocusQuestionIds={errorBankFocus?.questionIds ?? null}
                onClearFocusFilter={() => setErrorBankFocus(null)}
                onCreateAssignment={handleCreateAssignment}
                onOpenStructureClinicBuilder={() => {
                  setWritingInitialSubTab('clinic');
                  setActiveTab('writing');
                }}
                onRefreshModules={() => void refreshModuleData()}
                onReloadWorkspace={loadWorkspace}
                onQuestionsScriptsUpdated={(patchByQId) => {
                  setWorkspace((prev) =>
                    prev
                      ? {
                          ...prev,
                          questions: prev.questions.map((q) =>
                            patchByQId[q.id] !== undefined
                              ? {
                                  ...q,
                                  audio_script: patchByQId[q.id],
                                  audioScript: patchByQId[q.id],
                                }
                              : q
                          ),
                          errorBank: prev.errorBank.map((eb) =>
                            eb.question_id && patchByQId[eb.question_id] !== undefined
                              ? { ...eb, audio_script: patchByQId[eb.question_id] }
                              : eb
                          ),
                        }
                      : prev
                  );
                }}
                onQuestionAnswerKeyUpdated={({
                  updatedQuestionIds,
                  newCorrectOption,
                  acceptedAnswers,
                  canonicalCode,
                  removedErrorBankIds,
                }) => {
                  const targetQIdSet = new Set(updatedQuestionIds);
                  const removedEbSet = new Set(removedErrorBankIds ?? []);
                  const isText = Array.isArray(acceptedAnswers) && acceptedAnswers.length > 0;
                  const newUpper = newCorrectOption.trim().toUpperCase();

                  setWorkspace((prev) => {
                    if (!prev) return prev;
                    const affectedSubIds = new Set<string>();
                    const nextAnswers = prev.submissionAnswers.map((sa) => {
                      if (!targetQIdSet.has(sa.question_id)) return sa;
                      affectedSubIds.add(sa.submission_id);
                      const nowCorrect = isText
                        ? acceptedAnswers!.some(
                            (acc) =>
                              acc.trim().toLowerCase() ===
                              String(sa.text_answer ?? sa.selected_option ?? '')
                                .trim()
                                .toLowerCase()
                          )
                        : String(sa.selected_option ?? '').trim().toUpperCase() === newUpper;
                      return { ...sa, is_correct: nowCorrect };
                    });

                    const correctBySub = new Map<string, number>();
                    for (const sa of nextAnswers) {
                      if (affectedSubIds.has(sa.submission_id) && sa.is_correct) {
                        correctBySub.set(
                          sa.submission_id,
                          (correctBySub.get(sa.submission_id) ?? 0) + 1
                        );
                      }
                    }

                    const nextSubmissions = prev.submissions.map((sub) =>
                      affectedSubIds.has(sub.id)
                        ? { ...sub, score_correct: correctBySub.get(sub.id) ?? 0 }
                        : sub
                    );

                    const nextErrorBank: typeof prev.errorBank = [];
                    for (const eb of prev.errorBank) {
                      if (removedEbSet.has(eb.id)) continue;
                      const matchesQ = eb.question_id ? targetQIdSet.has(eb.question_id) : false;
                      const ebCode = canonicalCode
                        ? (eb.source_label || '').toLowerCase().includes(canonicalCode) ||
                          (eb.question_text || '').toLowerCase().includes(canonicalCode)
                        : false;
                      if (matchesQ || ebCode) {
                        const picked = String(
                          eb.last_selected_option ?? eb.selected_option ?? ''
                        ).trim();
                        const matchedNow = isText
                          ? acceptedAnswers!.some(
                              (acc) => acc.trim().toLowerCase() === picked.toLowerCase()
                            )
                          : picked.toUpperCase() === newUpper;
                        if (matchedNow && !eb.last_is_lucky_guess) {
                          continue;
                        }
                        nextErrorBank.push({
                          ...eb,
                          correct_option: newCorrectOption,
                        });
                      } else {
                        nextErrorBank.push(eb);
                      }
                    }

                    return {
                      ...prev,
                      questions: prev.questions.map((q) =>
                        targetQIdSet.has(q.id)
                          ? {
                              ...q,
                              correct_option: newCorrectOption,
                              ...(isText ? { accepted_answers: acceptedAnswers } : {}),
                            }
                          : q
                      ),
                      submissionAnswers: nextAnswers,
                      submissions: nextSubmissions,
                      errorBank: nextErrorBank,
                    };
                  });
                }}
                onNotify={(m, t) => onNotify(m, t)}
                onSaveVocabCard={saveQuickCard}
                onCreateDrillFromPreset={(preset) => {
                  setDrillPreset(preset);
                  setPreselectedErrorIds(preset.errorBankIds);
                  setBuilderOpenFromErrorBank(true);
                  setActiveTab('assignments');
                }}
                onAddErrorItem={async (item) => {
                  const created = await dataService.addErrorBankItem(teacher.id, item);
                  setWorkspace((p) => {
                    if (!p) return p;
                    const exists = p.errorBank.some((e) => e.id === created.id);
                    return {
                      ...p,
                      errorBank: exists
                        ? p.errorBank.map((e) => (e.id === created.id ? created : e))
                        : [created, ...p.errorBank],
                    };
                  });
                  onNotify('Đã thêm câu vào Kho Câu yếu.');
                }}
                onUpdateErrorItem={handleUpdateErrorItem}
                onUnlockErrorReviewEarly={async (errorId) => {
                  await dataService.unlockErrorReviewEarly(errorId);
                  const nowIso = new Date().toISOString();
                  setWorkspace((prev) =>
                    prev
                      ? {
                          ...prev,
                          errorBank: prev.errorBank.map((eb) =>
                            eb.id === errorId
                              ? { ...eb, unlock_review_at: nowIso, updated_at: nowIso }
                              : eb
                          ),
                        }
                      : prev
                  );
                  onNotify('Đã mở khóa sớm câu yếu để học sinh làm lại ngay.', 'success');
                }}
                onDeleteErrorItem={async (id) => {
                  await dataService.deleteErrorBankItem(id);
                  setWorkspace((p) =>
                    p ? { ...p, errorBank: p.errorBank.filter((e) => e.id !== id) } : p
                  );
                  onNotify('Đã gỡ câu khỏi danh sách câu yếu.', 'info');
                }}
                onBuildDrillFromErrorIds={(ids) => {
                  setPreselectedErrorIds(ids);
                  setBuilderOpenFromErrorBank(true);
                  setActiveTab('assignments');
                }}
                />
              </Suspense>
            ) : null}

            {activeTab === 'analytics' ? (
              <Suspense fallback={<WorkspacePanelSkeleton title="Đang tải Phân tích & Điểm số..." />}>
                <TeacherAnalyticsTab
                  workspace={workspace}
                  teacherId={teacher.id}
                  selectedClassId={selectedClassId}
                  selectedTrack={selectedTrack}
                  focusedStudentId={focusedAnalyticsStudentId}
                  onReloadWorkspace={loadWorkspace}
                  onUpsertStudent={async (stu) => {
                    await dataService.upsertStudent(teacher.id, stu);
                    await loadWorkspace();
                    onNotify('Đã lưu hồ sơ học sinh.');
                  }}
                  onAddCheckpoint={async (cp: Omit<ScoreCheckpointRecord, 'id'>) => {
                    await dataService.addCheckpoint(teacher.id, cp);
                    await loadWorkspace();
                    onNotify('Đã lưu mốc điểm mới.');
                  }}
                  onCreateDrillFromPreset={(preset) => {
                    setDrillPreset(preset);
                    setPreselectedErrorIds(preset.errorBankIds);
                    setBuilderOpenFromErrorBank(true);
                    setActiveTab('assignments');
                  }}
                  onInspectPartErrors={(part) => {
                    setErrorBankPartFilter(part);
                    setActiveTab('error-bank');
                  }}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                  onNotify={(m, t) => onNotify(m, t)}
                />
              </Suspense>
            ) : null}

            {activeTab === 'vocab' || activeTab === 'paraphrase' ? (
              <Suspense fallback={<WorkspacePanelSkeleton title="Đang tải Kho Từ Vựng..." />}>
                <TeacherVocabTab
                  teacherId={teacher.id}
                  vocabCards={workspace.vocabCards}
                  vocabLibrary={workspace.vocabLibrary ?? []}
                  vocabGameSessions={workspace.vocabGameSessions ?? []}
                  students={workspace.students}
                  classes={workspace.classes ?? []}
                  classMembers={workspace.classMembers ?? []}
                  selectedClassId={selectedClassId}
                  selectedTrack={selectedTrack}
                  initialSubTab={activeTab === 'paraphrase' ? 'paraphrase' : undefined}
                  onSubTabChange={(next) => {
                    if (activeTab === 'paraphrase' && next !== 'paraphrase') {
                      setActiveTab('vocab');
                    }
                  }}
                  onClearFilters={handleClearGlobalFilters}
                  onUpsertCard={handleSaveVocabCard}
                  onBulkImportCards={handleBulkImportVocab}
                  onReloadWorkspace={loadWorkspace}
                  onNotify={(m, t) => onNotify(m, t)}
                  onDeleteCard={async (id) => {
                    await dataService.deleteVocabCard(id);
                    setWorkspace((p) =>
                      p ? { ...p, vocabCards: p.vocabCards.filter((c) => c.id !== id) } : p
                    );
                    onNotify('Đã xóa thẻ từ vựng.', 'info');
                  }}
                />
              </Suspense>
            ) : null}

            {activeTab === 'reading' || (activeTab === 'assignments' && worksheetId) ? (
              <Suspense fallback={<WorkspacePanelSkeleton title="Đang tải Phân hệ Luyện Đọc..." />}>
                <TeacherReadingTab
                  key={worksheetId ?? 'books'}
                  worksheetId={worksheetId}
                  onBackToAssignments={() => { setReturnToWorksheets(true); setWorksheetId(null); setReadingFocusTarget(null); }}
                  teacherId={teacher.id}
                  workspace={workspace}
                  selectedClassId={selectedClassId}
                  selectedTrack={selectedTrack}
                  initialFocusTarget={readingFocusTarget}
                  onInitialFocusConsumed={() => setReadingFocusTarget(null)}
                  onClearFilters={handleClearGlobalFilters}
                  feedbackReceipts={feedbackReceipts}
                  onMarkFollowupSeen={markFollowupSeen}
                  onReloadWorkspace={loadWorkspace}
                  onSaveVocabCard={saveQuickCard}
                  onNotify={(m, t) => onNotify(m, t)}
                />
              </Suspense>
            ) : null}

            {activeTab === 'speed-reading' ? (
              <Suspense
                fallback={<WorkspacePanelSkeleton title="Đang tải Trạm Luyện Đọc Nhanh..." />}
              >
                <TeacherSpeedReadingTab
                  teacherId={teacher.id}
                  classes={workspace.classes ?? []}
                  classMembers={workspace.classMembers ?? []}
                  students={workspace.students}
                  selectedClassId={selectedClassId}
                  selectedTrack={selectedTrack}
                  onNotify={(m, t) => onNotify(m, t)}
                />
              </Suspense>
            ) : null}

            {activeTab === 'writing' ? (
              <Suspense fallback={<WorkspacePanelSkeleton title="Đang tải IELTS Writing Studio..." />}>
                <TeacherWritingStudio
                  teacherId={teacher.id}
                  classes={workspace.classes ?? []}
                  classMembers={workspace.classMembers ?? []}
                  students={workspace.students}
                  selectedClassId={selectedClassId}
                  selectedTrack={selectedTrack}
                  initialSubTab={writingInitialSubTab}
                  onSubTabConsumed={() => setWritingInitialSubTab(undefined)}
                  initialSubmissionId={writingFocusSubId}
                  onInitialSubmissionConsumed={() => setWritingFocusSubId(null)}
                  initialClinicSubmissionId={clinicFocusSubId}
                  onInitialClinicSubmissionConsumed={() => setClinicFocusSubId(null)}
                  onGradingChanged={() => void refreshModuleData(['writing_submissions', 'structure_clinic_submissions', 'receipts'])}
                  onNotify={(m, t) => onNotify(m, t)}
                />
              </Suspense>
            ) : null}

            {activeTab === 'speaking' ? (
              <Suspense fallback={<WorkspacePanelSkeleton title="Đang tải Speaking & Shadowing Hub..." />}>
                <TeacherSpeakingHubTab
                  teacherId={teacher.id}
                  classes={workspace.classes ?? []}
                  classMembers={workspace.classMembers ?? []}
                  students={workspace.students}
                  selectedClassId={selectedClassId}
                  selectedTrack={selectedTrack}
                  initialSubmissionId={speakingFocusSubId}
                  onInitialSubmissionConsumed={() => setSpeakingFocusSubId(null)}
                  onGradingChanged={() => void refreshModuleData(['speaking_submissions', 'receipts'])}
                  onNotify={(m, t) => onNotify(m, t)}
                />
              </Suspense>
            ) : null}
          </TeacherCapture>
        ) : null}
        </main>
      </div>

      {/* Global Command Palette (⌘K / Ctrl+K) */}
      <TeacherCommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        students={workspace?.students ?? []}
        workspace={workspace}
        onSelectTab={(tab) => setActiveTab(tab)}
        onSelectStudent={(stuId) => {
          setFocusedAnalyticsStudentId(stuId);
          setActiveTab('analytics');
        }}
        onOpenWorksheet={(wsId) => {
          setWorksheetId(wsId);
          setActiveTab('assignments');
        }}
        onOpenAssignmentBankItem={() => setActiveTab('assignments')}
        onOpenDistributions={() => setActiveTab('assignments')}
        onOpenAiReport={() => setAiReportOpen(true)}
        onQuickOpenDemoStudent={() => void handleQuickOpenDemoStudent()}
        onOpenStudentPortalLink={handleOpenStudentPortalLink}
        onOpenClassManager={() => setClassManagerOpen(true)}
        onOpenSupabaseSettings={() => setSupabaseModalOpen(true)}
        onExportJson={handleExportJson}
      />

      {supabaseModalOpen ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Cấu hình Supabase..." />}>
          <SupabaseSettingsModal
            open={supabaseModalOpen}
            onClose={() => setSupabaseModalOpen(false)}
            onConfigChanged={(msg, requiresReauth) => {
              onNotify(msg, 'info');
              if (requiresReauth) onSignOut();
            }}
          />
        </Suspense>
      ) : null}

      {workspace && aiReportOpen ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Báo cáo AI..." />}>
          <StudentAiReportModal
            open={aiReportOpen}
            onClose={() => setAiReportOpen(false)}
            workspace={workspace}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      <ConfirmModal
        open={resetDemoOpen}
        title="Khôi phục dữ liệu mẫu ban đầu?"
        message="Đưa học sinh mẫu Minh Khôi (460 → 600), bài Micro-Homework HW-460 đã nộp sẵn, DRILL-P5, Error Bank và 8 từ đa nghĩa về trạng thái khởi tạo."
        confirmLabel="Khôi phục dữ liệu mẫu"
        onConfirm={async () => {
          const { resetDemoSnapshot } = await import('../../services/demoStore');
          const fresh = resetDemoSnapshot();
          setWorkspace(fresh);
          setResetDemoOpen(false);
          onNotify('Đã khôi phục dữ liệu Demo ban đầu.', 'info');
        }}
        onCancel={() => setResetDemoOpen(false)}
      />

      {workspace && classManagerOpen && (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Quản lý Lớp học..." />}>
          <ClassManagerModal
            open={classManagerOpen}
            onClose={() => setClassManagerOpen(false)}
            teacherId={teacher.id}
            classes={workspace.classes ?? []}
            classMembers={workspace.classMembers ?? []}
            students={workspace.students}
            onReloadWorkspace={loadWorkspace}
            onNotify={onNotify}
          />
        </Suspense>
      )}

      <ConfirmModal
        open={confirmResetDemoStudentOpen}
        title="Reset toàn bộ dữ liệu Học sinh Thử nghiệm?"
        message="Thao tác này chỉ xóa bài nộp, lỗi Error Bank, điểm game từ vựng và bài đọc của tài khoản Thử nghiệm (Demo). Dữ liệu học sinh thật được giữ nguyên."
        confirmLabel={demoBusy ? 'Đang xóa...' : 'Xóa sạch dữ liệu Demo'}
        onConfirm={handleConfirmResetDemoStudent}
        onCancel={() => setConfirmResetDemoStudentOpen(false)}
      />
    </div>
  );
};
