import assert from 'node:assert/strict';
import type { ParsedReadingSectionDraft } from '../readingBulkParser';
import type { MinerUImageAsset } from '../readingMinerUImporter';
import {
  annotateZipImagesAndDetectCover,
  applyAiStructureClassifications,
  applyAnswerKeyMarkdownToDraftSections,
  classifySectionPedagogicalIntent,
  detectSectionHasExercises,
  extractReferencedChapterNumbers,
  extractTrailingAnswerKeyFromMarkdown,
  isBookBackLoadedActivities,
  organizeReadingBookSectionsSmart,
  overrideSectionIntent,
  stripInlineExercisesFromStoryMarkdown,
} from '../readingZipSmartOrganizer';
import {
  convertReadingActivityType,
  extractMultipleChoiceQuestions,
  mergeBulkTypedActivityContent,
  parseBulkShortAnswerQuestions,
  parseBulkTypedActivityContent,
  parseReadingBulkInput,
} from '../readingBulkParser';
import { parseMinerUMarkdownToChapters } from '../readingMinerUImporter';
import {
  evaluateReadingActivity,
  normalizeClozePassageTokens,
  splitSentenceByBlanks,
} from '../readingEngine';
import {
  parseReadingBulkAnswerKey,
  remapParsedAnswerKeyForActivity,
} from '../readingBulkAnswerKeyParser';
import type { MultipleChoicePayload } from '../../types/reading';
import { sanitizeAiClassifyReadingStructureResponse } from '../aiCoachHelpers';
import {
  extractQuestionLabelsFromActivities,
  getEvidenceColorClasses,
  splitTextWithLabeledMarks,
} from '../evidenceHighlightHelper';

const makeSec = (
  id: string,
  title: string,
  partial: Partial<ParsedReadingSectionDraft> = {}
): ParsedReadingSectionDraft => ({
  tempId: id,
  category: 'chapter_check',
  title,
  sort_order: 1,
  is_unlocked: true,
  content_markdown:
    'Robin walked through the green forest of Sherwood until evening fell over Nottingham and the villagers gathered safely together with their families around the fire.',
  word_count: 25,
  activities: [],
  ...partial,
});

// 1. Intent & hasExercises classification
assert.equal(
  classifySectionPedagogicalIntent(
    makeSec('m1', 'Thông tin đầu sách', { sectionRole: 'front_matter' })
  ),
  'metadata_skip'
);
assert.equal(
  classifySectionPedagogicalIntent(
    makeSec('m2', 'Copyright & Credits')
  ),
  'metadata_skip'
);
assert.equal(
  classifySectionPedagogicalIntent(
    makeSec('r1', 'People in the story', { sectionRole: 'intro' })
  ),
  'read_only_reference'
);
assert.equal(
  classifySectionPedagogicalIntent(
    makeSec('r2', 'Glossary', {
      sectionRole: 'vocabulary',
      content_markdown: 'outlaw: criminal\ntax: money paid to king',
    })
  ),
  'read_only_reference'
);
assert.equal(
  detectSectionHasExercises(
    makeSec('r1', 'People in the story', { sectionRole: 'intro' }),
    'read_only_reference'
  ),
  false
);
assert.equal(
  classifySectionPedagogicalIntent(makeSec('s1', 'Chapter 1')),
  'story_chapter'
);
assert.equal(
  classifySectionPedagogicalIntent(makeSec('e1', 'Before Reading')),
  'exercise_block'
);

assert.deepEqual(extractReferencedChapterNumbers('Chapters 2 & 3 Check'), [2, 3]);
assert.deepEqual(extractReferencedChapterNumbers('While Reading: Chapters 1-3'), [1, 2, 3]);

// 2. Back-of-book auto-reordering & 1-1 chapter pairing (Oxford/Penguin layout)
const backOfBookSections: ParsedReadingSectionDraft[] = [
  makeSec('fm', 'Thông tin đầu sách', { sectionRole: 'front_matter', content_markdown: 'Oxford University Press ![cover](images/cover.jpg)' }),
  makeSec('intro', 'People in the story', { sectionRole: 'intro', content_markdown: 'Characters ![cast](images/cast.png)' }),
  makeSec('ch1', 'Chapter 1', { sectionRole: 'story', content_markdown: 'Long story chapter 1 text ![ch1](images/ch1.jpg) ![miss](images/missing.png)' }),
  makeSec('ch2', 'Chapter 2', { sectionRole: 'story', content_markdown: 'Long story chapter 2 text here.' }),
  makeSec('ch3', 'Chapter 3', { sectionRole: 'story', content_markdown: 'Long story chapter 3 text here.' }),
  makeSec('bef', 'Before Reading', { sectionRole: 'activity', category: 'pre_reading', content_markdown: '1. Look at the picture and guess.' }),
  makeSec('chk1', 'Chapter 1 Check', {
    sectionRole: 'activity',
    content_markdown: 'Are the sentences true or false?\n1. Robin helped the poor.',
    activities: [
      {
        tempId: 'act-ch1-tf',
        sort_order: 1,
        title: 'Chapter 1 Check',
        instruction: 'True or false?',
        activity_type: 'true_false',
        grading_mode: 'auto',
        payload: { items: [{ id: '1', text: 'Robin helped the poor.' }] },
        answer_key: null,
        confidence: 0.9,
        warnings: ['Chưa có đáp án chuẩn'],
        rawBlock: '',
      },
    ],
  }),
  makeSec('chk23', 'Activities: Chapters 2 & 3', { sectionRole: 'activity', content_markdown: '1. Answer about Ch 2 and 3.' }),
  makeSec('aft', 'After Reading', { sectionRole: 'activity', category: 'discussion', content_markdown: 'Write a letter to Robin.' }),
  makeSec('glo', 'Glossary', { sectionRole: 'vocabulary', category: 'vocabulary', content_markdown: 'archery: shooting arrows' }),
];

const organized = organizeReadingBookSectionsSmart(backOfBookSections, {
  skipMetadata: true,
  autoReorderBackActivities: true,
  trimExercisesFromStory: true,
});

assert.equal(organized.summary.skippedMetadataCount, 1);
assert.equal(organized.summary.reorderedOrPairedCount, 3, 'Before Reading hoisted + Chapter 1 paired + Chapters 2&3 moved');

const titlesInOrder = organized.sections.map((s) => s.title);
assert.deepEqual(titlesInOrder, [
  'Thông tin đầu sách',
  'People in the story',
  'Before Reading',
  'Chapter 1',
  'Chapter 2',
  'Chapter 3',
  'Activities: Chapters 2 & 3',
  'After Reading',
  'Glossary',
]);
assert.equal(organized.sections[0].excludedFromImport, true);
assert.equal(organized.sections[3].activities.length, 1, 'Chapter 1 received Chapter 1 Check activity');
assert.equal(organized.sections[3].hasExercises, true);
assert.ok(organized.sections[3].reorderedNote?.includes('ghép'));
assert.ok(organized.sections[6].reorderedNote?.includes('Chapter 3'));

// 3. Inline exercise trimming from story chapter
const inlineMd = `Robin hid behind the great oak tree while the Sheriff rode past with twenty armed guards looking for outlaws in Nottingham. All the poor villagers knew that Robin Hood was a brave archer who only took gold from greedy lords to feed hungry families across the countryside.\n\n<small><span class="docvortex-page-footnote">1 outlaw criminal</span></small>\n\n## Chapter 1 Check\n\n1. Where did Robin hide?\n2. Who rode past the tree?`;
const trimmedRes = stripInlineExercisesFromStoryMarkdown(inlineMd);
assert.equal(trimmedRes.wasTrimmed, true);
assert.ok(trimmedRes.cleanedStoryMarkdown.includes('docvortex-page-footnote'));
assert.equal(trimmedRes.cleanedStoryMarkdown.includes('Where did Robin hide'), false);
assert.ok(trimmedRes.strippedExerciseMarkdown?.includes('Where did Robin hide'));

// 4. Trailing Answer Key extraction & matching into drafts
const fullMdWithKey = `${Array.from({ length: 12 }, (_, i) => `Paragraph ${i + 1} of the story goes here with enough lines.`).join('\n')}\n\n## Answer Key\n\n**Chapter 1 Check**\n1 true (Robin helped poor villagers in Nottingham.)\n2 false. (The Sheriff hated Robin Hood.)`;
const splitKey = extractTrailingAnswerKeyFromMarkdown(fullMdWithKey);
assert.ok(splitKey.answerKeyMarkdown?.includes('## Answer Key'));
assert.equal(splitKey.contentMarkdown.includes('## Answer Key'), false);

const keyApply = applyAnswerKeyMarkdownToDraftSections(
  organized.sections,
  splitKey.answerKeyMarkdown!
);
assert.equal(keyApply.appliedCount, 1);
const ch1Act = keyApply.sections[3].activities[0];
assert.deepEqual(ch1Act.answer_key, { '1': true, '2': false });
assert.equal(
  ch1Act.item_explanations?.['1'],
  'Robin helped poor villagers in Nottingham.'
);

// 5. Image context annotation, portrait cover suggestion, 1200px vs 900px, unused exclusion, missing ref report
const fakeImages: MinerUImageAsset[] = [
  {
    id: 'img-cover',
    rawPath: 'images/cover.jpg',
    normalizedPath: 'images/cover.jpg',
    fileName: 'cover.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 50000,
    width: 600,
    height: 900,
    blob: new Blob(['a']),
    excluded: false,
  },
  {
    id: 'img-cast',
    rawPath: 'images/cast.png',
    normalizedPath: 'images/cast.png',
    fileName: 'cast.png',
    mimeType: 'image/png',
    sizeBytes: 40000,
    width: 1000,
    height: 800,
    blob: new Blob(['b']),
    excluded: false,
  },
  {
    id: 'img-ch1',
    rawPath: 'images/ch1.jpg',
    normalizedPath: 'images/ch1.jpg',
    fileName: 'ch1.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 35000,
    width: 800,
    height: 500,
    blob: new Blob(['c']),
    excluded: false,
  },
  {
    id: 'img-unused',
    rawPath: 'images/unused_extra.png',
    normalizedPath: 'images/unused_extra.png',
    fileName: 'unused_extra.png',
    mimeType: 'image/png',
    sizeBytes: 12000,
    width: 300,
    height: 300,
    blob: new Blob(['d']),
    excluded: false,
  },
];

const imgAudit = annotateZipImagesAndDetectCover(organized.sections, fakeImages);
assert.equal(imgAudit.suggestedCoverImageId, 'img-cover');
assert.equal(imgAudit.images[0].isSuggestedCover, true);
assert.equal(imgAudit.images[0].isHighResTarget, true);
assert.equal(imgAudit.images[1].usedInSectionTitle, 'People in the story');
assert.equal(imgAudit.images[1].isHighResTarget, true, 'Character page keeps 1200px');
assert.equal(imgAudit.images[2].usedInSectionTitle, 'Chapter 1');
assert.equal(imgAudit.images[2].isHighResTarget, false, 'Regular story illustration compresses to 900px');
assert.equal(imgAudit.images[3].isUnusedInMarkdown, true);
assert.equal(imgAudit.images[3].excluded, true, 'Unused image auto-excluded');
assert.deepEqual(imgAudit.missingImageRefs, ['images/missing.png']);

// 6. Author & Publisher filtering + hard purge of bogus embedded activities
const bogusActivity = {
  tempId: 'bogus-1',
  sort_order: 1,
  title: 'Bogus Exercise',
  instruction: 'Answer',
  activity_type: 'short_answer' as const,
  grading_mode: 'manual' as const,
  payload: { questions: [{ id: '1', prompt: 'Bogus prompt' }] },
  answer_key: null,
  confidence: 0.5,
  warnings: ['Chưa có đáp án'],
  rawBlock: '',
};

const authorAndPubSections: ParsedReadingSectionDraft[] = [
  makeSec('auth', 'About the author', {
    sectionRole: 'intro',
    content_markdown: 'Christine Lindop was born in New Zealand and has written many books.',
    activities: [{ ...bogusActivity, tempId: 'bogus-auth' }],
  }),
  makeSec('pub-title', 'Oxford University Press', {
    content_markdown: 'Great Clarendon Street, Oxford OX2 6DP',
    activities: [{ ...bogusActivity, tempId: 'bogus-pub' }],
  }),
  makeSec('pub-content', 'Editorial Information', {
    content_markdown: 'ISBN 978-0-19-424721-4. All rights reserved. © 2010 Printed in China.',
    activities: [{ ...bogusActivity, tempId: 'bogus-isbn' }],
  }),
  makeSec('brief', 'Book brief', {
    sectionRole: 'intro',
    content_markdown: '1. England in 1190.\n2. King Richard is away.',
    activities: [{ ...bogusActivity, tempId: 'bogus-brief' }],
  }),
];

assert.equal(classifySectionPedagogicalIntent(authorAndPubSections[0]), 'metadata_skip');
assert.equal(classifySectionPedagogicalIntent(authorAndPubSections[1]), 'metadata_skip');
assert.equal(classifySectionPedagogicalIntent(authorAndPubSections[2]), 'metadata_skip');
assert.equal(classifySectionPedagogicalIntent(authorAndPubSections[3]), 'read_only_reference');

const sanitizedOrg = organizeReadingBookSectionsSmart(authorAndPubSections, {
  skipMetadata: true,
  autoReorderBackActivities: true,
  trimExercisesFromStory: true,
});
assert.equal(sanitizedOrg.summary.skippedMetadataCount, 3, 'Author + both Publisher sections skipped by default');
assert.equal(sanitizedOrg.summary.readOnlyCount, 1, 'Book brief kept as read-only reference');
sanitizedOrg.sections.forEach((sec) => {
  assert.equal(sec.activities.length, 0, `Bogus activities purged on "${sec.title}"`);
  assert.equal(sec.hasExercises, false, `hasExercises=false on "${sec.title}"`);
});

// 7. Manual intent override & AI structure classifier sanitization
const exWithAct = makeSec('ex-sec', 'Mystery Custom Section', {
  activities: [bogusActivity],
});
const manualOverridden = overrideSectionIntent([exWithAct], 'ex-sec', 'read_only_reference');
assert.equal(manualOverridden[0].sectionIntent, 'read_only_reference');
assert.equal(manualOverridden[0].activities.length, 0, 'Switching to read-only purges activities');
assert.equal(manualOverridden[0].hasExercises, false);
assert.equal(manualOverridden[0].excludedFromImport, false);

const aiSanitized = sanitizeAiClassifyReadingStructureResponse({
  items: [
    { tempId: 'ex-sec', intent: 'metadata_skip', reason: 'Thông tin nhà xuất bản' },
    { tempId: 'ex-sec', intent: 'invalid_role', reason: 'duplicate skipped' },
    { tempId: 'bad', intent: 'unknown_intent', reason: 'ignored' },
  ],
});
assert.equal(aiSanitized.items.length, 1);
const aiApplied = applyAiStructureClassifications([exWithAct], aiSanitized.items, {
  skipMetadata: true,
});
assert.equal(aiApplied.changedCount, 1);
assert.equal(aiApplied.sections[0].sectionIntent, 'metadata_skip');
assert.equal(aiApplied.sections[0].excludedFromImport, true);
assert.equal(aiApplied.sections[0].activities.length, 0);

// 8. Interleaved book preserves overall section order while pairing each chapter's exercises into split-screen
const interleavedSections: ParsedReadingSectionDraft[] = [
  makeSec('il-before', 'Think Ahead', { category: 'pre_reading', sort_order: 1 }),
  makeSec('il-ch1', 'Chapter 1', { category: 'chapter_check', sectionRole: 'story', sort_order: 2, hasExercises: false }),
  makeSec('il-act1', 'Activities Chapter 1', { category: 'chapter_check', sectionRole: 'activity', sort_order: 3 }),
  makeSec('il-ch2', 'Chapter 2', { category: 'chapter_check', sectionRole: 'story', sort_order: 4, hasExercises: false }),
  makeSec('il-act2', 'Activities', { category: 'chapter_check', sectionRole: 'activity', sort_order: 5 }),
  makeSec('il-glo', 'Glossary', { category: 'vocabulary', sectionRole: 'vocabulary', sort_order: 6, hasExercises: false }),
];
assert.equal(
  isBookBackLoadedActivities(interleavedSections),
  false,
  'Interleaved books must NOT be flagged as back-loaded'
);
const interleavedOrg = organizeReadingBookSectionsSmart(interleavedSections, {
  skipMetadata: true,
  autoReorderBackActivities: true,
  trimExercisesFromStory: true,
});
assert.equal(interleavedOrg.summary.isBackLoadedBook, false);
assert.equal(interleavedOrg.summary.reorderedOrPairedCount, 2);
assert.deepEqual(
  interleavedOrg.sections.map((s) => s.title),
  ['Think Ahead', 'Chapter 1', 'Chapter 2', 'Glossary'],
  'Interleaved book pairs chapter exercises into story chapters without shuffling section order'
);
assert.equal(interleavedOrg.sections[1].hasExercises, true, 'Chapter 1 must have paired split-screen exercises');
assert.equal(interleavedOrg.sections[2].hasExercises, true, 'Chapter 2 must have paired adjacent Activities');

assert.equal(
  classifySectionPedagogicalIntent(makeSec('rh-chars', 'The Characters', { category: 'pre_reading' })),
  'read_only_reference'
);
assert.equal(
  classifySectionPedagogicalIntent(makeSec('rh-intro', 'Introduction', { category: 'pre_reading' })),
  'read_only_reference'
);

// 9. Native multiple_choice parsing (multiline, checkbox MinerU, inline horizontal, answer keys, Robin Hood Chapter 1 Split-Screen)
const checkboxMcqMd = `Choose the best answer A, B, or C.
1. Why did Robin hide in Sherwood Forest?
□ A He wanted to become a merchant.
□ B He had to flee from the Sheriff of Nottingham.
□ C He worked for King Henry.
Answer: B
2. Who was King Henry's son?
A King John   B Little John   C Friar Tuck
3. What did Robin's men steal from rich travellers?
A. Gold and silver
B. Old wooden bows
C. Heavy taxes`;
const parsedMcq = extractMultipleChoiceQuestions(checkboxMcqMd.split('\n'));
assert.ok(parsedMcq, 'extractMultipleChoiceQuestions must detect checkbox & inline A/B/C MCQs');
assert.equal(parsedMcq.items.length, 3);
assert.equal(parsedMcq.items[0].options.length, 3);
assert.equal(parsedMcq.items[0].options[1].id, 'b');
assert.equal(parsedMcq.items[1].options.map((o) => o.id).join(','), 'a,b,c');
assert.equal((parsedMcq.answerKey as Record<string, string>)['1'], 'b');

const bulkMcqBook = parseReadingBulkInput(
  `# COMPREHENSION CHECK
Choose the correct answer A, B, C or D.
1. Where did Robin Hood live?
A. In London
B. In Sherwood Forest
C. In Lincoln Castle
D. In York
2. How did Robin help the poor?
A. He invented taxes
B. He sold horses
C. He stole from the rich to give to the poor
D. He built a stone castle`,
  { fallbackTitle: 'Comprehension Check', fallbackLevel: 'Intermediate' }
);
assert.equal(bulkMcqBook.sections[0].activities[0]?.activity_type, 'multiple_choice');
const convertedFromShort = convertReadingActivityType(
  {
    ...bulkMcqBook.sections[0].activities[0],
    rawBlock: '',
    activity_type: 'short_answer',
    payload: {
      questions: [
        {
          id: '1',
          prompt: 'Where did Robin Hood live? A. In London B. In Sherwood Forest C. In York',
        },
      ],
    },
  },
  'multiple_choice'
);
assert.equal(convertedFromShort.activity_type, 'multiple_choice');
assert.equal((convertedFromShort.payload as MultipleChoicePayload).items[0].options.length, 3);

// Robin Hood Chapter 1 + Comprehension check MinerU -> auto Split-Screen pairing
const robinCh1MinerU = `# CHAPTER ONE
How Robin Became an Outlaw

King Henry lived in Normandy for many years while the Sheriff ruled Nottingham harshly with heavy new taxes every single day. Many poor villagers had no bread left for their children, so they looked toward the green trees of Sherwood Forest for hope and protection against cruel soldiers. Robin Hood led his band of brave archers beneath the tall oaks and helped everyone who suffered under unjust laws across England.

# COMPREHENSION CHECK
Choose the correct letter A, B, or C.
1. Why did the Sheriff call Robin an outlaw?
A. Because Robin invented new taxes.
B. Because Robin helped poor people by robbing rich nobles.
C. Because Robin lived in Normandy.
2. What were Robin's men good at?
A. Sailing ships
B. Shooting with bows and arrows
C. Cooking meals`;
const mineruChapters = parseMinerUMarkdownToChapters(robinCh1MinerU, {
  splitMode: 'book_structure',
});
assert.ok(mineruChapters.chapters.length >= 2, 'MinerU must split CHAPTER ONE and COMPREHENSION CHECK');
const robinDrafts: ParsedReadingSectionDraft[] = mineruChapters.chapters.map((ch, idx) => ({
  tempId: `rh-${idx}`,
  category: ch.category,
  title: ch.title,
  sort_order: idx + 1,
  is_unlocked: true,
  content_markdown: ch.content_markdown,
  aiSourceMarkdown: ch.content_markdown,
  sectionRole: ch.sectionRole,
  hasExercises: true,
  excludedFromImport: false,
  activities: ch.activities || [],
}));
const organizedRobin = organizeReadingBookSectionsSmart(robinDrafts, {
  skipMetadata: true,
  autoReorderBackActivities: true,
  trimExercisesFromStory: true,
});
assert.equal(organizedRobin.sections.length, 1, 'Comprehension check must merge into Chapter One for Split-Screen');
assert.equal(organizedRobin.sections[0].title.toUpperCase().includes('CHAPTER ONE'), true);
assert.equal(
  organizedRobin.sections[0].activities.some((a) => a.activity_type === 'multiple_choice'),
  true,
  'Chapter One right column must contain interactive multiple_choice Comprehension check'
);

// Evaluate multiple_choice answers case-insensitively & remap answer key
const mcqAct = organizedRobin.sections[0].activities.find((a) => a.activity_type === 'multiple_choice')!;
const parsedKey = parseReadingBulkAnswerKey(`Comprehension check\n1 B\n2 B`);
const remappedKey = remapParsedAnswerKeyForActivity(
  parsedKey.blocks[0],
  {
    id: 'act-mcq-test',
    section_id: 'sec-1',
    sort_order: 1,
    title: mcqAct.title,
    instruction: mcqAct.instruction,
    activity_type: 'multiple_choice',
    grading_mode: 'auto',
    payload: mcqAct.payload,
    answer_key: {},
  },
  'auto'
);
const evalResult = evaluateReadingActivity(
  {
    id: 'act-mcq-test',
    section_id: 'sec-1',
    sort_order: 1,
    title: mcqAct.title,
    instruction: mcqAct.instruction,
    activity_type: 'multiple_choice',
    grading_mode: 'auto',
    payload: mcqAct.payload,
    answer_key: remappedKey.mappedAnswerKey,
  },
  { '1': 'b', '2': 'A' }
);
assert.equal(evalResult.score, 1);
assert.equal(evalResult.total, 2);

// 10. OCR dot-blank normalization for fill_word_bank (Robin Hood Chapter 1 garbled cloze recovery)
const garbledCloze =
  'The outlaws enjoyed a good ...&α.. by the fire. Robin Hood was a ........ man. The .... people helped. John was King Richard ....Lehen. The old man walked ...Uy. home. The peasants were ...after work. The sheriff started to ...... them.';
const normCloze = normalizeClozePassageTokens(garbledCloze);
assert.equal(normCloze.blankIds.length, 7);
assert.equal(normCloze.passage.includes('{{1}}'), true);
assert.equal(normCloze.passage.includes('{{7}}'), true);
assert.equal(splitSentenceByBlanks('Robin Hood was a ........ man.').length, 2);

const parsedDotCloze = parseReadingBulkInput(
  `# EXERCISE 3
Use the odd words to complete the sentences.
The outlaws enjoyed a good ........ by the fire. Robin Hood was a ...... man.`,
  { fallbackTitle: 'Exercise 3' }
);
const dotAct = parsedDotCloze.sections[0].activities[0];
assert.equal(dotAct.activity_type, 'fill_word_bank');
assert.equal(
  'blank_ids' in dotAct.payload ? dotAct.payload.blank_ids?.length : 0,
  2
);

// 11. Bulk MCQ paste formats: starred options (*B.), un-numbered consecutive stems & trailing Answers block
const unNumberedStarredMcq = `Where did Robin live?
A. In London
*B. In Sherwood Forest
C. In York

Who helped the poor villagers?
A. The Sheriff
B. Robin Hood
C. Prince John

Answers:
2 B`;
const parsedBulkStarred = extractMultipleChoiceQuestions(unNumberedStarredMcq.split('\n'));
assert.ok(parsedBulkStarred);
assert.equal(parsedBulkStarred.items.length, 2);
assert.equal(parsedBulkStarred.items[1].prompt, 'Who helped the poor villagers?');
assert.deepEqual(parsedBulkStarred.answerKey, { '1': 'b', '2': 'b' });

// 12. Question-labeled evidence highlight helpers (Đọc mở rộng + Bài đọc)
const qLabels = extractQuestionLabelsFromActivities([
  {
    id: 'act-mcq',
    section_id: 'sec-1',
    sort_order: 1,
    title: 'Comprehension Check',
    instruction: 'Choose A, B, or C.',
    activity_type: 'multiple_choice',
    grading_mode: 'auto',
    payload: mcqAct.payload,
    answer_key: {},
  },
]);
assert.deepEqual(qLabels, ['Câu 1', 'Câu 2']);
assert.notEqual(
  getEvidenceColorClasses('Câu 1').badgeClass,
  getEvidenceColorClasses('Câu 2').badgeClass
);
const splitEvidence = splitTextWithLabeledMarks(
  'Robin Hood lived in Sherwood Forest and helped the poor.',
  [
    { id: 'm1', quote: 'Sherwood Forest', questionLabel: 'Câu 1' },
    { id: 'm2', quote: 'helped the poor', questionLabel: 'Câu 2' },
  ]
);
assert.equal(splitEvidence.some((p) => p.mark?.questionLabel === 'Câu 1'), true);
assert.equal(splitEvidence.some((p) => p.mark?.questionLabel === 'Câu 2'), true);

// 13. Bulk short_answer / discussion questions parser
const bulkOpenMd = `# Discussion
1. When did the Normans conquer England?
2. Why did the peasants dislike the Sheriff? | He was cruel and invented heavy taxes.
- Would you like to live in Sherwood Forest? Why or why not?

Possible answers:
1. After the Battle of Hastings in 1066.`;
const parsedShortList = parseBulkShortAnswerQuestions(bulkOpenMd);
assert.equal(parsedShortList.length, 3);
assert.equal(parsedShortList[0].id, 'q1');
assert.equal(parsedShortList[0].sample_answer, 'After the Battle of Hastings in 1066.');
assert.equal(parsedShortList[1].prompt, 'Why did the peasants dislike the Sheriff?');
assert.equal(parsedShortList[1].sample_answer, 'He was cruel and invented heavy taxes.');
assert.equal(
  parsedShortList[2].prompt,
  'Would you like to live in Sherwood Forest? Why or why not?'
);

// 14. Unified bulk Markdown/Text parser across True/False, Multi-Select, Matching, Ordering, Inline Choice & Fill Word Bank
const tfBulk = parseBulkTypedActivityContent(
  'true_false',
  `1. Robin lived in Sherwood Forest. (T)
2. King John helped the poor. [F]
3. Richard was the rightful king.
Answers:
3 True`
);
assert.ok(tfBulk);
assert.equal(tfBulk.itemCount, 3);
assert.deepEqual(tfBulk.answerKey, { '1': true, '2': false, '3': true });

const tfAppended = mergeBulkTypedActivityContent({
  activityType: 'true_false',
  currentPayload: tfBulk.payload,
  currentAnswerKey: tfBulk.answerKey,
  parsed: parseBulkTypedActivityContent('true_false', '1. Little John fought Robin. (T)')!,
  mode: 'append',
});
assert.deepEqual(tfAppended.answerKey, { '1': true, '2': false, '3': true, '4': true });

const msBulk = parseBulkTypedActivityContent(
  'multi_select',
  `1. Robin shared gold with villagers. [x]
2. The Sheriff lived peacefully with outlaws.
3. Little John carried a wooden staff. [✓]`
);
assert.ok(msBulk);
assert.deepEqual(msBulk.answerKey, ['1', '3']);

const matchBulk = parseBulkTypedActivityContent(
  'matching',
  `1. outlaw | criminal
2. earl | nobleman
3. cave | a hole in a hill`
);
assert.ok(matchBulk);
assert.equal(matchBulk.itemCount, 3);
assert.deepEqual(matchBulk.answerKey, { '1': 'a', '2': 'b', '3': 'c' });

const orderBulk = parseBulkTypedActivityContent(
  'ordering',
  `a. Robin meets Little John.
b. King Richard leaves England.
c. Robin hides in Sherwood.
Order: b, c, a`
);
assert.ok(orderBulk);
assert.deepEqual(orderBulk.answerKey, ['b', 'c', 'a']);

const inlineBulk = parseBulkTypedActivityContent(
  'inline_choice',
  `1. Robin lived in Sherwood / Nottingham Forest. | Sherwood
2. The Sheriff {{hated|loved}} Robin Hood. | hated`
);
assert.ok(inlineBulk);
assert.deepEqual(inlineBulk.answerKey, { '1': 'Sherwood', '2': 'hated' });

const fillBulk = parseBulkTypedActivityContent(
  'fill_word_bank',
  `archer, taxes
1. Robin Hood was a skilled _________.
2. King Henry invented new _________.
Answers:
1. archer
2. taxes`
);
assert.ok(fillBulk);
assert.equal(fillBulk.itemCount, 2);
assert.deepEqual(fillBulk.answerKey, { '1': 'archer', '2': 'taxes' });

// ----------------------------------------------------------------------------
// 15. Worked Example Sentence ("Câu 0" / Example:) across fill_word_bank & others
// ----------------------------------------------------------------------------
const ch2RobinFill = parseBulkTypedActivityContent(
  'fill_word_bank',
  `outlaw, archer, taxes, forest
0. Robin Hood was an *outlaw* in Nottingham.
1. He was a skilled _________. | archer
2. King Henry invented heavy new _________. | taxes
3. His men hid in Sherwood _________. | forest`
);
assert.ok(ch2RobinFill);
assert.equal(ch2RobinFill.itemCount, 3, 'Câu 0 MUST NOT count as gradable question #1');
assert.equal(
  (ch2RobinFill.payload as { example_text?: string }).example_text,
  'Robin Hood was an *outlaw* in Nottingham.'
);
assert.deepEqual(
  (ch2RobinFill.payload as { items?: Array<{ id: string; text: string }> }).items?.map((i) => i.id),
  ['1', '2', '3']
);
assert.deepEqual(ch2RobinFill.answerKey, { '1': 'archer', '2': 'taxes', '3': 'forest' });

// Rule 8 book-level parser with Câu 0 having blanks + pipe answer & cloze passage
const ch2Book = parseReadingBulkInput(
  `# Robin Hood
## CHAPTER 2 Comprehension Check
Complete the sentences with the words below: outlaw, deer, arrow.
0. Robin Hood was called an ______. | outlaw
1. A young man was about to shoot a ______.
2. He held a bow and ______.`
);
const ch2Act = ch2Book.sections[0]?.activities[0];
assert.ok(ch2Act && ch2Act.activity_type === 'fill_word_bank');
assert.equal(
  (ch2Act.payload as { example_text?: string }).example_text,
  'Robin Hood was called an *outlaw*.'
);
assert.deepEqual(
  (ch2Act.payload as { items?: Array<{ id: string }> }).items?.map((i) => i.id),
  ['1', '2']
);

// True/False with Sentence 0 & append preservation
const tfZero = parseBulkTypedActivityContent(
  'true_false',
  `0. Robin Hood lived in Sherwood Forest. (T)
1. Prince John helped the poor. (F)
2. Little John carried a big staff. (T)`
);
assert.ok(tfZero);
assert.equal(tfZero.itemCount, 2);
assert.equal(
  (tfZero.payload as { example_text?: string }).example_text,
  'Robin Hood lived in Sherwood Forest. (*True*)'
);
assert.deepEqual(tfZero.answerKey, { '1': false, '2': true });

const tfZeroAppended = mergeBulkTypedActivityContent({
  activityType: 'true_false',
  currentPayload: tfZero.payload,
  currentAnswerKey: tfZero.answerKey,
  parsed: parseBulkTypedActivityContent('true_false', '1. King Richard returned safely. (T)')!,
  mode: 'append',
});
assert.equal(
  tfZeroAppended.payload.example_text,
  'Robin Hood lived in Sherwood Forest. (*True*)'
);
assert.deepEqual(tfZeroAppended.answerKey, { '1': false, '2': true, '3': true });

// Matching with 0. example line
const matchZero = parseBulkTypedActivityContent(
  'matching',
  `0. outlaw | criminal
1. earl | nobleman
2. cave | hole in a hill`
);
assert.ok(matchZero);
assert.equal(matchZero.itemCount, 2);
assert.equal(matchZero.payload.example_text, 'outlaw → *criminal*');
assert.deepEqual(matchZero.answerKey, { '1': 'a', '2': 'b' });

console.log('✓ readingZipSmartOrganizer.test.ts: All smart ZIP intent, author/publisher suppression, AI structure, cover & Câu 0 example tests passed!');
