import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  clearTodaySceneCache,
  pickTodayScenePreloadEntries,
  pickTodayScenePreloadUrls,
  preloadTodaySceneImages,
  readTodaySceneCache,
  toCachedShelfBookPreview,
  writeTodaySceneCache,
} from '../studentTodaySceneCache';

const store = new Map<string, string>();
const mockStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    store.set(k, v);
  },
  removeItem: (k: string) => {
    store.delete(k);
  },
};

// Empty / missing student
assert.equal(readTodaySceneCache('stu-1', mockStorage), null);
assert.equal(readTodaySceneCache('', mockStorage), null);
assert.equal(toCachedShelfBookPreview(null), null);

// Rejects data: URLs so localStorage never bloats with Base64
writeTodaySceneCache(
  'stu-1',
  {
    storySceneUrl: 'data:image/webp;base64,AAAA',
    coverUrl: 'data:image/png;base64,BBBB',
  },
  mockStorage
);
assert.equal(readTodaySceneCache('stu-1', mockStorage), null);

// Persists full preview metadata & picks at most 2 highest-priority unique URLs
writeTodaySceneCache(
  'stu-1',
  {
    bookId: 'book-ellis',
    title: 'Ellis Island',
    author: 'Jane Doe',
    level: 'B1',
    completedSections: 2,
    totalSections: 6,
    nextSectionTitle: 'Chapter 3',
    storySceneLayers: {
      base_url: 'https://cdn.example.com/base.webp',
      mode: 'layered',
      variants: {
        base: [
          { width: 480, url: 'https://cdn.example.com/base-480w.webp' },
          { width: 960, url: 'https://cdn.example.com/base-960w.webp' },
        ],
      },
    },
    storySceneUrl: 'https://cdn.example.com/scene.webp',
    coverUrl: 'https://cdn.example.com/cover.webp',
  },
  mockStorage
);
const cached = readTodaySceneCache('stu-1', mockStorage);
assert.ok(cached);
assert.equal(cached?.baseUrl, 'https://cdn.example.com/base.webp');
assert.equal(cached?.storySceneUrl, 'https://cdn.example.com/scene.webp');
assert.equal(cached?.coverUrl, 'https://cdn.example.com/cover.webp');
assert.equal(cached?.bookId, 'book-ellis');
assert.equal(cached?.title, 'Ellis Island');
assert.equal(cached?.author, 'Jane Doe');
assert.equal(cached?.level, 'B1');
assert.equal(cached?.completedSections, 2);
assert.equal(cached?.totalSections, 6);
assert.equal(cached?.nextSectionTitle, 'Chapter 3');
assert.equal(readTodaySceneCache('stu-other', mockStorage), null, 'Cache must stay isolated per student');

assert.deepEqual(pickTodayScenePreloadUrls(cached), [
  'https://cdn.example.com/base.webp',
  'https://cdn.example.com/scene.webp',
]);

// Responsive preload entries include imagesrcset/imagesizes for multi-size WebP variants
const preloadEntries = pickTodayScenePreloadEntries(cached);
assert.equal(preloadEntries.length, 2);
assert.equal(
  preloadEntries[0]?.srcSet,
  'https://cdn.example.com/base-480w.webp 480w, https://cdn.example.com/base-960w.webp 960w'
);
assert.ok(preloadEntries[0]?.sizes);

// Immediate preview object maps fields safely
const preview = toCachedShelfBookPreview(cached);
assert.ok(preview);
assert.equal(preview?.bookId, 'book-ellis');
assert.equal(preview?.title, 'Ellis Island');
assert.equal(preview?.completedSections, 2);
assert.equal(preview?.totalSections, 6);
assert.equal(preview?.nextSectionTitle, 'Chapter 3');

// Deduplicates repeated URLs
assert.deepEqual(
  pickTodayScenePreloadUrls({
    baseUrl: 'https://cdn.example.com/same.webp',
    storySceneUrl: 'https://cdn.example.com/same.webp',
    coverUrl: 'https://cdn.example.com/cover.webp',
    updatedAt: 1,
  }),
  ['https://cdn.example.com/same.webp', 'https://cdn.example.com/cover.webp']
);

// Clears stale cache cleanly
clearTodaySceneCache('stu-1', mockStorage);
assert.equal(readTodaySceneCache('stu-1', mockStorage), null);

// Survives corrupted JSON
store.set('fc:today-scene-cache:v1:stu-2', '{bad-json');
assert.equal(readTodaySceneCache('stu-2', mockStorage), null);

// Preload injects deduplicated preconnect/dns-prefetch for cross-origin hosts and skips same-origin
{
  const appended: Array<{
    rel: string;
    as: string;
    href: string;
    attrs: Record<string, string>;
    getAttribute: (name: string) => string | null;
    setAttribute: (name: string, value: string) => void;
  }> = [];
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevDocument = (globalThis as { document?: unknown }).document;
  (globalThis as { window?: unknown }).window = {
    location: { origin: 'https://app.example.com', pathname: '/student' },
  };
  (globalThis as { document?: unknown }).document = {
    head: {
      querySelectorAll: (selector: string) => {
        if (selector.includes('data-fc-scene-preconnect')) {
          return appended.filter((el) => el.attrs['data-fc-scene-preconnect'] === 'true');
        }
        if (selector.includes('data-fc-scene-preload')) {
          return appended.filter((el) => el.attrs['data-fc-scene-preload'] === 'true');
        }
        return [];
      },
      appendChild: (el: (typeof appended)[number]) => {
        appended.push(el);
      },
    },
    createElement: () => {
      const attrs: Record<string, string> = {};
      const el = {
        rel: '',
        as: '',
        href: '',
        attrs,
        getAttribute: (name: string) => (name === 'href' ? el.href : attrs[name] ?? null),
        setAttribute: (name: string, value: string) => {
          attrs[name] = value;
        },
      };
      return el;
    },
  };
  try {
    preloadTodaySceneImages([
      {
        url: 'https://cdn.supabase.co/storage/v1/object/public/reading-media/a.webp',
        srcSet: 'https://cdn.supabase.co/a-480.webp 480w, https://cdn.supabase.co/a-960.webp 960w',
        sizes: '100vw',
      },
      'https://app.example.com/assets/local-scene.webp',
    ]);
    // Duplicate call must not append duplicates
    preloadTodaySceneImages([
      'https://cdn.supabase.co/storage/v1/object/public/reading-media/a.webp',
      'https://app.example.com/assets/local-scene.webp',
    ]);

    const preconnects = appended.filter((el) => el.rel === 'preconnect');
    const dnsPrefetches = appended.filter((el) => el.rel === 'dns-prefetch');
    const preloads = appended.filter((el) => el.rel === 'preload');

    assert.equal(preconnects.length, 1, 'Expected exactly 1 preconnect for cross-origin host');
    assert.equal(preconnects[0]?.href, 'https://cdn.supabase.co');
    assert.equal(dnsPrefetches.length, 1, 'Expected exactly 1 dns-prefetch for cross-origin host');
    assert.equal(dnsPrefetches[0]?.href, 'https://cdn.supabase.co');
    assert.equal(preloads.length, 2, 'Expected 2 deduplicated image preloads');
    assert.equal(preloads[0]?.attrs.fetchpriority, 'high');
    assert.ok(preloads[0]?.attrs.imagesrcset?.includes('480w'));
    assert.equal(preloads[0]?.attrs.imagesizes, '100vw');
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
    (globalThis as { document?: unknown }).document = prevDocument;
  }
}

// Entry wiring checks: early T≈0ms preload in main.tsx and direct StudentHub load in App.tsx
{
  const mainSrc = readFileSync('src/main.tsx', 'utf8');
  assert.ok(
    mainSrc.includes('warmTodayScenePreloadFromStorage()'),
    'src/main.tsx must warm Today scene preload synchronously on startup'
  );
  const appSrc = readFileSync('src/App.tsx', 'utf8');
  assert.ok(
    appSrc.includes("import('./components/student/StudentHub')"),
    'src/App.tsx must directly lazy-load StudentHub for returning sessions'
  );
  assert.ok(
    appSrc.includes('hasActiveStudentSession(studentSession)'),
    'src/App.tsx must gate direct StudentHub loading on active student session'
  );
}

console.log('✓ studentTodaySceneCache.test.ts: All assertions passed!');
