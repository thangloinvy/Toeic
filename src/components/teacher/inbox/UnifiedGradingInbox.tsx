import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ClipboardCheck,
  Copy,
  FileCheck2,
  Flag,
  Headphones,
  Inbox,
  LayoutGrid,
  Mic,
  PenTool,
  RefreshCw,
  Search,
  Stethoscope,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  AssignmentTrack,
  ClassRecord,
  ErrorBankRecord,
  ErrorTag,
  ListeningRedoWithSubmission,
  PROGRESS_STATUS_META,
  ScoreCheckpointRecord,
  SpeakingSubmissionRecord,
  SpeakingTaskRecord,
  SpeedReadingAttemptRecord,
  SpeedReadingTaskRecord,
  StructureClinicRecord,
  StructureClinicSubmissionRecord,
  VocabCardRecord,
  WorkspaceSnapshot,
  WritingSubmissionRecord,
  WritingTaskRecord,
} from '../../../types';
import type { ClassroomProgressStatus, TeacherTab } from '../../../types';
import { speedReadingService } from '../../../services/modules/speedReadingService';
import { writingService } from '../../../services/modules/writingService';
import { speakingService } from '../../../services/modules/speakingService';
import { structureClinicService } from '../../../services/modules/structureClinicService';
import { issueReportService } from '../../../services/modules/issueReportService';
import {
  listeningRedoService,
  summarizeListeningRedoStats,
} from '../../../services/modules/listeningRedoService';
import { evaluateTaskForClassMatrix } from '../../../services/modules/classTrackService';
import { buildStudentHubLink } from '../../../utils/routing';
import { formatScaledScoreLabel } from '../../../utils/examScoringEngine';
import { AnalyzedAnswerRow } from '../../../utils/reporting';
import { formatDateVi } from '../../../utils/srs';
import { ConfirmModal } from '../../ui/ConfirmModal';
import { Modal } from '../../ui/Modal';
import { SubmissionReportView } from '../SubmissionReportView';
import { TeacherIssueReportsPanel } from './TeacherIssueReportsPanel';
import { FilteredEmptyBanner } from '../layout/FilteredEmptyBanner';
import {
  LucianBreadcrumb,
  LucianElasticTabs,
  LucianFilterTimeline,
  LucianPagination,
  LucianTimelineFilter,
  LucianTimelineItem,
} from '../../ui/lucian';

interface UnifiedGradingInboxProps {
  teacherId: string;
  workspace: WorkspaceSnapshot;
  selectedClassId: string | 'all';
  selectedTrack: AssignmentTrack | 'all';
  onClearFilters: () => void;
  onNavigateTab: (tab: TeacherTab) => void;
  onOpenWritingClinic?: () => void;
  onRefresh: () => void;
  onMarkReviewed: (submissionId: string) => Promise<void>;
  onDeleteSubmission?: (submissionId: string) => Promise<void>;
  onUpdateErrorItem: (id: string, patch: Partial<ErrorBankRecord>) => Promise<void>;
  onCreateErrorItemFromRow: (
    studentId: string,
    row: AnalyzedAnswerRow,
    tag?: ErrorTag
  ) => Promise<void>;
  onSaveVocabCard?: (
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string }
  ) => Promise<void>;
  onPendingTotalChange?: (count: number) => void;
  initialViewMode?: 'inbox' | 'matrix' | 'issues';
  onInitialViewModeConsumed?: () => void;
  onOpenIssuesCountChange?: (count: number) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

type InboxSkillType =
  | 'exam'
  | 'listening_redo'
  | 'writing'
  | 'structure_clinic'
  | 'speaking'
  | 'speed_reading'
  | 'reading';
type InboxFilterChip = 'pending' | 'all' | InboxSkillType;

interface UnifiedInboxRow {
  id: string;
  skill: InboxSkillType;
  targetTab: TeacherTab;
  studentId: string;
  studentName: string;
  track: string;
  title: string;
  submittedAt: string;
  needsGrading: boolean;
  status: ClassroomProgressStatus;
  scoreLabel: string;
  warningLabel?: string | null;
  examSubmissionId?: string;
  examRawStatus?: string;
  listeningRedoRecord?: ListeningRedoWithSubmission;
}

const SKILL_BADGE_META: Record<
  InboxSkillType,
  { label: string; icon: React.ComponentType<{ className?: string }>; cls: string }
> = {
  exam: { label: 'Đề thi', icon: FileCheck2, cls: 'bg-slate-100 text-slate-700' },
  listening_redo: {
    label: 'Nghe 2 bước',
    icon: Headphones,
    cls: 'bg-indigo-50 text-indigo-800',
  },
  writing: { label: 'Writing', icon: PenTool, cls: 'bg-indigo-50 text-indigo-700' },
  structure_clinic: {
    label: 'Cấu trúc câu',
    icon: Stethoscope,
    cls: 'bg-teal-50 text-teal-800',
  },
  speaking: { label: 'Speaking', icon: Mic, cls: 'bg-rose-50 text-rose-700' },
  speed_reading: { label: 'Đọc nhanh', icon: Zap, cls: 'bg-amber-50 text-amber-800' },
  reading: { label: 'Đọc sách', icon: BookOpen, cls: 'bg-emerald-50 text-emerald-700' },
};

export const UnifiedGradingInbox: React.FC<UnifiedGradingInboxProps> = ({
  teacherId,
  workspace,
  selectedClassId,
  selectedTrack,
  onClearFilters,
  onNavigateTab,
  onOpenWritingClinic,
  onRefresh,
  onMarkReviewed,
  onDeleteSubmission,
  onUpdateErrorItem,
  onCreateErrorItemFromRow,
  onSaveVocabCard,
  onPendingTotalChange,
  initialViewMode,
  onInitialViewModeConsumed,
  onOpenIssuesCountChange,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'inbox' | 'matrix' | 'issues'>(
    initialViewMode ?? 'inbox'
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
  const [filterChip, setFilterChip] = useState<InboxFilterChip>('pending');
  const [inboxPage, setInboxPage] = useState(1);
  const [selectedExamSubmissionId, setSelectedExamSubmissionId] = useState<
    string | null
  >(null);
  const [deleteExamSubTarget, setDeleteExamSubTarget] = useState<string | null>(
    null
  );

  // Module datasets
  const [writingTasks, setWritingTasks] = useState<WritingTaskRecord[]>([]);
  const [writingSubs, setWritingSubs] = useState<WritingSubmissionRecord[]>([]);
  const [speakingTasks, setSpeakingTasks] = useState<SpeakingTaskRecord[]>([]);
  const [speakingSubs, setSpeakingSubs] = useState<SpeakingSubmissionRecord[]>([]);
  const [speedTasks, setSpeedTasks] = useState<SpeedReadingTaskRecord[]>([]);
  const [speedAttempts, setSpeedAttempts] = useState<SpeedReadingAttemptRecord[]>(
    []
  );
  const [clinics, setClinics] = useState<StructureClinicRecord[]>([]);
  const [clinicSubs, setClinicSubs] = useState<StructureClinicSubmissionRecord[]>([]);
  const [listeningRedos, setListeningRedos] = useState<ListeningRedoWithSubmission[]>([]);
  const [selectedListeningRedo, setSelectedListeningRedo] =
    useState<ListeningRedoWithSubmission | null>(null);
  const [loadingModules, setLoadingModules] = useState(false);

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
    'all' | 'writing_clinic' | 'speaking' | 'speed_reading' | 'exam' | 'reading' | 'listening_redo'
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

  const loadModuleSubmissions = useCallback(async () => {
    setLoadingModules(true);
    try {
      const [wRes, spkRes, srTasks, srAtt, clinicRes, lrList] = await Promise.all([
        writingService.fetchTeacherWritingWorkspace(teacherId).catch(() => ({
          tasks: [],
          submissions: [],
          errorTags: [],
          commentBank: [],
        })),
        speakingService.fetchTeacherSpeakingWorkspace(teacherId).catch(() => ({
          tasks: [],
          submissions: [],
        })),
        speedReadingService.fetchTeacherTasks(teacherId).catch(() => []),
        speedReadingService.fetchTeacherAttempts().catch(() => []),
        structureClinicService.fetchTeacherClinicsWorkspace(teacherId).catch(() => ({
          clinics: [],
          submissions: [],
        })),
        listeningRedoService.fetchTeacherTasks(teacherId).catch(() => []),
      ]);
      setWritingTasks(wRes.tasks);
      setWritingSubs(wRes.submissions);
      setSpeakingTasks(spkRes.tasks);
      setSpeakingSubs(spkRes.submissions);
      setSpeedTasks(srTasks);
      setSpeedAttempts(srAtt);
      setClinics(clinicRes.clinics);
      setClinicSubs(clinicRes.submissions);
      setListeningRedos(lrList);
    } finally {
      setLoadingModules(false);
    }
  }, [teacherId]);

  useEffect(() => {
    void loadModuleSubmissions();
  }, [loadModuleSubmissions, workspace.submissions.length]);

  const studentMap = useMemo(
    () => new Map(workspace.students.map((s) => [s.id, s])),
    [workspace.students]
  );
  const classMap = useMemo(
    () => new Map((workspace.classes ?? []).map((c) => [c.id, c])),
    [workspace.classes]
  );
  const classMemberStudentIds = useMemo(() => {
    if (selectedClassId === 'all') return null;
    return new Set(
      (workspace.classMembers ?? [])
        .filter((m) => m.class_id === selectedClassId)
        .map((m) => m.student_id)
    );
  }, [workspace.classMembers, selectedClassId]);

  // Build unified multi-skill rows
  const allRows = useMemo<UnifiedInboxRow[]>(() => {
    const out: UnifiedInboxRow[] = [];

    // 1. Standard Exams
    const assignMap = new Map(workspace.assignments.map((a) => [a.id, a]));
    for (const s of workspace.submissions) {
      const a = assignMap.get(s.assignment_id);
      const stu = studentMap.get(s.student_id);
      if (!stu) continue;
      const status: ClassroomProgressStatus =
        s.status === 'reviewed'
          ? 'completed'
          : s.status === 'needs_redo'
            ? 'needs_redo'
            : 'submitted_pending';
      const scaledText = formatScaledScoreLabel({
        track: a?.track,
        score_scale_type: s.score_scale_type,
        scaled_score: s.scaled_score,
        score_correct: s.score_correct,
        score_total: s.score_total,
      });
      out.push({
        id: `exam-${s.id}`,
        skill: 'exam',
        targetTab: 'submissions',
        studentId: stu.id,
        studentName: stu.name,
        track: a?.track ?? 'toeic',
        title: a?.title ?? 'Bài kiểm tra',
        submittedAt: s.submitted_at,
        needsGrading: s.status === 'submitted',
        status,
        scoreLabel: `${s.score_correct}/${s.score_total}${
          scaledText ? ` · ${scaledText}` : ''
        }`,
        warningLabel:
          s.tab_switch_count > 0 ? `Rời tab ${s.tab_switch_count}x` : null,
        examSubmissionId: s.id,
        examRawStatus: s.status,
      });
    }

    // 2. Writing
    const wTaskMap = new Map(writingTasks.map((t) => [t.id, t]));
    for (const w of writingSubs) {
      const task = wTaskMap.get(w.task_id);
      const stu = studentMap.get(w.student_id);
      if (!stu || !task) continue;
      const risk = w.draft1_telemetry?.ai_risk_level;
      out.push({
        id: `writing-${w.id}`,
        skill: 'writing',
        targetTab: 'writing',
        studentId: stu.id,
        studentName: stu.name,
        track: task.track,
        title: task.title,
        submittedAt:
          w.draft2_submitted_at || w.draft1_submitted_at || w.updated_at,
        needsGrading: w.workflow_status === 'submitted_pending',
        status: w.workflow_status,
        scoreLabel:
          typeof w.criteria_scores?.overall_band === 'number'
            ? `Band ${w.criteria_scores.overall_band.toFixed(1)} · ${w.draft2_word_count ?? w.draft1_word_count} từ`
            : `${w.draft1_word_count} từ`,
        warningLabel:
          risk === 'high'
            ? 'Cảnh báo AI Đỏ'
            : risk === 'medium'
              ? 'Nghi vấn AI Vàng'
              : null,
      });
    }

    // 2b. Structure Clinics (Writing Studio)
    const clinicMap = new Map(clinics.map((c) => [c.id, c]));
    for (const cs of clinicSubs) {
      const clinic = clinicMap.get(cs.clinic_id);
      const stu = studentMap.get(cs.student_id);
      if (!stu || !clinic) continue;
      out.push({
        id: `clinic-${cs.id}`,
        skill: 'structure_clinic',
        targetTab: 'writing',
        studentId: stu.id,
        studentName: stu.name,
        track: clinic.track,
        title: `${clinic.target_structure} (${clinic.title})`,
        submittedAt: cs.submitted_at || cs.updated_at,
        needsGrading: cs.workflow_status === 'submitted_pending',
        status: cs.workflow_status,
        scoreLabel: `${cs.student_sentences?.length ?? 0} câu tự viết · Bài tập ${cs.guided_score_correct}/${cs.guided_score_total}`,
        warningLabel:
          (cs.anti_cheat_telemetry?.blocked_paste_count ?? 0) > 0
            ? `Chặn Paste ${cs.anti_cheat_telemetry.blocked_paste_count}x`
            : null,
      });
    }

    // 3. Speaking & Shadowing
    const spkTaskMap = new Map(speakingTasks.map((t) => [t.id, t]));
    for (const sp of speakingSubs) {
      const task = spkTaskMap.get(sp.task_id);
      const stu = studentMap.get(sp.student_id);
      if (!stu || !task) continue;
      out.push({
        id: `speaking-${sp.id}`,
        skill: 'speaking',
        targetTab: 'speaking',
        studentId: stu.id,
        studentName: stu.name,
        track: task.track,
        title: task.title,
        submittedAt: sp.latest_submitted_at || sp.updated_at,
        needsGrading: sp.workflow_status === 'submitted_pending',
        status: sp.workflow_status,
        scoreLabel:
          typeof sp.rubric_scores?.overall_band === 'number'
            ? `Band ${sp.rubric_scores.overall_band.toFixed(1)}`
            : typeof sp.rubric_scores?.shadowing_match_pct === 'number'
              ? `${sp.rubric_scores.shadowing_match_pct}% Shadowing`
              : `${sp.attempts.length} lượt thu`,
      });
    }

    // 4. Speed Reading
    const srTaskMap = new Map(speedTasks.map((t) => [t.id, t]));
    for (const att of speedAttempts) {
      const stu = studentMap.get(att.student_id);
      const task = srTaskMap.get(att.task_id);
      if (!stu) continue;
      out.push({
        id: `sr-${att.id}`,
        skill: 'speed_reading',
        targetTab: 'speed-reading',
        studentId: stu.id,
        studentName: stu.name,
        track: task?.track ?? 'general',
        title: att.task_title || task?.title || 'Bài Đọc nhanh',
        submittedAt: att.created_at,
        needsGrading: false,
        status: 'completed',
        scoreLabel: `${att.wpm_score ?? '—'} WPM · ${att.comprehension_pct}% hiểu`,
        warningLabel: att.is_suspicious_wpm ? 'WPM >600 nghi đọc lướt' : null,
      });
    }

    // 5. Extensive Reading
    const rSecMap = new Map(
      (workspace.readingSections ?? []).map((s) => [s.id, s])
    );
    const rBookMap = new Map(
      (workspace.readingBooks ?? []).map((b) => [b.id, b])
    );
    const rActs = workspace.readingActivities ?? [];
    for (const rsub of workspace.readingSubmissions ?? []) {
      const stu = studentMap.get(rsub.student_id);
      const sec = rSecMap.get(rsub.section_id);
      if (!stu || !sec) continue;
      const book = rBookMap.get(sec.book_id);
      const needsTeacher = rActs.some(
        (a) => a.section_id === sec.id && a.grading_mode === 'teacher_review'
      );
      const isPending = rsub.status === 'submitted' && needsTeacher;
      out.push({
        id: `read-${rsub.id}`,
        skill: 'reading',
        targetTab: 'reading',
        studentId: stu.id,
        studentName: stu.name,
        track: 'general',
        title: `${book?.title ?? 'Reading'} · ${sec.title}`,
        submittedAt: rsub.submitted_at || rsub.updated_at,
        needsGrading: isPending,
        status: isPending
          ? 'submitted_pending'
          : rsub.status === 'reviewed'
            ? 'completed'
            : 'completed',
        scoreLabel: `${rsub.auto_score ?? 0}/${rsub.auto_total ?? 0} tự động`,
      });
    }

    // 6. Listening 2-Step Redos
    for (const lr of listeningRedos) {
      const stu = studentMap.get(lr.task.student_id);
      if (!stu) continue;
      const st = summarizeListeningRedoStats(lr);
      const isDone = lr.task.workflow_status === 'completed';
      out.push({
        id: `lr-${lr.task.id}`,
        skill: 'listening_redo',
        targetTab: 'submissions',
        studentId: stu.id,
        studentName: stu.name,
        track: lr.task.track || 'toeic',
        title: lr.task.title,
        submittedAt: lr.submission?.updated_at || lr.task.created_at,
        needsGrading: false,
        status: isDone ? 'completed' : 'needs_redo',
        scoreLabel: `${st.completedCount}/${st.totalCount} câu · Nghe TB ${st.avgAudioReplays}x · Đúng lần 1 B2: ${st.firstTryCorrectCount}/${st.totalCount}`,
        warningLabel:
          st.cleanRetryItemCount > 0
            ? `${st.cleanRetryItemCount} câu chép lại tự lực`
            : null,
        listeningRedoRecord: lr,
      });
    }

    return out.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  }, [
    workspace.assignments,
    workspace.submissions,
    workspace.readingSections,
    workspace.readingBooks,
    workspace.readingActivities,
    workspace.readingSubmissions,
    writingTasks,
    writingSubs,
    speakingTasks,
    speakingSubs,
    speedTasks,
    speedAttempts,
    clinics,
    clinicSubs,
    listeningRedos,
    studentMap,
  ]);

  const totalPendingGlobal = useMemo(
    () => allRows.filter((r) => r.needsGrading).length,
    [allRows]
  );

  useEffect(() => {
    onPendingTotalChange?.(totalPendingGlobal);
  }, [totalPendingGlobal, onPendingTotalChange]);

  const contextFilteredRows = useMemo(() => {
    return allRows.filter((r) => {
      if (classMemberStudentIds && !classMemberStudentIds.has(r.studentId)) {
        return false;
      }
      if (
        selectedTrack !== 'all' &&
        selectedTrack !== 'speed_reading' &&
        r.track !== 'general' &&
        r.track !== selectedTrack
      ) {
        return false;
      }
      return true;
    });
  }, [allRows, classMemberStudentIds, selectedTrack]);

  const visibleRows = useMemo(() => {
    if (filterChip === 'pending') {
      return contextFilteredRows.filter((r) => r.needsGrading);
    }
    if (filterChip === 'all') {
      return contextFilteredRows;
    }
    return contextFilteredRows.filter((r) => r.skill === filterChip);
  }, [contextFilteredRows, filterChip]);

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
      (s) => !s.is_demo_account && memberIds.has(s.id)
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
    if (!matrixClass) return [];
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
          const latest = workspace.submissions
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
          const sub = (workspace.readingSubmissions ?? []).find(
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
    matrixClass,
    matrixStudents,
    includeIndividualTasks,
    workspace.assignments,
    workspace.submissions,
    workspace.readingBooks,
    workspace.readingSections,
    workspace.readingActivities,
    workspace.readingSubmissions,
    writingTasks,
    writingSubs,
    speakingTasks,
    speakingSubs,
    speedTasks,
    speedAttempts,
    clinics,
    clinicSubs,
    listeningRedos,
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
    Math.ceil(visibleRows.length / INBOX_PAGE_SIZE)
  );
  const safeInboxPage = Math.min(inboxPage, totalInboxPages);
  const pagedInboxRows = useMemo(
    () =>
      visibleRows.slice(
        (safeInboxPage - 1) * INBOX_PAGE_SIZE,
        safeInboxPage * INBOX_PAGE_SIZE
      ),
    [visibleRows, safeInboxPage]
  );

  useEffect(() => {
    setInboxPage(1);
  }, [filterChip, selectedClassId, selectedTrack]);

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
  const selectedExamSub = selectedExamSubmissionId
    ? workspace.submissions.find((s) => s.id === selectedExamSubmissionId) ?? null
    : null;

  if (selectedExamSub) {
    const assignment = workspace.assignments.find(
      (a) => a.id === selectedExamSub.assignment_id
    );
    const student = workspace.students.find(
      (s) => s.id === selectedExamSub.student_id
    );
    if (assignment && student) {
      return (
        <div className="space-y-4">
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
          <SubmissionReportView
            submission={selectedExamSub}
            assignment={assignment}
            student={student}
            questions={workspace.questions.filter(
              (q) => q.assignment_id === selectedExamSub.assignment_id
            )}
            workspaceQuestions={workspace.questions}
            answers={workspace.submissionAnswers.filter(
              (sa) => sa.submission_id === selectedExamSub.id
            )}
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
            onNotify={(m) => onNotify(m)}
          />
        </div>
      );
    }
  }

  return (
    <div className="space-y-5">
      {/* Header + Mode Switcher */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Inbox className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900">
              Hộp thư Chấm bài Hợp nhất &amp; Ma trận Tiến độ Lớp
            </h1>
            <p className="text-xs text-slate-500">
              {totalPendingGlobal > 0
                ? `Đang có ${totalPendingGlobal} bài chờ chấm trên toàn bộ Đề thi, Writing, Speaking & Đọc sách.`
                : 'Toàn bộ bài nộp đa kỹ năng đang đồng bộ tự động.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LucianElasticTabs
            size="sm"
            items={[
              {
                id: 'inbox' as const,
                label: 'Hộp thư chấm bài',
                icon: ClipboardCheck,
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

          <button
            type="button"
            onClick={() => {
              onRefresh();
              void loadModuleSubmissions();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingModules ? 'animate-spin' : ''}`}
            />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* ===================== VIEW 1: UNIFIED INBOX (#271 Filter Timeline) ===================== */}
      {viewMode === 'inbox' ? (
        <div className="space-y-3.5">
          {visibleRows.length === 0 &&
          (selectedClassId !== 'all' || selectedTrack !== 'all') ? (
            <FilteredEmptyBanner
              selectedClassId={selectedClassId}
              selectedTrack={selectedTrack}
              classes={workspace.classes}
              entityLabel="bài nộp"
              onResetFilters={onClearFilters}
            />
          ) : (
            (() => {
              const useSmoothInlineFilter = contextFilteredRows.length <= 35;
              const sourceRows = useSmoothInlineFilter
                ? contextFilteredRows
                : pagedInboxRows;

              const filters: LucianTimelineFilter<InboxFilterChip>[] = [
                {
                  id: 'pending',
                  label: 'Cần chấm ngay',
                  count: contextFilteredRows.filter((r) => r.needsGrading).length,
                },
                {
                  id: 'all',
                  label: 'Tất cả',
                  count: contextFilteredRows.length,
                },
                { id: 'exam', label: 'Đề thi' },
                { id: 'listening_redo', label: 'Nghe 2 bước' },
                { id: 'writing', label: 'Writing' },
                { id: 'structure_clinic', label: 'Cấu trúc câu' },
                { id: 'speaking', label: 'Speaking' },
                { id: 'speed_reading', label: 'Đọc nhanh' },
                { id: 'reading', label: 'Đọc mở rộng' },
              ];

              const timelineItems: LucianTimelineItem<InboxFilterChip>[] =
                sourceRows.map((row) => {
                  const skillMeta = SKILL_BADGE_META[row.skill];
                  const statusMeta = PROGRESS_STATUS_META[row.status];
                  const stuClasses = (workspace.classMembers ?? [])
                    .filter((m) => m.student_id === row.studentId)
                    .map((m) => classMap.get(m.class_id))
                    .filter((c): c is ClassRecord => Boolean(c && !c.is_archived));
                  const clsNames = stuClasses.map((c) => c.name).slice(0, 2).join(', ');

                  return {
                    id: row.id,
                    categories: row.needsGrading
                      ? [row.skill, 'pending']
                      : [row.skill],
                    title: `${row.studentName}${clsNames ? ` (${clsNames})` : ''} — ${row.title}`,
                    subtitle: `${skillMeta.label} · ${row.scoreLabel}${
                      row.warningLabel ? ` · ⚠ ${row.warningLabel}` : ''
                    }`,
                    timestamp: formatDateVi(row.submittedAt),
                    badge: statusMeta.label,
                    badgeClass: statusMeta.badgeClass,
                    isNew: row.needsGrading,
                    actionLabel: row.needsGrading ? 'Chấm ngay' : 'Xem bài',
                    onAction: () => {
                      if (
                        row.skill === 'listening_redo' &&
                        row.listeningRedoRecord
                      ) {
                        setSelectedListeningRedo(row.listeningRedoRecord);
                      } else if (row.skill === 'exam' && row.examSubmissionId) {
                        setSelectedExamSubmissionId(row.examSubmissionId);
                        if (row.examRawStatus === 'submitted') {
                          void onMarkReviewed(row.examSubmissionId);
                        }
                      } else if (
                        row.skill === 'structure_clinic' &&
                        onOpenWritingClinic
                      ) {
                        onOpenWritingClinic();
                      } else {
                        onNavigateTab(row.targetTab);
                      }
                    },
                    secondaryAction:
                      row.skill === 'exam' &&
                      row.examSubmissionId &&
                      onDeleteSubmission ? (
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteExamSubTarget(row.examSubmissionId!)
                          }
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="Xóa lượt nộp này"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : null,
                  };
                });

              return (
                <>
                  <LucianFilterTimeline
                    filters={filters}
                    activeFilter={filterChip}
                    onFilterChange={setFilterChip}
                    items={timelineItems}
                    emptyMessage={
                      filterChip === 'pending'
                        ? 'Tuyệt vời! Không còn bài nào chờ chấm ở mục này.'
                        : 'Chưa có bài nộp nào ở phân hệ này.'
                    }
                  />

                  {!useSmoothInlineFilter && totalInboxPages > 1 ? (
                    <div className="flex justify-center pt-1">
                      <LucianPagination
                        currentPage={safeInboxPage}
                        totalPages={totalInboxPages}
                        onPageChange={setInboxPage}
                      />
                    </div>
                  ) : null}
                </>
              );
            })()
          )}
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
          </div>
        ) : null}
      </Modal>
    </div>
  );
};
