import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export const videoTeacherButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 py-2 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fc-focus)] disabled:cursor-not-allowed disabled:opacity-55';
export const videoTeacherPrimary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--fc-ui-text)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--fc-study-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fc-focus)] disabled:cursor-not-allowed disabled:opacity-55';
export const videoTeacherInput = 'block w-full min-h-11 rounded-lg border border-[var(--fc-study-control)] bg-white px-3 py-2 text-sm text-[var(--fc-ui-text)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--fc-focus)] disabled:bg-[var(--fc-ui-paper)]';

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
      className="m-auto w-[calc(100%_-_1.5rem)] max-w-3xl max-h-[calc(100dvh_-_1.5rem)] overflow-hidden rounded-2xl border border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)] shadow-2xl backdrop:bg-fc-rail/60">
      <div className="flex max-h-[calc(100dvh_-_1.5rem)] flex-col">
        <header className="flex shrink-0 items-start justify-between gap-2 border-b border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] px-4 py-3 sm:px-6">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">Bài tập Video</p>
            <h2 id={labelId} className="mt-0.5 text-lg font-bold">{title}</h2>
            <p id={descriptionId} className="mt-0.5 text-xs leading-relaxed text-[var(--fc-ui-muted)]">{description}</p>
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
