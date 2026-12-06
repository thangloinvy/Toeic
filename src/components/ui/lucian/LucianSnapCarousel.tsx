import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface LucianSnapCarouselProps<T> {
  title?: string;
  subtitle?: string;
  items: readonly T[];
  getKey: (item: T) => string;
  renderItem: (item: T, index: number) => React.ReactNode;
  cardWidthClass?: string;
  emptySlot?: React.ReactNode;
  className?: string;
}

/**
 * #339 LucianSnapCarousel — Pointer drag-and-snap carousel with rubber-band edge
 * resistance (`overscroll / 3`), velocity momentum snap measured dynamically via
 * ResizeObserver (zero hardcoded 340px), and delayed `setPointerCapture` (> 6px)
 * so buttons inside cards remain 100% clickable.
 */
export function LucianSnapCarousel<T>({
  title,
  subtitle,
  items,
  getKey,
  renderItem,
  cardWidthClass = 'w-[280px] sm:w-[310px]',
  emptySlot,
  className = '',
}: LucianSnapCarouselProps<T>) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<HTMLDivElement[]>([]);

  const [translateX, setTranslateX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [metrics, setMetrics] = useState<{ maxScroll: number; snapPoints: number[] }>({
    maxScroll: 0,
    snapPoints: [0],
  });

  const dragStateRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    baseTranslate: number;
    lastX: number;
    lastTime: number;
    velocity: number;
    isDragging: boolean;
    abortedScroll: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    baseTranslate: 0,
    lastX: 0,
    lastTime: 0,
    velocity: 0,
    isDragging: false,
    abortedScroll: false,
  });

  const measure = useCallback(() => {
    const vp = viewportRef.current;
    const tr = trackRef.current;
    if (!vp || !tr || vp.clientWidth === 0) return;
    const maxScroll = Math.max(0, tr.scrollWidth - vp.clientWidth);
    const points = cardRefs.current
      .slice(0, items.length)
      .map((el) => Math.min(maxScroll, Math.max(0, el ? el.offsetLeft : 0)));
    const nextPoints = points.length > 0 ? points : [0];
    setMetrics((prev) =>
      prev.maxScroll === maxScroll &&
      prev.snapPoints.length === nextPoints.length &&
      prev.snapPoints.every((v, i) => v === nextPoints[i])
        ? prev
        : { maxScroll, snapPoints: nextPoints }
    );
    setTranslateX((prev) => {
      const clamped = Math.max(-maxScroll, Math.min(0, prev));
      return clamped === prev ? prev : clamped;
    });
  }, [items.length]);

  useLayoutEffect(() => {
    measure();
  }, [measure, items]);

  useEffect(() => {
    const vp = viewportRef.current;
    const tr = trackRef.current;
    if (!vp || !tr || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(vp);
    ro.observe(tr);
    return () => ro.disconnect();
  }, [measure]);

  const snapToIndex = useCallback(
    (idx: number) => {
      const clampedIdx = Math.max(0, Math.min(items.length - 1, idx));
      const snapPos = metrics.snapPoints[clampedIdx] ?? 0;
      const target = -Math.min(metrics.maxScroll, snapPos);
      setActiveIndex(clampedIdx);
      setTranslateX(target);
    },
    [items.length, metrics.maxScroll, metrics.snapPoints]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const interactive = (e.target as HTMLElement | null)?.closest(
      'button, a, input, select, textarea'
    );
    if (interactive) return;

    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseTranslate: translateX,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocity: 0,
      isDragging: false,
      abortedScroll: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (st.pointerId !== e.pointerId || st.abortedScroll) return;

    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;

    if (!st.isDragging) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        st.abortedScroll = true;
        return;
      }
      if (Math.abs(dx) <= 6) return;
      st.isDragging = true;
      setDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic events
      }
    }

    const now = performance.now();
    const dt = Math.max(8, now - st.lastTime);
    st.velocity = (e.clientX - st.lastX) / dt;
    st.lastX = e.clientX;
    st.lastTime = now;

    const raw = st.baseTranslate + dx;
    let bounded = raw;
    if (raw > 0) {
      bounded = raw / 3;
    } else if (raw < -metrics.maxScroll) {
      bounded = -metrics.maxScroll + (raw + metrics.maxScroll) / 3;
    }
    setTranslateX(bounded);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (st.pointerId !== e.pointerId) return;
    const wasDragging = st.isDragging;
    const velocity = st.velocity;
    st.pointerId = null;
    st.isDragging = false;
    setDragging(false);

    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }

    if (!wasDragging) return;

    const projected = Math.max(
      -metrics.maxScroll,
      Math.min(0, translateX + velocity * 190)
    );
    const targetOffset = -projected;

    let bestIdx = 0;
    let bestDist = Infinity;
    metrics.snapPoints.forEach((pt, idx) => {
      const dist = Math.abs(pt - targetOffset);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    snapToIndex(bestIdx);
  };

  if (items.length === 0) {
    return emptySlot ? <div className={className}>{emptySlot}</div> : null;
  }

  const progressRatio =
    metrics.maxScroll > 0
      ? Math.min(1, Math.max(0.12, -translateX / metrics.maxScroll))
      : 1;

  return (
    <section className={`w-full h-auto space-y-3 ${className}`}>
      {(title || items.length > 1) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            {title ? (
              <h3 className="text-[17px] sm:text-[18px] font-extrabold text-[var(--ux-ink)]">
                {title}
              </h3>
            ) : null}
            {subtitle ? (
              <p className="text-[13px] text-[var(--ux-ink-2)] mt-0.5">{subtitle}</p>
            ) : null}
          </div>

          {metrics.maxScroll > 4 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => snapToIndex(activeIndex - 1)}
                disabled={activeIndex <= 0}
                aria-label="Thẻ trước"
                className="w-9 h-9 rounded-full bg-[var(--ux-surface)] border border-[var(--ux-line-2)] text-[var(--ux-ink)] hover:border-[var(--ux-accent)] disabled:opacity-35 flex items-center justify-center transition-colors shadow-2xs"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => snapToIndex(activeIndex + 1)}
                disabled={activeIndex >= items.length - 1}
                aria-label="Thẻ tiếp theo"
                className="w-9 h-9 rounded-full bg-[var(--ux-surface)] border border-[var(--ux-line-2)] text-[var(--ux-ink)] hover:border-[var(--ux-accent)] disabled:opacity-35 flex items-center justify-center transition-colors shadow-2xs"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        className="w-full overflow-hidden py-1 cursor-grab active:cursor-grabbing select-none"
      >
        <div
          ref={trackRef}
          style={{
            transform: `translate3d(${translateX}px, 0, 0)`,
            transition: dragging
              ? 'none'
              : 'transform 0.46s cubic-bezier(0.22, 1.2, 0.36, 1)',
          }}
          className="flex items-stretch gap-4 w-max"
        >
          {items.map((item, idx) => (
            <div
              key={getKey(item)}
              ref={(el) => {
                if (el) cardRefs.current[idx] = el;
              }}
              className={`shrink-0 ${cardWidthClass}`}
            >
              {renderItem(item, idx)}
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Progress Indicator */}
      {metrics.maxScroll > 4 && (
        <div className="h-1.5 w-full max-w-[220px] mx-auto rounded-full bg-[var(--ux-surface-3)] overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--ux-accent)] transition-all duration-300"
            style={{ width: `${Math.round(progressRatio * 100)}%` }}
          />
        </div>
      )}
    </section>
  );
}
