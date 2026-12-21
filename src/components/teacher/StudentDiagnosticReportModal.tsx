import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  FileJson,
  FileSpreadsheet,
  FileText,
  Layers,
  Send,
  Sparkles,
} from 'lucide-react';
import type {
  AssignmentRecord,
  ClassMemberRecord,
  ClassRecord,
  ErrorBankRecord,
  ErrorRedoTaskRecord,
  ListeningRedoWithSubmission,
  QuestionRecord,
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingSubmissionRecord,
  StudentFeedbackNotificationRecord,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  VocabCardRecord,
} from '../../types';
import { feedbackReceiptService } from '../../services/modules/feedbackReceiptService';
import { errorRedoService } from '../../services/modules/errorRedoService';
import { listeningRedoService } from '../../services/modules/listeningRedoService';
import { dataService } from '../../services/dataService';
import {
  buildEightModuleParentReportSummary,
  buildStudentFiveLayerDiagnosticReport,
  formatEightModuleParentReportText,
  type DiagnosticReportScope,
  type StudentDiagnosticContextData,
} from '../../utils/studentDiagnosticReportBuilder';
import {
  momentumService,
  type StudentMomentumTelemetry,
} from '../../services/modules/momentumService';
import { Modal } from '../ui/Modal';
import { WeeklyProgressSharePanel } from './WeeklyProgressSharePanel';

export interface StudentDiagnosticReportModalProps {
  open: boolean;
  onClose: () => void;
  student: StudentRecord | null;
  allStudents?: readonly StudentRecord[];
  errorBank: readonly ErrorBankRecord[];
  studentTagAttempts?: StudentDiagnosticContextData['studentTagAttempts'];
  assignments?: readonly AssignmentRecord[];
  questions?: readonly QuestionRecord[];
  submissions?: readonly SubmissionRecord[];
  submissionAnswers?: readonly SubmissionAnswerRecord[];
  listeningRedos?: readonly ListeningRedoWithSubmission[];
  errorRedos?: readonly ErrorRedoTaskRecord[];
  feedbackNotifications?: readonly StudentFeedbackNotificationRecord[];
  readingBooks?: readonly ReadingBookRecord[];
  readingSections?: readonly ReadingSectionRecord[];
  readingSubmissions?: readonly ReadingSubmissionRecord[];
  vocabCards?: readonly VocabCardRecord[];
  classes?: readonly ClassRecord[];
  classMembers?: readonly ClassMemberRecord[];
  selectedErrorIds?: readonly string[];
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const StudentDiagnosticReportModal: React.FC<StudentDiagnosticReportModalProps> = ({
  open,
  onClose,
  student,
  allStudents,
  studentTagAttempts,
  errorBank,
  assignments = [],
  questions = [],
  submissions = [],
  submissionAnswers = [],
  listeningRedos,
  errorRedos,
  feedbackNotifications,
  readingBooks,
  readingSections,
  readingSubmissions,
  vocabCards,
  classes = [],
  classMembers = [],
  selectedErrorIds,
  onNotify,
}) => {
  const [modalMode, setModalMode] = useState<'diagnostic' | 'weekly_card'>('diagnostic');
  const [studentMomentum, setStudentMomentum] = useState<StudentMomentumTelemetry | null>(null);

  useEffect(() => {
    if (!open || !student?.id) return;
    let active = true;
    void momentumService
      .fetchTeacherMomentumAlerts(3)
      .then((list) => {
        if (!active) return;
        setStudentMomentum(list.find((r) => r.student_id === student.id) ?? null);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, student?.id]);

  const eightModuleParentData = useMemo(() => {
    if (!student || !studentMomentum) return null;
    return buildEightModuleParentReportSummary({
      studentName: student.name,
      telemetry: studentMomentum,
    });
  }, [student, studentMomentum]);
  const [includeQuestionDetails, setIncludeQuestionDetails] = useState(true);
  const [scope, setScope] = useState<DiagnosticReportScope>('all_pending');
  const [previewTab, setPreviewTab] = useState<'visual' | 'text'>('visual');
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentAtLabel, setSentAtLabel] = useState<string | null>(null);

  const [fetchedReceipts, setFetchedReceipts] = useState<StudentFeedbackNotificationRecord[]>([]);
  const [fetchedErrorRedos, setFetchedErrorRedos] = useState<ErrorRedoTaskRecord[]>([]);
  const [fetchedListeningRedos, setFetchedListeningRedos] = useState<
    ListeningRedoWithSubmission[]
  >([]);
  const [fetchedReading, setFetchedReading] = useState<{
    books: ReadingBookRecord[];
    sections: ReadingSectionRecord[];
    submissions: ReadingSubmissionRecord[];
    vocabCards: VocabCardRecord[];
  } | null>(null);

  useEffect(() => {
    if (!open || !student) {
      setSentAtLabel(null);
      return;
    }
    let active = true;

    if (!feedbackNotifications) {
      feedbackReceiptService
        .fetchTeacherFeedbackReceipts()
        .then((rows) => {
          if (active) setFetchedReceipts(rows.filter((r) => r.student_id === student.id));
        })
        .catch(() => {
          if (active) setFetchedReceipts([]);
        });
    }

    if (!errorRedos) {
      errorRedoService
        .fetchTeacherTasks()
        .then((rows) => {
          if (active) setFetchedErrorRedos(rows.filter((r) => r.student_id === student.id));
        })
        .catch(() => {
          if (active) setFetchedErrorRedos([]);
        });
    }

    if (!listeningRedos) {
      listeningRedoService
        .fetchTeacherTasks()
        .then((rows) => {
          if (active) {
            setFetchedListeningRedos(
              rows.filter((r) => r.task?.student_id === student.id)
            );
          }
        })
        .catch(() => {
          if (active) setFetchedListeningRedos([]);
        });
    }

    if (!readingBooks || !readingSections || !readingSubmissions || !vocabCards) {
      dataService
        .fetchWorkspace()
        .then((ws) => {
          if (!active) return;
          setFetchedReading({
            books: ws.readingBooks ?? [],
            sections: ws.readingSections ?? [],
            submissions: (ws.readingSubmissions ?? []).filter(
              (rs) => rs.student_id === student.id
            ),
            vocabCards: (ws.vocabCards ?? []).filter(
              (vc) => vc.student_id === student.id
            ),
          });
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
    };
  }, [
    open,
    student,
    feedbackNotifications,
    errorRedos,
    listeningRedos,
    readingBooks,
    readingSections,
    readingSubmissions,
    vocabCards,
  ]);

  const diagnosticContextData = useMemo<StudentDiagnosticContextData>(
    () => ({
      allStudents,
      studentTagAttempts,
      errorBank,
      assignments,
      questions,
      submissions,
      submissionAnswers,
      listeningRedos: listeningRedos ?? fetchedListeningRedos,
      errorRedos: errorRedos ?? fetchedErrorRedos,
      feedbackNotifications: feedbackNotifications ?? fetchedReceipts,
      readingBooks: readingBooks ?? fetchedReading?.books ?? [],
      readingSections: readingSections ?? fetchedReading?.sections ?? [],
      readingSubmissions: readingSubmissions ?? fetchedReading?.submissions ?? [],
      vocabCards: vocabCards ?? fetchedReading?.vocabCards ?? [],
      classes,
      classMembers,
    }),
    [
      allStudents,
      studentTagAttempts,
      errorBank,
      assignments,
      questions,
      submissions,
      submissionAnswers,
      listeningRedos,
      fetchedListeningRedos,
      errorRedos,
      fetchedErrorRedos,
      feedbackNotifications,
      fetchedReceipts,
      readingBooks,
      readingSections,
      readingSubmissions,
      vocabCards,
      fetchedReading,
      classes,
      classMembers,
    ]
  );

  const built = useMemo(() => {
    if (!open || !student) return null;
    return buildStudentFiveLayerDiagnosticReport(student, diagnosticContextData, {
      includeQuestionDetails,
      scope,
      selectedErrorIds,
    });
  }, [open, student, diagnosticContextData, includeQuestionDetails, scope, selectedErrorIds]);

  if (!student || !built) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Báo cáo dữ liệu 5 lớp"
        maxWidthClass="max-w-4xl"
      >
        <div className="p-6 text-center text-sm text-fc-muted">
          Chưa chọn học sinh để tổng hợp báo cáo.
        </div>
      </Modal>
    );
  }

  const { reportPayload, formattedText, conciseSummaryForReceipt, rowsForExport } = built;
  const p = reportPayload;
  const safeFileName = student.name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

  const handleCopyData = async () => {
    try {
      await navigator.clipboard.writeText(formattedText);
      setCopied(true);
      onNotify?.('Đã copy toàn bộ dữ liệu báo cáo 5 lớp vào clipboard!', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify?.('Không thể truy cập clipboard trên trình duyệt này.', 'error');
    }
  };

  const handleDownloadCsv = () => {
    const headers = [
      'lop_du_lieu',
      'hoc_sinh',
      'ky_nang',
      'part',
      'nhan_loi',
      'so_cau_sai',
      'tong_lan_sai',
      'ty_le_chinh_xac_pct',
      'chi_tiet',
    ];
    const csvLines = [
      headers.join(','),
      ...rowsForExport.map((row) =>
        headers.map((h) => escapeCsvCell(row[h] ?? '')).join(',')
      ),
    ];
    downloadBlob(
      `\uFEFF${csvLines.join('\n')}`,
      `bao-cao-5-lop-${safeFileName || 'hoc-sinh'}.csv`,
      'text/csv'
    );
    onNotify?.('Đã tải file CSV dữ liệu 5 lớp (UTF-8)!', 'success');
  };

  const handleDownloadJson = () => {
    downloadBlob(
      JSON.stringify(reportPayload, null, 2),
      `bao-cao-5-lop-${safeFileName || 'hoc-sinh'}.json`,
      'application/json'
    );
    onNotify?.('Đã tải file JSON dữ liệu 5 lớp!', 'success');
  };

  const handleSendReport = async () => {
    if (!student || sending) return;
    setSending(true);
    try {
      const sourceId = `diag5-${student.id}-${new Date().toISOString().slice(0, 10)}`;
      const rec = await feedbackReceiptService.notifyStudentOfTeacherFeedback({
        studentId: student.id,
        moduleType: 'exam',
        sourceId,
        title: `Báo cáo dữ liệu 5 lớp · ${student.name}`,
        summaryPreview: conciseSummaryForReceipt,
        requiresRedo: false,
      });
      if (rec) {
        setFetchedReceipts((prev) => [
          rec,
          ...prev.filter((r) => r.id !== rec.id),
        ]);
      }
      const nowLabel = new Date().toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setSentAtLabel(nowLabel);
      onNotify?.(
        `Đã gửi báo cáo dữ liệu 5 lớp cho ${student.name} qua kênh phản hồi hệ thống!`,
        'success'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể gửi báo cáo cho học sinh.',
        'error'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        modalMode === 'weekly_card'
          ? `Thẻ Tổng kết Tuần · ${student.name}`
          : `Gửi báo cáo dữ liệu 5 lớp · ${student.name}`
      }
      subtitle={
        modalMode === 'weekly_card'
          ? 'Thẻ đồ họa & tóm tắt tiến bộ tuần khích lệ, dễ hiểu để chia sẻ cho Học viên / Phụ huynh'
          : 'Bản tổng hợp số liệu gốc theo học sinh đang chọn — không thêm thắt lời khuyên hay nhận xét'
      }
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-4">
        {/* Top Mode Switcher: 5-Layer Diagnostic (Pure Teacher) vs Weekly Share Card (Student/Parent) */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--fc-ui-divider)] pb-3">
          <button
            type="button"
            onClick={() => setModalMode('diagnostic')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-colors ${
              modalMode === 'diagnostic'
                ? 'bg-fc-rail text-white shadow-xs'
                : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Báo cáo Chẩn đoán 5 Lớp (Chuyên môn GV)</span>
          </button>
          <button
            type="button"
            onClick={() => setModalMode('weekly_card')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-colors ${
              modalMode === 'weekly_card'
                ? 'bg-[var(--fc-study-primary)] text-white shadow-xs'
                : 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Thẻ Tổng kết Tuần (Gửi Học viên / Phụ huynh)</span>
          </button>
        </div>

        {modalMode === 'weekly_card' ? (
          <WeeklyProgressSharePanel
            student={student}
            contextData={diagnosticContextData}
            safeFileName={safeFileName}
            onNotify={onNotify}
          />
        ) : (
          <>
        {eightModuleParentData ? (
          <div className="rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-ui-surface)] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold text-[var(--fc-ui-text)]">
                  Bảng Số Liệu Tổng Hợp 8 Kỹ Năng (Dùng viết Báo cáo Phụ huynh)
                </h4>
                <p className="text-[11px] text-[var(--fc-ui-muted)]">
                  Nhịp học Cloud: chuỗi {eightModuleParentData.streakDays} ngày · {eightModuleParentData.activeDays14d}/14 ngày gần nhất · tồn {eightModuleParentData.dueSrsCount} thẻ FSRS
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const text = formatEightModuleParentReportText(eightModuleParentData);
                  navigator.clipboard?.writeText(text).then(() => {
                    onNotify?.('Đã copy Bảng Số liệu 8 Kỹ năng để bạn viết báo cáo Phụ huynh!', 'success');
                  });
                }}
                className="fc-button px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Số liệu 8 Kỹ năng</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {eightModuleParentData.rows.map((row) => (
                <div
                  key={row.moduleKey}
                  className="rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 py-2"
                >
                  <div className="text-[11px] font-bold text-[var(--fc-ui-text)] truncate">
                    {row.moduleLabel}
                  </div>
                  <div className="mt-1 text-xs font-extrabold text-[var(--fc-ui-text)] tabular-nums">
                    {row.count7d} <span className="font-normal text-[var(--fc-ui-muted)]">/ 7n ·</span> {row.count30d}{' '}
                    <span className="font-normal text-[var(--fc-ui-muted)]">/ 30n</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-[var(--fc-ui-muted)] truncate">
                    {row.detail}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
        {/* Controls Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-xl p-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Chế độ nhóm vs chi tiết */}
            <div className="inline-flex rounded-lg border border-[var(--fc-ui-divider)] bg-white p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setIncludeQuestionDetails(false)}
                className={`px-2.5 py-1.5 rounded-md transition-colors ${
                  !includeQuestionDetails
                    ? 'bg-fc-rail text-white'
                    : 'text-fc-muted hover:text-[var(--fc-ui-text)]'
                }`}
              >
                Gộp theo nhóm/Part
              </button>
              <button
                type="button"
                onClick={() => setIncludeQuestionDetails(true)}
                className={`px-2.5 py-1.5 rounded-md transition-colors ${
                  includeQuestionDetails
                    ? 'bg-fc-rail text-white'
                    : 'text-fc-muted hover:text-[var(--fc-ui-text)]'
                }`}
              >
                Kèm chi tiết từng câu sai
              </button>
            </div>

            {/* Lọc phạm vi */}
            <div className="inline-flex rounded-lg border border-[var(--fc-ui-divider)] bg-white p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setScope('all_pending')}
                className={`px-2.5 py-1.5 rounded-md transition-colors ${
                  scope === 'all_pending'
                    ? 'bg-[var(--fc-study-primary)] text-white'
                    : 'text-fc-muted hover:text-[var(--fc-ui-text)]'
                }`}
              >
                Tất cả câu đang tồn đọng
              </button>
              <button
                type="button"
                onClick={() => setScope('unmastered_only')}
                className={`px-2.5 py-1.5 rounded-md transition-colors ${
                  scope === 'unmastered_only'
                    ? 'bg-[var(--fc-study-primary)] text-white'
                    : 'text-fc-muted hover:text-[var(--fc-ui-text)]'
                }`}
              >
                Chỉ câu chưa làm chủ
              </button>
            </div>
          </div>

          <div className="inline-flex rounded-lg border border-[var(--fc-ui-divider)] bg-white p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setPreviewTab('visual')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md ${
                previewTab === 'visual' ? 'bg-fc-rail text-white' : 'text-fc-muted'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>5 Lớp trực quan</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewTab('text')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md ${
                previewTab === 'text' ? 'bg-fc-rail text-white' : 'text-fc-muted'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Văn bản thuần</span>
            </button>
          </div>
        </div>

        {/* Action Buttons Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs text-fc-muted font-medium">
            <Database className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
            <span>
              Cô lập dữ liệu: <b>{student.name}</b> ({p.meta.filteredErrorCount} câu lỗi trong phạm vi)
            </span>
            {sentAtLabel ? (
              <span className="ml-2 px-2 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/25 text-[11px] font-bold">
                ✓ Đã gửi lúc {sentAtLabel}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyData()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-white border border-fc-control hover:bg-[var(--fc-study-workspace)] text-fc-text"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[var(--fc-study-success)]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>Copy dữ liệu</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-white border border-[var(--fc-study-success)]/35 hover:bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Tải CSV</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-white border border-fc-selected-border hover:bg-fc-selected text-fc-pressed"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>Tải JSON</span>
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => void handleSendReport()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-extrabold bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-50 text-white shadow-xs"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? 'Đang gửi...' : 'Gửi báo cáo'}</span>
            </button>
          </div>
        </div>

        {/* Preview Content */}
        <div className="max-h-[58vh] overflow-y-auto clean-scroll pr-1 space-y-3">
          {previewTab === 'text' ? (
            <textarea
              readOnly
              rows={20}
              value={formattedText}
              className="w-full p-4 text-xs font-mono bg-fc-rail text-fc-on-primary rounded-xl leading-relaxed focus:outline-none"
            />
          ) : (
            <>
              {/* LỚP 1 */}
              <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-4 space-y-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wide text-[var(--fc-ui-text)]">
                  Lớp 1 — Phân bố lỗi theo Kỹ năng &amp; Dạng bài / Part
                </h4>
                {p.layer1Distribution.bySkill.length === 0 &&
                p.layer1Distribution.byPartAndTag.length === 0 ? (
                  <p className="text-xs text-fc-muted">Không có dữ liệu phân bố lỗi.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    <div className="flex flex-wrap gap-2">
                      {p.layer1Distribution.bySkill.map((sk) => (
                        <span
                          key={sk.skill}
                          className="px-2.5 py-1 rounded-lg bg-fc-workspace text-fc-text font-semibold tabular-nums"
                        >
                          {sk.skill}: {sk.wrongQuestionsCount} câu sai · {sk.totalWrongAttempts} lượt sai
                          {sk.accuracyPct !== null
                            ? ` · Đúng ${sk.accuracyPct}% (Sai ${sk.errorRatePct}%)`
                            : ''}
                        </span>
                      ))}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[var(--fc-ui-divider)] text-fc-muted">
                            <th className="py-1.5 pr-3">Kỹ năng / Part</th>
                            <th className="py-1.5 pr-3">Dạng bài / Nhãn</th>
                            <th className="py-1.5 pr-3">Số câu sai</th>
                            <th className="py-1.5 pr-3">Tổng lần sai</th>
                            <th className="py-1.5">Tỷ lệ đúng Part</th>
                          </tr>
                        </thead>
                        <tbody>
                          {p.layer1Distribution.byPartAndTag.map((r, i) => (
                            <tr key={`${r.part}-${r.tagId}-${i}`} className="border-b border-fc-divider">
                              <td className="py-1.5 pr-3 font-semibold">
                                {r.skill} · Part {r.part}
                              </td>
                              <td className="py-1.5 pr-3">{r.tagLabel}</td>
                              <td className="py-1.5 pr-3 tabular-nums">{r.wrongQuestionsCount}</td>
                              <td className="py-1.5 pr-3 tabular-nums">{r.totalWrongAttempts}</td>
                              <td className="py-1.5 tabular-nums">
                                {r.partAccuracyPct !== null ? `${r.partAccuracyPct}%` : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* LỚP 2 */}
              <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-4 space-y-2.5">
                <h4 className="text-xs font-extrabold uppercase tracking-wide text-[var(--fc-ui-text)]">
                  Lớp 2 — Cơ chế lỗi &amp; Bẫy sai ({p.layer2Mechanisms.frequencies.length} nhóm)
                </h4>
                {p.layer2Mechanisms.frequencies.length === 0 ? (
                  <p className="text-xs text-fc-muted">Không có dữ liệu cơ chế lỗi.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {p.layer2Mechanisms.frequencies.map((f) => (
                      <span
                        key={f.tagId}
                        className="px-2.5 py-1 rounded-full bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/25 text-[11px] font-semibold tabular-nums"
                      >
                        {f.tagLabel}: {f.questionCount} câu ({f.totalWrongAttempts} lượt sai)
                      </span>
                    ))}
                  </div>
                )}

                {includeQuestionDetails && p.layer2Mechanisms.questionDetails.length > 0 ? (
                  <div className="space-y-1.5 pt-2 border-t border-fc-divider">
                    {p.layer2Mechanisms.questionDetails.map((q, idx) => (
                      <div
                        key={q.id}
                        className="p-2.5 rounded-lg bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]/80 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[var(--fc-ui-text)]">
                          <span>
                            {idx + 1}. [{q.sourceLabel}] · {q.skill} Part {q.part} ·{' '}
                            {q.tagLabels.join(', ')}
                          </span>
                          <span className="tabular-nums text-[11px] text-fc-muted">
                            Sai {q.wrongCount} lần · Chọn: {q.selectedOption ?? 'trống'} · Chuẩn:{' '}
                            {q.correctOption} · {q.statusLabel}
                          </span>
                        </div>
                        {q.questionText ? (
                          <p className="text-fc-text">{q.questionText}</p>
                        ) : null}
                        {q.teacherNote ? (
                          <p className="text-fc-muted italic">Ghi chú gốc: {q.teacherNote}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              {/* LỚP 3 */}
              <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-4 space-y-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wide text-[var(--fc-ui-text)]">
                  Lớp 3 — Trạng thái xử lý &amp; Độ bền khắc phục
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs tabular-nums">
                  <div className="p-2 rounded-lg bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
                    <div className="text-[11px] text-fc-muted">Tồn đọng</div>
                    <div className="font-extrabold text-[var(--fc-ui-text)]">
                      {p.layer3MasteryAndRecurrence.pendingCount} câu
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-fc-selected border border-fc-selected-border">
                    <div className="text-[11px] text-fc-hover">Resolved (cũ)</div>
                    <div className="font-extrabold text-fc-pressed">
                      {p.layer3MasteryAndRecurrence.resolvedCount} câu
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25">
                    <div className="text-[11px] text-[var(--fc-study-success-ink)]">Đạt Mastered</div>
                    <div className="font-extrabold text-[var(--fc-study-success-ink)]">
                      {p.layer3MasteryAndRecurrence.masteredCount} câu
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25">
                    <div className="text-[11px] text-[var(--fc-study-error)]">Tái phát</div>
                    <div className="font-extrabold text-[var(--fc-study-error)]">
                      {p.layer3MasteryAndRecurrence.recurrentCount} câu
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)]">
                    <div className="text-[11px] text-fc-muted">Ngưỡng liên tiếp</div>
                    <div className="font-extrabold text-[var(--fc-ui-text)]">
                      {p.layer3MasteryAndRecurrence.masteryThreshold} lượt
                    </div>
                  </div>
                </div>
                {p.layer3MasteryAndRecurrence.errorRedoSummary ||
                p.layer3MasteryAndRecurrence.listeningRedoSummary ? (
                  <div className="text-xs text-fc-text space-y-1 pt-1">
                    {p.layer3MasteryAndRecurrence.errorRedoSummary ? (
                      <div>
                        Làm lại câu yếu: {p.layer3MasteryAndRecurrence.errorRedoSummary.completedTasks}/
                        {p.layer3MasteryAndRecurrence.errorRedoSummary.totalTasks} gói hoàn thành · Điểm{' '}
                        {p.layer3MasteryAndRecurrence.errorRedoSummary.totalCorrect}/
                        {p.layer3MasteryAndRecurrence.errorRedoSummary.totalQuestions}
                      </div>
                    ) : null}
                    {p.layer3MasteryAndRecurrence.listeningRedoSummary ? (
                      <div>
                        Làm lại Nghe: {p.layer3MasteryAndRecurrence.listeningRedoSummary.submittedTasks}/
                        {p.layer3MasteryAndRecurrence.listeningRedoSummary.totalTasks} gói đã nộp ·{' '}
                        {p.layer3MasteryAndRecurrence.listeningRedoSummary.completedItems}/
                        {p.layer3MasteryAndRecurrence.listeningRedoSummary.totalItems} câu
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {p.layer3MasteryAndRecurrence.vocabSrsTelemetry ? (
                  <div className="mt-2 pt-2 border-t border-fc-divider text-xs space-y-1.5">
                    <div className="font-bold text-fc-text">
                      Telemetry SRS 2 chiều (Nhận diện thụ động vs Truy xuất chủ động)
                    </div>
                    <div className="flex flex-wrap gap-2 tabular-nums">
                      <span className="px-2 py-1 rounded-md bg-fc-workspace text-fc-text">
                        EN → VI (Thụ động):{' '}
                        <b>
                          {p.layer3MasteryAndRecurrence.vocabSrsTelemetry.enToViCorrect}/
                          {p.layer3MasteryAndRecurrence.vocabSrsTelemetry.enToViTotal}
                        </b>
                        {p.layer3MasteryAndRecurrence.vocabSrsTelemetry.enToViAccuracyPct !== null
                          ? ` (${p.layer3MasteryAndRecurrence.vocabSrsTelemetry.enToViAccuracyPct}%)`
                          : ''}
                      </span>
                      <span className="px-2 py-1 rounded-md bg-[var(--fc-study-selected)] text-[var(--fc-ui-text)] border border-[var(--fc-study-selected-border)]">
                        VI → EN (Chủ động):{' '}
                        <b>
                          {p.layer3MasteryAndRecurrence.vocabSrsTelemetry.viToEnCorrect}/
                          {p.layer3MasteryAndRecurrence.vocabSrsTelemetry.viToEnTotal}
                        </b>
                        {p.layer3MasteryAndRecurrence.vocabSrsTelemetry.viToEnAccuracyPct !== null
                          ? ` (${p.layer3MasteryAndRecurrence.vocabSrsTelemetry.viToEnAccuracyPct}%)`
                          : ''}
                      </span>
                      {p.layer3MasteryAndRecurrence.vocabSrsTelemetry.passiveActiveGapPct !== null ? (
                        <span
                          className={`px-2 py-1 rounded-md font-semibold border ${
                            p.layer3MasteryAndRecurrence.vocabSrsTelemetry.hasActiveRecallLag
                              ? 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/30'
                              : 'bg-[var(--fc-study-workspace)] text-fc-text border-[var(--fc-ui-divider)]'
                          }`}
                        >
                          Chênh lệch 2 chiều:{' '}
                          {p.layer3MasteryAndRecurrence.vocabSrsTelemetry.passiveActiveGapPct >= 0
                            ? '+'
                            : ''}
                          {p.layer3MasteryAndRecurrence.vocabSrsTelemetry.passiveActiveGapPct} điểm %
                        </span>
                      ) : null}
                    </div>
                    {p.layer3MasteryAndRecurrence.vocabSrsTelemetry.laggingActiveRecallWords.length >
                    0 ? (
                      <div className="text-[11px] text-fc-muted tabular-nums">
                        Từ truy xuất chủ động (VI → EN) yếu:{' '}
                        {p.layer3MasteryAndRecurrence.vocabSrsTelemetry.laggingActiveRecallWords
                          .map(
                            (w) =>
                              `${w.word} (VI→EN ${w.viToEnCorrect}/${w.viToEnCorrect + w.viToEnWrong})`
                          )
                          .join(', ')}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {/* LỚP 4 */}
              <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-4 space-y-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wide text-[var(--fc-ui-text)]">
                  Lớp 4 — Nhịp độ &amp; Tính nhất quán làm bài
                </h4>
                <div className="flex flex-wrap gap-3 text-xs text-fc-text tabular-nums">
                  <span>
                    Bài đã nộp: <b>{p.layer4PaceAndTrend.totalSubmissions}</b>
                  </span>
                  {p.layer4PaceAndTrend.avgSecondsPerQuestion !== null ? (
                    <span>
                      Tốc độ TB: <b>{p.layer4PaceAndTrend.avgSecondsPerQuestion}s/câu</b>
                    </span>
                  ) : null}
                  {p.layer4PaceAndTrend.totalSubmittedTimeSeconds !== null ? (
                    <span>
                      Tổng thời gian: <b>{p.layer4PaceAndTrend.totalSubmittedTimeSeconds}s</b>
                    </span>
                  ) : null}
                  {p.layer4PaceAndTrend.assignedCount > 0 ? (
                    <span>
                      Hoàn thành bài giao:{' '}
                      <b>
                        {p.layer4PaceAndTrend.completedAssignedCount}/
                        {p.layer4PaceAndTrend.assignedCount} ({p.layer4PaceAndTrend.completionRatePct}%)
                      </b>
                    </span>
                  ) : null}
                </div>
                {p.layer4PaceAndTrend.scoreTrend.length > 0 ? (
                  <div className="space-y-1 text-xs pt-1">
                    {p.layer4PaceAndTrend.scoreTrend.map((pt, i) => (
                      <div key={pt.submissionId} className="text-fc-text tabular-nums">
                        {i + 1}. {new Date(pt.submittedAt).toLocaleDateString('vi-VN')} ·{' '}
                        {pt.assignmentTitle}: <b>{pt.scoreCorrect}/{pt.scoreTotal}</b> ({pt.accuracyPct}%)
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              {/* LỚP 5 */}
              <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-4 space-y-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wide text-[var(--fc-ui-text)]">
                  Lớp 5 — Tiếp nhận phản hồi &amp; Đọc mở rộng
                </h4>
                {!p.layer5ReceiptsAndReading.feedbackReceipts &&
                !p.layer5ReceiptsAndReading.extensiveReading ? (
                  <p className="text-xs text-fc-muted">
                    Chưa có dữ liệu phản hồi hoặc Đọc mở rộng cho học sinh này.
                  </p>
                ) : (
                  <div className="space-y-2 text-xs text-fc-text">
                    {p.layer5ReceiptsAndReading.feedbackReceipts ? (
                      <div className="space-y-1">
                        <div className="font-semibold text-[var(--fc-ui-text)]">
                          Phản hồi GV: {p.layer5ReceiptsAndReading.feedbackReceipts.totalSent} đã gửi ·
                          Chưa xem {p.layer5ReceiptsAndReading.feedbackReceipts.unseenCount} ·
                          Đã xem {p.layer5ReceiptsAndReading.feedbackReceipts.seenOnlyCount} ·
                          Đã xác nhận {p.layer5ReceiptsAndReading.feedbackReceipts.acknowledgedCount}
                        </div>
                        {p.layer5ReceiptsAndReading.feedbackReceipts.items.map((it) => (
                          <div key={it.id} className="pl-2 border-l-2 border-[var(--fc-ui-divider)]">
                            [{it.moduleType}] {it.title}: <b>{it.statusLabel}</b>
                            {it.studentReaction ? ` · Phản ứng: ${it.studentReaction}` : ''}
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {p.layer5ReceiptsAndReading.extensiveReading ? (
                      <div className="space-y-1 pt-1">
                        {p.layer5ReceiptsAndReading.extensiveReading.books.map((bk) => (
                          <div key={bk.bookId}>
                            <b>{bk.bookTitle}:</b> {bk.completedSectionsCount}/{bk.totalSectionsCount} mục
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
          </>
        )}
      </div>
    </Modal>
  );
};
