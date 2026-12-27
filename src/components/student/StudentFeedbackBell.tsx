import { matchesSearch, normalizeSearchText } from '../../utils/listSearch';
import { navigateButtonRow } from '../ui/patterns/horizontalNavigation';
import { StudentListSearch } from './StudentListSearch';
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

const filters = [
  { id: 'all', label: 'Tất cả' },
  { id: 'unread', label: 'Chưa xem' },
  { id: 'redo', label: 'Cần sửa' },
] as const;
type FeedbackFilter = typeof filters[number]['id'];

export const StudentFeedbackBell: React.FC<StudentFeedbackBellProps> = ({
  notifications,
  toastNotification,
  onDismissToast,
  onOpenNotification,
  compact = false,
  worksheetIds,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FeedbackFilter>('all');
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const unread = notifications.filter(n => !n.seen_at);
  const unreadCount = unread.length;

  const term = open ? normalizeSearchText(query) : '';
  const moduleLabel = (n: StudentFeedbackNotificationRecord) =>
    n.container_id && worksheetIds?.has(n.container_id) ? 'Phiếu bài tập' : MODULE_LABEL[n.module_type];
  const matches = term
    ? notifications.filter(n => matchesSearch(term, n.title, n.summary_preview, moduleLabel(n)))
    : notifications;
  const groups = {
    all: matches,
    unread: term ? matches.filter(n => !n.seen_at) : unread,
    redo: open ? matches.filter(n => n.requires_redo) : [],
  };
  const visible = groups[filter];

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [filter, term]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing) close();
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <div className="relative shrink-0" ref={containerRef}>
        <button
          type="button"
          ref={trigger}
          onClick={() => {
            setQuery('');
            setFilter('all');
            setOpen(v => !v);
          }}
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
          <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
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
            className="student-feedback-panel fixed inset-x-3 top-[68px] md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-[400px] max-h-[min(75dvh,calc(100dvh-5rem))] flex flex-col text-fc-text rounded-2xl bg-white border border-fc-divider shadow-2xl overflow-hidden z-50"
          >
            <div className="shrink-0 px-4 py-2 bg-gradient-to-r from-violet-50 to-indigo-50 border-b border-fc-selected-border flex items-center justify-between gap-2">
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
                onClick={close}
                className="size-11 shrink-0 rounded-lg text-fc-muted hover:bg-white inline-flex items-center justify-center"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="min-h-0 overflow-y-auto overscroll-contain clean-scroll" ref={list}>
              {notifications.length > 0 && (
                <div className="student-feedback-tools space-y-2 border-b border-fc-divider bg-white p-2">
                  <StudentListSearch label="Tìm nhận xét" placeholder="Tên bài hoặc lời nhận xét"
                    value={query} onChange={setQuery} />
                  <fieldset aria-label="Lọc nhận xét" onKeyDown={navigateButtonRow}
                    style={{ '--selected': filters.findIndex(item => item.id === filter) } as React.CSSProperties}
                    className="student-feedback-filters relative grid min-w-0 grid-cols-3 rounded-xl bg-fc-workspace p-1">
                    {filters.map(({ id, label }) => (
                      <button key={id} type="button" aria-pressed={id === filter}
                        className="relative flex min-h-11 flex-wrap items-center justify-center gap-x-1 rounded-lg px-0.5 text-xs font-bold text-fc-muted aria-pressed:text-fc-primary"
                        onClick={() => setFilter(id)}>
                        {label} <span className="tabular-nums">{groups[id].length}</span>
                      </button>
                    ))}
                  </fieldset>
                  <span className="sr-only" role="status">{visible.length} nhận xét</span>
                </div>
              )}
              <div className="p-3 space-y-2.5">
                {notifications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-fc-muted">
                    Chưa có nhận xét nào từ Thầy/Cô — khi có góp ý bài mới sẽ hiện tại đây.
                  </div>
                ) : visible.length === 0 ? (
                  <div className="px-2 py-3 text-center text-sm text-fc-muted">
                    <p>{term ? 'Không có nhận xét phù hợp trong mục này.'
                      : filter === 'unread' ? 'Em đã xem hết nhận xét.' : 'Không có nhận xét yêu cầu sửa bài.'}</p>
                    <button type="button" className="min-h-11 font-semibold text-fc-primary"
                      onClick={() => { setQuery(''); setFilter('all'); }}>
                      Xem tất cả nhận xét
                    </button>
                  </div>
                ) : visible.map((n) => {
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
                            <div className="text-xs font-extrabold text-fc-text [overflow-wrap:anywhere]">
                              {n.title}
                            </div>
                            <div className="text-[10px] text-fc-muted">
                              {moduleLabel(n)} ·{' '}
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
                        <p className={`text-xs text-fc-text leading-relaxed [overflow-wrap:anywhere] ${term ? '' : 'line-clamp-2'}`}>
                          “{n.summary_preview}”
                        </p>
                      ) : null}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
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
                })}
              </div>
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
