import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface FcPaginationProps {
  currentPage: number; // 1-indexed
  totalPages: number;
  onPageChange: (page: number) => void;
  className?: string;
}

type PaginationSlot =
  | { type: 'page'; page: number }
  | { type: 'ellipsis'; key: string };

/**
 * Builds up to 7 smart slots: [1, …, c-1, c, c+1, …, TOTAL]
 */
function buildPaginationSlots(current: number, total: number): PaginationSlot[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => ({
      type: 'page',
      page: i + 1,
    }));
  }

  const c = Math.max(1, Math.min(total, current));
  if (c <= 3) {
    return [
      { type: 'page', page: 1 },
      { type: 'page', page: 2 },
      { type: 'page', page: 3 },
      { type: 'page', page: 4 },
      { type: 'ellipsis', key: 'e-end' },
      { type: 'page', page: total },
    ];
  }

  if (c >= total - 2) {
    return [
      { type: 'page', page: 1 },
      { type: 'ellipsis', key: 'e-start' },
      { type: 'page', page: total - 3 },
      { type: 'page', page: total - 2 },
      { type: 'page', page: total - 1 },
      { type: 'page', page: total },
    ];
  }

  return [
    { type: 'page', page: 1 },
    { type: 'ellipsis', key: 'e-start' },
    { type: 'page', page: c - 1 },
    { type: 'page', page: c },
    { type: 'page', page: c + 1 },
    { type: 'ellipsis', key: 'e-end' },
    { type: 'page', page: total },
  ];
}

/**
 * #449 FcPagination — Smart 7-slot pagination with sliding dark pill
 * squash animation and vertical digit odometer roll.
 */
export const FcPagination: React.FC<FcPaginationProps> = ({
  currentPage,
  totalPages,
  onPageChange,
  className = '',
}) => {
  const safeTotal = Math.max(1, totalPages);
  const safeCurrent = Math.max(1, Math.min(safeTotal, currentPage));
  const prevPageRef = useRef(safeCurrent);
  const [rollDir, setRollDir] = useState<'up' | 'down'>('up');
  const [animating, setAnimating] = useState(false);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const [pillPos, setPillPos] = useState<{ x: number; w: number }>({
    x: 0,
    w: 36,
  });

  const slots = useMemo(
    () => buildPaginationSlots(safeCurrent, safeTotal),
    [safeCurrent, safeTotal]
  );

  const measurePill = useCallback(() => {
    const btn = pageRefs.current.get(safeCurrent);
    if (!btn) return;
    if (btn.offsetWidth === 0 && btn.offsetHeight === 0) return;
    const nextX = btn.offsetLeft;
    const nextW = btn.offsetWidth;
    setPillPos((prev) =>
      prev.x === nextX && prev.w === nextW ? prev : { x: nextX, w: nextW }
    );
  }, [safeCurrent]);

  useLayoutEffect(() => {
    measurePill();
  }, [measurePill, slots]);

  useEffect(() => {
    if (prevPageRef.current !== safeCurrent) {
      setRollDir(safeCurrent > prevPageRef.current ? 'up' : 'down');
      prevPageRef.current = safeCurrent;
      setAnimating(true);
      const t = window.setTimeout(() => setAnimating(false), 460);
      return () => window.clearTimeout(t);
    }
  }, [safeCurrent]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measurePill());
    ro.observe(track);
    return () => ro.disconnect();
  }, [measurePill]);

  if (safeTotal <= 1) return null;

  return (
    <nav
      aria-label="Phân trang"
      className={`inline-flex items-center gap-1.5 flex-wrap ${className}`}
    >
      <button
        type="button"
        disabled={safeCurrent <= 1}
        onClick={() => onPageChange(Math.max(1, safeCurrent - 1))}
        className="h-9 px-2.5 rounded-xl bg-[var(--fc-ui-surface)] border border-[var(--fc-ui-divider)] text-xs font-bold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] disabled:opacity-40 inline-flex items-center gap-1"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Trước</span>
      </button>

      <div
        ref={trackRef}
        className="relative inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)]"
      >
        <span
          aria-hidden="true"
          className={`fc-page-pill ${animating ? 'is-animating' : ''}`}
          style={
            {
              '--x': `${pillPos.x}px`,
              '--w': `${pillPos.w}px`,
            } as React.CSSProperties
          }
        />

        {slots.map((slot) => {
          if (slot.type === 'ellipsis') {
            return (
              <span
                key={slot.key}
                className="relative z-10 w-7 text-center text-xs font-bold text-[var(--fc-study-control)] select-none"
              >
                …
              </span>
            );
          }

          const active = slot.page === safeCurrent;
          return (
            <button
              key={slot.page}
              ref={(el) => {
                if (el) pageRefs.current.set(slot.page, el);
                else pageRefs.current.delete(slot.page);
              }}
              type="button"
              onClick={() => onPageChange(slot.page)}
              className={`relative z-10 min-w-[34px] h-8 px-2 rounded-lg text-xs font-bold tabular-nums overflow-hidden flex items-center justify-center transition-colors ${
                active
                  ? 'text-white'
                  : 'text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]'
              }`}
            >
              <span
                key={active ? `${slot.page}-${safeCurrent}` : slot.page}
                className={
                  active
                    ? rollDir === 'up'
                      ? 'fc-page-roll-up'
                      : 'fc-page-roll-down'
                    : ''
                }
              >
                {slot.page}
              </span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        disabled={safeCurrent >= safeTotal}
        onClick={() => onPageChange(Math.min(safeTotal, safeCurrent + 1))}
        className="h-9 px-2.5 rounded-xl bg-[var(--fc-ui-surface)] border border-[var(--fc-ui-divider)] text-xs font-bold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] disabled:opacity-40 inline-flex items-center gap-1"
      >
        <span className="hidden sm:inline">Sau</span>
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
    </nav>
  );
};
