import { getSupabaseConfig } from '../services/supabaseClient';
import type { VideoWorksheetMedia } from './videoWorksheetMedia';
import { normalizeVideoWorksheetReleaseMp4 } from './videoWorksheetReleaseUrl';

export const VIDEO_PLAYBACK_RATES = [0.75, 1, 1.25, 1.5] as const;

export type VideoPlaybackRate = (typeof VIDEO_PLAYBACK_RATES)[number];

/**
 * Detects Safari and iOS/iPadOS WebKit engines (where AVFoundation enforces
 * strict video/mp4 + inline headers and requires playsinline for embeds).
 */
export function isSafariOrWebKit(userAgent?: string, maxTouchPoints?: number): boolean {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const ua = userAgent ?? nav?.userAgent ?? '';
  if (!ua) return false;
  const touchPoints =
    maxTouchPoints ?? (typeof nav?.maxTouchPoints === 'number' ? nav.maxTouchPoints : 0);

  if (/iP(?:hone|ad|od)/i.test(ua)) return true;
  if (/\bMacintosh\b/i.test(ua) && touchPoints > 1) return true;
  return (
    /Safari\//i.test(ua) &&
    !/(?:Chrome|Chromium|CriOS|Edg|EdgiOS|EdgA|OPR|Firefox|FxiOS|Android)/i.test(ua)
  );
}

/**
 * Builds the resolve-media-url streaming proxy URL for approved GitHub Release MP4s
 * so Safari/WebKit receives explicit Content-Type: video/mp4 and inline headers.
 */
export function buildEdgeVideoProxyUrl(
  directVideoUrl: string,
  supabaseUrlOverride?: string | null
): string | null {
  const canonical = normalizeVideoWorksheetReleaseMp4(String(directVideoUrl ?? '').trim());
  if (!canonical) return null;
  try {
    const rawBase =
      supabaseUrlOverride !== undefined ? supabaseUrlOverride : getSupabaseConfig().url;
    const base = String(rawBase ?? '').trim().replace(/\/+$/, '');
    if (!base || !/^https?:\/\//i.test(base)) return null;
    return `${base}/functions/v1/resolve-media-url?mode=video&url=${encodeURIComponent(canonical)}`;
  } catch {
    return null;
  }
}

/**
 * Orders playback source candidates for native <video> elements.
 * Safari tries the header-normalized Edge proxy first and falls back to the direct URL;
 * Chromium/Firefox keep the direct URL directly to avoid proxy latency.
 */
export function resolveNativeVideoCandidates(
  directVideoUrl: string,
  options?: { isSafari?: boolean; supabaseUrl?: string | null }
): string[] {
  const trimmed = String(directVideoUrl ?? '').trim();
  const canonical = normalizeVideoWorksheetReleaseMp4(trimmed);
  if (!canonical) return trimmed ? [trimmed] : [];

  const safari = options?.isSafari ?? isSafariOrWebKit();
  if (safari) {
    const proxyUrl = buildEdgeVideoProxyUrl(canonical, options?.supabaseUrl);
    if (proxyUrl) return [proxyUrl, canonical];
  }
  return [canonical];
}

/**
 * Produces the user-activated iframe URL for embedded providers, injecting
 * playsinline=1 on Safari/iOS WebKit so playback stays inline inside the worksheet.
 */
export function buildUserStartedEmbedUrl(
  media: VideoWorksheetMedia,
  options?: { isSafari?: boolean }
): string | null {
  if (!media.embedUrl) return null;
  if (media.provider !== 'YouTube' && media.provider !== 'Vimeo') return media.embedUrl;
  const url = new URL(media.embedUrl);
  // This URL is not mounted before the learner explicitly chooses Play.
  url.searchParams.set('autoplay', '1');
  if (options?.isSafari ?? isSafariOrWebKit()) {
    url.searchParams.set('playsinline', '1');
  }
  return url.href;
}

/** Clamps a relative seek target safely into [0, duration] even before metadata loads. */
export function clampSeekTime(
  currentTime: number,
  deltaSeconds: number,
  duration?: number
): number {
  const base = Number.isFinite(currentTime) && currentTime > 0 ? currentTime : 0;
  const delta = Number.isFinite(deltaSeconds) ? deltaSeconds : 0;
  const target = Math.max(0, base + delta);
  if (duration !== undefined && Number.isFinite(duration) && duration > 0) {
    return Math.min(duration, target);
  }
  return target;
}

/** Classifies HTMLMediaElement.play() rejections without surfacing benign AbortError aborts. */
export function classifyNativePlayRejection(
  reason: unknown
): 'ignore' | 'playback-blocked' | 'unavailable' {
  const name =
    reason instanceof DOMException
      ? reason.name
      : typeof reason === 'object' &&
          reason !== null &&
          'name' in reason &&
          typeof (reason as { name?: unknown }).name === 'string'
        ? (reason as { name: string }).name
        : '';

  if (name === 'AbortError') return 'ignore';
  if (name === 'NotAllowedError') return 'playback-blocked';
  return 'unavailable';
}
