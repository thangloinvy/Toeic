import type { AuditionRound } from './useAuditionRound';
import type { AuditionPreferences } from './useAuditionPreferences';
import { useCallback, useEffect } from 'react';

interface Options {
  round: AuditionRound;
  prefs: AuditionPreferences;
  phase: "summary" | "setup" | "playing";
}

export function useAuditionFullscreen({ round, prefs, phase }: Options) {
  const { setIsFullscreen, isFullscreen } = prefs;
  const { gameContainerRef, nativeFullscreenActiveRef } = round;
  const enterFullscreen = useCallback(() => {
    setIsFullscreen(true);
    const el = gameContainerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!el) return;
    try {
      const req = el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.();
      if (req && typeof (req as Promise<void>).then === 'function') {
        void (req as Promise<void>).catch(() => undefined);
      }
    } catch {
      // Fallback to CSS fixed full-viewport mode
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    nativeFullscreenActiveRef.current = false;
    setIsFullscreen(false);
    if (typeof document === 'undefined') return;
    const docWithWebkit = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const fsEl = docWithWebkit.fullscreenElement ?? docWithWebkit.webkitFullscreenElement;
    if (fsEl) {
      try {
        const res = docWithWebkit.exitFullscreen?.() ?? docWithWebkit.webkitExitFullscreen?.();
        if (res && typeof (res as Promise<void>).catch === 'function') {
          void (res as Promise<void>).catch(() => undefined);
        }
      } catch {
        // Ignore fullscreen exit errors
      }
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen) {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  }, [enterFullscreen, exitFullscreen, isFullscreen]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFsChange = () => {
      const docWithWebkit = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      const fsEl = docWithWebkit.fullscreenElement ?? docWithWebkit.webkitFullscreenElement;
      if (fsEl === gameContainerRef.current) {
        nativeFullscreenActiveRef.current = true;
        setIsFullscreen(true);
      } else if (nativeFullscreenActiveRef.current && !fsEl) {
        nativeFullscreenActiveRef.current = false;
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  useEffect(() => {
    if ((!isFullscreen && phase !== 'playing') || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreen, phase]);

  useEffect(() => {
    if (!isFullscreen || typeof document === 'undefined') return;
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        exitFullscreen();
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('keydown', onEscape);
    };
  }, [exitFullscreen, isFullscreen]);

  return { exitFullscreen, toggleFullscreen, enterFullscreen };
}
