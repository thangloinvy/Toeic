import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';

export interface FcAccountMenuItem {
  id: string;
  label: string;
  subtitle?: string;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: 'default' | 'danger' | 'accent';
  dividerBefore?: boolean;
  onClick: () => void;
}

interface FcAccountMenuProps {
  name: string;
  initials?: string;
  subtitle?: string;
  online?: boolean;
  items: readonly FcAccountMenuItem[];
  headerSlot?: React.ReactNode;
  compactTrigger?: boolean;
  theme?: 'light' | 'explore';
}

/**
 * #408 FcAccountMenu — Bouncy circular avatar with mint connection dot,
 * portaled fixed popover clamped safely within viewport edges (>= 12px margin)
 * so top rows are never clipped by sticky bars or backdrop-filter containers.
 */
export const FcAccountMenu: React.FC<FcAccountMenuProps> = ({
  name,
  initials,
  subtitle,
  online = true,
  items,
  headerSlot,
  compactTrigger = false,
  theme = 'light',
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxH: number;
    caretRight: number;
    flipUp: boolean;
  }>({
    top: 64,
    left: 12,
    width: 300,
    maxH: 420,
    caretRight: 20,
    flipUp: false,
  });

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn || typeof window === 'undefined') return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const panelW = Math.min(312, vw - 24);
    const left = Math.max(12, Math.min(rect.right - panelW, vw - panelW - 12));

    const estH = panelRef.current?.offsetHeight ?? Math.min(460, items.length * 50 + 130);
    const spaceBelow = vh - rect.bottom - 16;
    const spaceAbove = rect.top - 16;
    const flipUp = spaceBelow < Math.min(260, estH) && spaceAbove > spaceBelow;
    const rawTop = flipUp ? rect.top - estH - 10 : rect.bottom + 10;
    const top = Math.max(12, Math.min(rawTop, vh - 120));
    const maxH = Math.max(200, flipUp ? spaceAbove - 12 : spaceBelow - 12);

    const btnCenterX = rect.left + rect.width / 2;
    const caretRight = Math.max(16, Math.min(panelW - 24, left + panelW - btnCenterX - 6));

    setCoords({ top, left, width: panelW, maxH, caretRight, flipUp });
  }, [items.length]);

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (wrapRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onReflow = () => updatePosition();

    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
    };
  }, [open, updatePosition]);

  const badgeText =
    initials?.trim() ||
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') ||
    'U';

  const popoverNode =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={panelRef}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              zIndex: 9999,
              transformOrigin: coords.flipUp ? 'bottom right' : 'top right',
              boxShadow: '0 20px 44px -16px var(--fc-shadow-strong)',
            }}
            data-fc-theme={theme}
            className="fc-account-popover bg-[var(--fc-ui-surface)] border border-[var(--fc-ui-divider)] rounded-2xl p-2 text-sm"
          >
            {!coords.flipUp ? (
              <div
                aria-hidden="true"
                style={{ right: `${coords.caretRight}px` }}
                className="fc-account-caret absolute -top-1.5 w-3 h-3 rotate-45 bg-[var(--fc-ui-surface)] border-l border-t border-[var(--fc-ui-divider)]"
              />
            ) : null}

            <div className="px-3 py-2.5 border-b border-[var(--fc-ui-divider)]">
              <div className="text-[14.5px] font-extrabold text-[var(--fc-ui-text)] truncate">
                {name}
              </div>
              {subtitle ? (
                <div className="text-[12.5px] text-[var(--fc-ui-muted)] truncate mt-0.5">
                  {subtitle}
                </div>
              ) : null}
            </div>

            {headerSlot ? (
              <div className="p-2.5 border-b border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/60 rounded-xl my-1.5">
                {headerSlot}
              </div>
            ) : null}

            <div
              style={{ maxHeight: `${Math.max(160, coords.maxH - 110)}px` }}
              className="py-1 space-y-0.5 overflow-y-auto clean-scroll"
            >
              {items.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <React.Fragment key={item.id}>
                    {item.dividerBefore ? (
                      <div className="my-1.5 border-t border-[var(--fc-ui-divider)]" />
                    ) : null}
                    <button
                      type="button"
                      style={{ '--i': idx } as React.CSSProperties}
                      onClick={() => {
                        setOpen(false);
                        item.onClick();
                      }}
                      className={`fc-account-item w-full min-h-11 px-3 py-2 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
                        item.tone === 'danger'
                          ? 'text-[var(--fc-ui-error)] hover:bg-fc-error-bg font-bold'
                          : item.tone === 'accent'
                            ? 'text-[var(--fc-ui-primary)] hover:bg-[var(--fc-study-selected)] font-bold'
                            : 'text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] font-semibold'
                      }`}
                    >
                      {Icon ? <Icon className="w-4 h-4 shrink-0" /> : null}
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] truncate">{item.label}</span>
                        {item.subtitle ? (
                          <span className="block text-[12px] text-[var(--fc-ui-muted)] truncate">
                            {item.subtitle}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div
      ref={wrapRef}
      className="relative inline-flex items-center w-auto h-auto shrink-0"
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          updatePosition();
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        className="fc-avatar-btn min-h-11 min-w-11 inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full bg-[var(--fc-ui-surface)] border border-[var(--fc-ui-divider)] shadow-xs hover:border-[var(--fc-study-control)]"
      >
        <span className="relative w-7 h-7 rounded-full bg-[var(--fc-ui-text)] text-white text-xs font-extrabold flex items-center justify-center shrink-0">
          {badgeText}
          {online ? (
            <span
              style={{ backgroundColor: 'var(--fc-study-success)' }}
              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white"
              title="Đang hoạt động"
            />
          ) : null}
        </span>

        {!compactTrigger ? (
          <span className="hidden sm:block text-left max-w-[135px]">
            <span className="block text-[12.5px] font-bold text-[var(--fc-ui-text)] truncate leading-tight">
              {name}
            </span>
            {subtitle ? (
              <span className="block text-[11px] text-[var(--fc-ui-muted)] truncate leading-tight">
                {subtitle}
              </span>
            ) : null}
          </span>
        ) : null}
        <ChevronDown className="w-3.5 h-3.5 text-[var(--fc-ui-muted)] shrink-0" />
      </button>

      {popoverNode}
    </div>
  );
};
