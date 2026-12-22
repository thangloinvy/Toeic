import { useLayoutEffect, useRef } from 'react';
import { canRenderBook } from './policy';
import { prefetchBookModel } from './assets';

// Keep completed posters and hybrid ids across internal tab switches so navigating back
// to "Hôm nay" never reloads Three.js/GLB or replays the opening animation.
const MAX_CACHED_POSTERS = 4;
const bookPosters = new Map<string, HTMLCanvasElement>();
const completedHybrids = new Set<string>();

function rememberPoster(identity: string, poster: HTMLCanvasElement) {
  if (bookPosters.has(identity)) bookPosters.delete(identity);
  bookPosters.set(identity, poster);
  if (bookPosters.size > MAX_CACHED_POSTERS) {
    const oldest = bookPosters.keys().next().value;
    if (oldest !== undefined) bookPosters.delete(oldest);
  }
}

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
    const disabled = () =>
      motion.matches ||
      (!onPreview && !size.matches) ||
      html.classList.contains('fc-reduce-motion');

    // Restore completed scene synchronously on tab return without hiding artwork or reloading 3D.
    if (!onPreview && !disabled()) {
      if (hybridId && completedHybrids.has(hybridId)) {
        node.dataset.phase = 'settled';
        return;
      }
      if (!hybridId) {
        const cachedPoster = bookPosters.get(title);
        if (cachedPoster) {
          const copy = cachedPoster.cloneNode() as HTMLCanvasElement;
          const ctx = copy.getContext('2d');
          if (ctx) {
            ctx.drawImage(cachedPoster, 0, 0);
            node.replaceChildren(copy);
            node.dataset.phase = 'open';
            return;
          }
        }
      }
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
      delete node?.dataset.openingPending;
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
        if (!onPreview && completedHybrids.has(hybridId)) {
          node.dataset.phase = 'settled';
          delete node.dataset.openingPending;
          completed = true;
          run = null;
          return;
        }
        // Keep current 2D artwork visible while preparing; bail cleanly if base image hangs.
        loadTimer = window.setTimeout(() => fallback('unsupported'), 6000);
      } else if (!onPreview) {
        const cachedPoster = bookPosters.get(title);
        if (cachedPoster) {
          const copy = cachedPoster.cloneNode() as HTMLCanvasElement;
          const ctx = copy.getContext('2d');
          if (ctx) {
            ctx.drawImage(cachedPoster, 0, 0);
            node.replaceChildren(copy);
            node.dataset.phase = 'open';
            delete node.dataset.openingPending;
            completed = true;
            run = null;
            return;
          }
        }
      }

      const canvas = document.createElement('canvas');
      const context = canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        failIfMajorPerformanceCaveat: true,
        powerPreference: 'low-power',
      });
      if (!context) {
        fallback('unsupported');
        return;
      }

      try {
        // Prepare Three.js chunk, GLB model bytes, and base image decode truly IN PARALLEL
        // while the current 2D artwork remains 100% visible underneath.
        const modelPromise = hybridId ? null : prefetchBookModel(title);
        const renderModulePromise = import('./renderBook');
        const basePlane = hybridId
          ? node.parentElement?.querySelector<HTMLImageElement>('.fc-scene-layer--base') ?? null
          : null;
        const baseDecodePromise = basePlane
          ? basePlane.decode().catch((err) => {
              if (hybridId) throw err;
            })
          : Promise.resolve();

        let renderModule: typeof import('./renderBook');
        try {
          [renderModule] = await Promise.all([
            renderModulePromise,
            baseDecodePromise,
            ...(modelPromise ? [modelPromise] : []),
          ]);
        } catch (err) {
          if (signal.aborted) return;
          if (hybridId && basePlane && !(basePlane.complete && basePlane.naturalWidth > 0)) {
            fallback('image-error');
            return;
          }
          throw err;
        }

        if (signal.aborted) return;
        onPreview?.('playing');
        // `openBook` renders frame 0 (`paint(0)`) BEFORE attaching canvas and setting phase='opening',
        // guaranteeing the current artwork stays visible until the first 3D frame is actually ready.
        const poster = await renderModule.openBook(
          node,
          title,
          cover,
          canvas,
          context,
          signal,
          !!hybridId,
          modelPromise
        );
        if (signal.aborted) return;
        clearTimeout(loadTimer);
        node.replaceChildren(poster);
        if (hybridId) {
          node.dataset.phase = 'reveal';
          revealTimer = window.setTimeout(() => {
            node.replaceChildren();
            node.dataset.phase = 'settled';
            delete node.dataset.openingPending;
            if (!onPreview) completedHybrids.add(hybridId);
            completed = true;
            run = null;
            onPreview?.('finished');
          }, 920);
        } else {
          node.dataset.phase = 'open';
          delete node.dataset.openingPending;
          completed = true;
          if (!onPreview) rememberPoster(title, poster);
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
      if (paused) {
        onPreview?.('reduced');
        stop();
        node.replaceChildren();
        delete node.dataset.phase;
        completed = false;
        return;
      }
      // Do not tear down or reset an already-completed scene on browser tab switch or scroll.
      if (completed) return;
      if (!visible || document.hidden) {
        stop();
        return;
      }
      if (run) return;
      // Expose the idle/load/open/reveal window to adjacent attention motion.
      node.dataset.openingPending = 'true';
      run = new AbortController();
      const { signal } = run;
      if (onPreview) {
        void start(signal);
      } else if (window.requestIdleCallback) {
        const id = window.requestIdleCallback(() => void start(signal), { timeout: 900 });
        cancelIdle = () => window.cancelIdleCallback(id);
      } else {
        const id = window.setTimeout(() => void start(signal), 180);
        cancelIdle = () => window.clearTimeout(id);
      }
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.intersectionRatio >= 0.4;
        sync();
      },
      { threshold: 0.4 }
    );
    const settings = new MutationObserver(sync);
    if (!disabled()) node.dataset.openingPending = 'true';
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
