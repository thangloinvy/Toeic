import assert from 'node:assert/strict';
import {
  DEFAULT_STUDENT_DISPLAY_PREFS,
  DEFAULT_STUDENT_SETTINGS_SNAPSHOT,
  applyStudentDisplayPrefsToDocument,
  areStudentSettingsEqual,
  clampReadingSplitRatio,
  countStudentSettingsChanges,
  loadStudentDisplayPrefs,
  loadStudentSettingsSnapshot,
  persistResetStudentSettings,
  persistStudentSettingsSnapshot,
  resetStudentDisplayAndReadingPrefs,
  saveStudentDisplayPrefs,
  shouldReduceMotion,
} from './studentDisplayPrefs';

function createMemoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    clear: () => {
      data.clear();
    },
  };
}

function createFakeClassList() {
  const set = new Set<string>();
  return {
    toggle: (cls: string, force?: boolean) => {
      const next = force ?? !set.has(cls);
      if (next) set.add(cls);
      else set.delete(cls);
      return next;
    },
    contains: (cls: string) => set.has(cls),
    add: (cls: string) => set.add(cls),
    remove: (cls: string) => set.delete(cls),
  };
}

const origWindow = (globalThis as { window?: unknown }).window;
const origDocument = (globalThis as { document?: unknown }).document;

try {
  const storage = createMemoryStorage();
  const classList = createFakeClassList();
  const events: unknown[] = [];

  (globalThis as { document?: unknown }).document = {
    documentElement: { classList },
  };
  (globalThis as { window?: unknown }).window = {
    localStorage: storage,
    matchMedia: () => ({ matches: false }),
    dispatchEvent: (ev: { detail?: unknown }) => {
      events.push(ev.detail);
      return true;
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  assert.deepEqual(loadStudentDisplayPrefs(), DEFAULT_STUDENT_DISPLAY_PREFS);
  assert.equal(shouldReduceMotion(), false);
  assert.equal(clampReadingSplitRatio(10), 36);
  assert.equal(clampReadingSplitRatio(95), 68);
  assert.equal(clampReadingSplitRatio(NaN), 54);

  const updated = saveStudentDisplayPrefs({
    reduceMotion: true,
    exploreSurface: 'light',
    hideIllustrations: true,
    splitRatioPct: 65,
  });
  assert.deepEqual(updated, {
    reduceMotion: true,
    exploreSurface: 'light',
    hideIllustrations: true,
    splitRatioPct: 65,
  });
  assert.deepEqual(loadStudentDisplayPrefs(), updated);
  assert.equal(classList.contains('fc-reduce-motion'), true);
  assert.equal(classList.contains('fc-explore-light'), true);
  assert.equal(shouldReduceMotion(), true);
  assert.equal(events.length, 1);

  applyStudentDisplayPrefsToDocument({ reduceMotion: false, exploreSurface: 'night' });
  assert.equal(classList.contains('fc-reduce-motion'), false);
  assert.equal(classList.contains('fc-explore-light'), false);
  assert.equal(shouldReduceMotion(), false);

  const patched = saveStudentDisplayPrefs({ splitRatioPct: 90 });
  assert.equal(patched.splitRatioPct, 68);
  assert.equal(patched.hideIllustrations, true);

  const reset = resetStudentDisplayAndReadingPrefs();
  assert.deepEqual(reset, DEFAULT_STUDENT_DISPLAY_PREFS);
  assert.deepEqual(loadStudentDisplayPrefs(), DEFAULT_STUDENT_DISPLAY_PREFS);
  assert.equal(storage.getItem('student_portal_font_scale'), 'md');

  // Unified BP12 snapshot load, dirty counting & fallible save/retry
  const baseSnap = loadStudentSettingsSnapshot();
  assert.deepEqual(baseSnap, DEFAULT_STUDENT_SETTINGS_SNAPSHOT);
  assert.equal(areStudentSettingsEqual(baseSnap, DEFAULT_STUDENT_SETTINGS_SNAPSHOT), true);
  assert.equal(countStudentSettingsChanges(baseSnap, DEFAULT_STUDENT_SETTINGS_SNAPSHOT), 0);

  const draftSnap = {
    prefs: {
      reduceMotion: true,
      exploreSurface: 'light' as const,
      hideIllustrations: true,
      splitRatioPct: 99,
    },
    fontScale: 'lg' as const,
  };
  assert.equal(countStudentSettingsChanges(draftSnap, baseSnap), 5);
  assert.equal(areStudentSettingsEqual(draftSnap, baseSnap), false);

  const saveOk = persistStudentSettingsSnapshot(draftSnap);
  assert.equal(saveOk.ok, true);
  if (saveOk.ok) {
    assert.equal(saveOk.snapshot.prefs.splitRatioPct, 68);
    assert.equal(saveOk.snapshot.fontScale, 'lg');
  }
  assert.equal(classList.contains('fc-reduce-motion'), true);
  assert.equal(classList.contains('fc-explore-light'), true);
  assert.equal(classList.contains('student-scale-lg'), true);

  // Storage failure preserves DOM state and lets caller retry with intact draft
  const failingStorage = {
    ...storage,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  (globalThis as { window: { localStorage: unknown } }).window.localStorage = failingStorage;
  const retryDraft = {
    prefs: {
      reduceMotion: false,
      exploreSurface: 'night' as const,
      hideIllustrations: false,
      splitRatioPct: 50,
    },
    fontScale: 'xl' as const,
  };
  const saveFail = persistStudentSettingsSnapshot(retryDraft);
  assert.equal(saveFail.ok, false);
  // Previous DOM classes remain untouched on error
  assert.equal(classList.contains('fc-reduce-motion'), true);
  assert.equal(classList.contains('student-scale-lg'), true);

  // Once storage recovers, retrying the same draft succeeds cleanly
  (globalThis as { window: { localStorage: unknown } }).window.localStorage = storage;
  const retryOk = persistStudentSettingsSnapshot(retryDraft);
  assert.equal(retryOk.ok, true);
  assert.equal(classList.contains('fc-reduce-motion'), false);
  assert.equal(classList.contains('student-scale-xl'), true);

  const resetOk = persistResetStudentSettings();
  assert.equal(resetOk.ok, true);
  assert.deepEqual(loadStudentSettingsSnapshot(), DEFAULT_STUDENT_SETTINGS_SNAPSHOT);
  assert.equal(classList.contains('student-scale-md'), true);

  console.log('PASS studentDisplayPrefs');
} finally {
  if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
  else (globalThis as { window?: unknown }).window = origWindow;
  if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
  else (globalThis as { document?: unknown }).document = origDocument;
}
