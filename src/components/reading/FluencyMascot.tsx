import { useState } from 'react';
import sproutWelcome from '../mascots/mascot-hero-welcome.webp';
import sproutRelaxed from '../mascots/mascot-empty-relaxed.webp';
import { MascotMotion } from '../mascots/MascotMotion';
import type { MascotChoreographyKind } from '../mascots/mascotChoreography';
import domStates from './fluency-mascot-dom-states.webp';
import tiaStates from './fluency-mascot-tia-states.webp';
import './fluencyMascot.css';

type MascotProps =
  | { variant: 'welcome' | 'relaxed'; state?: never }
  | { variant: 'reading'; state?: 'shelf' | 'next' | 'waiting' }
  | { variant: 'milestone'; state?: 'receipt' | 'chapter' | 'book' };

const stateFrame = { shelf: 0, next: 1, waiting: 2, receipt: 0, chapter: 1, book: 2 } as const;

function resolveChoreography({ variant, state }: MascotProps): MascotChoreographyKind {
  if (variant === 'relaxed') return 'relaxed';
  if (variant === 'welcome') return 'welcome';
  if (variant === 'reading') {
    return state === 'next' ? 'reading-next' : state === 'waiting' ? 'reading-waiting' : 'reading-shelf';
  }
  return state === 'book' ? 'milestone-book' : state === 'chapter' ? 'milestone-chapter' : 'milestone-receipt';
}

export function FluencyMascot(props: MascotProps) {
  const { variant, state } = props;
  const [waveTick, setWaveTick] = useState(0);
  const triggerWave = () => setWaveTick((n) => n + 1);
  const cell = state ? stateFrame[state] : 0;
  const isSprout = variant === 'welcome' || variant === 'relaxed';
  const cells = isSprout ? 1 : 3;
  const image = variant === 'welcome' ? sproutWelcome : variant === 'relaxed' ? sproutRelaxed
    : variant === 'reading' ? domStates : tiaStates;
  const width = variant === 'welcome' ? 600 : variant === 'relaxed' ? 480 : 960;
  const height = isSprout ? width : 640;
  const signal = waveTick > 0 ? `${state ?? variant}-${waveTick}` : state;
  const choreography = resolveChoreography(props);
  return (
    <span aria-hidden="true" className={`fluency-mascot fluency-mascot--${variant}`} data-fluency-mascot={variant} data-mascot-state={state}
      onPointerEnter={triggerWave} onClick={triggerWave}>
      <span className="fluency-mascot-portrait" style={{ aspectRatio: `${width / cells} / ${height}` }}>
        <img src={image} style={{ left: `${cell * -100}%`, width: `${cells * 100}%` }} alt="" width={width} height={height} decoding="async" draggable={false} />
        <MascotMotion url={image} width={width} height={height} cells={cells} cell={cell} signal={signal}
          choreography={choreography}
          gesture={variant === 'milestone' ? 'cheer' : variant === 'relaxed' || state === 'waiting' ? 'relax' : variant === 'reading' ? 'guide' : 'welcome'} />
      </span>
    </span>
  );
}
