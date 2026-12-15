import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export const videoTeacherButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--atelier-rule)] bg-white px-3 py-2 text-sm font-semibold text-[var(--atelier-ink)] hover:bg-[var(--atelier-inset)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--atelier-focus)] disabled:cursor-not-allowed disabled:opacity-55';
export const videoTeacherPrimary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--atelier-ink)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--atelier-action-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--atelier-focus)] disabled:cursor-not-allowed disabled:opacity-55';
export const videoTeacherInput = 'block w-full min-h-11 rounded-lg border border-[var(--atelier-control)] bg-white px-3 py-2 text-sm text-[var(--atelier-ink)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--atelier-focus)] disabled:bg-[var(--atelier-paper)]';

export function TeacherVideoDialog({ title, description, onDismiss, busy, children }: {
  title: string;
  description: string;
  onDismiss: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const labelId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  return (
    <dialog ref={dialogRef} aria-labelledby={labelId} aria-describedby={descriptionId}
      onCancel={event => { event.preventDefault(); onDismiss(); }}
      className="m-auto w-[calc(100%_-_1.5rem)] max-w-3xl max-h-[calc(100dvh_-_1.5rem)] overflow-hidden rounded-2xl border border-[var(--atelier-rule)] bg-white text-[var(--atelier-ink)] shadow-2xl backdrop:bg-slate-950/60">
      <div className="flex max-h-[calc(100dvh_-_1.5rem)] flex-col">
        <header className="flex shrink-0 items-start justify-between gap-2 border-b border-[var(--atelier-rule)] bg-[var(--atelier-paper)] px-4 py-3 sm:px-6">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--atelier-muted)]">Bài tập Video</p>
            <h2 id={labelId} className="mt-0.5 text-lg font-bold">{title}</h2>
            <p id={descriptionId} className="mt-0.5 text-xs leading-relaxed text-[var(--atelier-muted)]">{description}</p>
          </div>
          <button type="button" disabled={busy} aria-label="Đóng" onClick={onDismiss} className={`${videoTeacherButton} min-w-11 shrink-0 px-2`}>
            <X aria-hidden="true" className="size-4" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
