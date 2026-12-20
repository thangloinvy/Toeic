import { repeatMascotClip, useMascotVisibility } from './mascotVisibility';
import { useEffect } from 'react';
import type { AnimationItem } from 'lottie-web';
import missing from './firefly-not-found.webp';
import offline from './firefly-offline.webp?inline';
import timeout from './firefly-timeout.webp';
import { buildMascotChoreography } from './mascotChoreography';
import './fireflyRecovery.css';

export type FireflyRecoveryKind = 'not-found' | 'offline' | 'timeout';
const art = { 'not-found': missing, offline, timeout };
const artSize: Record<FireflyRecoveryKind, number> = { 'not-found': 480, offline: 160, timeout: 480 };

function RecoveryPose({ kind }: { kind: FireflyRecoveryKind }) {
  const [targetRef, inView, element] = useMascotVisibility(true);
  const url = art[kind];
  const size = artSize[kind];

  useEffect(() => {
    if (!inView) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!element || motion.matches) return;
    let cancelled = false;
    let playing = false;
    let clip: AnimationItem | undefined;
    let cancelRepeat: (() => void) | undefined;
    const stop = () => {
      cancelled = true;
      cancelRepeat?.();
      element.removeAttribute('data-firefly-animated');
      clip?.destroy();
    };
    const onMotion = () => { if (motion.matches) stop(); };
    motion.addEventListener('change', onMotion);
    const image = new Image();
    image.src = url;
    void Promise.all([import('lottie-web/build/player/lottie_light'), image.decode()])
      .then(([{ default: player }]) => {
        if (cancelled || motion.matches) return;
        const animationData = buildMascotChoreography(kind, url);
        clip = player.loadAnimation({
          container: element, renderer: 'svg', animationData, loop: false, autoplay: false,
        });
        cancelRepeat = repeatMascotClip(clip, () => { clip?.goToAndPlay('recover', true); });
        clip.addEventListener('DOMLoaded', () => {
          if (cancelled || motion.matches) return;
          playing = true;
          clip?.goToAndPlay('recover', true);
        });
        clip.addEventListener('drawnFrame', () => {
          if (!cancelled && playing) element.dataset.fireflyAnimated = 'true';
        });
        clip.addEventListener('data_failed', stop);
      }).catch(stop);
    return () => { stop(); motion.removeEventListener('change', onMotion); };
  }, [kind, url, inView, element]);

  return <span className="recovery-firefly" data-firefly={kind} aria-hidden="true">
    <img src={url} width={size} height={size} alt="" decoding="async" draggable={false} />
    <span className="recovery-firefly__player" ref={targetRef} />
  </span>;
}

export function RecoveryFirefly({ kind }: { kind: FireflyRecoveryKind }) {
  return <RecoveryPose key={kind} kind={kind} />;
}
