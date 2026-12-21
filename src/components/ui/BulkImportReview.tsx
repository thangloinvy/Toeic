import { useId } from 'react';
import { AlertTriangle, ArrowDown } from 'lucide-react';

export interface ImportIssue {
  id: string;
  message: string;
  targetId?: string;
  onJump?: () => void;
}

export function focusImportField(id: string) {
  window.requestAnimationFrame(() => {
    const field = document.getElementById(id);
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  });
}

// Lucian #244: summarize existing import validations without changing their gates.
export function ImportIssueSummary({ issues, title = 'Mục cần kiểm tra' }: {
  issues: readonly ImportIssue[];
  title?: string;
}) {
  const heading = useId();
  if (!issues.length) return null;
  return (
    <section data-testid="import-issue-summary" aria-labelledby={heading}
      className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)] px-3 py-2.5 text-[var(--fc-ui-text)]">
      <h4 id={heading} className="flex items-center gap-2 text-sm font-bold">
        <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--fc-study-pending)]" aria-hidden="true" /> {title} · {issues.length}
      </h4>
      <ul className="mt-1 max-h-48 overflow-y-auto divide-y divide-[var(--fc-ui-divider)]">
        {issues.map(({ id, message, targetId, onJump }) => (
          <li key={id} className="text-xs [overflow-wrap:anywhere]">
            {targetId ? (
              <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 px-1 text-left font-semibold underline underline-offset-2"
                onClick={() => { onJump?.(); focusImportField(targetId); }}>
                <span>{message}</span><ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
            ) : <p className="py-2">{message}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function importAnswerText(value: unknown, empty = 'Không có đáp án tự chấm'): string {
  if (value == null || value === '') return empty;
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2) ?? empty;
}

// Lucian #127: compare actual source and planned result; never synthesize an "original".
export function ImportAnswerComparison({ source, sourceLabel, result, resultLabel = 'Đáp án sẽ áp dụng', note }: {
  source: string;
  sourceLabel: string;
  result: string;
  resultLabel?: string;
  note?: string;
}) {
  return (
    <div data-testid="import-answer-compare" className="min-w-0 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] p-2.5">
      {note ? <p className="mb-2 text-xs text-[var(--fc-ui-muted)]">{note}</p> : null}
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        {[{ label: sourceLabel, content: source || 'Không có đoạn nguồn để đối chiếu.' }, { label: resultLabel, content: result }].map((pane) => (
          <section key={pane.label} aria-label={pane.label} className="min-w-0 rounded-md bg-[var(--fc-study-workspace)] px-2 py-1.5">
            <h5 className="text-xs font-bold text-[var(--fc-ui-text)]">{pane.label}</h5>
            <pre tabIndex={0} className="mt-1 max-h-44 overflow-auto whitespace-pre-wrap text-xs leading-5 text-[var(--fc-ui-text)] [overflow-wrap:anywhere]">{pane.content}</pre>
          </section>
        ))}
      </div>
    </div>
  );
}
