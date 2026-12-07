import {
  STUDENT_SESSION_STORAGE_KEY,
  clearStudentSessionSync,
  getSavedStudentSessionSync,
  saveStudentSessionSync,
  subscribeStudentSession,
} from '../studentSessionStorage';

const assert = {
  ok(cond: unknown, msg = 'Assertion failed') {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string) {
    if (actual !== expected) {
      throw new Error(
        msg ?? `Expected ${String(expected)}, got ${String(actual)}`
      );
    }
  },
};

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(idx: number) {
      return Array.from(map.keys())[idx] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, val: string) {
      map.set(key, String(val));
    },
  };
}

function setupMockWindow() {
  const listeners = new Map<string, Set<(ev: unknown) => void>>();
  const localStore = createMemoryStorage();
  const sessionStore = createMemoryStorage();

  const mockWin = {
    localStorage: localStore,
    sessionStorage: sessionStore,
    addEventListener(type: string, fn: (ev: unknown) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (ev: unknown) => void) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev: { type?: string; detail?: unknown; key?: string | null }) {
      const type = ev?.type ?? '';
      for (const fn of listeners.get(type) ?? []) {
        fn(ev);
      }
      return true;
    },
  };

  (globalThis as unknown as { window: typeof mockWin }).window = mockWin;
  (globalThis as unknown as { CustomEvent: unknown }).CustomEvent = class {
    type: string;
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) {
      this.type = type;
      this.detail = init?.detail;
    }
  };
  return { mockWin, localStore, sessionStore };
}

function main() {
  const { mockWin, localStore, sessionStore } = setupMockWindow();

  // 1. Save canonical session & synchronous Frame-0 load
  const saved = saveStudentSessionSync({
    studentId: 'stu-02',
    pin: '6002',
    name: 'Huy',
    teacherId: 'teacher-1',
  });
  assert.ok(saved);
  assert.equal(saved?.studentId, 'stu-02');
  assert.equal(saved?.pin, '6002');
  assert.equal(saved?.name, 'Huy');
  assert.equal(saved?.teacherId, 'teacher-1');

  const syncLoaded = getSavedStudentSessionSync();
  assert.equal(syncLoaded?.studentId, 'stu-02');
  assert.equal(syncLoaded?.pin, '6002');
  assert.ok(localStore.getItem(STUDENT_SESSION_STORAGE_KEY));
  assert.ok(sessionStore.getItem(STUDENT_SESSION_STORAGE_KEY));

  // 2. Corrupt canonical JSON does NOT wipe legacy keys and does NOT throw
  localStore.setItem(STUDENT_SESSION_STORAGE_KEY, '{invalid-json');
  sessionStore.clear();
  localStore.setItem(
    'student_session',
    JSON.stringify({ student_id: 'stu-01', pin_code: '4601', name: 'Minh Khôi' })
  );
  const migrated = getSavedStudentSessionSync();
  assert.equal(migrated?.studentId, 'stu-01');
  assert.equal(migrated?.pin, '4601');
  // Legacy entry promoted back into canonical localStorage key
  assert.ok(localStore.getItem(STUDENT_SESSION_STORAGE_KEY)?.includes('stu-01'));

  // 3. Other legacy keys (active_student, current_student, pin_student) work seamlessly
  clearStudentSessionSync();
  localStore.setItem(
    'pin_student',
    JSON.stringify({ id: 'stu-legacy', pinCode: '7003' })
  );
  const legacyHit = getSavedStudentSessionSync();
  assert.equal(legacyHit?.studentId, 'stu-legacy');
  assert.equal(legacyHit?.pin, '7003');

  // 4. Cross-tab storage listener notifies subscriber synchronously
  let observedPin: string | null = null;
  const unsub = subscribeStudentSession((sess) => {
    observedPin = sess?.pin ?? null;
  });
  localStore.setItem(
    STUDENT_SESSION_STORAGE_KEY,
    JSON.stringify({ studentId: 'stu-02', pin: '6002' })
  );
  mockWin.dispatchEvent({ type: 'storage', key: STUDENT_SESSION_STORAGE_KEY });
  assert.equal(observedPin, '6002');

  // 5. Explicit logout clears canonical + all legacy keys and notifies subscriber
  clearStudentSessionSync();
  assert.equal(observedPin, null);
  assert.equal(getSavedStudentSessionSync(), null);
  assert.equal(localStore.getItem('student_session'), null);
  assert.equal(localStore.getItem('pin_student'), null);
  unsub();

  console.log('studentSessionStorage tests: all assertions passed');
}

main();
