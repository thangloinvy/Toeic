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
  HelpCircle,
  Mic,
  PenTool,
  RotateCcw,
  Sparkles,
  Stethoscope,
  Zap,
} from 'lucide-react';
import type {
  QuestionIssueReportRecord,
  StudentFeedbackNotificationRecord,
} from '../../../types';
import type { UnifiedInboxItem } from '../../../utils/inboxClassifier';
import type { PendingStudentGroup } from '../../../utils/pendingGradingAuditor';

export interface UnseenFollowupQuestionBellItem {
  receipt: StudentFeedbackNotificationRecord;
  studentName: string;
}

interface TeacherPendingGradingBellProps {
  totalPendingCount: number;
  bellDetails?: { studentId?: string; select: (id?: string) => void; failed: boolean };
  groupedByStudent: PendingStudentGroup<UnifiedInboxItem>[];
  openIssueReports: QuestionIssueReportRecord[];
  unseenFollowupQuestions?: UnseenFollowupQuestionBellItem[];
  onSelectInboxItem: (item: UnifiedInboxItem) => void;
  onQuickApproveHomework: (item: UnifiedInboxItem) => Promise<void>;
  onOpenFollowupQuestion?: (receipt: StudentFeedbackNotificationRecord) => void;
  onMarkFollowupSeen?: (notificationId: string) => Promise<void> | void;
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
  video_worksheet: ClipboardCheck,
};

export const TeacherPendingGradingBell: React.FC<TeacherPendingGradingBellProps> = ({
  totalPendingCount,
  groupedByStudent,
  bellDetails,
  openIssueReports,
  unseenFollowupQuestions = [],
  onSelectInboxItem,
  onQuickApproveHomework,
  onOpenFollowupQuestion,
  onMarkFollowupSeen,
  onOpenIssues,
  onOpenAllInbox,
}) => {
  const [open, setOpen] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectGroup = bellDetails?.select;
  useEffect(() => {
    if (!open) selectGroup?.(undefined);
  }, [open, selectGroup]);
  const effectiveBadgeCount = totalPendingCount + unseenFollowupQuestions.length;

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
        aria-label={`Chuông hộp thư: ${effectiveBadgeCount} mục chưa chấm hoặc cần xem`}
        aria-expanded={open}
        className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border px-2.5 md:px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
          effectiveBadgeCount > 0
            ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25 hover:bg-[var(--fc-study-error-bg)]'
            : 'bg-white text-[var(--fc-ui-text)] border-[var(--fc-ui-divider)] hover:bg-[var(--fc-ui-workspace)]'
        }`}
        title={
          effectiveBadgeCount > 0
            ? `${effectiveBadgeCount} mục chưa chấm / câu hỏi phản hồi từ học sinh`
            : 'Tuyệt vời! Hiện không còn mục nào chưa chấm'
        }
      >
        <Bell aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
        <span className="tabular-nums">
          <span className="min-[1210px]:hidden">{effectiveBadgeCount > 99 ? '99+' : effectiveBadgeCount}</span>
          <span className="hidden min-[1210px]:inline">
            {effectiveBadgeCount > 0 ? `${effectiveBadgeCount} chưa chấm` : '0 chưa chấm'}
          </span>
        </span>
      </button>

      {open ? (
        <div
          data-testid="topbar-pending-bell-popover"
          className="fc-popover fc-in fixed inset-x-2 top-14 max-[359px]:top-24 md:inset-x-auto md:top-auto md:absolute md:right-0 md:mt-2 md:w-[440px] max-h-[75vh] sm:max-h-[78vh] flex flex-col overflow-hidden z-50"
        >
          {/* Header */}
          <div className="fc-shellbar px-4 py-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-[var(--fc-ui-text)] flex items-center gap-1.5">
                <Bell className="w-4 h-4 text-[var(--fc-study-error)] shrink-0" />
                <span>Chờ chấm &amp; Kiểm tra toàn cục</span>
              </div>
              <div className="text-[11px] text-fc-muted mt-0.5">
                Quét tất cả học sinh thật của mọi lớp &amp; mọi lộ trình
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenAllInbox();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] text-xs font-bold shrink-0"
            >
              <span>Mở Hộp thư</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 clean-scroll">
            {unseenFollowupQuestions.length > 0 ? (
              <div className="rounded-xl border-2 border-fc-selected-border bg-fc-selected/90 p-3 space-y-2">
                <div className="text-xs font-extrabold text-fc-pressed flex items-center gap-1.5">
                  <HelpCircle className="w-4 h-4 text-fc-primary shrink-0" />
                  <span>
                    ❓ Học sinh hỏi thêm về lời phê ({unseenFollowupQuestions.length})
                  </span>
                </div>
                <div className="space-y-2">
                  {unseenFollowupQuestions.map(({ receipt, studentName }) => (
                    <div
                      key={receipt.id}
                      className="rounded-lg bg-white border border-fc-selected-border p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[var(--fc-ui-text)]">
                          {studentName} · {receipt.title}
                        </span>
                      </div>
                      {receipt.student_followup_note ? (
                        <p className="text-xs text-fc-pressed font-medium">
                          “{receipt.student_followup_note}”
                        </p>
                      ) : null}
                      <div className="flex items-center justify-end gap-1.5">
                        {onMarkFollowupSeen ? (
                          <button
                            type="button"
                            onClick={() => void onMarkFollowupSeen(receipt.id)}
                            className="px-2 py-1 rounded-lg border border-[var(--fc-ui-divider)] hover:bg-fc-workspace text-[11px] font-bold text-fc-text"
                          >
                            ✓ Đã xem
                          </button>
                        ) : null}
                        {onOpenFollowupQuestion ? (
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              onOpenFollowupQuestion(receipt);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold"
                          >
                            <span>Mở trả lời</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {effectiveBadgeCount === 0 ? (
              <div className="p-6 text-center space-y-2">
                <div className="w-10 h-10 rounded-full bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-[var(--fc-study-success)] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="text-xs sm:text-sm font-bold text-[var(--fc-ui-text)]">
                  Tuyệt vời! Tất cả bài tập &amp; phần tự luận đều đã được chấm đủ.
                </div>
              </div>
            ) : (
              <>
                {groupedByStudent.map((group) => (
                  <div
                    key={group.studentId}
                    className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/50 overflow-hidden"
                  >
                    <div className="px-3 py-2 bg-white border-b border-[var(--fc-ui-divider)]/80 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-[var(--fc-ui-text)] truncate">
                          {group.studentName}
                        </span>
                        {group.classLabel ? (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-fc-workspace text-fc-muted truncate max-w-[160px]">
                            {group.classLabel}
                          </span>
                        ) : null}
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] text-[10px] font-extrabold tabular-nums shrink-0">
                        {group.pendingCount} mục
                      </span>
                    </div>

                    <div className="divide-y divide-fc-divider/70">
                      {bellDetails && (
                        <button type="button" aria-expanded={bellDetails.studentId === group.studentId}
                          className="w-full min-h-10 px-3 text-left text-xs font-semibold text-fc-pressed hover:bg-fc-selected"
                          onClick={() => bellDetails.select(bellDetails.studentId === group.studentId ? undefined : group.studentId)}>
                          {bellDetails.studentId !== group.studentId ? 'Xem bài của ' + group.studentName
                            : bellDetails.failed ? 'Tải thất bại · Thu gọn để thử lại'
                            : group.items.length ? 'Thu gọn' : 'Đang tải bài…'}
                        </button>
                      )}
                      {(!bellDetails || bellDetails.studentId === group.studentId) && group.items.map((item) => {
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
                            className="p-2.5 bg-white hover:bg-[var(--fc-study-selected)]/30 transition-colors space-y-2"
                          >
                            <div className="flex items-start gap-2">
                              <div
                                className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                                  isReadingPartial
                                    ? 'bg-fc-pending-bg text-fc-pending'
                                    : isHomework
                                      ? 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
                                      : 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5" />
                              </div>
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="text-xs font-bold text-[var(--fc-ui-text)] leading-snug">
                                  {item.title}
                                </div>
                                <div className="text-[11px] text-fc-muted">
                                  {item.scoreLabel}
                                </div>
                                {item.warningLabel ? (
                                  <div
                                    className={`text-[11px] font-bold ${
                                      isReadingPartial
                                        ? 'text-fc-pending'
                                        : isHomework
                                          ? 'text-[var(--fc-study-pending)]'
                                          : 'text-[var(--fc-study-error)]'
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
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] disabled:opacity-50 text-white text-[11px] font-bold"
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
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold"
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
                  <div className="rounded-xl border border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)]/70 p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0" />
                      <div className="text-xs text-[var(--fc-study-pending)]">
                        <b>{openIssueReports.length} báo lỗi đề</b> từ học sinh đang chờ kiểm tra
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onOpenIssues();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--fc-study-pending)] hover:opacity-90 text-white text-[11px] font-bold shrink-0"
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
