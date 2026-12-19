import type { ReactNode } from 'react';
import { Check, CircleCheck, Square, SquareCheck, XCircle } from 'lucide-react';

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
      {children && <span className="min-w-0">{children}</span>}
      {outcome === 'correct' && <CircleCheck className="ml-auto" size={20} aria-label="Đáp án đúng" />}
      {outcome === 'wrong' && <XCircle className="ml-auto" size={20} aria-label="Đáp án sai" />}
      {!outcome && !multiple && selected && <Check size={19} className="ml-auto" aria-hidden="true" />}
    </button>
  );
}
