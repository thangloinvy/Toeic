import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface LucianElasticTabItem<T extends string = string> {
  id: T;
  label: string;
  badge?: number | string | null;
  icon?: React.ComponentType<{ className?: string }>;
}

interface LucianElasticTabsProps<T extends string = string> {
  items: readonly LucianElasticTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function LucianElasticTabs<T extends string = string>({
  items,
  value,
  onChange,
  size = 'md',
  className = '',
}: LucianElasticTabsProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Map<T, HTMLButtonElement>>(new Map());
  const prevIdxRef = useRef<number>(
    Math.max(0, items.findIndex((item) => item.id === value))
  );

  const [thumb, setThumb] = useState<{
    left: number;
    right: number;
    tl: string;
    tr: string;
  }>({ left: 4, right: 4, tl: '0.5s', tr: '0.5s' });

  const measure = useCallback(
    (animateDirection: boolean) => {
      const track = trackRef.current;
      const btn = btnRefs.current.get(value);
      if (!track || !btn || items.length === 0) return;
      if (btn.offsetWidth === 0 && btn.offsetHeight === 0) return;

      const curIdx = items.findIndex((i) => i.id === value);
      const prevIdx = prevIdxRef.current;
      const movingRight = curIdx > prevIdx;
      const movingLeft = curIdx < prevIdx;
      if (animateDirection && curIdx >= 0) {
        prevIdxRef.current = curIdx;
      }

      const left = btn.offsetLeft;
      const right = Math.max(4, track.clientWidth - (btn.offsetLeft + btn.offsetWidth));
      const tl = movingRight ? '0.62s' : movingLeft ? '0.38s' : '0.45s';
      const tr = movingRight ? '0.38s' : movingLeft ? '0.62s' : '0.45s';

      setThumb((prev) =>
        prev.left === left && prev.right === right && prev.tl === tl && prev.tr === tr
          ? prev
          : { left, right, tl, tr }
      );
    },
    [items, value]
  );

  useLayoutEffect(() => {
    measure(true);
  }, [measure]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure(false));
    ro.observe(track);
    for (const el of btnRefs.current.values()) {
      ro.observe(el);
    }
    return () => ro.disconnect();
  }, [measure, items]);

  const btnHeightClass =
    size === 'sm' ? 'min-h-[34px] px-2.5 py-1 text-xs' : 'min-h-[44px] px-3.5 py-2 text-sm sm:text-base';

  return (
    <div
      ref={trackRef}
      role="tablist"
      className={`lucian-elastic-track flex-wrap sm:flex-nowrap ${className}`}
    >
      <span
        aria-hidden="true"
        className="lucian-elastic-thumb"
        style={
          {
            '--l': `${thumb.left}px`,
            '--r': `${thumb.right}px`,
            '--tl': thumb.tl,
            '--tr': thumb.tr,
            opacity: thumb.left >= 0 ? 1 : 0,
          } as React.CSSProperties
        }
      />

      {items.map((item) => {
        const active = item.id === value;
        const Icon = item.icon;
        const hasBadge =
          item.badge !== undefined &&
          item.badge !== null &&
          item.badge !== 0 &&
          item.badge !== '';

        return (
          <button
            key={item.id}
            ref={(el) => {
              if (el) btnRefs.current.set(item.id, el);
              else btnRefs.current.delete(item.id);
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-[10px] font-bold whitespace-nowrap transition-colors duration-200 ${btnHeightClass} ${
              active
                ? 'text-[var(--ux-ink)]'
                : 'text-[var(--ux-ink-2)] hover:text-[var(--ux-ink)]'
            }`}
          >
            {Icon ? <Icon className="w-4 h-4 shrink-0" /> : null}
            <span>{item.label}</span>
            {hasBadge ? (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${
                  active
                    ? 'bg-[var(--ux-accent)] text-white'
                    : 'bg-[var(--ux-surface-3)] text-[var(--ux-ink-2)]'
                }`}
              >
                {item.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
