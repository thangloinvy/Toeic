import { useEffect, useRef } from 'react';
import type { AnimationItem } from 'lottie-web';
import art from './mascot-guide-tip.webp';
import timeline from './mascot-guide-tip.json';

// The callers mount this only after the learner opens an existing hint.
export function MascotGuideTip() {
  const target = useRef<HTMLSpanElement>(null);
  const played = useRef(false);

  useEffect(() => {
    const element = target.current;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!element || motion.matches || played.current) return;
    let disposed = false;
    let animation: AnimationItem | undefined;
    const stop = () => {
      disposed = true;
      element.removeAttribute('data-lottie-ready');
      animation?.destroy();
    };
    const reduce = () => { if (motion.matches) stop(); };
    motion.addEventListener('change', reduce);
    const image = new Image();
    image.src = art;
    void Promise.all([import('lottie-web/build/player/lottie_light'), image.decode()])
      .then(([{ default: player }]) => {
        if (disposed || played.current || motion.matches) return;
        const animationData = structuredClone(timeline);
        animationData.assets[0].p = art;
        animation = player.loadAnimation({
          container: element, renderer: 'svg', animationData, autoplay: false, loop: false,
        });
        animation.addEventListener('DOMLoaded', () => {
          if (disposed || played.current || motion.matches) return;
          played.current = true;
          animation?.goToAndPlay('guide-tip', true);
        });
        animation.addEventListener('drawnFrame', () => {
          if (!disposed && played.current) element.dataset.lottieReady = 'true';
        });
        animation.addEventListener('data_failed', stop);
      }).catch(stop);
    return () => { stop(); motion.removeEventListener('change', reduce); };
  }, []);

  return <span data-testid="mascot-guide-tip" className="group/tip relative block size-14 shrink-0 pointer-events-none sm:size-16" aria-hidden="true">
    <img src={art} width={280} height={280} alt="" decoding="async" draggable={false}
      className="absolute inset-0 size-full object-contain group-has-[[data-lottie-ready]]/tip:invisible motion-reduce:!visible" />
    <span ref={target} className="absolute inset-0 motion-reduce:hidden" />
  </span>;
}
