import assert from 'node:assert/strict';
import { buildContextualClozePrompt, buildFirstLetterHint, evaluateParaphraseTyping, parseAlignedSentence, stripAlignmentMarkers } from './paraphraseAlignmentEngine';

const original = 'They [2: put off] the [1: meeting].';
const target = 'The [1: meeting] was [2: postponed].';
assert.deepEqual(parseAlignedSentence(original).filter(part => part.slot).map(part => part.slot), [2, 1]);
assert.deepEqual(parseAlignedSentence(target).filter(part => part.slot).map(part => part.slot), [1, 2]);
assert.equal(stripAlignmentMarkers(original), 'They put off the meeting.');
assert.deepEqual(buildContextualClozePrompt(target, 'postponed'), {
  beforeBlank: 'The meeting was ', afterBlank: '.', answerInContext: 'postponed',
});
assert.equal(parseAlignedSentence('He [9: knows] the answer.')[1].slot, null);
assert.equal(parseAlignedSentence('Try option C++.', 'C++')[1].text, 'C++');
assert.equal(evaluateParaphraseTyping('  Deferred! ', 'postponed', ['deferred']).isCorrect, true);
assert.equal(evaluateParaphraseTyping('postponed yesterday', 'postponed').isCorrect, false);
assert.deepEqual(evaluateParaphraseTyping('put', 'put off').wordDiffs.map(word => word.status), ['match','missing']);
assert.equal(buildFirstLetterHint('put off'), 'p__ o__');
console.log('Paraphrase alignment, fallback, cloze and typing checks passed.');
