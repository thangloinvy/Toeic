import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  AUDITION_SHOP_CATALOG,
  AUDITION_SHOP_RELEASE_BASE,
  computeAuditionMatchCoinReward,
  resolveEquippedShopAccessories,
} from '../auditionShopCatalog';
import {
  demoAwardAuditionMatchCoins,
  demoEquipAuditionShopItems,
  demoGetStudentAuditionShopState,
  demoPurchaseAuditionShopItem,
} from '../../services/demoStore';
import { makeDanceClipLoopSeamless } from '../mixamoVrmRetarget';
import { pathToFileURL } from 'node:url';
import { resolveAuditionAssetFetchUrl } from '../auditionAssetCache';

const proxyMod = (await import(
  pathToFileURL(path.resolve(process.cwd(), 'api/audition-asset.js')).href
)) as { normalizeApprovedAuditionReleaseUrl: (rawUrl: string) => string | null };
const { normalizeApprovedAuditionReleaseUrl } = proxyMod;

// 1. makeDanceClipLoopSeamless fixes quaternion hemisphere flips & bridges end -> start smoothly
{
  const qStart = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0));
  // Flipped hemisphere quaternion representing the same rotation close to 90deg
  const qMidRaw = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.9, 0));
  const qMidFlipped = new THREE.Quaternion(-qMidRaw.x, -qMidRaw.y, -qMidRaw.z, -qMidRaw.w);
  const qEnd = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 1.35, 0));

  const quatTrack = new THREE.QuaternionKeyframeTrack(
    'mixamorigHips.quaternion',
    [0, 0.5, 1.0],
    [
      qStart.x, qStart.y, qStart.z, qStart.w,
      qMidFlipped.x, qMidFlipped.y, qMidFlipped.z, qMidFlipped.w,
      qEnd.x, qEnd.y, qEnd.z, qEnd.w,
    ]
  );
  const posTrack = new THREE.VectorKeyframeTrack(
    'mixamorigHips.position',
    [0, 0.5, 1.0],
    [0, 0.9, 0, 0.1, 1.0, 0.05, 0.25, 1.15, 0.1]
  );

  const clip = new THREE.AnimationClip('test_dance', 1.0, [quatTrack, posTrack]);
  makeDanceClipLoopSeamless(clip);

  assert.ok(clip.duration > 1.0, 'Bridge extends clip duration smoothly');
  const lastQIdx = quatTrack.values.length - 4;
  const endQ = new THREE.Quaternion().fromArray(quatTrack.values, lastQIdx);
  assert.ok(Math.abs(endQ.angleTo(qStart)) < 1e-3, 'Bridged end quaternion matches start pose');

  const lastPIdx = posTrack.values.length - 3;
  assert.ok(Math.abs(posTrack.values[lastPIdx] - 0) < 1e-4, 'Bridged X returns to start');
  assert.ok(Math.abs(posTrack.values[lastPIdx + 1] - 0.9) < 1e-4, 'Bridged Y returns to start');
  assert.ok(Math.abs(posTrack.values[lastPIdx + 2] - 0) < 1e-4, 'Bridged Z returns to start');

  // Verify hemisphere continuity dot >= 0 across entire track
  for (let i = 1; i < quatTrack.times.length; i++) {
    const a = (i - 1) * 4;
    const b = i * 4;
    const dot =
      quatTrack.values[a] * quatTrack.values[b] +
      quatTrack.values[a + 1] * quatTrack.values[b + 1] +
      quatTrack.values[a + 2] * quatTrack.values[b + 2] +
      quatTrack.values[a + 3] * quatTrack.values[b + 3];
    assert.ok(dot >= -1e-5, `Expected hemisphere continuity dot >= 0 at key ${i}, got ${dot}`);
  }

  // Short clip (<0.6s) is left untouched safely
  const shortClip = new THREE.AnimationClip('short', 0.3, [
    new THREE.NumberKeyframeTrack('x.opacity', [0, 0.3], [0, 1]),
  ]);
  makeDanceClipLoopSeamless(shortClip);
  assert.equal(shortClip.duration, 0.3);

  console.log('✓ Test 1 passed: makeDanceClipLoopSeamless hemisphere continuity & C1 bridge verified');
}

// 2. Shop catalog: 6 GLB accessories on audition-shop-v1 + 2 VIP avatars on audition-models-v1
{
  const accessories = AUDITION_SHOP_CATALOG.filter((i) => i.category === 'accessory');
  const avatars = AUDITION_SHOP_CATALOG.filter((i) => i.category === 'avatar');
  assert.equal(accessories.length, 6, 'Expected 6 GLB shop accessories');
  assert.equal(avatars.length, 2, 'Expected 2 VIP shop avatars');

  for (const item of accessories) {
    assert.ok(item.assetUrl.startsWith(`${AUDITION_SHOP_RELEASE_BASE}/`), item.assetUrl);
    assert.ok(item.assetUrl.endsWith('.glb'), item.assetUrl);
    assert.ok(item.priceCoins > 0);
    assert.ok(item.accessorySlot && item.placement);
    assert.equal(normalizeApprovedAuditionReleaseUrl(item.assetUrl), item.assetUrl);
    assert.equal(
      resolveAuditionAssetFetchUrl(item.assetUrl),
      `/api/audition-asset?url=${encodeURIComponent(item.assetUrl)}`
    );
  }
  for (const av of avatars) {
    assert.ok(av.assetUrl.includes('/audition-models-v1/') && av.assetUrl.endsWith('.vrm'));
    assert.ok(av.priceCoins > 0);
    assert.ok(av.avatarPresetId);
  }

  console.log('✓ Test 2 passed: Shop catalog URLs, proxy allowlist & metadata verified');
}

// 3. Coin reward formula & equipped/preview resolution
{
  const incomplete = computeAuditionMatchCoinReward({
    score: 1200,
    accuracy: 80,
    isCompleted: false,
    beatRival: false,
    maxCombo: 2,
  });
  assert.ok(incomplete >= 10 && incomplete <= 40);

  const winHigh = computeAuditionMatchCoinReward({
    score: 9000,
    accuracy: 92,
    isCompleted: true,
    beatRival: true,
    maxCombo: 10,
  });
  assert.ok(winHigh >= 180 && winHigh <= 240);

  const equipped = resolveEquippedShopAccessories({
    equipped: { head: 'head_star_crown', back: 'back_crystal_wings' },
    ownedItemIds: ['head_star_crown'],
    previewItemId: 'head_neon_headphones',
  });
  assert.equal(equipped.length, 1);
  assert.equal(equipped[0].id, 'head_neon_headphones', 'Preview overrides same slot cleanly');

  console.log('✓ Test 3 passed: Coin rewards & accessory equip/preview resolution verified');
}

// 4. Migration 075 idempotency, RLS, 4 RPCs & NOTIFY pgrst
{
  const mig075 = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/075_audition_shop_and_wallet.sql'),
    'utf8'
  );
  for (const token of [
    'student_audition_wallets',
    'enable row level security',
    'get_student_audition_shop_state',
    'purchase_audition_shop_item',
    'equip_audition_shop_items',
    'award_audition_match_coins',
    'set search_path = public, extensions',
    'for update',
    "notify pgrst, 'reload schema'",
  ]) {
    assert.ok(mig075.toLowerCase().includes(token), `Migration 075 missing ${token}`);
  }
  console.log('✓ Test 4 passed: Migration 075 schema, RLS & 4 RPCs verified');
}

// 5. Source-guard: Vertical non-fullscreen layout, Shop UI, zero-teleport unison & NO wingsGroup
{
  const root = process.cwd();
  const gameSrc = fs.readFileSync(
    path.join(root, 'src/components/vocab/arcade/VocabAuditionGame.tsx'),
    'utf8'
  );
  assert.ok(gameSrc.includes('max-w-[680px]'), 'Non-fullscreen playing mode must use vertical stacked cabinet');
  assert.ok(gameSrc.includes('data-audition-shop-panel'), 'Shop panel missing');
  assert.ok(gameSrc.includes('data-audition-shop-toggle'), 'Shop toggle missing');
  assert.ok(gameSrc.includes('playerAccessories={activePlayerAccessories}'));

  const stageSrc = fs.readFileSync(
    path.join(root, 'src/components/vocab/arcade/Audition3DStage.tsx'),
    'utf8'
  );
  assert.ok(!stageSrc.includes('wingsGroup'), 'Forbidden legacy identifier wingsGroup');
  assert.ok(!stageSrc.includes('buildCurvedFeatherGeometry'), 'Forbidden legacy identifier buildCurvedFeatherGeometry');
  assert.ok(stageSrc.includes('setEffectiveTimeScale'), 'Zero-teleport unison phase nudge missing');
  assert.ok(stageSrc.includes('MIN_CLIP_HOLD_SEC'), 'Minimum clip hold guard missing');
  assert.ok(stageSrc.includes('attachedAccessoryGroups'), 'Live .glb accessory attachment missing');

  console.log('✓ Test 5 passed: Vertical layout, Shop UI & smooth transition source guards verified');
}

// 6. Demo Store wallet round-trip persistence across loadDemoSnapshot
{
  const mem = new Map<string, string>();
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      get length() {
        return mem.size;
      },
      clear: () => mem.clear(),
      getItem: (k: string) => mem.get(k) ?? null,
      key: (i: number) => Array.from(mem.keys())[i] ?? null,
      removeItem: (k: string) => {
        mem.delete(k);
      },
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    } satisfies Storage,
  });

  try {
    const initial = demoGetStudentAuditionShopState('5678');
    assert.equal(initial.coinsBalance, 850);
    assert.equal(initial.ownedItemIds.length, 0);

    const buy = demoPurchaseAuditionShopItem('head_neon_headphones', '5678');
    assert.equal(buy.alreadyOwned, false);
    assert.equal(buy.pricePaid, 150);
    assert.equal(buy.wallet.coinsBalance, 700);
    assert.ok(buy.wallet.ownedItemIds.includes('head_neon_headphones'));

    demoEquipAuditionShopItems(
      {
        equippedAvatarId: null,
        equippedAccessories: { head: 'head_neon_headphones' },
      },
      '5678'
    );

    const award = demoAwardAuditionMatchCoins(
      {
        score: 4000,
        accuracy: 90,
        isCompleted: true,
        beatRival: true,
        maxCombo: 9,
      },
      '5678'
    );
    assert.ok(award.coinsAwarded > 0);

    // Reload from localStorage via fresh loadDemoSnapshot()
    const reloaded = demoGetStudentAuditionShopState('5678');
    assert.equal(reloaded.coinsBalance, 700 + award.coinsAwarded);
    assert.ok(reloaded.ownedItemIds.includes('head_neon_headphones'));
    assert.equal(reloaded.equippedAccessories.head, 'head_neon_headphones');

    // Purchasing an unaffordable item (avatar_victoria = 600 vs insufficient after spending)
    demoPurchaseAuditionShopItem('back_crystal_wings', '5678'); // 420 xu
    const beforeFail = demoGetStudentAuditionShopState('5678').coinsBalance;
    assert.throws(
      () => demoPurchaseAuditionShopItem('avatar_victoria', '5678'),
      /Không đủ xu/
    );
    assert.equal(
      demoGetStudentAuditionShopState('5678').coinsBalance,
      beforeFail,
      'Failed purchase must not mutate wallet balance'
    );

    console.log('✓ Test 6 passed: Demo Store wallet persistence, equip, award & insufficient-coins guard verified');
  } finally {
    if (prevStorage) {
      Object.defineProperty(globalThis, 'localStorage', prevStorage);
    }
  }
}

console.log('ALL auditionShopAndSmoothTransition TESTS PASSED!');
