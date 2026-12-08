import assert from 'node:assert/strict';
import type { ParsedReadingSectionDraft } from '../readingBulkParser';
import {
  countMarkdownWords,
  mergeSelectedReadingSections,
  parseMinerUMarkdownToChapters,
} from '../readingMinerUImporter';

function testBookStructurePreventsOverFragmentation(): void {
  const noisyMinerUMd = `# Robin Hood

Penguin Readers Level 2

Copyright 2008 Pearson Education

### Cover Designer: Jane Doe

## Before Reading

Look at the front cover and guess who Robin Hood was.

## Robin HoodBook brief

## Robin HoodBook brief

Robin Hood steals from the rich and gives to the poor in Nottinghamshire.

## CHAPTER 1 The Outlaw of Sherwood Forest

Robin of Locksley lived in England during the reign of King Richard.

### Page 4

## Little John

He met a very tall stranger on a narrow wooden bridge over the river.

### Sherwood Castle

Sheriff of Nottingham wanted to catch Robin at any cost.

## Activities

**CHAPTER 1 Are the sentences true or false?**
1 true
2 false

## After Reading

Discuss how Robin helped poor villagers in your group.

## Glossary

outlaw: a person who has broken the law
sheriff: a county officer in England

## Projects

Write a short newspaper report about Robin Hood's victory.
`;

  const parsed = parseMinerUMarkdownToChapters(noisyMinerUMd);
  assert.equal(parsed.bookTitle, 'Robin Hood');
  assert.equal(parsed.noStandardLandmarksFound, false);

  const titles = parsed.chapters.map((c) => c.title);
  assert.equal(
    titles.includes('Little John'),
    false,
    'Character subheading ## Little John inside Chapter 1 must NOT become a standalone section'
  );
  assert.equal(
    titles.includes('Page 4'),
    false,
    'Page number heading ### Page 4 must NOT become a standalone section'
  );
  assert.equal(
    titles.includes('Sherwood Castle'),
    false,
    'Callout subheading ### Sherwood Castle must stay inside Chapter 1'
  );

  // Front matter consolidated cleanly into 1 section
  const frontMatter = parsed.chapters.find((c) => c.title === 'Thông tin đầu sách');
  assert.ok(frontMatter, 'Cover/copyright lines must collapse into 1 Thông tin đầu sách');
  assert.equal(frontMatter.category, 'pre_reading');
  assert.equal(frontMatter.content_markdown.includes('Penguin Readers'), true);

  // Duplicate heading line stripped from body
  const brief = parsed.chapters.find((c) => c.title.includes('Book brief'));
  assert.ok(brief, 'Book brief OCR landmark must be detected');
  assert.equal(brief.category, 'pre_reading');
  assert.equal(
    brief.content_markdown.startsWith('Robin Hood steals'),
    true,
    'Duplicated heading line ## Robin HoodBook brief must be stripped from content_markdown'
  );

  // Chapter 1 retains all internal noisy subheadings inside its markdown body
  const ch1 = parsed.chapters.find((c) => c.title.startsWith('CHAPTER 1'));
  assert.ok(ch1);
  assert.equal(ch1.category, 'chapter_check');
  assert.equal(ch1.content_markdown.includes('## Little John'), true);
  assert.equal(ch1.content_markdown.includes('### Page 4'), true);

  // Accurate category mapping across sections
  assert.equal(
    parsed.chapters.find((c) => c.title === 'Before Reading')?.category,
    'pre_reading'
  );
  assert.equal(
    parsed.chapters.find((c) => c.title === 'After Reading')?.category,
    'discussion'
  );
  assert.equal(
    parsed.chapters.find((c) => c.title === 'Glossary')?.category,
    'vocabulary'
  );
  assert.equal(
    parsed.chapters.find((c) => c.title === 'Projects')?.category,
    'project'
  );
  assert.equal(
    parsed.chapters.find((c) => c.title === 'Activities')?.activities.length,
    1
  );
}

function testFallbackModesCustomKeywordsAndShortMerge(): void {
  const genericBookMd = `# My Essay Collection

## Scene One Arrival

Word one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five twenty-six twenty-seven twenty-eight twenty-nine thirty thirty-one thirty-two thirty-three thirty-four thirty-five thirty-six thirty-seven thirty-eight thirty-nine forty forty-one forty-two forty-three forty-four forty-five forty-six forty-seven forty-eight forty-nine fifty.

## Quick Caption

Short 5 words only here.

## Scene Two Departure

Another full section here with plenty of words so we can verify custom keywords cleanly split Scene One and Scene Two without keeping tiny orphan captions separate.
`;

  // 1) Custom keyword "Scene" splits properly while autoMergeShort collapses 5-word "Quick Caption" into Scene One
  const customSplit = parseMinerUMarkdownToChapters(genericBookMd, {
    splitMode: 'markdown_h1_h2',
    customKeywords: ['Scene'],
    autoMergeShortSections: true,
    shortSectionWordThreshold: 50,
  });

  assert.equal(customSplit.bookTitle, 'My Essay Collection');
  assert.equal(
    customSplit.chapters.some((c) => c.title === 'Quick Caption'),
    false,
    'Short <50w non-landmark section "Quick Caption" must auto-merge into preceding section'
  );
  const sceneOne = customSplit.chapters.find((c) => c.title.includes('Scene One'));
  assert.ok(sceneOne);
  assert.equal(sceneOne.content_markdown.includes('Quick Caption'), true);

  // 2) If autoMergeShortSections = false, Quick Caption remains its own item in markdown_h1_h2 mode
  const unmerged = parseMinerUMarkdownToChapters(genericBookMd, {
    splitMode: 'markdown_h1_h2',
    autoMergeShortSections: false,
  });
  assert.equal(
    unmerged.chapters.some((c) => c.title === 'Quick Caption'),
    true
  );

  // 3) book_structure without landmarks reports noStandardLandmarksFound = true
  const noLandmarks = parseMinerUMarkdownToChapters(
    `# Short Story Book\n\nOnce upon a time in London there lived a kind baker.`,
    { splitMode: 'book_structure' }
  );
  assert.equal(noLandmarks.noStandardLandmarksFound, true);
  assert.equal(noLandmarks.chapters.length, 1);
  assert.equal(noLandmarks.chapters[0].title, 'Short Story Book');
}

function testBulkMergeSelectedSections(): void {
  const sections: ParsedReadingSectionDraft[] = [
    {
      tempId: 'a',
      category: 'pre_reading',
      title: 'Intro',
      sort_order: 1,
      is_unlocked: true,
      content_markdown: 'Intro line with four words',
      word_count: 5,
      activities: [],
    },
    {
      tempId: 'b',
      category: 'chapter_check',
      title: 'Chapter 1',
      sort_order: 2,
      is_unlocked: true,
      content_markdown: 'First part of the story.',
      word_count: 5,
      activities: [],
    },
    {
      tempId: 'c',
      category: 'chapter_check',
      title: 'Subheading Split',
      sort_order: 3,
      is_unlocked: true,
      content_markdown: 'Second part accidentally split.',
      word_count: 4,
      activities: [],
    },
  ];

  const merged = mergeSelectedReadingSections(sections, new Set(['b', 'c']));
  assert.equal(merged.length, 2);
  assert.equal(merged[0].tempId, 'a');
  assert.equal(merged[0].sort_order, 1);
  assert.equal(merged[1].tempId, 'b');
  assert.equal(merged[1].sort_order, 2);
  assert.equal(
    merged[1].content_markdown,
    'First part of the story.\n\nSecond part accidentally split.'
  );
  assert.equal(
    merged[1].word_count,
    countMarkdownWords('First part of the story.\n\nSecond part accidentally split.')
  );
}

testBookStructurePreventsOverFragmentation();
testFallbackModesCustomKeywordsAndShortMerge();
testBulkMergeSelectedSections();
console.log('✅ All MinerU Smart Chapter Split & Bulk Preview tests passed!');
