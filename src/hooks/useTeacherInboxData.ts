import type { QueueSpeakingSub, QueueSpeakingTask, QueueWritingSub, QueueWritingTask } from '../services/modules/teacherQueue';
import { recordFailure } from '../utils/diagnostics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ErrorRedoTaskRecord,
  ListeningRedoWithSubmission,
  QuestionIssueReportRecord,
  SpeedReadingAttemptRecord,
  SpeedReadingTaskRecord,
  StructureClinicRecord,
  StructureClinicSubmissionRecord,
  StudentFeedbackNotificationRecord,
  WorkspaceSnapshot,
} from '../types';
import { speedReadingService } from '../services/modules/speedReadingService';
import { fetchSpeakingQueue, fetchWritingQueue } from '../services/modules/teacherQueue';
import { structureClinicService } from '../services/modules/structureClinicService';
import { listeningRedoService } from '../services/modules/listeningRedoService';
import { errorRedoService } from '../services/modules/errorRedoService';
import { feedbackReceiptService } from '../services/modules/feedbackReceiptService';
import { issueReportService } from '../services/modules/issueReportService';
import {
  TEACHER_INBOX_REVIEW_EVENT,
  TEACHER_REVIEWED_IDS_KEY,
  getLocalReviewedMap,
  inboxReviewService,
  type ReviewableInboxModule,
} from '../services/modules/inboxReviewService';
import {
  buildUnifiedInboxItems,
  isNeedsTeacherAction,
  type UnifiedInboxItem,
} from '../utils/inboxClassifier';
import { auditPendingGradingSummary } from '../utils/pendingGradingAuditor';

export interface TeacherInboxModuleData {
  writingTasks: QueueWritingTask[];
  writingSubs: QueueWritingSub[];
  speakingTasks: QueueSpeakingTask[];
  speakingSubs: QueueSpeakingSub[];
  speedTasks: SpeedReadingTaskRecord[];
  speedAttempts: SpeedReadingAttemptRecord[];
  clinics: StructureClinicRecord[];
  clinicSubs: StructureClinicSubmissionRecord[];
  listeningRedos: ListeningRedoWithSubmission[];
  errorRedos: ErrorRedoTaskRecord[];
  feedbackReceipts: StudentFeedbackNotificationRecord[];
}

const EMPTY_MODULE_DATA: TeacherInboxModuleData = {
  writingTasks: [],
  writingSubs: [],
  speakingTasks: [],
  speakingSubs: [],
  speedTasks: [],
  speedAttempts: [],
  clinics: [],
  clinicSubs: [],
  listeningRedos: [],
  errorRedos: [],
  feedbackReceipts: [],
};

const TABLE_SKILL_LABELS: Record<string, string> = {
  submissions: 'Đề thi',
  reading_submissions: 'Đọc mở rộng',
  writing_submissions: 'Writing',
  structure_clinic_submissions: 'Cấu trúc câu',
  speaking_submissions: 'Speaking',
  speed_reading_attempts: 'Đọc nhanh',
  listening_redo_submissions: 'Nghe 2 bước',
  error_redo_tasks: 'Làm lại câu yếu',
};

export function useTeacherInboxData(params: {
  teacherId: string;
  workspace: WorkspaceSnapshot | null;
  onReloadWorkspace: (tables?: readonly string[]) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}) {
  const { teacherId, workspace, onReloadWorkspace, onNotify } = params;
  const [moduleData, setModuleData] =
    useState<TeacherInboxModuleData>(EMPTY_MODULE_DATA);
  const [openIssueReports, setOpenIssueReports] = useState<QuestionIssueReportRecord[]>([]);
  const [loadingModules, setLoadingModules] = useState(false);
  const [localReviewedMap, setLocalReviewedMap] = useState<Record<string, string>>(
    () => getLocalReviewedMap()
  );

  const lastFocusRefreshRef = useRef<number>(Date.now());
  const workspaceRef = useRef<WorkspaceSnapshot | null>(workspace);
  workspaceRef.current = workspace;
  const moduleDataRef = useRef<TeacherInboxModuleData>(moduleData);
  moduleDataRef.current = moduleData;

  const syncLocalMap = useCallback(() => {
    setLocalReviewedMap(getLocalReviewedMap());
  }, []);

  useEffect(() => {
    const onCustom = () => syncLocalMap();
    const onStorage = (e: StorageEvent) => {
      if (e.key === TEACHER_REVIEWED_IDS_KEY) syncLocalMap();
    };
    window.addEventListener(TEACHER_INBOX_REVIEW_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(TEACHER_INBOX_REVIEW_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, [syncLocalMap]);

  const [failedModules, setFailedModules] = useState<string[]>([]);
  const requests = useRef(new Map<string, symbol>());
  const refreshModuleData = useCallback(async (tables?: readonly string[]) => {
    const loaders: Record<string, () => Promise<Partial<TeacherInboxModuleData> & {
      reports?: QuestionIssueReportRecord[];
    }>> = {
      writing_submissions: async () => {
        const { tasks, submissions } = await fetchWritingQueue(teacherId);
        return { writingTasks: tasks, writingSubs: submissions };
      },
      speaking_submissions: async () => {
        const { tasks, submissions } = await fetchSpeakingQueue(teacherId);
        return { speakingTasks: tasks, speakingSubs: submissions };
      },
      speed_reading_tasks: async () => ({ speedTasks: await speedReadingService.fetchTeacherTasks(teacherId) }),
      speed_reading_attempts: async () => ({ speedAttempts: await speedReadingService.fetchTeacherAttempts() }),
      structure_clinic_submissions: async () => {
        const { clinics, submissions } = await structureClinicService.fetchTeacherClinicsWorkspace(teacherId);
        return { clinics, clinicSubs: submissions };
      },
      listening_redo_submissions: async () => ({ listeningRedos: await listeningRedoService.fetchTeacherTasks(teacherId) }),
      error_redo_tasks: async () => ({ errorRedos: await errorRedoService.fetchTeacherTasks(teacherId) }),
      issues: async () => ({ reports: await issueReportService.listTeacherReports({ statusFilter: 'open' }) }),
      receipts: async () => ({ feedbackReceipts: await feedbackReceiptService.fetchTeacherFeedbackReceipts() }),
    };
    setLoadingModules(true);
    await Promise.all((tables ?? Object.keys(loaders)).map(async table => {
      if (!loaders[table]) return;
      const token = Symbol();
      requests.current.set(table, token);
      try {
        const { reports, ...patch } = await loaders[table]();
        if (requests.current.get(table) !== token) return;
        if (reports) setOpenIssueReports(reports);
        else setModuleData(prev => ({ ...prev, ...patch }));
        setFailedModules(prev => prev.includes(table) ? prev.filter(t => t !== table) : prev);
      } catch (error) {
        if (requests.current.get(table) === token) {
          recordFailure('inbox', error);
          setFailedModules(prev => prev.includes(table) ? prev : [...prev, table]);
        }
      } finally {
        if (requests.current.get(table) === token) requests.current.delete(table);
      }
    }));
    syncLocalMap();
    setLoadingModules(requests.current.size > 0);
  }, [teacherId, syncLocalMap]);

  useEffect(() => {
    void refreshModuleData();
    return () => requests.current.clear();
  }, [refreshModuleData]);

  useEffect(() => {
    const unsub = inboxReviewService.subscribeToAllTeacherSubmissions((ev) => {
      if (ev.table === 'demo' || !(ev.table in TABLE_SKILL_LABELS)) {
        void onReloadWorkspace();
        void refreshModuleData();
      } else if (ev.table === 'submissions') {
        void onReloadWorkspace(['submissions', 'submission_answers', 'error_bank', 'student_tag_attempts', 'student_tag_mastery']);
      } else if (ev.table === 'reading_submissions') {
        void onReloadWorkspace(['reading_submissions']);
      } else {
        void refreshModuleData([ev.table]);
      }

      if (ev.eventType === 'INSERT' && ev.row) {
        const ws = workspaceRef.current;
        const md = moduleDataRef.current;
        const stuId =
          typeof ev.row.student_id === 'string' ? ev.row.student_id : '';
        const stuName =
          ws?.students.find((s) => s.id === stuId)?.name ?? 'Học sinh';

        let itemTitle = TABLE_SKILL_LABELS[ev.table] ?? 'Bài nộp mới';
        if (ev.table === 'submissions' && typeof ev.row.assignment_id === 'string') {
          itemTitle =
            ws?.assignments.find((a) => a.id === ev.row?.assignment_id)?.title ??
            itemTitle;
        } else if (
          ev.table === 'reading_submissions' &&
          typeof ev.row.section_id === 'string'
        ) {
          const sec = ws?.readingSections?.find(
            (s) => s.id === ev.row?.section_id
          );
          if (sec) itemTitle = `Đọc mở rộng · ${sec.title}`;
        } else if (
          ev.table === 'writing_submissions' &&
          typeof ev.row.task_id === 'string'
        ) {
          itemTitle =
            md.writingTasks.find((t) => t.id === ev.row?.task_id)?.title ??
            itemTitle;
        } else if (
          ev.table === 'structure_clinic_submissions' &&
          typeof ev.row.clinic_id === 'string'
        ) {
          const clinic = md.clinics.find((c) => c.id === ev.row?.clinic_id);
          if (clinic) itemTitle = `Cấu trúc: ${clinic.target_structure}`;
        } else if (
          ev.table === 'speaking_submissions' &&
          typeof ev.row.task_id === 'string'
        ) {
          itemTitle =
            md.speakingTasks.find((t) => t.id === ev.row?.task_id)?.title ??
            itemTitle;
        } else if (
          ev.table === 'speed_reading_attempts' &&
          typeof ev.row.task_id === 'string'
        ) {
          itemTitle =
            md.speedTasks.find((t) => t.id === ev.row?.task_id)?.title ??
            itemTitle;
        }
        onNotify(`📩 ${stuName} vừa nộp bài ${itemTitle}`, 'info');
      } else if (ev.table === 'demo') {
        onNotify('Có bài nộp mới từ học sinh vừa được đồng bộ!', 'info');
      }
    });

    const unsubReceipts = feedbackReceiptService.subscribeTeacherReceipts(() => {
      void refreshModuleData(['receipts']);
    });

    const onFocus = () => {
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < 30000) return;
      lastFocusRefreshRef.current = now;
      void onReloadWorkspace();
      void refreshModuleData();
    };
    window.addEventListener('focus', onFocus);

    return () => {
      unsub();
      unsubReceipts();
      window.removeEventListener('focus', onFocus);
    };
  }, [onReloadWorkspace, refreshModuleData, onNotify]);

  const allInboxItems = useMemo<UnifiedInboxItem[]>(() => {
    if (!workspace) return [];
    return buildUnifiedInboxItems({
      workspace,
      writingTasks: moduleData.writingTasks,
      writingSubs: moduleData.writingSubs,
      clinics: moduleData.clinics,
      clinicSubs: moduleData.clinicSubs,
      speakingTasks: moduleData.speakingTasks,
      speakingSubs: moduleData.speakingSubs,
      speedTasks: moduleData.speedTasks,
      speedAttempts: moduleData.speedAttempts,
      listeningRedos: moduleData.listeningRedos,
      errorRedos: moduleData.errorRedos,
      localReviewedMap,
    });
  }, [workspace, moduleData, localReviewedMap]);

  const realNeedsActionItems = useMemo(
    () =>
      allInboxItems.filter(
        (item) => !item.isDemoStudent && isNeedsTeacherAction(item.reviewState)
      ),
    [allInboxItems]
  );

  const pendingAuditSummary = useMemo(
    () =>
      auditPendingGradingSummary({
        items: allInboxItems.map((i) => ({
          ...i,
          isPendingAction: isNeedsTeacherAction(i.reviewState),
        })),
        openIssues: openIssueReports,
        students: workspace?.students,
        classes: workspace?.classes,
        classMembers: workspace?.classMembers,
      }),
    [allInboxItems, openIssueReports, workspace?.students, workspace?.classes, workspace?.classMembers]
  );

  const globalNeedsActionCount = pendingAuditSummary.totalPendingCount;
  const pendingReadingActionCount = pendingAuditSummary.pendingReadingCount;

  const markItemReviewed = useCallback(
    async (
      module: ReviewableInboxModule,
      submissionId: string,
      teacherFeedback?: string
    ) => {
      const nowIso = await inboxReviewService.markSubmissionTeacherReviewed(
        module,
        submissionId,
        teacherFeedback
      );
      syncLocalMap();
      if (module === 'speed_reading') {
        setModuleData((prev) => ({
          ...prev,
          speedAttempts: prev.speedAttempts.map((a) =>
            a.id === submissionId ? { ...a, teacher_reviewed_at: nowIso } : a
          ),
        }));
      } else if (module === 'listening_redo') {
        setModuleData((prev) => ({
          ...prev,
          listeningRedos: prev.listeningRedos.map((lr) =>
            lr.submission?.id === submissionId || lr.task.id === submissionId
              ? {
                  ...lr,
                  submission: lr.submission
                    ? { ...lr.submission, teacher_reviewed_at: nowIso }
                    : lr.submission,
                }
              : lr
          ),
        }));
      } else if (module === 'error_redo') {
        setModuleData((prev) => ({
          ...prev,
          errorRedos: prev.errorRedos.map((er) =>
            er.id === submissionId ? { ...er, teacher_reviewed_at: nowIso } : er
          ),
        }));
      }
      if (module === 'exam') await onReloadWorkspace(['submissions']);
      if (module === 'reading') await onReloadWorkspace(['reading_submissions']);
    },
    [onReloadWorkspace, syncLocalMap]
  );

  const batchMarkReviewed = useCallback(
    async (
      items: Array<{ module: ReviewableInboxModule; submissionId: string }>
    ) => {
      if (items.length === 0) return;
      const nowIso = await inboxReviewService.batchMarkTeacherReviewed(items);
      syncLocalMap();
      const srIds = new Set(
        items.filter((i) => i.module === 'speed_reading').map((i) => i.submissionId)
      );
      const lrIds = new Set(
        items
          .filter((i) => i.module === 'listening_redo')
          .map((i) => i.submissionId)
      );
      const erIds = new Set(
        items.filter((i) => i.module === 'error_redo').map((i) => i.submissionId)
      );
      if (srIds.size > 0 || lrIds.size > 0 || erIds.size > 0) {
        setModuleData((prev) => ({
          ...prev,
          speedAttempts: prev.speedAttempts.map((a) =>
            srIds.has(a.id) ? { ...a, teacher_reviewed_at: nowIso } : a
          ),
          listeningRedos: prev.listeningRedos.map((lr) =>
            (lr.submission?.id && lrIds.has(lr.submission.id)) ||
            lrIds.has(lr.task.id)
              ? {
                  ...lr,
                  submission: lr.submission
                    ? { ...lr.submission, teacher_reviewed_at: nowIso }
                    : lr.submission,
                }
              : lr
          ),
          errorRedos: prev.errorRedos.map((er) =>
            erIds.has(er.id) ? { ...er, teacher_reviewed_at: nowIso } : er
          ),
        }));
      }
      const tables = [];
      if (items.some(i => i.module === 'exam')) tables.push('submissions');
      if (items.some(i => i.module === 'reading')) tables.push('reading_submissions');
      if (tables.length) await onReloadWorkspace(tables);
    },
    [onReloadWorkspace, syncLocalMap]
  );

  const markFollowupSeen = useCallback(async (notificationId: string) => {
    const updated = await feedbackReceiptService.markTeacherSeenFollowup(
      notificationId
    );
    if (updated) {
      setModuleData((prev) => ({
        ...prev,
        feedbackReceipts: prev.feedbackReceipts.map((r) =>
          r.id === updated.id ? updated : r
        ),
      }));
    }
  }, []);

  const unseenFollowupQuestions = useMemo(
    () =>
      moduleData.feedbackReceipts.filter(
        (r) =>
          r.student_reaction === 'has_question' && !r.teacher_seen_followup_at
      ),
    [moduleData.feedbackReceipts]
  );

  return {
    moduleData,
    loadingModules,
    failedModules: failedModules.map(key => ({
      key,
      label: TABLE_SKILL_LABELS[key] ?? (key === 'issues' ? 'Báo lỗi' : key === 'receipts' ? 'Phản hồi' : 'Bài đọc nhanh'),
    })),
    allInboxItems,
    realNeedsActionItems,
    openIssueReports,
    openIssuesCount: openIssueReports.length,
    feedbackReceipts: moduleData.feedbackReceipts,
    unseenFollowupQuestions,
    markFollowupSeen,
    globalNeedsActionCount,
    pendingReadingActionCount,
    pendingCountByStudentId: pendingAuditSummary.pendingCountByStudentId,
    pendingGroupsByStudent: pendingAuditSummary.groupsByStudent,
    refreshModuleData,
    markItemReviewed,
    batchMarkReviewed,
  };
}
