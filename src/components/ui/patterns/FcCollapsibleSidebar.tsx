import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import type { FcRailGroup } from './FcExpandingRail';

interface FcCollapsibleSidebarProps<T extends string = string> {
  groups: readonly FcRailGroup<T>[];
  activeId: T;
  onSelect: (id: T) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  headerSlot?: React.ReactNode;
  footerSlot?: React.ReactNode;
  className?: string;
}

/**
 * #417 FcCollapsibleSidebar — Light Warm Paper collapsible navigation sidebar
 * (256px <-> 68px, cubic-bezier(.3,1.3,.45,1)), border-straddling 26px collapse toggle,
 * sliding `.pl` pill indicator, and badge morphing to icon corner on collapse.
 */
export function FcCollapsibleSidebar<T extends string = string>({
  groups,
  activeId,
  onSelect,
  collapsed,
  onToggleCollapse,
  headerSlot,
  footerSlot,
  className = '',
}: FcCollapsibleSidebarProps<T>) {
  const navRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Map<T, HTMLButtonElement>>(new Map());
  const [pillY, setPillY] = useState(0);
  const [pillReady, setPillReady] = useState(false);

  const measurePill = useCallback(() => {
    const container = navRef.current;
    const btn = btnRefs.current.get(activeId);
    if (!container || !btn) return;
    const cRect = container.getBoundingClientRect();
    const bRect = btn.getBoundingClientRect();
    if (bRect.height === 0 && bRect.width === 0) return;
    const nextY = bRect.top - cRect.top + container.scrollTop;
    setPillY((prev) => (Math.abs(prev - nextY) < 0.5 ? prev : nextY));
    setPillReady((prev) => (prev ? prev : true));
  }, [activeId]);

  useLayoutEffect(() => {
    measurePill();
  }, [measurePill, collapsed, groups]);

  useEffect(() => {
    const container = navRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measurePill());
    ro.observe(container);
    return () => ro.disconnect();
  }, [measurePill]);

  return (
    <aside
      style={{ width: collapsed ? '68px' : '256px' }}
      className={`fc-light-sidebar hidden lg:flex shrink-0 flex-col sticky top-0 h-[100dvh] select-none overflow-visible z-30 ${className}`}
    >
      {/* Border-straddling 26px round collapse toggle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        title={collapsed ? 'Mở rộng Sidebar (⌘B / Ctrl+B)' : 'Thu gọn Sidebar (⌘B / Ctrl+B)'}
        aria-label={collapsed ? 'Mở rộng Sidebar' : 'Thu gọn Sidebar'}
        className="fc-light-sidebar-toggle flex items-center justify-center text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-primary)]"
      >
        <ChevronLeft
          className={`w-3.5 h-3.5 transition-transform duration-300 ${
            collapsed ? 'rotate-180' : ''
          }`}
        />
      </button>

      {headerSlot}

      <nav
        ref={navRef}
        aria-label="Điều hướng Cổng Giáo viên"
        className="relative flex-1 overflow-y-auto px-2.5 py-4 space-y-5 clean-scroll"
      >
        {/* Sliding active pill */}
        <div
          aria-hidden="true"
          className="fc-light-pl"
          style={
            {
              '--y': `${pillY}px`,
              opacity: pillReady ? 1 : 0,
            } as React.CSSProperties
          }
        />

        {groups.map((grp) => (
          <div key={grp.title} className="space-y-1">
            {!collapsed ? (
              <div className="px-3 pb-1 text-[11.5px] font-bold uppercase tracking-wider text-[var(--fc-study-control)] truncate">
                {grp.title}
              </div>
            ) : (
              <div className="mx-2.5 my-2 border-t border-[var(--fc-ui-divider)]" />
            )}

            <div className="space-y-1">
              {grp.items.map((item) => {
                const active = item.id === activeId;
                const Icon = item.icon;
                const count = item.badge ?? 0;

                const badgeToneClass =
                  item.badgeTone === 'mint'
                    ? 'bg-fc-success-bg text-fc-success-ink border-fc-success/30'
                    : item.badgeTone === 'warn'
                      ? 'bg-fc-pending-bg text-fc-pending border-fc-pending/30'
                      : 'bg-fc-error text-white border-fc-error';

                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      if (el) btnRefs.current.set(item.id, el);
                      else btnRefs.current.delete(item.id);
                    }}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onSelect(item.id)}
                    title={item.tooltip || (collapsed ? item.label : undefined)}
                    className={`relative z-10 group w-full h-[44px] flex items-center rounded-[13px] text-[13.5px] transition-colors ${
                      collapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
                    } ${
                      active
                        ? 'text-[var(--fc-ui-primary)] font-bold'
                        : 'text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]/70 font-semibold'
                    }`}
                  >
                    <Icon
                      className={`w-[18px] h-[18px] shrink-0 transition-transform duration-200 ${
                        active
                          ? 'text-[var(--fc-ui-primary)] scale-105'
                          : 'text-[var(--fc-ui-muted)] group-hover:text-[var(--fc-ui-text)]'
                      }`}
                    />

                    {!collapsed ? (
                      <span className="truncate">{item.label}</span>
                    ) : null}

                    {count > 0 ? (
                      collapsed ? (
                        <span
                          key={`c-${item.id}-${count}`}
                          className={`fc-light-bd-pop absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-extrabold border flex items-center justify-center tabular-nums ${badgeToneClass}`}
                        >
                          {count > 99 ? '99+' : count}
                        </span>
                      ) : (
                        <span
                          key={`e-${item.id}-${count}`}
                          className={`fc-light-bd-pop ml-auto px-2 py-0.5 rounded-full text-[12px] font-extrabold border tabular-nums ${badgeToneClass}`}
                        >
                          {count}
                        </span>
                      )
                    ) : null}

                    {collapsed ? (
                      <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full ml-3 px-3 py-1.5 rounded-xl bg-[var(--fc-ui-text)] text-white text-[12.5px] font-bold whitespace-nowrap shadow-lg z-50">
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
