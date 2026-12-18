import { useEffect, useRef } from 'react';
import type { AnimationItem } from 'lottie-web';
import { Mascot } from './Mascot';
import { getMascotMeta } from './mascotRegistry';
import alertTimeline from './mascot-alert-notify.json';
import peekTimeline from './mascot-peek-top.json';
import studyTimeline from './mascot-sprout-study-progress.json';
import roadmapTimeline from './mascot-sprout-roadmap.json';

const variants = {
  roadmap: { id: 'sprout-roadmap', character: 'sprout', state: 'roadmap', art: getMascotMeta('sprout', 'roadmap').src, timeline: roadmapTimeline },
  study: { id: 'sprout-study-progress', character: 'sprout', state: 'study-progress', art: getMascotMeta('sprout', 'study-progress').src, timeline: studyTimeline },
  notify: { id: 'alert-notify', character: 'firefly', state: 'alert-feedback', art: getMascotMeta('firefly', 'alert-feedback').src, timeline: alertTimeline },
  focus: { id: 'focus-quiet', character: 'firefly', state: 'focus-audio', art: getMascotMeta('firefly', 'focus-audio').src, timeline: null },
  peek: { id: 'peek-top', character: 'sprout', state: 'peek-top', art: getMascotMeta('sprout', 'peek-top').src, timeline: peekTimeline },
  avatar: { id: 'avatar-chat', character: 'sprout', state: 'avatar-hint', art: getMascotMeta('sprout', 'avatar-hint').src, timeline: null },
} as const;

export function ContextMascot({ kind, className, animated = true }: {
  kind: keyof typeof variants;
  className: string;
  animated?: boolean;
}) {
  const { id, art, timeline, ...entry } = variants[kind];
  const target = useRef<HTMLSpanElement>(null);
  const played = useRef(false);

  useEffect(() => {
    const element = target.current;
    if (!animated || !element || !timeline || played.current || !element.getClientRects().length) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) return;
    let disposed = false;
    let animation: AnimationItem | undefined;
    const stop = () => {
      disposed = true;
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
        if (disposed || played.current || motion.matches || !element.getClientRects().length) return;
        const animationData = structuredClone(timeline);
        animationData.assets[0].p = art;
        animation = player.loadAnimation({
          container: element, renderer: 'svg', animationData, autoplay: false, loop: false,
        });
        animation.addEventListener('DOMLoaded', () => {
          if (disposed || played.current || motion.matches) return;
          played.current = true;
          animation?.goToAndPlay(id, true);
        });
        animation.addEventListener('drawnFrame', () => {
          if (!disposed && played.current) element.dataset.lottieReady = 'true';
        });
        animation.addEventListener('data_failed', stop);
      }).catch(stop);
    return () => { stop(); motion.removeEventListener('change', reduce); };
  }, [animated, art, id, timeline]);

  return <span data-testid={`mascot-${id}`} className={`group/context-mascot relative shrink-0 pointer-events-none ${className}`} aria-hidden="true">
    <Mascot {...entry} decorative animated={false} hideOnMobile={false} sizeClass="size-full"
      wrapperClassName="!absolute inset-0 group-has-[[data-lottie-ready]]/context-mascot:invisible motion-reduce:!visible" />
    {animated && timeline && <span ref={target} className="absolute inset-0 overflow-hidden motion-reduce:hidden" />}
  </span>;
}
