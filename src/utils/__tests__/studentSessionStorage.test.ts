import {
  STUDENT_SESSION_STORAGE_KEY,
  clearStudentSessionSync,
  getSavedStudentSessionSync,
  isInvalidStudentPinError,
  saveStudentSessionSync,
  subscribeStudentSession,
} from '../studentSessionStorage';
import {
  STUDENT_TOKEN_HEADER,
  clearSupabaseConfig,
  getSupabaseClient,
  hasSupabaseEnvConfig,
  resetStudentTokenUpgradeStateForTests,
  saveSupabaseConfig,
  setSupabaseBaseFetchForTests,
} from '../../services/supabaseClient';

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

  const g = globalThis as unknown as {
    window?: unknown;
    localStorage?: Storage;
    CustomEvent?: unknown;
  };
  const hadWindow = Object.prototype.hasOwnProperty.call(g, 'window');
  const prevWindow = g.window;
  const hadLocalStorage = Object.prototype.hasOwnProperty.call(g, 'localStorage');
  const prevLocalStorage = g.localStorage;
  const hadCustomEvent = Object.prototype.hasOwnProperty.call(g, 'CustomEvent');
  const prevCustomEvent = g.CustomEvent;

  const mockWin = {
    localStorage: localStore,
    sessionStorage: sessionStore,
    location: { search: '', hash: '' },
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

  g.window = mockWin;
  Object.defineProperty(g, 'localStorage', {
    value: localStore,
    configurable: true,
    writable: true,
  });
  g.CustomEvent = class {
    type: string;
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) {
      this.type = type;
      this.detail = init?.detail;
    }
  };

  const restore = () => {
    setSupabaseBaseFetchForTests(null);
    resetStudentTokenUpgradeStateForTests();
    clearSupabaseConfig();
    if (hadWindow) g.window = prevWindow;
    else delete g.window;
    if (hadLocalStorage) {
      Object.defineProperty(g, 'localStorage', {
        value: prevLocalStorage,
        configurable: true,
        writable: true,
      });
    } else {
      delete g.localStorage;
    }
    if (hadCustomEvent) g.CustomEvent = prevCustomEvent;
    else delete g.CustomEvent;
  };

  return { mockWin, localStore, sessionStore, restore };
}

async function main() {
  const { mockWin, localStore, sessionStore, restore } = setupMockWindow();

  try {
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

    // 6. Session token persistence, preservation on same student+PIN, reset on PIN change
    saveStudentSessionSync({
      studentId: '11111111-1111-4111-8111-111111111111',
      pin: '4601',
      name: 'Minh Khôi',
      sessionToken: 'tok-abc-123456789012345678901234567890',
      sessionExpiresAt: '2027-03-01T00:00:00Z',
    });
    const sameUpdated = saveStudentSessionSync({
      studentId: '11111111-1111-4111-8111-111111111111',
      pin: '4601',
      name: 'Minh Khôi Updated',
    });
    assert.equal(
      sameUpdated?.sessionToken,
      'tok-abc-123456789012345678901234567890',
      'Must preserve sessionToken when saving same studentId + PIN'
    );
    assert.equal(sameUpdated?.sessionExpiresAt, '2027-03-01T00:00:00Z');

    const changedPin = saveStudentSessionSync({
      studentId: '11111111-1111-4111-8111-111111111111',
      pin: '9999',
      name: 'Minh Khôi Updated',
    });
    assert.equal(
      changedPin?.sessionToken,
      null,
      'Must clear stale sessionToken when PIN changes without explicit token'
    );

    // Helper check
    assert.equal(isInvalidStudentPinError('INVALID_STUDENT_PIN: Mã PIN không chính xác.'), true);
    assert.equal(
      isInvalidStudentPinError('ASSIGNMENT_NOT_ASSIGNED: Bạn không nằm trong danh sách.'),
      false
    );

    if (!hasSupabaseEnvConfig()) {
      const supabaseUrl = 'https://mock-project.supabase.co';
      saveSupabaseConfig(supabaseUrl, 'mock-anon-key');

      // 7. Deduplicated Silent Token Upgrade & x-student-token header injection on /rest/v1/
      resetStudentTokenUpgradeStateForTests();
      saveStudentSessionSync({
        studentId: '11111111-1111-4111-8111-111111111111',
        pin: '4601',
        name: 'Minh Khôi',
      });
      assert.equal(getSavedStudentSessionSync()?.sessionToken, null);

      let verifyCalls = 0;
      const seenRestTokens: Array<string | null> = [];
      const seenOtherHeaders: Array<{ url: string; hasToken: boolean }> = [];

      setSupabaseBaseFetchForTests(async (input, init) => {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        const headers = new Headers(
          init?.headers ??
            (typeof input === 'object' && !(input instanceof URL) && 'headers' in input
              ? input.headers
              : undefined)
        );

        if (url.includes('/rest/v1/rpc/verify_student_pin')) {
          verifyCalls += 1;
          await new Promise((r) => setTimeout(r, 15));
          return new Response(
            JSON.stringify({
              student: {
                id: '11111111-1111-4111-8111-111111111111',
                name: 'Minh Khôi',
                teacher_id: 'teacher-1',
              },
              session_token: 'upgraded-token-0123456789abcdef0123456789abcdef',
              session_expires_at: '2027-04-01T00:00:00Z',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (url.includes('/rest/v1/')) {
          seenRestTokens.push(headers.get(STUDENT_TOKEN_HEADER));
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        seenOtherHeaders.push({
          url,
          hasToken: headers.has(STUDENT_TOKEN_HEADER),
        });
        return new Response(JSON.stringify({ resolvedUrl: 'https://media.tenor.com/x.mp4' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      });

      const sb = getSupabaseClient()!;
      await Promise.all([
        sb.rpc('get_student_error_redo_tasks', {
          p_student_id: '11111111-1111-4111-8111-111111111111',
        }),
        sb.rpc('get_student_listening_redos', {
          p_student_id: '11111111-1111-4111-8111-111111111111',
        }),
        sb.rpc('get_student_feedback_notifications', {
          p_student_id: '11111111-1111-4111-8111-111111111111',
        }),
        sb.from('error_bank').select('id').limit(1),
      ]);

      assert.equal(
        verifyCalls,
        1,
        'Concurrent requests must deduplicate verify_student_pin into 1 call'
      );
      assert.equal(
        getSavedStudentSessionSync()?.sessionToken,
        'upgraded-token-0123456789abcdef0123456789abcdef'
      );
      assert.equal(seenRestTokens.length, 4);
      for (const tok of seenRestTokens) {
        assert.equal(tok, 'upgraded-token-0123456789abcdef0123456789abcdef');
      }

      // 8. Isolation: Edge Functions (/functions/v1/) MUST NOT receive x-student-token,
      // while /rest/v1/ requests ALWAYS attach x-student-token regardless of URL query params
      await sb.functions.invoke('resolve-media-url', {
        body: { url: 'https://tenor.com/view/test-123' },
      });
      assert.equal(seenOtherHeaders.length, 1);
      assert.equal(seenOtherHeaders[0].hasToken, false);

      mockWin.location.search = '?tab=insights&studentId=11111111-1111-4111-8111-111111111111';
      seenRestTokens.length = 0;
      await sb.from('error_bank').select('id').limit(1);
      assert.equal(seenRestTokens.length, 1);
      assert.equal(
        seenRestTokens[0],
        'upgraded-token-0123456789abcdef0123456789abcdef',
        '/rest/v1/ must attach x-student-token regardless of URL query params'
      );
      mockWin.location.search = '';

      // 9. Invalid PIN clears legacy session and NEVER loops infinitely
      resetStudentTokenUpgradeStateForTests();
      saveStudentSessionSync({
        studentId: '11111111-1111-4111-8111-111111111111',
        pin: '9999',
        name: 'Minh Khôi',
      });
      let invalidVerifyCalls = 0;
      setSupabaseBaseFetchForTests(async (input) => {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        if (url.includes('/rest/v1/rpc/verify_student_pin')) {
          invalidVerifyCalls += 1;
          return new Response(
            JSON.stringify({
              message: 'INVALID_STUDENT_PIN: Mã PIN học sinh không chính xác hoặc đã được thay đổi.',
            }),
            { status: 400, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      });

      const sb2 = getSupabaseClient()!;
      await sb2.rpc('get_student_error_redo_tasks', {
        p_student_id: '11111111-1111-4111-8111-111111111111',
      });
      await sb2.rpc('get_student_error_redo_tasks', {
        p_student_id: '11111111-1111-4111-8111-111111111111',
      });
      await sb2.rpc('get_student_error_redo_tasks', {
        p_student_id: '11111111-1111-4111-8111-111111111111',
      });
      assert.equal(
        invalidVerifyCalls,
        1,
        'Invalid PIN must only trigger 1 verify_student_pin call (no infinite retry loop)'
      );
      assert.equal(
        getSavedStudentSessionSync(),
        null,
        'Invalid PIN must clear local student session so UI shows login gate'
      );

      // 10. Transient network failure preserves local session & obeys cooldown
      resetStudentTokenUpgradeStateForTests();
      saveStudentSessionSync({
        studentId: '11111111-1111-4111-8111-111111111111',
        pin: '4601',
        name: 'Minh Khôi',
      });
      let networkVerifyCalls = 0;
      setSupabaseBaseFetchForTests(async (input) => {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        if (url.includes('/rest/v1/rpc/verify_student_pin')) {
          networkVerifyCalls += 1;
          throw new TypeError('Failed to fetch');
        }
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      });

      const sb3 = getSupabaseClient()!;
      await sb3.rpc('get_student_error_redo_tasks', {
        p_student_id: '11111111-1111-4111-8111-111111111111',
      });
      await sb3.rpc('get_student_error_redo_tasks', {
        p_student_id: '11111111-1111-4111-8111-111111111111',
      });
      assert.equal(
        networkVerifyCalls,
        1,
        'Transient error must honor cooldown and avoid spamming verify_student_pin'
      );
      assert.equal(
        getSavedStudentSessionSync()?.pin,
        '4601',
        'Transient network error must NEVER wipe saved student PIN session'
      );

      // 11. Expired sessionExpiresAt proactively refreshes token before /rest/v1/ request
      resetStudentTokenUpgradeStateForTests();
      saveStudentSessionSync({
        studentId: '11111111-1111-4111-8111-111111111111',
        pin: '4601',
        name: 'Minh Khôi',
        sessionToken: 'expired-token-0000000000000000000000000000',
        sessionExpiresAt: '2020-01-01T00:00:00Z',
      });
      let expiredRefreshCalls = 0;
      const seenAfterExpiry: Array<string | null> = [];
      setSupabaseBaseFetchForTests(async (input, init) => {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        const headers = new Headers(
          init?.headers ??
            (typeof input === 'object' && !(input instanceof URL) && 'headers' in input
              ? input.headers
              : undefined)
        );
        if (url.includes('/rest/v1/rpc/verify_student_pin')) {
          expiredRefreshCalls += 1;
          return new Response(
            JSON.stringify({
              student: {
                id: '11111111-1111-4111-8111-111111111111',
                name: 'Minh Khôi',
                teacher_id: 'teacher-1',
              },
              session_token: 'fresh-expiry-token-11111111111111111111111111',
              session_expires_at: '2099-01-01T00:00:00Z',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        seenAfterExpiry.push(headers.get(STUDENT_TOKEN_HEADER));
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      });

      const sb4 = getSupabaseClient()!;
      await sb4.rpc('get_student_feedback_notifications', {
        p_student_id: '11111111-1111-4111-8111-111111111111',
      });
      assert.equal(expiredRefreshCalls, 1);
      assert.equal(
        seenAfterExpiry[0],
        'fresh-expiry-token-11111111111111111111111111',
        'Expired session token must proactively refresh before sending RPC'
      );

      // 12. Server UNAUTHORIZED_STUDENT_ACCESS triggers single-shot token refresh & retry
      resetStudentTokenUpgradeStateForTests();
      saveStudentSessionSync({
        studentId: '11111111-1111-4111-8111-111111111111',
        pin: '4601',
        name: 'Minh Khôi',
        sessionToken: 'revoked-token-000000000000000000000000000000',
        sessionExpiresAt: '2099-01-01T00:00:00Z',
      });
      let forceRefreshVerifyCalls = 0;
      const seenRetryTokens: Array<string | null> = [];
      setSupabaseBaseFetchForTests(async (input, init) => {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        const headers = new Headers(
          init?.headers ??
            (typeof input === 'object' && !(input instanceof URL) && 'headers' in input
              ? input.headers
              : undefined)
        );
        if (url.includes('/rest/v1/rpc/verify_student_pin')) {
          forceRefreshVerifyCalls += 1;
          return new Response(
            JSON.stringify({
              student: {
                id: '11111111-1111-4111-8111-111111111111',
                name: 'Minh Khôi',
                teacher_id: 'teacher-1',
              },
              session_token: 'recovered-token-222222222222222222222222222',
              session_expires_at: '2099-01-01T00:00:00Z',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        const tok = headers.get(STUDENT_TOKEN_HEADER);
        seenRetryTokens.push(tok);
        if (tok === 'revoked-token-000000000000000000000000000000') {
          return new Response(
            JSON.stringify({
              message: 'UNAUTHORIZED_STUDENT_ACCESS: Phiên học sinh không hợp lệ.',
            }),
            { status: 400, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify([{ id: 'notif-1' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      });

      const sb5 = getSupabaseClient()!;
      const recovered = await sb5.rpc('get_student_feedback_notifications', {
        p_student_id: '11111111-1111-4111-8111-111111111111',
      });
      assert.equal(forceRefreshVerifyCalls, 1);
      assert.equal(seenRetryTokens.length, 2);
      assert.equal(seenRetryTokens[0], 'revoked-token-000000000000000000000000000000');
      assert.equal(seenRetryTokens[1], 'recovered-token-222222222222222222222222222');
      assert.ok(Array.isArray(recovered.data) && recovered.data.length === 1);
    }

    console.log('studentSessionStorage tests: all 12 assertion suites passed');
  } finally {
    restore();
  }
}

main().catch((err) => {
  console.error(err);
  throw err;
});
