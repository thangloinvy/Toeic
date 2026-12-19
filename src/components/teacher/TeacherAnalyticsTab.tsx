import React, { useEffect, useMemo, useState } from 'react';
import { generateUniqueSixDigitStudentPin } from '../../utils/pinGenerator';
import {
  AlertCircle,
  Award,
  Copy,
  Edit3,
  FileSpreadsheet,
  Headphones,
  MessageSquareShare,
  Mic,
  PenTool,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Send,
  Target,
  Trash2,
  TrendingUp,
  UserPlus,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AssignmentTrack,
  DEFAULT_WRITING_ERROR_TAGS,
  DrillPresetConfig,
  SPEAKING_NOTE_CATEGORY_META,
  ScoreCheckpointRecord,
  SpeakingNoteCategory,
  SpeakingSubmissionRecord,
  SpeedReadingAttemptRecord,
  SpeedReadingTaskRecord,
  ListeningRedoWithSubmission,
  StudentRecord,
  TRACK_META,
  TeacherTab,
  ToeicPart,
  WorkspaceSnapshot,
  WritingSubmissionRecord,
  getClassColorOption,
  isTestStudentAccount,
} from '../../types';
import { Suspense } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { ModalLoadingSkeleton } from '../ui/Skeleton';
import { KpiBentoCard, SpotlightCard } from '../ui/magic';
import { dataService } from '../../services/dataService';
import { speedReadingService } from '../../services/modules/speedReadingService';
import { countEnglishWords } from '../../utils/speedReadingEngine';
import { ConfirmModal } from '../ui/ConfirmModal';

const StudentDiagnosticReportModal = lazyWithRetry(
  () =>
    import('./StudentDiagnosticReportModal').then((m) => ({
      default: m.StudentDiagnosticReportModal,
    })),
  'StudentDiagnosticReportModal',
);
import { writingService } from '../../services/modules/writingService';
import { speakingService } from '../../services/modules/speakingService';
import {
  listeningRedoService,
  summarizeListeningRedoStats,
} from '../../services/modules/listeningRedoService';
import { SpeedReadingProgressChart } from '../speed-reading/SpeedReadingProgressChart';
import {
  buildStudentOverallZaloReport,
  computeGlobalErrorTagStats,
} from '../../utils/reporting';
import {
  buildMilestoneZaloSummary,
  buildStudentProgressSummaryFromWorkspace,
  calculateStudentProgress,
} from '../../utils/progressEngine';
import { formatDateVi, getTodayDateString } from '../../utils/srs';
import {
  buildStudentTrackGoals,
  resolveStudentActiveTracks,
} from '../../utils/studentGoalProfile';
import { MultiTrackRoadmapSection } from '../MultiTrackRoadmapSection';
import { UpdateMilestoneModal } from '../UpdateMilestoneModal';
import { Modal } from '../ui/Modal';
import { WeaknessPrescriptionSection } from './WeaknessPrescriptionSection';
import { StudentTrackProfileModal } from './classes/StudentTrackProfileModal';

interface TeacherAnalyticsTabProps {
  workspace: WorkspaceSnapshot;
  teacherId?: string;
  selectedClassId?: string | 'all';
  selectedTrack?: AssignmentTrack | 'all';
  focusedStudentId?: string | null;
  onReloadWorkspace?: () => Promise<void>;
  onUpsertStudent: (
    student: Omit<StudentRecord, 'id' | 'created_at'> & { id?: string }
  ) => Promise<void>;
  onAddCheckpoint: (cp: Omit<ScoreCheckpointRecord, 'id'>) => Promise<void>;
  onCreateDrillFromPreset?: (preset: DrillPresetConfig) => void;
  onInspectPartErrors?: (part: ToeicPart) => void;
  onNavigateTab?: (tab: TeacherTab) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const TeacherAnalyticsTab: React.FC<TeacherAnalyticsTabProps> = ({
  workspace,
  teacherId,
  selectedClassId = 'all',
  selectedTrack = 'all',
  focusedStudentId = null,
  onReloadWorkspace,
  onUpsertStudent,
  onAddCheckpoint,
  onCreateDrillFromPreset,
  onInspectPartErrors,
  onNavigateTab,
  onNotify,
}) => {
  const realStudents = useMemo(() => {
    const base = workspace.students.filter((s) => !isTestStudentAccount(s));
    return base.filter((s) => {
      if (selectedClassId !== 'all') {
        const inClass = (workspace.classMembers ?? []).some(
          (m) => m.class_id === selectedClassId && m.student_id === s.id
        );
        if (!inClass) return false;
      }
      if (
        selectedTrack !== 'all' &&
        selectedTrack !== 'speed_reading' &&
        s.active_tracks &&
        s.active_tracks.length > 0 &&
        !s.active_tracks.includes(selectedTrack)
      ) {
        return false;
      }
      return true;
    });
  }, [workspace.students, workspace.classMembers, selectedClassId, selectedTrack]);

  const demoStudents = useMemo(
    () => workspace.students.filter((s) => isTestStudentAccount(s)),
    [workspace.students]
  );

  const visibleDefaultPool = realStudents.length > 0 ? realStudents : workspace.students;

  const [selectedStudentId, setSelectedStudentId] = useState(
    focusedStudentId || (visibleDefaultPool[0]?.id ?? '')
  );

  useEffect(() => {
    if (focusedStudentId) {
      setSelectedStudentId(focusedStudentId);
    }
  }, [focusedStudentId]);
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [trackProfileModal, setTrackProfileModal] = useState<{
    open: boolean;
    student: StudentRecord | null;
  }>({ open: false, student: null });
  const [cpModalOpen, setCpModalOpen] = useState(false);
  const [zaloModalOpen, setZaloModalOpen] = useState(false);
  const [diagnosticReportOpen, setDiagnosticReportOpen] = useState(false);
  const [milestoneModal, setMilestoneModal] = useState<{
    open: boolean;
    tab: 'session' | 'config';
  }>({ open: false, tab: 'session' });
  const [speedReadingAttempts, setSpeedReadingAttempts] = useState<
    SpeedReadingAttemptRecord[]
  >([]);
  const [speedReadingLoading, setSpeedReadingLoading] = useState(false);
  const [speedReadingError, setSpeedReadingError] = useState<string | null>(null);
  const [readingWpmError, setReadingWpmError] = useState<string | null>(null);
  const [classWpmSummary, setClassWpmSummary] = useState<{
    speedCount: number;
    readingCount: number;
    countsByStudent: Record<string, { speed: number; reading: number }>;
  } | null>(null);
  const [srReloadNonce, setSrReloadNonce] = useState(0);
  const [extraReadingWpmSamples, setExtraReadingWpmSamples] = useState<
    Array<{
      student_id: string;
      reading_wpm: number;
      reading_duration_seconds?: number;
      book_title?: string;
      section_title?: string;
      recorded_at?: string;
    }>
  >([]);
  const [speedReadingTasks, setSpeedReadingTasks] = useState<SpeedReadingTaskRecord[]>([]);
  const [srModalOpen, setSrModalOpen] = useState(false);
  const [srEditingAttempt, setSrEditingAttempt] = useState<SpeedReadingAttemptRecord | null>(null);
  const [srTaskId, setSrTaskId] = useState('');
  const [srContext, setSrContext] = useState<'homework' | 'self_practice'>('homework');
  const [srReadingSec, setSrReadingSec] = useState('');
  const [srWpm, setSrWpm] = useState('');
  const [srPacerWpm, setSrPacerWpm] = useState('');
  const [srCompCorrect, setSrCompCorrect] = useState('0');
  const [srCompTotal, setSrCompTotal] = useState('0');
  const [srScanCorrect, setSrScanCorrect] = useState('0');
  const [srScanTotal, setSrScanTotal] = useState('0');
  const [srSaving, setSrSaving] = useState(false);
  const [srDeleteTarget, setSrDeleteTarget] = useState<SpeedReadingAttemptRecord | null>(null);
  const [writingSubmissions, setWritingSubmissions] = useState<
    WritingSubmissionRecord[]
  >([]);
  const [speakingSubmissions, setSpeakingSubmissions] = useState<
    SpeakingSubmissionRecord[]
  >([]);
  const [listeningRedos, setListeningRedos] = useState<
    ListeningRedoWithSubmission[]
  >([]);

  const student =
    workspace.students.find((s) => s.id === selectedStudentId) ?? visibleDefaultPool[0];

  useEffect(() => {
    if (!student?.id) {
      setSpeedReadingAttempts([]);
      setExtraReadingWpmSamples([]);
      setSpeedReadingError(null);
      setReadingWpmError(null);
      setClassWpmSummary(null);
      setWritingSubmissions([]);
      setSpeakingSubmissions([]);
      setListeningRedos([]);
      return;
    }
    let active = true;
    setSpeedReadingLoading(true);
    setSpeedReadingError(null);
    setReadingWpmError(null);
    setExtraReadingWpmSamples([]);
    setClassWpmSummary(null);
    const speedPromise = speedReadingService
      .fetchTeacherAttempts(student.id)
      .then((list) => {
        if (active) {
          setSpeedReadingAttempts(list);
          setSpeedReadingError(null);
        }
        return list;
      })
      .catch((err) => {
        if (active) {
          setSpeedReadingAttempts([]);
          setSpeedReadingError(
            err instanceof Error ? err.message : 'Không tải được dữ liệu Đọc nhanh.'
          );
        }
        return [] as SpeedReadingAttemptRecord[];
      });
    const readingPromise = speedReadingService
      .fetchTeacherReadingWpmSamples(teacherId ?? '', student.id, { throwOnError: true })
      .then((rows) => {
        if (active) {
          setExtraReadingWpmSamples(rows);
          setReadingWpmError(null);
        }
        return rows;
      })
      .catch((err) => {
        if (active) {
          setExtraReadingWpmSamples([]);
          setReadingWpmError(
            err instanceof Error ? err.message : 'Không tải được dữ liệu WPM từ Đọc mở rộng.'
          );
        }
        return [];
      });
    void Promise.all([speedPromise, readingPromise])
      .then(async ([srList, erList]) => {
        if (!active) return;
        if (srList.length === 0 && erList.length === 0) {
          try {
            const [allSr, allEr] = await Promise.all([
              speedReadingService.fetchTeacherAttempts().catch(() => []),
              speedReadingService.fetchTeacherReadingWpmSamples(teacherId ?? '').catch(() => []),
            ]);
            if (!active) return;
            const countsByStudent: Record<string, { speed: number; reading: number }> = {};
            for (const att of allSr) {
              const cur = countsByStudent[att.student_id] ?? { speed: 0, reading: 0 };
              cur.speed += 1;
              countsByStudent[att.student_id] = cur;
            }
            for (const row of allEr) {
              const cur = countsByStudent[row.student_id] ?? { speed: 0, reading: 0 };
              cur.reading += 1;
              countsByStudent[row.student_id] = cur;
            }
            setClassWpmSummary({
              speedCount: allSr.length,
              readingCount: allEr.length,
              countsByStudent,
            });
          } catch {
            // Optional diagnostic only
          }
        }
      })
      .finally(() => {
        if (active) setSpeedReadingLoading(false);
      });
    speedReadingService
      .fetchTeacherTasks(teacherId ?? '')
      .then((list) => {
        if (active) setSpeedReadingTasks(list);
      })
      .catch(() => {});
    writingService
      .fetchStudentWritingSubmissions(student.id)
      .then((list) => {
        if (active) setWritingSubmissions(list);
      })
      .catch(() => {
        if (active) setWritingSubmissions([]);
      });
    speakingService
      .fetchStudentSpeakingSubmissions(student.id)
      .then((list) => {
        if (active) setSpeakingSubmissions(list);
      })
      .catch(() => {
        if (active) setSpeakingSubmissions([]);
      });
    listeningRedoService
      .fetchStudentRedos(student.id)
      .then((list) => {
        if (active) setListeningRedos(list);
      })
      .catch(() => {
        if (active) setListeningRedos([]);
      });
    return () => {
      active = false;
    };
  }, [student?.id, teacherId, srReloadNonce]);

  // Student form state
  const [sName, setSName] = useState('');
  const [sPin, setSPin] = useState('');
  const [sL, setSL] = useState(300);
  const [sR, setSR] = useState(160);
  const [sTarget, setSTarget] = useState(600);

  // Checkpoint form state
  const [cpLabel, setCpLabel] = useState('');
  const [cpDate, setCpDate] = useState(getTodayDateString());
  const [cpL, setCpL] = useState(330);
  const [cpR, setCpR] = useState(210);
  const [cpNote, setCpNote] = useState('');

  const studentCps = useMemo(() => {
    if (!student) return [];
    return [...workspace.checkpoints]
      .filter((c) => c.student_id === student.id)
      .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))
      .map((c) => ({
        ...c,
        total: c.listening + c.reading,
      }));
  }, [workspace.checkpoints, student]);

  const studentErrors = useMemo(
    () =>
      student
        ? workspace.errorBank.filter((e) => e.student_id === student.id)
        : workspace.errorBank,
    [workspace.errorBank, student]
  );

  const studentSubmissions = useMemo(
    () =>
      student
        ? workspace.submissions.filter((s) => s.student_id === student.id)
        : [],
    [workspace.submissions, student]
  );

  const tagStats = useMemo(
    () => computeGlobalErrorTagStats(studentErrors),
    [studentErrors]
  );

  const currentTotal = student
    ? student.current_listening + student.current_reading
    : 0;
  const firstCp = studentCps[0];
  const initialTotal = firstCp ? firstCp.total : currentTotal;
  const delta = currentTotal - initialTotal;
  const unresolvedErrors = studentErrors.filter((e) => e.status !== 'mastered');
  const masteredErrors = studentErrors.filter((e) => e.status === 'mastered');

  const avgAccuracy = useMemo(() => {
    let correct = 0;
    let total = 0;
    studentSubmissions.forEach((s) => {
      correct += s.score_correct;
      total += s.score_total;
    });
    return total > 0 ? Math.round((correct / total) * 100) : 0;
  }, [studentSubmissions]);

  const writingTagChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const sub of writingSubmissions) {
      if (sub.error_summary_counts && Object.keys(sub.error_summary_counts).length > 0) {
        for (const [k, v] of Object.entries(sub.error_summary_counts)) {
          counts[k] = (counts[k] ?? 0) + (Number(v) || 0);
        }
      } else {
        for (const ann of sub.annotations ?? []) {
          counts[ann.tag_code] = (counts[ann.tag_code] ?? 0) + 1;
        }
      }
    }
    return DEFAULT_WRITING_ERROR_TAGS.map((t) => ({
      code: t.code,
      label: `${t.code} · ${t.label}`,
      count: counts[t.code] ?? 0,
      color: t.color_hex,
    }));
  }, [writingSubmissions]);

  const writingBandHistory = useMemo(() => {
    return [...writingSubmissions]
      .filter((s) => typeof s.criteria_scores?.overall_band === 'number')
      .sort((a, b) => a.updated_at.localeCompare(b.updated_at))
      .map((s, idx) => ({
        idx: idx + 1,
        band: Number(s.criteria_scores.overall_band),
        status: s.workflow_status,
        words: s.draft2_word_count ?? s.draft1_word_count,
      }));
  }, [writingSubmissions]);

  const speakingCategoryChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const sub of speakingSubmissions) {
      for (const note of sub.timestamp_notes ?? []) {
        counts[note.category] = (counts[note.category] ?? 0) + 1;
      }
    }
    return (Object.keys(SPEAKING_NOTE_CATEGORY_META) as SpeakingNoteCategory[]).map(
      (cat) => {
        const meta = SPEAKING_NOTE_CATEGORY_META[cat];
        return {
          code: meta.shortLabel,
          label: meta.label,
          count: counts[cat] ?? 0,
          color: meta.colorHex,
        };
      }
    );
  }, [speakingSubmissions]);

  const speakingBandHistory = useMemo(() => {
    return [...speakingSubmissions]
      .filter(
        (s) =>
          typeof s.rubric_scores?.overall_band === 'number' ||
          typeof s.rubric_scores?.shadowing_match_pct === 'number'
      )
      .sort((a, b) => a.updated_at.localeCompare(b.updated_at))
      .map((s, idx) => ({
        idx: idx + 1,
        band: s.rubric_scores?.overall_band ?? null,
        matchPct: s.rubric_scores?.shadowing_match_pct ?? null,
        attempts: s.attempts?.length ?? 1,
      }));
  }, [speakingSubmissions]);

  const zaloSummary = useMemo(() => {
    if (!student) return '';
    return buildStudentOverallZaloReport({
      student,
      checkpoints: workspace.checkpoints,
      errorBank: workspace.errorBank,
    });
  }, [student, workspace.checkpoints, workspace.errorBank]);

  const milestoneProgress = useMemo(() => {
    if (!student) return null;
    const summary = buildStudentProgressSummaryFromWorkspace(workspace, student.id);
    return summary ? calculateStudentProgress(summary) : null;
  }, [workspace, student]);

  const studentEnrolledClasses = useMemo(() => {
    if (!student) return [];
    const memberIds = new Set(
      (workspace.classMembers ?? [])
        .filter((m) => m.student_id === student.id)
        .map((m) => m.class_id)
    );
    return (workspace.classes ?? []).filter((c) => !c.is_archived && memberIds.has(c.id));
  }, [student, workspace.classMembers, workspace.classes]);

  const studentActiveTracks = useMemo(
    () => (student ? resolveStudentActiveTracks(student, studentEnrolledClasses) : []),
    [student, studentEnrolledClasses]
  );

  const studentHasToeic = studentActiveTracks.includes('toeic');

  const studentTrackGoals = useMemo(
    () => (student ? buildStudentTrackGoals(student, studentEnrolledClasses) : []),
    [student, studentEnrolledClasses]
  );

  const writingCompletedCount = useMemo(
    () => writingSubmissions.filter((s) => s.workflow_status === 'completed').length,
    [writingSubmissions]
  );

  const speakingCompletedCount = useMemo(
    () => speakingSubmissions.filter((s) => s.workflow_status === 'completed').length,
    [speakingSubmissions]
  );

  const submissionAccuracyChartData = useMemo(() => {
    return [...studentSubmissions]
      .filter((s) => s.score_total > 0)
      .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at))
      .map((s) => ({
        label: formatDateVi(String(s.submitted_at)).slice(0, 5),
        accuracy: Math.round((s.score_correct / s.score_total) * 100),
        scoreText: `${s.score_correct}/${s.score_total}`,
      }));
  }, [studentSubmissions]);

  const handleExportStudentCsv = () => {
    if (!student) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = ['Part', 'Nguồn đề', 'Câu hỏi', 'HS chọn', 'Đáp án đúng', 'Trạng thái', 'Nhãn lỗi', 'Ghi chú'];
    const lines = [headers.map(esc).join(',')];
    studentErrors.forEach((e) => {
      lines.push(
        [
          `Part ${e.part}`,
          e.source_label,
          e.question_text,
          e.selected_option ?? '',
          e.correct_option,
          e.status,
          e.error_tags.join(' | '),
          e.teacher_note,
        ]
          .map(esc)
          .join(',')
      );
    });
    const blob = new Blob(['\uFEFF' + lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Tong-quan-loi-${student.name.replace(/\s+/g, '-')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Đã xuất file CSV tổng hợp lỗi học sinh!');
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpsertStudent({
      name: sName.trim() || 'Học sinh mới',
      pin_code: sPin.trim() || generateUniqueSixDigitStudentPin(workspace.students.map((st) => st.pin_code)),
      current_listening: Number(sL) || 300,
      current_reading: Number(sR) || 160,
      target_score: Number(sTarget) || 600,
    });
    setStudentModalOpen(false);
  };

  const handleSaveCheckpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    await onAddCheckpoint({
      student_id: student.id,
      label: cpLabel.trim() || `Checkpoint ${formatDateVi(cpDate)}`,
      listening: Number(cpL) || 300,
      reading: Number(cpR) || 160,
      recorded_at: cpDate,
      note: cpNote.trim() || undefined,
    });
    setCpLabel('');
    setCpNote('');
    setCpModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Header + Student Selector + 3 Report Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              Phân tích dài hạn & Tổng quan Học sinh
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Theo dõi tiến độ điểm số và thống kê gốc rễ lỗi tổng hợp từ mọi bài nộp online
            </p>
          </div>
          {workspace.students.length > 0 ? (
            <select
              value={student?.id ?? ''}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="no-print px-3 py-1.5 text-sm font-semibold bg-white border border-slate-200 rounded-lg"
            >
              {realStudents.length > 0 && (
                <optgroup label={`Học sinh (${realStudents.length})`}>
                  {realStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (PIN: {s.pin_code})
                    </option>
                  ))}
                </optgroup>
              )}
              {demoStudents.length > 0 && (
                <optgroup label="Tài khoản Học sinh Test">
                  {demoStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      [TEST] {s.name} (PIN: {s.pin_code})
                    </option>
                  ))}
                </optgroup>
              )}
              {realStudents.length === 0 && demoStudents.length === 0
                ? workspace.students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (PIN: {s.pin_code})
                    </option>
                  ))
                : null}
            </select>
          ) : null}
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!student}
            onClick={() => setDiagnosticReportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-45"
            title="Xuất & gửi báo cáo 5 lớp dữ liệu thuần túy cho học sinh đang chọn"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Gửi báo cáo</span>
          </button>
          <button
            type="button"
            onClick={() => setZaloModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
          >
            <MessageSquareShare className="w-3.5 h-3.5" />
            <span>Copy báo cáo gửi Zalo</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Xuất PDF / In</span>
          </button>
          <button
            type="button"
            onClick={handleExportStudentCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Xuất CSV / Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setCpModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ghi mốc điểm</span>
          </button>
          {teacherId && onReloadWorkspace && student ? (
            <button
              type="button"
              onClick={() => setTrackProfileModal({ open: true, student })}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Sửa hồ sơ / Đa mục tiêu</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              if (teacherId && onReloadWorkspace) {
                setTrackProfileModal({ open: true, student: null });
              } else {
                setSName('');
                setSPin(String(Math.floor(1000 + Math.random() * 9000)));
                setStudentModalOpen(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Thêm HS</span>
          </button>
        </div>
      </div>

      {/* Multi-class & Multi-track summary strip */}
      {student ? (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500 font-medium">Lộ trình:</span>
            {studentActiveTracks.map((tr) => {
              const meta = TRACK_META[tr];
              return (
                <span
                  key={tr}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold border ${meta.badgeClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                  {meta.label}
                </span>
              );
            })}

            {studentEnrolledClasses.length > 0 && (
              <>
                <span className="text-slate-300">|</span>
                <span className="text-slate-500 font-medium">Lớp:</span>
                {studentEnrolledClasses.map((cls) => {
                  const opt = getClassColorOption(cls.color);
                  return (
                    <span
                      key={cls.id}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium border ${opt.pillClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`} />
                      {cls.name}
                    </span>
                  );
                })}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-slate-600">
            {studentTrackGoals.map((goal) => (
              <span key={goal.track}>
                {goal.label}:{' '}
                {goal.currentLabel ? (
                  <>
                    <b>{goal.currentLabel}</b> →{' '}
                  </>
                ) : null}
                <b className="text-slate-900">{goal.targetLabel}</b>
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {teacherId && onReloadWorkspace && (
        <StudentTrackProfileModal
          open={trackProfileModal.open}
          onClose={() => setTrackProfileModal({ open: false, student: null })}
          teacherId={teacherId}
          student={trackProfileModal.student}
          classes={workspace.classes ?? []}
          classMembers={workspace.classMembers ?? []}
          onSaved={async (saved) => {
            await onReloadWorkspace();
            setSelectedStudentId(saved.id);
          }}
          onNotify={onNotify}
        />
      )}

      {/* Lộ trình Tiến độ Mục tiêu (TOEIC / IELTS / THPT QG / Giao tiếp) */}
      {student && (milestoneProgress || !studentHasToeic) ? (
        <MultiTrackRoadmapSection
          student={student}
          enrolledClasses={studentEnrolledClasses}
          progressResult={milestoneProgress}
          viewerRole="teacher"
          writingCompletedCount={writingCompletedCount}
          speakingCompletedCount={speakingCompletedCount}
          recentExamAccuracyPct={studentSubmissions.length > 0 ? avgAccuracy : null}
          onOpenUpdateModal={(tab) => setMilestoneModal({ open: true, tab })}
          onOpenTrackProfileModal={() => setTrackProfileModal({ open: true, student })}
          onCopyZalo={() => {
            if (!milestoneProgress) return;
            const txt = buildMilestoneZaloSummary(milestoneProgress);
            navigator.clipboard?.writeText(txt).then(() => {
              onNotify('Đã sao chép tóm tắt Tiến độ Lộ trình gửi Zalo!');
            });
          }}
          onDeleteCheckpoint={async (cpId) => {
            await dataService.deleteScoreCheckpoint(cpId);
            await onReloadWorkspace?.();
            onNotify('Đã xóa bản ghi Điểm Mốc.', 'info');
          }}
          onNavigateAction={(target) => {
            if (!onNavigateTab) return;
            if (target === 'vocab' || target === 'srs') {
              onNavigateTab('vocab');
            } else if (target === 'error-bank' || target === 'insights') {
              onNavigateTab('error-bank');
            }
          }}
        />
      ) : null}

      {student && milestoneProgress ? (
        <UpdateMilestoneModal
          open={milestoneModal.open}
          initialTab={milestoneModal.tab}
          student={student}
          progress={milestoneProgress}
          onClose={() => setMilestoneModal((prev) => ({ ...prev, open: false }))}
          onSaveSessionOnly={async (completedSessions) => {
            await dataService.updateStudentRoadmapConfig(student.id, {
              completed_sessions: completedSessions,
            });
            await onReloadWorkspace?.();
            onNotify(`Đã cập nhật số buổi học của ${student.name}: Buổi ${completedSessions}.`);
          }}
          onSaveCheckpoint={async (payload) => {
            await dataService.addScoreCheckpoint(student.id, payload);
            await onReloadWorkspace?.();
            onNotify(`Đã ghi nhận Điểm Mốc "${payload.title}" (${payload.listening_score + payload.reading_score}đ).`);
          }}
          onSaveConfig={async (config) => {
            await dataService.updateStudentRoadmapConfig(student.id, config);
            await onReloadWorkspace?.();
            onNotify(`Đã lưu cấu hình mục tiêu lộ trình của ${student.name}.`);
          }}
        />
      ) : null}

      {/* 4 KPI Bento Cards (21st.dev Magic + Warm Editorial Studio) */}
      {student ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 print-break-inside-avoid">
          {studentHasToeic && studentTrackGoals.length === 1 ? (
            <KpiBentoCard
              label="Điểm hiện tại / Mục tiêu"
              value={currentTotal}
              suffix={`/ ${student.target_score}`}
              delta={{ value: delta, positiveIsGood: true }}
              tone="indigo"
              icon={Target}
              sparkline={studentCps.map((c) => c.total)}
              secondaryText={`Listening ${student.current_listening} • Reading ${student.current_reading}`}
            />
          ) : (
            <SpotlightCard tone="indigo" className="p-4">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--atelier-muted)]">
                <span>Mục tiêu học tập</span>
                <span className="inline-flex size-7 items-center justify-center rounded-lg border border-indigo-200/80 bg-indigo-50 text-indigo-700" aria-hidden="true">
                  <Target className="w-3.5 h-3.5" />
                </span>
              </div>
              {studentTrackGoals[0] ? (
                <div className="mt-2.5 space-y-1.5">
                  <div className="text-base font-bold text-[var(--atelier-ink)] leading-snug">
                    {studentTrackGoals[0].currentLabel
                      ? `${studentTrackGoals[0].label}: ${studentTrackGoals[0].currentLabel} → ${studentTrackGoals[0].targetLabel}`
                      : studentTrackGoals[0].shortBadge}
                  </div>
                  {studentTrackGoals.length > 1 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {studentTrackGoals.slice(1).map((g) => (
                        <span
                          key={g.track}
                          title={g.shortBadge}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${TRACK_META[g.track].badgeClass}`}
                        >
                          {g.compactBadge}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </SpotlightCard>
          )}

          <KpiBentoCard
            label="Câu yếu chưa khắc phục"
            value={unresolvedErrors.length}
            suffix={`/ ${studentErrors.length} câu`}
            tone="rose"
            icon={AlertCircle}
            footer={
              <span className="font-medium text-indigo-700">
                {studentErrors.filter((e) => e.error_tags.length === 0).length} câu chờ gắn nhãn
              </span>
            }
          />

          <KpiBentoCard
            label="Độ chính xác bài nộp"
            value={studentSubmissions.length > 0 ? avgAccuracy : '—'}
            suffix={
              studentSubmissions.length > 0
                ? `% (${studentSubmissions.length} bài)`
                : `(${studentSubmissions.length} bài đã nộp)`
            }
            tone="emerald"
            icon={TrendingUp}
            sparkline={studentSubmissions
              .filter((s) => s.score_total > 0)
              .slice(-8)
              .map((s) => Math.round((s.score_correct / s.score_total) * 100))}
            footer={
              <span>
                Mã PIN học sinh: <b className="text-[var(--atelier-ink)]">{student.pin_code}</b>
              </span>
            }
          />

          <KpiBentoCard
            label="Câu đã vượt qua"
            value={masteredErrors.length}
            suffix="câu làm chủ 2/2 buổi"
            tone="indigo"
            icon={Award}
            footer="Tự động cập nhật khi học sinh nộp bài đúng"
          />
        </div>
      ) : null}

      {/* Chẩn đoán Điểm yếu & Đề xuất Dạng bài (7-Part Skill Health + Prescription Cards) */}
      {student ? (
        <WeaknessPrescriptionSection
          student={student}
          submissions={studentSubmissions}
          submissionAnswers={workspace.submissionAnswers}
          questions={workspace.questions}
          errorItems={studentErrors}
          onCreateDrillFromPreset={(preset) => onCreateDrillFromPreset?.(preset)}
          onSelectPartToInspect={onInspectPartErrors}
          onNotify={onNotify}
        />
      ) : null}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 print-break-inside-avoid">
        {/* Score / Accuracy Line Chart */}
        {studentHasToeic || studentCps.length > 0 ? (
          <div className="lg:col-span-6 atelier-panel p-5">
            <h2 className="text-sm font-bold text-[var(--atelier-ink)]">
              Biểu đồ tiến độ điểm theo thời gian
            </h2>
            <p className="text-xs text-[var(--atelier-muted)] mt-0.5 mb-4">
              Listening, Reading và Tổng điểm qua các mốc kiểm tra
            </p>
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={studentCps} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="recorded_at"
                    tickFormatter={(v) => formatDateVi(String(v)).slice(0, 5)}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                  />
                  <YAxis
                    domain={[0, (max: number) => Math.min(990, Math.max(650, Math.ceil((max + 50) / 50) * 50))]}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                  />
                  <Tooltip
                    contentStyle={{ borderRadius: '10px', borderColor: '#e2e8f0', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  {student && studentHasToeic ? (
                    <ReferenceLine
                      y={student.target_score}
                      stroke="#94a3b8"
                      strokeDasharray="4 4"
                      label={{
                        value: `Mục tiêu ${student.target_score}`,
                        position: 'insideTopRight',
                        fill: '#64748b',
                        fontSize: 11,
                      }}
                    />
                  ) : null}
                  <Line type="monotone" dataKey="total" name="Tổng điểm" stroke="#0f172a" strokeWidth={2.5} dot={{ r: 4 }} />
                  <Line type="monotone" dataKey="listening" name="Listening" stroke="#2563eb" strokeWidth={2} />
                  <Line type="monotone" dataKey="reading" name="Reading" stroke="#059669" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        ) : (
          <div className="lg:col-span-6 atelier-panel p-5">
            <h2 className="text-sm font-bold text-[var(--atelier-ink)]">
              Biểu đồ độ chính xác theo thời gian
            </h2>
            <p className="text-xs text-[var(--atelier-muted)] mt-0.5 mb-4">
              Tỷ lệ câu đúng (%) qua các bài kiểm tra nộp online
            </p>
            {submissionAccuracyChartData.length === 0 ? (
              <div className="h-[260px] flex items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-xs text-slate-500 px-4 text-center">
                Chưa có bài kiểm tra nộp online để vẽ biểu đồ độ chính xác
              </div>
            ) : (
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={submissionAccuracyChartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{ borderRadius: '10px', borderColor: '#e2e8f0', fontSize: '12px' }}
                    />
                    <Line
                      type="monotone"
                      dataKey="accuracy"
                      name="Độ chính xác (%)"
                      stroke="#4f46e5"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {/* Top Root Error Tags BarChart */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-bold text-slate-900">
            Thống kê Top gốc rễ lỗi sai nhiều nhất
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Tổng hợp tự động từ các bài học sinh đã nộp online
          </p>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={tagStats}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis
                  type="category"
                  dataKey="shortLabel"
                  width={138}
                  tick={{ fontSize: 11, fill: '#334155' }}
                />
                <Tooltip
                  contentStyle={{ borderRadius: '10px', borderColor: '#e2e8f0', fontSize: '12px' }}
                  labelFormatter={(_l, p) => {
                    const item = p?.[0]?.payload as { tag?: string } | undefined;
                    return item?.tag ?? '';
                  }}
                />
                <Bar dataKey="total" name="Tổng số câu" radius={[0, 6, 6, 0]} maxBarSize={20}>
                  {tagStats.map((entry, idx) => (
                    <Cell
                      key={entry.tag}
                      fill={
                        entry.total === 0
                          ? '#e2e8f0'
                          : idx === 0
                            ? '#e11d48'
                            : idx <= 2
                              ? '#f59e0b'
                              : '#2563eb'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Listening Redo 2-Step Remediation Summary */}
      {student ? (
        <div className="print-break-inside-avoid bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Headphones className="w-4 h-4 text-[var(--ux-accent)]" />
              <h3 className="text-sm font-bold text-slate-900">
                Làm lại Listening (2 Bước: Chép câu chốt + Chọn lại đáp án) — {student.name}
              </h3>
            </div>
            <span className="text-xs text-slate-500 font-semibold">
              {listeningRedos.length} phiếu đã giao
            </span>
          </div>

          {listeningRedos.length === 0 ? (
            <p className="text-xs text-slate-500">
              Học viên chưa được giao phiếu Làm lại Câu Nghe sai nào. Thầy/Cô có thể bấm nút &ldquo;Yêu cầu Làm lại Câu Nghe sai&rdquo; trong Kho Câu yếu hoặc khi Chấm bài.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {listeningRedos.map((lr) => {
                const st = summarizeListeningRedoStats(lr);
                const done = lr.task.workflow_status === 'completed';
                return (
                  <div
                    key={lr.task.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900 truncate">
                        {lr.task.title}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          done
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-amber-50 text-amber-900 border border-amber-200'
                        }`}
                      >
                        {st.completedCount}/{st.totalCount} câu
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-600">
                      <span>Nghe TB: <b>{st.avgAudioReplays}x</b>/câu</span>
                      <span>Chép lại tự lực: <b>{st.cleanRetryItemCount}</b> câu</span>
                      <span>Đúng ngay lần 1 B2: <b>{st.firstTryCorrectCount}/{st.totalCount}</b></span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Speed Reading Dual-Axis Chart (WPM & Comprehension %) */}
      {student ? (() => {
        const bookMap = new Map((workspace.readingBooks ?? []).map((b) => [b.id, b.title]));
        const secMap = new Map((workspace.readingSections ?? []).map((s) => [s.id, s.title]));
        const fromWorkspace = (workspace.readingSubmissions ?? [])
          .filter((r) => r.student_id === student.id && Number(r.reading_wpm ?? 0) > 0)
          .map((r) => ({
            id: r.id,
            title: [bookMap.get(r.book_id), secMap.get(r.section_id)].filter(Boolean).join(' · ') || 'Đọc mở rộng',
            wpm: Number(r.reading_wpm),
            durationSec: Number(r.reading_duration_seconds ?? 0),
            ts: r.submitted_at || r.updated_at || '',
          }));
        const seenKeys = new Set(fromWorkspace.map((x) => `${x.wpm}|${x.ts.slice(0, 16)}`));
        const fromDirectFetch = extraReadingWpmSamples
          .filter((r) => r.student_id === student.id && Number(r.reading_wpm) > 0)
          .map((r, idx) => ({
            id: `direct-er-${r.student_id}-${idx}`,
            title: [r.book_title, r.section_title].filter(Boolean).join(' · ') || 'Đọc mở rộng',
            wpm: Number(r.reading_wpm),
            durationSec: Number(r.reading_duration_seconds ?? 0),
            ts: r.recorded_at || '',
          }))
          .filter((x) => !seenKeys.has(`${x.wpm}|${x.ts.slice(0, 16)}`));
        const extReadingWpmRows = [...fromWorkspace, ...fromDirectFetch].sort((a, b) =>
          (b.ts || '').localeCompare(a.ts || '')
        );

        const openSrNew = () => {
          const defaultTask = speedReadingTasks[0];
          setSrEditingAttempt(null);
          setSrTaskId(defaultTask?.id ?? '');
          setSrContext('homework');
          setSrReadingSec('');
          setSrWpm('');
          setSrPacerWpm('');
          setSrCompCorrect('0');
          setSrCompTotal(String(defaultTask?.comprehension_questions.length ?? 0));
          setSrScanCorrect('0');
          setSrScanTotal(String(defaultTask?.scan_items.length ?? 0));
          setSrModalOpen(true);
        };

        const openSrEdit = (att: SpeedReadingAttemptRecord) => {
          setSrEditingAttempt(att);
          setSrTaskId(att.task_id);
          setSrContext(att.attempt_context === 'self_practice' ? 'self_practice' : 'homework');
          setSrReadingSec(
            typeof att.reading_seconds === 'number' && att.reading_seconds > 0
              ? String(att.reading_seconds)
              : ''
          );
          setSrWpm(
            typeof att.wpm_score === 'number' && att.wpm_score > 0
              ? String(att.wpm_score)
              : ''
          );
          setSrPacerWpm(
            typeof att.pacer_max_wpm === 'number' && att.pacer_max_wpm > 0
              ? String(att.pacer_max_wpm)
              : ''
          );
          setSrCompCorrect(String(att.comprehension_correct ?? 0));
          setSrCompTotal(String(att.comprehension_total ?? 0));
          setSrScanCorrect(String(att.scan_correct ?? 0));
          setSrScanTotal(String(att.scan_total ?? 0));
          setSrModalOpen(true);
        };

        const sortedAttempts = [...speedReadingAttempts].sort((a, b) =>
          b.created_at.localeCompare(a.created_at)
        );

        const norm = (s: string) =>
          s
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/đ/g, 'd')
            .replace(/Đ/g, 'D')
            .toLowerCase()
            .trim();
        const curNameTokens = norm(student.name).split(/\s+/).filter((t) => t.length >= 2);
        const otherStudentsWithWpm = classWpmSummary
          ? workspace.students
              .filter((s) => s.id !== student.id && Boolean(classWpmSummary.countsByStudent[s.id]))
              .map((s) => {
                const counts = classWpmSummary.countsByStudent[s.id];
                const sNorm = norm(s.name);
                const isNameMatch =
                  sNorm === norm(student.name) ||
                  curNameTokens.some((tok) => sNorm.includes(tok));
                return {
                  student: s,
                  speed: counts.speed,
                  reading: counts.reading,
                  total: counts.speed + counts.reading,
                  isNameMatch,
                };
              })
              .sort((a, b) => {
                if (a.isNameMatch !== b.isNameMatch) return a.isNameMatch ? -1 : 1;
                return b.total - a.total;
              })
          : [];
        const matchedNameProfiles = otherStudentsWithWpm.filter((x) => x.isNameMatch);
        const previewProfiles = (
          matchedNameProfiles.length > 0 ? matchedNameProfiles : otherStudentsWithWpm
        ).slice(0, 6);

        return (
          <div className="print-break-inside-avoid space-y-2">
            {speedReadingError || readingWpmError ? (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-rose-800 space-y-1">
                {speedReadingError ? (
                  <div>
                    <b>Lỗi tải dữ liệu Đọc nhanh (Speed Lab) của {student.name}:</b> {speedReadingError}
                  </div>
                ) : null}
                {readingWpmError ? (
                  <div>
                    <b>Lỗi tải dữ liệu WPM (Đọc mở rộng) của {student.name}:</b> {readingWpmError}
                  </div>
                ) : null}
              </div>
            ) : null}
            <SpeedReadingProgressChart
              attempts={speedReadingAttempts}
              readingWpmPoints={extReadingWpmRows}
              title={`Tiến độ Đọc nhanh (WPM & % Hiểu bài) — ${student.name}`}
              emptyHint={
                speedReadingLoading
                  ? `Đang tải dữ liệu tốc độ đọc của ${student.name}...`
                  : classWpmSummary
                  ? `Hồ sơ ${student.name} (PIN: ${student.pin_code} · ID: ${student.id.slice(0, 8)}) hiện có 0 lượt Speed Lab và 0 lượt Đọc mở rộng. Toàn lớp hiện ghi nhận ${classWpmSummary.speedCount} lượt Speed Lab · ${classWpmSummary.readingCount} lượt Đọc mở rộng.`
                  : `Chưa có lượt luyện Đọc nhanh hay Đọc mở rộng nào của ${student.name}. Bấm "+ Nhập bù WPM" nếu em đã đọc xong mà chưa kịp lưu.`
              }
              headerAction={
                <div className="no-print flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={speedReadingLoading}
                    onClick={() => {
                      setSrReloadNonce((n) => n + 1);
                      void onReloadWorkspace?.();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold disabled:opacity-50"
                    title="Tải lại dữ liệu tốc độ đọc mới nhất"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${speedReadingLoading ? 'animate-spin' : ''}`} />
                    <span>Tải lại</span>
                  </button>
                  {speedReadingTasks.length > 0 ? (
                    <button
                      type="button"
                      onClick={openSrNew}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nhập bù WPM</span>
                    </button>
                  ) : null}
                </div>
              }
              footer={
                sortedAttempts.length === 0 &&
                extReadingWpmRows.length === 0 &&
                previewProfiles.length > 0 ? (
                  <div className="no-print rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 space-y-2">
                    <div className="font-bold">
                      {matchedNameProfiles.length > 0
                        ? `Phát hiện dữ liệu WPM ở hồ sơ trùng/gần giống tên "${student.name}":`
                        : 'Các hồ sơ khác hiện đang có dữ liệu WPM (bấm để chuyển nhanh):'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {previewProfiles.map((item) => (
                        <button
                          key={item.student.id}
                          type="button"
                          onClick={() => setSelectedStudentId(item.student.id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-300 hover:border-amber-500 hover:bg-amber-100/60 text-amber-950 font-semibold transition-colors"
                        >
                          <span>
                            {isTestStudentAccount(item.student) ? '[TEST] ' : ''}
                            {item.student.name}
                          </span>
                          <span className="text-[11px] text-amber-700 tabular-nums">
                            PIN {item.student.pin_code} · {item.speed} Speed Lab / {item.reading} Đọc mở rộng
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : sortedAttempts.length > 0 || extReadingWpmRows.length > 0 ? (
                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    {sortedAttempts.length > 0 ? (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Lượt Đọc nhanh Speed Lab ({sortedAttempts.length})
                        </div>
                        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                          {sortedAttempts.map((att) => (
                            <div
                              key={att.id}
                              className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50/40"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900">
                                  {att.task_title || 'Bài Đọc nhanh'}{' '}
                                  <span className="ml-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-600">
                                    {att.attempt_context === 'self_practice' ? 'Tự luyện' : 'Bài giao'}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                                  {new Date(att.created_at).toLocaleString('vi-VN', {
                                    day: '2-digit',
                                    month: '2-digit',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                  {typeof att.reading_seconds === 'number' && att.reading_seconds > 0
                                    ? ` · Đọc ${att.reading_seconds.toFixed(1)}s`
                                    : ''}
                                  {att.comprehension_total > 0
                                    ? ` · Hiểu ${att.comprehension_correct}/${att.comprehension_total} (${Math.round(Number(att.comprehension_pct ?? 0))}%)`
                                    : ''}
                                  {att.scan_total > 0
                                    ? ` · Scan ${att.scan_correct}/${att.scan_total}`
                                    : ''}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums border ${
                                    att.is_suspicious_wpm
                                      ? 'bg-rose-50 text-rose-800 border-rose-200'
                                      : typeof att.wpm_score === 'number' && att.wpm_score > 0
                                      ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                      : 'bg-slate-100 text-slate-600 border-slate-200'
                                  }`}
                                >
                                  {typeof att.wpm_score === 'number' && att.wpm_score > 0
                                    ? `${att.wpm_score} WPM`
                                    : typeof att.pacer_max_wpm === 'number' && att.pacer_max_wpm > 0
                                    ? `Pacer ${att.pacer_max_wpm} WPM`
                                    : 'Chưa đo WPM'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openSrEdit(att)}
                                  className="no-print p-1 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50"
                                  title="Sửa chỉ số lượt này"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSrDeleteTarget(att)}
                                  className="no-print p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                  title="Xóa lượt này"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {extReadingWpmRows.length > 0 ? (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Tốc độ đo từ Đọc mở rộng ({extReadingWpmRows.length})
                        </div>
                        <div className="divide-y divide-slate-100 border border-emerald-200 rounded-xl overflow-hidden">
                          {extReadingWpmRows.slice(0, 8).map((row) => (
                            <div
                              key={row.id}
                              className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs bg-emerald-50/30"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-800">{row.title}</div>
                                <div className="text-[11px] text-slate-500 tabular-nums">
                                  {row.ts
                                    ? new Date(row.ts).toLocaleString('vi-VN', {
                                        day: '2-digit',
                                        month: '2-digit',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })
                                    : ''}
                                  {row.durationSec > 0 ? ` · Đọc ${Math.round(row.durationSec)}s` : ''}
                                </div>
                              </div>
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums bg-emerald-50 text-emerald-800 border border-emerald-200">
                                {row.wpm} WPM
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null
              }
            />
          </div>
        );
      })() : null}

      {/* IELTS Writing Band & 7-Tag Error Frequency */}
      {student ? (
        <div className="print-break-inside-avoid bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PenTool className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">
                IELTS Writing: Tiến độ Band & Tần suất 7 Mã lỗi — {student.name}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{writingSubmissions.length} bài đã nộp</span>
              {writingBandHistory.length > 0 ? (
                <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold">
                  Band gần nhất: {writingBandHistory[writingBandHistory.length - 1].band.toFixed(1)}
                </span>
              ) : null}
            </div>
          </div>

          {writingSubmissions.length === 0 ? (
            <p className="text-xs text-slate-500">
              Học sinh chưa có bài nộp IELTS Writing nào.
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
              <div className="lg:col-span-2 h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={writingTagChartData} margin={{ top: 8, right: 16, left: -10, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#334155', fontWeight: 700 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{ borderRadius: '10px', borderColor: '#e2e8f0', fontSize: '12px' }}
                      formatter={(value) => [`${value} lỗi`, 'Tần suất']}
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={36}>
                      {writingTagChartData.map((entry) => (
                        <Cell key={entry.code} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700">Lịch sử Band đã chấm</div>
                {writingBandHistory.length === 0 ? (
                  <p className="text-xs text-slate-400">Chưa có bài nào được chấm Band.</p>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto clean-scroll">
                    {writingBandHistory.map((item) => (
                      <div
                        key={item.idx}
                        className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                      >
                        <span className="font-semibold text-slate-700">Bài #{item.idx} ({item.words} từ)</span>
                        <span className="font-extrabold text-indigo-700 tabular-nums">
                          Band {item.band.toFixed(1)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* Speaking & Shadowing: Band & 6 Timestamp Error Categories */}
      {student ? (
        <div className="print-break-inside-avoid bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mic className="w-4 h-4 text-rose-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Speaking & Shadowing: Tiến độ Band & 6 Nhóm lỗi nói — {student.name}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{speakingSubmissions.length} bài đã nộp</span>
              {speakingBandHistory.length > 0 &&
              speakingBandHistory[speakingBandHistory.length - 1].band !== null ? (
                <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold">
                  Band gần nhất:{' '}
                  {speakingBandHistory[speakingBandHistory.length - 1].band!.toFixed(1)}
                </span>
              ) : null}
            </div>
          </div>

          {speakingSubmissions.length === 0 ? (
            <p className="text-xs text-slate-500">
              Học sinh chưa có bài nộp Speaking / Shadowing nào.
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
              <div className="lg:col-span-2 h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={speakingCategoryChartData}
                    margin={{ top: 8, right: 16, left: -10, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis
                      dataKey="code"
                      tick={{ fontSize: 11, fill: '#334155', fontWeight: 700 }}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '10px',
                        borderColor: '#e2e8f0',
                        fontSize: '12px',
                      }}
                      formatter={(value) => [`${value} mốc`, 'Số lần ghi nhận']}
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={36}>
                      {speakingCategoryChartData.map((entry) => (
                        <Cell key={entry.code} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700">
                  Lịch sử chấm Speaking / Shadowing
                </div>
                {speakingBandHistory.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Chưa có bài Speaking nào được chốt điểm.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto clean-scroll">
                    {speakingBandHistory.map((item) => (
                      <div
                        key={item.idx}
                        className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                      >
                        <span className="font-semibold text-slate-700">
                          Bài #{item.idx} ({item.attempts} lượt)
                        </span>
                        <span className="font-extrabold text-rose-700 tabular-nums">
                          {item.band !== null
                            ? `Band ${item.band.toFixed(1)}`
                            : `${item.matchPct}% Shadowing`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* Add Student Modal */}
      <Modal
        open={studentModalOpen}
        onClose={() => setStudentModalOpen(false)}
        title="Thêm hồ sơ học sinh mới"
      >
        <form onSubmit={handleSaveStudent} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tên học sinh *</label>
              <input
                type="text"
                required
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="VD: Bảo Ngọc"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mã PIN 4 số *</label>
              <input
                type="text"
                required
                maxLength={8}
                value={sPin}
                onChange={(e) => setSPin(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono font-bold border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Listening</label>
              <input
                type="number"
                step={5}
                value={sL}
                onChange={(e) => setSL(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reading</label>
              <input
                type="number"
                step={5}
                value={sR}
                onChange={(e) => setSR(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mục tiêu</label>
              <input
                type="number"
                step={5}
                value={sTarget}
                onChange={(e) => setSTarget(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStudentModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg"
            >
              Tạo học sinh
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Checkpoint Modal */}
      <Modal
        open={cpModalOpen}
        onClose={() => setCpModalOpen(false)}
        title="Ghi nhận mốc điểm Checkpoint mới"
      >
        <form onSubmit={handleSaveCheckpoint} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tên mốc điểm</label>
              <input
                type="text"
                value={cpLabel}
                onChange={(e) => setCpLabel(e.target.value)}
                placeholder="VD: Full Test Tuần 5"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ngày</label>
              <input
                type="date"
                value={cpDate}
                onChange={(e) => setCpDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Listening</label>
              <input
                type="number"
                step={5}
                value={cpL}
                onChange={(e) => setCpL(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reading</label>
              <input
                type="number"
                step={5}
                value={cpR}
                onChange={(e) => setCpR(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tổng</label>
              <div className="px-3 py-2 text-sm font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg tabular-nums">
                {cpL + cpR}
              </div>
            </div>
          </div>
          <input
            type="text"
            value={cpNote}
            onChange={(e) => setCpNote(e.target.value)}
            placeholder="Nhận xét..."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCpModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg"
            >
              Lưu mốc điểm
            </button>
          </div>
        </form>
      </Modal>

      {/* Overall Zalo Copy Modal */}
      <Modal
        open={zaloModalOpen}
        onClose={() => setZaloModalOpen(false)}
        title="Báo cáo tổng quan gửi Zalo"
      >
        <div className="space-y-4">
          <textarea
            rows={8}
            readOnly
            value={zaloSummary}
            className="w-full p-3.5 text-sm bg-slate-50 border border-slate-200 rounded-xl"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setZaloModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard
                  ?.writeText(zaloSummary)
                  .then(() => {
                    onNotify('Đã sao chép báo cáo tổng quan gửi Zalo!');
                    setZaloModalOpen(false);
                  });
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy gửi Zalo</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal Nhập bù / Sửa chỉ số Đọc nhanh ngay trong Phân tích */}
      <Modal
        open={srModalOpen && Boolean(student)}
        onClose={() => {
          setSrModalOpen(false);
          setSrEditingAttempt(null);
        }}
        title={
          srEditingAttempt
            ? `Sửa chỉ số Đọc nhanh — ${student?.name ?? ''}`
            : `Nhập bù WPM Đọc nhanh — ${student?.name ?? ''}`
        }
        subtitle="Tự động đồng bộ vào biểu đồ Tiến độ Đọc nhanh và Speed Reading Lab"
      >
        {student ? (() => {
          const pickedTask = speedReadingTasks.find((t) => t.id === srTaskId);
          const wc = pickedTask
            ? pickedTask.word_count > 0
              ? pickedTask.word_count
              : countEnglishWords(pickedTask.passage_text)
            : 0;
          return (
            <form
              className="space-y-3 text-xs"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!srTaskId) {
                  onNotify('Vui lòng chọn bài Đọc nhanh.', 'error');
                  return;
                }
                const secNum = Number(srReadingSec);
                const wpmNum = Number(srWpm);
                const pacerNum = Number(srPacerWpm);
                const hasSec = Number.isFinite(secNum) && secNum > 0;
                const hasWpm = Number.isFinite(wpmNum) && wpmNum > 0;
                if (!hasSec && !hasWpm && !(Number.isFinite(pacerNum) && pacerNum > 0)) {
                  onNotify('Vui lòng nhập Thời gian đọc (giây), WPM thực tế hoặc tốc độ Pacer.', 'error');
                  return;
                }
                const computedWpm = hasWpm
                  ? Math.round(wpmNum)
                  : hasSec && wc > 0
                  ? Math.max(1, Math.round((wc / secNum) * 60))
                  : null;
                const computedSec = hasSec
                  ? Number(secNum.toFixed(2))
                  : hasWpm && wc > 0
                  ? Number(((wc / wpmNum) * 60).toFixed(2))
                  : null;
                setSrSaving(true);
                try {
                  const saved = await speedReadingService.upsertTeacherAttempt(teacherId ?? '', {
                    id: srEditingAttempt?.id,
                    task_id: srTaskId,
                    student_id: student.id,
                    task_title: pickedTask?.title,
                    attempt_context: srContext,
                    reading_seconds: computedSec,
                    wpm_score: computedWpm,
                    pacer_max_wpm: Number.isFinite(pacerNum) && pacerNum > 0 ? Math.round(pacerNum) : null,
                    comprehension_correct: Number(srCompCorrect) || 0,
                    comprehension_total: Number(srCompTotal) || 0,
                    scan_correct: Number(srScanCorrect) || 0,
                    scan_total: Number(srScanTotal) || 0,
                  });
                  setSpeedReadingAttempts((prev) =>
                    srEditingAttempt
                      ? prev.map((a) => (a.id === saved.id ? saved : a))
                      : [...prev, saved]
                  );
                  setSrModalOpen(false);
                  setSrEditingAttempt(null);
                  onNotify(
                    srEditingAttempt
                      ? 'Đã cập nhật chỉ số Đọc nhanh!'
                      : 'Đã nhập bù chỉ số Đọc nhanh!',
                    'success'
                  );
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Không thể lưu chỉ số Đọc nhanh.', 'error');
                } finally {
                  setSrSaving(false);
                }
              }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Bài Đọc nhanh</span>
                  <select
                    value={srTaskId}
                    disabled={Boolean(srEditingAttempt)}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSrTaskId(nextId);
                      const t = speedReadingTasks.find((x) => x.id === nextId);
                      if (t && !srEditingAttempt) {
                        setSrCompTotal(String(t.comprehension_questions.length));
                        setSrScanTotal(String(t.scan_items.length));
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
                  >
                    {speedReadingTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.word_count} từ)
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Loại lượt</span>
                  <select
                    value={srContext}
                    onChange={(e) =>
                      setSrContext(e.target.value === 'self_practice' ? 'self_practice' : 'homework')
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="homework">Bài giao</option>
                    <option value="self_practice">Tự luyện</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Thời gian đọc (giây)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    value={srReadingSec}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSrReadingSec(val);
                      const n = Number(val);
                      if (Number.isFinite(n) && n > 0 && wc > 0) {
                        setSrWpm(String(Math.max(1, Math.round((wc / n) * 60))));
                      }
                    }}
                    placeholder="VD: 120"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">WPM thực tế</span>
                  <input
                    type="number"
                    min="1"
                    max="1200"
                    value={srWpm}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSrWpm(val);
                      const n = Number(val);
                      if (Number.isFinite(n) && n > 0 && wc > 0) {
                        setSrReadingSec(String(Number(((wc / n) * 60).toFixed(1))));
                      }
                    }}
                    placeholder="VD: 175"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Pacer cao nhất</span>
                  <input
                    type="number"
                    min="40"
                    max="600"
                    value={srPacerWpm}
                    onChange={(e) => setSrPacerWpm(e.target.value)}
                    placeholder="Tùy chọn"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white tabular-nums"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Quiz đúng</span>
                  <input
                    type="number"
                    min="0"
                    value={srCompCorrect}
                    onChange={(e) => setSrCompCorrect(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Tổng Quiz</span>
                  <input
                    type="number"
                    min="0"
                    value={srCompTotal}
                    onChange={(e) => setSrCompTotal(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Scan đúng</span>
                  <input
                    type="number"
                    min="0"
                    value={srScanCorrect}
                    onChange={(e) => setSrScanCorrect(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Tổng Scan</span>
                  <input
                    type="number"
                    min="0"
                    value={srScanTotal}
                    onChange={(e) => setSrScanTotal(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white tabular-nums"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSrModalOpen(false);
                    setSrEditingAttempt(null);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={srSaving}
                  className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{srSaving ? 'Đang lưu...' : 'Lưu chỉ số'}</span>
                </button>
              </div>
            </form>
          );
        })() : null}
      </Modal>

      <ConfirmModal
        open={Boolean(srDeleteTarget)}
        title="Xóa lượt nộp Đọc nhanh?"
        message="Bạn có chắc muốn xóa lượt ghi nhận tốc độ đọc này khỏi biểu đồ của học sinh?"
        confirmLabel="Xóa lượt"
        onConfirm={async () => {
          if (!srDeleteTarget) return;
          try {
            await speedReadingService.deleteTeacherAttempt(srDeleteTarget.id);
            setSpeedReadingAttempts((prev) => prev.filter((a) => a.id !== srDeleteTarget.id));
            setSrDeleteTarget(null);
            onNotify('Đã xóa lượt nộp Đọc nhanh.', 'info');
          } catch (err) {
            onNotify(err instanceof Error ? err.message : 'Không thể xóa lượt nộp.', 'error');
          }
        }}
        onCancel={() => setSrDeleteTarget(null)}
      />

      {diagnosticReportOpen ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Báo cáo Chẩn đoán 5 Lớp..." />}>
          <StudentDiagnosticReportModal
            studentTagAttempts={workspace.studentTagAttempts}
            open={diagnosticReportOpen}
            onClose={() => setDiagnosticReportOpen(false)}
            student={student}
            allStudents={workspace.students}
            errorBank={workspace.errorBank}
            assignments={workspace.assignments}
            questions={workspace.questions}
            submissions={workspace.submissions}
            submissionAnswers={workspace.submissionAnswers}
            listeningRedos={listeningRedos}
            readingBooks={workspace.readingBooks}
            readingSections={workspace.readingSections}
            readingSubmissions={workspace.readingSubmissions}
            classes={workspace.classes}
            classMembers={workspace.classMembers}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}
    </div>
  );
};
