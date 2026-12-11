import assert from 'node:assert/strict';
import {
  collectImageUrlsFromBookAndSections,
  computeUnreferencedStoragePaths,
  extractReadingMediaPathFromUrl,
} from '../readingStorageCleanup';

const SUPABASE_BASE = 'https://xyzcompany.supabase.co/storage/v1/object';

// 1. Extract object path from Supabase Storage URLs & ignore external/base64 URLs
assert.equal(
  extractReadingMediaPathFromUrl(
    `${SUPABASE_BASE}/public/reading-media/book123/170000_cover.webp`
  ),
  'book123/170000_cover.webp'
);
assert.equal(
  extractReadingMediaPathFromUrl(
    `${SUPABASE_BASE}/sign/reading-media/mineru_99/img%2001.webp?token=abc123#top`
  ),
  'mineru_99/img 01.webp'
);
assert.equal(
  extractReadingMediaPathFromUrl(
    `${SUPABASE_BASE}/authenticated/reading-media/sec/pic.png`
  ),
  'sec/pic.png'
);
assert.equal(
  extractReadingMediaPathFromUrl('https://github.com/user/repo/releases/download/v1/fig.webp'),
  null,
  'External GitHub Release URLs MUST return null'
);
assert.equal(
  extractReadingMediaPathFromUrl('data:image/webp;base64,UklGRh4AAABXRUJQ'),
  null,
  'Embedded base64 data URLs MUST return null'
);
assert.equal(
  extractReadingMediaPathFromUrl(`${SUPABASE_BASE}/public/reading-media/../secrets/key.png`),
  null,
  'Directory traversal paths MUST be rejected'
);

// 2. Collect URLs from book cover + Markdown & HTML image tags
const collected = collectImageUrlsFromBookAndSections(
  `${SUPABASE_BASE}/public/reading-media/robin/cover.webp`,
  [
    `## Chapter 1\n![Forest](${SUPABASE_BASE}/public/reading-media/robin/ch1.webp)\nText.\n<img src="${SUPABASE_BASE}/public/reading-media/robin/ch1_html.png" alt="Castle" />`,
    `![Duplicate](${SUPABASE_BASE}/public/reading-media/robin/ch1.webp)\n![External](https://cdn.example.com/ext.jpg)`,
  ]
);
assert.equal(collected.length, 4);
assert.equal(
  collected.includes(`${SUPABASE_BASE}/public/reading-media/robin/ch1_html.png`),
  true
);

// 3. Cross-book protection: NEVER delete paths still referenced by ANY surviving book/section
const survivingBooks = [
  { cover_url: `${SUPABASE_BASE}/public/reading-media/shared/cover.webp` },
  { cover_url: null },
];
const survivingSections = [
  {
    content_markdown: `Still using ![Active](${SUPABASE_BASE}/public/reading-media/mineru_1/keep.webp) in Chapter 2.`,
  },
];

const unreferenced = computeUnreferencedStoragePaths(
  [
    // Candidate URLs & raw bucket paths (e.g. from deleted book + replaced chapter image + shared cover)
    `${SUPABASE_BASE}/public/reading-media/shared/cover.webp`,
    `${SUPABASE_BASE}/public/reading-media/mineru_1/keep.webp`,
    `${SUPABASE_BASE}/public/reading-media/deleted_book/old_cover.webp`,
    `${SUPABASE_BASE}/public/reading-media/robin/replaced_chap1.webp`,
    'deleted_book/orphan_fig_09.webp',
    'https://external.cdn.com/not-supabase.webp',
  ],
  survivingBooks,
  survivingSections
);

assert.deepEqual(unreferenced, [
  'deleted_book/old_cover.webp',
  'deleted_book/orphan_fig_09.webp',
  'robin/replaced_chap1.webp',
]);

console.log('✅ All readingStorageCleanup tests passed!');
