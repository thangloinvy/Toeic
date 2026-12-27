import { useMascotVisibility } from './mascotVisibility';
import { useEffect, useRef } from 'react';
import type { AnimationItem } from 'lottie-web';
import art from './mascot-success-cheer.webp';
import './mascotSuccessCheer.css';

// Mount only for a completion acknowledged in the current interaction, not for saved history.
export function MascotSuccessCheer() {
  const [targetRef, inView, element] = useMascotVisibility(true);

  // A receipt plays once, even if visibility or the motion preference changes.
  const played = useRef(false);
  useEffect(() => {
    if (!inView || played.current) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!element || motion.matches) return;
    let disposed = false;
    let playing = false;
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
      import('./mascotChoreography'),
      image.decode(),
    ]).then(([{ default: player }, { buildMascotChoreography }]) => {
      if (disposed || motion.matches) return;
      const animationData = buildMascotChoreography('success-cheer', art);
      clip = player.loadAnimation({
        container: element, renderer: 'svg', autoplay: false, loop: false, animationData,
      });
      clip.addEventListener('DOMLoaded', () => {
        if (disposed || motion.matches) return;
        played.current = true;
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
