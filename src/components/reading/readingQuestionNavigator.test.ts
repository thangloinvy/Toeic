import assert from 'node:assert/strict';
import type { ReadingActivityRecord } from '../../types/reading';
import { buildReadingNavigation, nextUnanswered, readingNavKey } from './readingQuestionNavigator';

const act = (id: string, title: string, activity_type: string, payload: unknown) =>
  ({ id, title, activity_type, payload } as ReadingActivityRecord);
const entries = [
  act('a', 'A. Choose the correct answer', 'multiple_choice', { items: Array.from({ length: 8 }, (_, i) => ({ id: String(i + 1) })) }),
  act('b', 'B. True or false', 'true_false', { items: Array.from({ length: 10 }, (_, i) => ({ id: 'B' + (i + 1) })) }),
  act('c', 'C. Answer the questions', 'short_answer', { questions: Array.from({ length: 10 }, (_, i) => ({ id: 'id' + i })) }),
];
const groups = buildReadingNavigation(entries, {
  a: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [String(i + 1), 'answer'])),
  b: { B1: true, B2: false, B4: true, B5: false, B6: true, B7: false },
  c: { responses: { id0: 'text', id1: 'text', id2: 'text', id3: 'text', id4: '  ' } },
});
const all = groups.flatMap(g => g.rows);
assert.deepEqual(groups.map(g => g.label), ['A', 'B', 'C']);
assert.equal(all.length, 28);
assert.equal(all.filter(x => x.answered).length, 18);
assert.equal(nextUnanswered(all, undefined)?.label, 'B3');
assert.equal(nextUnanswered(all, all[10])?.label, 'B8');
assert.equal(nextUnanswered(all, all.at(-1))?.label, 'B3');
assert.equal(nextUnanswered(all.map(x => ({ ...x, answered: true })), all[0]), undefined);
assert.notEqual(readingNavKey(all[0]), readingNavKey(all[8]));
assert.equal(groups[1].rows[1].answered, true, 'false is a real answer');
assert.equal(groups[2].rows[4].answered, false);
assert.equal(buildReadingNavigation([act('d', 'A life of habits', 'writing_project', {})], { d: { text: 'abc' } })[0].label, 'A life of habits');
const mixed = buildReadingNavigation([
  act('m', 'Match the words', 'matching', { left_items: [{ id: 'a' }, { id: 'b' }] }),
  act('f', 'D. Complete', 'fill_word_bank', { variant: 'cloze_passage', passage: 'One {{1}} and {{2}}.' }),
  act('o', 'E. Discuss', 'short_answer', { choice_prompt: { label: 'Choose one' }, questions: [{ id: '11' }] }),
], { m: { a: 'x' }, f: { '2': 'two' }, o: { choice: 'yes', responses: { '11': 'text' } } });
assert.equal(mixed[0].rows[0].answered, false);
assert.deepEqual(mixed[1].rows.map(r => [r.label, r.answered, r.standalone]), [['D1', false, false], ['D2', true, false]]);
assert.equal(mixed[2].rows[0].label, 'Lựa chọn');
assert.equal(mixed[2].rows[1].label, 'E11');
console.log('Reading navigation: 28 real items, progress, ordered wrap, mixed activity modes passed.');
