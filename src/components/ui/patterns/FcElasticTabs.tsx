import { navigateButtonRow } from './horizontalNavigation';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface FcElasticTabItem<T extends string = string> {
  id: T;
  label: string;
  badge?: number | string | null;
  icon?: React.ComponentType<{ className?: string }>;
}

interface FcElasticTabsProps<T extends string = string> {
  items: readonly FcElasticTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  size?: 'sm' | 'md';
  mobileGrid?: boolean;
  className?: string;
}

export function FcElasticTabs<T extends string = string>({
  items,
  value,
  onChange,
  size = 'md',
  mobileGrid = false,
  className = '',
}: FcElasticTabsProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Map<T, HTMLButtonElement>>(new Map());
  const prevIdxRef = useRef<number>(
    Math.max(0, items.findIndex((item) => item.id === value))
  );

  const [thumb, setThumb] = useState<{
    left: number;
    width: number;
    tl: string;
    tw: string;
  }>({ left: 4, width: 0, tl: '0.45s', tw: '0.45s' });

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
      const width = btn.offsetWidth;
      const tl = movingRight ? '0.52s' : movingLeft ? '0.36s' : '0.42s';
      const tw = movingRight || movingLeft ? '0.44s' : '0.38s';

      setThumb((prev) =>
        prev.left === left && prev.width === width && prev.tl === tl && prev.tw === tw
          ? prev
          : { left, width, tl, tw }
      );

      if (animateDirection && track.scrollWidth > track.clientWidth + 1) {
        const start = btn.offsetLeft - 8;
        const end = btn.offsetLeft + btn.offsetWidth + 8;
        if (start < track.scrollLeft) {
          track.scrollTo({ left: Math.max(0, start), behavior: 'smooth' });
        } else if (end > track.scrollLeft + track.clientWidth) {
          track.scrollTo({ left: end - track.clientWidth, behavior: 'smooth' });
        }
      }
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

  const desktopTrack = (
    <div
      ref={trackRef}
      role="tablist" onKeyDown={navigateButtonRow}
      className={`fc-elastic-track flex-nowrap overflow-x-auto no-scrollbar max-w-full ${className}`}
    >
      <span
        aria-hidden="true"
        className="fc-elastic-thumb"
        style={
          {
            '--l': `${thumb.left}px`,
            '--w': `${thumb.width}px`,
            '--tl': thumb.tl,
            '--tw': thumb.tw,
            opacity: thumb.width > 0 ? 1 : 0,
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
            aria-selected={active} tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.id)}
            className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-[10px] font-bold whitespace-nowrap transition-colors duration-200 ${btnHeightClass} ${
              active
                ? 'text-[var(--fc-ui-text)]'
                : 'text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]'
            }`}
          >
            {Icon ? <Icon className="w-4 h-4 shrink-0" /> : null}
            <span>{item.label}</span>
            {hasBadge ? (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${
                  active
                    ? 'bg-[var(--fc-ui-primary)] text-white'
                    : 'bg-[var(--fc-study-workspace)] text-[var(--fc-ui-muted)]'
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

  if (!mobileGrid) {
    return desktopTrack;
  }

  return (
    <>
      <div
        role="tablist" onKeyDown={navigateButtonRow}
        className={`grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] w-full md:hidden ${className}`}
      >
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
              type="button"
              role="tab"
              aria-selected={active} tabIndex={active ? 0 : -1}
              onClick={() => onChange(item.id)}
              className={`min-h-[44px] px-2.5 py-2 rounded-[11px] inline-flex items-center justify-start gap-2 text-[13px] font-bold transition-all min-w-0 ${
                active
                  ? 'bg-[var(--fc-ui-surface)] text-[var(--fc-ui-text)] shadow-[0_3px_10px_-4px_var(--fc-shadow),0_0_0_1px_var(--fc-ui-divider)]'
                  : 'text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]'
              }`}
            >
              {Icon ? (
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-[var(--fc-ui-primary)]' : ''}`}
                />
              ) : null}
              <span className="truncate">{item.label}</span>
              {hasBadge ? (
                <span
                  className={`ml-auto shrink-0 min-w-[20px] h-5 px-1.5 inline-flex items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums ${
                    active
                      ? 'bg-[var(--fc-ui-primary)] text-white'
                      : 'bg-[var(--fc-study-workspace)] text-[var(--fc-ui-muted)]'
                  }`}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="hidden md:block max-w-full">{desktopTrack}</div>
    </>
  );
}
