import assert from 'node:assert/strict';
import {
  clearTodaySceneCache,
  pickTodayScenePreloadEntries,
  pickTodayScenePreloadUrls,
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

console.log('✓ studentTodaySceneCache.test.ts: All assertions passed!');
