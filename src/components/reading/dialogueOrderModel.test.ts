import assert from 'node:assert/strict';
import type { ReadingActivityRecord } from '../../types/reading';
import { buildReadingContexts } from './readingContexts';
import { buildReadingNavigation } from './readingQuestionNavModel';
import { hasActivityResponse } from './bookActivityProgress';
import { dialogueDraft, dialogueHint, dialogueTurns, sharedWords, splitTurn, usesDialogueOrder } from './dialogueOrderModel';

const items = [
  { id: 'a', text: 'Ben: At the front desk.' },
  { id: 'b', text: 'Where is it?', speaker: 'Mia' },
  { id: 'c', text: '[Mia] Thank you!' },
];
const order: ReadingActivityRecord = {
  id: 'dialogue', section_id: 's', sort_order: 1, activity_type: 'ordering',
  instruction: 'Order the conversation.', payload: { items }, grading_mode: 'auto', answer_key: null,
};
const options = [{ id: 'm', text: 'Mia' }, { id: 'b', text: 'Ben' }];
const questions = items.map((item,i) => ({ id: 'q'+i, prompt: item.text, options }));
const follow: ReadingActivityRecord = {
  ...order, id: 'follow', sort_order: 2, activity_type: 'multiple_choice',
  instruction: 'Choose the speakers.', payload: { items: questions },
};
assert.ok(usesDialogueOrder(order, false));
assert.ok(usesDialogueOrder({ ...order, instruction: 'Sắp xếp lời thoại.' }, false));
assert.ok(!usesDialogueOrder({ ...order, instruction: 'Put events in order.' }, false));
assert.ok(!usesDialogueOrder({ ...order, payload: { items, top_label: 'Dear Mia,' } }, true));
assert.ok(!usesDialogueOrder({ ...order, grading_mode: 'opinion_only' }, true));
assert.ok(!usesDialogueOrder({ ...order, payload: { items: [items[0], items[0]] } }, true));
assert.ok(!usesDialogueOrder({ ...order, payload: { items: [{ ...items[0], image_url: 'a' }, items[1]] } }, true));
assert.deepEqual(dialogueTurns(items, false).map(l=>l.speaker), ['Ben','Mia','Mia']);
assert.deepEqual(dialogueTurns(items, true), [
  { id: 'a', text: 'At the front desk.' }, { id: 'b', text: 'Where is it?' }, { id: 'c', text: 'Thank you!' },
]);
assert.equal(splitTurn('Mia, have you seen Ben?').text, 'Mia, have you seen Ben?');
assert.equal(splitTurn('**Speaker A:** Is it 3:30?').text, 'Is it 3:30?');
assert.equal(splitTurn('Mr. Woods — Hello.').text, 'Hello.');
assert.equal(splitTurn('It starts at 3:30.').text, 'It starts at 3:30.');
assert.equal(splitTurn('I know — where is it?').text, 'I know — where is it?');
const answer = ['b','a','c'];
assert.deepEqual(dialogueDraft(answer, ['c','bad','a','a']), ['c','a']);
for (const instruction of ['Choose the speakers.', 'Who said each line?', 'Chọn người nói.', 'Ai nói câu này?']) {
  const contexts = buildReadingContexts([order,{ ...follow, instruction }], { dialogue: answer });
  assert.equal(contexts.get('dialogue')?.kind, 'anonymousDialogue');
  const speakers = contexts.get('follow');
  assert.ok(speakers?.kind === 'speakers' && speakers.ordered);
  assert.deepEqual(speakers.items.map(q => q.id), ['q1','q0','q2']);
  assert.deepEqual(speakers.items.map(q => q.prompt), ['Where is it?', 'At the front desk.', 'Thank you!']);
}
const duplicate = { ...follow, payload: { items: [questions[0], questions[1], { ...questions[2], prompt: questions[0].prompt }] } };
const ambiguous = buildReadingContexts([order, duplicate], { dialogue: answer });
assert.equal(ambiguous.get('dialogue')?.kind, 'anonymousDialogue');
const preserved = ambiguous.get('follow');
assert.ok(preserved?.kind === 'speakers' && !preserved.ordered);
assert.deepEqual(preserved.items.map(i=>i.id), ['q0','q1','q2']);
assert.equal(buildReadingContexts([order,{ ...follow, section_id: 'other' }], {}).has('dialogue'), false);
for (const value of [[], ['b'], ['b','b','b'], ['b','a','x'], answer]) {
  assert.equal(hasActivityResponse(order, value), value === answer);
  assert.equal(buildReadingNavigation([order], { dialogue: value })[0].rows[0].answered, value === answer);
}
assert.match(dialogueHint('Hi! Where is it?', true), /địa điểm/);
assert.match(dialogueHint('Why?', false), /reason/);
assert.deepEqual([...sharedWords('At the front desk.', 'Where is the front desk?')], ['front','desk']);
console.log('Dialogue ordering, anonymous follow-ups, identity, hints and partial answers passed.');
