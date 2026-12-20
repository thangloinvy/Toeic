import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface LucianPillTabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  badge?: number | string | null;
}

interface LucianSlidingPillTabsProps<T extends string = string> {
  items: readonly LucianPillTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function LucianSlidingPillTabs<T extends string = string>({
  items,
  value,
  onChange,
  size = 'md',
  className = '',
}: LucianSlidingPillTabsProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Map<T, HTMLButtonElement>>(new Map());
  const [thumbStyle, setThumbStyle] = useState<{ x: number; w: number }>({
    x: 0,
    w: 0,
  });

  const itemsSignature = items
    .map((it) => `${it.id}::${it.label}::${it.badge ?? ''}`)
    .join('||');

  const measure = useCallback(() => {
    const track = trackRef.current;
    const activeBtn = btnRefs.current.get(value);
    if (!track || !activeBtn || items.length === 0) return;
    if (activeBtn.offsetWidth === 0 && activeBtn.offsetHeight === 0) return;
    const nextX = activeBtn.offsetLeft;
    const nextW = activeBtn.offsetWidth;
    setThumbStyle((prev) =>
      prev.x === nextX && prev.w === nextW ? prev : { x: nextX, w: nextW }
    );
  }, [value, items.length]);

  useLayoutEffect(() => {
    measure();
  }, [measure, itemsSignature]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(track);
    for (const el of btnRefs.current.values()) {
      ro.observe(el);
    }
    return () => ro.disconnect();
  }, [measure, itemsSignature]);

  return (
    <div
      ref={trackRef}
      role="tablist"
      className={`lucian-pill-track ${size === 'sm' ? 'flex-nowrap w-max max-w-none' : 'flex-wrap sm:flex-nowrap'} ${className}`}
    >
      <span
        aria-hidden="true"
        className="lucian-pill-thumb"
        style={
          {
            '--x': `${thumbStyle.x}px`,
            '--w': `${thumbStyle.w}px`,
            opacity: thumbStyle.w > 0 ? 1 : 0,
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
            className={`relative z-10 inline-flex items-center gap-1.5 rounded-full font-bold whitespace-nowrap transition-colors duration-300 ${
              size === 'sm'
                ? 'min-h-[36px] px-2.5 sm:px-3.5 py-1.5 text-[12px] sm:text-[13.5px]'
                : 'min-h-[44px] gap-2 px-4 py-2 text-sm sm:text-base'
            } ${
              active
                ? 'text-[var(--ux-accent-ink)]'
                : 'text-[var(--ux-ink-2)] hover:text-[var(--ux-ink)]'
            }`}
          >
            {Icon ? <Icon className="w-4 h-4 shrink-0" /> : null}
            <span>{item.label}</span>
            {hasBadge ? (
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-extrabold tabular-nums ${
                  active
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--ux-accent-soft)] text-[var(--ux-accent)]'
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
