import { useEffect, useRef } from 'react';
import { canRenderBook } from './policy';

// Keep only the latest unlabelled, open scene. Never retain a student cover or WebGL context.
let lastBook: { identity: string; poster: HTMLCanvasElement } | undefined;
interface Props {
  title: string;
  cover: string | null;
}

export function BookOpening({ title, cover }: Props) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = host.current;
    if (!node || !canRenderBook(navigator) || !window.IntersectionObserver) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const size = matchMedia('(min-width: 960px)');
    const html = document.documentElement;
    let visible = false;
    let completed = false;
    let failed = false;
    let run: AbortController | null = null;
    let cancelIdle = () => {};

    function stop() {
      cancelIdle();
      run?.abort();
      run = null;
    }

    async function start(signal: AbortSignal) {
      if (!node || signal.aborted) return;
      if (lastBook?.identity === title) {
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
        failed = true;
        run = null;
        return;
      }
      try {
        const { openBook } = await import('./renderBook');
        if (signal.aborted) return;
        const poster = await openBook(node, title, cover, canvas, context, signal);
        if (signal.aborted) return;
        node.replaceChildren(poster);
        node.dataset.phase = 'open';
        completed = true;
        lastBook = { identity: title, poster };
        run = null;
      } catch {
        if (signal.aborted) return;
        failed = true;
        stop();
        node.replaceChildren();
        delete node.dataset.phase;
      } finally {
        context.getExtension('WEBGL_lose_context')?.loseContext();
      }
    }

    function sync() {
      if (!node || failed) return;
      const disabled = motion.matches || !size.matches || html.classList.contains('fc-reduce-motion');
      if (disabled || !visible || document.hidden) {
        stop();
        if (!completed || disabled) {
          node.replaceChildren();
          delete node.dataset.phase;
          completed = false;
        }
        return;
      }
      if (completed || run) return;
      run = new AbortController();
      const { signal } = run;
      if (window.requestIdleCallback) {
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
  }, [title, cover]);

  return <div ref={host} className="fc-book-opening" />;
}
