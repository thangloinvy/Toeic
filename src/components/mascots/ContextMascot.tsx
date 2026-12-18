import { useEffect, useRef } from 'react';
import type { AnimationItem } from 'lottie-web';
import alertArt from './mascot-alert-notify.webp';
import focusArt from './mascot-focus-quiet.webp';
import peekArt from './mascot-peek-top.webp';
import avatarArt from './mascot-avatar-chat.webp';
import alertTimeline from './mascot-alert-notify.json';
import peekTimeline from './mascot-peek-top.json';
import studyArt from './mascot-sprout-study-progress.webp';
import studyTimeline from './mascot-sprout-study-progress.json';
import roadmapArt from './mascot-sprout-roadmap.webp';
import roadmapTimeline from './mascot-sprout-roadmap.json';

const variants = {
  roadmap: { id: 'sprout-roadmap', art: roadmapArt, w: 280, h: 280, timeline: roadmapTimeline },
  study: { id: 'sprout-study-progress', art: studyArt, w: 280, h: 280, timeline: studyTimeline },
  notify: { id: 'alert-notify', art: alertArt, w: 280, h: 280, timeline: alertTimeline },
  focus: { id: 'focus-quiet', art: focusArt, w: 280, h: 280, timeline: null },
  peek: { id: 'peek-top', art: peekArt, w: 320, h: 200, timeline: peekTimeline },
  avatar: { id: 'avatar-chat', art: avatarArt, w: 128, h: 128, timeline: null },
} as const;

export function ContextMascot({ kind, className }: {
  kind: keyof typeof variants;
  className: string;
}) {
  const { id, art, w, h, timeline } = variants[kind];
  const target = useRef<HTMLSpanElement>(null);
  const played = useRef(false);

  useEffect(() => {
    const element = target.current;
    if (!element || !timeline || played.current || !element.getClientRects().length) return;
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
  }, [art, id, timeline]);

  return <span data-testid={`mascot-${id}`} className={`group/context-mascot relative shrink-0 pointer-events-none ${className}`} aria-hidden="true">
    <img src={art} width={w} height={h} alt="" loading={timeline ? 'eager' : 'lazy'} decoding="async" draggable={false}
      className="absolute inset-0 size-full object-contain group-has-[[data-lottie-ready]]/context-mascot:invisible motion-reduce:!visible" />
    {timeline && <span ref={target} className="absolute inset-0 overflow-hidden motion-reduce:hidden" />}
  </span>;
}
