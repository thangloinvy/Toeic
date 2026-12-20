import {
  AUDITION_DEFAULT_VRM_SIZE_HINT,
  fetchAssetBuffer,
  isAssetCached,
} from './auditionAssetCache';

/**
 * NOTE: heavy modules (three / three-vrm / retargeting) are imported dynamically on purpose so the
 * arcade tab chunk stays tiny; these resolve to the very same chunks the Audition game uses.
 */

type NetworkInformationLike = {
  saveData?: boolean;
  effectiveType?: string;
};

function isConstrainedConnection(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (!conn) return false;
  return Boolean(conn.saveData) || conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';
}

function runWhenIdle(task: () => void): void {
  if (typeof window === 'undefined') return;
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof w.requestIdleCallback === 'function') {
    w.requestIdleCallback(task, { timeout: 2500 });
  } else {
    window.setTimeout(task, 400);
  }
}

let chunkPreloadStarted = false;

/** Warms the lazy JS chunk (three.js stage + game) without rendering anything. */
export function preloadAuditionGameChunk(): void {
  if (chunkPreloadStarted) return;
  chunkPreloadStarted = true;
  void import('../components/vocab/arcade/VocabAuditionGame').catch(() => {
    chunkPreloadStarted = false;
  });
}

export interface PreloadAuditionOptions {
  /** `eager` = user is about to enter the game (hover/focus); `idle` = background warm-up. */
  mode?: 'idle' | 'eager';
  /** Extra avatar URLs (e.g. teacher-unlocked model) to warm. */
  extraAvatarUrls?: string[];
}

let idlePreloadScheduled = false;

async function warmAll(extraAvatarUrls: string[]): Promise<void> {
  const [{ AUDITION_AVATAR_PRESETS }, retarget] = await Promise.all([
    import('./vrmDanceChoreography'),
    import('./mixamoVrmRetarget'),
  ]);

  // shibu + shibu_casual share one file => one download.
  const basicVrmUrls = Array.from(
    new Set(
      AUDITION_AVATAR_PRESETS.filter((p) => p.tier === 'basic' && p.modelUrl).map(
        (p) => p.modelUrl as string
      )
    )
  );

  const clipsDone = retarget
    .fetchAuditionAnimationManifestPack()
    .then(async (pack) => {
      await Promise.all(
        Object.values(pack.clips).map((url) => (url ? retarget.warmAuditionClip(url) : null))
      );
      const variantUrls = Array.from(
        new Set(Object.values(pack.variants).flatMap((list) => list ?? []))
      );
      await Promise.all(variantUrls.map((url) => retarget.warmAuditionClip(url)));
    })
    .catch(() => null);

  const vrmDone = [...basicVrmUrls, ...extraAvatarUrls]
    .filter((url) => !isAssetCached(url))
    .map((url) =>
      fetchAssetBuffer(url, { sizeHint: AUDITION_DEFAULT_VRM_SIZE_HINT }).catch(() => null)
    );

  await Promise.all([clipsDone, ...vrmDone]);
}

/**
 * Starts downloading + parsing everything the Audition stage needs, off the critical path.
 * Safe to call many times: downloads are de-duplicated by the shared asset cache.
 */
export function preloadAuditionAssets(options: PreloadAuditionOptions = {}): void {
  const { mode = 'idle', extraAvatarUrls = [] } = options;

  if (mode === 'eager') {
    preloadAuditionGameChunk();
    void warmAll(extraAvatarUrls).catch(() => undefined);
    return;
  }

  if (isConstrainedConnection() || idlePreloadScheduled) return;
  idlePreloadScheduled = true;
  runWhenIdle(() => {
    preloadAuditionGameChunk();
    void warmAll(extraAvatarUrls)
      .catch(() => undefined)
      .finally(() => {
        idlePreloadScheduled = false;
      });
  });
}
