import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface LucianSelectionContext {
  selectedText: string;
  contextSentence: string;
  range: Range;
}

export interface LucianSelectionAction {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  accentHex?: string;
  onSelect: (ctx: LucianSelectionContext) => void;
}

interface LucianSelectionTooltipProps {
  enabled?: boolean;
  actions: readonly LucianSelectionAction[];
  toastMessage?: string | null;
  children: React.ReactNode;
  className?: string;
}

/**
 * #220 LucianSelectionTooltip — Selection highlighter & floating dark action toolbar.
 * Tracks `window.getSelection()` strictly inside its container, clamps horizontal
 * offset inside actual `getBoundingClientRect()` bounds, and displays a bottom `.toast`
 * confirmation pill. Pairs with `.lucian-hl-mark` gold marker sweep CSS.
 */
export const LucianSelectionTooltip: React.FC<LucianSelectionTooltipProps> = ({
  enabled = true,
  actions,
  toastMessage = null,
  children,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  const [popover, setPopover] = useState<{
    x: number;
    y: number;
    ctx: LucianSelectionContext;
  } | null>(null);

  const hidePopover = useCallback(() => {
    setPopover(null);
  }, []);

  const readSelection = useCallback(() => {
    if (!enabled) {
      setPopover(null);
      return;
    }
    const container = containerRef.current;
    if (!container) return;

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      setPopover(null);
      return;
    }

    const range = sel.getRangeAt(0);
    if (
      !container.contains(range.startContainer) ||
      !container.contains(range.endContainer)
    ) {
      setPopover(null);
      return;
    }

    const selectedText = sel.toString().replace(/\s+/g, ' ').trim();
    if (!selectedText || selectedText.length > 260) {
      setPopover(null);
      return;
    }

    const rangeRect = range.getBoundingClientRect();
    const boxRect = container.getBoundingClientRect();
    if (rangeRect.width === 0 && rangeRect.height === 0) return;

    const rawCenterX = rangeRect.left + rangeRect.width / 2 - boxRect.left;
    const minPad = Math.min(130, boxRect.width / 2 - 8);
    const clampedX = Math.max(
      minPad,
      Math.min(boxRect.width - minPad, rawCenterX)
    );
    const y = Math.max(8, rangeRect.top - boxRect.top - 10);

    const anchorText =
      range.startContainer.textContent ?? selectedText;
    const contextSentence = anchorText.replace(/\s+/g, ' ').trim().slice(0, 280);

    setPopover({
      x: clampedX,
      y,
      ctx: {
        selectedText,
        contextSentence,
        range: range.cloneRange(),
      },
    });
  }, [enabled]);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (toolbarRef.current?.contains(e.target as Node)) return;
      if (!containerRef.current?.contains(e.target as Node)) {
        setPopover(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopover(null);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (!enabled) setPopover(null);
  }, [enabled]);

  return (
    <div
      ref={containerRef}
      onMouseUp={() => window.requestAnimationFrame(readSelection)}
      onTouchEnd={() => window.setTimeout(readSelection, 60)}
      className={`relative w-full h-auto ${className}`}
    >
      {children}

      {/* Floating Dark Selection Toolbar */}
      {enabled && popover && actions.length > 0 ? (
        <div
          ref={toolbarRef}
          style={{
            left: `${popover.x}px`,
            top: `${popover.y}px`,
            transform: 'translate(-50%, -100%)',
          }}
          onMouseDown={(e) => e.preventDefault()}
          className="lucian-sel-tip absolute z-40 px-1.5 py-1.5 flex flex-wrap items-center gap-1 max-w-[92vw]"
        >
          {actions.map((act) => {
            const Icon = act.icon;
            return (
              <button
                key={act.id}
                type="button"
                onClick={() => {
                  act.onSelect(popover.ctx);
                  hidePopover();
                }}
                style={
                  act.accentHex
                    ? { backgroundColor: act.accentHex, color: '#FFFFFF' }
                    : undefined
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] text-[12.5px] font-bold text-white hover:bg-white/15 transition-colors whitespace-nowrap"
              >
                {Icon ? <Icon className="w-3.5 h-3.5 shrink-0" /> : null}
                <span>{act.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Bottom Confirmation Pill */}
      {toastMessage ? (
        <div className="sticky bottom-3 z-30 flex justify-center pointer-events-none mt-2">
          <div className="lucian-sel-toast px-4 py-2 text-[13px] font-bold">
            {toastMessage}
          </div>
        </div>
      ) : null}
    </div>
  );
};
