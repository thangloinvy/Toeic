import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from '../../ui/Modal';
import { Check, Copy, Link2 } from 'lucide-react';
import {
  buildStudentAssignmentInviteMessage,
  buildStudentAssignmentLink,
  copyTextToClipboard,
  type StudentAssignmentLinkTarget,
} from '../../../utils/studentAssignmentLinks';

interface CopyStudentLinkButtonProps {
  target: StudentAssignmentLinkTarget;
  title: string;
  subtitle?: string | null;
  recipientName?: string | null;
  trackLabel?: string | null;
  timeLimitMinutes?: number | null;
  dueAt?: string | null;
  note?: string | null;
  isDraft?: boolean;
  showZaloInvite?: boolean;
  variant?: 'default' | 'compact' | 'icon';
  stopPropagation?: boolean;
  label?: string;
  testId?: string;
  className?: string;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const CopyStudentLinkButton: React.FC<CopyStudentLinkButtonProps> = ({
  target,
  title,
  subtitle,
  recipientName,
  trackLabel,
  timeLimitMinutes,
  dueAt,
  note,
  isDraft = false,
  showZaloInvite = false,
  variant = 'default',
  stopPropagation = false,
  label = 'Copy link',
  testId = 'copy-student-link-btn',
  className = '',
  onNotify,
}) => {
  const [manual, setManual] = useState<{ payload: string; invite: boolean } | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [copiedMode, setCopiedMode] = useState<'link' | 'invite' | null>(null);

  useEffect(() => {
    if (!copiedMode) return;
    const timer = window.setTimeout(() => setCopiedMode(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedMode]);

  const handleCopy = async (
    e: React.MouseEvent<HTMLButtonElement>,
    mode: 'link' | 'invite'
  ) => {
    if (stopPropagation) e.stopPropagation();
    const trigger = e.currentTarget;
    const link = buildStudentAssignmentLink(target);
    const payload =
      mode === 'invite'
        ? buildStudentAssignmentInviteMessage({
            target,
            title,
            subtitle,
            recipientName,
            trackLabel,
            timeLimitMinutes,
            dueAt,
            note,
            link,
          })
        : link;

    const ok = await copyTextToClipboard(payload);
    if (ok) {
      setCopiedMode(mode);
      if (isDraft) {
        onNotify?.(
          'Đã sao chép link (Lưu ý: bài đang ở Bản nháp — hãy Giao bài trước để học sinh mở được).',
          'info'
        );
      } else {
        onNotify?.(
          mode === 'invite'
            ? 'Đã sao chép lời mời kèm link gửi học sinh!'
            : 'Đã sao chép link bài tập gửi học sinh!',
          'success'
        );
      }
      return;
    }

    setCopiedMode(null);
    trigger.focus({ preventScroll: true });
    setManual({ payload, invite: mode === 'invite' });
  };

  const fallback = manual && createPortal(
    <div onClick={event => event.stopPropagation()} onMouseDown={event => event.stopPropagation()}>
      <Modal open onClose={() => setManual(null)} maxWidthClass="max-w-lg"
        title={manual.invite ? 'Sao chép lời mời Zalo' : 'Sao chép liên kết bài tập'}
        subtitle="Trình duyệt chưa sao chép được. Hãy chọn nội dung bên dưới rồi dùng lệnh Sao chép.">
        {isDraft && <p className="mb-3 text-sm font-semibold text-fc-pending">
          Bài đang ở bản nháp. Hãy giao bài để học sinh mở được liên kết.
        </p>}
        <textarea ref={field} readOnly rows={manual.invite ? 7 : 3}
          aria-label={manual.invite ? 'Lời mời kèm liên kết' : 'Liên kết bài tập'}
          className="w-full resize-y rounded-xl border border-fc-divider bg-fc-workspace p-3 text-base text-fc-text"
          value={manual.payload} onFocus={event => event.currentTarget.select()} />
        <button type="button" className="mt-2 min-h-11 rounded-xl bg-fc-primary px-4 text-sm font-semibold text-white"
          onClick={() => { field.current?.focus(); field.current?.select(); }}>
          Chọn tất cả
        </button>
      </Modal>
    </div>,
    document.body
  );

  if (variant === 'icon') {
    const done = copiedMode === 'link';
    const iconTitle = done
      ? 'Đã sao chép link'
      : subtitle?.trim()
        ? `Copy link gửi học sinh: ${subtitle.trim()}`
        : 'Copy link gửi học sinh';
    return (
      <>
        {fallback}
        <button
          type="button"
          data-testid={testId}
          aria-label={iconTitle}
          title={iconTitle}
          onClick={(e) => void handleCopy(e, 'link')}
          className={`inline-flex items-center justify-center p-1.5 rounded-lg border transition-colors ${
            done
              ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)]'
              : 'bg-white border-[var(--fc-ui-divider)] text-fc-muted hover:bg-[var(--fc-study-selected)] hover:text-[var(--fc-study-primary)] hover:border-[var(--fc-study-selected-border)]'
          } ${className}`}
        >
          {done ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
        </button>
      </>
    );
  }

  const paddingClass =
    variant === 'compact'
      ? 'px-2.5 py-1 text-xs rounded-lg'
      : 'px-3 py-1.5 text-xs rounded-xl';

  const linkDone = copiedMode === 'link';
  const inviteDone = copiedMode === 'invite';

  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      {fallback}
      <button
        type="button"
        data-testid={testId}
        title={
          isDraft
            ? 'Copy link xem/gửi học sinh (bài đang ở Bản nháp)'
            : 'Sao chép link bài tập gửi cho học sinh'
        }
        onClick={(e) => void handleCopy(e, 'link')}
        className={`inline-flex items-center gap-1.5 border font-semibold transition-colors whitespace-nowrap ${paddingClass} ${
          linkDone
            ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/35 text-[var(--fc-study-success-ink)]'
            : 'bg-[var(--fc-study-selected)] border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]'
        }`}
      >
        {linkDone ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Link2 className="w-3.5 h-3.5 shrink-0" />}
        <span>{linkDone ? 'Đã chép' : label}</span>
      </button>

      {showZaloInvite ? (
        <button
          type="button"
          data-testid={`${testId}-invite`}
          title="Sao chép lời mời kèm link để dán gửi qua Zalo"
          aria-label={inviteDone ? 'Đã sao chép lời mời Zalo' : 'Sao chép lời mời gửi Zalo'}
          onClick={(e) => void handleCopy(e, 'invite')}
          className={`inline-flex items-center gap-1 border font-semibold transition-colors whitespace-nowrap ${paddingClass} ${
            inviteDone
              ? 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/35 text-[var(--fc-study-success-ink)]'
              : 'bg-white border-[var(--fc-ui-divider)] text-fc-text hover:bg-[var(--fc-study-success-bg)] hover:text-[var(--fc-study-success-ink)] hover:border-[var(--fc-study-success)]/25'
          }`}
        >
          {inviteDone ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
          <span>{inviteDone ? 'Đã chép' : 'Zalo'}</span>
        </button>
      ) : null}
    </span>
  );
};
