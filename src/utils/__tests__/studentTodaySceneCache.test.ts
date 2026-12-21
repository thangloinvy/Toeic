import assert from 'node:assert/strict';
import {
  pickTodayScenePreloadUrls,
  readTodaySceneCache,
  writeTodaySceneCache,
} from '../studentTodaySceneCache';

const store = new Map<string, string>();
const mockStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    store.set(k, v);
  },
};

// Empty / missing student
assert.equal(readTodaySceneCache('stu-1', mockStorage), null);
assert.equal(readTodaySceneCache('', mockStorage), null);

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

// Persists valid URLs & picks at most 2 highest-priority unique URLs
writeTodaySceneCache(
  'stu-1',
  {
    storySceneLayers: { base_url: 'https://cdn.example.com/base.webp', mode: 'layered' },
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
assert.deepEqual(pickTodayScenePreloadUrls(cached), [
  'https://cdn.example.com/base.webp',
  'https://cdn.example.com/scene.webp',
]);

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

// Survives corrupted JSON
store.set('fc:today-scene-cache:v1:stu-2', '{bad-json');
assert.equal(readTodaySceneCache('stu-2', mockStorage), null);

console.log('✓ studentTodaySceneCache.test.ts: All assertions passed!');
