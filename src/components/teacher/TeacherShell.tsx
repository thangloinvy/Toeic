import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ClassTrackFilterBar } from './classes/ClassTrackFilterBar';
import { ClassManagerModal } from './classes/ClassManagerModal';
import { classTrackService } from '../../services/modules/classTrackService';
import type { AssignmentTrack } from '../../types';

const TeacherSpeedReadingTab = React.lazy(() =>
  import('../speed-reading/TeacherSpeedReadingTab').then((m) => ({
    default: m.TeacherSpeedReadingTab,
  }))
);
const TeacherWritingStudio = React.lazy(() =>
  import('../writing/TeacherWritingStudio').then((m) => ({
    default: m.TeacherWritingStudio,
  }))
);
const TeacherSpeakingHubTab = React.lazy(() =>
  import('../speaking/TeacherSpeakingHubTab').then((m) => ({
    default: m.TeacherSpeakingHubTab,
  }))
);
import {
  BarChart3,
  BookOpen,
  Copy,
  Database,
  Download,
  Eye,
  FolderKanban,
  Inbox,
  Layers,
  Link2,
  LogOut,
  Mic,
  PenTool,
  RotateCcw,
  Sparkles,
  Upload,
  Zap,
} from 'lucide-react';
import { StudentAiReportModal } from './StudentAiReportModal';
import { dataService } from '../../services/dataService';
import {
  exportDemoSnapshotJson,
  importDemoSnapshotJson,
  resetDemoSnapshot,
} from '../../services/demoStore';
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
} from '../../types';
import { DraftQuestionInput, EditableQuestionDraft } from '../../utils/bulkParser';
import { AnalyzedAnswerRow } from '../../utils/reporting';
import { buildStudentHubLink } from '../../utils/routing';
import { getTodayDateString } from '../../utils/srs';
import { ConfirmModal } from '../ui/ConfirmModal';
import { AssignmentsTab } from './AssignmentsTab';
import { SubmissionsInboxTab } from './SubmissionsInboxTab';
import { SupabaseSettingsModal } from './SupabaseSettingsModal';
import { TeacherAnalyticsTab } from './TeacherAnalyticsTab';
import { TeacherErrorBankTab } from './TeacherErrorBankTab';
import { TeacherReadingTab } from './TeacherReadingTab';
import { TeacherVocabTab } from './TeacherVocabTab';

interface TeacherShellProps {
  teacher: TeacherProfile;
  onSignOut: () => void;
  onOpenStudentLink: (code: string, options?: { preview?: boolean }) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const NAV_ITEMS: Array<{
  id: TeacherTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'submissions', label: 'Bài đã nộp', shortLabel: 'Bài nộp', icon: Inbox },
  { id: 'assignments', label: 'Giao bài & Link', shortLabel: 'Giao bài', icon: Link2 },
  { id: 'error-bank', label: 'Kho Câu yếu', shortLabel: 'Câu yếu', icon: FolderKanban },
  { id: 'analytics', label: 'Phân tích dài hạn', shortLabel: 'Phân tích', icon: BarChart3 },
  { id: 'vocab', label: 'Từ đa nghĩa SRS', shortLabel: 'Từ vựng', icon: Layers },
  { id: 'reading', label: 'Đọc mở rộng', shortLabel: 'Đọc sách', icon: BookOpen },
  { id: 'speed-reading', label: 'Đọc nhanh (Speed Lab)', shortLabel: 'Đọc nhanh', icon: Zap },
  { id: 'writing', label: 'IELTS Writing Studio', shortLabel: 'Writing', icon: PenTool },
  { id: 'speaking', label: 'Speaking & Shadowing', shortLabel: 'Speaking', icon: Mic },
];

export const TeacherShell: React.FC<TeacherShellProps> = ({
  teacher,
  onSignOut,
  onOpenStudentLink,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<TeacherTab>('submissions');
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [preselectedErrorIds, setPreselectedErrorIds] = useState<string[] | undefined>(undefined);
  const [drillPreset, setDrillPreset] = useState<DrillPresetConfig | null>(null);
  const [errorBankPartFilter, setErrorBankPartFilter] = useState<ToeicPart | 'all'>('all');
  const [builderOpenFromErrorBank, setBuilderOpenFromErrorBank] = useState(false);

  const [supabaseModalOpen, setSupabaseModalOpen] = useState(false);
  const [aiReportOpen, setAiReportOpen] = useState(false);
  const [resetDemoOpen, setResetDemoOpen] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState<string | 'all'>('all');
  const [selectedTrack, setSelectedTrack] = useState<AssignmentTrack | 'all'>('all');
  const [classManagerOpen, setClassManagerOpen] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [confirmResetDemoStudentOpen, setConfirmResetDemoStudentOpen] = useState(false);

  const demoStudent = useMemo(
    () => workspace?.students.find((s) => s.is_demo_account) ?? null,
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
      const res = await classTrackService.resetDemoStudentHistory(demoStudent.id);
      await loadWorkspace();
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

  const loadWorkspace = async () => {
    try {
      setLoadError('');
      const snap = await dataService.fetchWorkspace();
      setWorkspace(snap);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Không thể tải dữ liệu.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWorkspace();
    const unsub = dataService.subscribeToSubmissions(() => {
      void loadWorkspace();
      onNotify('Có bài nộp mới từ học sinh vừa được đồng bộ!', 'info');
    });
    return unsub;
  }, [teacher.id]);

  const unreadSubmissions =
    workspace?.submissions.filter((s) => s.status === 'submitted').length ?? 0;

  const pendingReadingReviews =
    workspace?.readingSubmissions?.filter((sub) => {
      if (sub.status !== 'submitted') return false;
      return (workspace.readingActivities ?? []).some(
        (a) => a.section_id === sub.section_id && a.grading_mode === 'teacher_review'
      );
    }).length ?? 0;

  const pendingVocabRequestsCount =
    workspace?.vocabCards.filter((c) => c.status === 'pending').length ?? 0;

  const pendingErrorTagReviewCount =
    workspace?.errorBank.filter((e) => !e.tag_verified && e.status !== 'mastered')
      .length ?? 0;

  const handleMarkReviewed = async (subId: string) => {
    await dataService.markSubmissionReviewed(subId);
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            submissions: prev.submissions.map((s) =>
              s.id === subId ? { ...s, status: 'reviewed' } : s
            ),
          }
        : prev
    );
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
    onNotify(folder.id ? `Đã đổi tên thư mục "${saved.name}".` : `Đã tạo thư mục "${saved.name}".`);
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
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string }
  ) => {
    const saved = await dataService.upsertVocabCard(teacher.id, card);
    await loadWorkspace();
    onNotify(
      card.id
        ? `Đã cập nhật "${saved.word}" trong bộ từ vựng.`
        : `Đã thêm "${saved.word}" vào bộ từ vựng & Kho chung.`
    );
  };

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

  const handleExportJson = () => {
    const jsonStr = dataService.isLiveSupabase()
      ? JSON.stringify(workspace, null, 2)
      : exportDemoSnapshotJson();
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `toeic-cbt-backup-${getTodayDateString()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Đã xuất tệp sao lưu JSON.');
  };

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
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
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Navbar (hidden when printing A4) */}
      <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-14 gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-sm shrink-0">
                T1
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900 text-sm truncate">
                    TOEIC 1-1 Coach
                  </span>
                  <span
                    className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-slate-100 text-slate-600 border border-slate-200 rounded"
                    title={`Phiên bản ${__APP_VERSION__} (Build ${__BUILD_DATE__})`}
                  >
                    v{__APP_VERSION__}
                  </span>
                  <span className="hidden md:inline-block text-xs text-slate-500">
                    • {teacher.name}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {workspace?.students[0] ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const stu = workspace.students[0];
                      const link = buildStudentHubLink();
                      const msg = `Chào ${stu.name}, đây là Cổng tự học TOEIC 1-1 của em (xem bài tập, học Flashcard SRS & chơi game từ vựng):\n• Link Cổng Học sinh: ${link}\n• Mã PIN đăng nhập của em: ${stu.pin_code}`;
                      navigator.clipboard
                        ?.writeText(msg)
                        .then(() =>
                          onNotify('Đã copy Link Cổng Học sinh + Mã PIN để gửi qua Zalo!')
                        )
                        .catch(() => onNotify(`Link Cổng Học sinh: ${link}`, 'info'));
                    }}
                    className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100"
                    title="Copy link /student kèm tin nhắn mẫu và mã PIN gửi học sinh"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Link Cổng Học sinh</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const stu = workspace.students[0];
                      const previewUrl = buildStudentHubLink({
                        preview: true,
                        studentId: stu.id,
                      });
                      window.open(previewUrl, '_blank', 'noopener');
                    }}
                    className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 hover:bg-amber-100"
                    title="Mở Cổng Học sinh ở chế độ Xem thử (bỏ qua PIN, không lưu dữ liệu thử)"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Xem thử Cổng Học sinh</span>
                  </button>
                </>
              ) : null}

              <button
                type="button"
                onClick={() => setSupabaseModalOpen(true)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                  dataService.isLiveSupabase()
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {dataService.isLiveSupabase() ? 'Supabase Live' : 'Demo Sandbox'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setAiReportOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 border border-indigo-600 rounded-lg hover:bg-indigo-700"
                title="Xuất báo cáo tiến độ từng học sinh để gửi AI phân tích"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Báo cáo AI</span>
              </button>

              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                title="Xuất dữ liệu JSON"
              >
                <Download className="w-3.5 h-3.5 text-blue-600" />
                <span className="hidden lg:inline">Xuất JSON</span>
              </button>

              {!dataService.isLiveSupabase() ? (
                <>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                    title="Nhập dữ liệu JSON"
                  >
                    <Upload className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="hidden lg:inline">Nhập JSON</span>
                  </button>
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
                  <button
                    type="button"
                    onClick={() => setResetDemoOpen(true)}
                    className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
                    title="Khôi phục dữ liệu mẫu"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : null}

              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                title="Đăng xuất"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Đăng xuất</span>
              </button>
            </div>
          </div>

          <nav className="flex items-center gap-0.5 sm:gap-1 overflow-x-auto -mb-px">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2.5 text-xs sm:text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                    active
                      ? 'border-blue-600 text-blue-700 bg-blue-50/40'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
                  <span className="hidden md:inline">{item.label}</span>
                  <span className="md:hidden">{item.shortLabel}</span>
                  {item.id === 'submissions' && unreadSubmissions > 0 ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-bold bg-emerald-100 text-emerald-800 rounded-full tabular-nums">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      {unreadSubmissions}
                    </span>
                  ) : null}
                  {item.id === 'error-bank' && pendingErrorTagReviewCount > 0 ? (
                    <span
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-bold bg-amber-100 text-amber-900 rounded-full tabular-nums"
                      title="Số câu lỗi tự động gắn nhãn đang chờ GV kiểm tra"
                    >
                      {pendingErrorTagReviewCount}
                    </span>
                  ) : null}
                  {item.id === 'vocab' && pendingVocabRequestsCount > 0 ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-bold bg-rose-600 text-white rounded-full tabular-nums">
                      {pendingVocabRequestsCount}
                    </span>
                  ) : null}
                  {item.id === 'reading' && pendingReadingReviews > 0 ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-bold bg-orange-100 text-orange-800 rounded-full tabular-nums">
                      <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                      {pendingReadingReviews}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {workspace && (
        <ClassTrackFilterBar
          classes={workspace.classes ?? []}
          classMembers={workspace.classMembers ?? []}
          students={workspace.students}
          selectedClassId={selectedClassId}
          onSelectClass={setSelectedClassId}
          selectedTrack={selectedTrack}
          onSelectTrack={setSelectedTrack}
          onOpenClassManager={() => setClassManagerOpen(true)}
          onQuickOpenDemoStudent={handleQuickOpenDemoStudent}
          onQuickResetDemoStudent={() => setConfirmResetDemoStudentOpen(true)}
          demoBusy={demoBusy}
        />
      )}

      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-6">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
            Đang tải dữ liệu Cổng Giáo viên...
          </div>
        ) : loadError ? (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-sm text-rose-800">
            {loadError}
          </div>
        ) : workspace ? (
          <>
            {dataService.isLiveSupabase() && workspace.students.length === 0 ? (
              <div className="mb-5 bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-blue-950">
                    Kết nối Supabase Live thành công!
                  </div>
                  <p className="text-xs text-blue-800 mt-0.5">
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
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 shrink-0"
                >
                  {seedingCloud ? 'Đang khởi tạo...' : 'Khởi tạo dữ liệu mẫu lên Supabase'}
                </button>
              </div>
            ) : null}

            {activeTab === 'submissions' ? (
              <SubmissionsInboxTab
                workspace={workspace}
                onRefresh={() => void loadWorkspace()}
                onMarkReviewed={handleMarkReviewed}
                onDeleteSubmission={handleDeleteSingleSubmission}
                onUpdateErrorItem={handleUpdateErrorItem}
                onCreateErrorItemFromRow={handleCreateErrorItemFromRow}
                onSaveVocabCard={handleSaveVocabCard}
                onNotify={(m) => onNotify(m)}
              />
            ) : null}

            {activeTab === 'assignments' ? (
              <AssignmentsTab
                workspace={workspace}
                selectedClassId={selectedClassId}
                selectedTrack={selectedTrack}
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
            ) : null}

            {activeTab === 'error-bank' ? (
              <TeacherErrorBankTab
                errorBank={workspace.errorBank}
                students={workspace.students}
                vocabCards={workspace.vocabCards}
                initialPartFilter={errorBankPartFilter}
                onReloadWorkspace={loadWorkspace}
                onNotify={(m, t) => onNotify(m, t)}
                onSaveVocabCard={handleSaveVocabCard}
                onAddErrorItem={async (item) => {
                  const created = await dataService.addErrorBankItem(teacher.id, item);
                  setWorkspace((p) =>
                    p ? { ...p, errorBank: [created, ...p.errorBank] } : p
                  );
                  onNotify('Đã thêm câu vào Kho Câu yếu.');
                }}
                onUpdateErrorItem={handleUpdateErrorItem}
                onDeleteErrorItem={async (id) => {
                  await dataService.deleteErrorBankItem(id);
                  setWorkspace((p) =>
                    p ? { ...p, errorBank: p.errorBank.filter((e) => e.id !== id) } : p
                  );
                  onNotify('Đã xóa câu khỏi Kho Câu yếu.', 'info');
                }}
                onBuildDrillFromErrorIds={(ids) => {
                  setPreselectedErrorIds(ids);
                  setBuilderOpenFromErrorBank(true);
                  setActiveTab('assignments');
                }}
              />
            ) : null}

            {activeTab === 'analytics' ? (
              <TeacherAnalyticsTab
                workspace={workspace}
                teacherId={teacher.id}
                selectedClassId={selectedClassId}
                selectedTrack={selectedTrack}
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
                onNotify={(m, t) => onNotify(m, t)}
              />
            ) : null}

            {activeTab === 'vocab' ? (
              <TeacherVocabTab
                teacherId={teacher.id}
                vocabCards={workspace.vocabCards}
                vocabLibrary={workspace.vocabLibrary ?? []}
                vocabGameSessions={workspace.vocabGameSessions ?? []}
                students={workspace.students}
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
            ) : null}

            {activeTab === 'reading' ? (
              <TeacherReadingTab
                teacherId={teacher.id}
                workspace={workspace}
                onReloadWorkspace={loadWorkspace}
                onSaveVocabCard={handleSaveVocabCard}
                onNotify={(m, t) => onNotify(m, t)}
              />
            ) : null}

            {activeTab === 'speed-reading' ? (
              <Suspense
                fallback={
                  <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                    Đang tải Trạm Luyện Đọc Nhanh...
                  </div>
                }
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
              <Suspense
                fallback={
                  <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                    Đang tải IELTS Writing Studio...
                  </div>
                }
              >
                <TeacherWritingStudio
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

            {activeTab === 'speaking' ? (
              <Suspense
                fallback={
                  <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                    Đang tải Speaking & Shadowing Hub...
                  </div>
                }
              >
                <TeacherSpeakingHubTab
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
          </>
        ) : null}
      </main>

      <SupabaseSettingsModal
        open={supabaseModalOpen}
        onClose={() => setSupabaseModalOpen(false)}
        onConfigChanged={(msg, requiresReauth) => {
          onNotify(msg, 'info');
          if (requiresReauth) onSignOut();
        }}
      />

      {workspace ? (
        <StudentAiReportModal
          open={aiReportOpen}
          onClose={() => setAiReportOpen(false)}
          workspace={workspace}
          onNotify={onNotify}
        />
      ) : null}

      <ConfirmModal
        open={resetDemoOpen}
        title="Khôi phục dữ liệu mẫu ban đầu?"
        message="Đưa học sinh mẫu Minh Khôi (460 → 600), bài Micro-Homework HW-460 đã nộp sẵn, DRILL-P5, Error Bank và 8 từ đa nghĩa về trạng thái khởi tạo."
        confirmLabel="Khôi phục dữ liệu mẫu"
        onConfirm={() => {
          const fresh = resetDemoSnapshot();
          setWorkspace(fresh);
          setResetDemoOpen(false);
          onNotify('Đã khôi phục dữ liệu Demo ban đầu.', 'info');
        }}
        onCancel={() => setResetDemoOpen(false)}
      />

      {workspace && (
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
