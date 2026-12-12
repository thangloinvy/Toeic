import assert from 'node:assert/strict';
import {
  isCharacterOrIntroSection,
  parseReadingStoryBlocks,
  sanitizeMinerUOcrLatex,
} from '../readingStoryParser';
import {
  extractSectionMarkdownImages,
  insertSectionMarkdownImage,
  listSectionMarkdownInsertAnchors,
  normalizeReadingImageUrl,
  removeSectionMarkdownImage,
  replaceSectionMarkdownImage,
} from '../readingSectionImageEditor';
import {
  extractSentenceContextAroundSelection,
  normalizeLookupTerm,
} from '../readingDictionaryLookup';

// 1. Character drawer strict isolation: keeps character/intro sections, blocks pre_reading exercise pages
assert.equal(
  isCharacterOrIntroSection({
    title: 'Before Reading: Word Square',
    category: 'pre_reading',
  }),
  false,
  'Exercise pre_reading Word Square must NOT leak into Character Drawer'
);

assert.equal(
  isCharacterOrIntroSection({
    title: 'Think Ahead Check',
    category: 'pre_reading',
  }),
  false,
  'Think Ahead / Reading Pictures must NOT leak into Character Drawer'
);

assert.equal(
  isCharacterOrIntroSection({
    title: 'People in the story',
    category: 'pre_reading',
  }),
  true
);

assert.equal(
  isCharacterOrIntroSection({
    title: 'Book brief & Characters',
    category: 'pre_reading',
  }),
  true,
  'Genuine Book brief / Characters intro still belongs in Character Drawer'
);

// 2. MinerU LaTeX OCR cleaner + Word Square flattened table parser (screenshot regression)
const ocrSample = `2 WORD SQUARE

Now circle the seven new words from exercise 1 in the word square.

| $\\begin{array}{l}\\textsf{M.G.G.G.G.G.}\\end{array}$ || --- || MNMVCLSAQWG || MZLEJHAFDSR || MNTGBSTREAM ||`;

const cleanedLatex = sanitizeMinerUOcrLatex(ocrSample);
assert.equal(cleanedLatex.includes('\\begin{array}'), false, 'LaTeX \\begin{array} stripped cleanly');
assert.equal(cleanedLatex.includes('\\textsf'), false, 'LaTeX \\textsf stripped cleanly');
assert.ok(cleanedLatex.includes('M.G.G.G.G.G.'), 'Preserves readable text inside textsf');

const parsedBlocks = parseReadingStoryBlocks(ocrSample);
const tableBlock = parsedBlocks.find((b) => b.kind === 'table');
assert.ok(tableBlock && tableBlock.kind === 'table', 'Flattened || --- || word square parsed into table block');
if (tableBlock && tableBlock.kind === 'table') {
  assert.ok(tableBlock.headers[0].includes('M.G.G.G.G.G.'));
  assert.equal(tableBlock.rows.length, 3);
  assert.equal(tableBlock.rows[2][0], 'MNTGBSTREAM');
}

// 3. Multi-line standard Markdown table parsing
const stdTableMd = `| Word | Meaning |\n| --- | --- |\n| outlaw | a criminal |\n| archer | a person who uses a bow |`;
const stdBlocks = parseReadingStoryBlocks(stdTableMd);
assert.equal(stdBlocks.length, 1);
assert.equal(stdBlocks[0].kind, 'table');
if (stdBlocks[0].kind === 'table') {
  assert.deepEqual(stdBlocks[0].headers, ['Word', 'Meaning']);
  assert.equal(stdBlocks[0].rows.length, 2);
  assert.deepEqual(stdBlocks[0].rows[1], ['archer', 'a person who uses a bow']);
}

// 4. Section Markdown image extraction, replace, remove, insert
const mdWithImages = [
  'Paragraph one.',
  '![Robin old](https://cdn.example.com/old-1.jpg "caption")',
  'Paragraph two.',
  '![](https://cdn.example.com/old-2.png)',
].join('\n\n');

const imgs = extractSectionMarkdownImages(mdWithImages);
assert.equal(imgs.length, 2);
assert.equal(imgs[0].alt, 'Robin old');
assert.equal(imgs[0].url, 'https://cdn.example.com/old-1.jpg');
assert.equal(imgs[1].url, 'https://cdn.example.com/old-2.png');

const replacedMd = replaceSectionMarkdownImage(
  mdWithImages,
  0,
  'https://cdn.example.com/new-1.webp',
  'Robin sharp'
);
const replacedImgs = extractSectionMarkdownImages(replacedMd);
assert.equal(replacedImgs[0].url, 'https://cdn.example.com/new-1.webp');
assert.equal(replacedImgs[0].alt, 'Robin sharp');
assert.equal(replacedImgs[1].url, 'https://cdn.example.com/old-2.png');

const removedMd = removeSectionMarkdownImage(replacedMd, 0);
const removedImgs = extractSectionMarkdownImages(removedMd);
assert.equal(removedImgs.length, 1);
assert.equal(removedImgs[0].url, 'https://cdn.example.com/old-2.png');

const insertedTopMd = insertSectionMarkdownImage(
  'Opening scene.',
  'https://cdn.example.com/banner.webp',
  'Top Banner',
  'top'
);
assert.ok(insertedTopMd.startsWith('![Top Banner](https://cdn.example.com/banner.webp)'));

const insertedBottomMd = insertSectionMarkdownImage(
  'Closing scene.',
  'https://cdn.example.com/end.webp',
  'End Scene',
  'bottom'
);
assert.ok(insertedBottomMd.endsWith('![End Scene](https://cdn.example.com/end.webp)'));

// 4b. Mid-text image insertion (after paragraph index AND at cursor offset)
const multiParaStory = [
  'Paragraph one talks about Robin.',
  'Paragraph two talks about Sherwood Forest.',
  'Paragraph three ends the chapter.',
].join('\n\n');

const anchors = listSectionMarkdownInsertAnchors(multiParaStory);
assert.equal(anchors.length, 3);
assert.ok(anchors[0].preview.includes('Paragraph one'));

const insertedMidPara = insertSectionMarkdownImage(
  multiParaStory,
  'https://cdn.example.com/mid-forest.webp',
  'Sherwood Tree',
  { afterBlockIndex: 0 }
);
const midBlocks = parseReadingStoryBlocks(insertedMidPara);
assert.deepEqual(
  midBlocks.map((b) => b.kind),
  ['paragraph', 'image', 'paragraph', 'paragraph'],
  'Inserting after paragraph 1 must render image cleanly between paragraph 1 and 2'
);

const splitPoint = multiParaStory.indexOf('Paragraph three');
const insertedCursor = insertSectionMarkdownImage(
  multiParaStory,
  'https://cdn.example.com/cursor.webp',
  'Cursor Scene',
  { cursorOffset: splitPoint }
);
const cursorBlocks = parseReadingStoryBlocks(insertedCursor);
assert.deepEqual(
  cursorBlocks.map((b) => b.kind),
  ['paragraph', 'paragraph', 'image', 'paragraph'],
  'Inserting at cursor offset places image right before paragraph three'
);

assert.equal(
  normalizeReadingImageUrl('https://github.com/u/r/blob/main/My Book/pic 1.webp?raw=true'),
  'https://raw.githubusercontent.com/u/r/main/My%20Book/pic%201.webp'
);
const ghInserted = insertSectionMarkdownImage(
  multiParaStory,
  'https://github.com/u/r/blob/main/images/scene 2.png',
  'Scene 2',
  { afterBlockIndex: 0 }
);
assert.ok(
  ghInserted.includes('![Scene 2](https://raw.githubusercontent.com/u/r/main/images/scene%202.png)')
);

// 5. Kindle lookup helpers
assert.equal(normalizeLookupTerm('“outlaw,”'), 'outlaw');
assert.equal(normalizeLookupTerm("  'archers'."), 'archers');
const samplePassage =
  'King Henry wanted more taxes. The Sheriff called him the outlaw Robin Hood because he helped poor villagers. Everyone cheered!';
assert.equal(
  extractSentenceContextAroundSelection(samplePassage, 'outlaw'),
  'The Sheriff called him the outlaw Robin Hood because he helped poor villagers.'
);

console.log('✓ readingSectionImageAndStoryParser.test.ts: All Character Drawer, LaTeX OCR, Table, Image Editor & Dictionary Lookup assertions passed!');
