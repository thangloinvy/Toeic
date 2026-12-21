import React from 'react';
import {
  CheckCircle2,
  Copy,
  Eye,
  HelpCircle,
} from 'lucide-react';
import type { StudentFeedbackNotificationRecord } from '../../types';
import { buildStudentHubLink } from '../../utils/routing';

interface FeedbackReceiptBadgeProps {
  receipt?: StudentFeedbackNotificationRecord | null;
  studentName?: string;
  studentPin?: string;
  mode?: 'compact' | 'full';
  onMarkFollowupSeen?: (notificationId: string) => Promise<void> | void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export function formatReceiptTimeVi(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  return `${hh}:${mm} ${dd}/${mo}`;
}

export const FeedbackReceiptBadge: React.FC<FeedbackReceiptBadgeProps> = ({
  receipt,
  studentName = 'học sinh',
  studentPin,
  mode = 'compact',
  onMarkFollowupSeen,
  onNotify,
}) => {
  if (!receipt) return null;

  const seenStr = formatReceiptTimeVi(receipt.seen_at);
  const ackStr = formatReceiptTimeVi(receipt.acknowledged_at);
  const isQuestion = receipt.student_reaction === 'has_question';
  const isUnderstood = receipt.student_reaction === 'understood';
  const isSeen = Boolean(receipt.seen_at);

  const handleCopyZaloReminder = (e: React.MouseEvent) => {
    e.stopPropagation();
    const msg =
      `👋 Chào ${studentName}, thầy/cô vừa gửi nhận xét chi tiết cho bài "${receipt.title}" rồi nhé!\n` +
      (receipt.summary_preview
        ? `💬 Tóm tắt: "${receipt.summary_preview}"\n`
        : '') +
      `👉 Em mở xem lời sửa chi tiết tại: ${buildStudentHubLink()}` +
      (studentPin ? ` (PIN: ${studentPin})` : '');
    if (navigator.clipboard) {
      navigator.clipboard
        .writeText(msg)
        .then(() =>
          onNotify?.('📋 Đã copy lời nhắc gửi Zalo cho học sinh!', 'success')
        )
        .catch(() => onNotify?.(msg, 'info'));
    } else {
      onNotify?.(msg, 'info');
    }
  };

  if (mode === 'compact') {
    if (isQuestion) {
      const notePreview = receipt.student_followup_note
        ? receipt.student_followup_note.slice(0, 42)
        : '';
      return (
        <span
          title={`HS hỏi lại: ${receipt.student_followup_note || ''}`}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/35 text-[var(--fc-study-error)] text-[10px] font-extrabold max-w-[220px] truncate"
        >
          <span>
            ❓ HS hỏi lại{notePreview ? `: "${notePreview}"` : ''}
          </span>
        </span>
      );
    }
    if (isUnderstood) {
      return (
        <span
          title={`HS xác nhận đã hiểu${ackStr ? ` lúc ${ackStr}` : ''}${seenStr ? ` · Đã xem lúc ${seenStr}` : ''}`}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 text-[var(--fc-study-success)] text-[10px] font-extrabold"
        >
          <span>✅ HS xác nhận đã hiểu</span>
          {seenStr ? (
            <span className="font-semibold opacity-80">· 👁️ {seenStr}</span>
          ) : null}
        </span>
      );
    }
    if (isSeen) {
      return (
        <span
          title={`Học sinh đã mở xem lời phê lúc ${seenStr}`}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fc-selected border border-fc-selected-border text-fc-pressed text-[10px] font-bold"
        >
          <span>👁️ Đã xem · {seenStr}</span>
        </span>
      );
    }
    return (
      <span
        title="Học sinh chưa mở xem lời phê này"
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)]/90 border border-[var(--fc-study-pending)]/25 text-[var(--fc-study-pending)] text-[10px] font-bold"
      >
        <span>⚪ HS chưa xem lời phê</span>
      </span>
    );
  }

  // Full Header Banner Mode (for Modals)
  if (isQuestion) {
    return (
      <div
        data-testid="teacher-receipt-banner"
        className="rounded-2xl bg-[var(--fc-study-error-bg)] border-2 border-[var(--fc-study-error)]/35 p-3.5 sm:p-4 flex flex-wrap items-start justify-between gap-3"
      >
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <HelpCircle className="w-5 h-5 text-[var(--fc-study-error)] shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-[var(--fc-study-error)]">
              <span>❓ HS hỏi lại về lời phê này</span>
              {seenStr ? (
                <span className="text-[11px] font-semibold text-[var(--fc-study-error)]">
                  (Đã xem lúc {seenStr})
                </span>
              ) : null}
            </div>
            <p className="text-sm font-semibold text-[var(--fc-study-error)] bg-white/80 rounded-xl px-3 py-2 border border-[var(--fc-study-error)]/25">
              “{receipt.student_followup_note || 'Em có thắc mắc cần giải đáp thêm.'}”
            </p>
          </div>
        </div>
        {!receipt.teacher_seen_followup_at && onMarkFollowupSeen ? (
          <button
            type="button"
            onClick={() => void onMarkFollowupSeen(receipt.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--fc-study-error)] hover:opacity-90 text-white text-xs font-extrabold shrink-0"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>✓ Đã xem câu hỏi</span>
          </button>
        ) : null}
      </div>
    );
  }

  if (isUnderstood) {
    return (
      <div
        data-testid="teacher-receipt-banner"
        className="rounded-2xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div className="flex items-center gap-2 font-extrabold text-[var(--fc-study-success)]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>✅ HS xác nhận đã hiểu</span>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-semibold text-[var(--fc-study-success)]/85">
          {seenStr ? <span>👁️ Đã xem · {seenStr}</span> : null}
          {ackStr ? <span>✓ Xác nhận · {ackStr}</span> : null}
        </div>
      </div>
    );
  }

  if (isSeen) {
    return (
      <div
        data-testid="teacher-receipt-banner"
        className="rounded-2xl bg-fc-selected border border-fc-selected-border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div className="flex items-center gap-2 font-extrabold text-fc-pressed">
          <Eye className="w-4 h-4 text-fc-primary shrink-0" />
          <span>👁️ Đã xem · {seenStr}</span>
        </div>
        <span className="text-[11px] font-semibold text-fc-hover">
          {studentName} đã mở đọc lời phê nhưng chưa bấm nút phản hồi
        </span>
      </div>
    );
  }

  return (
    <div
      data-testid="teacher-receipt-banner"
      className="rounded-2xl bg-[var(--fc-study-pending-bg)]/85 border border-[var(--fc-study-pending)]/25 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
    >
      <div className="flex items-center gap-2 font-extrabold text-[var(--fc-study-pending)]">
        <span>⚪ HS chưa xem lời phê</span>
      </div>
      <button
        type="button"
        onClick={handleCopyZaloReminder}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[var(--fc-study-pending)] text-[11px] font-extrabold transition-colors"
      >
        <Copy className="w-3.5 h-3.5" />
        <span>📋 Copy lời nhắc gửi Zalo</span>
      </button>
    </div>
  );
};
