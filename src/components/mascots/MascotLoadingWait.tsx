import { repeatMascotClip, useMascotVisibility } from './mascotVisibility';
import { useEffect, useState } from 'react';
import type { AnimationItem } from 'lottie-web';
import art from './mascot-loading-wait.webp';
import timeline from './mascot-loading-wait.json';

const LONG_WAIT_MS = 1000;

function WaitArt() {
  const [targetRef, inView, element] = useMascotVisibility(true);
  useEffect(() => {
    if (!inView) return;
    if (!element) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) return;

    let cancelled = false;
    let animation: AnimationItem | undefined;
    let cancelRepeat: (() => void) | undefined;
    function stop() {
      cancelled = true;
      cancelRepeat?.();
      element?.removeAttribute('data-wait-animated');
      animation?.destroy();
    }
    const handleMotion = () => { if (motion.matches) stop(); };
    motion.addEventListener('change', handleMotion);
    const image = new Image();
    image.src = art;
    void Promise.all([import('lottie-web/build/player/lottie_light'), image.decode()])
      .then(([{ default: player }]) => {
        if (cancelled || motion.matches) return;
        const data = structuredClone(timeline);
        data.assets[0].p = art;
        animation = player.loadAnimation({
          container: element, renderer: 'svg', animationData: data, autoplay: false, loop: false,
        });
        cancelRepeat = repeatMascotClip(animation, () => { animation?.goToAndPlay('loading-wait', true); });
        animation.addEventListener('DOMLoaded', () => {
          if (!cancelled && !motion.matches) animation?.goToAndPlay('loading-wait', true);
        });
        animation.addEventListener('drawnFrame', () => {
          if (!cancelled) element.dataset.waitAnimated = 'true';
        });
        animation.addEventListener('data_failed', stop);
      }).catch(stop);
    return () => { stop(); motion.removeEventListener('change', handleMotion); };
  }, [inView, element]);

  return <span className="group/wait relative block size-14 shrink-0 pointer-events-none" aria-hidden="true">
    <img src={art} width={480} height={480} alt="" decoding="async" draggable={false}
      className="absolute inset-0 size-full object-contain group-has-[[data-wait-animated]]/wait:invisible motion-reduce:!visible" />
    <span ref={targetRef} className="absolute inset-0 motion-reduce:hidden" />
  </span>;
}

function DelayedWait({ label }: { label: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(true), LONG_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div role="status" aria-atomic="true">
      {shown ? (
        <div data-testid="mascot-loading-wait" className="flex min-w-0 items-center gap-2.5 rounded-lg border border-[var(--atelier-rule)] bg-[var(--atelier-paper)] px-2 py-1">
          <WaitArt />
          <p className="min-w-0 text-xs font-semibold leading-relaxed text-[var(--atelier-ink)]">{label}</p>
        </div>
      ) : null}
    </div>
  );
}

/** Callers pass only a real, in-flight operation; unmounting cancels the timer and player. */
export function MascotLoadingWait({ pending, label }: { pending: boolean; label: string }) {
  return pending ? <DelayedWait label={label} /> : null;
}
