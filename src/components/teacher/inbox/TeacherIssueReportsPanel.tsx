import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Flag,
  MessageSquareReply,
  RefreshCw,
  RotateCcw,
  Send,
  XCircle,
} from 'lucide-react';
import type {
  ClassMemberRecord,
  ClassRecord,
  QuestionIssueModuleType,
  QuestionIssueReportRecord,
  QuestionIssueStatus,
  TeacherTab,
} from '../../../types';
import { ISSUE_CATEGORY_META, ISSUE_MODULE_LABELS } from '../../../types';
import { issueReportService } from '../../../services/modules/issueReportService';
import { feedbackReceiptService } from '../../../services/modules/feedbackReceiptService';

interface TeacherIssueReportsPanelProps {
  classes: ClassRecord[];
  classMembers: ClassMemberRecord[];
  onNavigateTab: (tab: TeacherTab) => void;
  onOpenWritingClinic?: () => void;
  onOpenCountChange?: (openCount: number) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const QUICK_REPLIES: readonly string[] = [
  'Cảm ơn em đã báo! Thầy/Cô đã cập nhật lại nội dung câu này rồi nhé.',
  'Đáp án hệ thống chuẩn rồi nhé — em đọc kỹ lại phần giải thích chi tiết bên dưới câu nha.',
  'Cảm ơn góp ý của em! Thầy/Cô đã ghi nhận để điều chỉnh cho bộ đề.',
];

const MODULE_TO_TEACHER_TAB: Record<QuestionIssueModuleType, TeacherTab> = {
  exam: 'assignments',
  weakness_drill: 'error-bank',
  structure_clinic: 'writing',
  extensive_reading: 'reading',
  speed_reading: 'speed-reading',
  writing: 'writing',
  speaking: 'speaking',
  vocab_srs: 'vocab',
};

function formatDateVi(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderSnapshotEntries(snapshot: Record<string, unknown> | undefined) {
  if (!snapshot) return [];
  const labelMap: Record<string, string> = {
    questionText: 'Câu hỏi',
    question_text: 'Câu hỏi',
    question: 'Câu hỏi',
    prompt: 'Đề bài / Yêu cầu',
    promptVi: 'Gợi ý tiếng Việt',
    word: 'Từ vựng',
    toeicMeaning: 'Nghĩa TOEIC',
    commonTrapMeaning: 'Nghĩa bẫy',
    exampleSentence: 'Câu ví dụ',
    passageExcerpt: 'Đoạn văn',
    selectedOption: 'HS chọn',
    student_answer: 'HS làm',
    studentSentence: 'Câu HS viết',
    correctOption: 'Đáp án đúng',
    system_correct_answer: 'Đáp án đúng',
    correctPhrase: 'Cụm sửa chuẩn',
    expectedOrder: 'Thứ tự chuẩn',
    targetPattern: 'Cấu trúc mục tiêu',
    sourceLabel: 'Nguồn',
    part: 'Part',
    stage: 'Chặng',
    mode: 'Chế độ',
  };

  const rows: { key: string; label: string; value: string }[] = [];
  for (const [k, v] of Object.entries(snapshot)) {
    if (v === null || v === undefined || v === '') continue;
    const label = labelMap[k] ?? k;
    let formatted = '';
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      formatted = String(v);
    } else {
      try {
        formatted = JSON.stringify(v);
      } catch {
        formatted = String(v);
      }
    }
    if (!formatted.trim()) continue;
    rows.push({
      key: k,
      label,
      value: formatted.length > 320 ? `${formatted.slice(0, 320)}...` : formatted,
    });
  }
  return rows;
}

export const TeacherIssueReportsPanel: React.FC<TeacherIssueReportsPanelProps> = ({
  classes,
  classMembers,
  onNavigateTab,
  onOpenWritingClinic,
  onOpenCountChange,
  onNotify,
}) => {
  const [reports, setReports] = useState<QuestionIssueReportRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<QuestionIssueStatus | 'all'>('open');
  const [moduleFilter, setModuleFilter] = useState<QuestionIssueModuleType | 'all'>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const list = await issueReportService.listTeacherReports();
      setReports(list);
      const openCount = list.filter((r) => r.status === 'open').length;
      onOpenCountChange?.(openCount);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể tải danh sách báo lỗi đề.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [onNotify, onOpenCountChange]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const classByStudent = useMemo(() => {
    const classNameById = new Map(classes.map((c) => [c.id, c.name]));
    const map = new Map<string, string[]>();
    for (const m of classMembers) {
      const name = classNameById.get(m.class_id);
      if (!name) continue;
      const arr = map.get(m.student_id) ?? [];
      if (!arr.includes(name)) arr.push(name);
      map.set(m.student_id, arr);
    }
    return map;
  }, [classes, classMembers]);

  const counts = useMemo(() => {
    let open = 0;
    let resolved = 0;
    let dismissed = 0;
    for (const r of reports) {
      if (r.status === 'open') open += 1;
      else if (r.status === 'resolved') resolved += 1;
      else dismissed += 1;
    }
    return { open, resolved, dismissed, total: reports.length };
  }, [reports]);

  const visibleReports = useMemo(() => {
    return reports.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (moduleFilter !== 'all' && r.module_type !== moduleFilter) return false;
      return true;
    });
  }, [reports, statusFilter, moduleFilter]);

  const handleUpdateStatus = async (
    report: QuestionIssueReportRecord,
    nextStatus: QuestionIssueStatus,
    explicitReply?: string
  ) => {
    setSavingId(report.id);
    try {
      const replyText =
        explicitReply !== undefined
          ? explicitReply
          : (replyDrafts[report.id] ?? report.teacher_reply ?? '').trim();
      const updated = await issueReportService.resolveReport(report.id, {
        status: nextStatus,
        teacherReply: replyText || undefined,
      });
      const nextList = reports.map((item) => (item.id === updated.id ? updated : item));
      setReports(nextList);
      if (updated.student_id && (replyText || nextStatus === 'resolved')) {
        void feedbackReceiptService
          .notifyStudentOfTeacherFeedback({
            studentId: updated.student_id,
            moduleType: 'issue_report',
            sourceId: updated.id,
            containerId: updated.container_id ?? null,
            sectionKey: updated.module_type,
            title: `Phản hồi báo lỗi · ${updated.container_title}`,
            summaryPreview:
              replyText || 'Thầy/cô đã kiểm tra và xử lý câu hỏi em báo lỗi.',
            requiresRedo: false,
          })
          .catch(() => {});
      }
      onOpenCountChange?.(nextList.filter((r) => r.status === 'open').length);
      onNotify?.(
        nextStatus === 'resolved'
          ? 'Đã phản hồi & đánh dấu đã xử lý báo lỗi.'
          : nextStatus === 'dismissed'
            ? 'Đã đóng báo lỗi.'
            : 'Đã mở lại báo lỗi.',
        'success'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể cập nhật báo lỗi.',
        'error'
      );
    } finally {
      setSavingId(null);
    }
  };

  const handleOpenSourceModule = (report: QuestionIssueReportRecord) => {
    if (report.module_type === 'structure_clinic' && onOpenWritingClinic) {
      onOpenWritingClinic();
      return;
    }
    onNavigateTab(MODULE_TO_TEACHER_TAB[report.module_type]);
  };

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'open' as const, label: `Đang chờ (${counts.open})` },
              { id: 'resolved' as const, label: `Đã xử lý (${counts.resolved})` },
              { id: 'dismissed' as const, label: `Đã đóng (${counts.dismissed})` },
              { id: 'all' as const, label: `Tất cả (${counts.total})` },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setStatusFilter(chip.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                statusFilter === chip.id
                  ? 'bg-fc-rail text-white border-fc-rail'
                  : 'bg-[var(--fc-study-workspace)] text-fc-text border-[var(--fc-ui-divider)] hover:bg-fc-workspace'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={moduleFilter}
            onChange={(e) =>
              setModuleFilter(e.target.value as QuestionIssueModuleType | 'all')
            }
            className="px-3 py-1.5 text-xs font-semibold bg-white border border-[var(--fc-ui-divider)] rounded-xl text-fc-text"
          >
            <option value="all">Tất cả phân hệ</option>
            {Object.entries(ISSUE_MODULE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void loadReports()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--fc-ui-divider)] bg-white hover:bg-[var(--fc-study-workspace)] text-xs font-bold text-fc-text"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Reports List */}
      {loading ? (
        <div className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-10 text-center text-xs text-fc-muted">
          Đang tải danh sách báo lỗi &amp; góp ý từ học viên...
        </div>
      ) : visibleReports.length === 0 ? (
        <div className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl p-10 text-center space-y-2">
          <div className="w-11 h-11 rounded-2xl bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success)] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="text-sm font-bold text-fc-text">
            {statusFilter === 'open'
              ? 'Tuyệt vời! Không còn báo lỗi nào đang chờ xử lý.'
              : 'Chưa có báo lỗi / góp ý nào ở bộ lọc này.'}
          </div>
          <p className="text-xs text-fc-muted">
            Khi học viên bấm nút &ldquo;Báo lỗi / Góp ý&rdquo; ở bất kỳ bài tập nào, hệ thống sẽ tự động gửi kèm ảnh chụp ngữ cảnh câu hỏi vào đây.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleReports.map((report) => {
            const catMeta =
              ISSUE_CATEGORY_META[report.issue_category] ??
              ISSUE_CATEGORY_META.unclear_or_feedback;
            const modLabel =
              ISSUE_MODULE_LABELS[report.module_type] ?? report.module_type;
            const studentClasses = report.student_id
              ? classByStudent.get(report.student_id) ?? []
              : [];
            const snapshotRows = renderSnapshotEntries(report.context_snapshot);
            const draftValue =
              replyDrafts[report.id] ?? report.teacher_reply ?? '';
            const isSaving = savingId === report.id;

            return (
              <div
                key={report.id}
                className={`bg-white border rounded-2xl p-4 sm:p-5 space-y-3.5 transition-all ${
                  report.status === 'open'
                    ? 'border-[var(--fc-study-pending)]/30 shadow-xs'
                    : 'border-[var(--fc-ui-divider)]/80 opacity-90'
                }`}
              >
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-[var(--fc-ui-text)]">
                        {report.student_name || 'Học viên'}
                      </span>
                      {studentClasses.length > 0 ? (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-fc-workspace text-fc-text rounded-full">
                          {studentClasses.join(', ')}
                        </span>
                      ) : null}
                      <span className="px-2 py-0.5 text-[11px] font-bold bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] rounded-full">
                        {modLabel}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[11px] font-bold border rounded-full ${catMeta.badgeClass}`}
                      >
                        {catMeta.shortLabel}
                      </span>
                      {report.status === 'open' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] rounded-full">
                          <Flag className="w-3 h-3" />
                          Chờ xử lý
                        </span>
                      ) : report.status === 'resolved' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] rounded-full">
                          <CheckCircle2 className="w-3 h-3" />
                          Đã xử lý
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold bg-fc-workspace text-fc-muted rounded-full">
                          <XCircle className="w-3 h-3" />
                          Đã đóng
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-fc-muted">
                      <b>{report.container_title}</b> · {report.item_label} ·{' '}
                      <span className="text-fc-muted">
                        {formatDateVi(report.created_at)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenSourceModule(report)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-fc-workspace hover:bg-fc-divider text-xs font-bold text-fc-text shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Mở phân hệ gốc</span>
                  </button>
                </div>

                {/* Student Message */}
                <div className="p-3.5 rounded-xl bg-[var(--fc-study-pending-bg)]/70 border border-[var(--fc-study-pending)]/25 text-sm text-[var(--fc-ui-text)] leading-relaxed">
                  &ldquo;{report.message}&rdquo;
                </div>

                {/* Context Snapshot */}
                {snapshotRows.length > 0 ? (
                  <details className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/70 px-3.5 py-2.5">
                    <summary className="cursor-pointer text-xs font-bold text-fc-text select-none">
                      Ngữ cảnh câu hỏi tự động đính kèm ({snapshotRows.length} trường)
                    </summary>
                    <div className="mt-2.5 pt-2.5 border-t border-[var(--fc-ui-divider)]/80 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                      {snapshotRows.map((row) => (
                        <div key={row.key} className="space-y-0.5">
                          <div className="font-bold text-fc-muted">{row.label}:</div>
                          <div className="text-fc-text whitespace-pre-wrap break-words bg-white px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)]/70">
                            {row.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  </details>
                ) : null}

                {/* Teacher Reply & Actions */}
                <div className="pt-1 space-y-2.5 border-t border-fc-divider">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-fc-muted inline-flex items-center gap-1 mr-1">
                      <MessageSquareReply className="w-3.5 h-3.5" />
                      Trả lời nhanh 1 chạm:
                    </span>
                    {QUICK_REPLIES.map((qr, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={isSaving}
                        onClick={() =>
                          setReplyDrafts((prev) => ({ ...prev, [report.id]: qr }))
                        }
                        className="px-2.5 py-1 rounded-full bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)]/80 text-[11px] font-semibold text-left transition-colors"
                      >
                        {qr}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <textarea
                      rows={2}
                      value={draftValue}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [report.id]: e.target.value,
                        }))
                      }
                      placeholder="Nhập lời nhắn phản hồi gửi lại Cổng Học sinh (học viên sẽ thấy ở mục Nhận xét mới từ Thầy/Cô)..."
                      className="flex-1 rounded-xl border border-[var(--fc-ui-divider)] px-3 py-2 text-xs text-fc-text focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]/30"
                    />
                    <div className="flex sm:flex-col gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void handleUpdateStatus(report, 'resolved')}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] disabled:opacity-50 text-white text-xs font-bold"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {report.status === 'resolved'
                            ? 'Cập nhật phản hồi'
                            : 'Đã xử lý & Gửi'}
                        </span>
                      </button>

                      {report.status === 'open' ? (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => void handleUpdateStatus(report, 'dismissed')}
                          className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-fc-workspace hover:bg-fc-divider text-fc-text text-[11px] font-semibold"
                        >
                          <XCircle className="w-3 h-3" />
                          <span>Đóng</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => void handleUpdateStatus(report, 'open')}
                          className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--fc-study-pending-bg)] hover:bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/25 text-[11px] font-semibold"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Mở lại</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
