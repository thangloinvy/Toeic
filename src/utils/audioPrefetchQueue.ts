import { resolveAudioUrl } from '../services/audioUrlService';

export interface PrefetchableDisplayUnit {
  part: number;
  sharedAudioUrl?: string | null;
  questions?: ReadonlyArray<{ audio_url?: string | null }>;
}

export interface UnitAudioPrefetchPlan {
  part: number | null;
  currentAudioUrl: string | null;
  upcomingAudioUrls: string[];
}

export type AudioPrefetchLoader = (url: string, signal: AbortSignal) => Promise<void>;

export function isBrowserDataSaverActive(nav?: unknown): boolean {
  const target =
    nav ?? (typeof navigator !== 'undefined' ? (navigator as unknown) : undefined);
  if (!target || typeof target !== 'object') return false;
  const conn = (
    target as {
      connection?: { saveData?: boolean };
      mozConnection?: { saveData?: boolean };
      webkitConnection?: { saveData?: boolean };
    }
  ).connection ??
    (target as { mozConnection?: { saveData?: boolean } }).mozConnection ??
    (target as { webkitConnection?: { saveData?: boolean } }).webkitConnection;
  return Boolean(conn?.saveData);
}

export function resolvePlayablePrefetchUrl(
  rawUrl?: string | null,
  customBaseUrl?: string
): string | null {
  const resolved = resolveAudioUrl(rawUrl, customBaseUrl);
  if (!resolved) return null;
  const clean = resolved.trim();
  if (/^https?:\/\//i.test(clean)) return clean;
  return null;
}

function getUnitAudioUrls(
  unit: PrefetchableDisplayUnit | undefined,
  customBaseUrl?: string
): string[] {
  if (!unit) return [];
  const seen = new Set<string>();
  const urls: string[] = [];
  const push = (raw?: string | null) => {
    const playable = resolvePlayablePrefetchUrl(raw, customBaseUrl);
    if (playable && !seen.has(playable)) {
      seen.add(playable);
      urls.push(playable);
    }
  };
  push(unit.sharedAudioUrl);
  if (Array.isArray(unit.questions)) {
    for (const q of unit.questions) {
      push(q.audio_url);
    }
  }
  return urls;
}

export function extractPrefetchPlanForUnit(
  units: ReadonlyArray<PrefetchableDisplayUnit>,
  activeUnitIdx: number,
  lookaheadUnits = 2,
  customBaseUrl?: string
): UnitAudioPrefetchPlan {
  const activeUnit = units[activeUnitIdx];
  if (!activeUnit) {
    return { part: null, currentAudioUrl: null, upcomingAudioUrls: [] };
  }
  const activeUrls = getUnitAudioUrls(activeUnit, customBaseUrl);
  const currentAudioUrl = activeUrls[0] ?? null;

  const seen = new Set<string>(currentAudioUrl ? [currentAudioUrl] : []);
  const upcomingAudioUrls: string[] = [];

  for (let offset = 1; offset <= lookaheadUnits; offset += 1) {
    const nextUnit = units[activeUnitIdx + offset];
    if (!nextUnit) break;
    for (const url of getUnitAudioUrls(nextUnit, customBaseUrl)) {
      if (!seen.has(url)) {
        seen.add(url);
        upcomingAudioUrls.push(url);
      }
    }
  }

  return {
    part: activeUnit.part,
    currentAudioUrl,
    upcomingAudioUrls,
  };
}

function createDefaultBrowserAudioLoader(): AudioPrefetchLoader {
  return (url: string, signal: AbortSignal) =>
    new Promise<void>((resolve) => {
      if (signal.aborted) {
        resolve();
        return;
      }

      if (typeof Audio === 'function') {
        const audio = new Audio();
        let settled = false;
        let timeoutId: ReturnType<typeof setTimeout> | null = null;

        const cleanup = () => {
          signal.removeEventListener('abort', onAbort);
          audio.removeEventListener('canplaythrough', onReady);
          audio.removeEventListener('loadeddata', onReady);
          audio.removeEventListener('error', onDone);
          if (timeoutId !== null) {
            clearTimeout(timeoutId);
            timeoutId = null;
          }
        };

        const finish = (abortDownload: boolean) => {
          if (settled) return;
          settled = true;
          cleanup();
          if (abortDownload) {
            try {
              audio.pause();
              audio.removeAttribute('src');
              audio.load();
            } catch {
              // ignore cleanup errors
            }
          }
          resolve();
        };

        const onReady = () => finish(false);
        const onDone = () => finish(false);
        const onAbort = () => finish(true);

        signal.addEventListener('abort', onAbort, { once: true });
        audio.preload = 'auto';
        audio.addEventListener('canplaythrough', onReady, { once: true });
        audio.addEventListener('loadeddata', onReady, { once: true });
        audio.addEventListener('error', onDone, { once: true });
        timeoutId = setTimeout(() => finish(false), 15_000);
        audio.src = url;
        try {
          audio.load();
        } catch {
          finish(false);
        }
        return;
      }

      if (typeof fetch === 'function') {
        void fetch(url, {
          method: 'GET',
          mode: 'no-cors',
          credentials: 'omit',
          signal,
        })
          .catch(() => {})
          .finally(() => resolve());
        return;
      }

      resolve();
    });
}

export interface SyncActiveUnitInput {
  unitIndex: number;
  part: number | null;
  currentAudioUrl: string | null;
  upcomingAudioUrls: readonly string[];
}

export class AudioPrefetchQueue {
  private readonly loader: AudioPrefetchLoader;
  private readonly isSaveDataEnabled: () => boolean;
  private readonly prefetchedUrls = new Set<string>();
  private queuedUrls: string[] = [];
  private inFlightUrl: string | null = null;
  private currentController: AbortController | null = null;
  private activeEpoch = 0;
  private activeCurrentAudioUrl: string | null = null;
  private activeUnitAudioReady = false;
  private disposed = false;

  constructor(options?: {
    loader?: AudioPrefetchLoader;
    isSaveDataEnabled?: () => boolean;
  }) {
    this.loader = options?.loader ?? createDefaultBrowserAudioLoader();
    this.isSaveDataEnabled =
      options?.isSaveDataEnabled ?? (() => isBrowserDataSaverActive());
  }

  public getPrefetchedUrls(): string[] {
    return Array.from(this.prefetchedUrls);
  }

  public getInFlightUrl(): string | null {
    return this.inFlightUrl;
  }

  public getQueuedUrls(): string[] {
    return [...this.queuedUrls];
  }

  public isCurrentUnitAudioReady(): boolean {
    return this.activeUnitAudioReady;
  }

  public cancelAll(): void {
    this.activeEpoch += 1;
    this.queuedUrls = [];
    if (this.currentController) {
      try {
        this.currentController.abort();
      } catch {
        // ignore
      }
      this.currentController = null;
    }
    this.inFlightUrl = null;
  }

  public dispose(): void {
    this.disposed = true;
    this.cancelAll();
  }

  public syncActiveUnit(input: SyncActiveUnitInput): void {
    if (this.disposed) return;

    // Cancel any stale prefetch (including cross-Part jumps) before setting up the new unit
    this.cancelAll();
    const epoch = this.activeEpoch;

    this.activeCurrentAudioUrl = input.currentAudioUrl
      ? resolvePlayablePrefetchUrl(input.currentAudioUrl) ?? input.currentAudioUrl
      : null;

    if (this.isSaveDataEnabled()) {
      this.activeUnitAudioReady = true;
      return;
    }

    const dedupedUpcoming: string[] = [];
    const seen = new Set<string>();
    for (const rawUrl of input.upcomingAudioUrls) {
      const clean = resolvePlayablePrefetchUrl(rawUrl) ?? rawUrl;
      if (!clean || clean === this.activeCurrentAudioUrl) continue;
      if (this.prefetchedUrls.has(clean) || seen.has(clean)) continue;
      seen.add(clean);
      dedupedUpcoming.push(clean);
    }

    this.queuedUrls = dedupedUpcoming;

    // If current unit has no audio (e.g. Part 5/6/7) or its audio was already prefetched earlier,
    // N is ready immediately and we can prefetch upcoming listening units sequentially.
    if (
      !this.activeCurrentAudioUrl ||
      this.prefetchedUrls.has(this.activeCurrentAudioUrl)
    ) {
      this.activeUnitAudioReady = true;
      void this.pump(epoch);
      return;
    }

    // Wait until AudioPlayer signals that current unit N audio has loaded/ready
    this.activeUnitAudioReady = false;
  }

  public notifyCurrentAudioReady(readyUrl?: string | null): void {
    if (this.disposed) return;
    if (readyUrl) {
      const normalized = resolvePlayablePrefetchUrl(readyUrl) ?? readyUrl;
      this.prefetchedUrls.add(normalized);
      if (
        this.activeCurrentAudioUrl &&
        normalized !== this.activeCurrentAudioUrl
      ) {
        return;
      }
    }
    if (this.activeCurrentAudioUrl) {
      this.prefetchedUrls.add(this.activeCurrentAudioUrl);
    }
    if (this.activeUnitAudioReady) return;
    this.activeUnitAudioReady = true;

    if (this.isSaveDataEnabled()) {
      this.queuedUrls = [];
      return;
    }
    void this.pump(this.activeEpoch);
  }

  private async pump(epoch: number): Promise<void> {
    if (
      this.disposed ||
      this.inFlightUrl !== null ||
      !this.activeUnitAudioReady ||
      epoch !== this.activeEpoch ||
      this.isSaveDataEnabled()
    ) {
      return;
    }

    while (
      !this.disposed &&
      epoch === this.activeEpoch &&
      this.queuedUrls.length > 0 &&
      !this.isSaveDataEnabled()
    ) {
      const nextUrl = this.queuedUrls.shift()!;
      if (this.prefetchedUrls.has(nextUrl)) continue;

      const controller = new AbortController();
      this.currentController = controller;
      this.inFlightUrl = nextUrl;

      try {
        await this.loader(nextUrl, controller.signal);
        if (!controller.signal.aborted && epoch === this.activeEpoch) {
          this.prefetchedUrls.add(nextUrl);
        }
      } catch {
        // Keep queue resilient on single asset failure
      } finally {
        if (this.currentController === controller) {
          this.currentController = null;
        }
        if (this.inFlightUrl === nextUrl) {
          this.inFlightUrl = null;
        }
      }
    }
  }
}
