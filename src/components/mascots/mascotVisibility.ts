import { useEffect, useState } from 'react';
import type { AnimationItem } from 'lottie-web';

export const MASCOT_REST_MS = 2_000;

export function useMascotVisibility(enabled = true) {
  const [element, ref] = useState<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!element || !enabled) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let inView = false;
    const sync = () => setVisible(inView && !document.hidden && !motion.matches);
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio >= .25;
      sync();
    }, { threshold: .25 });
    observer.observe(element);
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', sync);
    };
  }, [element, enabled]);
  return [ref, enabled && visible, element] as const;
}

/** Attach once to a non-looping player; its final frame holds during the pause. */
export function repeatMascotClip(clip: AnimationItem, start: () => void) {
  let timer: number | undefined;
  const onComplete = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(start, MASCOT_REST_MS);
  };
  clip.addEventListener('complete', onComplete);
  return () => {
    window.clearTimeout(timer);
    clip.removeEventListener('complete', onComplete);
  };
}
