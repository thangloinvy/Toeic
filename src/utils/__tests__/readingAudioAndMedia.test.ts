import assert from 'node:assert/strict';
import type { ReadingSectionRecord } from '../../types/reading';
import {
  computeProportionalChapterSegments,
  formatAudioTimestamp,
  parseAudioTimestamp,
  snapSegmentsToNearestSilence,
} from '../readingAudioSegmenter';
import {
  collectBookBase64Images,
  createStoredZipBlob,
  extractBase64ImagesFromMarkdown,
  replaceBase64ImagesWithUrls,
  slugifyBookKey,
} from '../readingBase64MediaOptimizer';

async function run(): Promise<void> {
  // 1. Timestamp formatting & parsing
  assert.equal(formatAudioTimestamp(0), '00:00');
  assert.equal(formatAudioTimestamp(125), '02:05');
  assert.equal(formatAudioTimestamp(3661), '1:01:01');
  assert.equal(parseAudioTimestamp('02:05'), 125);
  assert.equal(parseAudioTimestamp('1:01:01'), 3661);
  assert.equal(parseAudioTimestamp('95'), 95);
  assert.equal(parseAudioTimestamp('bad'), null);

  // 2. Proportional chapter segment allocation
  const segs = computeProportionalChapterSegments(
    [
      {
        id: 'sec-1',
        title: 'Chapter 1',
        word_count: 300,
        content_markdown: 'Story 1',
        category: 'chapter_check',
      },
      {
        id: 'sec-2',
        title: 'Chapter 2',
        word_count: 600,
        content_markdown: 'Story 2',
        category: 'chapter_check',
      },
      {
        id: 'sec-3',
        title: 'Empty Check',
        word_count: 0,
        content_markdown: '',
        category: 'discussion',
      },
    ],
    900
  );

  assert.equal(segs.length, 3);
  assert.equal(segs[0].included, true);
  assert.equal(segs[1].included, true);
  assert.equal(segs[2].included, false);
  assert.equal(segs[0].startSec, 0);
  assert.equal(segs[0].endSec, 300);
  assert.equal(segs[1].startSec, 300);
  assert.equal(segs[1].endSec, 900);

  // 3. Snap boundary to nearest silence midpoint
  const snapped = snapSegmentsToNearestSilence(segs, [120, 306, 850], 12);
  assert.equal(snapped[0].endSec, 306);
  assert.equal(snapped[1].startSec, 306);

  const farUnchanged = snapSegmentsToNearestSilence(segs, [250], 12);
  assert.equal(farUnchanged[0].endSec, 300);

  // 4. Base64 image extraction, collection & URL replacement
  assert.equal(slugifyBookKey('Robin Hood: Young Readers!'), 'robin-hood-young-readers');

  const sampleB64A = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
  const sampleB64B = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA';

  const makeSec = (
    partial: Partial<ReadingSectionRecord> & { id: string; title: string }
  ): ReadingSectionRecord => ({
    book_id: 'book-1',
    category: 'chapter_check',
    sort_order: 1,
    content_markdown: '',
    audio_url: null,
    audio_start_sec: null,
    audio_end_sec: null,
    word_count: 100,
    is_unlocked: true,
    ...partial,
  });

  const sections: ReadingSectionRecord[] = [
    makeSec({
      id: 'char-sec',
      title: 'People in the story',
      category: 'pre_reading',
      sort_order: 1,
      content_markdown: `![Robin](${sampleB64A})\n\n![Robin dup](${sampleB64A})`,
    }),
    makeSec({
      id: 'ch-1',
      title: 'Chapter 1',
      category: 'chapter_check',
      sort_order: 2,
      content_markdown: `![Forest](${sampleB64B})`,
    }),
  ];

  const extracted = extractBase64ImagesFromMarkdown(sections[0].content_markdown ?? '');
  assert.equal(extracted.length, 2);

  const collected = collectBookBase64Images('Robin Hood', sections);
  assert.equal(collected.length, 2, 'Deduplicates identical data URLs across markdown');
  assert.equal(collected[0].isCharacterSection, true);
  assert.equal(collected[0].suggestedFileName, 'robin-hood-s01-img01.webp');
  assert.equal(collected[1].isCharacterSection, false);
  assert.equal(collected[1].suggestedFileName, 'robin-hood-s02-img01.webp');

  const urlMap = new Map<string, string>([
    [sampleB64A, 'https://github.com/o/r/releases/download/tag/robin-hood-s01-img01.webp'],
  ]);
  const replaced = replaceBase64ImagesWithUrls(sections[0].content_markdown ?? '', urlMap);
  assert.equal(
    replaced,
    '![Robin](https://github.com/o/r/releases/download/tag/robin-hood-s01-img01.webp)\n\n![Robin dup](https://github.com/o/r/releases/download/tag/robin-hood-s01-img01.webp)'
  );

  // 5. Stored ZIP builder produces valid PKZIP headers & EOCD record
  const zipBlob = createStoredZipBlob([
    { name: 'img1.webp', bytes: new Uint8Array([1, 2, 3, 4]) },
    { name: 'img2.webp', bytes: new Uint8Array([5, 6, 7]) },
  ]);
  const zipBytes = new Uint8Array(await zipBlob.arrayBuffer());
  const dv = new DataView(zipBytes.buffer);
  assert.equal(dv.getUint32(0, true), 0x04034b50, 'Local file header signature');
  const eocdOffset = zipBytes.length - 22;
  assert.equal(dv.getUint32(eocdOffset, true), 0x06054b50, 'EOCD signature');
  assert.equal(dv.getUint16(eocdOffset + 10, true), 2, 'Total ZIP entry count');

  console.log('✓ readingAudioAndMedia.test.ts: All audio segmentation, Base64 WebP & ZIP tests passed!');
}

void run();
