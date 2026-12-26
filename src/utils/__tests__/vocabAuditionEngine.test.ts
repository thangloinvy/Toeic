import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  AUDITION_INTRO_BEATS,
  AUDITION_SPEED_PROFILES,
  AUDITION_SWEET_SPOT,
  AUDITION_TRACKS,
  applyAuditionKeystroke,
  buildAuditionCharSlots,
  buildProgressiveAuditionDeck,
  buildTeacherAuditionTrackSpec,
  checkAuditionTurnInput,
  classifyAuditionFailureReason,
  computeAuditionIntroState,
  computeAuditionTurnPlan,
  computeAuditionTurnPromptState,
  computeEffectiveAuditionBpm,
  computeProgressiveTurnBeatBudget,
  computeTurnBeatBudget,
  gradeAuditionTiming,
  pickAuditionRandomIndices,
  shouldSpaceTriggerBeat,
  simulateRivalBotTurn,
} from '../vocabAuditionEngine';
import { resolveAuditionAssetFetchUrl } from '../auditionAssetCache';
import {
  buildDemoTestArcadeCards,
  computePersonalBests,
  mergeDemoTestArcadeCards,
  normalizeGridWord,
  selectVocabPoolForGame,
} from '../vocabGames';
import {
  AUDITION_AVATAR_PRESETS,
  AUDITION_MODELS_RELEASE_BASE,
  getVrmLocalAxisSign,
  pickRivalAvatarPreset,
} from '../vrmDanceChoreography';
import {
  MIXAMO_VRM_RIG_MAP,
  computeMixamoHipsScale,
  inferAuditionDanceSlotFromFilename,
  normalizeMixamoBoneName,
  stabilizeDanceClipRootMotion,
} from '../mixamoVrmRetarget';
import {
  AUDITION_HAND_TRAIL_PRESETS,
  computeHandTrailVisualState,
  createAuditionHandTrailRig,
} from '../auditionHandTrailVfx';

console.log('Running vocabAuditionEngine.test.ts...');

// 1. Generous dynamic beat budgets scale with word length, BPM and pace mode
{
  assert.ok(AUDITION_TRACKS.length >= 4);
  const shortNormal = computeTurnBeatBudget('fee', 92, 'normal');
  assert.equal(shortNormal.measures, 2);
  assert.equal(shortNormal.totalBeats, 8);
  assert.equal(shortNormal.isFinishMove, false);

  const shortRelaxed = computeTurnBeatBudget('fee', 92, 'relaxed');
  assert.equal(shortRelaxed.measures, 3);
  assert.equal(shortRelaxed.totalBeats, 12);

  const shortFast = computeTurnBeatBudget('fee', 92, 'fast');
  assert.equal(shortFast.measures, 1);

  const medium = computeTurnBeatBudget('contract', 92, 'normal');
  assert.equal(medium.measures, 3);
  assert.equal(medium.totalBeats, 12);
  assert.equal(medium.isFinishMove, false);

  const longWord = computeTurnBeatBudget('reimbursement', 92, 'normal');
  assert.equal(longWord.measures, 4);
  assert.equal(longWord.totalBeats, 16);
  assert.equal(longWord.isFinishMove, true);

  const fastBpmBump = computeTurnBeatBudget('contract', 120, 'normal');
  assert.equal(fastBpmBump.measures, 4, 'High BPM adds +1 comfort measure');

  const phrase = computeTurnBeatBudget('set up', 92, 'normal');
  assert.equal(phrase.measures, 4);
  assert.equal(phrase.isFinishMove, true);
  console.log('✓ Test 1 passed: Comfortable Audition beat budgets scale by word length, BPM & pace');
}

// 2. Timing judgment & combo/fever/finish multipliers
{
  const perf = gradeAuditionTiming({
    beatProgress: AUDITION_SWEET_SPOT,
    typedCorrect: true,
    combo: 2,
    perfectChain: 1,
    isFinishMove: false,
    isFever: false,
  });
  assert.equal(perf.grade, 'PERFECT');
  assert.equal(perf.points, 1000 + 2 * 200 + 150);
  assert.equal(perf.nextCombo, 3);
  assert.equal(perf.nextPerfectChain, 2);
  assert.equal(perf.danceState, 'perfect');

  const finishFeverPerf = gradeAuditionTiming({
    beatProgress: AUDITION_SWEET_SPOT + 0.02,
    typedCorrect: true,
    combo: 4,
    perfectChain: 2,
    isFinishMove: true,
    isFever: true,
  });
  assert.equal(finishFeverPerf.grade, 'PERFECT');
  assert.equal(finishFeverPerf.danceState, 'fever');
  // Base = 1000 + 800 + 300 = 2100 * 2 (Finish) * 1.5 (Fever) = 6300
  assert.equal(finishFeverPerf.points, 6300);

  const great = gradeAuditionTiming({
    beatProgress: AUDITION_SWEET_SPOT - 0.1,
    typedCorrect: true,
    combo: 1,
    isFinishMove: false,
    isFever: false,
  });
  assert.equal(great.grade, 'GREAT');
  assert.equal(great.nextCombo, 2);

  const wrongSpelling = gradeAuditionTiming({
    beatProgress: AUDITION_SWEET_SPOT,
    typedCorrect: false,
    combo: 5,
    perfectChain: 3,
    isFinishMove: true,
    isFever: true,
  });
  assert.equal(wrongSpelling.grade, 'MISS');
  assert.equal(wrongSpelling.points, 0);
  assert.equal(wrongSpelling.nextCombo, 0);
  assert.equal(wrongSpelling.nextPerfectChain, 0);
  assert.equal(wrongSpelling.danceState, 'miss');

  const wayTooEarly = gradeAuditionTiming({
    beatProgress: 0.25,
    typedCorrect: true,
    combo: 3,
    isFinishMove: false,
    isFever: false,
  });
  assert.equal(wayTooEarly.grade, 'MISS');
  console.log('✓ Test 2 passed: Audition timing judgments, Finish Move x2 & Fever x1.5');
}

// 3. Spacebar trigger guard for multi-word phrases vs single words
{
  assert.equal(shouldSpaceTriggerBeat('propos', 'proposal'), true);
  assert.equal(shouldSpaceTriggerBeat('set', 'set up'), false);
  assert.equal(shouldSpaceTriggerBeat('set up', 'set up'), true);
  console.log('✓ Test 3 passed: Multi-word phrase Space key guard');
}

// 4. Character slots: full_visible 100%, warmup_hint scaffold, strict Active Recall & cursor
{
  const fullVisible = buildAuditionCharSlots('proposal', 'pro', 'full_visible');
  assert.equal(fullVisible.every((s) => s.hintChar !== null), true, 'full_visible must show 100% of letters');
  assert.equal(fullVisible[3].isNextCursor, true, 'index 3 must be highlighted as next cursor');
  assert.equal(fullVisible[4].hintChar, 'o');

  const warmup = buildAuditionCharSlots('proposal', 'pro', 'warmup_hint');
  assert.equal(warmup[0].status, 'correct');
  assert.equal(warmup[2].status, 'correct');
  assert.equal(warmup[7].status, 'pending');
  assert.equal(warmup[7].hintChar, 'l');

  const battle = buildAuditionCharSlots('proposal', 'prx', 'battle_recall');
  assert.equal(battle[2].status, 'wrong');
  assert.equal(battle[7].hintChar, null, 'battle_recall must mask all remaining letters');
  console.log('✓ Test 4 passed: Character slots support full_visible, warmup_hint & battle_recall');
}

// 5. Rival Bot simulation & Personal Best tracking
{
  const botPerf = simulateRivalBotTurn('rival_idol', 4, true, () => 0.1);
  assert.equal(botPerf.grade, 'PERFECT');
  assert.ok(botPerf.points >= 2000);

  const bests = computePersonalBests([
    {
      id: 'g1',
      student_id: 's1',
      game_type: 'audition',
      score: 14500,
      duration_seconds: 55,
      accuracy: 92,
      missed_words: ['clause'],
      played_at: '2026-12-16T00:00:00Z',
    },
  ]);
  assert.equal(bests.audition?.bestScore, 14500);
  console.log('✓ Test 5 passed: Rival bot & audition personal best tracking');
}

// 6. SQL Migration 053, Vercel CSP/rewrites & Vite three-stage lazy chunk isolation
{
  const rootDir = process.cwd();
  const migSrc = fs.readFileSync(
    path.join(rootDir, 'supabase/migrations/053_vocab_audition_game_type.sql'),
    'utf8'
  );
  assert.ok(migSrc.includes("'audition'"));
  assert.ok(migSrc.toLowerCase().includes('notify pgrst'));

  const viteSrc = fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf8');
  assert.ok(viteSrc.includes("'three-stage'"));
  assert.ok(viteSrc.includes('@pixiv'));

  const vercelSrc = fs.readFileSync(path.join(rootDir, 'vercel.json'), 'utf8');
  assert.ok(vercelSrc.includes('blob:'), 'CSP connect-src must allow blob: for local VRM/GLB loading');
  assert.ok(vercelSrc.includes('models/'), 'Vercel rewrites must exclude /models/ binary assets');
  console.log('✓ Test 6 passed: Migration 053, Vercel CSP/models & lazy three-stage Vite chunk verified');
}

// 7. CC0 Anime VRM Presets (Basic Starter First + Shop VIP Locked) & Binary Validation
{
  assert.equal(AUDITION_AVATAR_PRESETS.length, 4);
  assert.equal(AUDITION_AVATAR_PRESETS[0].id, 'shibu');
  assert.equal(AUDITION_AVATAR_PRESETS[0].tier, 'basic');
  assert.equal(AUDITION_AVATAR_PRESETS[1].id, 'shibu_casual');
  assert.equal(AUDITION_AVATAR_PRESETS[1].tier, 'basic');
  const vitaPreset = AUDITION_AVATAR_PRESETS.find((p) => p.id === 'vita');
  const victoriaPreset = AUDITION_AVATAR_PRESETS.find((p) => p.id === 'victoria');
  assert.equal(vitaPreset?.tier, 'shop_premium');
  assert.ok((vitaPreset?.priceCoins ?? 0) > 0);
  assert.equal(victoriaPreset?.tier, 'shop_premium');
  assert.ok((victoriaPreset?.priceCoins ?? 0) > 0);

  for (const preset of AUDITION_AVATAR_PRESETS) {
    const rival = pickRivalAvatarPreset(preset.id);
    assert.notEqual(
      rival.id,
      preset.id,
      'Rival idol must differ from player idol'
    );
    assert.equal(
      rival.tier,
      'basic',
      'Rival idol must wear basic starter outfit, never unpaid VIP gear'
    );
    assert.ok(
      preset.modelUrl.startsWith(`${AUDITION_MODELS_RELEASE_BASE}/`) &&
        preset.modelUrl.endsWith('.vrm'),
      `${preset.id} must point to GitHub Release audition-models-v1 .vrm asset`
    );
    assert.equal(
      resolveAuditionAssetFetchUrl(preset.modelUrl),
      `/api/audition-asset?url=${encodeURIComponent(preset.modelUrl)}`,
      `${preset.id} must auto-route through CORS-safe /api/audition-asset proxy`
    );
  }
  // Rival modes must give distinct starter outfits while staying tier 'basic'
  const rookieRival = pickRivalAvatarPreset('shibu', 'rival_rookie');
  const dancerRival = pickRivalAvatarPreset('shibu', 'rival_dancer');
  const idolRival = pickRivalAvatarPreset('shibu', 'rival_idol');
  assert.equal(rookieRival.tier, 'basic');
  assert.equal(dancerRival.tier, 'basic');
  assert.equal(idolRival.tier, 'basic');
  assert.notEqual(rookieRival.outfitTint?.clothHex, dancerRival.outfitTint?.clothHex);
  assert.notEqual(dancerRival.outfitTint?.clothHex, idolRival.outfitTint?.clothHex);
  assert.notEqual(rookieRival.outfitTint?.clothHex, idolRival.outfitTint?.clothHex);

  console.log('✓ Test 7 passed: Basic Shibu default, Shop VIP tiers & GitHub Release proxy URLs validated');
}

// 8. Demo PIN 5678 & Test Student Starter Arcade Pack + Migration 056
{
  const demoDeck = buildDemoTestArcadeCards('stu-demo-5678');
  assert.equal(demoDeck.length, 12);
  const uniqueWords = new Set(demoDeck.map((c) => c.word.trim().toLowerCase()));
  assert.equal(uniqueWords.size, 12);
  for (const card of demoDeck) {
    assert.equal(card.status, 'approved');
    assert.equal(card.cohort, 'recent');
    const { gridWord } = normalizeGridWord(card.word);
    assert.ok(
      gridWord.length >= 2 && gridWord.length <= 14,
      `Starter card word "${card.word}" must fit Word Search grid limits`
    );
    assert.ok(
      card.example_sentence.toLowerCase().includes(card.word.toLowerCase()),
      `Starter card example must contain "${card.word}" for Gravity Cloze`
    );
  }

  // PIN 5678 with 0 cards unlocks full 12-word pool across both source modes
  const mergedPin = mergeDemoTestArcadeCards([], { pin: '5678', isTestAccount: false });
  assert.equal(mergedPin.usingDemoStarterPack, true);
  assert.equal(selectVocabPoolForGame(mergedPin.cards, 'due_or_weak').length, 12);
  assert.equal(selectVocabPoolForGame(mergedPin.cards, 'all').length, 12);

  // Test account with redacted PIN and 2 cards unlocks >= 8 cards without duplicating
  const partialCards = demoDeck.slice(0, 2);
  const mergedTestAcct = mergeDemoTestArcadeCards(partialCards, {
    pin: '',
    isTestAccount: true,
    studentId: 'stu-test-only',
  });
  assert.equal(mergedTestAcct.usingDemoStarterPack, true);
  assert.equal(selectVocabPoolForGame(mergedTestAcct.cards, 'all').length, 12);

  // Real student with < 4 cards remains unchanged (no fake starter cards injected)
  const realStudentResult = mergeDemoTestArcadeCards(partialCards, {
    pin: '4601',
    isTestAccount: false,
  });
  assert.equal(realStudentResult.usingDemoStarterPack, false);
  assert.equal(realStudentResult.cards.length, 2);

  // Test student who already has >= 8 approved real words keeps their own deck
  const richDeck = demoDeck.slice(0, 8);
  const richTestResult = mergeDemoTestArcadeCards(richDeck, {
    pin: '5678',
    isTestAccount: true,
  });
  assert.equal(richTestResult.usingDemoStarterPack, false);
  assert.equal(richTestResult.cards.length, 8);

  const rootDir = process.cwd();
  const mig056 = fs.readFileSync(
    path.join(rootDir, 'supabase/migrations/056_unlock_demo_5678_vocab_arcade.sql'),
    'utf8'
  );
  assert.ok(mig056.includes("'5678'"));
  assert.ok(mig056.includes('is_test_student'));
  assert.ok(mig056.includes('vocab_cards'));
  assert.ok(mig056.includes("'recent'"));
  assert.ok(mig056.toLowerCase().includes('notify pgrst'));
  console.log('✓ Test 8 passed: PIN 5678 & Test Account starter deck unlock + Migration 056 verified');
}

// 9. Mixamo FBX -> VRM Retargeting, Manifest & Studio Post-Processing Stage Wiring
{
  assert.equal(normalizeMixamoBoneName('mixamorig1:Hips'), 'mixamorigHips');
  assert.equal(normalizeMixamoBoneName('Armature|mixamorigSpine2'), 'mixamorigSpine2');
  assert.equal(normalizeMixamoBoneName('LeftArm'), 'mixamorigLeftArm');
  assert.equal(MIXAMO_VRM_RIG_MAP.mixamorigHips, 'hips');
  assert.equal(MIXAMO_VRM_RIG_MAP.mixamorigHead, 'head');
  assert.equal(MIXAMO_VRM_RIG_MAP.mixamorigLeftArm, 'leftUpperArm');
  assert.equal(MIXAMO_VRM_RIG_MAP.mixamorigRightUpLeg, 'rightUpperLeg');

  assert.equal(inferAuditionDanceSlotFromFilename('HipHop_Dancing.fbx'), 'groove');
  assert.equal(inferAuditionDanceSlotFromFilename('Star_Finish_Move.fbx'), 'perfect');
  assert.equal(inferAuditionDanceSlotFromFilename('Club_Fever_Samba.fbx'), 'fever');
  assert.equal(inferAuditionDanceSlotFromFilename('House_Pop_Great.fbx'), 'great');
  assert.equal(inferAuditionDanceSlotFromFilename('Happy_Idle.fbx'), 'idle');
  assert.equal(inferAuditionDanceSlotFromFilename('Defeated_Miss.fbx'), 'miss');

  const rootDir = process.cwd();
  const manifestPath = path.join(rootDir, 'public/models/audition/animations/manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'Missing Mixamo animation manifest.json');
  const manifestJson = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    clips?: Record<string, unknown>;
  };
  assert.ok(manifestJson && typeof manifestJson.clips === 'object');

  const stageSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/vocab/arcade/Audition3DStage.tsx'),
    'utf8'
  );
  assert.ok(stageSrc.includes('RoomEnvironment'));
  assert.ok(stageSrc.includes('EffectComposer'));
  assert.ok(stageSrc.includes('UnrealBloomPass'));
  assert.ok(stageSrc.includes('Reflector'));
  assert.ok(stageSrc.includes('crossFadeTo'));
  console.log('✓ Test 9 passed: Mixamo FBX retargeting, manifest.json & Bloom/Reflector stage verified');
}

// 10. Built-in .vrma MoCap Pack, VRM 0.0 Axis Conjugation, Scale Fix & Root Stabilizer
{
  const rootDir = process.cwd();
  const animDir = path.join(rootDir, 'public/models/audition/animations');
  const manifest = JSON.parse(
    fs.readFileSync(path.join(animDir, 'manifest.json'), 'utf8')
  ) as { clips: Record<string, string> };

  const requiredSlots = ['idle', 'groove', 'great', 'perfect', 'fever', 'miss'] as const;
  for (const slot of requiredSlots) {
    const file = manifest.clips[slot];
    assert.ok(file && file.endsWith('.vrma'), `Slot ${slot} must reference a .vrma clip`);
    const fullPath = path.join(animDir, file);
    assert.ok(fs.existsSync(fullPath), `Missing VRMA file ${file}`);
    const header = fs.readFileSync(fullPath).subarray(0, 4).toString('ascii');
    assert.equal(header, 'glTF', `${file} must be valid binary glTF/VRMA`);
  }

  assert.equal(inferAuditionDanceSlotFromFilename('Salsa_Great.vrma'), 'great');
  assert.equal(inferAuditionDanceSlotFromFilename('Breakdance_Fever.vrma'), 'fever');
  assert.equal(inferAuditionDanceSlotFromFilename('Dance_Loop.vrma'), 'groove');
  assert.equal(inferAuditionDanceSlotFromFilename('Idle_No_Loop.vrma'), 'miss');

  assert.equal(getVrmLocalAxisSign('0'), -1);
  assert.equal(getVrmLocalAxisSign('1'), 1);
  assert.equal(getVrmLocalAxisSign(undefined), 1);

  const cmScale = computeMixamoHipsScale(0.92, 100);
  assert.ok(Math.abs(cmScale - 0.0092) < 1e-6, `Expected ~0.0092 scale for cm Mixamo, got ${cmScale}`);
  assert.equal(computeMixamoHipsScale(0.92, 0), 1);

  const hipsTrack = new THREE.VectorKeyframeTrack(
    'Normalized_J_Bip_C_Hips.position',
    [0, 0.5, 1.0],
    [
      0.8, 0.95, -0.4,
      2.5, 1.12, 1.2,
      0.8, 0.10, -0.4,
    ]
  );
  const clip = new THREE.AnimationClip('test_stabilize', 1.0, [hipsTrack]);
  stabilizeDanceClipRootMotion(clip, 'Normalized_J_Bip_C_Hips', {
    maxHorizontalRadius: 0.32,
    minHipsY: 0.35,
  });
  const vals = Array.from(hipsTrack.values);
  assert.ok(Math.abs(vals[0]) < 1e-6 && Math.abs(vals[2]) < 1e-6, 'Frame 0 centered at X/Z origin');
  const frame1R = Math.hypot(vals[3], vals[5]);
  assert.ok(frame1R <= 0.3201, `Runaway X/Z drift clamped to <= 0.32m (got ${frame1R})`);
  assert.ok(Math.abs(vals[4] - 1.12) < 1e-5, 'Vertical bounce Y preserved');
  assert.ok(Math.abs(vals[7] - 0.35) < 1e-5, 'Extreme floor sinking clamped to minHipsY');

  console.log('✓ Test 10 passed: 6 .vrma MoCap files, VRM 0.0 axis sign, cm FBX scale & root stabilizer verified');
}

// 11. Teacher Songs, Progressive 1-Letter Random Target Ramp & 4 Distinct Speed Profiles
{
  const turn0 = computeAuditionTurnPlan({
    word: 'budget',
    turnIndex: 0,
    totalTurns: 8,
    progressiveEnabled: true,
    seed: 2026,
  });
  assert.equal(turn0.requiredLetters, 1);
  assert.equal(turn0.targetIndices.length, 1);
  assert.equal(turn0.activeTargetSlice, 'budget'[turn0.targetIndices[0]]);
  assert.equal(turn0.isFullWord, false);

  // Turn 2+: whole CHUNKS (root first, then prefix/suffix) instead of random letters
  const turn1 = computeAuditionTurnPlan({
    word: 'agenda',
    turnIndex: 1,
    totalTurns: 8,
    progressiveEnabled: true,
    seed: 2026,
  });
  assert.equal(turn1.isChunked, true);
  assert.equal(turn1.activeTargetSlice, 'gen', 'Heaviest syllable (the stressed one) is typed first');
  assert.equal(turn1.requiredLetters, 3);
  assert.deepEqual(turn1.targetIndices, [1, 2, 3], 'Chunk letters are contiguous and in reading order');
  assert.equal(turn1.chunkSummary, 'Âm tiết');

  const prefixed = computeAuditionTurnPlan({
    word: 'reimbursement',
    turnIndex: 3,
    totalTurns: 12,
    progressiveEnabled: true,
    seed: 1,
  });
  assert.equal(prefixed.isChunked, true);
  assert.ok(prefixed.chunkSummary?.includes('Gốc từ'));
  assert.equal(
    prefixed.activeTargetSlice,
    prefixed.targetIndices.map((i) => 'reimbursement'[i]).join('')
  );

  // Same word + same turn is deterministic (no random letters => learnable rule)
  const again = computeAuditionTurnPlan({
    word: 'reimbursement',
    turnIndex: 3,
    totalTurns: 12,
    progressiveEnabled: true,
    seed: 999,
  });
  assert.deepEqual(again.targetIndices, prefixed.targetIndices);

  const battlePlan = computeAuditionTurnPlan({
    word: 'budget',
    turnIndex: 0,
    totalTurns: 8,
    progressiveEnabled: true,
    promptMode: 'battle_recall',
    seed: 2026,
  });
  assert.equal(battlePlan.isFullWord, true);
  assert.equal(battlePlan.requiredLetters, 'budget'.length);

  const finalTurn = computeAuditionTurnPlan({
    word: 'reimbursement',
    turnIndex: 7,
    totalTurns: 8,
    progressiveEnabled: true,
    seed: 2026,
  });
  assert.equal(finalTurn.isFullWord, true);
  assert.equal(finalTurn.requiredLetters, 'reimbursement'.length);
  assert.equal(finalTurn.isFinishMove, true);

  assert.equal(checkAuditionTurnInput('ud', 'ud', 'budget'), true);
  assert.equal(checkAuditionTurnInput('budget', 'u', 'budget'), true);
  assert.equal(checkAuditionTurnInput('x', 'u', 'budget'), false);

  const progressiveSlots = buildAuditionCharSlots('budget', 'b', 'full_visible', 1);
  assert.equal(progressiveSlots[0].status, 'correct');
  assert.equal(progressiveSlots[1].status, 'auto');
  assert.equal(progressiveSlots[1].isAutoFilled, true);
  assert.equal(progressiveSlots[5].status, 'auto');

  const progressiveDeck = buildProgressiveAuditionDeck(
    [
      { word: 'reimbursement' },
      { word: 'fee' },
      { word: 'budget' },
      { word: 'accommodation' },
    ],
    4,
    (arr) => arr
  );
  assert.ok(progressiveDeck[0].word.length <= progressiveDeck[3].word.length);

  const speedModes = ['ultra_slow', 'relaxed', 'normal', 'fast', 'crazy'] as const;
  const bpms = speedModes.map((m) => computeEffectiveAuditionBpm(100, m));
  const timeScales = speedModes.map((m) => AUDITION_SPEED_PROFILES[m].danceTimeScale);
  const mults = speedModes.map((m) => AUDITION_SPEED_PROFILES[m].scoreMultiplier);
  const durations = speedModes.map(
    (m) =>
      computeProgressiveTurnBeatBudget({
        word: 'contract',
        requiredLetters: 4,
        bpm: 100,
        pace: m,
      }).durationSec
  );
  for (let i = 1; i < speedModes.length; i++) {
    assert.ok(bpms[i] > bpms[i - 1], `Expected increasing BPM: ${bpms}`);
    assert.ok(timeScales[i] > timeScales[i - 1], `Expected increasing danceTimeScale: ${timeScales}`);
    assert.ok(mults[i] > mults[i - 1], `Expected increasing scoreMultiplier: ${mults}`);
    assert.ok(durations[i] < durations[i - 1], `Expected tighter duration at higher speed: ${durations}`);
  }

  // Human typing speed basis: normal ≈ 40 WPM (3.3 CPS), fair real-world duration across slow vs fast BPM songs
  const normal8SlowBpm = computeProgressiveTurnBeatBudget({
    word: 'contract',
    requiredLetters: 8,
    bpm: 85,
    pace: 'normal',
    promptMode: 'full_visible',
  });
  const normal8FastBpm = computeProgressiveTurnBeatBudget({
    word: 'contract',
    requiredLetters: 8,
    bpm: 149,
    pace: 'normal',
    promptMode: 'full_visible',
  });
  assert.equal(normal8SlowBpm.equivalentWpm, 40);
  assert.equal(normal8FastBpm.equivalentWpm, 40);
  assert.ok(
    Math.abs(normal8SlowBpm.durationSec - normal8FastBpm.durationSec) < 0.8,
    `Expected consistent real-world typing duration across BPMs: ${normal8SlowBpm.durationSec}s vs ${normal8FastBpm.durationSec}s`
  );
  assert.ok(
    normal8SlowBpm.durationSec >= 4.5 && normal8SlowBpm.durationSec <= 6.2,
    `Expected realistic ~5.1s bar for 8 chars at 40 WPM, got ${normal8SlowBpm.durationSec}s`
  );

  // Recall modes grant extra thinking cushion on hidden words
  const visible = computeProgressiveTurnBeatBudget({
    word: 'contract',
    requiredLetters: 8,
    bpm: 120,
    pace: 'normal',
    promptMode: 'full_visible',
  });
  const hidden = computeProgressiveTurnBeatBudget({
    word: 'contract',
    requiredLetters: 8,
    bpm: 120,
    pace: 'normal',
    promptMode: 'battle_recall',
  });
  assert.ok(hidden.durationSec > visible.durationSec, 'Hidden recall mode must give extra thinking time');

  const customTrack = buildTeacherAuditionTrackSpec({
    id: 'song-1',
    title: 'APT.',
    artist: 'ROSÉ',
    vibe: 'Pop',
    audio_url: 'https://example.com/apt.mp3',
    bpm: 149,
    accent_hex: '#ec4899',
    secondary_hex: '#22d3ee',
    created_at: new Date().toISOString(),
  });
  assert.equal(customTrack.isTeacherTrack, true);
  assert.equal(customTrack.audioUrl, 'https://example.com/apt.mp3');
  assert.equal(customTrack.bpm, 149);

  const mig057 = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/057_audition_teacher_songs.sql'),
    'utf8'
  );
  assert.ok(mig057.includes('audition_songs'));
  assert.ok(mig057.includes('audition-audio'));
  assert.ok(mig057.includes('get_student_audition_songs'));
  assert.ok(mig057.toLowerCase().includes('notify pgrst'));

  console.log('✓ Test 11 passed: Teacher songs, progressive 1-letter ramp, 4 speeds & Migration 057 verified');
}

// 12. Wings Removed, Student Upload Lock-down & Teacher-Only Asset Management (Migration 058)
{
  const rootDir = process.cwd();
  const studentUiSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/vocab/arcade/VocabAuditionGame.tsx'),
    'utf8'
  );
  assert.ok(
    !/type\s*=\s*["']file["']/i.test(studentUiSrc),
    'Student Audition UI must NOT contain any <input type="file"> upload controls'
  );
  assert.ok(studentUiSrc.includes('getStudentAuditionAssets'));
  assert.ok(studentUiSrc.includes('shop_premium') || studentUiSrc.includes('unlocked'));

  const stageSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/vocab/arcade/Audition3DStage.tsx'),
    'utf8'
  );
  assert.ok(!stageSrc.includes('wingsGroup'), 'Procedural wingsGroup must be removed from 3D stage');
  assert.ok(!stageSrc.includes('buildCurvedFeatherGeometry'), 'Procedural feather wing mesh must be removed');
  assert.ok(stageSrc.includes('applyBasicOutfitTint'));

  const teacherPanelSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/teacher/TeacherAuditionSongsPanel.tsx'),
    'utf8'
  );
  assert.ok(teacherPanelSrc.includes('.vrm') && teacherPanelSrc.includes('.vrma'));
  assert.ok(teacherPanelSrc.includes('shop_premium'));

  const mig058 = fs.readFileSync(
    path.join(rootDir, 'supabase/migrations/058_audition_teacher_assets.sql'),
    'utf8'
  );
  assert.ok(mig058.includes('audition_avatars'));
  assert.ok(mig058.includes('audition_dance_clips'));
  assert.ok(mig058.includes('audition-models'));
  assert.ok(mig058.includes('audition-animations'));
  assert.ok(mig058.includes('get_student_audition_assets'));
  assert.ok(mig058.includes('shop_premium'));
  assert.ok(mig058.toLowerCase().includes('notify pgrst'));

  console.log('✓ Test 12 passed: Wings removed, student upload locked & teacher-only assets Migration 058 verified');
}

// 13. Original 1.0x Song Playback, Single-Bar Sweep, Random Keycaps, Wrong-Reset & Balanced TTS Volume
{
  // Seeded random indices are sorted left-to-right, skip spaces, and vary across words/seeds
  const idxA = pickAuditionRandomIndices('check in', 2, 101);
  const idxB = pickAuditionRandomIndices('check in', 2, 202);
  assert.equal(idxA.length, 2);
  assert.equal(idxB.length, 2);
  assert.ok(idxA[0] < idxA[1]);
  assert.ok(idxB[0] < idxB[1]);
  assert.ok(!idxA.includes(5) && !idxB.includes(5), 'Space index must never be highlighted as a target key');
  const idxC = pickAuditionRandomIndices('reimbursement', 1, 999);
  const idxD = pickAuditionRandomIndices('reimbursement', 1, 444);
  assert.ok(idxC[0] !== 0 || idxD[0] !== 0, 'Random picker should pick non-zero indices across seeds');

  // Non-destructive Audition left-to-right keystroke evaluator (preserves already-typed prefix on wrong key)
  const k1 = applyAuditionKeystroke({ currentTyped: '', keyChar: 'u', activeTargetSlice: 'ug' });
  assert.equal(k1.outcome, 'correct');
  assert.equal(k1.nextTyped, 'u');
  const kWrong = applyAuditionKeystroke({ currentTyped: k1.nextTyped, keyChar: 'z', activeTargetSlice: 'ug' });
  assert.equal(kWrong.outcome, 'wrong_key');
  assert.equal(kWrong.nextTyped, 'u', 'Wrong keystroke must preserve already-typed correct letters');
  assert.equal(kWrong.keyOrderIndex, 1);
  assert.equal(kWrong.expectedChar, 'g');
  assert.equal(kWrong.pressedChar, 'z');
  const kDone = applyAuditionKeystroke({ currentTyped: 'u', keyChar: 'G', activeTargetSlice: 'ug' });
  assert.equal(kDone.outcome, 'completed');
  assert.equal(kDone.nextTyped, 'ug');

  // 3-state sequential turn prompt: typing -> wait_yellow -> hit_space
  assert.deepEqual(
    computeAuditionTurnPromptState({ isTypedComplete: false, beatProgress: 0.2, paceMode: 'normal' }),
    { phase: 'typing', label: 'Gõ các phím được tô sáng' }
  );
  assert.deepEqual(
    computeAuditionTurnPromptState({ isTypedComplete: true, beatProgress: 0.45, paceMode: 'normal' }),
    { phase: 'wait_yellow', label: 'Chờ vạch vàng' }
  );
  assert.deepEqual(
    computeAuditionTurnPromptState({ isTypedComplete: true, beatProgress: AUDITION_SWEET_SPOT, paceMode: 'normal' }),
    { phase: 'hit_space', label: 'SPACE!' }
  );

  // Spelling vs timing failure classifier
  const incFail = classifyAuditionFailureReason({
    reason: 'space',
    typedCorrect: false,
    typedLength: 2,
    requiredLength: 5,
    wrongKeyCount: 0,
    beatProgress: 0.78,
  });
  assert.equal(incFail.category, 'spelling');
  assert.equal(incFail.code, 'incomplete_typing');
  assert.equal(incFail.label, 'Gõ thiếu chữ');

  const wrongSpaceFail = classifyAuditionFailureReason({
    reason: 'space',
    typedCorrect: false,
    typedLength: 0,
    requiredLength: 4,
    wrongKeyCount: 2,
    beatProgress: 0.65,
  });
  assert.equal(wrongSpaceFail.category, 'spelling');
  assert.equal(wrongSpaceFail.code, 'wrong_key_typing');
  assert.equal(wrongSpaceFail.label, 'Sai phím');

  const wrongTimeoutFail = classifyAuditionFailureReason({
    reason: 'timeout',
    typedCorrect: false,
    typedLength: 3,
    requiredLength: 5,
    wrongKeyCount: 1,
    beatProgress: 1.15,
  });
  assert.equal(wrongTimeoutFail.category, 'spelling');
  assert.equal(wrongTimeoutFail.code, 'wrong_key_typing');
  assert.equal(wrongTimeoutFail.label, 'Sai phím');

  const earlyFail = classifyAuditionFailureReason({
    reason: 'space',
    typedCorrect: true,
    typedLength: 4,
    requiredLength: 4,
    wrongKeyCount: 0,
    beatProgress: 0.35,
  });
  assert.equal(earlyFail.category, 'timing');
  assert.equal(earlyFail.code, 'too_early');
  assert.equal(earlyFail.label, 'Bấm quá sớm');

  const lateFail = classifyAuditionFailureReason({
    reason: 'space',
    typedCorrect: true,
    typedLength: 4,
    requiredLength: 4,
    wrongKeyCount: 0,
    beatProgress: 0.98,
  });
  assert.equal(lateFail.category, 'timing');
  assert.equal(lateFail.code, 'too_late');
  assert.equal(lateFail.label, 'Bấm quá muộn');

  const lateTimeoutFail = classifyAuditionFailureReason({
    reason: 'timeout',
    typedCorrect: true,
    typedLength: 4,
    requiredLength: 4,
    wrongKeyCount: 0,
    beatProgress: 1.15,
  });
  assert.equal(lateTimeoutFail.category, 'timing');
  assert.equal(lateTimeoutFail.code, 'too_late');
  assert.equal(lateTimeoutFail.label, 'Bấm quá muộn');

  // Target-index slots across all 3 prompt modes
  const fullSlots = buildAuditionCharSlots('budget', 'u', 'full_visible', { targetIndices: [1, 3] });
  assert.equal(fullSlots[0].status, 'auto');
  assert.equal(fullSlots[0].hintChar, 'b');
  assert.equal(fullSlots[1].status, 'correct');
  assert.equal(fullSlots[1].isTargetKey, true);
  assert.equal(fullSlots[3].status, 'pending');
  assert.equal(fullSlots[3].isTargetKey, true);
  assert.equal(fullSlots[3].isNextCursor, true);
  assert.equal(fullSlots[3].hintChar, 'g');

  const warmupSlots = buildAuditionCharSlots('budget', '', 'warmup_hint', {
    targetIndices: [1, 3],
    wrongFlashOrderIndex: 0,
  });
  assert.equal(warmupSlots[0].hintChar, 'b', 'warmup_hint shows context background letter');
  assert.equal(warmupSlots[1].hintChar, null, 'warmup_hint masks active target keycap as ?');
  assert.equal(warmupSlots[1].status, 'wrong', 'wrongFlashOrderIndex highlights exact active key in red');

  const recallSlots = buildAuditionCharSlots('budget', '', 'battle_recall', {
    targetIndices: [0, 1, 2, 3, 4, 5],
  });
  assert.equal(recallSlots.every((s) => s.hintChar === null), true, 'battle_recall hides all letters');

  const rootDir = process.cwd();
  const engineSrc = fs.readFileSync(path.join(rootDir, 'src/utils/vocabAuditionEngine.ts'), 'utf8');
  assert.ok(engineSrc.includes('audio.playbackRate = 1;'), 'Real uploaded songs must lock playbackRate = 1');
  assert.ok(!engineSrc.includes('audio.playbackRate = this.getTempoMultiplier()'));

  const gameSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/vocab/arcade/VocabAuditionGame.tsx'),
    'utf8'
  );
  assert.ok(!gameSrc.includes('(elapsedBeats % 4) / 4'), 'Multi-measure looping must be removed in favor of 1 single bar');
  assert.ok(gameSrc.includes('elapsedBeats / Math.max(1, totalBeats)'));
  assert.ok(gameSrc.includes('ttsVolume'));
  // Clean 3-state prompt, color-agnostic wording, no confusing 78% label, clear stale callout on turn change
  assert.ok(!gameSrc.includes('78%'), 'Confusing 78% text must be removed from beat bar and hints');
  assert.ok(!gameSrc.includes('phím xanh'), 'Instructions must stay color-agnostic (blue vs orange Finish Move)');
  assert.ok(!gameSrc.includes('màu xanh'), 'Instructions must stay color-agnostic (blue vs orange Finish Move)');
  assert.ok(gameSrc.includes('setLastCallout(null)'), 'Stale callout & revealedWord must clear on turn transition');
  const advanceFnMatch = gameSrc.match(/const advanceOrFinishTurn = useCallback\([\s\S]*?\n  \},\s*\[/);
  assert.ok(advanceFnMatch && advanceFnMatch[0].includes('setLastCallout(null)'), 'advanceOrFinishTurn must call setLastCallout(null)');
  for (const token of [
    'computeAuditionTurnPromptState',
    'turnPromptState.label',
    'data-audition-prompt-state',
    'data-audition-failure-category',
    'data-audition-failure-code',
    'SPACE!',
  ]) {
    assert.ok(gameSrc.includes(token), `VocabAuditionGame.tsx missing ${token}`);
  }
  for (const label of ['Gõ các phím được tô sáng', 'Chờ vạch vàng', 'SPACE!']) {
    assert.ok(engineSrc.includes(label), `vocabAuditionEngine.ts missing prompt label: ${label}`);
  }

  const studySrc = fs.readFileSync(path.join(rootDir, 'src/utils/vocabStudy.ts'), 'utf8');
  assert.ok(studySrc.includes('utter.volume = safeVolume'));

  console.log('✓ Test 13 passed: 1.0x original song speed, single beat bar, random Audition keycaps & TTS volume verified');
}

// 14. Responsive Game Frame, Fullscreen & Exit Controls
{
  const rootDir = process.cwd();
  const gameSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/vocab/arcade/VocabAuditionGame.tsx'),
    'utf8'
  );
  assert.ok(gameSrc.includes('gameContainerRef'), 'Persistent fullscreen container ref is required');
  assert.ok(gameSrc.includes('requestFullscreen'), 'Native Fullscreen API support is required');
  assert.ok(gameSrc.includes('exitFullscreen'), 'Exit fullscreen support is required');
  assert.ok(gameSrc.includes('fullscreenchange'));
  assert.ok(gameSrc.includes('fixed inset-0') && gameSrc.includes('100dvh'));
  assert.ok(gameSrc.includes('flex-1 min-h-0') || gameSrc.includes('flex-1'));
  assert.ok(gameSrc.includes('Toàn màn hình') && gameSrc.includes('Thu nhỏ'));
  assert.ok(gameSrc.includes('handleExitStage') && gameSrc.includes('handleExitGame'));
  assert.ok(gameSrc.includes('Thoát'));

  const stageSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/vocab/arcade/Audition3DStage.tsx'),
    'utf8'
  );
  assert.ok(stageSrc.includes('isFullscreen'), 'Stage must support edge-to-edge fullscreen styling');

  console.log('✓ Test 14 passed: Responsive game frame, Fullscreen & Exit controls verified');
}

// 15. Audition Online Sparkling White Hand Light-Trail VFX (Player Only)
{
  const preset = AUDITION_HAND_TRAIL_PRESETS.starlight_white;
  assert.equal(preset.coreHex.toLowerCase(), '#ffffff');

  const grooveState = computeHandTrailVisualState('groove', false, 0);
  const greatState = computeHandTrailVisualState('great', false, 1);
  const perfectState = computeHandTrailVisualState('perfect', false, 2);
  const feverState = computeHandTrailVisualState('fever', true, 4);
  const missState = computeHandTrailVisualState('miss', false, 0);

  assert.ok(grooveState.opacity >= 0.75, 'Hand trail must be visibly glowing from start');
  assert.ok(greatState.widthScale > grooveState.widthScale);
  assert.ok(perfectState.widthScale > greatState.widthScale);
  assert.ok(feverState.widthScale > perfectState.widthScale);
  assert.ok(feverState.glowBoost > perfectState.glowBoost);
  assert.ok(missState.opacity <= 0.3, 'Miss dims hand trails cleanly');

  const mockScene = new THREE.Scene();
  const mockRoot = new THREE.Group();
  const leftHand = new THREE.Object3D();
  leftHand.name = 'LeftHand';
  leftHand.position.set(-0.35, 1.15, 0.12);
  const rightHand = new THREE.Object3D();
  rightHand.name = 'RightHand';
  rightHand.position.set(0.35, 1.15, 0.12);
  mockRoot.add(leftHand, rightHand);
  mockScene.add(mockRoot);

  const mockCam = new THREE.PerspectiveCamera(45, 1.5, 0.1, 50);
  mockCam.position.set(0, 1.25, 3);
  mockRoot.updateMatrixWorld(true);

  const rig = createAuditionHandTrailRig({
    vrm: null,
    root: mockRoot,
    quality: 'high',
    sparkleTexture: null,
    styleId: 'starlight_white',
  });
  assert.ok(rig, 'Hand trail rig must attach cleanly to LeftHand/RightHand bones');
  mockScene.add(rig.group);
  assert.equal(createAuditionHandTrailRig({ vrm: null, root: mockRoot, quality: 'lite_2d', sparkleTexture: null }), null);

  for (let frame = 0; frame < 5; frame++) {
    leftHand.position.y = 1.15 + frame * 0.08;
    rightHand.position.x = 0.35 + frame * 0.05;
    mockRoot.updateMatrixWorld(true);
    rig.update({
      dt: 0.016,
      camera: mockCam,
      state: frame >= 3 ? 'perfect' : 'groove',
      isFever: false,
      combo: frame,
      beatPulse: 0.5,
    });
  }

  const firstRibbon = rig.group.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh;
  assert.ok(firstRibbon, 'Left hand ribbon mesh must exist');
  const posAttr = firstRibbon.geometry.getAttribute('position') as THREE.BufferAttribute;
  assert.ok(!Number.isNaN(posAttr.getX(0)) && !Number.isNaN(posAttr.getY(0)), 'Ribbon vertices must remain finite');

  rig.dispose(mockScene);
  assert.equal(mockScene.getObjectByName('audition_player_hand_trails'), undefined, 'Dispose must detach group cleanly');

  const stageSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/vocab/arcade/Audition3DStage.tsx'),
    'utf8'
  );
  assert.ok(stageSrc.includes('enableHandTrails: true'));
  assert.ok(stageSrc.includes('enableHandTrails: false'));
  assert.ok(stageSrc.includes('actor.handTrails.update'));

  console.log('✓ Test 15 passed: Sparkling white hand light-trail VFX (player only) verified');
}

// 16. Intro Warm-up Countdown ("Nhạc chờ đầu game") & Authentic Audition Spacebar SFX
{
  assert.equal(AUDITION_INTRO_BEATS, 8);

  const s0 = computeAuditionIntroState(0);
  assert.equal(s0.isIntro, true);
  assert.equal(s0.countdownLabel, 'READY');
  assert.equal(s0.remainingBeats, 8);
  assert.equal(s0.progress, 0);

  const sMidReady = computeAuditionIntroState(3.5);
  assert.equal(sMidReady.isIntro, true);
  assert.equal(sMidReady.countdownLabel, 'READY');

  const s3 = computeAuditionIntroState(4.1);
  assert.equal(s3.isIntro, true);
  assert.equal(s3.countdownLabel, '3');

  const s2 = computeAuditionIntroState(5.1);
  assert.equal(s2.isIntro, true);
  assert.equal(s2.countdownLabel, '2');

  const s1 = computeAuditionIntroState(6.1);
  assert.equal(s1.isIntro, true);
  assert.equal(s1.countdownLabel, '1');

  const sGo = computeAuditionIntroState(7.2);
  assert.equal(sGo.isIntro, true);
  assert.equal(sGo.countdownLabel, 'GO!');

  const sDone = computeAuditionIntroState(8.0);
  assert.equal(sDone.isIntro, false);
  assert.equal(sDone.countdownLabel, null);
  assert.equal(sDone.remainingBeats, 0);
  assert.equal(sDone.progress, 1);

  const rootDir = process.cwd();
  const engineSrc = fs.readFileSync(
    path.join(rootDir, 'src/utils/vocabAuditionEngine.ts'),
    'utf8'
  );
  assert.ok(engineSrc.includes('playIntroCountdownTick'));
  assert.ok(engineSrc.includes('playSpaceStrikeSfx'));
  assert.ok(engineSrc.includes('triggerSpaceBarTransient'));
  assert.ok(engineSrc.includes('triggeredBySpace'));
  assert.ok(engineSrc.includes('createDynamicsCompressor'));
  assert.ok(engineSrc.includes('2.756'));

  const gameSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/vocab/arcade/VocabAuditionGame.tsx'),
    'utf8'
  );
  assert.ok(gameSrc.includes('AUDITION_INTRO_BEATS'));
  assert.ok(gameSrc.includes('computeAuditionIntroState'));
  assert.ok(gameSrc.includes('handleSkipIntro'));
  assert.ok(gameSrc.includes('Bỏ qua nhạc chờ'));
  assert.ok(gameSrc.includes('isIntroRef.current'));
  assert.ok(gameSrc.includes("triggeredBySpace: reason === 'space'"));

  console.log('✓ Test 16 passed: Intro warm-up countdown & authentic Audition Spacebar SFX verified');
}

console.log('ALL vocabAuditionEngine TESTS PASSED!');
