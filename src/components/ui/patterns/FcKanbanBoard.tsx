import React, { useEffect, useRef, useState } from 'react';
import { Check, GripVertical, MoveRight } from 'lucide-react';

export interface FcKanbanColumn<C extends string = string> {
  id: C;
  title: string;
  tone?: 'slate' | 'amber' | 'rose' | 'mint' | 'violet';
  isDoneColumn?: boolean;
}

export interface FcKanbanCard<C extends string = string> {
  id: string;
  columnId: C;
  title: string;
  subtitle?: string;
  badge?: string;
  badgeClass?: string;
  meta?: string;
  note?: string | null;
  actionLabel?: string;
  onOpen?: () => void;
}

interface FcKanbanBoardProps<C extends string = string> {
  columns: readonly FcKanbanColumn<C>[];
  cards: readonly FcKanbanCard<C>[];
  onMoveCard: (cardId: string, toColumnId: C) => void | Promise<void>;
  className?: string;
}

const COLUMN_TONE_DOT: Record<
  NonNullable<FcKanbanColumn['tone']>,
  string
> = {
  slate: 'bg-fc-control',
  amber: 'bg-fc-pending',
  rose: 'bg-fc-error',
  mint: 'bg-fc-success',
  violet: 'bg-[var(--fc-study-primary)]',
};

/**
 * #255 FcKanbanBoard — Multi-column drag-to-move board (`touch-action: none`
 * scoped strictly to the drag handle so mobile vertical scrolling stays fluid).
 * Lifts cards (`rotate(3deg) scale(1.04)`), keeps exact-height dashed `.ph`
 * placeholder, pops destination count badge, and renders mint `✓` on done cards.
 */
export function FcKanbanBoard<C extends string = string>({
  columns,
  cards,
  onMoveCard,
  className = '',
}: FcKanbanBoardProps<C>) {
  const columnRefs = useRef<Map<C, HTMLDivElement>>(new Map());
  const [poppedColumn, setPoppedColumn] = useState<C | null>(null);
  const [hoverCol, setHoverCol] = useState<C | null>(null);
  const [dragVisual, setDragVisual] = useState<{
    card: FcKanbanCard<C>;
    x: number;
    y: number;
    width: number;
    height: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const dragRef = useRef<{
    pointerId: number;
    card: FcKanbanCard<C>;
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    if (!poppedColumn) return;
    const t = window.setTimeout(() => setPoppedColumn(null), 400);
    return () => window.clearTimeout(t);
  }, [poppedColumn]);

  const detectColumnAtPoint = (clientX: number, clientY: number): C | null => {
    for (const [colId, el] of columnRefs.current.entries()) {
      const r = el.getBoundingClientRect();
      if (
        clientX >= r.left &&
        clientX <= r.right &&
        clientY >= r.top &&
        clientY <= r.bottom
      ) {
        return colId;
      }
    }
    return null;
  };

  useEffect(() => {
    if (!dragVisual) return;

    const onMove = (e: PointerEvent) => {
      if (!dragRef.current || e.pointerId !== dragRef.current.pointerId) return;
      setDragVisual((prev) =>
        prev ? { ...prev, x: e.clientX, y: e.clientY } : null
      );
      setHoverCol(detectColumnAtPoint(e.clientX, e.clientY));
    };

    const onUp = (e: PointerEvent) => {
      const st = dragRef.current;
      if (!st || e.pointerId !== st.pointerId) return;
      const targetCol = detectColumnAtPoint(e.clientX, e.clientY);
      dragRef.current = null;
      setDragVisual(null);
      setHoverCol(null);

      if (targetCol && targetCol !== st.card.columnId) {
        setPoppedColumn(targetCol);
        void onMoveCard(st.card.id, targetCol);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [dragVisual !== null, onMoveCard]);

  const startHandleDrag = (
    e: React.PointerEvent<HTMLButtonElement>,
    card: FcKanbanCard<C>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const cardEl = e.currentTarget.closest('[data-kanban-card]') as HTMLElement | null;
    const rect = cardEl?.getBoundingClientRect();
    const width = rect?.width ?? 280;
    const height = rect?.height ?? 130;
    const offsetX = rect ? e.clientX - rect.left : width / 2;
    const offsetY = rect ? e.clientY - rect.top : 24;

    dragRef.current = {
      pointerId: e.pointerId,
      card,
      offsetX,
      offsetY,
      width,
      height,
    };
    setHoverCol(card.columnId);
    setDragVisual({
      card,
      x: e.clientX,
      y: e.clientY,
      width,
      height,
      offsetX,
      offsetY,
    });
  };

  const gridColsClass =
    columns.length >= 4
      ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
      : 'grid-cols-1 md:grid-cols-3';

  return (
    <div className={`w-full h-auto grid ${gridColsClass} gap-4 ${className}`}>
      {columns.map((col, colIdx) => {
        const colCards = cards.filter((c) => c.columnId === col.id);
        const isTargetHover =
          dragVisual !== null && hoverCol === col.id && dragVisual.card.columnId !== col.id;
        const showPlaceholderHere =
          dragVisual !== null && hoverCol === col.id && dragVisual.card.columnId !== col.id;
        const nextCol = columns[(colIdx + 1) % columns.length];

        return (
          <div
            key={col.id}
            ref={(el) => {
              if (el) columnRefs.current.set(col.id, el);
              else columnRefs.current.delete(col.id);
            }}
            className={`rounded-2xl border p-3.5 space-y-3 transition-colors min-h-[220px] flex flex-col ${
              isTargetHover
                ? 'bg-[var(--fc-study-selected)]/55 border-[var(--fc-ui-primary)]'
                : 'bg-[var(--fc-ui-workspace)] border-[var(--fc-ui-divider)]'
            }`}
          >
            {/* Column Header */}
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    COLUMN_TONE_DOT[col.tone ?? 'slate']
                  }`}
                />
                <h4 className="text-[15px] font-extrabold text-[var(--fc-ui-text)] truncate">
                  {col.title}
                </h4>
              </div>

              <span
                key={`${col.id}-${colCards.length}`}
                className={`fc-kanban-count px-2.5 py-0.5 rounded-full bg-[var(--fc-ui-surface)] border border-[var(--fc-study-control)] text-[12.5px] font-extrabold text-[var(--fc-ui-text)] tabular-nums ${
                  poppedColumn === col.id ? 'is-pop' : ''
                }`}
              >
                {colCards.length}
              </span>
            </div>

            {/* Cards Stack */}
            <div className="space-y-2.5 flex-1">
              {showPlaceholderHere && dragVisual ? (
                <div
                  className="fc-kanban-ph"
                  style={{ height: `${Math.max(86, Math.round(dragVisual.height))}px` }}
                />
              ) : null}

              {colCards.length === 0 && !showPlaceholderHere ? (
                <div className="rounded-xl border border-dashed border-[var(--fc-study-control)] p-6 text-center text-[13.5px] text-[var(--fc-ui-muted)]">
                  Kéo thẻ vào đây để chuyển sang &ldquo;{col.title}&rdquo;
                </div>
              ) : null}

              {colCards.map((card) => {
                const isBeingDragged = dragVisual?.card.id === card.id;
                if (isBeingDragged && hoverCol && hoverCol !== col.id) {
                  return null;
                }
                if (isBeingDragged && dragVisual) {
                  return (
                    <div
                      key={`${card.id}-ph`}
                      className="fc-kanban-ph"
                      style={{ height: `${Math.max(86, Math.round(dragVisual.height))}px` }}
                    />
                  );
                }

                return (
                  <div
                    key={card.id}
                    data-kanban-card={card.id}
                    className="fc-card p-3.5 space-y-2.5 relative transition-shadow hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        {card.badge ? (
                          <span
                            className={`px-2 py-0.5 rounded-md text-[12px] font-bold border ${
                              card.badgeClass ??
                              'bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-text)] border-[var(--fc-ui-divider)]'
                            }`}
                          >
                            {card.badge}
                          </span>
                        ) : null}
                        {col.isDoneColumn ? (
                          <span
                            title="Đã hoàn thành"
                            className="w-5 h-5 rounded-full bg-[var(--fc-study-success)] text-white inline-flex items-center justify-center shrink-0"
                          >
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        ) : null}
                      </div>

                      {/* Scoped Drag Handle (`touch-action: none` ONLY here) */}
                      <button
                        type="button"
                        onPointerDown={(e) => startHandleDrag(e, card)}
                        style={{ touchAction: 'none' }}
                        title="Kéo để đổi cột"
                        aria-label="Kéo thẻ sang cột khác"
                        className="p-1.5 -mr-1 -mt-1 rounded-lg text-[var(--fc-study-control)] hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] cursor-grab active:cursor-grabbing shrink-0"
                      >
                        <GripVertical className="w-4 h-4" />
                      </button>
                    </div>

                    <div>
                      <div className="text-[15.5px] font-extrabold text-[var(--fc-ui-text)] leading-snug">
                        {card.title}
                      </div>
                      {card.subtitle ? (
                        <div className="text-[13px] text-[var(--fc-ui-muted)] mt-1 leading-snug">
                          {card.subtitle}
                        </div>
                      ) : null}
                      {card.meta ? (
                        <div className="text-[12.5px] font-medium text-[var(--fc-ui-muted)] mt-1 tabular-nums">
                          {card.meta}
                        </div>
                      ) : null}
                    </div>

                    {card.note ? (
                      <div className="p-2.5 rounded-xl bg-fc-pending-bg border border-fc-pending/30 text-[13px] text-fc-pending leading-snug">
                        {card.note}
                      </div>
                    ) : null}

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--fc-ui-divider)]">
                      {card.onOpen ? (
                        <button
                          type="button"
                          onClick={card.onOpen}
                          className="text-[13px] font-bold text-[var(--fc-ui-primary)] hover:underline"
                        >
                          {card.actionLabel ?? 'Mở chi tiết →'}
                        </button>
                      ) : (
                        <span />
                      )}

                      {columns.length > 1 && nextCol ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPoppedColumn(nextCol.id);
                            void onMoveCard(card.id, nextCol.id);
                          }}
                          title={`Chuyển sang "${nextCol.title}"`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-semibold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                        >
                          <MoveRight className="w-3.5 h-3.5" />
                          <span>{nextCol.title}</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Floating Lifted Card Ghost */}
      {dragVisual ? (
        <div
          style={{
            position: 'fixed',
            left: dragVisual.x - dragVisual.offsetX,
            top: dragVisual.y - dragVisual.offsetY,
            width: dragVisual.width,
            pointerEvents: 'none',
          }}
          className="fc-kanban-card-dragging fc-card p-3.5 space-y-2 bg-[var(--fc-ui-surface)]"
        >
          {dragVisual.card.badge ? (
            <span className="inline-block px-2 py-0.5 rounded-md text-[12px] font-bold bg-[var(--fc-study-selected)] text-[var(--fc-ui-primary)]">
              {dragVisual.card.badge}
            </span>
          ) : null}
          <div className="text-[15.5px] font-extrabold text-[var(--fc-ui-text)]">
            {dragVisual.card.title}
          </div>
          {dragVisual.card.subtitle ? (
            <div className="text-[13px] text-[var(--fc-ui-muted)]">
              {dragVisual.card.subtitle}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
