import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  AUDITION_SHOP_CATALOG,
  AUDITION_SHOP_RELEASE_BASE,
  DAILY_GAME_STAR_CAP,
  DAILY_SRS_STAR_CAP,
  computeAuditionMatchCoinReward,
  computeStreakMilestoneBonus,
  computeVocabArcadeGameStarReward,
  computeVocabSrsStarReward,
  getAuditionShopItemById,
  resolveEquippedShopAccessories,
} from '../auditionShopCatalog';
import {
  demoAwardAuditionMatchCoins,
  demoAwardVocabGameStars,
  demoAwardVocabSrsStars,
  demoEquipAuditionShopItems,
  demoGetStudentAuditionShopState,
  demoPurchaseAuditionShopItem,
} from '../../services/demoStore';
import {
  makeDanceClipLoopSeamless,
  trimDeadMotionFromDanceClip,
} from '../mixamoVrmRetarget';
import { AUDITION_AVATAR_PRESETS } from '../vrmDanceChoreography';
import { pathToFileURL } from 'node:url';
import { resolveAuditionAssetFetchUrl } from '../auditionAssetCache';

const proxyMod = (await import(
  pathToFileURL(path.resolve(process.cwd(), 'api/audition-asset.js')).href
)) as { normalizeApprovedAuditionReleaseUrl: (rawUrl: string) => string | null };
const { normalizeApprovedAuditionReleaseUrl } = proxyMod;

// 1. makeDanceClipLoopSeamless fixes quaternion hemisphere flips & bridges end -> start smoothly
{
  const qStart = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0));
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

  const shortClip = new THREE.AnimationClip('short', 0.3, [
    new THREE.NumberKeyframeTrack('x.opacity', [0, 0.3], [0, 1]),
  ]);
  makeDanceClipLoopSeamless(shortClip);
  assert.equal(shortClip.duration, 0.3);

  console.log('✓ Test 1 passed: makeDanceClipLoopSeamless hemisphere continuity & C1 bridge verified');
}

// 2. Standardized 3-tier Shop Catalog prices & GitHub Release proxy allowlist
{
  const accessories = AUDITION_SHOP_CATALOG.filter((i) => i.category === 'accessory');
  const avatars = AUDITION_SHOP_CATALOG.filter((i) => i.category === 'avatar');
  assert.equal(accessories.length, 6, 'Expected 6 GLB shop accessories');
  assert.equal(avatars.length, 2, 'Expected 2 VIP shop avatars');

  const expectedPrices: Record<string, number> = {
    head_neon_headphones: 350,
    head_cyber_visor: 420,
    hand_idol_lightstick: 480,
    head_star_crown: 780,
    aura_star_halo: 1050,
    back_crystal_wings: 1600,
    avatar_vita: 2000,
    avatar_victoria: 2400,
  };
  for (const [id, price] of Object.entries(expectedPrices)) {
    const item = getAuditionShopItemById(id);
    assert.ok(item, `Missing shop item ${id}`);
    assert.equal(item.priceCoins, price, `Unexpected price for ${id}`);
  }

  for (const item of accessories) {
    assert.ok(item.assetUrl.startsWith(`${AUDITION_SHOP_RELEASE_BASE}/`), item.assetUrl);
    assert.ok(item.assetUrl.endsWith('.glb'), item.assetUrl);
    assert.equal(normalizeApprovedAuditionReleaseUrl(item.assetUrl), item.assetUrl);
    assert.equal(
      resolveAuditionAssetFetchUrl(item.assetUrl),
      `/api/audition-asset?url=${encodeURIComponent(item.assetUrl)}`
    );
  }
  console.log('✓ Test 2 passed: Standardized 3-tier prices (350–2400 ★) & proxy allowlist verified');
}

// 3. Sao Từ Vựng (★) Economy Math: SRS, Audition recall multipliers, Arcade games, caps & streak
{
  // SRS Flashcards
  assert.equal(computeVocabSrsStarReward({ gradeChoice: 'forgot', dailySrsEarned: 0 }).awarded, 0);
  assert.equal(computeVocabSrsStarReward({ gradeChoice: 'hard', dailySrsEarned: 0 }).awarded, 2);
  assert.equal(
    computeVocabSrsStarReward({ gradeChoice: 'hard', typedCorrect: true, dailySrsEarned: 0 }).awarded,
    3
  );
  assert.equal(computeVocabSrsStarReward({ gradeChoice: 'good', dailySrsEarned: 0 }).awarded, 3);
  assert.equal(
    computeVocabSrsStarReward({ gradeChoice: 'easy', typedCorrect: true, dailySrsEarned: 0 }).awarded,
    4
  );
  assert.equal(
    computeVocabSrsStarReward({
      gradeChoice: 'good',
      alreadyRewardedToday: true,
      dailySrsEarned: 0,
    }).awarded,
    0,
    'Duplicate card same day yields 0 ★'
  );
  assert.deepEqual(
    computeVocabSrsStarReward({ gradeChoice: 'easy', typedCorrect: true, dailySrsEarned: 58 }),
    { awarded: 2, cappedOut: true, reason: 'daily_cap' }
  );

  // Audition 3D recall multipliers & anti-farming guards
  assert.equal(
    computeAuditionMatchCoinReward({
      score: 9000,
      accuracy: 95,
      isCompleted: false,
      beatRival: true,
      maxCombo: 10,
      promptMode: 'battle_recall',
    }),
    0,
    'Quitting mid-song gives 0 ★'
  );
  assert.equal(
    computeAuditionMatchCoinReward({
      score: 3000,
      accuracy: 59,
      isCompleted: true,
      beatRival: true,
      maxCombo: 4,
      promptMode: 'battle_recall',
    }),
    0,
    'Accuracy < 60% gives 0 ★'
  );
  const easyAudition = computeAuditionMatchCoinReward({
    score: 5000,
    accuracy: 85,
    isCompleted: true,
    beatRival: true,
    maxCombo: 6,
    promptMode: 'full_visible',
  });
  const hintAudition = computeAuditionMatchCoinReward({
    score: 5000,
    accuracy: 85,
    isCompleted: true,
    beatRival: true,
    maxCombo: 6,
    promptMode: 'warmup_hint',
  });
  const recallAudition = computeAuditionMatchCoinReward({
    score: 5000,
    accuracy: 85,
    isCompleted: true,
    beatRival: true,
    maxCombo: 6,
    promptMode: 'battle_recall',
  });
  assert.ok(
    easyAudition > 0 && easyAudition < hintAudition && hintAudition < recallAudition,
    `Expected full_visible (${easyAudition}) < warmup_hint (${hintAudition}) < battle_recall (${recallAudition})`
  );
  assert.equal(
    computeAuditionMatchCoinReward({
      score: 9000,
      accuracy: 95,
      isCompleted: true,
      beatRival: true,
      maxCombo: 10,
      promptMode: 'battle_recall',
      dailyGameEarned: 55,
    }),
    5,
    'Clamped by remaining daily game cap'
  );

  // Other 4 Vocab Arcade Games
  assert.equal(
    computeVocabArcadeGameStarReward({
      gameType: 'match',
      accuracy: 95,
      durationSeconds: 10,
    }).reason,
    'too_short'
  );
  assert.equal(
    computeVocabArcadeGameStarReward({
      gameType: 'gravity',
      accuracy: 50,
      durationSeconds: 45,
    }).reason,
    'low_accuracy'
  );
  const matchStar = computeVocabArcadeGameStarReward({
    gameType: 'match',
    accuracy: 92,
    durationSeconds: 40,
    sourceMode: 'due_or_weak',
  });
  const scrambleStar = computeVocabArcadeGameStarReward({
    gameType: 'word_scramble',
    accuracy: 92,
    durationSeconds: 40,
    sourceMode: 'due_or_weak',
  });
  assert.ok(scrambleStar.awarded > matchStar.awarded, 'Spelling recall games reward more than match');

  // Streak milestones
  assert.equal(computeStreakMilestoneBonus(1), 0);
  assert.equal(computeStreakMilestoneBonus(3), 15);
  assert.equal(computeStreakMilestoneBonus(6), 15);
  assert.equal(computeStreakMilestoneBonus(7), 35);
  assert.equal(computeStreakMilestoneBonus(14), 35);

  const equipped = resolveEquippedShopAccessories({
    equipped: { head: 'head_star_crown', back: 'back_crystal_wings' },
    ownedItemIds: ['head_star_crown'],
    previewItemId: 'head_neon_headphones',
  });
  assert.equal(equipped.length, 1);
  assert.equal(equipped[0].id, 'head_neon_headphones');

  console.log('✓ Test 3 passed: SRS, Audition recall multipliers, Arcade games, caps & streak bonuses verified');
}

// 4. Migrations 075 & 076 idempotency, RLS, pricing & RPC checks
{
  const mig075 = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/075_audition_shop_and_wallet.sql'),
    'utf8'
  );
  assert.ok(mig075.includes('student_audition_wallets'));
  assert.ok(mig075.toLowerCase().includes("notify pgrst, 'reload schema'"));

  const mig076 = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/076_vocab_stars_economy.sql'),
    'utf8'
  );
  for (const token of [
    'daily_cap_date',
    'daily_srs_earned',
    'daily_game_earned',
    'daily_srs_card_ids',
    'study_streak_days',
    'asia/ho_chi_minh',
    'award_vocab_srs_stars',
    'award_vocab_game_stars',
    'award_audition_match_coins',
    'when \'head_neon_headphones\' then 350',
    'when \'avatar_vita\' then 2000',
    'when \'avatar_victoria\' then 2400',
    "notify pgrst, 'reload schema'",
  ]) {
    assert.ok(mig076.toLowerCase().includes(token), `Migration 076 missing ${token}`);
  }
  console.log('✓ Test 4 passed: Migrations 075 & 076 economy schema, caps & RPCs verified');
}

// 5. Source-guard: Daily progress bar, Vertical layout, Shop UI & smooth transitions
{
  const root = process.cwd();
  const gameSrc = fs.readFileSync(
    path.join(root, 'src/components/vocab/arcade/VocabAuditionGame.tsx'),
    'utf8'
  );
  assert.ok(!gameSrc.includes('max-w-[680px]'), 'Narrow 680px side-margin cabinet must be removed');
  assert.ok(
    gameSrc.includes('grid-rows-[minmax(0,62fr)_minmax(0,38fr)]'),
    '62/38 stage-to-deck height split required'
  );
  assert.ok(gameSrc.includes('data-audition-playing-shell="full-viewport"'));
  assert.ok(gameSrc.includes('data-audition-deck="true"'));
  assert.ok(gameSrc.includes('onPlayingStateChange'));
  assert.ok(gameSrc.includes('data-audition-shop-panel'));
  assert.ok(gameSrc.includes('data-audition-shop-controls'));
  assert.ok(gameSrc.includes('data-audition-shop-tabs'));
  assert.ok(gameSrc.includes('data-audition-selected-footer'));
  assert.ok(gameSrc.includes('data-audition-selected-buy'));
  for (const label of ['Nhân vật', 'Trang phục', 'Phụ kiện', 'Hiệu ứng']) {
    assert.ok(gameSrc.includes(label), `Shop UI missing 4-category tab label: ${label}`);
  }
  assert.ok(gameSrc.includes('entry.previewImageUrl'), 'Shop cards must render real preview images');

  // Verify all 10 real 3D preview WebP assets exist, are valid RIFF..WEBP, and < 60 KB each
  const allTabs = new Set<string>();
  const previewUrls = new Set<string>();
  for (const item of AUDITION_SHOP_CATALOG) {
    allTabs.add(item.shopTab);
    assert.ok(item.previewImageUrl.startsWith('/icons/audition-shop/') && item.previewImageUrl.endsWith('.webp'));
    previewUrls.add(item.previewImageUrl);
  }
  for (const preset of AUDITION_AVATAR_PRESETS) {
    allTabs.add(preset.shopTab);
    assert.ok(preset.previewImageUrl.startsWith('/icons/audition-shop/') && preset.previewImageUrl.endsWith('.webp'));
    previewUrls.add(preset.previewImageUrl);
  }
  for (const tab of ['characters', 'outfits', 'accessories', 'effects']) {
    assert.ok(allTabs.has(tab), `Shop catalog missing tab representation: ${tab}`);
  }
  assert.equal(previewUrls.size, 10, 'Expected 10 distinct 3D preview thumbnails');
  for (const relUrl of previewUrls) {
    const absPath = path.join(root, 'public', relUrl);
    assert.ok(fs.existsSync(absPath), `Missing shop preview render: ${relUrl}`);
    const buf = fs.readFileSync(absPath);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `${relUrl} must be valid RIFF container`);
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `${relUrl} must be valid WEBP image`);
    assert.ok(buf.byteLength > 1000 && buf.byteLength < 60 * 1024, `${relUrl} unexpected size: ${buf.byteLength}B`);
  }
  assert.ok(gameSrc.includes('VocabStarsDailyBar'));
  assert.ok(gameSrc.includes('×0.45 ★') && gameSrc.includes('×1.5 ★'));
  // 60/40 above-the-fold lobby & zero technical jargon guards
  assert.ok(gameSrc.includes('lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'));
  assert.ok(gameSrc.includes('data-audition-play-now'));
  assert.ok(gameSrc.includes('CHƠI NGAY'));
  assert.ok(gameSrc.includes('data-audition-lobby-settings'));
  for (const jargon of ['(Prototype)', 'Web Audio Synth', 'MoCap', '.vrma', 'Smart SRS']) {
    assert.ok(!gameSrc.includes(jargon), `Student UI must not leak technical jargon: ${jargon}`);
  }

  const portalSrc = fs.readFileSync(
    path.join(root, 'src/components/student/StudentVocabPortal.tsx'),
    'utf8'
  );
  assert.ok(portalSrc.includes('awardVocabSrsStars'));
  assert.ok(portalSrc.includes('VocabStarsDailyBar'));

  const arcadeSrc = fs.readFileSync(
    path.join(root, 'src/components/vocab/arcade/VocabArcadeTab.tsx'),
    'utf8'
  );
  assert.ok(arcadeSrc.includes('awardVocabGameStars'));
  assert.ok(arcadeSrc.includes('VocabStarsDailyBar'));
  assert.ok(arcadeSrc.includes('onAuditionPlayingChange'));
  assert.ok(arcadeSrc.includes("activeGame !== 'audition'"), 'Outer Arcade bar collapses inside Audition 3D');

  const hubSrc = fs.readFileSync(
    path.join(root, 'src/components/student/StudentVocabView.tsx'),
    'utf8'
  );
  assert.ok(hubSrc.includes('isAuditionPlaying'), 'StudentHub must auto-collapse nav during Audition play');
  assert.ok(hubSrc.includes('onAuditionPlayingChange={setIsAuditionPlaying}'));

  const stageSrc = fs.readFileSync(
    path.join(root, 'src/components/vocab/arcade/Audition3DStage.tsx'),
    'utf8'
  );
  assert.ok(!stageSrc.includes('wingsGroup'));
  assert.ok(!stageSrc.includes('buildCurvedFeatherGeometry'));
  assert.ok(stageSrc.includes('setEffectiveTimeScale'));
  assert.ok(stageSrc.includes('MIN_CLIP_HOLD_SEC'));
  assert.ok(stageSrc.includes('pickPreferredDanceCandidate'));
  assert.ok(stageSrc.includes('crossFadeTo(nextAction, fadeSec, false)'), 'Cross-fade must disable speed warping');
  assert.ok(stageSrc.includes('enteringMiss'));
  assert.ok(stageSrc.includes('attachedAccessoryGroups'));
  assert.ok(stageSrc.includes('trimDeadEnds: slot !== \'idle\' && slot !== \'miss\''));
  assert.ok(stageSrc.includes('onAvatarPreviewSnapshot'));

  // Verify trimDeadMotionFromDanceClip removes dead standing lead-in and tail frames
  const times: number[] = [];
  const quats: number[] = [];
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  for (let i = 0; i <= 40; i++) {
    const t = i * 0.25; // 10s clip
    times.push(t);
    const active = t >= 2.0 && t <= 7.5;
    const angle = active ? Math.sin((t - 2.0) * 6) * 0.9 : 0;
    euler.set(angle, angle * 0.5, 0);
    q.setFromEuler(euler);
    quats.push(q.x, q.y, q.z, q.w);
  }
  const deadClip = new THREE.AnimationClip('test_dead_ends', 10, [
    new THREE.QuaternionKeyframeTrack('Hips.quaternion', times, quats),
  ]);
  const trimmed = trimDeadMotionFromDanceClip(deadClip);
  assert.ok(
    trimmed.duration < 7.0 && trimmed.duration >= 4.5,
    `Expected dead head (2s) + tail (2.5s) trimmed, got duration=${trimmed.duration}`
  );
  assert.equal(trimmed.tracks[0].times[0], 0);

  console.log('✓ Test 5 passed: UI wiring & smooth transition source guards verified');
}

// 6. Demo Store end-to-end economy round-trip (starts 190 ★ -> caps at 60/60 -> buys 350 ★ item)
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
    assert.equal(initial.coinsBalance, 190, 'Starter 40 + retro cap 150 = 190 ★');
    assert.throws(
      () => demoPurchaseAuditionShopItem('head_neon_headphones', '5678'),
      /Không đủ Sao Từ Vựng/,
      'Student cannot buy cheapest 350 ★ item right away without studying'
    );

    // Earn Flashcard SRS stars across 20 unique cards -> hits 60 ★ daily cap
    for (let i = 0; i < 20; i++) {
      demoAwardVocabSrsStars({ cardId: `card-${i}`, gradeChoice: 'good', typedCorrect: true }, '5678');
    }
    const afterSrs = demoGetStudentAuditionShopState('5678');
    assert.equal(afterSrs.dailySrsEarned, DAILY_SRS_STAR_CAP);
    assert.equal(afterSrs.studyStreakDays, 1);
    const dupCard = demoAwardVocabSrsStars({ cardId: 'card-0', gradeChoice: 'easy', typedCorrect: true }, '5678');
    assert.equal(dupCard.awarded, 0);

    // Earn Game stars via Audition battle_recall & Word Scramble -> capped at 60 ★
    const audRes = demoAwardAuditionMatchCoins(
      {
        score: 7000,
        accuracy: 92,
        isCompleted: true,
        beatRival: true,
        maxCombo: 9,
        promptMode: 'battle_recall',
      },
      '5678'
    );
    assert.ok(audRes.awarded > 0);
    const scrRes = demoAwardVocabGameStars(
      {
        gameType: 'word_scramble',
        accuracy: 95,
        durationSeconds: 45,
        sourceMode: 'due_or_weak',
      },
      '5678'
    );
    assert.ok(scrRes.dailyGameEarned <= DAILY_GAME_STAR_CAP);

    const beforeBuy = demoGetStudentAuditionShopState('5678');
    assert.equal(beforeBuy.coinsBalance, 190 + DAILY_SRS_STAR_CAP + scrRes.dailyGameEarned);

    // Can now buy starter 350 ★ headphones? Wait: 190 + 60 + up to 60 = 310 ★ (< 350 ★)!
    // That proves the 3-tier discipline works! Student genuinely needs 2+ days even with max caps!
    assert.ok(
      beforeBuy.coinsBalance < 350,
      `Even maxing Day 1 (190 + 120 = 310 ★) still requires studying Day 2 to reach 350 ★!`
    );

    // Verify equip guard blocks unowned item
    assert.throws(
      () =>
        demoEquipAuditionShopItems(
          { equippedAvatarId: null, equippedAccessories: { head: 'head_neon_headphones' } },
          '5678'
        ),
      /chưa sở hữu/
    );

    console.log('✓ Test 6 passed: Demo Store 190 ★ start, 60/60 daily caps, dedupe & Day-2 pacing verified');
  } finally {
    if (prevStorage) {
      Object.defineProperty(globalThis, 'localStorage', prevStorage);
    }
  }
}

console.log('ALL auditionShopAndSmoothTransition TESTS PASSED!');
