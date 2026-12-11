import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { ParsedReadingSectionDraft } from '../readingBulkParser';
import {
  countMarkdownWords,
  mergeSelectedReadingSections,
  parseMinerUMarkdownToChapters,
} from '../readingMinerUImporter';
import { organizeReadingBookSectionsSmart } from '../readingZipSmartOrganizer';

function testTwoPassParserAgainstNoisyMinerUBook(): void {
  const noisyMinerUMd = `# ROBINHOOD

Teen Readers

ILLUSTRATED BY PAOLA CHARTROUX

## Robin HoodBook brief

This is the story of the legendary hero Robin Hood, and one of the best-known tales of English folklore set in Sherwood Forest.

## In this reader:

## Glossary

Explanation of difficult words.

## Contents

- 6 Main Characters
- 8 Before you read
- 10 Chapter 1 Robin Hood and Will Scarlett

## Before you read

## Vocabulary

## 2a Match the words that mean the same.

1 harm / hurt

## Chapter 1

## Robin Hood and Will Scarlett

It was a warm sunny day in Sherwood Forest. Robin Hood was enjoying the peace and quiet.

## Chapter 1

show his head of curly red hair among the green leaves of the forest trees.

## Reading B1 Preliminary

## 1 Complete the text about Chapter 1 with one word in each space.

Robin has lived in Sherwood Forest with his Merry Men for years.

## Writing

## 2 Complete the sentences with the verbs.

be have sit

# Robin Hood - Legend or Reality?

## Life in medieval England

The early ballads describe everyday life in medieval England for ordinary villagers, farmers, merchants, and outlaws living near royal forests. Historians still debate whether one single outlaw named Robin Hood existed in Yorkshire or Nottinghamshire, or whether several real rebels inspired the famous stories sung across taverns and markets for hundreds of years in British history, literature, cinema, and folk traditions around the world.

## Glossary

outlaw: a person who has broken the law
sheriff: a county officer in England

## Teen Readers

Stage 1 Maureen Simpson In Search of a Missing Friend and Charles Dickens Oliver Twist and Mark Twain

## Stage 2

Elizabeth Ferretti Dear Diary and Robert Louis Stevenson Treasure Island and William Shakespeare The Tempest
`;

  const parsed = parseMinerUMarkdownToChapters(noisyMinerUMd);
  assert.equal(parsed.bookTitle, 'ROBINHOOD');
  assert.equal(parsed.noStandardLandmarksFound, false);

  const titles = parsed.chapters.map((c) => c.title);

  // 1. ZERO tiny cover/icon-legend splits & ZERO fake Glossary from In this reader
  assert.equal(
    parsed.chapters.some((c) => c.word_count > 0 && c.word_count < 15 && c.sectionRole === 'front_matter'),
    false,
    'Must NOT emit 5-15w cover/illustrator junk items'
  );
  const frontMatter = parsed.chapters.find((c) => c.sectionRole === 'front_matter');
  assert.ok(frontMatter, 'Substantial front-matter legend + contents must consolidate into 1 item');
  assert.equal(frontMatter.title, 'Thông tin đầu sách');
  assert.equal(frontMatter.category, 'pre_reading');

  // 2. Book brief cleaned & deduplicated
  const brief = parsed.chapters.find((c) => c.title.includes('Book brief'));
  assert.ok(brief);
  assert.equal(brief.sectionRole, 'intro');
  assert.equal(brief.category, 'pre_reading');
  assert.equal(
    brief.content_markdown.startsWith('This is the story'),
    true,
    'Duplicated heading line ## Robin HoodBook brief must be stripped'
  );

  // 3. Before you read keeps inline Vocabulary & 2a sub-rubrics inside
  const beforeRead = parsed.chapters.find((c) => c.title === 'Before you read');
  assert.ok(beforeRead);
  assert.equal(beforeRead.sectionRole, 'activity');
  assert.equal(beforeRead.category, 'pre_reading');
  assert.equal(beforeRead.content_markdown.includes('### Vocabulary'), true);

  // 4. Two-line Chapter 1 + Running Header merged into ONE Chapter 1 section
  const ch1 = parsed.chapters.find((c) => c.title.startsWith('Chapter 1'));
  assert.ok(ch1);
  assert.equal(ch1.title, 'Chapter 1: Robin Hood and Will Scarlett');
  assert.equal(ch1.sectionRole, 'story');
  assert.equal(
    ch1.content_markdown.includes('show his head of curly red hair'),
    true,
    'Running page header ## Chapter 1 must NOT split narrative prose'
  );
  assert.equal(
    titles.filter((t) => /^Chapter 1\b/i.test(t)).length,
    1,
    'Running header must not create a second Chapter 1 section'
  );

  // 5. Implicit Activities transition after Chapter 1 keeps Writing & Ex 2 inside
  const act1 = parsed.chapters.find((c) => c.title === 'Activities — Chapter 1');
  assert.ok(act1, 'Should infer Activities — Chapter 1 from Reading B1 + Ex 1');
  assert.equal(act1.sectionRole, 'activity');
  assert.equal(act1.content_markdown.includes('### Writing'), true);

  // 6. H1 Dossier ending in '?' stays a Dossier with ## Life in medieval England inside
  const dossier = parsed.chapters.find((c) => c.title === 'Robin Hood - Legend or Reality?');
  assert.ok(dossier);
  assert.equal(dossier.sectionRole, 'dossier');
  assert.equal(dossier.category, 'discussion');
  assert.equal(dossier.content_markdown.includes('### Life in medieval England'), true);

  // 7. Real back-of-book Glossary with definitions -> vocabulary; Catalogue -> back_matter
  const realGlossary = parsed.chapters.find((c) => c.title === 'Glossary');
  assert.ok(realGlossary);
  assert.equal(realGlossary.category, 'vocabulary');
  assert.equal(realGlossary.sectionRole, 'vocabulary');

  const catalogue = parsed.chapters.find((c) => c.sectionRole === 'back_matter');
  assert.ok(catalogue, 'Stage 1/2/3 publisher catalogue must group into 1 back_matter item');
  assert.equal(catalogue.category, 'pre_reading');
}

function testSuppressTinyCoverStubAndFallbackModes(): void {
  // Small <15w cover snippet before Chapter 1 must be suppressed cleanly (zero 5-15w junk)
  const tinyCoverDoc = `# Robin Hood

Penguin Readers

Copyright 2008

## CHAPTER 1 The Outlaw

Robin of Locksley lived happily in Sherwood Forest with his loyal friends and helped poor families every day.
`;
  const cleanParsed = parseMinerUMarkdownToChapters(tinyCoverDoc);
  assert.equal(cleanParsed.chapters.length, 1);
  assert.equal(cleanParsed.chapters[0].title, 'CHAPTER 1 The Outlaw');

  // Fallback markdown_h1_h2 with custom keywords + auto-merge <50w non-landmark snippets
  const genericBookMd = `# My Essay Collection

## Scene One Arrival

Word one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five twenty-six twenty-seven twenty-eight twenty-nine thirty thirty-one thirty-two thirty-three thirty-four thirty-five thirty-six thirty-seven thirty-eight thirty-nine forty forty-one forty-two forty-three forty-four forty-five forty-six forty-seven forty-eight forty-nine fifty.

## Quick Caption

Short 5 words only here.

## Scene Two Departure

Another full section here with plenty of words so we can verify custom keywords cleanly split Scene One and Scene Two without keeping tiny orphan captions separate.
`;

  const customSplit = parseMinerUMarkdownToChapters(genericBookMd, {
    splitMode: 'markdown_h1_h2',
    customKeywords: ['Scene'],
    autoMergeShortSections: true,
    shortSectionWordThreshold: 50,
  });

  assert.equal(customSplit.bookTitle, 'My Essay Collection');
  assert.equal(
    customSplit.chapters.some((c) => c.title === 'Quick Caption'),
    false
  );
  assert.equal(
    customSplit.chapters.find((c) => c.title.includes('Scene One'))?.content_markdown.includes('Quick Caption'),
    true
  );

  // Real Downloads fixture check if present on developer machine
  const fixturePath = '/Users/nguyenthangloi/Downloads/robinhoodyoung.md';
  if (fs.existsSync(fixturePath)) {
    const rawFixture = fs.readFileSync(fixturePath, 'utf8');
    const fixtureParsed = parseMinerUMarkdownToChapters(rawFixture);
    assert.ok(
      fixtureParsed.chapters.length >= 10 && fixtureParsed.chapters.length <= 18,
      `Expected 10-18 sections for robinhoodyoung.md, got ${fixtureParsed.chapters.length}`
    );
    assert.equal(
      fixtureParsed.chapters.some((c) => c.word_count < 20),
      false,
      'Must have ZERO <20 word fragmented junk items'
    );
  }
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
  assert.equal(merged[1].content_markdown, 'First part of the story.\n\nSecond part accidentally split.');
  assert.equal(
    merged[1].word_count,
    countMarkdownWords('First part of the story.\n\nSecond part accidentally split.')
  );
}

function testRobinHoodFrontIntroPreservedAndZeroAutoActivities(): void {
  const robinCidebMd = `# Robin Hood

## SYSTEM REQUIREMENTS for CD-ROM
Some system requirements text for PC and Mac installation instructions and audio track guide.

## Contents
- 6 The Characters
- 8 Introduction
- 10 CHAPTER ONE

## The Characters
First row from left: Little John, Marian, Robin Hood, Friar Tuck. Second row: Sheriff of Nottingham, King John.

![The Characters](images/img_006.webp)

## Introduction

## What is a legend?
A legend is a very old and popular story that may be true and mix historical facts with popular fantasy across the centuries.

## Who was Robin Hood?
Everyone has heard of the outlaw Robin Hood who lived in Sherwood Forest near Nottingham in the late 12th century.

## Robin Hood Country
The adventures of Robin Hood and his outlaws took place in central England, in Sherwood Forest and Nottingham.

![Robin Hood Country](images/img_008.webp)

## LISTENING
You are going to take a tour of Robin Hood Country with a tour guide.

# Medieval Times in England
After the Battle of Hastings in 1066, the Normans conquered and controlled England under William I and the feudal system across shires and counties.

## BEFORE YOU READ
## 1 VOCABULARY
Match the words with their meaning.
1 outlaw
2 earl

# CHAPTER ONE: How Robin Became an Outlaw
Robin Hood looked around Sherwood Forest and asked many questions. Can the young archer match his skill with the Sheriff's men in a dangerous forest adventure with loyal outlaws?
`;

  const parsed = parseMinerUMarkdownToChapters(robinCidebMd);
  assert.equal(
    parsed.chapters.every((c) => c.activities.length === 0),
    true,
    'MinerU parser MUST NEVER auto-invent exercises by default (including sections containing words like "match" or "questions")'
  );
  assert.equal(
    parsed.chapters.some((c) => c.title === 'The Characters' && c.sectionRole === 'intro'),
    true,
    'The Characters must be preserved as a standalone intro section, NOT swallowed into front_matter'
  );

  const organized = organizeReadingBookSectionsSmart(
    parsed.chapters.map((c) => ({
      tempId: c.tempId,
      category: c.category,
      sectionRole: c.sectionRole,
      title: c.title,
      sort_order: c.sort_order,
      is_unlocked: true,
      content_markdown: c.content_markdown,
      originalContentMarkdown: c.content_markdown,
      word_count: c.word_count,
      activities: c.activities,
    })),
    {
      skipMetadata: true,
      autoReorderBackActivities: true,
      trimExercisesFromStory: true,
    }
  );

  const activeSections = organized.sections.filter((s) => !s.excludedFromImport);
  const activeTitles = activeSections.map((s) => s.title);
  assert.equal(activeTitles[0], 'The Characters', 'First visible section MUST be The Characters');
  assert.equal(activeTitles[1], 'Introduction', 'Second visible section MUST be Introduction');
  assert.ok(activeTitles.indexOf('Robin Hood Country') < activeTitles.indexOf('BEFORE YOU READ'));
  assert.ok(activeTitles.indexOf('Medieval Times in England') < activeTitles.indexOf('BEFORE YOU READ'));
  assert.equal(
    activeSections.every((s) => s.activities.length === 0),
    true,
    'Zero unrequested exercises after Smart Organize'
  );
}

testTwoPassParserAgainstNoisyMinerUBook();
testSuppressTinyCoverStubAndFallbackModes();
testBulkMergeSelectedSections();
testRobinHoodFrontIntroPreservedAndZeroAutoActivities();
console.log('✅ All Two-Pass MinerU Smart Split & Real Fixture tests passed!');
