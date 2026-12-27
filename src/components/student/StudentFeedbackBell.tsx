import { ContextMascot } from '../mascots/ContextMascot';
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Flag,
  HelpCircle,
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

interface StudentFeedbackBellProps {
  notifications: StudentFeedbackNotificationRecord[];
  toastNotification: StudentFeedbackNotificationRecord | null;
  onDismissToast: () => void;
  onOpenNotification: (notif: StudentFeedbackNotificationRecord) => void;
  compact?: boolean;
  worksheetIds?: ReadonlySet<string>;
}

const MODULE_ICON: Record<
  FeedbackNotificationModuleType,
  React.ComponentType<{ className?: string }>
> = {
  reading: BookOpen,
  extensive_reading: BookOpen,
  exam: ClipboardCheck,
  writing: PenTool,
  structure_clinic: Stethoscope,
  speaking: Mic,
  issue_report: Flag,
  error_redo: RotateCcw,
};

const MODULE_LABEL: Record<FeedbackNotificationModuleType, string> = {
  reading: 'Đọc mở rộng',
  extensive_reading: 'Đọc mở rộng',
  exam: 'Đề thi / BTVN',
  writing: 'IELTS Writing',
  structure_clinic: 'Phòng khám Cấu trúc',
  speaking: 'Speaking',
  issue_report: 'Báo lỗi đề',
  error_redo: 'Làm lại câu yếu',
};

export const StudentFeedbackBell: React.FC<StudentFeedbackBellProps> = ({
  notifications,
  toastNotification,
  onDismissToast,
  onOpenNotification,
  compact = false,
  worksheetIds,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = notifications.filter((n) => !n.seen_at).length;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <div className="relative shrink-0" ref={containerRef}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          data-testid="student-feedback-bell"
          aria-expanded={open}
          aria-label={unreadCount ? `Phản hồi, ${unreadCount} nhận xét mới` : 'Phản hồi'}
          className={`inline-flex items-center gap-1.5 min-h-11 min-w-11 px-3 rounded-xl border text-xs font-extrabold whitespace-nowrap transition-all ${
            unreadCount > 0
              ? 'bg-fc-primary hover:bg-fc-hover text-fc-on-primary border-fc-primary shadow-xs'
              : 'bg-[var(--fc-ui-surface)] hover:bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-muted)] border-[var(--fc-ui-divider)]'
          }`}
          title={
            unreadCount > 0
              ? `Bạn có ${unreadCount} nhận xét mới từ Thầy/Cô chưa đọc`
              : 'Thông báo nhận xét từ Thầy/Cô'
          }
        >
          <Bell
            className={`w-4 h-4 shrink-0 ${unreadCount > 0 ? 'motion-safe:animate-pulse' : ''}`}
          />
          {unreadCount > 0 ? (
            <span className="tabular-nums">
              {unreadCount}{!compact && <span className="max-lg:sr-only"> nhận xét mới</span>}
            </span>
          ) : !compact ? (
            <span className="max-lg:sr-only">Phản hồi</span>
          ) : null}
        </button>

        {open ? (
          <div
            data-testid="student-feedback-bell-popover"
            className="fixed inset-x-3 top-[68px] md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-[400px] max-h-[75vh] flex flex-col rounded-2xl bg-white border border-fc-divider shadow-2xl overflow-hidden z-50"
          >
            <div className="px-4 py-3 bg-gradient-to-r from-violet-50 to-indigo-50 border-b border-fc-selected-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-extrabold text-fc-text flex items-center gap-1.5">
                  <MessageSquareHeart className="w-4 h-4 text-fc-primary shrink-0" />
                  <span>Nhận xét từ Thầy/Cô</span>
                </div>
                <div className="text-[11px] text-fc-muted mt-0.5">
                  {unreadCount > 0
                    ? `Có ${unreadCount} lời phê mới em chưa mở xem`
                    : 'Em đã xem toàn bộ lời phê gần đây'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="size-11 rounded-lg text-fc-muted hover:bg-white inline-flex items-center justify-center"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 clean-scroll">
              {notifications.length === 0 ? (
                <div className="p-6 text-center text-xs text-fc-muted">
                  Chưa có nhận xét nào từ Thầy/Cô — khi có góp ý bài mới sẽ hiện tại đây.
                </div>
              ) : (
                notifications.map((n) => {
                  const Icon = MODULE_ICON[n.module_type] ?? MessageSquareHeart;
                  const isUnread = !n.seen_at;
                  return (
                    <div
                      key={n.id}
                      className={`p-3 rounded-xl border transition-colors space-y-2 ${
                        isUnread
                          ? 'bg-fc-selected/85 border-fc-selected-border shadow-2xs'
                          : 'bg-fc-workspace/60 border-fc-divider'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              isUnread
                                ? 'bg-fc-primary text-white'
                                : 'bg-white border border-fc-divider text-fc-muted'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-fc-text truncate">
                              {n.title}
                            </div>
                            <div className="text-[10px] text-fc-muted">
                              {n.container_id && worksheetIds?.has(n.container_id) ? 'Phiếu bài tập' : MODULE_LABEL[n.module_type]} ·{' '}
                              {new Date(n.sent_at).toLocaleString('vi-VN', {
                                hour: '2-digit',
                                minute: '2-digit',
                                day: '2-digit',
                                month: '2-digit',
                              })}
                            </div>
                          </div>
                        </div>

                        {isUnread ? (
                          <span className="px-2 py-0.5 rounded-full bg-fc-primary text-white text-[10px] font-extrabold shrink-0">
                            Mới chưa xem
                          </span>
                        ) : n.student_reaction === 'understood' ? (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-fc-success-bg border border-fc-success/30 text-fc-success-ink text-[10px] font-bold shrink-0">
                            <CheckCircle2 className="w-3 h-3" /> Đã hiểu
                          </span>
                        ) : n.student_reaction === 'has_question' ? (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-fc-selected text-fc-pressed text-[10px] font-bold shrink-0">
                            <HelpCircle className="w-3 h-3" /> Đã hỏi
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-white border border-fc-divider text-fc-muted text-[10px] font-semibold shrink-0">
                            Đã xem
                          </span>
                        )}
                      </div>

                      {n.summary_preview ? (
                        <p className="text-xs text-fc-text leading-relaxed line-clamp-2">
                          “{n.summary_preview}”
                        </p>
                      ) : null}

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        {n.requires_redo ? (
                          <span className="text-[10px] font-extrabold text-fc-pending bg-fc-pending-bg px-2 py-0.5 rounded-md">
                            Cần sửa lại câu sai
                          </span>
                        ) : (
                          <span />
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onOpenNotification(n);
                          }}
                          className="inline-flex min-h-11 items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-fc-primary hover:text-white border border-fc-selected-border text-fc-hover text-[11px] font-extrabold transition-colors"
                        >
                          <span>Mở xem chi tiết</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : null}
      </div>

      {/* Live Toast Notification when Teacher submits new feedback while Student is online */}
      {toastNotification ? (
        <div
          role="status"
          data-testid="student-live-feedback-toast"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl bg-[var(--fc-study-text)] text-white p-4 shadow-2xl border border-fc-primary/40 flex items-start gap-3 animate-in slide-in-from-bottom-4"
        >
          <ContextMascot kind="notify" key={`${toastNotification.id}:${toastNotification.sent_at}`} className="block size-12" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="text-xs font-extrabold leading-snug">
              💬 Thầy/cô vừa gửi nhận xét bài {toastNotification.title} — Bấm để xem ngay!
            </div>
            {toastNotification.summary_preview ? (
              <p className="text-[11px] text-fc-selected-border line-clamp-2">
                “{toastNotification.summary_preview}”
              </p>
            ) : null}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const target = toastNotification;
                  onDismissToast();
                  onOpenNotification(target);
                }}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-fc-primary hover:bg-fc-hover text-white text-[11px] font-extrabold"
              >
                <span>Xem ngay</span>
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={onDismissToast}
                className="text-[11px] text-fc-muted hover:text-white font-semibold"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
};
