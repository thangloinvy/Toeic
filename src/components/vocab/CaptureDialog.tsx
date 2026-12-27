import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export const captureField = 'mt-1 block w-full min-h-11 rounded-xl border border-fc-control bg-fc-surface px-3 py-2 text-base font-normal text-fc-text focus:border-fc-primary focus:outline-2 focus:outline-fc-primary/25 sm:text-sm dark:border-fc-muted dark:bg-fc-rail dark:text-fc-on-primary';
export const capturePrimary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-fc-primary px-4 py-2 text-sm font-bold text-fc-on-primary enabled:hover:bg-fc-hover disabled:opacity-50';
export const captureSecondary = 'inline-flex min-h-11 items-center justify-center gap-1 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-fc-workspace disabled:opacity-50 dark:hover:bg-fc-muted';

// Native top layer keeps the editor above the video studio and other grading dialogs.
export function CaptureDialog({ title, subtitle, icon, busy, onClose, onSubmit, children, footer, error }: {
  title: string; subtitle: string; icon: ReactNode; busy: boolean; onClose: () => void;
  onSubmit: () => void; children: ReactNode; footer: ReactNode; error: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true });
    return () => el.close();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby={titleId} data-capture-dialog
      onKeyDown={e => e.stopPropagation()}
      onCancel={e => { e.preventDefault(); e.stopPropagation(); if (!busy) onClose(); }}
      className="fixed inset-0 m-auto w-[min(100vw,560px)] max-w-none rounded-2xl bg-fc-surface text-fc-text shadow-xl backdrop:bg-fc-rail/50 dark:bg-fc-rail dark:text-fc-on-primary">
      <form className="flex max-h-[min(92dvh,900px)] flex-col text-sm" aria-busy={busy}
        onSubmit={e => { e.preventDefault(); e.stopPropagation(); if (!busy) onSubmit(); }}>
        <header className="flex shrink-0 items-start gap-3 border-b border-fc-divider px-4 py-3 sm:px-6">
          <span className="mt-1 rounded-xl bg-fc-selected p-2 text-fc-primary">{icon}</span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-lg font-bold">{title}</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-fc-muted dark:text-fc-divider">{subtitle}</p>
          </div>
          <button type="button" className={captureSecondary} disabled={busy} aria-label="Đóng" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          <fieldset disabled={busy} className="grid min-w-0 gap-3 [&_label]:font-semibold">
            {children}
          </fieldset>
        </div>
        <footer className="shrink-0 space-y-2 border-t border-fc-divider px-4 py-3 sm:px-6">
          {error && <p role="alert" className="text-sm text-fc-error">{error}</p>}
          {footer}
        </footer>
      </form>
    </dialog>
  );
}
