import { readAuditionGameSource } from './auditionGameSource';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUDITION_STUDENT_PREFS,
  getAuditionPrefsStorageKey,
  loadAuditionStudentPrefs,
  normalizeAuditionStudentPrefs,
  saveAuditionStudentPrefs,
} from '../auditionStudentPrefs';

// 1. Key scoping per student
assert.equal(getAuditionPrefsStorageKey('1234'), 'fc_audition_student_prefs_v1:1234');
assert.equal(getAuditionPrefsStorageKey(' ab-12 '), 'fc_audition_student_prefs_v1:AB-12');
assert.equal(getAuditionPrefsStorageKey(''), 'fc_audition_student_prefs_v1:DEFAULT');
assert.equal(getAuditionPrefsStorageKey(null), 'fc_audition_student_prefs_v1:DEFAULT');

// 2. Normalization clamps & rejects corrupt values
const normalized = normalizeAuditionStudentPrefs({
  trackId: '  teacher:song-99  ',
  battleMode: 'invalid_mode',
  promptMode: 'battle_recall',
  paceMode: 'super_mega_fast',
  graphicsQuality: 'medium',
  offsetMs: 999,
  musicMuted: true,
  ttsVolume: -5,
  musicVolume: 2.5,
  sfxVolume: 0.42,
  progressiveEnabled: false,
  avatarKey: ' shibu_casual ',
});
assert.equal(normalized.trackId, 'teacher:song-99');
assert.equal(normalized.battleMode, DEFAULT_AUDITION_STUDENT_PREFS.battleMode);
assert.equal(normalized.promptMode, 'battle_recall');
assert.equal(normalized.paceMode, DEFAULT_AUDITION_STUDENT_PREFS.paceMode);
assert.equal(normalized.graphicsQuality, 'medium');
assert.equal(normalized.offsetMs, 250);
assert.equal(normalized.musicMuted, true);
assert.equal(normalized.ttsVolume, 0);
assert.equal(normalized.musicVolume, 1);
assert.equal(normalized.sfxVolume, 0.42);
assert.equal(normalized.progressiveEnabled, false);
assert.equal(normalized.avatarKey, 'shibu_casual');

// 3. Round-trip persistence isolated per student in localStorage
const mem = new Map<string, string>();
const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: {
    localStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
    },
  },
});

try {
  saveAuditionStudentPrefs('5678', {
    trackId: 'seoul_pop',
    battleMode: 'rival_idol',
    promptMode: 'warmup_hint',
    paceMode: 'fast',
    graphicsQuality: 'lite_2d',
    offsetMs: -35,
    musicMuted: true,
    ttsVolume: 0.65,
    musicVolume: 0.8,
    sfxVolume: 0.5,
    progressiveEnabled: false,
    avatarKey: 'shibu_casual',
  });
  saveAuditionStudentPrefs('9999', {
    battleMode: 'solo',
    paceMode: 'ultra_slow',
  });

  const p5678 = loadAuditionStudentPrefs('5678');
  assert.equal(p5678.trackId, 'seoul_pop');
  assert.equal(p5678.battleMode, 'rival_idol');
  assert.equal(p5678.promptMode, 'warmup_hint');
  assert.equal(p5678.paceMode, 'fast');
  assert.equal(p5678.graphicsQuality, 'lite_2d');
  assert.equal(p5678.offsetMs, -35);
  assert.equal(p5678.musicMuted, true);
  assert.equal(p5678.ttsVolume, 0.65);
  assert.equal(p5678.musicVolume, 0.8);
  assert.equal(p5678.sfxVolume, 0.5);
  assert.equal(p5678.progressiveEnabled, false);
  assert.equal(p5678.avatarKey, 'shibu_casual');

  // Other student remains completely isolated
  const p9999 = loadAuditionStudentPrefs('9999');
  assert.equal(p9999.battleMode, 'solo');
  assert.equal(p9999.paceMode, 'ultra_slow');
  assert.equal(p9999.trackId, null);
  assert.equal(p9999.musicMuted, false);

  // Corrupt JSON falls back cleanly
  mem.set(getAuditionPrefsStorageKey('BROKEN'), '{not-json');
  assert.deepEqual(loadAuditionStudentPrefs('BROKEN'), DEFAULT_AUDITION_STUDENT_PREFS);
} finally {
  if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow);
  else delete (globalThis as Record<string, unknown>).window;
}

// 4. Wiring check inside VocabAuditionGame.tsx
const gameSrc = readAuditionGameSource();
assert.ok(gameSrc.includes('useState(() => loadAuditionStudentPrefs(pin))'));
assert.ok(gameSrc.includes('loadAuditionStudentPrefs(nextPin)'));
assert.ok(!gameSrc.includes('useRef(loadAuditionStudentPrefs('));
assert.ok(gameSrc.includes('saveAuditionStudentPrefs'));
assert.ok(gameSrc.includes('hasExplicitTrackPrefRef'));
assert.ok(gameSrc.includes('applyStudentDisplayPrefsToDocument'));

console.log('✓ auditionStudentPrefs.test.ts: per-student persistence, clamping, isolation & wiring verified.');
