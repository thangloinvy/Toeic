import assert from 'node:assert/strict';
import {
  computeSubmissionGradingSummary,
  parseBulkVideoAnswerKeysDetailed,
} from '../videoWorksheetGrading';
import { buildWorksheetAuthorLayout } from '../videoWorksheetInlineAnswers';
import {
  buildVideoStudentPreviewModel,
  buildVideoWorksheetStudioModel,
  formatVideoTimestamp,
  parseVideoTimestamp,
} from '../videoWorksheetStudioModel';

console.log('Running videoWorksheetStudioModel.test.ts...');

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
  `![Picture 1](${tinyPng})`,
  '[[answer:4:image]]',
  `![Picture 2](${tinyPng})`,
  '[[answer:5:image]]',
  `![Picture 3](${tinyPng})`,
  '[[answer:6:image]]',
  `![Picture 4](${tinyPng})`,
  '[[answer:7:image]]',
  `![Picture 5](${tinyPng})`,
  '[[answer:8:image]]',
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

const keyRaw = [
  '# 1 BEFORE YOU WATCH',
  'a-b',
  'Answers will vary.',
  'c 1 give 2 do 3 go on 4 go through 5 fight against 6 raise',
  '',
  '# 2 WHILE YOU WATCH',
  'a Possible answers:',
  '1 Women are doing the Walk and Run in Chicago.',
  'b 1 To raise money for cancer.',
  '2 She is a cancer survivor.',
  '3 He knew someone who had cancer.',
  '4 He is a cancer survivor.',
  '5 To help cancer patients.',
  'c 1 2005 2 millions of dollars 3 local charity',
  '4 kinds of weather 5 injured 6 North Pole',
  '7 South Pole 8 chemotherapy',
  'd 1 10 2 1/one 3 40,000 4 365 5 Two hundred/200',
  '',
  '# 3 AFTER YOU WATCH',
  'Answers will vary.',
].join('\n');

const authored = buildWorksheetAuthorLayout(moneyMd);
assert.equal(authored.kind, 'inline');
if (authored.kind !== 'inline') throw new Error('expected inline layout');

const parsedKeys = parseBulkVideoAnswerKeysDetailed(keyRaw, authored.questions.length, {
  instructions: moneyMd,
  layout: authored.layout,
});

const quynhAnswers = [
  'Red Cross', 'Donations', 'Helping in storms and bloods',
  'Running', 'Marathon', 'Hiking', 'Walking', 'I think people are making blankets together to helps others.',
  'give your time', 'do a physical challenge', 'go on a journey', 'go through chemotherapy', 'fight against cancer', 'raise money',
  'Yes, most of my answers were correct',
  'to raise money to fight cancer', 'survived cancer', 'both his parents had cancer', 'survive cancer and his mother and a close friend died of cancer', 'to help cancer patients',
  '2005', 'millions of dollars', 'local charity that fights the disease', 'weather', 'injured', 'North Pole', 'South Pole', 'chemotherapy',
  '10', '1', '40,000', '365', '200',
  'Blue Fin Care', 'Help flood victims', 'Charity runs and concerts', 'We aim to raise 50 millions to cover rescue supplies and basic medical kits.',
  '',
];

const summary = computeSubmissionGradingSummary({
  questionCount: authored.questions.length,
  answers: quynhAnswers,
  hiddenIndexes: [37], // Q38 hidden
  questions: authored.questions,
  answerKeys: parsedKeys.entries,
  savedGrades: {
    '36': {
      status: 'partial',
      source: 'teacher',
      corrected_answer: 'We aim to raise 50 million VND to cover the cost of rescue supplies and basic medical kits.',
      note: 'Sau một con số cụ thể, million không thêm s.',
      video_timestamp: 84,
    },
  },
});

const model = buildVideoWorksheetStudioModel({
  instructions: moneyMd,
  layout: authored.layout,
  questions: authored.questions,
  summary,
  hiddenIndexes: [37],
});

assert.equal(model.hasStructuredLayout, true);
assert.equal(model.sections.length, 3);
assert.ok(model.sections[0].title.includes('BEFORE YOU WATCH'));
assert.ok(model.sections[1].title.includes('WHILE YOU WATCH'));
assert.ok(model.sections[2].title.includes('AFTER YOU WATCH'));
assert.deepEqual(model.hiddenIndexes, [37]);
assert.equal(model.imageSlotIndexes.size, 5);

const allBlocks = model.sections.flatMap((s) => s.subSections.flatMap((sub) => sub.blocks));
const imageBlocks = allBlocks.filter((b) => b.mode === 'image_prediction');
const vocabBlocks = allBlocks.filter((b) => b.mode === 'vocab_table');
const tableBlocks = allBlocks.filter((b) => b.mode === 'listening_table');
const creativeBlocks = allBlocks.filter((b) => b.mode === 'creative_paper');

assert.equal(imageBlocks.length, 1);
assert.equal(imageBlocks[0].imageItems?.length, 5);
assert.equal(vocabBlocks.length, 2); // 1c (Q9-14) and 2d (Q29-33)
assert.equal(vocabBlocks[0].vocabItems?.length, 6);
assert.equal(vocabBlocks[1].vocabItems?.length, 5);
assert.equal(tableBlocks.length, 1);
assert.equal(tableBlocks[0].table?.rows.length, 5);
assert.equal(tableBlocks[0].table?.slotIndexes.length, 13);
assert.ok(creativeBlocks.length >= 3); // 1a, 2a, 3a

// Timestamp helpers
assert.equal(formatVideoTimestamp(84), '01:24');
assert.equal(formatVideoTimestamp(3665), '1:01:05');
assert.equal(parseVideoTimestamp('01:24'), 84);
assert.equal(parseVideoTimestamp('1:01:05'), 3665);
assert.equal(parseVideoTimestamp('bad'), null);

// Student preview model
const preview = buildVideoStudentPreviewModel({
  studentName: 'Quỳnh',
  worksheetTitle: 'Money',
  questions: authored.questions,
  answers: quynhAnswers,
  summary,
  overallFeedback: 'Quỳnh làm bài rất cố gắng!',
  willConfirm: true,
});
assert.equal(preview.visibleCount, 37);
assert.equal(preview.hiddenCount, 1);
assert.equal(preview.itemsWithCorrectionOrNote.length, 1);
assert.equal(preview.itemsWithCorrectionOrNote[0].videoTimestamp, 84);
assert.ok(preview.itemsWithCorrectionOrNote[0].correctedAnswer?.includes('50 million VND'));

console.log('ALL videoWorksheetStudioModel TESTS PASSED!');
