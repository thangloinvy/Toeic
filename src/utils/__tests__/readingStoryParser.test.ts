import assert from 'node:assert/strict';
import {
  attachGlossaryTermsToTokens,
  buildParagraphFootnoteMaps,
  decodeBasicHtmlEntities,
  isCharacterOrIntroSection,
  parseReadingStoryBlocks,
  parseStoryInlineTokens,
  splitFootnoteHeadwordAndGloss,
} from '../readingStoryParser';
import { stripMarkdownForEvidenceMatching } from '../readingWpmHelper';
import { countMarkdownWords } from '../readingMinerUImporter';

const ROBIN_HOOD_SAMPLE = `The Sheriff is probably looking for me now, thought Robin.

The Sheriff called him ‘The Outlaw<sup>1</sup> Robin Hood’ because Robin and his men helped the poor people of Nottingham: they stole from the rich to give to the poor.

King Henry wanted to become richer and richer and invented a new tax<sup>2</sup> every day, so many people didn’t have enough money to live. Robin Hood and his men tried to help these people, so the poor loved them but the rich hated them.

Robin and his band of men were all good archers<sup>3</sup>. This was important for hunting and defending themselves against the Sheriff’s soldiers. However they never harmed<sup>1</sup> the rich people they stole from. Instead they outwitted<sup>2</sup> them.

<small><span class="docvortex-page-footnote" data-block-type="page_footnote" style="color:#6b7280">1 outlaw criminal</span></small>

<small><span class="docvortex-page-footnote" data-block-type="page_footnote" style="color:#6b7280">2 tax (here) money people had to give to the King</span></small>

<small><span class="docvortex-page-footnote" data-block-type="page_footnote" style="color:#6b7280">3 archer a person who uses these</span></small>

Suddenly Robin heard a noise. He jumped up quickly and hid behind the tree. Nearby, a young man was about to shoot a deer<sup>3</sup> with his bow and arrow<sup>4</sup>.`;

// 1. Parse Robin Hood blocks: 5 prose paragraphs + 1 grouped footnote card (with 3 items)
const blocks = parseReadingStoryBlocks(ROBIN_HOOD_SAMPLE);
const paragraphs = blocks.filter((b) => b.kind === 'paragraph');
const footnoteGroups = blocks.filter((b) => b.kind === 'footnote_group');

assert.equal(paragraphs.length, 5, 'Expected 5 prose paragraphs');
assert.equal(
  footnoteGroups.length,
  1,
  'Consecutive docvortex page_footnote lines separated by blank lines must merge into 1 footnote_group'
);
assert.equal(footnoteGroups[0].items.length, 3);
assert.deepEqual(footnoteGroups[0].items, [
  { marker: '1', text: 'outlaw criminal' },
  { marker: '2', text: 'tax (here) money people had to give to the King' },
  { marker: '3', text: 'archer a person who uses these' },
]);

// 2. Zero raw HTML tags leak into any inline token or footnote item
const allSups: string[] = [];
for (const p of paragraphs) {
  const tokens = parseStoryInlineTokens(p.text);
  for (const tok of tokens) {
    if (tok.kind === 'sup') {
      allSups.push(tok.text);
    } else if ('text' in tok) {
      assert.equal(
        /<\/?(?:sup|sub|small|span|strong|em|br)\b|docvortex/i.test(tok.text),
        false,
        `Raw HTML leaked into token: ${tok.text}`
      );
    }
  }
}
assert.deepEqual(
  allSups,
  ['1', '2', '3', '1', '2', '3', '4'],
  'Expected exact superscript footnote markers in prose order'
);

// 3. Evidence matching strips <sup> numbers without inserting stray digits, and strips page footnotes
const plainEvidenceText = stripMarkdownForEvidenceMatching(ROBIN_HOOD_SAMPLE);
assert.equal(
  plainEvidenceText.includes('The Outlaw Robin Hood'),
  true,
  'Evidence matcher should keep "The Outlaw Robin Hood" continuous when stripping <sup>1</sup>'
);
assert.equal(
  plainEvidenceText.includes('archer a person who uses these'),
  false,
  'Evidence matcher should strip docvortex page_footnote blocks'
);
assert.equal(
  /docvortex|<small|<span|<sup/i.test(plainEvidenceText),
  false
);

// 4. Word counting skips <sup> markers (counts "Outlaw" once, not "1")
const wordCountWithSup = countMarkdownWords('The Outlaw<sup>1</sup> Robin Hood<sup>2</sup>');
const wordCountClean = countMarkdownWords('The Outlaw Robin Hood');
assert.equal(wordCountWithSup, wordCountClean);
assert.equal(wordCountWithSup, 4);

// 5. Character / Intro section heuristic (strictly isolates genuine cast/book-brief intro from pre_reading exercises)
assert.equal(
  isCharacterOrIntroSection({ category: 'pre_reading', title: 'Warm-up' }),
  false
);
assert.equal(
  isCharacterOrIntroSection({ category: 'pre_reading', title: 'Book brief' }),
  true
);
assert.equal(
  isCharacterOrIntroSection({ category: 'language', title: 'Giới thiệu nhân vật' }),
  true
);
assert.equal(
  isCharacterOrIntroSection({ category: 'vocabulary', title: 'People in the story' }),
  true
);
assert.equal(
  isCharacterOrIntroSection({ category: 'chapter_check', title: 'Chapter 1: Nottingham' }),
  false
);

// 6. Standalone HTML image, inline HTML formatting, and entity decoding
const mediaSample = `## Chapter &amp; Cast

<img src="https://cdn.example.com/robin.webp" alt="Robin Hood &amp; Marian" />

<strong>Robin&rsquo;s band</strong> stood by<br/>the <em>great oak</em>.`;
const mediaBlocks = parseReadingStoryBlocks(mediaSample);
assert.equal(mediaBlocks[0].kind, 'heading');
if (mediaBlocks[0].kind === 'heading') {
  assert.equal(mediaBlocks[0].text, 'Chapter & Cast');
}
assert.equal(mediaBlocks[1].kind, 'image');
if (mediaBlocks[1].kind === 'image') {
  assert.equal(mediaBlocks[1].url, 'https://cdn.example.com/robin.webp');
  assert.equal(mediaBlocks[1].alt, 'Robin Hood & Marian');
}
assert.equal(mediaBlocks[2].kind, 'paragraph');
if (mediaBlocks[2].kind === 'paragraph') {
  const tokens = parseStoryInlineTokens(mediaBlocks[2].text);
  assert.deepEqual(tokens, [
    { kind: 'strong', text: 'Robin’s band' },
    { kind: 'text', text: ' stood by' },
    { kind: 'br' },
    { kind: 'text', text: 'the ' },
    { kind: 'em', text: 'great oak' },
    { kind: 'text', text: '.' },
  ]);
}
assert.equal(decodeBasicHtmlEntities('&ldquo;Hello&rdquo;&nbsp;&#39;Robin&#39;'), '“Hello” ’Robin’'.replace('’Robin’', "'Robin'"));

// 7. Page-scoped glossary mapping across multiple pages, heading <sup>, <u>, and Think callout
const multiPageSample = `# Robin Hood in the 20<sup>th</sup> and 21<sup>st</sup> century

The Sheriff called him ‘The Outlaw<sup>1</sup> Robin Hood’ in <u>Nottingham</u>.

<small><span class="docvortex-page-footnote" data-block-type="page_footnote">1 outlaw criminal</span></small>

Nearby, a young man was about to shoot a deer<sup>1</sup> with his bow and arrow<sup>2</sup>.

<small><span class="docvortex-page-footnote" data-block-type="page_footnote">1 deer large wild animal</span></small>
<small><span class="docvortex-page-footnote" data-block-type="page_footnote">2 bow and arrow hunting weapon</span></small>

**Think What good things did Robin Hood do for poor people?**`;

const multiBlocks = parseReadingStoryBlocks(multiPageSample);
const multiMaps = buildParagraphFootnoteMaps(multiBlocks);

const hIdx = multiBlocks.findIndex((b) => b.kind === 'heading');
assert.notEqual(hIdx, -1, 'Heading with <sup> should parse cleanly');
if (hIdx >= 0 && multiBlocks[hIdx].kind === 'heading') {
  const hTokens = parseStoryInlineTokens(multiBlocks[hIdx].text);
  assert.equal(
    hTokens.some((t) => t.kind === 'sup' && t.text === 'th'),
    true,
    'Heading should preserve inline <sup>th</sup> token'
  );
}

const p1Idx = multiBlocks.findIndex(
  (b) => b.kind === 'paragraph' && b.text.includes('Outlaw<sup>1</sup>')
);
assert.notEqual(p1Idx, -1);
const p1Paragraph = multiBlocks[p1Idx];
if (p1Paragraph.kind === 'paragraph') {
  const p1Tokens = parseStoryInlineTokens(p1Paragraph.text);
  assert.equal(
    p1Tokens.some((t) => t.kind === 'u' && t.text === 'Nottingham'),
    true,
    'Paragraph should parse <u>Nottingham</u> token'
  );
  const p1Glossary = attachGlossaryTermsToTokens(p1Tokens, multiMaps[p1Idx]);
  const outlawTerm = p1Glossary.find((g) => g.kind === 'glossary_term');
  assert.equal(outlawTerm?.kind, 'glossary_term');
  if (outlawTerm?.kind === 'glossary_term') {
    assert.equal(outlawTerm.displayWord, 'Outlaw');
    assert.equal(outlawTerm.headword, 'outlaw');
    assert.equal(outlawTerm.gloss, 'criminal');
  }
}

const p2Idx = multiBlocks.findIndex(
  (b) => b.kind === 'paragraph' && b.text.includes('deer<sup>1</sup>')
);
assert.notEqual(p2Idx, -1);
const p2Paragraph = multiBlocks[p2Idx];
if (p2Paragraph.kind === 'paragraph') {
  const p2Glossary = attachGlossaryTermsToTokens(
    parseStoryInlineTokens(p2Paragraph.text),
    multiMaps[p2Idx]
  );
  const terms = p2Glossary.filter((g) => g.kind === 'glossary_term');
  assert.equal(terms.length, 2, 'Page 2 paragraph should resolve both page-2 glossary terms');
  if (terms[0].kind === 'glossary_term' && terms[1].kind === 'glossary_term') {
    assert.equal(terms[0].headword, 'deer', 'Page 2 marker 1 should map to page 2 deer footnote, not page 1 outlaw');
    assert.equal(terms[0].gloss, 'large wild animal');
    assert.equal(terms[1].headword, 'bow and arrow');
    assert.equal(terms[1].gloss, 'hunting weapon');
  }
}

const calloutBlock = multiBlocks.find((b) => b.kind === 'callout');
assert.equal(calloutBlock?.kind, 'callout', 'Bold Think prompt should parse as a callout block');

const infSplit = splitFootnoteHeadwordAndGloss('to outwit to be cleverer than someone');
assert.equal(infSplit.headword, 'to outwit');
assert.equal(infSplit.gloss, 'to be cleverer than someone');

assert.equal(
  isCharacterOrIntroSection({ category: 'pre_reading', title: 'The Characters' }),
  true
);
assert.equal(
  isCharacterOrIntroSection({ category: 'pre_reading', title: 'Introduction' }),
  true
);

// 8. Single newlines & Markdown backslash line breaks MUST render as { kind: 'br' } (e.g. The Characters rows)
const charactersSplitSample = `First row from left : Little John, Marian, Robin Hood, Friar Tuck, Alan a' Dale
Second row from left: Sheriff of Nottingham, King John, Lord Fitzwater. Above: King Richard`;
const charBlocks = parseReadingStoryBlocks(charactersSplitSample);
assert.equal(charBlocks.length, 1);
assert.equal(charBlocks[0].kind, 'paragraph');
if (charBlocks[0].kind === 'paragraph') {
  const tokens = parseStoryInlineTokens(charBlocks[0].text);
  assert.equal(
    tokens.some((t) => t.kind === 'br'),
    true,
    'Single newline inside edited Markdown paragraph MUST emit { kind: "br" }'
  );
  assert.deepEqual(tokens, [
    {
      kind: 'text',
      text: "First row from left : Little John, Marian, Robin Hood, Friar Tuck, Alan a' Dale",
    },
    { kind: 'br' },
    {
      kind: 'text',
      text: 'Second row from left: Sheriff of Nottingham, King John, Lord Fitzwater. Above: King Richard',
    },
  ]);
}

console.log('✓ readingStoryParser.test.ts: All DocVortex footnote, glossary popover, superscript, callout & image tests passed!');
