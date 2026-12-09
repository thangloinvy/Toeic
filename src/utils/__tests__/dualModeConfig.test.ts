import fs from 'node:fs';
import path from 'node:path';
import {
  FORCE_DEMO_STORAGE_KEY,
  clearForceDemoMode,
  clearSupabaseConfig,
  hasSupabaseEnvConfig,
  isForceDemoEnabled,
  isLiveSupabaseMode,
  isSupabaseConfigured,
  saveSupabaseConfig,
} from '../../services/supabaseClient';
import { dataService } from '../../services/dataService';

const assert = {
  ok(cond: unknown, msg = 'Assertion failed') {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string) {
    if (actual !== expected) {
      throw new Error(msg ?? `Expected ${String(expected)}, got ${String(actual)}`);
    }
  },
};

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

const g = globalThis as unknown as {
  localStorage?: Storage;
};
const hadOriginalStorage = Object.prototype.hasOwnProperty.call(g, 'localStorage');
const originalStorage = g.localStorage;

try {
  const memStorage = createMemoryStorage();
  Object.defineProperty(g, 'localStorage', {
    value: memStorage,
    configurable: true,
    writable: true,
  });

  if (!hasSupabaseEnvConfig()) {
    // 1. Fresh state without config -> Demo mode
    clearSupabaseConfig();
    assert.equal(isSupabaseConfigured(), false, 'Expected unconfigured initially');
    assert.equal(isForceDemoEnabled(), false, 'Expected force demo false initially');
    assert.equal(isLiveSupabaseMode(), false, 'Expected live mode false without config');
    assert.equal(dataService.isLiveSupabase(), false, 'Expected dataService demo without config');

    // 2. Save runtime Supabase config -> Live mode enabled
    saveSupabaseConfig('https://example.supabase.co', 'anon-test-key');
    assert.equal(isSupabaseConfigured(), true, 'Expected configured after saveSupabaseConfig');
    assert.equal(isForceDemoEnabled(), false, 'Expected force demo false after saveSupabaseConfig');
    assert.equal(isLiveSupabaseMode(), true, 'Expected live mode true with saved config');
    assert.equal(dataService.isLiveSupabase(), true, 'Expected dataService live with saved config');

    // 3. Force Demo flag overrides runtime config uniformly
    memStorage.setItem(FORCE_DEMO_STORAGE_KEY, 'true');
    assert.equal(
      isSupabaseConfigured(),
      true,
      'isSupabaseConfigured should still reflect stored credentials'
    );
    assert.equal(isForceDemoEnabled(), true, 'isForceDemoEnabled should be true');
    assert.equal(
      isLiveSupabaseMode(),
      false,
      'isLiveSupabaseMode must return false when toeic_cbt_force_demo=true'
    );
    assert.equal(
      dataService.isLiveSupabase(),
      false,
      'dataService.isLiveSupabase must respect toeic_cbt_force_demo=true'
    );

    // 4. clearForceDemoMode removes FORCE_DEMO_STORAGE_KEY and restores live mode directly
    clearForceDemoMode();
    assert.equal(isForceDemoEnabled(), false, 'clearForceDemoMode must clear force demo flag');
    assert.equal(isLiveSupabaseMode(), true, 'isLiveSupabaseMode should recover after clearForceDemoMode');

    // 5. Re-enable force demo, then verify saveSupabaseConfig also clears force demo flag
    memStorage.setItem(FORCE_DEMO_STORAGE_KEY, 'true');
    saveSupabaseConfig('https://example.supabase.co/rest/v1', 'anon-test-key-2');
    assert.equal(isForceDemoEnabled(), false, 'saveSupabaseConfig must clear force demo flag');
    assert.equal(isLiveSupabaseMode(), true, 'isLiveSupabaseMode should recover after save');
  } else {
    // Even if build env is present, force demo must disable live mode
    memStorage.setItem(FORCE_DEMO_STORAGE_KEY, 'true');
    assert.equal(isForceDemoEnabled(), true);
    assert.equal(isLiveSupabaseMode(), false);
    assert.equal(dataService.isLiveSupabase(), false);
    clearForceDemoMode();
    assert.equal(isForceDemoEnabled(), false);
    assert.equal(isLiveSupabaseMode(), true);
  }

  // 6. Verify vite.config.ts exposes both VITE_ and NEXT_PUBLIC_ prefixes for Vercel Supabase Integration
  const viteConfigSrc = fs.readFileSync(path.join(process.cwd(), 'vite.config.ts'), 'utf8');
  assert.ok(
    /envPrefix\s*:\s*\[[^\]]*['"]VITE_['"][^\]]*['"]NEXT_PUBLIC_['"]/.test(viteConfigSrc),
    'vite.config.ts must configure envPrefix with VITE_ and NEXT_PUBLIC_'
  );

  console.log('✓ dualModeConfig tests: all assertions passed');
} finally {
  clearSupabaseConfig();
  if (hadOriginalStorage) {
    Object.defineProperty(g, 'localStorage', {
      value: originalStorage,
      configurable: true,
      writable: true,
    });
  } else {
    delete g.localStorage;
  }
}
