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
          className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border text-xs font-extrabold whitespace-nowrap transition-all ${
            unreadCount > 0
              ? 'bg-gradient-to-r from-violet-600 to-indigo-600 hover:brightness-110 text-white border-violet-600 shadow-xs'
              : 'bg-[var(--ux-surface)] hover:bg-[var(--ux-hover)] text-[var(--ux-ink-2)] border-[var(--ux-line)]'
          }`}
          title={
            unreadCount > 0
              ? `Bạn có ${unreadCount} nhận xét mới từ Thầy/Cô chưa đọc`
              : 'Thông báo nhận xét từ Thầy/Cô'
          }
        >
          <Bell
            className={`w-4 h-4 shrink-0 ${unreadCount > 0 ? 'animate-pulse' : ''}`}
          />
          {unreadCount > 0 ? (
            <span className="tabular-nums">
              {compact ? unreadCount : `${unreadCount} nhận xét mới`}
            </span>
          ) : !compact ? (
            <span>Phản hồi</span>
          ) : null}
        </button>

        {open ? (
          <div
            data-testid="student-feedback-bell-popover"
            className="absolute right-0 mt-2 w-[92vw] sm:w-[400px] max-h-[75vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden z-50"
          >
            <div className="px-4 py-3 bg-gradient-to-r from-violet-50 to-indigo-50 border-b border-violet-100 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                  <MessageSquareHeart className="w-4 h-4 text-violet-600 shrink-0" />
                  <span>Nhận xét từ Thầy/Cô</span>
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  {unreadCount > 0
                    ? `Có ${unreadCount} lời phê mới em chưa mở xem`
                    : 'Em đã xem toàn bộ lời phê gần đây'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-7 h-7 rounded-lg text-slate-500 hover:bg-white inline-flex items-center justify-center"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 clean-scroll">
              {notifications.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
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
                          ? 'bg-violet-50/85 border-violet-300 shadow-2xs'
                          : 'bg-slate-50/60 border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              isUnread
                                ? 'bg-violet-600 text-white'
                                : 'bg-white border border-slate-200 text-slate-600'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900 truncate">
                              {n.title}
                            </div>
                            <div className="text-[10px] text-slate-500">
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
                          <span className="px-2 py-0.5 rounded-full bg-violet-600 text-white text-[10px] font-extrabold shrink-0">
                            Mới chưa xem
                          </span>
                        ) : n.student_reaction === 'understood' ? (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold shrink-0">
                            <CheckCircle2 className="w-3 h-3" /> Đã hiểu
                          </span>
                        ) : n.student_reaction === 'has_question' ? (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[10px] font-bold shrink-0">
                            <HelpCircle className="w-3 h-3" /> Đã hỏi
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-500 text-[10px] font-semibold shrink-0">
                            Đã xem
                          </span>
                        )}
                      </div>

                      {n.summary_preview ? (
                        <p className="text-xs text-slate-700 leading-relaxed line-clamp-2">
                          “{n.summary_preview}”
                        </p>
                      ) : null}

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        {n.requires_redo ? (
                          <span className="text-[10px] font-extrabold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md">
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
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-violet-600 hover:text-white border border-violet-200 text-violet-700 text-[11px] font-extrabold transition-colors"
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
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl bg-[#16151B] text-white p-4 shadow-2xl border border-violet-400/40 flex items-start gap-3 animate-in slide-in-from-bottom-4"
        >
          <ContextMascot kind="notify" key={`${toastNotification.id}:${toastNotification.sent_at}`} className="block size-12" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="text-xs font-extrabold leading-snug">
              💬 Thầy/cô vừa gửi nhận xét bài {toastNotification.title} — Bấm để xem ngay!
            </div>
            {toastNotification.summary_preview ? (
              <p className="text-[11px] text-slate-300 line-clamp-2">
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
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-violet-500 hover:bg-violet-400 text-white text-[11px] font-extrabold"
              >
                <span>Xem ngay</span>
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={onDismissToast}
                className="text-[11px] text-slate-400 hover:text-white font-semibold"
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
