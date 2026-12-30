import assert from 'node:assert/strict';
import {
  buildStudentVideoTemplateModel,
  extractChapterTimestamps,
  extractNumericBlankParts,
  formatStudentProviderLabel,
  parseInlineChoiceLine,
  resolveSelectedChoiceOption,
  toggleReasonSelection,
} from '../studentVideoWorksheetTemplate';
import { buildWorksheetAuthorLayout } from '../videoWorksheetInlineAnswers';

console.log('Running studentVideoWorksheetTemplate.test.ts...');

// 1. Friendly provider labels (never expose technical GitHub Release text to learners)
assert.equal(formatStudentProviderLabel('GitHub Release'), 'Video bài học');
assert.equal(formatStudentProviderLabel('YouTube'), 'YouTube');
assert.equal(formatStudentProviderLabel('Vimeo'), 'Vimeo');

// 2. Inline binary choice parsing (all 6 Money 1c items + mid-sentence choice)
const c1 = parseInlineChoiceLine('1. give / do your time', 8);
assert.ok(c1);
assert.deepEqual(c1.options, ['give', 'do']);
assert.equal(c1.suffix, 'your time');
assert.equal(c1.prefix, '');

const c2 = parseInlineChoiceLine('2. fight against / do a physical challenge', 9);
assert.ok(c2);
assert.deepEqual(c2.options, ['fight against', 'do']);
assert.equal(c2.suffix, 'a physical challenge');

const c3 = parseInlineChoiceLine('3. go on / raise a journey', 10);
assert.ok(c3);
assert.deepEqual(c3.options, ['go on', 'raise']);
assert.equal(c3.suffix, 'a journey');

const c4 = parseInlineChoiceLine('4. give / go through chemotherapy', 11);
assert.ok(c4);
assert.deepEqual(c4.options, ['give', 'go through']);
assert.equal(c4.suffix, 'chemotherapy');

const c5 = parseInlineChoiceLine('5. go through / fight against cancer', 12);
assert.ok(c5);
assert.deepEqual(c5.options, ['go through', 'fight against']);
assert.equal(c5.suffix, 'cancer');

const c6 = parseInlineChoiceLine('6. go on / raise money', 13);
assert.ok(c6);
assert.deepEqual(c6.options, ['go on', 'raise']);
assert.equal(c6.suffix, 'money');

assert.equal(parseInlineChoiceLine('What is an important health charity?', 0), null);
assert.equal(resolveSelectedChoiceOption('give your time', c1.options, c1.suffix), 'give');
assert.equal(resolveSelectedChoiceOption('go through', c4.options, c4.suffix), 'go through');
assert.equal(resolveSelectedChoiceOption('give', c1.options, c1.suffix), 'give');

// 3. Multi-select reason toggling
const bank = ['To help cancer patients.', 'He/She is a cancer survivor.'];
assert.equal(toggleReasonSelection('', bank[1], bank), bank[1]);
assert.equal(
  toggleReasonSelection(bank[1], bank[0], bank),
  'To help cancer patients.; He/She is a cancer survivor.'
);
assert.equal(
  toggleReasonSelection('To help cancer patients.; He/She is a cancer survivor.', bank[0], bank),
  bank[1]
);

// 4. Compact numeric blanks (units stay outside input box)
const nb = extractNumericBlankParts(
  '1. Cancer causes about ___ million deaths worldwide every year.',
  28,
  'complete sentences 1–5 with a number'
);
assert.ok(nb);
assert.equal(nb.before, 'Cancer causes about');
assert.equal(nb.after, 'million deaths worldwide every year.');
assert.equal(nb.isNumeric, true);

// 5. Chapter timestamps extraction
const chapters = extractChapterTimestamps(
  '00:00 Intro\n[01:24] - SEA Blue Chicago\n- 02:50 Des Lally'
);
assert.equal(chapters.length, 3);
assert.deepEqual(chapters[0], { label: 'Intro', seconds: 0 });
assert.deepEqual(chapters[1], { label: 'SEA Blue Chicago', seconds: 84 });
assert.deepEqual(chapters[2], { label: 'Des Lally', seconds: 170 });

// 6. Full 38-slot Money worksheet (Q38 hidden -> 37 visible)
const tinyPng =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

const moneyMd = [
  '### 1 BEFORE YOU WATCH',
  'a Work in pairs. Ask and answer the questions.',
  '1. What is an important health charity in your country? [[answer:1]]',
  '2. How do they raise money? [[answer:2]]',
  '3. What do they use the money for? [[answer:3]]',
  '',
  'b Look at the pictures. What activities do you think the people are doing, or preparing to do, to raise money for charity?',
  `![Picture 1](${tinyPng})`, '[[answer:4:image]]',
  `![Picture 2](${tinyPng})`, '[[answer:5:image]]',
  `![Picture 3](${tinyPng})`, '[[answer:6:image]]',
  `![Picture 4](${tinyPng})`, '[[answer:7:image]]',
  `![Picture 5](${tinyPng})`, '[[answer:8:image]]',
  '',
  'c Underline the correct words to complete the phrases.',
  '1. give / do your time [[answer:9]]',
  '2. fight against / do a physical challenge [[answer:10]]',
  '3. go on / raise a journey [[answer:11]]',
  '4. give / go through chemotherapy [[answer:12]]',
  '5. go through / fight against cancer [[answer:13]]',
  '6. go on / raise money [[answer:14]]',
  '',
  '### 2 WHILE YOU WATCH',
  'a Watch the video. Were your answers in 1b correct? [[answer:15]]',
  '',
  'b Watch again. Complete the ‘Reason’ column in the table.',
  'c Watch again and complete the ‘Extra information’ column in the table.',
  '',
  '| Person / Organisation | Reason | Extra information |',
  '| --- | --- | --- |',
  '| 1 SEA Blue Chicago | [[answer:16]] | began in ___ [[answer:21]]; raises ___ [[answer:22]] every year |',
  '| 2 Claire Williamson | [[answer:17]] | raised money for a ___ [[answer:23]] |',
  '| 3 Des Lally | [[answer:18]] | climbed a mountain in all ___ [[answer:24]] and when he was ___ [[answer:25]] |',
  '| 4 Rob Smith | [[answer:19]] | first walked to the ___ [[answer:26]] and then the ___ [[answer:27]] |',
  '| 5 Eli Lilly Company | [[answer:20]] | cancer patients use the blankets during ___ [[answer:28]] |',
  '',
  'd Watch again and complete sentences 1–5 with a number.',
  '1. Cancer causes about ___ [[answer:29]] million deaths worldwide every year.',
  '2. The cost internationally is more than ___ [[answer:30]] trillion dollars.',
  '3. Runners have completed over ___ [[answer:31]] kilometres.',
  '4. Des Lally climbed the same mountain ___ [[answer:32]] times.',
  '5. ___ [[answer:33]] workers from Eli Lilly helped make blankets.',
  '',
  '### 3 AFTER YOU WATCH',
  'a Work in small groups. Discuss the questions.',
  '1. What’s the name of the charity? [[answer:34]]',
  '2. Why do you want to raise money? [[answer:35]]',
  '3. How will you raise money? [[answer:36]]',
  '4. How much money do you want to raise? [[answer:37]]',
  '',
  'b Work in new groups. Are your ideas similar or different? [[answer:38]]',
].join('\n');

const authored = buildWorksheetAuthorLayout(moneyMd);
assert.equal(authored.kind, 'inline');
if (authored.kind !== 'inline') throw new Error('expected inline layout');

const model = buildStudentVideoTemplateModel({
  instructions: moneyMd,
  layout: authored.layout,
  questions: authored.questions,
  hiddenIndexes: [37],
});

assert.equal(model.isStructuredTemplate, true);
assert.equal(model.stages.length, 3);
assert.equal(model.stages[0].shortTitle, 'Trước khi xem');
assert.equal(model.stages[1].shortTitle, 'Trong khi xem');
assert.equal(model.stages[2].shortTitle, 'Sau khi xem');
assert.equal(model.stages[0].slotIndexes.length, 14);
assert.equal(model.stages[1].slotIndexes.length, 19);
assert.equal(model.stages[2].slotIndexes.length, 4);
assert.equal(model.orderedSlotIndexes.length, 37);
assert.equal(model.hasListeningSplit, true);
assert.deepEqual(model.listening2bSlotIndexes, [15, 16, 17, 18, 19]);
assert.deepEqual(model.listening2cSlotIndexes, [20, 21, 22, 23, 24, 25, 26, 27]);

// Q17 -> Claire Williamson in stage 2, pass 2b
const q17Meta = model.slotMeta.get(16);
assert.ok(q17Meta);
assert.equal(q17Meta.listeningPass, '2b');
assert.equal(q17Meta.entityName, 'Claire Williamson');
assert.equal(q17Meta.stageIndex, 1);

// Verify all 8 specialized block kinds appear
const allBlocks = model.stages.flatMap((s) => s.subSections.flatMap((sub) => sub.blocks));
const reasons = allBlocks.find(block => block.kind === 'listening_split_2b');
const details = allBlocks.find(block => block.kind === 'listening_split_2c');
assert.match(reasons?.listeningGuideEn ?? '', /choose one or more reasons/);
assert.match(reasons?.listening2bGuide ?? '', /chọn một hoặc nhiều lý do/);
assert.match(details?.listeningGuideEn ?? '', /8 missing details/);
assert.match(details?.listening2cGuide ?? '', /8 chi tiết/);
const kinds = new Set(allBlocks.map((b) => b.kind));
for (const expected of [
  'open_auto',
  'image_gallery',
  'underline_choice',
  'prediction_recall',
  'listening_split_2b',
  'listening_split_2c',
  'numeric_blank',
  'project_planner',
]) {
  assert.ok(kinds.has(expected as any), `Expected block kind ${expected}`);
}

const planner = allBlocks.find((b) => b.kind === 'project_planner');
assert.equal(planner?.projectTitle, 'My Charity Project');

// 7. Single-section legacy worksheet stays native Markdown (preserves CI smoke test)
const simpleMd = '# Plant a garden\n\n1. Which seeds are useful? [[answer]]\n\n| Group | Plan |\n| --- | --- |\n| Helpers | [[answer]] |\n\nWhat happened later? [[answer]]';
const simpleAuthored = buildWorksheetAuthorLayout(simpleMd);
assert.equal(simpleAuthored.kind, 'inline');
if (simpleAuthored.kind !== 'inline') throw new Error('expected simple inline layout');
const simpleModel = buildStudentVideoTemplateModel({
  instructions: simpleMd,
  layout: simpleAuthored.layout,
  questions: simpleAuthored.questions,
});
assert.equal(simpleModel.isStructuredTemplate, false);

console.log('ALL studentVideoWorksheetTemplate TESTS PASSED!');
