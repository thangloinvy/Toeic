import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';

export interface LucianMobileHeaderItem {
  id: string;
  label: string;
  subtitle?: string;
  icon?: React.ComponentType<{ className?: string }>;
  badge?: string | number | null;
  tone?: 'default' | 'accent' | 'danger';
  onClick: () => void;
}

interface LucianMobileHeaderProps {
  title: string;
  subtitle?: string;
  avatarText?: string;
  badgeSlot?: React.ReactNode;
  headerActionsSlot?: React.ReactNode;
  items: readonly LucianMobileHeaderItem[];
  topSlot?: React.ReactNode;
  footerSlot?: React.ReactNode;
  className?: string;
}

/**
 * #412 LucianMobileHeader — Responsive (<768px) mobile header featuring a 2-bar
 * morphing toggle button -> `×`, grid-template-rows accordion drawer, and staggered
 * entrance links with arrow nudge on touch/hover.
 */
export const LucianMobileHeader: React.FC<LucianMobileHeaderProps> = ({
  title,
  subtitle,
  avatarText,
  badgeSlot,
  headerActionsSlot,
  items,
  topSlot,
  footerSlot,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const drawerId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const initial = (avatarText ?? title.slice(0, 1)).toUpperCase();

  return (
    <header
      className={`md:hidden sticky top-0 z-30 w-full h-auto bg-[var(--ux-surface)]/95 backdrop-blur-md border-b border-[var(--ux-line)] ${className}`}
    >
      <div className="px-4 py-3 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--ux-ink)] text-white flex items-center justify-center text-sm font-extrabold shrink-0 shadow-xs">
            {initial}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[16px] font-extrabold text-[var(--ux-ink)] truncate">
                {title}
              </span>
              {badgeSlot}
            </div>
            {subtitle ? (
              <div className="text-[12.5px] font-medium text-[var(--ux-ink-2)] truncate">
                {subtitle}
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {headerActionsSlot}
          <button
            ref={trigger}
            type="button"
            data-open={open ? 'true' : 'false'}
            aria-controls={drawerId}
            aria-expanded={open}
            aria-label={open ? 'Đóng bảng tùy chọn' : 'Mở bảng tùy chọn'}
            onClick={() => setOpen((v) => !v)}
            className="lucian-mhdr-toggle min-h-[40px] min-w-[40px] rounded-xl border border-[var(--ux-line-2)] bg-[var(--ux-surface)] text-[var(--ux-ink)] flex items-center justify-center hover:bg-[var(--ux-surface-2)] transition-colors"
          >
            <span className="lucian-mhdr-bar" aria-hidden="true">
              <span />
              <span />
            </span>
          </button>
        </div>
      </div>

      {/* Collapsible Accordion Panel */}
      <div
        id={drawerId}
        inert={!open}
        aria-hidden={!open}
        data-open={open ? 'true' : 'false'}
        className="lucian-mhdr-drawer border-t border-[var(--ux-line)] bg-[var(--ux-surface)]"
      >
        <div className="lucian-mhdr-drawer-inner">
          <div className="px-4 py-3.5 space-y-3">
            {topSlot ? <div>{topSlot}</div> : null}

            <div className="space-y-1.5">
              {items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      item.onClick();
                    }}
                    className={`lucian-mhdr-item w-full min-h-[46px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left border transition-colors ${
                      item.tone === 'danger'
                        ? 'bg-rose-50/70 border-rose-200 text-[var(--ux-danger)] hover:bg-rose-50'
                        : item.tone === 'accent'
                          ? 'bg-[var(--ux-accent-soft)] border-transparent text-[var(--ux-accent)]'
                          : 'bg-[var(--ux-surface-2)] border-[var(--ux-line)] text-[var(--ux-ink)] hover:bg-[var(--ux-surface-3)]/70'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {Icon ? <Icon className="w-4 h-4 shrink-0" /> : null}
                      <span className="min-w-0">
                        <span className="block text-[14.5px] font-bold truncate">
                          {item.label}
                        </span>
                        {item.subtitle ? (
                          <span className="block text-[12px] opacity-80 truncate">
                            {item.subtitle}
                          </span>
                        ) : null}
                      </span>
                    </span>

                    <span className="flex items-center gap-2 shrink-0">
                      {item.badge !== undefined && item.badge !== null ? (
                        <span className="px-2 py-0.5 rounded-full bg-white text-[12px] font-extrabold text-[var(--ux-ink)] tabular-nums border border-[var(--ux-line)]">
                          {item.badge}
                        </span>
                      ) : null}
                      <ArrowRight className="lucian-mhdr-arrow w-4 h-4 opacity-70" />
                    </span>
                  </button>
                );
              })}
            </div>

            {footerSlot ? (
              <div className="pt-2 border-t border-[var(--ux-line)]">
                {footerSlot}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
};
