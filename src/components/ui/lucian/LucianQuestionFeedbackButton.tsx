import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  FileWarning,
  Flag,
  MessageSquare,
  Send,
  Target,
  Volume2,
  X,
} from 'lucide-react';
import {
  QuestionIssueCategory,
  QuestionIssueContextSnapshot,
  QuestionIssueModuleType,
} from '../../../types';
import { issueReportService } from '../../../services/modules/issueReportService';

export interface LucianQuestionFeedbackButtonProps {
  moduleType: QuestionIssueModuleType;
  containerId?: string | null;
  containerTitle: string;
  itemId?: string | null;
  itemLabel: string;
  studentId?: string | null;
  studentName?: string | null;
  contextSnapshot?: QuestionIssueContextSnapshot;
  compact?: boolean;
  isPreviewMode?: boolean;
  onSubmitted?: () => void;
}

const CATEGORY_OPTIONS: Array<{
  id: QuestionIssueCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'answer_or_grading',
    label: 'Đáp án / Chấm điểm chưa chuẩn',
    icon: Target,
  },
  {
    id: 'typo_or_display',
    label: 'Lỗi chính tả / Hiển thị câu hỏi',
    icon: FileWarning,
  },
  {
    id: 'audio_or_media',
    label: 'Lỗi Audio / Hình ảnh không tải',
    icon: Volume2,
  },
  {
    id: 'unclear_or_feedback',
    label: 'Em chưa hiểu rõ / Góp ý cải thiện',
    icon: MessageSquare,
  },
];

export const LucianQuestionFeedbackButton: React.FC<
  LucianQuestionFeedbackButtonProps
> = ({
  moduleType,
  containerId,
  containerTitle,
  itemId,
  itemLabel,
  studentId,
  studentName,
  contextSnapshot,
  compact = false,
  isPreviewMode = false,
  onSubmitted,
}) => {
  const [open, setOpen] = useState(false);
  const [category, setCategory] =
    useState<QuestionIssueCategory>('answer_or_grading');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedOk, setSubmittedOk] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const handleOpen = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setSubmittedOk(false);
    setErrorMsg(null);
    setOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const clean = message.trim();
    if (!clean) {
      setErrorMsg('Em hãy mô tả ngắn lỗi hoặc thắc mắc ở ô bên dưới nhé.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await issueReportService.submitReport({
        studentId: studentId ?? null,
        studentName:
          studentName?.trim() ||
          (isPreviewMode ? 'Giáo viên (Xem thử)' : 'Học sinh'),
        moduleType,
        containerId: containerId ?? null,
        containerTitle,
        itemId: itemId ?? null,
        itemLabel,
        issueCategory: category,
        message: clean,
        contextSnapshot: contextSnapshot ?? {},
      });
      setSubmittedOk(true);
      setMessage('');
      onSubmitted?.();
      window.setTimeout(() => {
        setOpen(false);
        setSubmittedOk(false);
      }, 1200);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể gửi báo lỗi lúc này.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        title={`Báo lỗi / Góp ý cho ${itemLabel}`}
        className={`no-print inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-900 text-slate-500 transition-colors shrink-0 ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs font-semibold'
        }`}
      >
        <Flag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline font-semibold">Báo lỗi / Góp ý</span>
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
              }}
              className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-[2px]"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-labelledby="qir-dialog-title"
                className="w-full max-w-lg rounded-2xl bg-white border border-[var(--ux-line)] shadow-2xl overflow-hidden text-slate-900"
              >
                {/* Header */}
                <div className="px-5 py-4 bg-[#FAF9FC] border-b border-[var(--ux-line)] flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--ux-accent)] uppercase tracking-wide">
                      <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Báo lỗi &amp; Góp ý Câu hỏi</span>
                    </div>
                    <h3
                      id="qir-dialog-title"
                      className="text-sm sm:text-base font-extrabold text-[var(--ux-ink)] mt-0.5 truncate"
                    >
                      {itemLabel}
                    </h3>
                    {containerTitle ? (
                      <p className="text-xs text-[var(--ux-ink-2)] truncate">
                        {containerTitle}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    aria-label="Đóng"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {submittedOk ? (
                  <div className="p-8 text-center space-y-2.5">
                    <div className="w-12 h-12 rounded-2xl bg-[#EAF8F2] text-[var(--ux-mint)] flex items-center justify-center mx-auto border border-[#119C72]/30">
                      <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <div className="text-base font-extrabold text-[#0B7352]">
                      Đã gửi tới Thầy/Cô
                    </div>
                    <p className="text-xs text-slate-600">
                      Cảm ơn em đã góp ý! Em có thể tiếp tục bài đang làm ngay.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="p-5 space-y-4">
                    {/* 4 Category Chips */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        Chọn loại vấn đề em gặp phải:
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {CATEGORY_OPTIONS.map((opt) => {
                          const Icon = opt.icon;
                          const active = category === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setCategory(opt.id)}
                              className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-left text-xs font-bold transition-all ${
                                active
                                  ? 'bg-[var(--ux-accent)]/10 border-[var(--ux-accent)] text-[var(--ux-accent)] shadow-2xs'
                                  : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span className="leading-snug">{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Message Box — Intentionally allows Paste so student can explain clearly */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        Mô tả chi tiết để Thầy/Cô kiểm tra nhanh hơn:
                      </label>
                      <textarea
                        rows={3}
                        autoFocus
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="VD: Câu này đoạn văn ghi là ngày 14 nhưng đáp án lại chọn ngày 15..."
                        className="w-full px-3.5 py-2.5 text-sm bg-[var(--ux-page)] border border-[var(--ux-line)] rounded-xl text-[var(--ux-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ux-accent)] resize-y leading-relaxed"
                      />
                    </div>

                    {errorMsg ? (
                      <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                        {errorMsg}
                      </div>
                    ) : null}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setOpen(false)}
                        className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[var(--ux-ink)] hover:bg-[var(--ux-accent)] disabled:opacity-50 transition-colors"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{submitting ? 'Đang gửi...' : 'Gửi báo lỗi / góp ý'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  );
};
