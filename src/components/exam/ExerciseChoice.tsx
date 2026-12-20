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
        <span className="ml-auto inline-flex shrink-0 items-center">
          <span className="sr-only">Đang chọn</span>
          <span
            aria-hidden="true"
            className="inline-flex size-5 items-center justify-center rounded-full border-2 border-[var(--fc-study-primary)] bg-white"
          >
            <span className="fc-radio-dot-active size-2.5 rounded-full bg-[var(--fc-study-primary)]" />
          </span>
        </span>
      )}
      {!outcome && !multiple && !selected && (
        <span
          aria-hidden="true"
          className="ml-auto size-5 shrink-0 rounded-full border-[1.5px] border-[var(--atelier-border-input)] bg-white"
        />
      )}
    </button>
  );
}
