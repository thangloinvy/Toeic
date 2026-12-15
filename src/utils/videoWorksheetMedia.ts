import { normalizeVideoWorksheetUrl } from '../types/videoWorksheet';
import moneyAsset from './moneyVideoAsset.json';

export interface VideoWorksheetMedia {
  externalUrl: string;
  embedUrl: string | null;
  directVideoUrl?: string;
  provider: 'YouTube' | 'Vimeo' | 'Google Drive' | 'GitHub Release';
}

const youtubeId = /^[A-Za-z0-9_-]{11}$/;
const vimeoHash = /^[A-Za-z0-9]{6,64}$/;
const driveKey = /^0-[A-Za-z0-9_-]{1,126}$/;

function oneParam(url: URL, key: string, allowed: RegExp): string | null | undefined {
  const values = url.searchParams.getAll(key);
  return values.length === 0 ? undefined
    : values.length === 1 && allowed.test(values[0]) ? values[0] : null;
}

/** Only known video paths can request an iframe. Never forward arbitrary source URL parameters. */
export function resolveVideoWorksheetMedia(raw: string | null | undefined): VideoWorksheetMedia | null {
  let externalUrl: string | null;
  try { externalUrl = normalizeVideoWorksheetUrl(raw); } catch { return null; }
  if (!externalUrl) return null;

  const url = new URL(externalUrl);
  const host = url.hostname;
  const path = url.pathname;
  let embedUrl: string | null = null;

  if (host === 'github.com') {
    // normalizeVideoWorksheetUrl already restricted and canonicalized the release MP4.
    return { provider: 'GitHub Release', externalUrl, embedUrl: null, directVideoUrl: externalUrl };
  }

  if (host === 'youtu.be' || host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com') {
    const id = host === 'youtu.be'
      ? path.match(/^\/([A-Za-z0-9_-]{11})\/?$/)?.[1]
      : path === '/watch'
        ? oneParam(url, 'v', youtubeId)
        : path.match(/^\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})\/?$/)?.[1];
    if (id) embedUrl = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=0";
    return { provider: 'YouTube', externalUrl, embedUrl };
  }

  if (host === 'vimeo.com' || host === 'www.vimeo.com' || host === 'player.vimeo.com') {
    const direct = host === 'player.vimeo.com'
      ? path.match(/^\/video\/([1-9]\d{0,11})\/?$/)
      : path.match(/^\/([1-9]\d{0,11})(?:\/([A-Za-z0-9]{6,64}))?\/?$/);
    const privacy = oneParam(url, 'h', vimeoHash);
    // Refuse ambiguous private links rather than sending the wrong privacy key.
    if (direct && privacy !== null && (!direct[2] || !privacy || direct[2] === privacy)) {
      const hash = direct[2] ?? privacy;
      embedUrl = "https://player.vimeo.com/video/" + direct[1] + "?autoplay=0&dnt=1" + (hash ? "&h=" + hash : "");
    }
    return { provider: 'Vimeo', externalUrl, embedUrl };
  }

  if (host === 'drive.google.com') {
    const id = path.match(/^\/file\/d\/([A-Za-z0-9_-]{10,128})\/(?:view|preview|edit)\/?$/)?.[1];
    const key = oneParam(url, 'resourcekey', driveKey);
    if (id && key !== null) {
      embedUrl = "https://drive.google.com/file/d/" + id + "/preview" + (key ? "?resourcekey=" + key : "");
    }
    return { provider: 'Google Drive', externalUrl, embedUrl };
  }

  return null;
}

/** Keep every other MP4 direct and preserve the stored GitHub source URL. */
export function resolveNativeWorksheetSource(
  source: string, userAgent: string, touchPoints: number, directFailed: boolean,
): string {
  if (source !== moneyAsset.source) return source;
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);
  const desktopWebkit = /Macintosh/.test(userAgent) && /AppleWebKit/.test(userAgent) &&
    !/Chrome|Chromium|Edg|Firefox|OPR/.test(userAgent);
  return ios || desktopWebkit || directFailed ? moneyAsset.route : source;
}
