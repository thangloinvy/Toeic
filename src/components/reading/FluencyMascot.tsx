import trio from './fluency-mascot-trio.webp';
import domStates from './fluency-mascot-dom-states.webp';
import tiaStates from './fluency-mascot-tia-states.webp';
import './fluencyMascot.css';
type MascotProps =
  | { variant: 'welcome'; state?: never }
  | { variant: 'reading'; state?: 'shelf' | 'next' | 'waiting' }
  | { variant: 'milestone'; state?: 'receipt' | 'chapter' | 'book' };

const stateFrame = { shelf: 0, next: 1, waiting: 2, receipt: 0, chapter: 1, book: 2 } as const;

export function FluencyMascot({ variant, state }: MascotProps) {
  const frame = state ? stateFrame[state] : variant === 'welcome' ? 1 : variant === 'reading' ? 0 : 2;
  const image = !state ? trio : variant === 'reading' ? domStates : tiaStates;
  return (
    <span aria-hidden="true" className={`fluency-mascot fluency-mascot--${variant}`} data-fluency-mascot={variant} data-mascot-state={state}>
      <img src={image} style={{ left: `${frame * -100}%` }} alt="" width={960} height={640} loading="lazy" decoding="async" draggable={false} />
    </span>
  );
}
