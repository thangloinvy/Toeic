import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, FileCheck2, GripVertical, Minus, Plus, RotateCcw } from 'lucide-react';
import type { UnifiedInboxItem } from '../../../utils/inboxClassifier';

interface TeacherGradingDeskProps {
  scopeLabel: string;
  returnLabel: string;
  currentKey: string;
  queue: UnifiedInboxItem[];
  queueLabel: string;
  resolveSkill: (item: UnifiedInboxItem) => string;
  resolveStatus: (item: UnifiedInboxItem) => string;
  busy?: boolean;
  suspended?: boolean;
  onPick: (item: UnifiedInboxItem) => void;
  onBack: () => void;
  children: ReactNode;
}

// Split workspace: Lucian #101 interaction adapted without the catalog demo.
const RAIL_DEFAULT = 0.27;
const RAIL_MIN = 224;
const CONTENT_MIN = 544;
const DIVIDER_WIDTH = 16;
const KEY_STEP = 24;
const railMax = (width: number) => Math.max(RAIL_MIN, Math.min(Math.floor(width * 0.42), width - CONTENT_MIN - DIVIDER_WIDTH));
const clampRail = (pixels: number, width: number) => Math.max(RAIL_MIN, Math.min(railMax(width), Math.round(pixels)));

const focusable = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

export function TeacherGradingDesk({
  scopeLabel, returnLabel, currentKey, queue, queueLabel, resolveSkill, resolveStatus, busy, suspended,
  onPick, onBack, children,
}: TeacherGradingDeskProps) {
  const title = useId();
  const railId = useId();
  const splitRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ pointer: number; startingX: number; startingWidth: number } | null>(null);
  const [splitWidth, setSplitWidth] = useState(0);
  const [railRatio, setRailRatio] = useState(RAIL_DEFAULT);
  const renderedWidth = clampRail(splitWidth * railRatio, splitWidth);
  const maximumWidth = railMax(splitWidth);

  useLayoutEffect(() => {
    const node = splitRef.current;
    if (!node) return;
    const measure = () => setSplitWidth(node.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const setRailPixels = (pixels: number) => {
    const width = splitRef.current?.clientWidth ?? splitWidth;
    if (width > 0) setRailRatio(clampRail(pixels, width) / width);
  };

  const resizeKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case 'ArrowLeft': setRailPixels(renderedWidth - KEY_STEP); break;
      case 'ArrowRight': setRailPixels(renderedWidth + KEY_STEP); break;
      case 'Home': setRailPixels(RAIL_MIN); break;
      case 'End': setRailPixels(maximumWidth); break;
      case 'Enter': setRailRatio(RAIL_DEFAULT); break;
      default: return;
    }
    event.preventDefault();
  };

  const startResize = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = { pointer: event.pointerId, startingX: event.clientX, startingWidth: renderedWidth };
  };

  const moveResize = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragging.current;
    if (!drag || event.pointerId !== drag.pointer) return;
    setRailPixels(drag.startingWidth + event.clientX - drag.startingX);
  };

  const endResize = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging.current?.pointer === event.pointerId) dragging.current = null;
  };
  const shell = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = original; };
  }, []);
  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, [currentKey]);

  function keys(event: KeyboardEvent<HTMLElement>) {
    if (suspended || event.defaultPrevented) return;
    if (event.key === 'Escape' && !busy) {
      event.preventDefault();
      onBack();
    }
    if (event.key !== 'Tab') return;
    const targets = Array.from(shell.current?.querySelectorAll<HTMLElement>(focusable) ?? [])
      .filter(node => !node.closest('[inert]') && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden');
    const position = targets.indexOf(document.activeElement as HTMLElement);
    if (position < 0 || (event.shiftKey ? position === 0 : position === targets.length - 1)) {
      event.preventDefault();
      (event.shiftKey ? targets.at(-1) : targets[0])?.focus();
    }
  }

  return (
    <section ref={shell} role="dialog" aria-modal="true" aria-labelledby={title} onKeyDown={keys}
      inert={suspended || undefined} data-testid="teacher-grading-desk"
      className="fixed inset-0 z-50 grid min-h-0 grid-rows-[auto_minmax(0,1fr)] bg-white text-[var(--atelier-ink)]">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2 bg-[var(--atelier-ink)] px-3 py-2.5 text-white sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="hidden shrink-0 items-center gap-2 border-r border-white/35 pr-4 lg:inline-flex" aria-hidden="true">
            <img src="/icons/fluency-wordmark.webp?v=20261218" width={610} height={440} alt="" aria-hidden="true" className="h-9 w-[3.25rem] shrink-0 rounded-md bg-white p-0.5 object-contain" />
            <span className="text-xs font-bold">Fluency Coach</span>
          </span>
          <h2 id={title} ref={heading} tabIndex={-1} className="text-base font-semibold sm:text-xl">Bàn chấm bài</h2>
          <span className="hidden min-w-0 truncate text-xs text-[var(--atelier-on-dark-muted)] md:inline" title={scopeLabel}>{scopeLabel}</span>
        </div>
        <button type="button" disabled={busy} onClick={onBack}
          className="atelier-button inline-flex items-center gap-2 px-3 text-xs" aria-label={`Quay lại ${returnLabel.toLocaleLowerCase('vi')}`}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0" /> {returnLabel}
        </button>
      </header>
      <div ref={splitRef}
        style={{ '--teacher-rail-width': splitWidth ? `${renderedWidth}px` : '27%' } as CSSProperties}
        className="grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] lg:grid-cols-[var(--teacher-rail-width)_1rem_minmax(0,1fr)]">
        <aside id={railId} className="hidden min-h-0 min-w-0 overflow-auto bg-[var(--atelier-sky-soft)] px-4 py-5 lg:block xl:px-6"
          aria-label="Hàng đợi đang lọc" data-testid="teacher-grading-rail">
          <h3 className="atelier-heading">Hàng đợi</h3>
          <p className="mb-2 mt-1 text-sm text-[var(--atelier-muted)]">{queueLabel}</p>
          <div className="mb-3 inline-flex max-w-full flex-wrap gap-1" role="group" aria-label="Điều chỉnh khung hàng đợi">
            <button type="button" className="atelier-button grid min-w-11 place-items-center"
              aria-label="Thu hẹp hàng đợi" title="Thu hẹp hàng đợi"
              onClick={() => setRailPixels(renderedWidth - KEY_STEP)} disabled={renderedWidth <= RAIL_MIN}>
              <Minus aria-hidden="true" className="h-4 w-4" />
            </button>
            <button type="button" className="atelier-button grid min-w-11 place-items-center"
              aria-label="Mở rộng hàng đợi" title="Mở rộng hàng đợi"
              onClick={() => setRailPixels(renderedWidth + KEY_STEP)} disabled={renderedWidth >= maximumWidth}>
              <Plus aria-hidden="true" className="h-4 w-4" />
            </button>
            <button type="button" className="atelier-button grid min-w-11 place-items-center"
              aria-label="Khôi phục độ rộng hàng đợi" title="Khôi phục độ rộng hàng đợi"
              onClick={() => setRailRatio(RAIL_DEFAULT)}>
              <RotateCcw aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
          {queue.length > 0 ? (
            <ul className="divide-y divide-[var(--atelier-rule)] border-y border-[var(--atelier-rule)]">
              {queue.map(item => {
                const current = item.id === currentKey;
                return (
                  <li key={item.id}>
                    <button type="button" disabled={busy} onClick={() => { if (!current) onPick(item); }}
                      aria-current={current ? 'true' : undefined}
                      className={`flex min-h-14 w-full min-w-0 items-center gap-2 border-l-4 px-2 py-2.5 text-left hover:bg-[var(--atelier-action-soft)] disabled:opacity-60 ${current ? 'border-[var(--atelier-ink)] bg-[var(--atelier-action-soft)]' : 'border-transparent'}`}>
                      <FileCheck2 aria-hidden="true" className="h-5 w-5 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate text-sm" title={item.studentName}>{item.studentName}{item.isDemoStudent || item.isTestStudent ? ' (Test)' : ''}</strong>
                        <span className="block truncate text-xs text-[var(--atelier-muted)]">{resolveSkill(item)} · {resolveStatus(item)}</span>
                        <span className="block truncate text-xs text-[var(--atelier-ink)]" title={item.title}>{item.title}</span>
                      </span>
                      <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-sm text-[var(--atelier-muted)]">Không có bài khác trên trang này.</p>}
        </aside>
        <div role="separator" aria-orientation="vertical" tabIndex={0} aria-controls={railId}
          aria-label="Điều chỉnh độ rộng hàng đợi"
          aria-valuemin={RAIL_MIN} aria-valuemax={maximumWidth} aria-valuenow={renderedWidth}
          aria-valuetext={`${renderedWidth} px, ${Math.round(renderedWidth / Math.max(1, splitWidth) * 100)}% bàn chấm`}
          title="Kéo để đổi độ rộng. Dùng phím mũi tên, Home/End, Enter để đặt lại."
          onKeyDown={resizeKeys} onPointerDown={startResize} onPointerMove={moveResize}
          onPointerUp={endResize} onPointerCancel={endResize} onLostPointerCapture={endResize}
          className="group hidden min-h-0 touch-none select-none cursor-col-resize items-center justify-center border-x border-[var(--atelier-rule)] bg-[var(--atelier-sheet)] text-[var(--atelier-muted)] hover:bg-[var(--atelier-action-soft)] focus-visible:-outline-offset-2 lg:flex">
          <GripVertical aria-hidden="true" className="h-5 w-3.5 shrink-0" />
        </div>
        <div className="min-h-0 min-w-0 overflow-auto overscroll-contain" data-testid="teacher-grading-content">{children}</div>
      </div>
    </section>
  );
}
