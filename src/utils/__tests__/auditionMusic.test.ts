import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUDITION_DUCK_LEVEL,
  computeAuditionLoopRegion,
  computeBeatFloat,
  computeNormalizeGain,
  computeWaveformPeaks,
  estimateBeatGridFromTaps,
  measureRms,
  wrapSongTimeToLoop,
} from '../auditionMusicMath';
import {
  normalizePronunciationWord,
  pickPronunciationAudioUrl,
} from '../wordPronunciation';
import { buildTeacherAuditionTrackSpec } from '../vocabAuditionEngine';

console.log('Running auditionMusic.test.ts...');

// 1. Tap tempo reads BPM + beat-1 phase from SONG time, tolerant to jitter and missed taps
{
  const bpm = 120;
  const interval = 60 / bpm;
  const first = 0.31;
  const jitter = [0.012, -0.018, 0.009, -0.006, 0.015, -0.011, 0.004, -0.013];
  const taps = jitter.map((j, i) => first + i * interval + j);
  const res = estimateBeatGridFromTaps(taps);
  assert.ok(res, 'Steady taps must produce a result');
  assert.ok(Math.abs(res!.bpm - 120) < 0.4, `bpm ${res!.bpm}`);
  assert.ok(Math.abs(res!.firstBeatSec - first) < 0.03, `first beat ${res!.firstBeatSec}`);
  assert.ok(res!.confidence > 0.6, `confidence ${res!.confidence}`);

  // A missed tap (double interval) must not halve the tempo
  const withGap = [first, first + interval, first + 3 * interval, first + 4 * interval, first + 5 * interval];
  const gap = estimateBeatGridFromTaps(withGap);
  assert.ok(gap);
  assert.ok(Math.abs(gap!.bpm - 120) < 0.2);

  assert.equal(estimateBeatGridFromTaps([1, 2, 3]), null, 'Needs >= 4 taps');

  const slow = estimateBeatGridFromTaps([0.5, 1.5, 2.5, 3.5, 4.5]);
  assert.equal(slow!.bpm, 60, 'Clamped to the supported minimum');
}

// 2. Loop region = whole bars from beat 1 so the grid never drifts after wrapping
{
  const region = computeAuditionLoopRegion(31.7, 0.4, 120);
  const barDur = (60 / 120) * 4;
  assert.equal(region.gridContinuous, true);
  assert.equal(region.loopStartSec, 0.4);
  assert.ok(Math.abs(region.loopLengthSec / barDur - Math.round(region.loopLengthSec / barDur)) < 1e-9);
  assert.ok(region.loopEndSec <= 31.7);

  // Position after several loops keeps the exact beat phase
  const t1 = 10.3;
  const t2 = t1 + region.loopLengthSec * 3;
  const w1 = wrapSongTimeToLoop(t1, region);
  const w2 = wrapSongTimeToLoop(t2, region);
  assert.ok(Math.abs(w1 - w2) < 1e-9);
  assert.equal(wrapSongTimeToLoop(2, region), 2, 'Before the loop end nothing wraps');

  const tiny = computeAuditionLoopRegion(1.2, 0, 120);
  assert.equal(tiny.gridContinuous, false);
  assert.ok(tiny.loopLengthSec > 0);
}

// 3. Beat clock: first-beat offset, user offset and output latency are all honoured
{
  const base = { firstBeatSec: 2, userOffsetSec: 0, latencySec: 0, bpm: 120 };
  assert.equal(computeBeatFloat({ ...base, songTimeSec: 1 }), 0, 'Before beat 1 clamps to 0');
  assert.ok(Math.abs(computeBeatFloat({ ...base, songTimeSec: 3 }) - 2) < 1e-9);
  const latent = computeBeatFloat({ ...base, songTimeSec: 3, latencySec: 0.1 });
  assert.ok(Math.abs(latent - 1.8) < 1e-9, 'Heard position lags by output latency');
  const shifted = computeBeatFloat({ ...base, songTimeSec: 3, userOffsetSec: 0.05 });
  assert.ok(shifted < 2);
}

// 4. Loudness normalisation + waveform peaks
{
  const quiet = computeNormalizeGain(0.05);
  const loud = computeNormalizeGain(0.4);
  const matched = computeNormalizeGain(0.14);
  assert.ok(quiet > 1 && quiet <= 1.8);
  assert.ok(loud < 1 && loud >= 0.55);
  assert.ok(Math.abs(matched - 1) < 1e-6);
  assert.equal(computeNormalizeGain(0), 1, 'Silence leaves gain untouched');

  const sine = new Float32Array(48000).map((_, i) => 0.5 * Math.sin((i / 48000) * Math.PI * 2 * 220));
  const rms = measureRms([sine], 1);
  assert.ok(Math.abs(rms - 0.5 / Math.SQRT2) < 0.01);

  const peaks = computeWaveformPeaks(sine, 100);
  assert.equal(peaks.length, 100);
  assert.ok(peaks.every((p) => p >= 0 && p <= 0.5 + 1e-3));
  assert.ok(AUDITION_DUCK_LEVEL > 0.2 && AUDITION_DUCK_LEVEL < 0.8);
}

// 5. Teacher track spec carries the sync metadata
{
  const spec = buildTeacherAuditionTrackSpec({
    id: 's1',
    title: 'Test',
    artist: 'A',
    vibe: 'Pop',
    audio_url: 'https://example.com/a.mp3',
    bpm: 128.47,
    first_beat_offset_ms: 420,
    preview_start_sec: 62.5,
    accent_hex: '#ec4899',
    secondary_hex: '#22d3ee',
    created_at: new Date().toISOString(),
  });
  assert.equal(spec.bpm, 128.47, 'Fractional BPM is preserved');
  assert.equal(spec.firstBeatOffsetMs, 420);
  assert.equal(spec.previewStartSec, 62.5);
  const legacy = buildTeacherAuditionTrackSpec({
    id: 's2',
    title: 'Old',
    artist: '',
    vibe: '',
    audio_url: 'https://example.com/b.mp3',
    bpm: 100,
    accent_hex: '#ec4899',
    secondary_hex: '#22d3ee',
    created_at: new Date().toISOString(),
  });
  assert.equal(legacy.firstBeatOffsetMs, 0, 'Legacy rows without the new columns still work');
  assert.equal(legacy.previewStartSec, 0);
}

// 6. Pronunciation clip helpers
{
  assert.equal(normalizePronunciationWord('  Budget '), 'budget');
  assert.equal(normalizePronunciationWord('set up'), null, 'Phrases are never sent to the dictionary');
  assert.equal(normalizePronunciationWord("don't"), "don't");
  assert.equal(normalizePronunciationWord(''), null);
  const url = pickPronunciationAudioUrl([
    {
      phonetics: [
        { audio: '' },
        { audio: 'https://api.dictionaryapi.dev/media/pronunciations/en/x-uk.mp3' },
        { audio: '//api.dictionaryapi.dev/media/pronunciations/en/x-us.mp3' },
      ],
    },
  ]);
  assert.equal(url, 'https://api.dictionaryapi.dev/media/pronunciations/en/x-us.mp3');
  assert.equal(pickPronunciationAudioUrl([]), null);
  assert.equal(pickPronunciationAudioUrl(null), null);
}

// 7. Static wiring: no metronome while playing, single-clock engine, mixer, fades, migration, studio tool
{
  const root = process.cwd();
  const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

  const engine = read('src/utils/vocabAuditionEngine.ts');
  assert.ok(!engine.includes('triggerWoodblockMetronome'), 'Metronome clicks removed');
  assert.ok(!engine.includes('metronomeOnCustomAudio'));
  assert.ok(!engine.includes('playBeatCountdownTick'), 'No per-beat ticks during play');
  for (const token of [
    'prepareTrack',
    'decodeAudioData',
    'launchBufferSource',
    'src.loop = true',
    'duckMusic',
    'setMusicVolume',
    'setSfxVolume',
    'setVoiceVolume',
    'createConvolver',
    'sidechainPump',
    'fadeOutBus',
    'beginFadeIn',
    'playVoiceClip',
    'outputLatency',
    'dispose()',
  ]) {
    assert.ok(engine.includes(token), `Engine must contain ${token}`);
  }

  const game = read('src/components/vocab/arcade/VocabAuditionGame.tsx');
  assert.ok(!game.includes('metronomeOnCustomAudio'));
  assert.ok(!game.includes('playBeatCountdownTick'));
  assert.ok(!game.includes('Gõ phách dẫn nhịp'));
  for (const token of [
    'prepareTrack',
    'unlockAudio',
    'speakVocabWord',
    'setMusicVolume',
    'setSfxVolume',
    'Đang tải nhạc',
    'previewStartSec',
    'engine?.dispose()',
  ]) {
    assert.ok(game.includes(token), `Game must contain ${token}`);
  }

  const migration = read('supabase/migrations/061_audition_song_beat_sync.sql');
  assert.ok(migration.includes('first_beat_offset_ms'));
  assert.ok(migration.includes('preview_start_sec'));
  assert.ok(migration.includes("notify pgrst, 'reload schema'"));
  assert.ok(migration.includes('add column if not exists'), 'Idempotent migration');

  const panel = read('src/components/teacher/TeacherAuditionSongsPanel.tsx');
  assert.ok(panel.includes('AuditionBeatSyncStudio'));
  assert.ok(panel.includes('first_beat_offset_ms'));
  const studio = read('src/components/teacher/AuditionBeatSyncStudio.tsx');
  assert.ok(studio.includes('estimateBeatGridFromTaps'));
  assert.ok(studio.includes('computeWaveformPeaks'));

  const vocabStudy = read('src/utils/vocabStudy.ts');
  assert.ok(vocabStudy.includes('pickBestEnglishVoice'));
}

console.log(
  '✓ auditionMusic tests passed: tap tempo, bar-locked loop, beat clock, loudness, pronunciation & wiring verified'
);
