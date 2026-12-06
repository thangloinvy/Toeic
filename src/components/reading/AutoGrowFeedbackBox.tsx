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
  className?: string;
  ariaLabel?: string;
}

/**
 * AutoGrowFeedbackBox — Ô nhập phản hồi tự giãn chiều cao theo nội dung,
 * font Be Vietnam Pro 16px–16.5px rộng rãi, nền ấm dịu #FFFDF9 & focus tím --ux-accent.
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
  className = '',
  ariaLabel,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextH = Math.max(minHeightPx, el.scrollHeight);
    el.style.height = `${nextH}px`;
  }, [value, minHeightPx]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && onSubmitShortcut) {
      e.preventDefault();
      onSubmitShortcut();
    }
  };

  return (
    <textarea
      ref={textareaRef}
      id={id}
      aria-label={ariaLabel}
      disabled={disabled}
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={handleKeyDown}
      placeholder={placeholder}
      style={{ minHeight: `${minHeightPx}px` }}
      className={`w-full resize-none overflow-hidden rounded-2xl bg-[#FFFDF9] border border-amber-300/80 px-4 py-3 text-[16px] sm:text-[16.5px] leading-[1.65] font-sans text-[#16151B] placeholder:text-slate-400 transition-colors focus:outline-none focus:border-[var(--ux-accent)] focus:ring-2 focus:ring-[var(--ux-accent)]/20 disabled:opacity-60 ${className}`}
    />
  );
};
