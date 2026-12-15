const releaseBase = 'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/';

function readSegment(encoded: string): string | null {
  try { return decodeURIComponent(encoded); } catch { return null; }
}

/** Only downloadable MP4 assets from this app's established public media repository. */
export function normalizeVideoWorksheetReleaseMp4(raw: string): string | null {
  const path = raw.match(/^https:\/\/github\.com\/thangloinvy\/toeic-vocabulary-gif\/releases\/download\/([^/?#]+)\/([^/?#]+)$/i);
  if (!path) return null;
  const tag = readSegment(path[1]);
  const file = readSegment(path[2]);
  if (!tag || !file || /[\p{Cc}\s\\%?#]/u.test(tag) || /[\p{Cc}/\\%?#]/u.test(file) ||
      tag.split('/').some(part => !part || part === '.' || part === '..') ||
      !/^.+\.mp4$/i.test(file)) return null;

  // Re-encoding retains the slash inside a Git tag as %2F, not as a path separator.
  return releaseBase + encodeURIComponent(tag) + '/' + encodeURIComponent(file);
}
