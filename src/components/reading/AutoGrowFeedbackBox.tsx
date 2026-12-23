import React, { useLayoutEffect, useRef } from 'react';

interface AutoGrowFeedbackBoxProps {
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  minHeightPx?: number;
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
    el.style.height = 'auto';
    const nextH = Math.max(minHeightPx, el.scrollHeight);
    el.style.height = `${nextH}px`;
  }, [value, minHeightPx, resolvedRef]);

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
