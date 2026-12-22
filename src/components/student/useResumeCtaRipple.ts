import { useEffect, useRef } from 'react';

/** A finite, decorative attention cue, never a condition for opening the task. */
export function useResumeCtaRipple(resumeTaskId: string | null) {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const button = ref.current;
    const scene = button?.closest('.today-center-cluster');
    if (!button || !scene || !resumeTaskId || !window.IntersectionObserver) return;

    const html = document.documentElement;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    let consumed = false;
    let timer = 0;

    function clearCue() {
      window.clearTimeout(timer);
      timer = 0;
      button!.removeAttribute('data-cta-ripple');
    }

    function eligible() {
      return visible && !document.hidden && !reduced.matches &&
        !html.classList.contains('fc-reduce-motion') &&
        !button!.disabled && document.activeElement !== button &&
        !scene!.querySelector('[data-opening-pending="true"]');
    }

    function sync() {
      if (!eligible()) {
        clearCue();
        return;
      }
      if (consumed || timer) return;
      // Allow the scene's initial intersection callback/idle scheduling to settle.
      timer = window.setTimeout(() => {
        timer = 0;
        if (!eligible() || consumed) return;
        consumed = true;
        button!.dataset.ctaRipple = 'active';
      }, 200);
    }

    function dismiss() {
      consumed = true;
      clearCue();
    }

    function finish(event: AnimationEvent) {
      if (event.animationName === 'fc-cta-ripple') clearCue();
    }

    const viewport = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.95;
      sync();
    }, { threshold: 0.95 });
    const opening = new MutationObserver(sync);
    const settings = new MutationObserver(sync);
    viewport.observe(button);
    opening.observe(scene, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['data-opening-pending', 'disabled'] });
    settings.observe(html, { attributeFilter: ['class'] });
    reduced.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    button.addEventListener('focus', dismiss);
    button.addEventListener('pointerdown', dismiss);
    button.addEventListener('animationend', finish);
    return () => {
      clearCue();
      viewport.disconnect();
      opening.disconnect();
      settings.disconnect();
      reduced.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      button.removeEventListener('focus', dismiss);
      button.removeEventListener('pointerdown', dismiss);
      button.removeEventListener('animationend', finish);
    };
  }, [resumeTaskId]);

  return ref;
}
