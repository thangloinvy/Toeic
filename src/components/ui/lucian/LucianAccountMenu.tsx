import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export interface LucianAccountMenuItem {
  id: string;
  label: string;
  subtitle?: string;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: 'default' | 'danger' | 'accent';
  dividerBefore?: boolean;
  onClick: () => void;
}

interface LucianAccountMenuProps {
  name: string;
  initials?: string;
  subtitle?: string;
  online?: boolean;
  items: readonly LucianAccountMenuItem[];
  headerSlot?: React.ReactNode;
  compactTrigger?: boolean;
}

/**
 * #408 LucianAccountMenu — Bouncy circular avatar with mint connection dot,
 * right-aligned popover opening from transform-origin (90% -35px) with diamond caret
 * and staggered item transitions.
 */
export const LucianAccountMenu: React.FC<LucianAccountMenuProps> = ({
  name,
  initials,
  subtitle,
  online = true,
  items,
  headerSlot,
  compactTrigger = false,
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const badgeText =
    initials?.trim() ||
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') ||
    'U';

  return (
    <div ref={wrapRef} className="relative z-40">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="lucian-avatar-btn min-h-[42px] inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full bg-[var(--ux-surface)] border border-[var(--ux-line)] shadow-xs hover:border-[var(--ux-line-2)]"
      >
        <span className="relative w-8 h-8 rounded-full bg-[var(--ux-ink)] text-white text-xs font-extrabold flex items-center justify-center shrink-0">
          {badgeText}
          {online ? (
            <span
              style={{ backgroundColor: 'var(--ux-mint)' }}
              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white"
              title="Đang hoạt động"
            />
          ) : null}
        </span>

        {!compactTrigger ? (
          <span className="hidden sm:block text-left max-w-[135px]">
            <span className="block text-xs font-bold text-[var(--ux-ink)] truncate leading-tight">
              {name}
            </span>
            {subtitle ? (
              <span className="block text-[10px] text-[var(--ux-ink-2)] truncate leading-tight">
                {subtitle}
              </span>
            ) : null}
          </span>
        ) : null}
        <ChevronDown className="w-3.5 h-3.5 text-[var(--ux-ink-2)] shrink-0" />
      </button>

      {open ? (
        <div
          className="lucian-account-popover absolute right-0 top-full mt-3 w-72 sm:w-80 bg-[var(--ux-surface)] border border-[var(--ux-line)] rounded-2xl shadow-xl p-2 text-sm"
          style={{ boxShadow: '0 20px 44px -16px var(--ux-shadow-strong)' }}
        >
          {/* Top diamond caret */}
          <div
            aria-hidden="true"
            className="absolute -top-1.5 right-6 w-3 h-3 rotate-45 bg-[var(--ux-surface)] border-l border-t border-[var(--ux-line)]"
          />

          <div className="px-3 py-2.5 border-b border-[var(--ux-line)]">
            <div className="text-sm font-extrabold text-[var(--ux-ink)] truncate">
              {name}
            </div>
            {subtitle ? (
              <div className="text-xs text-[var(--ux-ink-2)] truncate mt-0.5">
                {subtitle}
              </div>
            ) : null}
          </div>

          {headerSlot ? (
            <div className="p-2.5 border-b border-[var(--ux-line)] bg-[var(--ux-surface-2)]/60 rounded-xl my-1.5">
              {headerSlot}
            </div>
          ) : null}

          <div className="py-1 space-y-0.5">
            {items.map((item, idx) => {
              const Icon = item.icon;
              return (
                <React.Fragment key={item.id}>
                  {item.dividerBefore ? (
                    <div className="my-1.5 border-t border-[var(--ux-line)]" />
                  ) : null}
                  <button
                    type="button"
                    style={{ '--i': idx } as React.CSSProperties}
                    onClick={() => {
                      setOpen(false);
                      item.onClick();
                    }}
                    className={`lucian-account-item w-full min-h-[42px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
                      item.tone === 'danger'
                        ? 'text-[var(--ux-danger)] hover:bg-rose-50 font-bold'
                        : item.tone === 'accent'
                          ? 'text-[var(--ux-accent)] hover:bg-[var(--ux-accent-soft)] font-bold'
                          : 'text-[var(--ux-ink)] hover:bg-[var(--ux-surface-2)] font-semibold'
                    }`}
                  >
                    {Icon ? <Icon className="w-4 h-4 shrink-0" /> : null}
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm truncate">{item.label}</span>
                      {item.subtitle ? (
                        <span className="block text-xs text-[var(--ux-ink-2)] truncate">
                          {item.subtitle}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
};
