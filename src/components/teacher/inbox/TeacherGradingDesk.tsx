import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, FileCheck2 } from 'lucide-react';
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

const focusable = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

export function TeacherGradingDesk({
  scopeLabel, returnLabel, currentKey, queue, queueLabel, resolveSkill, resolveStatus, busy, suspended,
  onPick, onBack, children,
}: TeacherGradingDeskProps) {
  const title = useId();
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
            <span className="atelier-monogram !bg-[var(--atelier-citrus)] !text-[var(--atelier-ink)]">EC</span>
            <span className="text-xs font-bold">English Coach Studio</span>
          </span>
          <h2 id={title} ref={heading} tabIndex={-1} className="text-base font-semibold sm:text-xl">Bàn chấm bài</h2>
          <span className="hidden min-w-0 truncate text-xs text-[var(--atelier-on-dark-muted)] md:inline" title={scopeLabel}>{scopeLabel}</span>
        </div>
        <button type="button" disabled={busy} onClick={onBack}
          className="atelier-button inline-flex items-center gap-2 px-3 text-xs" aria-label={`Quay lại ${returnLabel.toLocaleLowerCase('vi')}`}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0" /> {returnLabel}
        </button>
      </header>
      <div className="grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(14rem,27%)_minmax(0,1fr)]">
        <aside className="hidden min-h-0 overflow-auto border-r border-[var(--atelier-rule)] bg-[var(--atelier-sky-soft)] px-4 py-5 lg:block xl:px-6"
          aria-label="Hàng đợi đang lọc" data-testid="teacher-grading-rail">
          <h3 className="atelier-heading">Hàng đợi</h3>
          <p className="mb-4 mt-1 text-sm text-[var(--atelier-muted)]">{queueLabel}</p>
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
        <div className="min-h-0 min-w-0 overflow-auto overscroll-contain" data-testid="teacher-grading-content">{children}</div>
      </div>
    </section>
  );
}
