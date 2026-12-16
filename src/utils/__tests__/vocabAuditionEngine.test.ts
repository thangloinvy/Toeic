import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUDITION_SWEET_SPOT,
  AUDITION_TRACKS,
  buildAuditionCharSlots,
  computeTurnBeatBudget,
  gradeAuditionTiming,
  shouldSpaceTriggerBeat,
  simulateRivalBotTurn,
} from '../vocabAuditionEngine';
import { computePersonalBests } from '../vocabGames';
import {
  AUDITION_AVATAR_PRESETS,
  pickRivalAvatarPreset,
} from '../vrmDanceChoreography';

console.log('Running vocabAuditionEngine.test.ts...');

// 1. Dynamic beat budgets scale fairly with word length and BPM
{
  assert.ok(AUDITION_TRACKS.length >= 4);
  const shortSlow = computeTurnBeatBudget('fee', 92);
  assert.equal(shortSlow.measures, 1);
  assert.equal(shortSlow.totalBeats, 4);
  assert.equal(shortSlow.isFinishMove, false);

  const shortFast = computeTurnBeatBudget('budget', 122);
  assert.equal(shortFast.measures, 2, 'Fast BPM bumps 5-6 char words to 2 measures');
  assert.equal(shortFast.totalBeats, 8);

  const medium = computeTurnBeatBudget('contract', 108);
  assert.equal(medium.measures, 2);
  assert.equal(medium.totalBeats, 8);
  assert.equal(medium.isFinishMove, false);

  const longWord = computeTurnBeatBudget('reimbursement', 108);
  assert.equal(longWord.measures, 3);
  assert.equal(longWord.totalBeats, 12);
  assert.equal(longWord.isFinishMove, true);

  const phrase = computeTurnBeatBudget('set up', 92);
  assert.equal(phrase.measures, 3);
  assert.equal(phrase.isFinishMove, true);
  console.log('✓ Test 1 passed: Dynamic Audition beat budgets scale fairly by word length & BPM');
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
    beatProgress: AUDITION_SWEET_SPOT - 0.08,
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

// 4. Character slots hint scaffolding vs strict Active Recall
{
  const warmup = buildAuditionCharSlots('proposal', 'pro', 'warmup_hint');
  assert.equal(warmup[0].status, 'correct');
  assert.equal(warmup[2].status, 'correct');
  assert.equal(warmup[7].status, 'pending');
  assert.equal(warmup[7].hintChar, 'l');

  const battle = buildAuditionCharSlots('proposal', 'prx', 'battle_recall');
  assert.equal(battle[2].status, 'wrong');
  assert.equal(battle[7].hintChar, null, 'battle_recall must mask all remaining letters');
  console.log('✓ Test 4 passed: Character slots scaffold & strict Active Recall masking');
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

// 7. CC0 Anime VRM Idol Presets & Binary Validation
{
  assert.equal(AUDITION_AVATAR_PRESETS.length, 3);
  const rootDir = process.cwd();
  for (const preset of AUDITION_AVATAR_PRESETS) {
    assert.notEqual(
      pickRivalAvatarPreset(preset.id).id,
      preset.id,
      'Rival idol must differ from player idol'
    );
    const relPath = preset.modelUrl.replace(/^\//, '');
    const fullPath = path.join(rootDir, 'public', relPath);
    assert.ok(fs.existsSync(fullPath), `Missing VRM asset: ${fullPath}`);
    const buf = fs.readFileSync(fullPath);
    assert.equal(buf.toString('ascii', 0, 4), 'glTF', `${preset.id} must have glTF magic`);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen)) as {
      extensions?: Record<string, unknown>;
    };
    assert.ok(gltf.extensions?.VRM || gltf.extensions?.VRMC_vrm, `${preset.id} must preserve VRM extension`);
    assert.ok(buf.length < 8 * 1024 * 1024, `${preset.id} must stay optimized under 8 MB`);
  }
  console.log('✓ Test 7 passed: 3 CC0 VRoid VRM idols validated with binary header & VRM extension');
}

console.log('ALL vocabAuditionEngine TESTS PASSED!');
