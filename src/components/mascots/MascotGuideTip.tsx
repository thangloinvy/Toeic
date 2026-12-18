import { repeatMascotClip, useMascotVisibility } from './mascotVisibility';
import { useEffect } from 'react';
import type { AnimationItem } from 'lottie-web';
import { Mascot } from './Mascot';
import art from './mascot-guide-tip.webp';
import timeline from './mascot-guide-tip.json';

// The callers mount this only after the learner opens an existing hint.
export function MascotGuideTip({ animated = true }: { animated?: boolean } = {}) {
  const [targetRef, inView, element] = useMascotVisibility(animated);

  useEffect(() => {
    if (!inView) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!animated || !element || motion.matches) return;
    let disposed = false;
    let playing = false;
    let animation: AnimationItem | undefined;
    let cancelRepeat: (() => void) | undefined;
    const stop = () => {
      disposed = true;
      cancelRepeat?.();
      element.removeAttribute('data-lottie-ready');
      animation?.destroy();
    };
    const reduce = () => { if (motion.matches) stop(); };
    motion.addEventListener('change', reduce);
    const image = new Image();
    image.src = art;
    void Promise.all([import('lottie-web/build/player/lottie_light'), image.decode()])
      .then(([{ default: player }]) => {
        if (disposed || motion.matches) return;
        const animationData = structuredClone(timeline);
        animationData.assets[0].p = art;
        animation = player.loadAnimation({
          container: element, renderer: 'svg', animationData, autoplay: false, loop: false,
        });
        cancelRepeat = repeatMascotClip(animation, () => { animation?.goToAndPlay('guide-tip', true); });
        animation.addEventListener('DOMLoaded', () => {
          if (disposed || motion.matches) return;
          playing = true;
          animation?.goToAndPlay('guide-tip', true);
        });
        animation.addEventListener('drawnFrame', () => {
          if (!disposed && playing) element.dataset.lottieReady = 'true';
        });
        animation.addEventListener('data_failed', stop);
      }).catch(stop);
    return () => { stop(); motion.removeEventListener('change', reduce); };
  }, [animated, inView, element]);

  return <span data-testid="mascot-guide-tip" className="group/tip relative block size-14 shrink-0 pointer-events-none sm:size-16" aria-hidden="true">
    <Mascot character="firefly" state="explain-tip" decorative animated={false} sizeClass="size-full"
      wrapperClassName="!absolute inset-0 group-has-[[data-lottie-ready]]/tip:invisible motion-reduce:!visible" />
    {animated && <span ref={targetRef} className="absolute inset-0 motion-reduce:hidden" />}
  </span>;
}
