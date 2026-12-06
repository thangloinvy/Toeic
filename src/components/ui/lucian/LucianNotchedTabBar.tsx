import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface LucianNotchedTabItem<T extends string = string> {
  id: T;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface LucianNotchedTabBarProps<T extends string = string> {
  items: readonly LucianNotchedTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
}

/**
 * #041 LucianNotchedTabBar — Dedicated mobile (< 768px) bottom navigation bar
 * with CSS radial-gradient dynamic cutout + requestAnimationFrame spring orb physics.
 */
export function LucianNotchedTabBar<T extends string = string>({
  items,
  value,
  onChange,
}: LucianNotchedTabBarProps<T>) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Map<T, HTMLButtonElement>>(new Map());
  const posRef = useRef<{ x: number; v: number; target: number; initialized: boolean }>({
    x: 0,
    v: 0,
    target: 0,
    initialized: false,
  });
  const rafRef = useRef<number | null>(null);
  const [orbX, setOrbX] = useState<number>(0);

  const runSpringLoop = useCallback(() => {
    const state = posRef.current;
    const a = (state.target - state.x) * 0.16 - state.v * 0.42;
    state.v += a;
    state.x += state.v;
    setOrbX(state.x);

    if (Math.abs(state.target - state.x) > 0.25 || Math.abs(state.v) > 0.15) {
      rafRef.current = window.requestAnimationFrame(runSpringLoop);
    } else {
      state.x = state.target;
      state.v = 0;
      setOrbX(state.target);
      rafRef.current = null;
    }
  }, []);

  const syncTarget = useCallback(
    (immediate = false) => {
      const btn = btnRefs.current.get(value);
      if (!btn || items.length === 0) return;
      if (btn.offsetWidth === 0 && btn.offsetHeight === 0) return;
      const center = btn.offsetLeft + btn.offsetWidth / 2;
      posRef.current.target = center;
      if (immediate || !posRef.current.initialized) {
        posRef.current.x = center;
        posRef.current.v = 0;
        posRef.current.initialized = true;
        setOrbX((prev) => (Math.abs(prev - center) < 0.1 ? prev : center));
        return;
      }
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(runSpringLoop);
      }
    },
    [value, items.length, runSpringLoop]
  );

  useLayoutEffect(() => {
    syncTarget(false);
  }, [syncTarget, items]);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => syncTarget(true));
    ro.observe(bar);
    return () => {
      ro.disconnect();
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [syncTarget]);

  return (
    <div className="md:hidden fixed bottom-0 inset-x-0 z-40 pointer-events-none">
      <div className="relative pointer-events-auto">
        {/* Floating gradient spring orb */}
        <div
          aria-hidden="true"
          className="lucian-notched-orb z-20"
          style={{ '--x': `${orbX}px` } as React.CSSProperties}
        />

        {/* Notched bar with radial mask */}
        <nav
          ref={barRef}
          aria-label="Điều hướng di động"
          className="lucian-notched-bar relative z-10 grid items-center px-1"
          style={
            {
              '--x': `${orbX}px`,
              gridTemplateColumns: `repeat(${Math.max(1, items.length)}, minmax(0, 1fr))`,
            } as React.CSSProperties
          }
        >
          {items.map((item) => {
            const active = item.id === value;
            const Icon = item.icon;
            const badgeCount = item.badge ?? 0;

            return (
              <button
                key={item.id}
                ref={(el) => {
                  if (el) btnRefs.current.set(item.id, el);
                  else btnRefs.current.delete(item.id);
                }}
                type="button"
                onClick={() => onChange(item.id)}
                className="relative h-full flex flex-col items-center justify-end pb-3 pt-2 focus:outline-none"
              >
                <span
                  className="relative z-30 inline-flex items-center justify-center transition-transform duration-300"
                  style={{
                    transform: active ? 'translateY(-36px)' : 'translateY(0)',
                    transitionTimingFunction: 'var(--ux-spring)',
                    color: active ? '#FFFFFF' : 'var(--ux-ink-2)',
                  }}
                >
                  <Icon className="w-5 h-5" />
                  {badgeCount > 0 ? (
                    <span
                      style={{ backgroundColor: '#FF5A6E' }}
                      className="absolute -top-2 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-extrabold text-white flex items-center justify-center shadow-xs tabular-nums"
                    >
                      {badgeCount > 99 ? '99+' : badgeCount}
                    </span>
                  ) : null}
                </span>

                <span
                  className={`text-[11px] font-bold leading-tight text-center px-0.5 truncate max-w-full transition-colors ${
                    active ? 'text-[var(--ux-accent)]' : 'text-[var(--ux-ink-2)]'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
