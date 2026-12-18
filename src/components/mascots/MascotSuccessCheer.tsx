import { useEffect, useRef } from 'react';
import type { AnimationItem } from 'lottie-web';
import art from './mascot-success-cheer.webp';
import './mascotSuccessCheer.css';

// Mount only for a completion acknowledged in the current interaction, not for saved history.
export function MascotSuccessCheer() {
  const target = useRef<HTMLSpanElement>(null);
  const played = useRef(false);

  useEffect(() => {
    const element = target.current;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!element || motion.matches || played.current) return;
    let disposed = false;
    let clip: AnimationItem | undefined;
    const stop = () => {
      disposed = true;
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
      if (disposed || motion.matches || played.current) return;
      const animationData = structuredClone(template);
      animationData.assets[0].p = art;
      clip = player.loadAnimation({
        container: element, renderer: 'svg', autoplay: false, loop: false, animationData,
      });
      clip.addEventListener('DOMLoaded', () => {
        if (disposed || motion.matches || played.current) return;
        played.current = true;
        clip?.goToAndPlay('success-cheer', true);
      });
      clip.addEventListener('drawnFrame', () => {
        if (!disposed && played.current) element.dataset.lottieReady = 'true';
      });
    }).catch(stop);

    return () => { stop(); motion.removeEventListener('change', reduce); };
  }, []);

  return <span className="mascot-success-cheer" aria-hidden="true" data-testid="mascot-success-cheer">
    <img src={art} width={480} height={480} alt="" decoding="async" draggable={false} />
    <span className="mascot-success-cheer__player" ref={target} />
  </span>;
}
