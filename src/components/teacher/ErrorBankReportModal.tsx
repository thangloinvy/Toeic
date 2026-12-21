import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  FileText,
  Headphones,
  Lightbulb,
  MessageSquareShare,
  Printer,
  Sparkles,
  Target,
  XCircle,
} from 'lucide-react';
import { ErrorBankRecord, QuestionRecord } from '../../types';
import {
  buildErrorBankMarkdownReport,
  buildErrorBankZaloReport,
  downloadErrorBankCsv,
  ErrorBankReportMeta,
  normalizeErrorBankItemsForReport,
} from '../../utils/errorBankReporter';
import { Modal } from '../ui/Modal';

interface ErrorBankReportModalProps {
  open: boolean;
  onClose: () => void;
  items: readonly ErrorBankRecord[];
  workspaceQuestions?: readonly QuestionRecord[];
  scriptOverrides?: Record<string, string>;
  meta: ErrorBankReportMeta;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

type PreviewFormatTab = 'print' | 'markdown' | 'zalo';
type PrintMode = 'analysis' | 'worksheet';

export const ErrorBankReportModal: React.FC<ErrorBankReportModalProps> = ({
  open,
  onClose,
  items,
  workspaceQuestions,
  scriptOverrides,
  meta,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<PreviewFormatTab>('print');
  const [printMode, setPrintMode] = useState<PrintMode>('analysis');
  const [copiedType, setCopiedType] = useState<'markdown' | 'zalo' | null>(null);

  const normalizedRows = useMemo(
    () =>
      open
        ? normalizeErrorBankItemsForReport(items, {
            workspaceQuestions,
            scriptOverrides,
          })
        : [],
    [open, items, workspaceQuestions, scriptOverrides]
  );

  const markdownText = useMemo(
    () => buildErrorBankMarkdownReport(normalizedRows, meta),
    [normalizedRows, meta]
  );

  const zaloText = useMemo(
    () => buildErrorBankZaloReport(normalizedRows, meta),
    [normalizedRows, meta]
  );

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove('printing-error-report');
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      cleanup();
      window.removeEventListener('afterprint', cleanup);
    };
  }, []);

  const handleCopy = (kind: 'markdown' | 'zalo', content: string) => {
    navigator.clipboard
      ?.writeText(content)
      .then(() => {
        setCopiedType(kind);
        onNotify?.(
          kind === 'markdown'
            ? 'Đã copy Báo cáo Markdown chuẩn Google Docs / Notion!'
            : 'Đã copy Tóm tắt gửi Zalo cho Học sinh / Phụ huynh!'
        );
        window.setTimeout(() => {
          setCopiedType((prev) => (prev === kind ? null : prev));
        }, 2000);
      })
      .catch(() => {
        onNotify?.('Không thể truy cập clipboard trên trình duyệt này.', 'error');
      });
  };

  const handlePrintPdf = () => {
    document.body.classList.add('printing-error-report');
    window.setTimeout(() => {
      window.print();
    }, 60);
  };

  const renderPrintableDocument = (isPortalPrintTarget: boolean) => (
    <div
      className={
        isPortalPrintTarget
          ? 'error-bank-print-portal hidden'
          : 'bg-white border border-[var(--fc-ui-divider)] rounded-xl p-5 sm:p-7 space-y-5 text-[var(--fc-ui-text)]'
      }
    >
      {/* Header A4 */}
      <div className="border-b-2 border-fc-rail pb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-study-primary)]">
            {printMode === 'analysis'
              ? 'BÁO CÁO PHÂN TÍCH LỖI CHUYÊN SÂU'
              : 'PHIẾU BÀI TẬP LÀM LẠI CÂU YẾU'}
          </div>
          <h2 className="text-xl font-extrabold text-[var(--fc-ui-text)] mt-0.5">{meta.title}</h2>
          <p className="text-xs text-fc-muted mt-1">
            Học viên: <b>{meta.studentName || 'Tổng hợp theo lớp'}</b>
            {meta.classLabel ? ` • ${meta.classLabel}` : ''} • Tổng số:{' '}
            <b>{normalizedRows.length} câu</b> • Ngày xuất: {meta.generatedAtLabel}
          </p>
          {printMode === 'worksheet' ? (
            <p className="text-xs italic text-fc-muted mt-1">
              Hướng dẫn: Khoanh tròn đáp án đúng và gạch chân từ khóa/dấu hiệu ngữ pháp với mỗi câu.
            </p>
          ) : null}
        </div>
      </div>

      {/* Question Cards */}
      <div className="space-y-4">
        {normalizedRows.map((row, idx) => {
          const optKeys = (['A', 'B', 'C', 'D'] as const).filter(
            (k) => row.options[k] !== undefined
          );

          return (
            <div
              key={`${isPortalPrintTarget ? 'p' : 'v'}-${row.id}`}
              className="print-break-inside-avoid rounded-xl border border-[var(--fc-ui-divider)] p-4 space-y-2.5 bg-white"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fc-divider pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-fc-rail text-white text-xs font-extrabold tabular-nums">
                    Câu {idx + 1}
                  </span>
                  <span className="text-xs font-extrabold text-[var(--fc-study-primary)]">
                    {row.sourceLabel}
                  </span>
                  <span className="text-xs font-semibold text-fc-muted">
                    · {row.partSkillLabel}
                  </span>
                </div>

                {printMode === 'analysis' ? (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                    <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/25 tabular-nums">
                      Sai {row.wrongCount} lần
                      {row.timeSpentSeconds > 0 ? ` · ${row.timeSpentSeconds}s` : ''}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-fc-workspace text-fc-text border border-[var(--fc-ui-divider)]">
                      {row.statusLabel}
                    </span>
                  </div>
                ) : null}
              </div>

              {/* Stem */}
              <div className="text-sm font-bold text-[var(--fc-ui-text)] leading-relaxed">
                {row.stemText}
              </div>

              {printMode === 'analysis' && row.evidenceSentence ? (
                <div className="rounded-lg bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 px-3 py-1.5 text-xs text-[var(--fc-study-pending)]">
                  <b>Bằng chứng Reading:</b> &ldquo;{row.evidenceSentence}&rdquo;
                </div>
              ) : null}

              {row.part34Transcript && printMode === 'analysis' ? (
                <div className="rounded-lg bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] px-3 py-2 text-xs text-fc-text whitespace-pre-line leading-relaxed">
                  <b className="text-[var(--fc-ui-text)]">Audio Script: </b>
                  {row.part34Transcript}
                </div>
              ) : null}

              {/* Options */}
              {optKeys.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {optKeys.map((k) => {
                    const isCor = k === row.correctOption;
                    const isSel = k === row.selectedOption;
                    if (printMode === 'worksheet') {
                      return (
                        <div
                          key={k}
                          className="rounded-lg border border-[var(--fc-ui-divider)] px-3 py-2 text-xs sm:text-[13px] text-fc-text flex items-start gap-2"
                        >
                          <span className="inline-block w-4 h-4 rounded border border-fc-control shrink-0 mt-0.5" />
                          <span>
                            <b className="mr-1">({k})</b>
                            {row.options[k]}
                          </span>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={k}
                        className={`rounded-lg border px-3 py-2 text-xs sm:text-[13px] leading-relaxed flex items-start justify-between gap-2 ${
                          isCor
                            ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/35 text-[var(--fc-study-success-ink)] font-semibold'
                            : isSel
                              ? 'bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/35 text-[var(--fc-study-error)]'
                              : 'bg-[var(--fc-study-workspace)]/70 border-[var(--fc-ui-divider)] text-fc-text'
                        }`}
                      >
                        <span>
                          <b className="mr-1">({k})</b>
                          {row.options[k]}
                        </span>
                        {isCor ? (
                          <span className="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-extrabold text-[var(--fc-study-success-ink)]">
                            <CheckCircle2 className="w-3 h-3" /> Đúng
                          </span>
                        ) : isSel ? (
                          <span className="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-extrabold text-[var(--fc-study-error)]">
                            <XCircle className="w-3 h-3" /> HS chọn
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {/* Analysis Block (ONLY in analysis mode) */}
              {printMode === 'analysis' ? (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 px-3 py-2 text-[var(--fc-study-success-ink)]">
                      <b>Đáp án đúng:</b> {row.correctFullText}
                    </div>
                    <div className="rounded-lg bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 px-3 py-2 text-[var(--fc-study-error)]">
                      <b>Học sinh chọn:</b> {row.selectedFullText}
                    </div>
                  </div>

                  <div className="rounded-lg bg-[var(--fc-study-selected)]/60 border border-[var(--fc-study-selected-border)] px-3 py-2.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 font-extrabold text-[var(--fc-ui-text)]">
                      <Target className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                      <span>{row.primaryTagLabel}</span>
                      {row.isDoubleTrap && row.doubleTrapLabel ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border border-[var(--fc-study-error)]/35 text-[10px]">
                          <AlertTriangle className="w-3 h-3" />
                          <span>{row.doubleTrapLabel}</span>
                        </span>
                      ) : null}
                    </div>

                    {row.hypotheses.length > 0 ? (
                      <div className="space-y-1 pl-2 border-l-2 border-[var(--fc-study-selected-border)]">
                        {row.hypotheses.map((h) => (
                          <div key={`rep-h-${row.id}-${h.rank}`} className="text-fc-text leading-relaxed">
                            <span className="inline-flex items-center gap-1 font-bold text-[var(--fc-ui-text)] mr-1">
                              {h.layer === 'LISTENING / PROCESSING' || h.layer === 'PROCESS' ? (
                                <Headphones className="w-3 h-3 text-fc-hover" />
                              ) : (
                                <Sparkles className="w-3 h-3 text-[var(--fc-study-primary)]" />
                              )}
                              <span>
                                [#{h.rank} {h.layer}] {h.title_vi}:
                              </span>
                            </span>
                            <span>{h.detail_vi}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-fc-text leading-relaxed">{row.reasonText}</p>
                    )}

                    {row.remediationTip ? (
                      <div className="flex items-start gap-1.5 text-[var(--fc-study-pending)] bg-[var(--fc-study-pending-bg)]/90 border border-[var(--fc-study-pending)]/25 rounded px-2.5 py-1.5">
                        <Lightbulb className="w-3.5 h-3.5 text-[var(--fc-study-pending)] shrink-0 mt-0.5" />
                        <span>
                          <b>Mẹo sửa lỗi:</b> {row.remediationTip}
                        </span>
                      </div>
                    ) : null}

                    {row.teacherNote ? (
                      <div className="text-fc-text">
                        <b>Ghi chú Giáo viên:</b> {row.teacherNote}
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Xuất Báo cáo Câu yếu Chuyên sâu"
        subtitle={`${normalizedRows.length} câu hỏi đầy đủ mặt chữ, đáp án đúng, lựa chọn sai & chẩn đoán đa tầng`}
        maxWidthClass="max-w-5xl"
      >
        <div className="space-y-4">
          {/* Action Export Bar */}
          <div className="rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy('markdown', markdownText)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-white text-fc-text border border-fc-control hover:border-[var(--fc-ui-primary)] hover:text-[var(--fc-ui-primary)] transition-colors"
              >
                {copiedType === 'markdown' ? (
                  <Check className="w-3.5 h-3.5 text-[var(--fc-study-success)]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>Copy Markdown (Docs / AI)</span>
              </button>

              <button
                type="button"
                onClick={() => handleCopy('zalo', zaloText)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-fc-primary hover:bg-fc-hover text-white transition-colors"
              >
                {copiedType === 'zalo' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <MessageSquareShare className="w-3.5 h-3.5" />
                )}
                <span>Copy Tóm tắt gửi Zalo</span>
              </button>

              <button
                type="button"
                onClick={handlePrintPdf}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-fc-rail hover:bg-fc-rail-hover text-white transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>In / Xuất PDF (A4)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  downloadErrorBankCsv(normalizedRows, meta);
                  onNotify?.('Đã tải file CSV (UTF-8 BOM) mở chuẩn bằng Excel / Sheets!');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Tải CSV / Excel</span>
              </button>
            </div>
          </div>

          {/* Format Tabs + Print Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--fc-ui-divider)] pb-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'print', label: 'Xem trước Bản In A4 / PDF', icon: Printer },
                  { id: 'markdown', label: 'Bản Markdown (Docs / AI)', icon: FileText },
                  { id: 'zalo', label: 'Tóm tắt Zalo', icon: MessageSquareShare },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                      active
                        ? 'bg-[var(--fc-ui-primary)] text-white border-[var(--fc-ui-primary)]'
                        : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {activeTab === 'print' ? (
              <div
                className="inline-flex rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] p-0.5 text-xs font-bold"
                role="group"
                aria-label="Chế độ bản in A4"
              >
                <button
                  type="button"
                  onClick={() => setPrintMode('analysis')}
                  className={`px-3 py-1 rounded-md transition-colors ${
                    printMode === 'analysis'
                      ? 'bg-white text-[var(--fc-ui-text)] shadow-2xs'
                      : 'text-fc-muted hover:text-[var(--fc-ui-text)]'
                  }`}
                >
                  Bản Phân tích Đầy đủ
                </button>
                <button
                  type="button"
                  onClick={() => setPrintMode('worksheet')}
                  className={`px-3 py-1 rounded-md transition-colors ${
                    printMode === 'worksheet'
                      ? 'bg-white text-[var(--fc-ui-text)] shadow-2xs'
                      : 'text-fc-muted hover:text-[var(--fc-ui-text)]'
                  }`}
                >
                  Phiếu Bài Tập Làm Lại (Ẩn đáp án)
                </button>
              </div>
            ) : null}
          </div>

          {/* Preview Body */}
          <div className="max-h-[60vh] overflow-y-auto clean-scroll pr-1">
            {activeTab === 'print' ? (
              renderPrintableDocument(false)
            ) : (
              <textarea
                readOnly
                rows={18}
                value={activeTab === 'markdown' ? markdownText : zaloText}
                className="w-full p-4 text-xs sm:text-sm font-mono bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-xl text-fc-text leading-relaxed focus:outline-none"
              />
            )}
          </div>
        </div>
      </Modal>

      {/* Isolated A4 Print Portal (only visible during window.print() when printing-error-report is active) */}
      {open && typeof document !== 'undefined'
        ? createPortal(renderPrintableDocument(true), document.body)
        : null}
    </>
  );
};
