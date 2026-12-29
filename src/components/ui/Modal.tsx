import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Module-level stack of open Modal instances so Escape only closes the topmost modal
 * rather than collapsing parent + child modals together.
 */
const activeModalStack: symbol[] = [];

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string | React.ReactElement;
  subtitle?: string;
  maxWidthClass?: string;
  footer?: React.ReactNode;
  bodyClassName?: string;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-2xl',
  footer,
  bodyClassName = 'p-6',
  children,
}) => {
  const titleId = useId();
  const subtitleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const modalToken = Symbol('modal');
    activeModalStack.push(modalToken);
    const previousActive =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    // Move initial focus inside dialog if focus is still outside
    const frameId = window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      if (!panel.contains(document.activeElement)) {
        const firstFocusable = panel.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
        if (firstFocusable) firstFocusable.focus();
        else panel.focus();
      }
    });

    const onKeyDown = (e: KeyboardEvent) => {
      const isTopmost = activeModalStack[activeModalStack.length - 1] === modalToken;
      if (!isTopmost || (e.target instanceof Element && e.target.closest('dialog[data-capture-dialog], dialog[open]:modal'))) return;

      if (e.key === 'Escape' && !e.isComposing) {
        // A nested disclosure can opt into handling its own Escape before this dialog closes.
        if (e.target instanceof Element && e.target.closest('details[open][data-escape-disclosure]')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        onCloseRef.current();
        return;
      }

      if (e.key === 'Tab') {
        const panel = panelRef.current;
        if (!panel) return;
        const focusables = Array.from(
          panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (focusables.length === 0) {
          e.preventDefault();
          panel.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !panel.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !panel.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('keydown', onKeyDown, true);
      const idx = activeModalStack.lastIndexOf(modalToken);
      if (idx >= 0) activeModalStack.splice(idx, 1);
      if (previousActive && document.contains(previousActive)) {
        previousActive.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-fc-rail/45 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        tabIndex={-1}
        className={`bg-white border border-fc-divider rounded-2xl shadow-2xl w-full ${maxWidthClass} max-h-[90vh] flex flex-col overflow-hidden focus:outline-none`}
      >
        <div className="shrink-0 flex items-start justify-between gap-3 px-6 py-4 border-b border-fc-divider bg-white">
          <div className="min-w-0">
            <h3 id={titleId} className="text-base font-bold text-fc-text leading-snug">
              {title}
            </h3>
            {subtitle ? (
              <p id={subtitleId} className="text-xs text-fc-muted mt-0.5 leading-relaxed">
                {subtitle}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1.5 inline-flex items-center justify-center rounded-xl text-fc-muted hover:text-fc-text hover:bg-fc-workspace transition-colors shrink-0"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className={`flex-1 min-h-0 overflow-y-auto clean-scroll ${bodyClassName}`}>
          {children}
        </div>
        {footer ? (
          <div className="shrink-0 border-t border-fc-divider bg-fc-workspace/80 px-6 py-3.5">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
};
