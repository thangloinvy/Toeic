import { useLayoutEffect, useRef } from 'react';
import { canRenderBook } from './policy';

// Keep only the latest unlabelled, open scene. Never retain a student cover or WebGL context.
let lastBook: { identity: string; poster: HTMLCanvasElement } | undefined;
let lastHybrid: string | undefined;
export type PreviewStatus = 'playing' | 'finished' | 'reduced' | 'unsupported' | 'image-error';
interface Props {
  hybridId?: string;
  onPreview?: (status: PreviewStatus) => void;
  title: string;
  cover: string | null;
}

export function BookOpening({ title, cover, hybridId, onPreview }: Props) {
  const host = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const node = host.current;
    if (!node) return;
    if (!canRenderBook(navigator) || !window.IntersectionObserver) {
      onPreview?.('unsupported');
      return;
    }
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const size = matchMedia('(min-width: 960px)');
    const html = document.documentElement;
    const disabled = () => motion.matches || (!onPreview && !size.matches) ||
      html.classList.contains('fc-reduce-motion');
    if (hybridId && !disabled() && (onPreview || lastHybrid !== hybridId)) {
      node.dataset.phase = 'waiting';
    }
    let loadTimer = 0;
    let revealTimer = 0;
    let visible = false;
    let completed = false;
    let failed = false;
    let run: AbortController | null = null;
    let cancelIdle = () => {};

    function stop() {
      clearTimeout(loadTimer);
      clearTimeout(revealTimer);
      cancelIdle();
      run?.abort();
      run = null;
    }

    function fallback(status: PreviewStatus) {
      if (!node) return;
      failed = true;
      stop();
      node.replaceChildren();
      delete node.dataset.phase;
      onPreview?.(status);
    }

    async function start(signal: AbortSignal) {
      if (!node || signal.aborted) return;
      if (hybridId) {
        if (!onPreview && lastHybrid === hybridId) {
          node.dataset.phase = 'settled';
          completed = true;
          run = null;
          return;
        }
        // Do not let a slow or failed base image leave an empty stage after the turn.
        loadTimer = window.setTimeout(() => fallback('unsupported'), 6000);
        const planes = node.parentElement!.querySelectorAll<HTMLImageElement>('.fc-scene-layer');
        try {
          await Promise.all(Array.from(planes, img => img.decode()));
        } catch {
          if (!signal.aborted) fallback('image-error');
          return;
        }
        if (signal.aborted) return;
      } else if (!onPreview && lastBook?.identity === title) {
        const copy = lastBook.poster.cloneNode() as HTMLCanvasElement;
        const ctx = copy.getContext('2d');
        if (ctx) {
          ctx.drawImage(lastBook.poster, 0, 0);
          node.replaceChildren(copy);
          node.dataset.phase = 'open';
          completed = true;
          run = null;
          return;
        }
      }
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('webgl2', {
        alpha: true, antialias: true, failIfMajorPerformanceCaveat: true, powerPreference: 'low-power',
      });
      if (!context) {
        fallback('unsupported');
        return;
      }
      try {
        onPreview?.('playing');
        const { openBook } = await import('./renderBook');
        if (signal.aborted) return;
        const poster = await openBook(node, title, cover, canvas, context, signal, !!hybridId);
        if (signal.aborted) return;
        clearTimeout(loadTimer);
        node.replaceChildren(poster);
        if (hybridId) {
          node.dataset.phase = 'reveal';
          revealTimer = window.setTimeout(() => {
            node.replaceChildren();
            node.dataset.phase = 'settled';
            if (!onPreview) lastHybrid = hybridId;
            completed = true;
            run = null;
            onPreview?.('finished');
          }, 920);
        } else {
          node.dataset.phase = 'open';
          completed = true;
          if (!onPreview) lastBook = { identity: title, poster };
          run = null;
          onPreview?.('finished');
        }
      } catch {
        if (signal.aborted) return;
        fallback('unsupported');
      } finally {
        context.getExtension('WEBGL_lose_context')?.loseContext();
      }
    }

    function sync() {
      if (!node || failed) return;
      const paused = disabled();
      if (paused) onPreview?.('reduced');
      if (paused || !visible || document.hidden) {
        stop();
        if (!completed || paused) {
          node.replaceChildren();
          delete node.dataset.phase;
          completed = false;
        }
        return;
      }
      if (completed || run) return;
      run = new AbortController();
      const { signal } = run;
      if (onPreview) {
        void start(signal);
      } else if (window.requestIdleCallback) {
        const id = window.requestIdleCallback(() => void start(signal), { timeout: 1400 });
        cancelIdle = () => window.cancelIdleCallback(id);
      } else {
        const id = window.setTimeout(() => void start(signal), 300);
        cancelIdle = () => window.clearTimeout(id);
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.4;
      sync();
    }, { threshold: 0.4 });
    const settings = new MutationObserver(sync);
    observer.observe(node);
    settings.observe(html, { attributeFilter: ['class'] });
    motion.addEventListener('change', sync);
    size.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      stop();
      observer.disconnect();
      settings.disconnect();
      motion.removeEventListener('change', sync);
      size.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      node.replaceChildren();
      delete node.dataset.phase;
    };
  }, [title, cover, hybridId, onPreview]);

  return <div ref={host} className="fc-book-opening" />;
}
