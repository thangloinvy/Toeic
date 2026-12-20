import { repeatMascotClip, useMascotVisibility } from './mascotVisibility';
import { useEffect, useRef } from 'react';
import type { AnimationItem } from 'lottie-web';
import { loginPerformance } from './loginPerformance';
import { buildMascotChoreography, type MascotChoreographyKind } from './mascotChoreography';

type Gesture = 'welcome' | 'guide' | 'relax' | 'cheer';
type Art = { url: string; width: number; height: number; cells?: number; cell?: number };

const point = (...k: number[]) => ({ a: 0, k });
const ease = { i: { x: 0.42, y: 1 }, o: { x: 0.24, y: 0 } };
const keys = (frames: [number, ...number[]][]) => ({
  a: 1, k: frames.map(([t, ...s]) => ({ t, s, ...ease })),
});

function timeline(art: Art, gesture: Gesture) {
  const w = art.width / (art.cells ?? 1);
  const h = art.height;
  const cell = art.cell ?? 0;
  const x = w / 2;
  const y = h * .84;
  const isPinTrio = art.width === 864 && art.cells === 3;
  const fromX = isPinTrio ? (cell - 1) * w * .22 : 0;
  const delay = isPinTrio ? 3 * cell : 0;
  const lift = h * (gesture === 'cheer' ? .075 : gesture === 'relax' ? .032 : .055);
  const tilt = gesture === 'cheer' ? 6.5 : gesture === 'relax' ? 3 : 5;
  const baseScale = gesture === 'cheer' ? 94 : 95;
  return {
    v: '5.13.0', fr: 30, ip: 0, op: 95, w, h, nm: gesture,
    assets: [{ id: 'art', w: art.width, h, u: '', p: art.url, e: 1 }],
    layers: [{
      ty: 2, ind: 1, refId: 'art', ip: 0, op: 95, st: 0, sr: 1,
      ks: {
        a: point(x + w * cell, y, 0),
        p: keys([[0, x + fromX, y + (isPinTrio ? h * .08 : h * .015), 0], [10 + delay, x, y - lift, 0],
          [20 + delay, x, y + h * .008, 0], [30 + delay, x, y - lift * .42, 0], [40 + delay, x, y, 0],
          [46, x, y, 0], [48, x, y, 0], [58, x, y - lift * 1.05, 0],
          [67, x, y + h * .008, 0], [76, x, y - lift * .45, 0], [88, x, y, 0], [94, x, y, 0]]),
        s: keys([[0, baseScale + 2, baseScale - 2, 100], [10 + delay, baseScale - 2.5, baseScale + 3.5, 100],
          [20 + delay, baseScale + 2, baseScale - 2, 100], [34 + delay, baseScale, baseScale, 100],
          [46, baseScale, baseScale, 100], [48, baseScale, baseScale, 100],
          [58, baseScale - 3, baseScale + 4, 100], [67, baseScale + 2.5, baseScale - 2.5, 100],
          [80, baseScale, baseScale, 100], [94, baseScale, baseScale, 100]]),
        o: isPinTrio ? keys([[0, 0], [delay + 6, 100]]) : point(100),
        r: keys([[0, isPinTrio ? (cell - 1) * 8 : 0], [10 + delay, -tilt],
          [20 + delay, tilt * .55], [32 + delay, -tilt * .25], [40 + delay, 0], [46, 0],
          [48, 0], [58, -tilt], [67, tilt * .7], [76, -tilt * .35], [88, 0], [94, 0]]),
      },
    }],
  };
}

// The still remains visible without motion or if the network/player fails.
export function MascotMotion({ url, width, height, cells = 1, cell = 0, gesture, signal, extraClass, articulated = false, choreography }: Art & {
  gesture: Gesture;
  signal?: string | number;
  extraClass?: string;
  articulated?: boolean;
  choreography?: MascotChoreographyKind;
}) {
  const [observe, inView, element] = useMascotVisibility();
  const active = useRef<AnimationItem | null>(null);
  const lastSignal = useRef(signal);

  useEffect(() => {
    if (!element || !inView) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let revision = 0;
    let cancelRepeat: (() => void) | undefined;
    const stop = () => {
      revision++;
      cancelRepeat?.();
      cancelRepeat = undefined;
      element.removeAttribute('data-lottie-ready');
      active.current?.destroy();
      active.current = null;
    };
    const setup = () => {
      stop();
      if (motion.matches) return;
      const id = revision;
      const image = new Image();
      image.src = url;
      void Promise.all([import('lottie-web/build/player/lottie_light'), image.decode()]).then(([module]) => {
        if (id !== revision || !element.isConnected) return;
        const clip = module.default.loadAnimation({
          container: element, renderer: 'svg', loop: false, autoplay: false,
          animationData: choreography
            ? buildMascotChoreography(choreography, url)
            : articulated ? loginPerformance(url, width, height, cell, cells) : timeline({ url, width, height, cells, cell }, gesture),
          rendererSettings: { progressiveLoad: false },
        });
        active.current = clip;
        const play = () => {
          if (choreography) clip.goToAndPlay(0, true);
          else clip.playSegments(articulated ? [0, 47] : [0, 46], true);
        };
        cancelRepeat = repeatMascotClip(clip, play);
        clip.addEventListener('DOMLoaded', () => {
          if (id !== revision) return;
          play();
        });
        clip.addEventListener('drawnFrame', () => {
          if (id === revision) element.dataset.lottieReady = 'true';
        });
        if (articulated || choreography) {
          clip.addEventListener('data_failed', () => { if (id === revision) stop(); });
        }
      }).catch(() => { if (id === revision) stop(); });
    };
    setup();
    motion.addEventListener('change', setup);
    return () => { motion.removeEventListener('change', setup); stop(); };
  }, [url, width, height, cells, cell, gesture, articulated, choreography, inView, element]);

  useEffect(() => {
    if (signal !== lastSignal.current && signal) {
      if (choreography) active.current?.goToAndPlay(0, true);
      else if (!articulated) active.current?.playSegments([48, 94], true);
    }
    lastSignal.current = signal;
  }, [signal, articulated, choreography]);

  return <span className={extraClass ? `mascot-motion ${extraClass}` : 'mascot-motion'} aria-hidden="true" ref={observe} />;
}
