import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface FcRailItem<T extends string = string> {
  id: T;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  badgeTone?: 'mint' | 'danger' | 'warn';
  tooltip?: string;
}

export interface FcRailGroup<T extends string = string> {
  title: string;
  items: FcRailItem<T>[];
}

interface FcExpandingRailProps<T extends string = string> {
  groups: readonly FcRailGroup<T>[];
  activeId: T;
  onSelect: (id: T) => void;
  collapsed: boolean;
  headerSlot?: React.ReactNode;
  footerSlot?: React.ReactNode;
  className?: string;
}

export function FcExpandingRail<T extends string = string>({
  groups,
  activeId,
  onSelect,
  collapsed,
  headerSlot,
  footerSlot,
  className = '',
}: FcExpandingRailProps<T>) {
  const navContainerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Map<T, HTMLButtonElement>>(new Map());
  const [hlY, setHlY] = useState<number>(0);
  const [hlReady, setHlReady] = useState(false);

  const measureHighlight = useCallback(() => {
    const container = navContainerRef.current;
    const btn = itemRefs.current.get(activeId);
    if (!container || !btn) return;
    const cRect = container.getBoundingClientRect();
    const bRect = btn.getBoundingClientRect();
    if (bRect.height === 0 && bRect.width === 0) return;
    const y = bRect.top - cRect.top + container.scrollTop;
    setHlY((prev) => (Math.abs(prev - y) < 0.5 ? prev : y));
    setHlReady((prev) => (prev ? prev : true));
  }, [activeId]);

  useLayoutEffect(() => {
    measureHighlight();
  }, [measureHighlight, collapsed, groups]);

  useEffect(() => {
    const container = navContainerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureHighlight());
    ro.observe(container);
    return () => ro.disconnect();
  }, [measureHighlight]);

  let staggerCounter = 0;

  return (
    <aside
      style={{ width: collapsed ? '76px' : '260px' }}
      className={`fc-rail hidden lg:flex shrink-0 flex-col sticky top-0 h-[100dvh] select-none border-r border-white/10 overflow-visible z-30 ${className}`}
    >
      {headerSlot}

      <nav
        ref={navContainerRef}
        aria-label="Điều hướng Cổng Giáo viên"
        className="relative flex-1 overflow-y-auto px-2.5 py-4 space-y-5 clean-scroll"
      >
        {/* Sliding highlight bar */}
        <div
          aria-hidden="true"
          className="fc-rail-hl"
          style={
            {
              '--y': `${hlY}px`,
              opacity: hlReady ? 1 : 0,
            } as React.CSSProperties
          }
        />

        {groups.map((grp) => (
          <div key={grp.title} className="space-y-1">
            {!collapsed ? (
              <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-[var(--fc-explore-muted)]">
                {grp.title}
              </div>
            ) : (
              <div className="mx-3 my-2 border-t border-white/10" />
            )}

            <div className="space-y-1">
              {grp.items.map((item) => {
                const active = item.id === activeId;
                const Icon = item.icon;
                const idxDelay = staggerCounter++;
                const count = item.badge ?? 0;

                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      if (el) itemRefs.current.set(item.id, el);
                      else itemRefs.current.delete(item.id);
                    }}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onSelect(item.id)}
                    title={item.tooltip || (collapsed ? item.label : undefined)}
                    className={`relative z-10 group w-full h-[46px] flex items-center rounded-[var(--fc-radius-button)] text-sm font-semibold transition-colors ${
                      collapsed ? 'justify-center px-0' : 'gap-3 px-3.5'
                    } ${
                      active
                        ? 'text-white'
                        : 'text-white/70 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon
                      className={`w-[18px] h-[18px] shrink-0 transition-transform duration-200 ${
                        active ? 'text-white scale-105' : 'text-white/70 group-hover:text-white'
                      }`}
                    />

                    {!collapsed ? (
                      <span
                        className="truncate transition-opacity duration-300"
                        style={{ transitionDelay: `${Math.min(idxDelay * 18, 120)}ms` }}
                      >
                        {item.label}
                      </span>
                    ) : null}

                    {count > 0 ? (
                      collapsed ? (
                        <span
                          className={`absolute top-1.5 right-2.5 w-2 h-2 rounded-full ${
                            item.badgeTone === 'mint'
                              ? 'bg-fc-success'
                              : item.badgeTone === 'warn'
                                ? 'bg-fc-pending'
                                : 'bg-fc-error'
                          }`}
                        />
                      ) : (
                        <span
                          className={`ml-auto px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${
                            item.badgeTone === 'mint'
                              ? 'bg-fc-success/25 text-fc-success-bg'
                              : item.badgeTone === 'warn'
                                ? 'bg-fc-pending/25 text-fc-pending-bg'
                                : 'bg-fc-error text-white'
                          }`}
                        >
                          {count}
                        </span>
                      )
                    ) : null}

                    {collapsed ? (
                      <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full ml-3 px-3 py-1.5 rounded-xl bg-[var(--fc-ui-text)] text-white text-xs font-bold whitespace-nowrap shadow-lg border border-white/15 z-50">
                        {item.tooltip ? item.tooltip : `${item.label}${count > 0 ? ` (${count})` : ''}`}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {footerSlot}
    </aside>
  );
}
