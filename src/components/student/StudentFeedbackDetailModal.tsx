import { ContextMascot } from '../mascots/ContextMascot';
import React from 'react';
import {
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  Flag,
  MessageSquareHeart,
  Mic,
  PenTool,
  RotateCcw,
  Stethoscope,
  X,
} from 'lucide-react';
import type {
  FeedbackNotificationModuleType,
  StudentFeedbackNotificationRecord,
} from '../../types';
import { FeedbackReadTracker } from './FeedbackReadTracker';

export interface StudentFeedbackDetailContext {
  notification: StudentFeedbackNotificationRecord;
  title?: string;
  subtitle?: string;
  fullText: string;
  badgeText?: string | null;
  actionLabel?: string | null;
  onAction?: (() => void) | null;
}

interface StudentFeedbackDetailModalProps {
  detail: StudentFeedbackDetailContext | null;
  studentId: string;
  onClose: () => void;
  onUpdated?: (record: StudentFeedbackNotificationRecord) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const MODULE_META: Record<
  FeedbackNotificationModuleType,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  reading: { label: 'Đọc mở rộng', icon: BookOpen },
  extensive_reading: { label: 'Đọc mở rộng', icon: BookOpen },
  exam: { label: 'Đề thi / Đánh giá', icon: ClipboardCheck },
  writing: { label: 'IELTS Writing', icon: PenTool },
  structure_clinic: { label: 'Phòng khám Cấu trúc', icon: Stethoscope },
  speaking: { label: 'Speaking', icon: Mic },
  issue_report: { label: 'Phản hồi báo lỗi', icon: Flag },
  error_redo: { label: 'Làm lại câu yếu', icon: RotateCcw },
};

export const StudentFeedbackDetailModal: React.FC<
  StudentFeedbackDetailModalProps
> = ({ detail, studentId, onClose, onUpdated, onNotify }) => {
  if (!detail) return null;
  const { notification } = detail;
  const meta = MODULE_META[notification.module_type] ?? {
    label: 'Phản hồi từ Thầy/Cô',
    icon: MessageSquareHeart,
  };
  const Icon = meta.icon;
  const displayText =
    detail.fullText.trim() ||
    notification.summary_preview?.trim() ||
    'Thầy/Cô đã gửi nhận xét cho bài làm này.';

  return (
    <div
      className="fixed inset-0 z-50 bg-fc-rail/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      data-testid="student-feedback-detail-modal"
      onClick={onClose}
    >
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col" onClick={(e) => e.stopPropagation()}>
        <ContextMascot kind="peek" className="relative z-10 -mb-1 me-10 hidden h-14 w-[5.6rem] self-end sm:block" />
        <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-fc-divider bg-white shadow-2xl">
        <div className="px-5 py-4 bg-gradient-to-r from-violet-50 via-indigo-50 to-white border-b border-fc-selected-border flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-fc-primary text-white flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-fc-hover">
                  {meta.label}
                </span>
                {detail.badgeText ? (
                  <span className="px-2 py-0.5 rounded-full bg-fc-pending-bg border border-fc-pending/30 text-fc-pending text-[10px] font-extrabold">
                    {detail.badgeText}
                  </span>
                ) : null}
              </div>
              <h3 className="text-base sm:text-lg font-extrabold text-fc-text leading-snug mt-0.5">
                {detail.title || notification.title}
              </h3>
              <div className="text-xs text-fc-muted mt-0.5">
                {detail.subtitle ? `${detail.subtitle} · ` : ''}
                {new Date(notification.sent_at).toLocaleString('vi-VN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                })}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl text-fc-muted hover:bg-white hover:text-fc-text inline-flex items-center justify-center shrink-0"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 clean-scroll">
          <div className="p-4 sm:p-5 rounded-2xl bg-[var(--fc-study-success-bg)] border-2 border-[var(--fc-study-success)]/30 space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-study-success)]">
              Lời bình luận &amp; Nhận xét chi tiết của Thầy/Cô
            </div>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--fc-study-text)] whitespace-pre-wrap font-medium">
              {displayText}
            </p>
          </div>

          {notification.id.startsWith('synthetic-') ? null : (
            <FeedbackReadTracker
              studentId={studentId}
              moduleType={notification.module_type}
              sourceId={notification.source_id}
              notification={notification}
              onUpdated={onUpdated}
              onNotify={onNotify}
            />
          )}
        </div>

        <div className="px-5 py-3.5 bg-fc-workspace border-t border-fc-divider flex flex-wrap items-center justify-end gap-2.5">
          {detail.actionLabel && detail.onAction ? (
            <button
              type="button"
              onClick={() => {
                const fn = detail.onAction;
                onClose();
                fn?.();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fc-primary hover:bg-fc-hover text-white text-xs sm:text-sm font-extrabold shadow-xs transition-colors"
            >
              <span>{detail.actionLabel}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white hover:bg-fc-workspace border border-fc-control text-fc-text text-xs sm:text-sm font-bold transition-colors"
          >
            Đóng
          </button>
        </div>
        </div>
      </div>
    </div>
  );
};
