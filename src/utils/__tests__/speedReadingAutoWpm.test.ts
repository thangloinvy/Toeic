import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CEFR_PACER_BENCHMARKS,
  computeSuggestedWpmFromSamples,
  resolveStudentPacerStartWpm,
  roundWpmToStep,
} from '../speedReadingEngine';

// 1. Rounding & clamping
{
  assert.equal(roundWpmToStep(144), 140);
  assert.equal(roundWpmToStep(146), 150);
  assert.equal(roundWpmToStep(40), 80);
  assert.equal(roundWpmToStep(600), 400);
  assert.equal(roundWpmToStep(0), 80);
}

// 2. Fallback to CEFR benchmarks when no history samples exist
{
  const b1 = computeSuggestedWpmFromSamples({
    speedReadingWpms: [],
    extensiveReadingWpms: [],
    cefrLevel: 'B1',
  });
  assert.equal(b1.source, 'cefr_benchmark');
  assert.equal(b1.initialWpm, CEFR_PACER_BENCHMARKS.B1.initial_wpm);
  assert.equal(b1.targetWpm, CEFR_PACER_BENCHMARKS.B1.target_wpm);

  const a1 = computeSuggestedWpmFromSamples({
    speedReadingWpms: [0, 12, 999], // outliers ignored
    extensiveReadingWpms: [-5],
    cefrLevel: 'A1',
  });
  assert.equal(a1.source, 'cefr_benchmark');
  assert.equal(a1.sampleCount, 0);
  assert.equal(a1.initialWpm, 90);
  assert.equal(a1.targetWpm, 130);
}

// 3. Combined Speed Lab + Extensive Reading WPM samples
{
  const res = computeSuggestedWpmFromSamples({
    speedReadingWpms: [160, 180],
    extensiveReadingWpms: [140, 160],
    cefrLevel: 'B1',
  });
  assert.equal(res.source, 'student_history');
  assert.equal(res.sampleCount, 4);
  assert.equal(res.speedReadingCount, 2);
  assert.equal(res.extensiveReadingCount, 2);
  assert.equal(res.initialWpm, 160);
  assert.equal(res.targetWpm, 210);
}

// 4. resolveStudentPacerStartWpm respects auto vs manual & legacy undefined
{
  const autoRes = resolveStudentPacerStartWpm({
    pacerConfig: { initial_wpm: 150, target_wpm: 220, unit_mode: 'chunk', pacer_mode: 'auto' },
    cefrLevel: 'B2',
    speedReadingWpms: [125],
    extensiveReadingWpms: [135],
  });
  assert.equal(autoRes.source, 'student_history');
  assert.equal(autoRes.initialWpm, 130);

  const manualRes = resolveStudentPacerStartWpm({
    pacerConfig: { initial_wpm: 190, target_wpm: 260, unit_mode: 'chunk', pacer_mode: 'manual' },
    cefrLevel: 'B2',
    speedReadingWpms: [120],
  });
  assert.equal(manualRes.source, 'cefr_benchmark');
  assert.equal(manualRes.initialWpm, 190);
  assert.equal(manualRes.targetWpm, 260);

  // Legacy DB row without pacer_mode keeps fixed initial_wpm
  const legacyRes = resolveStudentPacerStartWpm({
    pacerConfig: { initial_wpm: 165, target_wpm: 230, unit_mode: 'chunk' },
    cefrLevel: 'A2',
    speedReadingWpms: [110],
  });
  assert.equal(legacyRes.initialWpm, 170);
  assert.equal(legacyRes.targetWpm, 230);
}

// 5. Migration 071 invariants
{
  const migSrc = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/071_student_reading_wpm_baseline_rpc.sql'),
    'utf8'
  );
  assert.ok(migSrc.includes('get_student_reading_wpm_baseline'));
  assert.ok(migSrc.includes('resolve_authorized_student_id'));
  assert.ok(migSrc.includes('reading_submissions'));
  assert.ok(migSrc.includes('speed_reading_attempts'));
  assert.ok(migSrc.toLowerCase().includes('volatile'));
  assert.ok(migSrc.toLowerCase().includes('revoke all on function'));
  assert.ok(migSrc.toLowerCase().includes('notify pgrst'));
}

console.log('✓ speedReadingAutoWpm.test.ts: All auto-WPM & CEFR benchmark tests passed!');
