import trio from './fluency-mascot-trio.webp';
import './fluencyMascot.css';
type Mascot = 'welcome' | 'reading' | 'milestone';

export function FluencyMascot({ variant }: { variant: Mascot }) {
  return (
    <span aria-hidden="true" className={`fluency-mascot fluency-mascot--${variant}`} data-fluency-mascot={variant}>
      <img src={trio} alt="" width={960} height={640} loading="lazy" decoding="async" draggable={false} />
    </span>
  );
}
