import assert from 'node:assert/strict';
import {
  demoDeleteAllBookSections,
  demoImportReadingBookBulk,
  demoReorderReadingSections,
  demoUpsertReadingBook,
  demoUpsertReadingSection,
  loadDemoSnapshot,
} from '../../services/demoStore';
import {
  countMarkdownWords,
  detectLikelyJunkImage,
  parseMinerUMarkdownToChapters,
  rewriteMarkdownImageUrls,
} from '../readingMinerUImporter';
import { extractZipEntries } from '../zipReader';

function setupMemoryStorage(): void {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(idx: number) {
      return Array.from(store.keys())[idx] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, val: string) {
      store.set(key, val);
    },
  };
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: mockStorage },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
  });
}

/**
 * Tạo buffer ZIP chuẩn (method 0 — Stored) chứa nhiều file để test pure-TS extractZipEntries.
 */
function buildStoredZipBuffer(files: Array<{ path: string; bytes: Uint8Array }>): ArrayBuffer {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.path);
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file signature
    lv.setUint16(4, 20, true); // Version needed
    lv.setUint16(8, 0, true); // Compression method 0 (Stored)
    lv.setUint32(18, file.bytes.length, true); // Compressed size
    lv.setUint32(22, file.bytes.length, true); // Uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central dir signature
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true); // Compression method 0
    cv.setUint32(20, file.bytes.length, true);
    cv.setUint32(24, file.bytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, file.bytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + file.bytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out.buffer;
}

async function testZipExtractionAndMinerUParsing(): Promise<void> {
  const sampleMarkdown = `# Robin Hood

![Publisher Logo](images/logo.png)

## CHAPTER 1 The Outlaw of Sherwood Forest

Robin of Locksley lived in England during the reign of King Richard.

![Robin in Forest](images/fig1.png)

He helped poor villagers across Nottinghamshire.

## CHAPTER 2 Little John

Robin met a tall stranger on a narrow wooden bridge over the river.

**CHAPTER 2 Are the sentences true or false?**
1 true
2 false
`;

  const encoder = new TextEncoder();
  const fakePng = new Uint8Array(2048).fill(0x89);
  const tinyLogo = new Uint8Array(900).fill(0x50);

  const zipBuf = buildStoredZipBuffer([
    { path: 'Robin_Hood/full.md', bytes: encoder.encode(sampleMarkdown) },
    { path: 'Robin_Hood/images/fig1.png', bytes: fakePng },
    { path: 'Robin_Hood/images/logo.png', bytes: tinyLogo },
  ]);

  const entries = await extractZipEntries(zipBuf);
  assert.equal(entries.length, 3);
  const mdEntry = entries.find((e) => e.name.endsWith('.md'));
  assert.ok(mdEntry, 'Must extract markdown entry from ZIP');
  assert.equal(mdEntry.getText().includes('Robin of Locksley'), true);

  const parsed = parseMinerUMarkdownToChapters(mdEntry.getText(), {
    fallbackTitle: 'Robin Hood Fallback',
  });
  assert.equal(parsed.bookTitle, 'Robin Hood');
  assert.equal(parsed.chapters.length >= 2, true);

  const ch1 = parsed.chapters.find((c) => c.title.includes('CHAPTER 1'));
  assert.ok(ch1, 'Must detect CHAPTER 1');
  assert.equal(ch1.imageRefs.includes('images/fig1.png'), true);
  assert.equal(
    ch1.word_count,
    countMarkdownWords(ch1.content_markdown),
    'word_count must match Markdown word count excluding image syntax'
  );
  assert.ok(ch1.word_count > 10);

  // Junk detector & URL rewrite
  assert.ok(
    detectLikelyJunkImage({ fileName: 'logo.png', width: 64, height: 64, sizeBytes: 900 }),
    'Logo file must be flagged as likely junk'
  );
  assert.equal(
    detectLikelyJunkImage({ fileName: 'fig1.png', width: 800, height: 600, sizeBytes: 35000 }),
    undefined,
    'Real story illustration should NOT be flagged as junk'
  );

  const rewritten = rewriteMarkdownImageUrls(
    'Intro text\n\n![Publisher Logo](images/logo.png)\n\n![Forest](images/fig1.png)\n\nEnding.',
    { 'images/fig1.png': 'https://cdn.example.com/robin/fig1.webp' },
    new Set(['images/logo.png'])
  );
  assert.equal(rewritten.includes('logo.png'), false, 'Excluded junk image tag must be removed');
  assert.equal(
    rewritten.includes('![Forest](https://cdn.example.com/robin/fig1.webp)'),
    true,
    'Kept image ref must be rewritten to WebP Storage URL'
  );
}

function testDemoBookAndChapterSyncFlows(): void {
  setupMemoryStorage();

  // 1. Create Draft book "Robin Hood (Bản nháp)"
  const draftBook = demoUpsertReadingBook({
    title: 'Robin Hood (Bản nháp)',
    level: 'A2',
    description: 'Draft book sync verification',
    cover_url: null,
    status: 'draft',
    show_answers_after_submit: true,
    assigned_student_ids: [],
  });
  assert.equal(draftBook.status, 'draft');

  // 2. Import chapters into existing Draft book (append mode)
  const importRes1 = demoImportReadingBookBulk(
    {
      title: 'Robin Hood (Bản nháp)',
      level: 'A2',
      description: '',
      globalWarnings: [],
      sections: [
        {
          tempId: 'sec-1',
          category: 'chapter_check',
          title: 'Chapter 1: The Forest',
          sort_order: 1,
          is_unlocked: true,
          content_markdown: '## Chapter 1\n\nRobin lived in Sherwood Forest.',
          word_count: 7,
          activities: [],
        },
        {
          tempId: 'sec-2',
          category: 'chapter_check',
          title: 'Chapter 2: Little John',
          sort_order: 2,
          is_unlocked: true,
          content_markdown: '## Chapter 2\n\nLittle John crossed the river bridge.',
          word_count: 8,
          activities: [],
        },
      ],
    },
    draftBook.id,
    { mergeMode: 'append' }
  );
  assert.equal(importRes1.book.id, draftBook.id);
  assert.equal(importRes1.sectionsAdded, 2);
  assert.ok(importRes1.firstSectionId);

  let bookSecs = (loadDemoSnapshot().readingSections ?? []).filter(
    (s) => s.book_id === draftBook.id
  );
  assert.equal(bookSecs.length, 2);
  assert.equal(bookSecs[0].sort_order, 1);
  assert.equal(bookSecs[1].sort_order, 2);

  // 3. Reorder sections (Chapter 2 before Chapter 1)
  demoReorderReadingSections(draftBook.id, [bookSecs[1].id, bookSecs[0].id]);
  bookSecs = (loadDemoSnapshot().readingSections ?? [])
    .filter((s) => s.book_id === draftBook.id)
    .sort((a, b) => a.sort_order - b.sort_order);
  assert.equal(bookSecs[0].title, 'Chapter 2: Little John');
  assert.equal(bookSecs[0].sort_order, 1);

  // 4. Delete ALL sections -> MỤC LỤC (0 MỤC), then add fresh chapter starting cleanly at sort_order = 1
  demoDeleteAllBookSections(draftBook.id);
  bookSecs = (loadDemoSnapshot().readingSections ?? []).filter(
    (s) => s.book_id === draftBook.id
  );
  assert.equal(bookSecs.length, 0);

  const freshSec = demoUpsertReadingSection({
    book_id: draftBook.id,
    category: 'pre_reading',
    title: 'Before Reading: Robin Hood Legend',
    sort_order: 0,
    is_unlocked: true,
    content_markdown: 'Who was Robin Hood?',
    word_count: 4,
  });
  assert.equal(
    freshSec.sort_order,
    1,
    'Adding a section after deleting all sections must cleanly reset sort_order to 1'
  );
  assert.equal(freshSec.content_markdown, 'Who was Robin Hood?');

  // 5. Replace mode on existing book replaces old sections cleanly and preserves Draft book
  const replaceRes = demoImportReadingBookBulk(
    {
      title: draftBook.title,
      level: 'A2',
      description: '',
      globalWarnings: [],
      sections: [
        {
          tempId: 'sec-r1',
          category: 'chapter_check',
          title: 'Chapter 1 (Replaced)',
          sort_order: 1,
          is_unlocked: true,
          content_markdown: 'Brand new MinerU chapter text with fifteen clear words in English.',
          word_count: 10,
          activities: [],
        },
      ],
    },
    draftBook.id,
    { mergeMode: 'replace' }
  );
  assert.equal(replaceRes.sectionsAdded, 1);
  assert.ok(replaceRes.firstSectionId);

  const finalSecs = (loadDemoSnapshot().readingSections ?? []).filter(
    (s) => s.book_id === draftBook.id
  );
  assert.equal(finalSecs.length, 1);
  assert.equal(finalSecs[0].id, replaceRes.firstSectionId);
  assert.equal(finalSecs[0].sort_order, 1);
  assert.equal(finalSecs[0].word_count, 10);
}

async function run(): Promise<void> {
  await testZipExtractionAndMinerUParsing();
  testDemoBookAndChapterSyncFlows();
  console.log('✅ All MinerU & Reading Book/Chapter Sync tests passed!');
}

run().catch((err) => {
  console.error('❌ readingMinerUAndSync.test.ts failed:', err);
  process.exit(1);
});
