import React, { useEffect, useState } from 'react';
import { ArrowRight, Sparkles, X } from 'lucide-react';

export interface LucianAnnouncementItem {
  id: string;
  tag?: string;
  text: string;
  actionLabel?: string;
  tone?: 'accent' | 'danger' | 'warn' | 'mint';
  onAction?: () => void;
}

interface LucianAnnouncementPillProps {
  items: readonly LucianAnnouncementItem[];
  intervalMs?: number;
  defaultCollapsed?: boolean;
  className?: string;
}

const TONE_TAG_CLASS: Record<NonNullable<LucianAnnouncementItem['tone']>, string> = {
  accent: 'bg-[var(--ux-accent-soft)] text-[var(--ux-accent)]',
  danger: 'bg-rose-100 text-rose-800',
  warn: 'bg-amber-100 text-amber-900',
  mint: 'bg-emerald-100 text-emerald-800',
};

/**
 * #414 LucianAnnouncementPill — 44px auto-rotating vertical announcement pill
 * pausing on hover, with elastic collapse into a twinkling `✨` orb on dismiss.
 */
export const LucianAnnouncementPill: React.FC<LucianAnnouncementPillProps> = ({
  items,
  intervalMs = 3800,
  defaultCollapsed = false,
  className = '',
}) => {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [paused, setPaused] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (items.length === 0) return;
    if (activeIdx >= items.length) setActiveIdx(0);
  }, [items.length, activeIdx]);

  useEffect(() => {
    if (collapsed || paused || items.length <= 1) return;
    const id = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % items.length);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [collapsed, paused, items.length, intervalMs]);

  if (items.length === 0) return null;

  if (collapsed) {
    return (
      <div className={`inline-flex items-center ${className}`}>
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          title="Mở lại nhắc việc & thông báo nổi bật"
          aria-label="Mở lại thông báo"
          className="lucian-sparkle-orb inline-flex items-center justify-center text-[var(--ux-accent)] hover:border-[var(--ux-accent)]"
        >
          <Sparkles className="lucian-sparkle-icon w-4 h-4" />
        </button>
      </div>
    );
  }

  const current = items[activeIdx % items.length];
  const toneClass = TONE_TAG_CLASS[current.tone ?? 'accent'];

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`lucian-announce-pill w-full sm:w-auto max-w-full pl-2.5 pr-1.5 flex items-center justify-between gap-2.5 overflow-hidden ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
        <span className="w-6 h-6 rounded-full bg-[var(--ux-accent-soft)] text-[var(--ux-accent)] flex items-center justify-center shrink-0">
          <Sparkles className="w-3.5 h-3.5" />
        </span>

        <div
          key={current.id}
          className="lucian-announce-ticker-in flex items-center gap-2 min-w-0 flex-1"
        >
          {current.tag ? (
            <span
              className={`px-2 py-0.5 rounded-full text-[12px] font-bold whitespace-nowrap shrink-0 ${toneClass}`}
            >
              {current.tag}
            </span>
          ) : null}
          <span className="text-[13.5px] font-semibold text-[var(--ux-ink)] truncate">
            {current.text}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {current.actionLabel && current.onAction ? (
          <button
            type="button"
            onClick={current.onAction}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[var(--ux-accent)] hover:bg-[var(--ux-accent-hover)] text-white text-[12.5px] font-bold whitespace-nowrap transition-colors"
          >
            <span>{current.actionLabel}</span>
            <ArrowRight className="lucian-announce-arrow w-3.5 h-3.5" />
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => setCollapsed(true)}
          title="Thu gọn thành nút ngôi sao"
          aria-label="Thu gọn thông báo"
          className="w-7 h-7 rounded-full text-[var(--ux-ink-2)] hover:text-[var(--ux-ink)] hover:bg-[var(--ux-surface-2)] flex items-center justify-center transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
