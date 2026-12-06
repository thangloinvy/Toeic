import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Headphones,
  Mic,
  PenTool,
  RotateCcw,
  Sparkles,
  Stethoscope,
  Zap,
} from 'lucide-react';
import type { QuestionIssueReportRecord } from '../../../types';
import type { UnifiedInboxItem } from '../../../utils/inboxClassifier';
import type { PendingStudentGroup } from '../../../utils/pendingGradingAuditor';

interface TeacherPendingGradingBellProps {
  totalPendingCount: number;
  groupedByStudent: PendingStudentGroup<UnifiedInboxItem>[];
  openIssueReports: QuestionIssueReportRecord[];
  onSelectInboxItem: (item: UnifiedInboxItem) => void;
  onQuickApproveHomework: (item: UnifiedInboxItem) => Promise<void>;
  onOpenIssues: () => void;
  onOpenAllInbox: () => void;
}

const SKILL_ICON: Record<
  UnifiedInboxItem['skill'],
  React.ComponentType<{ className?: string }>
> = {
  exam: ClipboardCheck,
  reading: BookOpen,
  writing: PenTool,
  structure_clinic: Stethoscope,
  speaking: Mic,
  listening_redo: Headphones,
  error_redo: RotateCcw,
  speed_reading: Zap,
};

export const TeacherPendingGradingBell: React.FC<TeacherPendingGradingBellProps> = ({
  totalPendingCount,
  groupedByStudent,
  openIssueReports,
  onSelectInboxItem,
  onQuickApproveHomework,
  onOpenIssues,
  onOpenAllInbox,
}) => {
  const [open, setOpen] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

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
    <div className="relative shrink-0" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        data-testid="topbar-pending-bell"
        className={`inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-full border text-xs font-extrabold whitespace-nowrap transition-all ${
          totalPendingCount > 0
            ? 'bg-rose-500 hover:bg-rose-600 text-white border-rose-500 shadow-xs'
            : 'bg-[var(--ux-page)] hover:bg-[var(--ux-hover)] text-[var(--ux-muted)] border-[var(--ux-border)]'
        }`}
        title={
          totalPendingCount > 0
            ? `${totalPendingCount} mục chưa chấm / chờ kiểm tra trên toàn bộ học sinh thật`
            : 'Tuyệt vời! Hiện không còn mục nào chưa chấm'
        }
      >
        <Bell className={`w-3.5 h-3.5 shrink-0 ${totalPendingCount > 0 ? 'animate-pulse' : ''}`} />
        <span className="tabular-nums">
          {totalPendingCount > 0 ? `${totalPendingCount} mục chưa chấm` : '0 chưa chấm'}
        </span>
      </button>

      {open ? (
        <div
          data-testid="topbar-pending-bell-popover"
          className="absolute right-0 mt-2 w-[92vw] sm:w-[440px] max-h-[78vh] flex flex-col rounded-2xl bg-white border border-[var(--ux-line-2,#E2E8F0)] shadow-2xl overflow-hidden z-50"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-[#FFFDF9] border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <Bell className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Chờ chấm &amp; Kiểm tra toàn cục</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Quét tất cả học sinh thật của mọi lớp &amp; mọi lộ trình
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenAllInbox();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold shrink-0"
            >
              <span>Mở Hộp thư</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 clean-scroll">
            {totalPendingCount === 0 ? (
              <div className="p-6 text-center space-y-2">
                <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="text-xs sm:text-sm font-bold text-slate-900">
                  Tuyệt vời! Tất cả bài tập &amp; phần tự luận đều đã được chấm đủ.
                </div>
              </div>
            ) : (
              <>
                {groupedByStudent.map((group) => (
                  <div
                    key={group.studentId}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 overflow-hidden"
                  >
                    <div className="px-3 py-2 bg-white border-b border-slate-200/80 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-slate-900 truncate">
                          {group.studentName}
                        </span>
                        {group.classLabel ? (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 truncate max-w-[160px]">
                            {group.classLabel}
                          </span>
                        ) : null}
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-extrabold tabular-nums shrink-0">
                        {group.pendingCount} mục
                      </span>
                    </div>

                    <div className="divide-y divide-slate-200/70">
                      {group.items.map((item) => {
                        const Icon = SKILL_ICON[item.skill] ?? Sparkles;
                        const isHomework = item.reviewState === 'needs_homework_review';
                        const isReadingPartial =
                          item.skill === 'reading' &&
                          item.readingAudit?.state === 'partially_graded';
                        const isQuickApprovable =
                          isHomework &&
                          (item.reviewModule === 'exam' ||
                            item.reviewModule === 'reading' ||
                            item.reviewModule === 'speed_reading' ||
                            item.reviewModule === 'listening_redo' ||
                            item.reviewModule === 'error_redo');

                        return (
                          <div
                            key={item.id}
                            className="p-2.5 bg-white hover:bg-indigo-50/30 transition-colors space-y-2"
                          >
                            <div className="flex items-start gap-2">
                              <div
                                className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                                  isReadingPartial
                                    ? 'bg-orange-100 text-orange-700'
                                    : isHomework
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5" />
                              </div>
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="text-xs font-bold text-slate-900 leading-snug">
                                  {item.title}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {item.scoreLabel}
                                </div>
                                {item.warningLabel ? (
                                  <div
                                    className={`text-[11px] font-bold ${
                                      isReadingPartial
                                        ? 'text-orange-700'
                                        : isHomework
                                          ? 'text-amber-700'
                                          : 'text-rose-700'
                                    }`}
                                  >
                                    {item.warningLabel}
                                  </div>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {isQuickApprovable ? (
                                <button
                                  type="button"
                                  disabled={approvingId === item.id}
                                  onClick={async () => {
                                    setApprovingId(item.id);
                                    try {
                                      await onQuickApproveHomework(item);
                                    } finally {
                                      setApprovingId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-bold"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>
                                    {approvingId === item.id ? 'Đang lưu...' : '✓ Đã chấm'}
                                  </span>
                                </button>
                              ) : null}

                              <button
                                type="button"
                                onClick={() => {
                                  setOpen(false);
                                  onSelectInboxItem(item);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold"
                              >
                                <span>
                                  {item.skill === 'reading' &&
                                  item.firstUngradedActivityId
                                    ? 'Mở chấm đúng phần này'
                                    : isHomework
                                      ? 'Xem & Chấm'
                                      : 'Chấm ngay'}
                                </span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {openIssueReports.length > 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                      <div className="text-xs text-amber-950">
                        <b>{openIssueReports.length} báo lỗi đề</b> từ học sinh đang chờ kiểm tra
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onOpenIssues();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shrink-0"
                    >
                      Xem báo lỗi →
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};
