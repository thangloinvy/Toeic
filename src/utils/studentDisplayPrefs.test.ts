import assert from 'node:assert/strict';
import {
  DEFAULT_STUDENT_DISPLAY_PREFS,
  applyStudentDisplayPrefsToDocument,
  clampReadingSplitRatio,
  loadStudentDisplayPrefs,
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

  console.log('PASS studentDisplayPrefs');
} finally {
  if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
  else (globalThis as { window?: unknown }).window = origWindow;
  if (origDocument === undefined) delete (globalThis as { document?: unknown }).document;
  else (globalThis as { document?: unknown }).document = origDocument;
}
