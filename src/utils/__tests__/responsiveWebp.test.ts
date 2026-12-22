import assert from 'node:assert/strict';
import {
  STORY_SCENE_WIDTHS,
  buildResponsiveSrcSet,
  computeTargetWidths,
  normalizeResponsiveVariants,
  pickVariantForViewport,
} from '../responsiveWebp';
import { normalizeCoverUrl, normalizeStorySceneLayers } from '../readingCoverHelpers';
import {
  collectImageUrlsFromBookAndSections,
  computeUnreferencedStoragePaths,
} from '../readingStorageCleanup';

// 1. Target widths never upscale beyond source width
assert.deepEqual(computeTargetWidths(1600, STORY_SCENE_WIDTHS), [480, 768, 1120]);
assert.deepEqual(computeTargetWidths(900, STORY_SCENE_WIDTHS), [480, 768, 900]);
assert.deepEqual(computeTargetWidths(400, STORY_SCENE_WIDTHS), [400]);

// 2. Sanitize & deduplicate responsive variants
const cleaned = normalizeResponsiveVariants(
  [
    { width: 1120, url: 'https://cdn.example.com/1120.webp' },
    { width: 480, url: 'https://cdn.example.com/480.webp' },
    { width: 480, url: 'https://cdn.example.com/480-new.webp' },
    { width: 768, url: 'javascript:alert(1)' },
    { width: 768, url: 'data:image/webp;base64,AAA' },
    { width: 10, url: 'https://cdn.example.com/tiny.webp' },
  ],
  normalizeCoverUrl
);
assert.deepEqual(cleaned, [
  { width: 480, url: 'https://cdn.example.com/480-new.webp' },
  { width: 1120, url: 'https://cdn.example.com/1120.webp' },
]);

// 3. srcSet requires >= 2 valid variants
assert.equal(buildResponsiveSrcSet(undefined), undefined);
assert.equal(
  buildResponsiveSrcSet([{ width: 480, url: 'https://cdn.example.com/480.webp' }]),
  undefined
);
assert.equal(
  buildResponsiveSrcSet(cleaned),
  'https://cdn.example.com/480-new.webp 480w, https://cdn.example.com/1120.webp 1120w'
);

// 4. Viewport variant selection
assert.equal(
  pickVariantForViewport('https://cdn.example.com/fallback.webp', cleaned, 390, 1),
  'https://cdn.example.com/480-new.webp'
);
assert.equal(
  pickVariantForViewport('https://cdn.example.com/fallback.webp', cleaned, 1440, 1),
  'https://cdn.example.com/1120.webp'
);
assert.equal(
  pickVariantForViewport('https://cdn.example.com/fallback.webp', undefined, 390, 2),
  'https://cdn.example.com/fallback.webp'
);

// 5. normalizeStorySceneLayers preserves variants & omits when absent
const withVariants = normalizeStorySceneLayers({
  mode: 'layered',
  base_url: 'https://cdn.example.com/base.webp',
  variants: {
    base: cleaned,
    scene: [{ width: 20, url: 'https://cdn.example.com/bad.webp' }],
  },
});
assert.deepEqual(withVariants?.variants, { base: cleaned });

const withoutVariants = normalizeStorySceneLayers({
  base_url: 'https://cdn.example.com/base.webp',
});
assert.equal('variants' in (withoutVariants ?? {}), false);

// 6. Orphan storage cleanup protects variant URLs inside story_scene_layers
const prefix = 'https://demo.supabase.co/storage/v1/object/public/reading-media/';
const protectedUrls = collectImageUrlsFromBookAndSections(null, [], null, {
  base_url: `${prefix}b1/base_1120w.webp`,
  variants: {
    base: [
      { width: 480, url: `${prefix}b1/base_480w.webp` },
      { width: 768, url: `${prefix}b1/base_768w.webp` },
      { width: 1120, url: `${prefix}b1/base_1120w.webp` },
    ],
  },
});
assert.ok(protectedUrls.includes(`${prefix}b1/base_480w.webp`));
assert.ok(protectedUrls.includes(`${prefix}b1/base_768w.webp`));

const orphans = computeUnreferencedStoragePaths(
  ['b1/base_480w.webp', 'b1/base_768w.webp', 'b1/base_1120w.webp', 'b1/old.webp'],
  [
    {
      story_scene_layers: {
        base_url: `${prefix}b1/base_1120w.webp`,
        variants: {
          base: [
            { width: 480, url: `${prefix}b1/base_480w.webp` },
            { width: 768, url: `${prefix}b1/base_768w.webp` },
            { width: 1120, url: `${prefix}b1/base_1120w.webp` },
          ],
        },
      },
    },
  ],
  []
);
assert.deepEqual(orphans, ['b1/old.webp']);

console.log('✓ responsiveWebp.test.ts: All assertions passed!');
