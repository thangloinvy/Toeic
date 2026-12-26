import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildAudioPlaybackCandidates } from '../utils/audioPlaybackHelper';

export interface PlayableAudioSrcState {
  activeSrc: string;
  candidateIndex: number;
  hasMoreFallbacks: boolean;
  /** Switches to the next candidate URL on media error; returns true if a fallback was queued. */
  advanceOnError: () => boolean;
  /** Resets to the preferred candidate (e.g. when the learner clicks Retry). */
  resetFallback: () => void;
}

/**
 * Resolves an ordered fallback chain for <audio> elements:
 *   1. Same-origin Vercel proxy (/api/audition-asset) on HTTPS deployments (fast sin1, proper audio/* MIME + inline)
 *   2. Supabase Edge audio stream proxy (resolve-media-url?mode=audio)
 *   3. Direct original URL (last resort)
 * Non-GitHub-Release URLs (tts://, blob:, signed external URLs, etc.) pass through unchanged.
 */
export function usePlayableAudioSrc(rawUrl?: string | null): PlayableAudioSrcState {
  const cleanUrl = String(rawUrl ?? '').trim();
  const candidates = useMemo(
    () => buildAudioPlaybackCandidates(cleanUrl),
    [cleanUrl]
  );

  const [state, setState] = useState<{ url: string; index: number }>({
    url: cleanUrl,
    index: 0,
  });

  const activeIndex = state.url === cleanUrl ? state.index : 0;
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const candidatesRef = useRef(candidates);
  candidatesRef.current = candidates;
  const cleanUrlRef = useRef(cleanUrl);
  cleanUrlRef.current = cleanUrl;

  useEffect(() => {
    setState((prev) =>
      prev.url === cleanUrl ? prev : { url: cleanUrl, index: 0 }
    );
  }, [cleanUrl]);

  const advanceOnError = useCallback(() => {
    const nextIdx = activeIndexRef.current + 1;
    if (nextIdx >= candidatesRef.current.length) {
      return false;
    }
    activeIndexRef.current = nextIdx;
    setState({ url: cleanUrlRef.current, index: nextIdx });
    return true;
  }, []);

  const resetFallback = useCallback(() => {
    activeIndexRef.current = 0;
    setState({ url: cleanUrlRef.current, index: 0 });
  }, []);

  const activeSrc = candidates[activeIndex] ?? cleanUrl;

  return {
    activeSrc,
    candidateIndex: activeIndex,
    hasMoreFallbacks: activeIndex + 1 < candidates.length,
    advanceOnError,
    resetFallback,
  };
}
