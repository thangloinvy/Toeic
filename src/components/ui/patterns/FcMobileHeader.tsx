import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';

export interface FcMobileHeaderItem {
  id: string;
  label: string;
  subtitle?: string;
  icon?: React.ComponentType<{ className?: string }>;
  badge?: string | number | null;
  tone?: 'default' | 'accent' | 'danger';
  onClick: () => void;
}

interface FcMobileHeaderProps {
  title: string;
  subtitle?: string;
  avatarText?: string;
  badgeSlot?: React.ReactNode;
  headerActionsSlot?: React.ReactNode;
  items: readonly FcMobileHeaderItem[];
  topSlot?: React.ReactNode;
  footerSlot?: React.ReactNode;
  className?: string;
}

/**
 * #412 FcMobileHeader — Responsive (<768px) mobile header featuring a 2-bar
 * morphing toggle button -> `×`, grid-template-rows accordion drawer, and staggered
 * entrance links with arrow nudge on touch/hover.
 */
export const FcMobileHeader: React.FC<FcMobileHeaderProps> = ({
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
      className={`md:hidden sticky top-0 z-30 w-full h-auto bg-[var(--fc-ui-surface)]/95 backdrop-blur-md border-b border-[var(--fc-ui-divider)] ${className}`}
    >
      <div className="px-4 py-3 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--fc-ui-text)] text-white flex items-center justify-center text-sm font-extrabold shrink-0 shadow-xs">
            {initial}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[16px] font-extrabold text-[var(--fc-ui-text)] truncate">
                {title}
              </span>
              {badgeSlot}
            </div>
            {subtitle ? (
              <div className="text-[12.5px] font-medium text-[var(--fc-ui-muted)] truncate">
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
            className="fc-mhdr-toggle min-h-[40px] min-w-[40px] rounded-xl border border-[var(--fc-study-control)] bg-[var(--fc-ui-surface)] text-[var(--fc-ui-text)] flex items-center justify-center hover:bg-[var(--fc-ui-workspace)] transition-colors"
          >
            <span className="fc-mhdr-bar" aria-hidden="true">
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
        className="fc-mhdr-drawer border-t border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)]"
      >
        <div className="fc-mhdr-drawer-inner">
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
                    className={`fc-mhdr-item w-full min-h-[46px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left border transition-colors ${
                      item.tone === 'danger'
                        ? 'bg-fc-error-bg/70 border-fc-error/30 text-[var(--fc-ui-error)] hover:bg-fc-error-bg'
                        : item.tone === 'accent'
                          ? 'bg-[var(--fc-study-selected)] border-transparent text-[var(--fc-ui-primary)]'
                          : 'bg-[var(--fc-ui-workspace)] border-[var(--fc-ui-divider)] text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-workspace)]/70'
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
                        <span className="px-2 py-0.5 rounded-full bg-white text-[12px] font-extrabold text-[var(--fc-ui-text)] tabular-nums border border-[var(--fc-ui-divider)]">
                          {item.badge}
                        </span>
                      ) : null}
                      <ArrowRight className="fc-mhdr-arrow w-4 h-4 opacity-70" />
                    </span>
                  </button>
                );
              })}
            </div>

            {footerSlot ? (
              <div className="pt-2 border-t border-[var(--fc-ui-divider)]">
                {footerSlot}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
};
