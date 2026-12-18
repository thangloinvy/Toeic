import { repeatMascotClip, useMascotVisibility } from './mascotVisibility';
import { useEffect } from 'react';
import type { AnimationItem } from 'lottie-web';
import art from './mascot-success-cheer.webp';
import './mascotSuccessCheer.css';

// Mount only for a completion acknowledged in the current interaction, not for saved history.
export function MascotSuccessCheer() {
  const [targetRef, inView, element] = useMascotVisibility(true);

  useEffect(() => {
    if (!inView) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!element || motion.matches) return;
    let disposed = false;
    let playing = false;
    let clip: AnimationItem | undefined;
    let cancelRepeat: (() => void) | undefined;
    const stop = () => {
      disposed = true;
      cancelRepeat?.();
      element.removeAttribute('data-lottie-ready');
      clip?.destroy();
    };
    const reduce = () => { if (motion.matches) stop(); };
    motion.addEventListener('change', reduce);

    const image = new Image();
    image.src = art;
    void Promise.all([
      import('lottie-web/build/player/lottie_light'),
      import('./mascot-success-cheer.json'),
      image.decode(),
    ]).then(([{ default: player }, { default: template }]) => {
      if (disposed || motion.matches) return;
      const animationData = structuredClone(template);
      animationData.assets[0].p = art;
      clip = player.loadAnimation({
        container: element, renderer: 'svg', autoplay: false, loop: false, animationData,
      });
      cancelRepeat = repeatMascotClip(clip, () => { clip?.goToAndPlay('success-cheer', true); });
      clip.addEventListener('DOMLoaded', () => {
        if (disposed || motion.matches) return;
        playing = true;
        clip?.goToAndPlay('success-cheer', true);
      });
      clip.addEventListener('drawnFrame', () => {
        if (!disposed && playing) element.dataset.lottieReady = 'true';
      });
    }).catch(stop);

    return () => { stop(); motion.removeEventListener('change', reduce); };
  }, [inView, element]);

  return <span className="mascot-success-cheer" aria-hidden="true" data-testid="mascot-success-cheer">
    <img src={art} width={480} height={480} alt="" decoding="async" draggable={false} />
    <span className="mascot-success-cheer__player" ref={targetRef} />
  </span>;
}
