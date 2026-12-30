import assert from 'node:assert/strict';
import type { FillWordBankPayload, MatchingPayload, ReadingActivityRecord, TrueFalsePayload } from '../types/reading';
import { sentenceMatchingTemplate } from '../components/reading/sentenceMatchModel';
import { buildReadingContexts } from '../components/reading/readingContexts';
import { buildSentenceStories } from '../components/reading/sentenceStoryModel';
import { wordLimits } from '../components/reading/sentenceConnectorModel';
import { usesReadingTimeline } from '../components/reading/readingTimelineModel';
import { readingActivityForStudent } from './readingActivityVisibility';
import { commitMatchingPair } from './matchingBoardHelper';
import { parseReadingBulkInput } from './readingBulkParser';
import { applyAnswerKeyMarkdownToDraftSections } from './readingZipSmartOrganizer';
import { readingTemplateKeyKind } from './readingTemplateKey';

const parse = (raw: string) => parseReadingBulkInput('## Chapter 1 Check\n' + raw).sections[0].activities[0];
const statements = '1. Mia ran.\n2. Mia slept.';
for (const answer of ['Answers: 1. T, 2. F', 'Key: True, False', 'Đáp án:\n1 Đúng\n2 Sai']) {
  const activity = parse(statements + '\n' + answer);
  assert.equal(activity.activity_type, 'true_false');
  assert.deepEqual(activity.answer_key, { 1: true, 2: false });
  assert.equal((activity.payload as TrueFalsePayload).require_false_reason, undefined);
}
const note = parse(statements + '\nAnswers: 1. True, 2. False (See page 3.)');
assert.deepEqual(note.item_explanations, { 2: 'See page 3.' });
assert.equal((note.payload as TrueFalsePayload).require_false_reason, undefined);
const rewrite = statements + '\nAnswer key:\n1. True\n2. False -> Mia walked.';
assert.equal((parse(rewrite).payload as TrueFalsePayload).require_false_reason, true);
assert.equal((parse('[type: true_false]\n' + rewrite).payload as TrueFalsePayload).require_false_reason, false);
assert.equal(parse('[type: short_answer]\n' + statements + '\nKey: T, F').activity_type, 'short_answer');
for (const key of ['', '1. T', '1. True, 2. Paris', '2, 2', '3, 1']) {
  assert.equal(parse(statements + '\nKey: ' + key).activity_type, 'short_answer');
}
const sequence = parse(statements + '\nAnswers: 2, 1');
assert.equal(sequence.activity_type, 'ordering');
assert.deepEqual(sequence.answer_key, ['2', '1']);
assert.deepEqual(parse('1. [ ] A\n2. [ ] B\nKey: 1. F, 2. T').answer_key, ['2']);
assert.deepEqual(parse('1. Mia *ran / walked* home.\nAnswer: walked').answer_key, { 1: 'walked' });
assert.deepEqual(parse('1. Mia ___ home.\n2. We ___ away.\nAnswers:\n1. ran\n2. walked').answer_key,
  { 1: 'ran', 2: 'walked' });
const mcq = parse('1. Who?\na. Bob\nb. Mia\n2. Where?\na. Paris\nb. Rome\nKey: 1-b, 2-a');
assert.equal(mcq.activity_type, 'multiple_choice');
assert.deepEqual(mcq.answer_key, { 1: 'b', 2: 'a' });
const columns = parse('1. Mia ran ...\n2. We stayed ...\na. inside.\nb. home.\nKey: 1-b, 2-a');
assert.equal(columns.activity_type, 'matching');
assert.deepEqual(columns.answer_key, { 1: 'b', 2: 'a' });

const draft = parseReadingBulkInput('## Chapter 1 Check\n' + statements);
const withKey = (text: string) => applyAnswerKeyMarkdownToDraftSections(draft.sections, '**Chapter 1 Check**\n' + text);
const tf = withKey('1 true\n2 false').sections[0].activities[0];
assert.equal(tf.activity_type, 'true_false');
assert.deepEqual(tf.answer_key, { 1: true, 2: false });
assert.deepEqual(tf.payload, { items: [{ id: '1', text: 'Mia ran.' }, { id: '2', text: 'Mia slept.' }] });
assert.equal(withKey('1 true\n3 false').appliedCount, 0);
const revision = withKey('1 true\n2 false → Mia walked.').sections[0].activities[0];
assert.equal((revision.payload as TrueFalsePayload).require_false_reason, true);
assert.deepEqual(revision.item_explanations, { 2: 'Mia walked.' });
assert.equal(draft.sections[0].activities[0].activity_type, 'short_answer');
const explicit = parseReadingBulkInput('## Chapter 1 Check\n[type: short_answer]\n' + statements);
assert.equal(applyAnswerKeyMarkdownToDraftSections(explicit.sections, '**Chapter 1 Check**\n1 true\n2 false').appliedCount, 0);

const pairs: MatchingPayload = {
  left_items: [{ id: 'x', text: 'Mia ran' }, { id: 'y', text: 'We stayed' }],
  right_items: [{ id: 'a', text: '___ she was late.' }, { id: 'b', text: '___ it rained.' }],
};
const source: ReadingActivityRecord = {
  id: 'm', section_id: 'story', sort_order: 1, activity_type: 'matching', instruction: 'Match.',
  grading_mode: 'auto', payload: pairs, answer_key: { x: '(B)', y: 'a' },
};
const bank: FillWordBankPayload = { variant: 'sentence_list', reusable: false,
  word_bank: ['When', 'because'], items: pairs.right_items };
const fill: ReadingActivityRecord = { ...source, id: 'b', activity_type: 'fill_word_bank',
  instruction: 'Complete.', payload: bank, answer_key: { a: 'when | if', b: 'because' } };
const order: ReadingActivityRecord = { ...source, id: 'o', activity_type: 'ordering', instruction: 'Order.',
  payload: { items: pairs.left_items }, answer_key: ['y','x'] };
const mask = (a: ReadingActivityRecord) => readingActivityForStudent(a, {}, false, false);
const views = [source, fill, order].map(mask);
assert.ok(views.every(a => a.answer_key === null));
assert.deepEqual(views.map(a => a.template_key_kind), ['one_to_one','bank','permutation']);
for (const project of [mask, (a: ReadingActivityRecord) => a]) {
  const story = buildSentenceStories([source, fill, order].map(project), {}).get('m');
  assert.ok(story);
  assert.ok(story.rows.every(row => !row.ending && !row.word));
  assert.equal(story.order, undefined);
  const repeated = project({ ...source, instruction: 'Match the sentence halves.', answer_key: { x: 'b', y: 'b' } });
  assert.equal(sentenceMatchingTemplate(repeated, pairs), null);
  assert.deepEqual(commitMatchingPair({ x: 'b' }, 'y', 'b', pairs.left_items, pairs.right_items,
    readingTemplateKeyKind(repeated) === 'reusable'), { x: 'b', y: 'b' });
  assert.equal(buildSentenceStories([repeated, fill, order].map(project), {}).size, 0);
  const outside = project({ ...fill, answer_key: { a: 'when', b: 'although' } });
  assert.deepEqual(wordLimits(bank, '', readingTemplateKeyKind(outside)), []);
  assert.ok(!JSON.stringify(mask(outside)).includes('although'));
  const reused = project({ ...fill, answer_key: { a: 'when', b: 'When.' } });
  assert.ok(wordLimits(bank, '', readingTemplateKeyKind(reused)).every(choice => choice.limit === Infinity));
  assert.equal(usesReadingTimeline(project({ ...order, answer_key: ['y','y'] })), false);
  assert.equal(usesReadingTimeline(project({ ...order, answer_key: null })), true);
  assert.equal(usesReadingTimeline(project({ ...order, instruction: 'Order the conversation.' })), false);
}
assert.equal(sentenceMatchingTemplate({ ...source, instruction: 'Match definitions.' }, pairs), null);
assert.equal(sentenceMatchingTemplate({ ...source, answer_key: null }, pairs), null);
assert.equal(sentenceMatchingTemplate({ ...source, answer_key: { x: 'c', y: 'b' } }, pairs), null);

const dialogue = [{ speaker: 'A', text: 'Where is Mia?' }, { speaker: 'B', text: 'She’s here.' }];
const conversation: ReadingActivityRecord = { ...source, activity_type: 'short_answer', grading_mode: 'teacher_review',
  answer_key: null, payload: { dialogue_lines: dialogue } };
const reply = (sample_answer: string) => ({ ...conversation, id: 'reply', instruction: 'Find it.',
  payload: { questions: [{ id: 'q', prompt: 'Which line?', sample_answer }] } });
assert.deepEqual(buildReadingContexts([conversation, reply("She's here.")], {}).get('reply'),
  { kind: 'dialogue', lines: dialogue });
assert.equal(buildReadingContexts([conversation, reply('In London.')], {}).size, 0);
