import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';

export type FcErrorAlertTone = 'error' | 'warning';

export interface FcErrorAlertProps {
  title?: string;
  message: string;
  detail?: string;
  tone?: FcErrorAlertTone;
  actionLabel?: string;
  onAction?: () => void;
  actionDisabled?: boolean;
  actionTestId?: string;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  compact?: boolean;
  className?: string;
  testId?: string;
}

/**
 * Shared accessible alert banner with recovery action.
 * Always pairs semantic color with icon + Vietnamese message (never color-only).
 */
export const FcErrorAlert: React.FC<FcErrorAlertProps> = ({
  title,
  message,
  detail,
  tone = 'error',
  actionLabel,
  onAction,
  actionDisabled = false,
  actionTestId,
  secondaryActionLabel,
  onSecondaryAction,
  compact = false,
  className,
  testId,
}) => {
  const isWarning = tone === 'warning';
  const containerClass = isWarning
    ? 'border-[var(--fc-study-pending)]/35 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
    : 'border-[var(--fc-study-error)]/40 bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]';
  const actionBtnClass = isWarning
    ? 'bg-[var(--fc-study-pending)] text-white'
    : 'bg-[var(--fc-study-error)] text-white';
  const secondaryBtnClass = isWarning
    ? 'border-[var(--fc-study-pending)]/35 bg-white text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)]'
    : 'border-[var(--fc-study-error)]/35 bg-white text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]';

  return (
    <div
      role="alert"
      aria-live="assertive"
      data-fc-error-alert={tone}
      data-testid={testId}
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 rounded-[var(--fc-radius-option)] border',
        compact ? 'px-3 py-2.5' : 'px-4 py-3',
        containerClass,
        className
      )}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <AlertCircle className="size-5 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0 space-y-0.5">
          {title ? (
            <p className="text-sm font-bold leading-snug">{title}</p>
          ) : null}
          <p className={cn('text-sm leading-relaxed', title ? 'font-normal' : 'font-semibold')}>
            {message}
          </p>
          {detail ? (
            <p className="text-xs leading-relaxed opacity-90">{detail}</p>
          ) : null}
        </div>
      </div>

      {(actionLabel && onAction) || (secondaryActionLabel && onSecondaryAction) ? (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actionLabel && onAction ? (
            <button
              type="button"
              data-testid={actionTestId}
              disabled={actionDisabled}
              onClick={onAction}
              className={cn(
                'fc-press-btn inline-flex min-h-[var(--fc-tap-min)] items-center gap-1.5 rounded-[var(--fc-radius-button)] px-4 py-2 text-sm font-bold hover:opacity-95 disabled:opacity-50 transition-opacity',
                actionBtnClass
              )}
            >
              <RotateCcw className="size-4 shrink-0" aria-hidden="true" />
              <span>{actionLabel}</span>
            </button>
          ) : null}
          {secondaryActionLabel && onSecondaryAction ? (
            <button
              type="button"
              onClick={onSecondaryAction}
              className={cn(
                'fc-press-btn inline-flex min-h-[var(--fc-tap-min)] items-center rounded-[var(--fc-radius-button)] border px-3.5 py-2 text-sm font-semibold transition-colors',
                secondaryBtnClass
              )}
            >
              {secondaryActionLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
