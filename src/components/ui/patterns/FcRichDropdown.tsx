import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';

export type FcPastelTone = 'violet' | 'sky' | 'amber' | 'mint';

export interface FcRichDropdownItem {
  id: string;
  label: string;
  description?: string;
  badge?: string | number;
  icon: React.ComponentType<{ className?: string }>;
  pastel?: FcPastelTone;
  tone?: 'default' | 'danger';
  active?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

interface FcRichDropdownProps {
  label: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  items: readonly FcRichDropdownItem[];
  footerSlot?: React.ReactNode;
  align?: 'left' | 'right' | 'auto';
  className?: string;
  triggerClassName?: string;
}

const PASTEL_STYLE: Record<
  FcPastelTone,
  { bg: string; fg: string }
> = {
  violet: { bg: 'var(--fc-study-selected)', fg: 'var(--fc-study-primary)' },
  sky: { bg: 'var(--fc-study-selected)', fg: 'var(--fc-study-pressed)' },
  amber: { bg: 'var(--fc-study-pending-bg)', fg: 'var(--fc-study-pending)' },
  mint: { bg: 'var(--fc-study-success-bg)', fg: 'var(--fc-study-success)' },
};

const PASTEL_CYCLE: FcPastelTone[] = ['violet', 'sky', 'amber', 'mint'];

/**
 * #413 FcRichDropdown — Portaled viewport-safe dropdown with spring chevron
 * rotation, hover intent (120ms open / 240ms close) + mobile click toggle, 12px
 * invisible bridge, keyboard arrow nav, sliding `.hl` highlight, and pastel tilt.
 */
export const FcRichDropdown: React.FC<FcRichDropdownProps> = ({
  label,
  icon: TriggerIcon,
  items,
  footerSlot,
  align = 'auto',
  className = '',
  triggerClassName = '',
}) => {
  const [open, setOpen] = useState(false);
  const [focusIdx, setFocusIdx] = useState<number>(-1);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxH: number;
    flipUp: boolean;
  }>({
    top: 64,
    left: 12,
    width: 320,
    maxH: 380,
    flipUp: false,
  });
  const [hlBox, setHlBox] = useState<{ y: number; h: number; visible: boolean }>({
    y: 0,
    h: 44,
    visible: false,
  });

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === 'undefined') return;

    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const panelW = Math.min(340, vw - 24);
    const estH = Math.min(440, Math.max(160, items.length * 56 + 32));

    const preferRight =
      align === 'right' ||
      (align === 'auto' && vw - rect.left < panelW + 12 && rect.right > panelW / 2);

    const rawLeft = preferRight ? rect.right - panelW : rect.left;
    const left = Math.max(12, Math.min(rawLeft, vw - panelW - 12));

    const spaceBelow = vh - rect.bottom - 16;
    const spaceAbove = rect.top - 16;
    const flipUp = spaceBelow < Math.min(240, estH) && spaceAbove > spaceBelow;

    const actualPanelH = panelRef.current?.offsetHeight ?? estH;
    const rawTop = flipUp ? rect.top - actualPanelH - 8 : rect.bottom + 8;
    const top = Math.max(12, Math.min(rawTop, vh - 120));
    const maxH = Math.max(180, flipUp ? spaceAbove - 12 : spaceBelow - 12);

    setCoords({
      top,
      left,
      width: panelW,
      maxH,
      flipUp,
    });
  }, [align, items.length]);

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const activeIdx = items.findIndex((it) => it.active && !it.disabled);
    setFocusIdx(activeIdx >= 0 ? activeIdx : items.findIndex((it) => !it.disabled));
  }, [open, items]);

  useEffect(() => {
    if (!open) return;
    const withinMenu = (target: EventTarget | null) => target instanceof Node &&
      (wrapRef.current?.contains(target) || panelRef.current?.contains(target));
    const onDown = (e: MouseEvent | FocusEvent) => {
      if (withinMenu(e.target)) return;
      clearTimers();
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (withinMenu(e.target)) e.preventDefault();
        clearTimers();
        setOpen(false);
        return;
      }
      // A hover-open dropdown must not consume Enter or arrows elsewhere on the page.
      if (!withinMenu(e.target)) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusIdx((prev) => {
          const total = items.length;
          if (total === 0) return -1;
          for (let step = 1; step <= total; step++) {
            const candidate = (prev + step + total) % total;
            if (!items[candidate]?.disabled) return candidate;
          }
          return prev;
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusIdx((prev) => {
          const total = items.length;
          if (total === 0) return -1;
          for (let step = 1; step <= total; step++) {
            const candidate = (prev - step + total) % total;
            if (!items[candidate]?.disabled) return candidate;
          }
          return prev;
        });
      } else if (
        e.key === 'Enter' &&
        focusIdx >= 0 &&
        items[focusIdx] &&
        !items[focusIdx].disabled
      ) {
        e.preventDefault();
        clearTimers();
        items[focusIdx].onSelect();
        setOpen(false);
      }
    };
    const onReflow = () => updatePosition();

    document.addEventListener('mousedown', onDown);
    document.addEventListener('focusin', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('focusin', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
    };
  }, [open, items, focusIdx, updatePosition, clearTimers]);

  const measureHighlight = useCallback(() => {
    const idx = focusIdx >= 0 ? focusIdx : items.findIndex((it) => it.active);
    const btn = idx >= 0 ? itemRefs.current.get(idx) : undefined;
    if (!btn) {
      setHlBox((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    if (btn.offsetHeight === 0 && btn.offsetWidth === 0) return;
    const y = btn.offsetTop;
    const h = btn.offsetHeight;
    setHlBox((prev) =>
      prev.visible && prev.y === y && prev.h === h ? prev : { y, h, visible: true }
    );
  }, [focusIdx, items]);

  useLayoutEffect(() => {
    if (open) measureHighlight();
  }, [open, measureHighlight, coords.top]);

  const handleMouseEnter = () => {
    if (typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches) {
      return;
    }
    clearTimers();
    openTimerRef.current = window.setTimeout(() => {
      updatePosition();
      setOpen(true);
    }, 120);
  };

  const handleMouseLeave = () => {
    if (typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches) {
      return;
    }
    clearTimers();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 240);
  };

  const portalMenu =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={panelRef}
            role="menu"
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              zIndex: 9999,
              transformOrigin: coords.flipUp ? 'bottom center' : 'top center',
            }}
            className="fc-rich-menu p-1.5"
          >
            <div
              ref={listRef}
              style={{ maxHeight: `${coords.maxH}px` }}
              className="relative overflow-y-auto clean-scroll"
            >
              <div
                aria-hidden="true"
                className="fc-rich-hl"
                style={
                  {
                    '--hy': `${hlBox.y}px`,
                    height: `${hlBox.h}px`,
                    opacity: hlBox.visible ? 1 : 0,
                  } as React.CSSProperties
                }
              />

              {items.map((item, idx) => {
                const Icon = item.icon;
                const toneKey = item.pastel ?? PASTEL_CYCLE[idx % PASTEL_CYCLE.length];
                const pStyle =
                  item.tone === 'danger'
                    ? { bg: 'var(--fc-study-error-bg)', fg: 'var(--fc-study-error)' }
                    : PASTEL_STYLE[toneKey];
                const isHighlighted = idx === focusIdx || Boolean(item.active);

                return (
                  <React.Fragment key={item.id}>
                    {item.dividerBefore ? (
                      <div className="my-1.5 mx-2 border-t border-[var(--fc-ui-divider)]" />
                    ) : null}
                    <button
                      ref={(el) => {
                        if (el) itemRefs.current.set(idx, el);
                        else itemRefs.current.delete(idx);
                      }}
                      type="button"
                      role="menuitem"
                      disabled={item.disabled}
                      data-active={isHighlighted ? 'true' : 'false'}
                      onMouseEnter={() => setFocusIdx(idx)}
                      onClick={() => {
                        if (item.disabled) return;
                        clearTimers();
                        item.onSelect();
                        setOpen(false);
                      }}
                      style={{
                        animationDelay: `${Math.min(60 + idx * 35, 320)}ms`,
                      }}
                      className={`fc-rich-item relative z-10 w-full flex items-center gap-3 px-2.5 py-2.5 rounded-[12px] text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                        item.tone === 'danger'
                          ? 'text-[var(--fc-ui-error)]'
                          : 'text-[var(--fc-ui-text)]'
                      }`}
                    >
                      <span
                        style={{ backgroundColor: pStyle.bg, color: pStyle.fg }}
                        className="fc-rich-icon w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      >
                        <Icon className="w-4 h-4" />
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[13.5px] leading-snug truncate ${
                              item.active ? 'font-bold text-[var(--fc-ui-primary)]' : 'font-semibold'
                            }`}
                          >
                            {item.label}
                          </span>
                          {item.badge !== undefined && item.badge !== null ? (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--fc-ui-workspace)] text-[12px] font-bold text-[var(--fc-ui-muted)] tabular-nums shrink-0">
                              {item.badge}
                            </span>
                          ) : null}
                        </span>
                        {item.description ? (
                          <span className="block text-[12px] text-[var(--fc-ui-muted)] leading-snug mt-0.5 truncate">
                            {item.description}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>

            {footerSlot ? (
              <div className="mt-1.5 pt-1.5 border-t border-[var(--fc-ui-divider)] px-1">
                {footerSlot}
              </div>
            ) : null}
          </div>,
          document.body
        )
      : null;

  return (
    <div
      ref={wrapRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`relative inline-flex items-center w-auto h-auto shrink-0 ${className}`}
    >
      <button
        ref={triggerRef}
        type="button"
        data-open={open ? 'true' : 'false'}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => {
          clearTimers();
          updatePosition();
          setOpen((v) => !v);
        }}
        className={`fc-rich-trigger inline-flex items-center gap-2 px-3.5 text-[13px] font-semibold text-[var(--fc-ui-text)] max-w-full ${triggerClassName}`}
      >
        {TriggerIcon ? (
          <TriggerIcon className="w-4 h-4 text-[var(--fc-ui-primary)] shrink-0" />
        ) : null}
        <span className="truncate">{label}</span>
        <ChevronDown className="fc-rich-chevron w-3.5 h-3.5 text-[var(--fc-ui-muted)] shrink-0" />
      </button>

      {portalMenu}
    </div>
  );
};
