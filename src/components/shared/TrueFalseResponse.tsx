import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { validCorrection } from '../../utils/trueFalse';

interface Props {
  label: string;
  statement: string;
  children?: ReactNode;
  picked: boolean | null;
  correction: boolean;
  rewrite: string;
  onPick: (choice: boolean) => void;
  onRewrite: (text: string) => void;
  disabled?: boolean;
  review?: boolean;
  correct?: boolean | null;
  listeningId?: string;
  fieldId?: string;
  maxLength?: number;
}

export function TrueFalseResponse({
  label, statement, children, picked, correction, rewrite, onPick, onRewrite,
  disabled, review, correct, listeningId, fieldId, maxLength,
}: Props) {
  const missing = !validCorrection(rewrite, statement);
  return (
    <>
      <div className={listeningId ? 'ltf-row-main' : 'flex flex-col sm:flex-row sm:items-center justify-between gap-3'}>
        {children}
        <div role="group" aria-label={`Chọn True hoặc False cho câu ${label}`}
          className={listeningId ? 'ltf-pills' : 'flex items-center gap-2 shrink-0'}>
          {[true, false].map(choice => {
            const selected = choice === picked;
            const graded = review && typeof correct === 'boolean';
            const state = !graded ? undefined : selected
              ? choice === correct ? 'correct-pick' : 'wrong-pick'
              : choice === correct ? 'correct-answer' : 'muted';
            const tone = state === 'correct-pick' ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
              : state === 'wrong-pick' ? 'bg-[var(--fc-study-error)] text-white border-[var(--fc-study-error)] line-through'
              : state === 'correct-answer' ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]'
              : selected ? 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]'
              : 'bg-[var(--fc-ui-surface)] text-fc-text border-[var(--fc-ui-divider)] hover:bg-fc-workspace';
            return (
              <button key={String(choice)} type="button" aria-pressed={selected} disabled={disabled || review}
                data-value={String(choice)} data-selected={selected && !graded} data-review-state={state}
                data-testid={listeningId ? `listening-tf-choice-${listeningId}-${choice}` : undefined}
                onClick={() => onPick(choice)}
                className={listeningId ? 'ltf-pill' : `inline-flex items-center justify-center gap-1 min-h-11 px-3.5 rounded-lg text-sm font-bold border transition-all ${tone}`}>
                {state === 'wrong-pick' ? <X size={14} aria-hidden /> :
                  selected || state === 'correct-answer' ? <Check size={14} aria-hidden /> : null}
                <span>{choice ? 'True' : 'False'}</span>
              </button>
            );
          })}
        </div>
      </div>
      {correction && picked === false && (
        <label className="rt-correction mt-2 grid min-w-0 gap-1 text-sm font-semibold text-[var(--fc-study-hover)]">
          Sửa lại câu {label}{!review && ' (bắt buộc)'}
          {review ? <span className="whitespace-pre-wrap break-words">{rewrite || 'Chưa sửa câu.'}</span> : (
            <>
              <textarea id={fieldId} rows={2} lang="en" required disabled={disabled} maxLength={maxLength}
                data-testid={listeningId ? `listening-tf-reason-${listeningId}` : undefined}
                className="fc-field w-full min-w-0 resize-y px-3 py-2 text-base font-normal"
                placeholder="Viết lại câu đúng bằng tiếng Anh…" value={rewrite}
                onChange={event => onRewrite(event.target.value)} />
              {missing && rewrite.trim() && <span role="alert">Hãy sửa phần sai trong câu gốc.</span>}
            </>
          )}
        </label>
      )}
    </>
  );
}
