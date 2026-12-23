import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  GripVertical,
  List,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { UnifiedInboxItem } from '../../../utils/inboxClassifier';
import './teacherInbox.css';

interface TeacherGradingDeskProps {
  scopeLabel: string;
  returnLabel: string;
  studioTitle?: string;
  headerStatus?: ReactNode;
  currentKey: string;
  queue: UnifiedInboxItem[];
  queueLabel: string;
  resolveSkill: (item: UnifiedInboxItem) => string;
  resolveStatus: (item: UnifiedInboxItem) => string;
  busy?: boolean;
  suspended?: boolean;
  forceRailCollapsed?: boolean;
  onRailCollapsedChange?: (collapsed: boolean) => void;
  onPick: (item: UnifiedInboxItem) => void;
  onBack: () => void;
  children: ReactNode;
}

// Studio split workspace: 240px collapsible rail (Lucian #101 bounds preserved) + mobile slide-over drawer.
const RAIL_DEFAULT_PX = 240;
const RAIL_MIN = 224;
const CONTENT_MIN = 544;
const DIVIDER_WIDTH = 16;
const KEY_STEP = 24;
const railMax = (width: number) => Math.max(RAIL_MIN, Math.min(Math.floor(width * 0.42), width - CONTENT_MIN - DIVIDER_WIDTH));
const clampRail = (pixels: number, width: number) => Math.max(RAIL_MIN, Math.min(railMax(width), Math.round(pixels)));

const focusable = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

export function TeacherGradingDesk({
  scopeLabel, returnLabel, studioTitle, headerStatus, currentKey, queue, queueLabel, resolveSkill, resolveStatus, busy, suspended,
  forceRailCollapsed, onRailCollapsedChange,
  onPick, onBack, children,
}: TeacherGradingDeskProps) {
  const title = useId();
  const railId = useId();
  const mobileDrawerId = useId();
  const splitRef = useRef<HTMLDivElement>(null);
  const mobileDrawerRef = useRef<HTMLDialogElement>(null);
  const mobileQueueBtnRef = useRef<HTMLButtonElement>(null);
  const dragging = useRef<{ pointer: number; startingX: number; startingWidth: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [splitWidth, setSplitWidth] = useState(0);
  const [customRailWidth, setCustomRailWidth] = useState<number | null>(null);
  const [internalRailCollapsed, setInternalRailCollapsed] = useState(false);
  const railCollapsed = forceRailCollapsed ?? internalRailCollapsed;
  const setRailCollapsed = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(railCollapsed) : updater;
    setInternalRailCollapsed(next);
    onRailCollapsedChange?.(next);
  };
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [railQuery, setRailQuery] = useState('');

  const renderedWidth = splitWidth
    ? clampRail(customRailWidth ?? RAIL_DEFAULT_PX, splitWidth)
    : RAIL_DEFAULT_PX;
  const maximumWidth = railMax(splitWidth || 1280);

  const currentIndex = useMemo(
    () => queue.findIndex((item) => item.id === currentKey),
    [queue, currentKey]
  );

  const filteredQueue = useMemo(() => {
    const q = railQuery.trim().toLocaleLowerCase('vi');
    if (!q) return queue;
    return queue.filter((item) => {
      const hay = `${item.studentName} ${item.title} ${resolveSkill(item)} ${resolveStatus(item)}`.toLocaleLowerCase('vi');
      return hay.includes(q);
    });
  }, [queue, railQuery, resolveSkill, resolveStatus]);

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
    if (width > 0) setCustomRailWidth(clampRail(pixels, width));
  };

  const resetRailWidth = () => {
    setCustomRailWidth(null);
  };

  const resizeKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case 'ArrowLeft': setRailPixels(renderedWidth - KEY_STEP); break;
      case 'ArrowRight': setRailPixels(renderedWidth + KEY_STEP); break;
      case 'Home': setRailPixels(RAIL_MIN); break;
      case 'End': setRailPixels(maximumWidth); break;
      case 'Enter': resetRailWidth(); break;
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
    setIsDragging(true);
  };

  const moveResize = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragging.current;
    if (!drag || event.pointerId !== drag.pointer) return;
    setRailPixels(drag.startingWidth + event.clientX - drag.startingX);
  };

  const endResize = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging.current?.pointer === event.pointerId) {
      dragging.current = null;
      setIsDragging(false);
    }
  };

  const shell = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = original; };
  }, []);

  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, [currentKey]);

  const openMobileDrawer = () => {
    const dlg = mobileDrawerRef.current;
    if (!dlg) return;
    if (!dlg.open && typeof dlg.showModal === 'function') {
      dlg.showModal();
    }
    setMobileDrawerOpen(true);
  };

  const closeMobileDrawer = (restoreFocus = true) => {
    const dlg = mobileDrawerRef.current;
    if (dlg?.open) dlg.close();
    setMobileDrawerOpen(false);
    if (restoreFocus) {
      window.requestAnimationFrame(() => mobileQueueBtnRef.current?.focus({ preventScroll: true }));
    }
  };

  function keys(event: KeyboardEvent<HTMLElement>) {
    if (suspended || event.defaultPrevented) return;
    if (mobileDrawerOpen) {
      // Top-layer drawer owns Escape while open
      return;
    }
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

  const renderQueueList = (inDrawer: boolean) => (
    <>
      <div className="mb-2.5 relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fc-ui-muted)]" />
        <input
          type="search"
          value={railQuery}
          onChange={(e) => setRailQuery(e.target.value)}
          placeholder="Tìm kiếm học sinh, bài..."
          aria-label="Tìm học sinh hoặc bài trong hàng đợi"
          className="h-9 w-full rounded-lg border border-[var(--fc-ui-divider)] bg-white pl-8 pr-2.5 text-xs text-[var(--fc-ui-text)] placeholder:text-[var(--fc-ui-muted)] focus:border-[var(--fc-study-primary)] focus:outline-none"
        />
      </div>
      {filteredQueue.length > 0 ? (
        <ul className="divide-y divide-[var(--fc-ui-divider)] border-y border-[var(--fc-ui-divider)]">
          {filteredQueue.map(item => {
            const current = item.id === currentKey;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (inDrawer) closeMobileDrawer(false);
                    if (!current) onPick(item);
                  }}
                  aria-current={current ? 'true' : undefined}
                  className={`fc-studio-queue-item flex min-h-14 w-full min-w-0 items-center gap-2 border-l-4 px-2 py-2 text-left hover:bg-[var(--fc-study-selected)] disabled:opacity-60 ${
                    current ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)]' : 'border-transparent'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      current
                        ? 'bg-[var(--fc-study-primary)]'
                        : 'border-2 border-[var(--fc-ui-muted)]/60 bg-transparent'
                    }`}
                  />
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm text-[var(--fc-ui-text)]" title={item.studentName}>
                      {item.studentName}{item.isDemoStudent || item.isTestStudent ? ' (Test)' : ''}
                    </strong>
                    <span className="block truncate text-xs font-medium text-[var(--fc-ui-text)]" title={item.title}>
                      {item.title}
                    </span>
                    <span className="block truncate text-[11px] text-[var(--fc-ui-muted)]">
                      {resolveSkill(item)} · {resolveStatus(item)}
                    </span>
                  </span>
                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--fc-ui-muted)]" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="py-4 text-xs text-[var(--fc-ui-muted)]">
          {railQuery.trim() ? 'Không tìm thấy bài phù hợp trong hàng đợi.' : 'Không có bài khác trên trang này.'}
        </p>
      )}
    </>
  );

  const gridTemplateColumns = railCollapsed
    ? 'minmax(0, 1fr)'
    : `${splitWidth ? `${renderedWidth}px` : `${RAIL_DEFAULT_PX}px`} 1rem minmax(0, 1fr)`;

  return (
    <section
      ref={shell}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title}
      onKeyDown={keys}
      inert={suspended || undefined}
      data-testid="teacher-grading-desk"
      className="fixed inset-0 z-50 grid min-h-0 grid-rows-[auto_minmax(0,1fr)] bg-white text-[var(--fc-ui-text)] overflow-hidden"
    >
      {/* 56px Studio Top Bar */}
      <header
        data-testid="studio-top-bar"
        className="flex h-14 min-w-0 items-center justify-between gap-2 overflow-hidden bg-[var(--fc-ui-text)] px-2.5 text-white sm:px-4"
      >
        <div className="flex min-w-0 items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onBack}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
            aria-label={`Quay lại ${returnLabel.toLocaleLowerCase('vi')}`}
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">{returnLabel}</span>
          </button>

          {/* Desktop rail collapse toggle */}
          <button
            type="button"
            data-testid="studio-toggle-rail"
            aria-expanded={!railCollapsed}
            aria-controls={railId}
            aria-label={railCollapsed ? 'Mở hàng đợi' : 'Thu gọn hàng đợi'}
            title={railCollapsed ? 'Mở hàng đợi' : 'Thu gọn hàng đợi'}
            onClick={() => setRailCollapsed((v) => !v)}
            className="hidden h-10 w-10 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20 lg:inline-flex shrink-0"
          >
            {railCollapsed ? (
              <PanelLeftOpen aria-hidden="true" className="h-4 w-4" />
            ) : (
              <PanelLeftClose aria-hidden="true" className="h-4 w-4" />
            )}
          </button>

          {/* Mobile/tablet slide-over queue trigger */}
          <button
            ref={mobileQueueBtnRef}
            type="button"
            data-testid="studio-mobile-queue-trigger"
            aria-expanded={mobileDrawerOpen}
            aria-controls={mobileDrawerId}
            onClick={openMobileDrawer}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 text-xs font-semibold text-white hover:bg-white/20 lg:hidden"
          >
            <List aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span>Hàng đợi{queue.length > 0 ? ` (${queue.length})` : ''}</span>
          </button>
        </div>

        {/* Center: Always keep Bàn chấm bài as the first h2 inside desk for accessibility & test contracts */}
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2 overflow-hidden px-1">
          <h2
            id={title}
            ref={heading}
            tabIndex={-1}
            className={`${studioTitle ? 'sr-only xl:not-sr-only' : ''} shrink-0 text-sm font-semibold text-white/80 focus:outline-none`}
          >
            Bàn chấm bài
          </h2>
          {studioTitle ? (
            <>
              <span className="hidden xl:inline text-white/35" aria-hidden="true">·</span>
              <span
                className="min-w-0 truncate text-sm font-bold text-white"
                title={studioTitle}
              >
                {studioTitle}
              </span>
            </>
          ) : (
            <span className="hidden min-w-0 truncate text-xs text-white/70 md:inline" title={scopeLabel}>
              {scopeLabel}
            </span>
          )}
        </div>

        {/* Right: Position counter + optional status */}
        <div className="flex shrink-0 items-center gap-2">
          {queue.length > 0 && currentIndex >= 0 ? (
            <span
              data-testid="studio-queue-position"
              className="rounded-md bg-white/15 px-2 py-1 text-xs font-bold tabular-nums text-white"
            >
              {currentIndex + 1}/{queue.length}
            </span>
          ) : null}
          {headerStatus ? <div className="hidden md:flex items-center">{headerStatus}</div> : null}
        </div>
      </header>

      {/* Main Split Body */}
      <div
        ref={splitRef}
        style={{ '--teacher-rail-width': gridTemplateColumns } as CSSProperties}
        className={`grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] lg:grid-cols-[var(--teacher-rail-width)] ${
          isDragging ? '' : 'fc-studio-split-animated'
        }`}
      >
        <aside
          id={railId}
          inert={railCollapsed || undefined}
          className={`hidden min-h-0 min-w-0 overflow-y-auto overflow-x-hidden bg-[var(--fc-study-workspace)] ${
            railCollapsed ? 'lg:hidden' : 'lg:block px-3 py-3.5'
          }`}
          aria-label="Hàng đợi đang lọc"
          data-testid="teacher-grading-rail"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--fc-ui-text)]">
              Hàng đợi
            </h3>
            <span className="text-[11px] font-medium text-[var(--fc-ui-muted)] truncate">
              {queue.length} bài
            </span>
          </div>
          <p className="mb-2 text-[11px] text-[var(--fc-ui-muted)] leading-snug">{queueLabel}</p>
          <div className="mb-2.5 inline-flex max-w-full flex-wrap gap-1" role="group" aria-label="Điều chỉnh khung hàng đợi">
            <button type="button" className="fc-button grid min-w-10 min-h-9 place-items-center"
              aria-label="Thu hẹp hàng đợi" title="Thu hẹp hàng đợi"
              onClick={() => setRailPixels(renderedWidth - KEY_STEP)} disabled={renderedWidth <= RAIL_MIN}>
              <Minus aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
            <button type="button" className="fc-button grid min-w-10 min-h-9 place-items-center"
              aria-label="Mở rộng hàng đợi" title="Mở rộng hàng đợi"
              onClick={() => setRailPixels(renderedWidth + KEY_STEP)} disabled={renderedWidth >= maximumWidth}>
              <Plus aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
            <button type="button" className="fc-button grid min-w-10 min-h-9 place-items-center"
              aria-label="Khôi phục độ rộng hàng đợi" title="Khôi phục độ rộng hàng đợi"
              onClick={resetRailWidth}>
              <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>
          {renderQueueList(false)}
        </aside>

        <div
          role="separator"
          aria-orientation="vertical"
          tabIndex={railCollapsed ? -1 : 0}
          aria-controls={railId}
          aria-label="Điều chỉnh độ rộng hàng đợi"
          aria-valuemin={RAIL_MIN}
          aria-valuemax={maximumWidth}
          aria-valuenow={renderedWidth}
          aria-valuetext={`${renderedWidth} px, ${Math.round(renderedWidth / Math.max(1, splitWidth) * 100)}% bàn chấm`}
          title="Kéo để đổi độ rộng. Dùng phím mũi tên, Home/End, Enter để đặt lại."
          onKeyDown={resizeKeys}
          onPointerDown={startResize}
          onPointerMove={moveResize}
          onPointerUp={endResize}
          onPointerCancel={endResize}
          onLostPointerCapture={endResize}
          className={`group hidden min-h-0 touch-none select-none cursor-col-resize items-center justify-center border-x border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] text-[var(--fc-ui-muted)] hover:bg-[var(--fc-study-selected)] focus-visible:-outline-offset-2 ${
            railCollapsed ? 'lg:hidden' : 'lg:flex'
          }`}
        >
          <GripVertical aria-hidden="true" className="h-5 w-3.5 shrink-0" />
        </div>

        <div className="min-h-0 min-w-0 overflow-auto overscroll-contain" data-testid="teacher-grading-content">
          {children}
        </div>
      </div>

      {/* Mobile / Tablet Slide-Over Queue Drawer (native modal <dialog>) */}
      <dialog
        ref={mobileDrawerRef}
        id={mobileDrawerId}
        aria-label="Hàng đợi chấm bài"
        data-testid="studio-mobile-queue-drawer"
        className="fc-studio-drawer-dialog"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            closeMobileDrawer();
          }
        }}
        onCancel={(e) => {
          e.preventDefault();
          e.stopPropagation();
          closeMobileDrawer();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closeMobileDrawer();
          }
        }}
      >
        <div className="fc-studio-drawer-sheet flex flex-col p-4 overflow-y-auto">
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--fc-ui-divider)] pb-2.5">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">
                Hàng đợi ({queue.length})
              </h3>
              <p className="text-[11px] text-[var(--fc-ui-muted)] truncate">{queueLabel}</p>
            </div>
            <button
              type="button"
              autoFocus
              aria-label="Đóng hàng đợi"
              onClick={() => closeMobileDrawer()}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
          {renderQueueList(true)}
        </div>
      </dialog>
    </section>
  );
}
