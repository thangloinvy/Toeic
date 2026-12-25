import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUDITION_ASSET_CACHE_MAX_BYTES,
  clearAuditionAssetCache,
  fetchAssetBuffer,
  getAuditionAssetCacheStats,
  isAssetCached,
  type AssetLoadProgress,
} from '../auditionAssetCache';

console.log('Running auditionAssetCache.test.ts...');

function makeStreamResponse(totalBytes: number, chunkBytes: number): Response {
  let sent = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= totalBytes) {
        controller.close();
        return;
      }
      const size = Math.min(chunkBytes, totalBytes - sent);
      controller.enqueue(new Uint8Array(size));
      sent += size;
    },
  });
  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'application/octet-stream',
      'content-length': String(totalBytes),
    },
  });
}

async function main(): Promise<void> {
  const realFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.includes('missing')) {
      return new Response('nope', { status: 404 });
    }
    if (url.includes('html')) {
      return new Response('<!doctype html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    }
    const size = url.includes('big') ? 20 * 1024 * 1024 : 4096;
    return makeStreamResponse(size, url.includes('big') ? 4 * 1024 * 1024 : 1024);
  }) as typeof fetch;

  try {
    clearAuditionAssetCache();

    // 1. Concurrent requests share ONE download and stream real progress
    const seen: AssetLoadProgress[] = [];
    const [a, b] = await Promise.all([
      fetchAssetBuffer('/models/audition/a.vrm', { onProgress: (p) => seen.push(p) }),
      fetchAssetBuffer('/models/audition/a.vrm'),
    ]);
    assert.equal(calls.filter((u) => u.endsWith('a.vrm')).length, 1, 'Same URL downloads once');
    assert.equal(a.byteLength, 4096);
    assert.equal(a, b, 'Both callers receive the shared cached buffer');
    assert.ok(seen.length >= 2, 'Progress callback fires while streaming');
    assert.ok(seen.every((p) => p.fraction >= 0 && p.fraction <= 1));
    assert.equal(seen[seen.length - 1].fraction, 1, 'Progress ends at exactly 1');
    for (let i = 1; i < seen.length; i++) {
      assert.ok(seen[i].fraction >= seen[i - 1].fraction, 'Progress is monotonic');
    }

    // 2. Later calls are served from memory (no new request) and report instant completion
    let instant: AssetLoadProgress | null = null;
    await fetchAssetBuffer('/models/audition/a.vrm', { onProgress: (p) => (instant = p) });
    assert.equal(calls.filter((u) => u.endsWith('a.vrm')).length, 1, 'Cache hit => no re-download');
    assert.equal((instant as AssetLoadProgress | null)?.fraction, 1);
    assert.equal(isAssetCached('/models/audition/a.vrm'), true);

    // 3. Failures are never cached (HTTP errors and HTML fallbacks can be retried)
    await assert.rejects(() => fetchAssetBuffer('/models/audition/missing.vrm'));
    await assert.rejects(() => fetchAssetBuffer('/models/audition/html.vrm'));
    assert.equal(isAssetCached('/models/audition/missing.vrm'), false);
    await assert.rejects(() => fetchAssetBuffer('/models/audition/missing.vrm'));
    assert.equal(calls.filter((u) => u.endsWith('missing.vrm')).length, 2, 'Failed URL retries');

    // 4. LRU byte budget evicts the oldest entries but keeps the newest one
    clearAuditionAssetCache();
    assert.ok(AUDITION_ASSET_CACHE_MAX_BYTES >= 40 * 1024 * 1024);
    await fetchAssetBuffer('/models/audition/big1.vrm');
    await fetchAssetBuffer('/models/audition/big2.vrm');
    await fetchAssetBuffer('/models/audition/big3.vrm');
    const stats = getAuditionAssetCacheStats();
    assert.ok(
      stats.bytes <= AUDITION_ASSET_CACHE_MAX_BYTES,
      `Cache stays within budget (got ${stats.bytes})`
    );
    assert.equal(isAssetCached('/models/audition/big1.vrm'), false, 'Oldest entry evicted');
    assert.equal(isAssetCached('/models/audition/big3.vrm'), true, 'Newest entry kept');

    clearAuditionAssetCache();
    assert.equal(getAuditionAssetCacheStats().entries, 0);
  } finally {
    globalThis.fetch = realFetch;
  }

  // 5. Static wiring checks: persistent single stage, per-dancer cached loading, preload & cleanup
  const root = process.cwd();
  const stageSrc = fs.readFileSync(
    path.join(root, 'src/components/vocab/arcade/Audition3DStage.tsx'),
    'utf8'
  );
  assert.ok(stageSrc.includes('fetchAssetBuffer'), 'Stage loads VRM bytes via shared cache');
  assert.ok(stageSrc.includes('parseAsync'), 'Stage parses from cached bytes');
  assert.ok(stageSrc.includes('role="progressbar"'), 'Stage shows a real progress bar');
  assert.ok(stageSrc.includes('themeApplyRef'), 'Song color changes recolor live (no scene rebuild)');
  assert.ok(stageSrc.includes('forceContextLoss'), 'WebGL context released on cleanup');
  assert.ok(stageSrc.includes('uncacheRoot'), 'Animation mixers released on dispose');
  assert.ok(/\[quality\]\);/.test(stageSrc), 'Scene effect only rebuilds when quality changes');
  assert.ok(!stageSrc.includes('loader.loadAsync(url)'), 'No uncached network VRM loads');

  const gameSrc = fs.readFileSync(
    path.join(root, 'src/components/vocab/arcade/VocabAuditionGame.tsx'),
    'utf8'
  );
  assert.ok(gameSrc.includes('createPortal'), 'One persistent stage rendered through a portal');
  assert.equal(
    (gameSrc.match(/<Audition3DStage/g) ?? []).length,
    1,
    'Exactly one Audition3DStage instance in the game'
  );

  const arcadeSrc = fs.readFileSync(
    path.join(root, 'src/components/vocab/arcade/VocabArcadeTab.tsx'),
    'utf8'
  );
  assert.ok(!arcadeSrc.includes("preloadAuditionAssets({ mode: 'idle' })"), 'Goal picker must not prefetch 3D before Play');
  assert.ok(arcadeSrc.includes("if (goalGame === 'audition') preloadAuditionAssets({ mode: 'eager' })"), 'Only confirmed Audition starts asset prefetch');

  const retargetSrc = fs.readFileSync(path.join(root, 'src/utils/mixamoVrmRetarget.ts'), 'utf8');
  assert.ok(retargetSrc.includes('clipSourceCache'), 'Parsed .vrma/.fbx sources are cached');
  assert.ok(retargetSrc.includes('manifestCache'), 'Animation manifest is memoized');

  console.log(
    '✓ auditionAssetCache tests passed: dedupe, progress, retry-on-failure, LRU budget & wiring verified'
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
