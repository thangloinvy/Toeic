import React, { useLayoutEffect, useRef } from 'react';

function fitTextarea(el: HTMLTextAreaElement, minHeight: number) {
  el.style.height = 'auto';
  const border = el.offsetHeight - el.clientHeight;
  el.style.height = Math.max(minHeight, el.scrollHeight + border) + 'px';
}

interface AutoGrowFeedbackBoxProps {
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  minHeightPx?: number;
  watchWidth?: boolean;
  id?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  onSubmitShortcut?: () => void;
  onEscape?: () => void;
  className?: string;
  ariaLabel?: string;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  dataTestId?: string;
  dataAttrs?: Record<string, string | undefined>;
}

/**
 * AutoGrowFeedbackBox — Ô nhập phản hồi tự giãn chiều cao theo nội dung,
 * font Be Vietnam Pro 16px–16.5px rộng rãi, nền ấm dịu & focus --fc-ui-primary.
 */
export const AutoGrowFeedbackBox: React.FC<AutoGrowFeedbackBoxProps> = ({
  value,
  onChange,
  placeholder,
  minHeightPx = 96,
  watchWidth = false,
  id,
  disabled = false,
  autoFocus = false,
  onSubmitShortcut,
  onEscape,
  className = '',
  ariaLabel,
  textareaRef: externalRef,
  dataTestId,
  dataAttrs,
}) => {
  const internalRef = useRef<HTMLTextAreaElement | null>(null);
  const resolvedRef = externalRef ?? internalRef;

  useLayoutEffect(() => {
    const el = resolvedRef.current;
    if (!el) return;
    fitTextarea(el, minHeightPx);
  }, [value, minHeightPx, resolvedRef]);

  // A restored draft can mount in a hidden mobile pane. Fit it again on reveal
  // and on split-pane resizing, ignoring height-only notifications.
  useLayoutEffect(() => {
    const el = resolvedRef.current;
    if (!el || !watchWidth || typeof ResizeObserver === 'undefined') return;
    let width = el.clientWidth;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (width === el.clientWidth) return;
      width = el.clientWidth;
      // Height changes must run outside this observer's layout pass.
      cancelAnimationFrame(frame);
      if (width) frame = requestAnimationFrame(() => fitTextarea(el, minHeightPx));
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [watchWidth, minHeightPx, resolvedRef]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && onSubmitShortcut) {
      e.preventDefault();
      onSubmitShortcut();
      return;
    }
    if (e.key === 'Escape' && onEscape) {
      e.preventDefault();
      e.stopPropagation();
      onEscape();
    }
  };

  return (
    <textarea
      ref={resolvedRef}
      id={id}
      aria-label={ariaLabel}
      data-testid={dataTestId}
      {...(dataAttrs ?? {})}
      disabled={disabled}
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={handleKeyDown}
      placeholder={placeholder}
      style={{ minHeight: `${minHeightPx}px` }}
      className={`w-full resize-none overflow-hidden rounded-2xl bg-[var(--fc-study-paper)] border border-fc-pending/80 px-4 py-3 text-[16px] sm:text-[16.5px] leading-[1.65] font-sans text-[var(--fc-study-text)] placeholder:text-fc-muted transition-colors focus:outline-none focus:border-[var(--fc-ui-primary)] focus:ring-2 focus:ring-[var(--fc-ui-primary)]/20 disabled:opacity-60 ${className}`}
    />
  );
};
