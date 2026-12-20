import { repeatMascotClip, useMascotVisibility } from './mascotVisibility';
import { useEffect } from 'react';
import type { AnimationItem } from 'lottie-web';
import { Mascot } from './Mascot';
import { getMascotMeta } from './mascotRegistry';
import { buildMascotChoreography, type MascotChoreographyKind } from './mascotChoreography';
import studyTimeline from './mascot-sprout-study-progress.json';
import roadmapTimeline from './mascot-sprout-roadmap.json';

const variants = {
  roadmap: { id: 'sprout-roadmap', character: 'sprout', state: 'roadmap', art: getMascotMeta('sprout', 'roadmap').src, timeline: roadmapTimeline, choreography: null },
  study: { id: 'sprout-study-progress', character: 'sprout', state: 'study-progress', art: getMascotMeta('sprout', 'study-progress').src, timeline: studyTimeline, choreography: null },
  notify: { id: 'alert-notify', character: 'firefly', state: 'alert-feedback', art: getMascotMeta('firefly', 'alert-feedback').src, timeline: null, choreography: 'notify' as MascotChoreographyKind },
  focus: { id: 'focus-quiet', character: 'firefly', state: 'focus-audio', art: getMascotMeta('firefly', 'focus-audio').src, timeline: null, choreography: null },
  peek: { id: 'peek-top', character: 'sprout', state: 'peek-top', art: getMascotMeta('sprout', 'peek-top').src, timeline: null, choreography: 'peek' as MascotChoreographyKind },
  avatar: { id: 'avatar-chat', character: 'sprout', state: 'avatar-hint', art: getMascotMeta('sprout', 'avatar-hint').src, timeline: null, choreography: 'avatar' as MascotChoreographyKind },
} as const;

export function ContextMascot({ kind, className, animated = true, roadmapImproved = false }: {
  kind: keyof typeof variants;
  className: string;
  animated?: boolean;
  roadmapImproved?: boolean;
}) {
  const { id, art, timeline, choreography, ...entry } = variants[kind];
  const hasMotion = Boolean(timeline || choreography);
  const [targetRef, inView, element] = useMascotVisibility(animated && hasMotion);

  useEffect(() => {
    if (!inView) return;
    if (!animated || !element || !hasMotion || !element.getClientRects().length) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) return;
    let disposed = false;
    let playing = false;
    let animation: AnimationItem | undefined;
    let cancelRepeat: (() => void) | undefined;
    const stop = () => {
      disposed = true;
      cancelRepeat?.();
      element.removeAttribute('data-lottie-ready');
      animation?.destroy();
      animation = undefined;
    };
    const reduce = () => { if (motion.matches) stop(); };
    motion.addEventListener('change', reduce);
    const image = new Image();
    image.src = art;
    void Promise.all([import('lottie-web/build/player/lottie_light'), image.decode()])
      .then(([{ default: player }]) => {
        if (disposed || motion.matches || !element.getClientRects().length) return;
        const animationData = choreography
          ? buildMascotChoreography(choreography, art)
          : (() => {
              const data = kind === 'roadmap' && !roadmapImproved
                ? structuredClone({ ...roadmapTimeline, layers: roadmapTimeline.layers.filter(({ nm }) => nm !== 'Progress blink') })
                : structuredClone(timeline!);
              data.assets[0].p = art;
              return data;
            })();
        animation = player.loadAnimation({
          container: element, renderer: 'svg', animationData, autoplay: false, loop: false,
        });
        cancelRepeat = repeatMascotClip(animation, () => { animation?.goToAndPlay(id, true); });
        animation.addEventListener('DOMLoaded', () => {
          if (disposed || motion.matches) return;
          playing = true;
          animation?.goToAndPlay(id, true);
        });
        animation.addEventListener('drawnFrame', () => {
          if (!disposed && playing) element.dataset.lottieReady = 'true';
        });
        animation.addEventListener('data_failed', stop);
      }).catch(stop);
    return () => { stop(); motion.removeEventListener('change', reduce); };
  }, [animated, art, id, timeline, choreography, hasMotion, inView, element, kind, roadmapImproved]);

  return <span data-testid={`mascot-${id}`} className={`group/context-mascot relative shrink-0 pointer-events-none ${className}`} aria-hidden="true">
    <Mascot {...entry} decorative animated={false} hideOnMobile={false} sizeClass="size-full"
      wrapperClassName="!absolute inset-0 group-has-[[data-lottie-ready]]/context-mascot:invisible motion-reduce:!visible" />
    {animated && hasMotion && <span ref={targetRef} className="absolute inset-0 overflow-hidden motion-reduce:hidden" />}
  </span>;
}
