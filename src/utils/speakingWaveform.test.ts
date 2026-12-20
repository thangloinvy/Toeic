import assert from 'node:assert/strict';
import {
  audioExtensionForMime,
  classifyMicInputLevel,
  computeWaveformBars,
  formatRecordingClock,
  pickSupportedAudioMimeType,
} from './speakingWaveform';

// 1. Empty / silent input produces minimum floor bars & 'silent'
{
  assert.deepEqual(computeWaveformBars([], 4), [0.06, 0.06, 0.06, 0.06]);
  const flat = new Uint8Array(64).fill(128);
  const bars = computeWaveformBars(flat, 8);
  assert.equal(bars.length, 8);
  assert.ok(bars.every((b) => b === 0.06));
  assert.equal(classifyMicInputLevel(bars), 'silent');
}

// 2. Normal speech amplitude yields 'good'
{
  const speech = new Uint8Array(128);
  for (let i = 0; i < speech.length; i += 1) {
    speech[i] = i % 2 === 0 ? 152 : 104;
  }
  const bars = computeWaveformBars(speech, 16);
  assert.equal(bars.length, 16);
  assert.ok(bars.every((b) => b > 0.3 && b < 0.7));
  assert.equal(classifyMicInputLevel(bars), 'good');
}

// 3. Saturated loud signal yields 'loud'
{
  const loud = new Uint8Array(128);
  for (let i = 0; i < loud.length; i += 1) {
    loud[i] = i % 2 === 0 ? 255 : 1;
  }
  const bars = computeWaveformBars(loud, 8);
  assert.ok(bars.every((b) => b === 1));
  assert.equal(classifyMicInputLevel(bars), 'loud');
}

// 4. MIME type selection & clock formatting
{
  assert.equal(
    pickSupportedAudioMimeType((t) => t === 'audio/mp4'),
    'audio/mp4'
  );
  assert.equal(
    pickSupportedAudioMimeType((t) => t.startsWith('audio/webm')),
    'audio/webm;codecs=opus'
  );
  assert.equal(pickSupportedAudioMimeType(() => false), null);
  assert.equal(audioExtensionForMime('audio/mp4'), 'm4a');
  assert.equal(audioExtensionForMime('audio/webm;codecs=opus'), 'webm');
  assert.equal(formatRecordingClock(0), '00:00');
  assert.equal(formatRecordingClock(65), '01:05');
  assert.equal(formatRecordingClock(605), '10:05');
  assert.equal(formatRecordingClock(-4), '00:00');
}

console.log('PASS speakingWaveform');
