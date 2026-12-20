import type { ReactNode } from 'react';
import { CircleCheck, Square, SquareCheck, XCircle } from 'lucide-react';

type Props = {
  label: string;
  children?: ReactNode;
  selected: boolean;
  multiple?: boolean;
  disabled?: boolean;
  outcome?: 'correct' | 'wrong' | 'neutral';
  onSelect: () => void;
};

export function ExerciseChoice({ label, children, selected, multiple, disabled, outcome, onSelect }: Props) {
  const Box = selected ? SquareCheck : Square;
  return (
    <button
      type="button"
      className="exercise-choice"
      aria-pressed={selected}
      data-outcome={outcome}
      disabled={disabled}
      onClick={onSelect}
    >
      {multiple && <Box size={22} aria-hidden="true" />}
      <span className={multiple ? 'font-semibold' : 'exercise-letter'}>{label}{multiple && '.'}</span>
      {children && <span className="min-w-0 flex-1">{children}</span>}
      {outcome === 'correct' && <CircleCheck className="ml-auto shrink-0" size={20} aria-label="Đáp án đúng" />}
      {outcome === 'wrong' && <XCircle className="ml-auto shrink-0" size={20} aria-label="Đáp án sai" />}
      {!outcome && !multiple && selected && (
        <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[var(--atelier-accent)]">
          <span>Đang chọn</span>
          <span
            aria-hidden="true"
            className="inline-flex size-4 items-center justify-center rounded-full border-2 border-[var(--atelier-accent)]"
          >
            <span className="size-2 rounded-full bg-[var(--atelier-accent)]" />
          </span>
        </span>
      )}
      {!outcome && !multiple && !selected && (
        <span
          aria-hidden="true"
          className="ml-auto size-4 shrink-0 rounded-full border border-[var(--atelier-border-input)]"
        />
      )}
    </button>
  );
}
