import { matchesSearch, normalizeSearchText } from '../../utils/listSearch';
import { navigateButtonRow } from '../ui/patterns/horizontalNavigation';
import { StudentListSearch } from './StudentListSearch';
import { ContextMascot } from '../mascots/ContextMascot';
import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BellRing,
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
  onDismissToast: () => void;
  onOpenNotification: (notif: StudentFeedbackNotificationRecord) => void;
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
  onDismissToast,
  onOpenNotification,
  worksheetIds,
}) => {
  const panelId = useId();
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
  // Keep the original order within each group, even when a newer comment was read first.
  const visible = open && filter === 'all' && groups.unread.length > 0
    ? [...groups.unread, ...matches.filter(n => n.seen_at)]
    : groups[filter];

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
    <div className="relative shrink-0" ref={containerRef}>
      <button
        type="button"
        ref={trigger}
        onClick={() => {
          onDismissToast();
          setQuery('');
          setFilter('all');
          setOpen(v => !v);
        }}
        data-testid="student-feedback-bell"
        data-unread={unreadCount > 0 || undefined}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={unreadCount ? `Phản hồi, ${unreadCount} nhận xét mới` : 'Phản hồi'}
        className="student-feedback-bell relative inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-fc-divider bg-white text-sm font-bold text-fc-muted hover:bg-fc-workspace"
        title={unreadCount ? `${unreadCount} nhận xét mới từ thầy/cô` : 'Nhận xét từ thầy/cô'}
      >
        {unreadCount > 0 ? (
          <BellRing key={`${notifications[0].id}:${notifications[0].sent_at}`}
            size={22} strokeWidth={2.25} aria-hidden="true" />
        ) : <Bell size={20} aria-hidden="true" />}
        <span className="student-feedback-label">{unreadCount ? 'Nhận xét mới' : 'Phản hồi'}</span>
        {unreadCount > 0 && (
          <span className="student-feedback-count tabular-nums" aria-hidden="true">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open ? (
        <div
          id={panelId}
          data-testid="student-feedback-bell-popover"
          className="student-feedback-panel fixed inset-x-3 top-[68px] md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-[400px] max-h-[min(75dvh,calc(100dvh-5rem))] flex flex-col text-fc-text rounded-2xl bg-white border border-fc-divider shadow-2xl overflow-hidden z-50"
        >
          <div className="shrink-0 px-4 py-2 bg-fc-selected border-b border-fc-selected-border flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-fc-text flex items-center gap-1.5">
                <MessageSquareHeart className="w-4 h-4 text-fc-primary shrink-0" />
                <span>Nhận xét từ thầy/cô</span>
              </div>
              <div className="text-[11px] text-fc-muted mt-0.5">
                {unreadCount > 0
                  ? `${unreadCount} nhận xét chưa xem`
                  : notifications.length ? 'Em đã xem hết nhận xét' : 'Chưa có nhận xét'}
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
                        <span className="px-2 py-0.5 rounded-full bg-[var(--fc-explore-ribbon)] text-white text-xs font-bold shrink-0">
                          Mới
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
                          onDismissToast();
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
  );
};

interface FeedbackToastProps {
  notification: StudentFeedbackNotificationRecord;
  onDismiss: () => void;
  onOpen: () => void;
}

// Render once outside both headers. The mobile header's backdrop filter traps fixed children.
export function StudentFeedbackToast({ notification, onDismiss, onOpen }: FeedbackToastProps) {
  return (
    <div
      role="status"
      data-testid="student-live-feedback-toast"
      className="student-feedback-toast fixed inset-x-3 top-20 z-40 flex items-start gap-3 rounded-2xl border border-fc-selected-border bg-white p-3 text-fc-text shadow-xl sm:left-auto sm:right-5 sm:w-96"
    >
      <ContextMascot kind="notify" key={notification.sent_at} className="block size-12 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-fc-primary">Nhận xét mới từ thầy/cô</p>
        <p className="mt-1 line-clamp-2 text-sm font-bold [overflow-wrap:anywhere]">{notification.title}</p>
        {notification.summary_preview && (
          <p className="mt-1 line-clamp-2 text-xs text-fc-muted [overflow-wrap:anywhere]">
            “{notification.summary_preview}”
          </p>
        )}
        <button type="button" onClick={onOpen}
          className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl bg-fc-primary px-4 text-sm font-bold text-fc-on-primary hover:bg-fc-hover">
          Xem ngay <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
      <button type="button" aria-label="Đóng thông báo" onClick={onDismiss}
        className="grid size-11 shrink-0 place-items-center rounded-xl text-fc-muted hover:bg-fc-workspace">
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
