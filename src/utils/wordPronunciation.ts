/**
 * Best-effort recorded pronunciation clips (Free Dictionary API) with strict, polite safeguards:
 * - only single words (the API has no phrases);
 * - results (including "no audio") are cached in memory + localStorage;
 * - low concurrency, short timeouts;
 * - the first time a clip request is refused (HTTP 403 / HTML challenge / network block) clips are
 *   disabled for the rest of the session and the game seamlessly uses the device voice instead.
 *   We never try to get around such a block.
 */

const STORAGE_KEY = 'audition_pron_clip_urls_v1';
const DISABLED_KEY = 'audition_pron_clips_disabled_until_v1';
const DISABLED_FOR_MS = 24 * 60 * 60 * 1000;
const API_BASE = 'https://api.dictionaryapi.dev/api/v2/entries/en/';

type UrlMap = Record<string, string>;

let stored: UrlMap | null = null;
const inflight = new Map<string, Promise<string | null>>();
let clipsDisabledForSession = readDisabledFlag();

function readDisabledFlag(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return Number(localStorage.getItem(DISABLED_KEY) ?? 0) > Date.now();
  } catch {
    return false;
  }
}

function loadStored(): UrlMap {
  if (stored) return stored;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    stored = raw ? (JSON.parse(raw) as UrlMap) : {};
  } catch {
    stored = {};
  }
  return stored;
}

function persistStored(): void {
  try {
    if (typeof localStorage === 'undefined' || !stored) return;
    const entries = Object.entries(stored);
    const trimmed = entries.length > 600 ? Object.fromEntries(entries.slice(-600)) : stored;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // storage full / private mode: ignore
  }
}

export function normalizePronunciationWord(word: string): string | null {
  const clean = String(word ?? '').trim().toLowerCase();
  if (!clean || !/^[a-z][a-z'-]{0,40}$/.test(clean)) return null;
  return clean;
}

export function pickPronunciationAudioUrl(payload: unknown): string | null {
  if (!Array.isArray(payload)) return null;
  const urls: string[] = [];
  for (const entry of payload) {
    const phonetics = (entry as { phonetics?: Array<{ audio?: string }> } | null)?.phonetics;
    if (!Array.isArray(phonetics)) continue;
    for (const p of phonetics) {
      const audio = typeof p?.audio === 'string' ? p.audio.trim() : '';
      if (audio) urls.push(audio.startsWith('//') ? `https:${audio}` : audio);
    }
  }
  const https = urls.filter((u) => u.startsWith('https://'));
  return https.find((u) => /-us\./i.test(u)) ?? https[0] ?? null;
}

/** Stops all clip traffic for this session AND the next 24h (so a blocked/missing CDN never spams requests). */
export function disablePronunciationClipsForSession(): void {
  clipsDisabledForSession = true;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DISABLED_KEY, String(Date.now() + DISABLED_FOR_MS));
    }
  } catch {
    // ignore
  }
}

export function arePronunciationClipsEnabled(): boolean {
  return !clipsDisabledForSession;
}

export function resolvePronunciationClipUrl(word: string): Promise<string | null> {
  const key = normalizePronunciationWord(word);
  if (!key || clipsDisabledForSession || typeof fetch === 'undefined') {
    return Promise.resolve(null);
  }
  const known = loadStored()[key];
  if (known !== undefined) return Promise.resolve(known || null);

  const existing = inflight.get(key);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), 4500) : null;
    try {
      const res = await fetch(`${API_BASE}${encodeURIComponent(key)}`, {
        signal: controller?.signal,
      });
      if (res.status === 404) {
        loadStored()[key] = '';
        persistStored();
        return null;
      }
      if (res.status === 403 || res.status === 429 || !res.ok) {
        clipsDisabledForSession = true;
        return null;
      }
      const url = pickPronunciationAudioUrl(await res.json());
      loadStored()[key] = url ?? '';
      persistStored();
      return url;
    } catch {
      clipsDisabledForSession = true;
      return null;
    } finally {
      if (timer !== null) window.clearTimeout(timer);
      inflight.delete(key);
    }
  })();
  inflight.set(key, task);
  return task;
}

/**
 * Resolves clip URLs for a deck. The FIRST URL is verified with `probe` (a real download test);
 * if it fails the whole feature is switched off, so at most one failing request is ever made.
 */
export async function prefetchPronunciationClipUrls(
  words: string[],
  probe?: (url: string) => Promise<boolean>
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (clipsDisabledForSession) return out;
  const queue = Array.from(
    new Set(words.map((w) => normalizePronunciationWord(w)).filter(Boolean))
  ) as string[];

  // 1) Find + verify the first clip before touching the rest
  let verified = !probe;
  while (!verified && queue.length > 0 && !clipsDisabledForSession) {
    const next = queue.shift()!;
    const url = await resolvePronunciationClipUrl(next);
    if (!url) continue;
    if (await probe!(url)) {
      out.set(next, url);
      verified = true;
    } else {
      disablePronunciationClipsForSession();
      return out;
    }
  }
  if (!verified) return out;

  // 2) Remaining words, 2 at a time
  const worker = async (): Promise<void> => {
    while (queue.length > 0 && !clipsDisabledForSession) {
      const next = queue.shift();
      if (!next) break;
      const url = await resolvePronunciationClipUrl(next);
      if (url) out.set(next, url);
    }
  };
  await Promise.all([worker(), worker()]);
  return out;
}
