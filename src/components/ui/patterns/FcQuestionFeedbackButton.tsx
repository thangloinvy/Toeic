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

export interface FcQuestionFeedbackButtonProps {
  moduleType: QuestionIssueModuleType;
  containerId?: string | null;
  containerTitle: string;
  itemId?: string | null;
  itemLabel: string;
  studentId?: string | null;
  studentName?: string | null;
  contextSnapshot?: QuestionIssueContextSnapshot;
  compact?: boolean;
  variant?: 'button' | 'activity-link';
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

export const FcQuestionFeedbackButton: React.FC<
  FcQuestionFeedbackButtonProps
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
  variant = 'button',
  onSubmitted,
}) => {
  const isActivityLink = variant === 'activity-link';
  const label = isActivityLink ? 'Báo lỗi hoặc góp ý' : 'Báo lỗi / Góp ý';
  const TriggerIcon = isActivityLink ? Flag : MessageSquare;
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
        studentName: studentName?.trim() || 'Học sinh',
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
        aria-label={`${label} cho ${itemLabel}`}
        aria-haspopup="dialog"
        title={`${label} cho ${itemLabel}`}
        className={`question-feedback-trigger no-print inline-flex min-h-11 min-w-11 justify-center items-center gap-1.5 text-fc-muted transition-colors ${
          isActivityLink
            ? 'text-[13px] font-medium hover:text-[var(--fc-study-primary)] hover:underline underline-offset-4'
            : `shrink-0 rounded-full border border-fc-divider bg-white/90 hover:bg-fc-pending-bg hover:border-fc-pending/30 hover:text-fc-pending ${
                compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs font-semibold'
              }`
        }`}
      >
        <TriggerIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className={isActivityLink ? undefined : 'hidden sm:inline font-semibold'}>{label}</span>
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
              }}
              className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-fc-rail/45 backdrop-blur-[2px]"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-labelledby="qir-dialog-title"
                className={`w-full max-w-lg rounded-2xl bg-white border border-[var(--fc-ui-divider)] shadow-2xl text-fc-text ${
                  isActivityLink ? 'max-h-full overflow-y-auto overscroll-contain' : 'overflow-hidden'
                }`}
              >
                {/* Header */}
                <div className="px-5 py-4 bg-[var(--fc-study-workspace)] border-b border-[var(--fc-ui-divider)] flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--fc-ui-primary)] uppercase tracking-wide">
                      <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isActivityLink ? label : 'Báo lỗi & Góp ý Câu hỏi'}</span>
                    </div>
                    <h3
                      id="qir-dialog-title"
                      className="text-sm sm:text-base font-extrabold text-[var(--fc-ui-text)] mt-0.5 truncate"
                    >
                      {itemLabel}
                    </h3>
                    {containerTitle ? (
                      <p className="text-xs text-[var(--fc-ui-muted)] truncate">
                        {containerTitle}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="p-1.5 rounded-xl text-fc-muted hover:text-fc-text hover:bg-fc-workspace"
                    aria-label="Đóng"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {submittedOk ? (
                  <div className="p-8 text-center space-y-2.5">
                    <div className="w-12 h-12 rounded-2xl bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success)] flex items-center justify-center mx-auto border border-[var(--fc-study-success)]/30">
                      <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <div className="text-base font-extrabold text-[var(--fc-study-success-ink)]">
                      Đã gửi tới Thầy/Cô
                    </div>
                    <p className="text-xs text-fc-muted">
                      Cảm ơn em đã góp ý! Em có thể tiếp tục bài đang làm ngay.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="p-5 space-y-4">
                    {/* 4 Category Chips */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-fc-text">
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
                                  ? 'bg-[var(--fc-ui-primary)]/10 border-[var(--fc-ui-primary)] text-[var(--fc-ui-primary)] shadow-2xs'
                                  : 'bg-white border-fc-divider text-fc-text hover:border-fc-control hover:bg-fc-workspace'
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
                      <label className="block text-xs font-bold text-fc-text">
                        Mô tả chi tiết để Thầy/Cô kiểm tra nhanh hơn:
                      </label>
                      <textarea
                        rows={3}
                        autoFocus
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="VD: Câu này đoạn văn ghi là ngày 14 nhưng đáp án lại chọn ngày 15..."
                        className="w-full px-3.5 py-2.5 text-sm bg-[var(--fc-ui-paper)] border border-[var(--fc-ui-divider)] rounded-xl text-[var(--fc-ui-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fc-ui-primary)] resize-y leading-relaxed"
                      />
                    </div>

                    {errorMsg ? (
                      <div className="rounded-lg bg-fc-error-bg border border-fc-error/30 px-3 py-2 text-xs font-semibold text-fc-error">
                        {errorMsg}
                      </div>
                    ) : null}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setOpen(false)}
                        className="px-4 py-2 rounded-xl text-xs font-bold text-fc-muted bg-fc-workspace hover:bg-fc-divider"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-primary)] disabled:opacity-50 transition-colors"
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
