import assert from 'node:assert/strict';
import { sentenceMatchingTemplate } from './sentenceMatchModel';

const payload = {
  left_items: [{ id: '1', text: 'wear a harness' }, { id: '2', text: 'dig a hole in the snow' }],
  right_items: [{ id: 'c', text: 'to pull a sledge.' }, { id: 'd', text: 'to sleep in.' }],
};
const first = sentenceMatchingTemplate({
  instruction: 'Use the chart to make sentences about Buck’s life in the north. Match the halves to complete each sentence beginning “Buck learnt to …”.',
}, payload);
assert.equal(first?.starts[0].start, 'Buck learnt to wear a harness');
assert.equal(first?.starts[0].text, 'wear a harness');
assert.equal(first?.endings[0].id, 'c');
assert.equal(first?.endings[0].gap, false);
assert.equal(first?.buck, true);

const second = sentenceMatchingTemplate({
  instruction: 'Match these halves of sentences to tell the story of how Buck killed Spitz. Join the matching halves; you will add the connecting words in Part B.',
}, {
  left_items: [{ id: '2', text: 'Spitz hated Buck' }],
  right_items: [{ id: '11', text: '___ he knew that Buck wanted to be lead dog.' }],
});
assert.equal(second?.starts[0].start, 'Spitz hated Buck');
assert.equal(second?.partB, true);
assert.deepEqual(second?.endings[0], { id: '11', gap: true, text: 'he knew that Buck wanted to be lead dog.' });

const other = sentenceMatchingTemplate({ instruction: 'Match the sentence halves.' }, {
  left_items: [{ id: '1', text: 'After dinner, Angelina talked to Rosalia, ...' }],
  right_items: [{ id: 'a', text: '… and Rosalia decided to say sorry.' }],
});
assert.equal(other?.starts[0].start, 'After dinner, Angelina talked to Rosalia,');
assert.equal(other?.endings[0].text, 'and Rosalia decided to say sorry.');
assert.equal(other?.buck, false);
assert.equal(sentenceMatchingTemplate({ instruction: 'Match each word to its definition.' }, payload), null);
assert.equal(sentenceMatchingTemplate({ instruction: 'Match the characters to the sentences.' }, payload), null);
assert.equal(sentenceMatchingTemplate({ instruction: 'Match the sentence halves.' }, { ...payload, right_items: [] }), null);
