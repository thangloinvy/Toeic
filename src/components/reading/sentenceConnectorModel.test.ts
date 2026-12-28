import assert from 'node:assert/strict';
import type { ReadingActivityRecord } from '../../types/reading';
import { evaluateReadingActivity } from '../../utils/readingEngine';
import { buildReadingNavigation } from './readingQuestionNavModel';
import { buildSentenceLinks, updateLinkedAnswers } from './sentenceConnectorModel';

const source: ReadingActivityRecord = {
  id: 'a', section_id: 'post', sort_order: 1, title: 'Activity 7 — Part A',
  instruction: 'Match the sentence halves.', activity_type: 'matching', grading_mode: 'auto',
  payload: {
    left_items: [{ id: '1', text: 'Mia ran' }, { id: '2', text: 'She waited' }, { id: '3', text: 'We left' }],
    right_items: [{ id: '9', text: '___ she was late.' }, { id: '11', text: '___ it was dark.' },
      { id: '10', text: '___ the bell rang.' }],
  },
  answer_key: { 1: '9', 2: '10', 3: '11' },
};
const bank = {
  variant: 'sentence_list' as const, reusable: true, word_bank: ['because', 'when', 'because'],
  items: [{ id: 'x', text: '10. ___ the bell rang.' }, { id: 'y', text: '___ she was late.' },
    { id: 'z', text: '11. ___ it was dark.' }],
};
const target: ReadingActivityRecord = {
  ...source, id: 'b', sort_order: 2, title: 'Activity 7 — Part B', instruction: 'Join the halves.',
  activity_type: 'fill_word_bank', payload: bank, answer_key: { x: 'when', y: 'because', z: 'because' },
};
const activities = [source, target];
const answers = { a: { 1: '10', 2: '9', 3: '11' }, b: { x: 'when', y: 'because', z: 'because' } };
const links = buildSentenceLinks(activities, answers);
const link = links.get('a');
assert.ok(link);
assert.equal(link, links.get('b'));
assert.equal(link.targetLabel, 'bài 7B');
assert.deepEqual(link.choices, [{ word: 'because', limit: 2 }, { word: 'when', limit: 1 }]);
assert.deepEqual(link.rows[0], { leftId: '1', start: 'Mia ran', ending: 'the bell rang.', blankId: 'x' });
assert.equal(evaluateReadingActivity(target, answers.b).score, 3);
assert.equal(evaluateReadingActivity(source, answers.a).score, 1);

const partial = { a: { 2: '11' }, b: { z: 'because' } };
const partialLinks = buildSentenceLinks(activities, partial);
assert.equal(partialLinks.get('b')?.rows[0].ending, undefined);
const nav = buildReadingNavigation(activities, partial, partialLinks)[1].rows;
assert.deepEqual(nav.map(r => [r.label, r.answered]), [['1', false], ['2', true], ['3', false]]);
assert.equal(nav[1].itemId, 'z');
assert.equal(new Set(nav.map(r => r.itemId)).size, 3);
const swapped = updateLinkedAnswers(answers, 'a', { 1: '9', 2: '10', 3: '11' }, link);
assert.deepEqual(swapped.b, { z: 'because' });
assert.deepEqual(updateLinkedAnswers(answers, 'a', { 2: '9', 3: '11' }, link).b, { y: 'because', z: 'because' });
assert.deepEqual(updateLinkedAnswers(answers, 'a', answers.a, link), answers);
assert.equal(answers.b.x, 'when');
assert.deepEqual(updateLinkedAnswers(answers, 'b', {}, link), { a: answers.a, b: {} });

const single = { ...target, payload: { ...bank, word_bank: ['because', 'when'] } };
assert.equal(buildSentenceLinks([source, single], {}).get('b')?.choices[0].limit, Infinity);
const twice = { ...single, instruction: 'Use each twice.' };
assert.equal(buildSentenceLinks([source, twice], {}).get('b')?.choices[1].limit, 2);
assert.equal(buildSentenceLinks([target, source], {}).size, 0);
assert.equal(buildSentenceLinks([source, { ...target, section_id: 'other' }], {}).size, 0);
assert.equal(buildSentenceLinks([{ ...source, instruction: 'Match words to definitions.' }, target], {}).size, 0);
for (const text of ['___ something else.', 'the bell rang.', '___ she was late.']) {
  const items = [{ id: 'x', text }, ...bank.items.slice(1)];
  assert.equal(buildSentenceLinks([source, { ...target, payload: { ...bank, items } }], {}).size, 0);
}
