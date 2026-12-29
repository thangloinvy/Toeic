import assert from 'node:assert/strict';
import { buildEllisIslandSeedBundle } from '../../data/ellisIslandSeed';
import { getTrueFalseReasonAnswerKey, type ReadingActivityRecord } from '../../types/reading';
import { buildAutoActivityReviewSummary } from '../../utils/readingGradingStudioModel';
import { needsCorrection } from '../../utils/trueFalse';
import { buildReadingContexts, highlightedWords, selectDialogueLine, splitUnderlined } from './readingContexts';
import { resolveQuestionPairs, linkReadingNavigation } from './readingLinkedQuestionAnswers';
import { buildReadingNavigation } from './readingQuestionNavModel';

const { activities } = buildEllisIslandSeedBundle();
const contexts = buildReadingContexts(activities, {
  'ra-ellis-12-2': ['7', '14'],
  'ra-ellis-14-2': { responses: { name: 'Mia' } },
});
assert.equal(contexts.size, 4);
assert.equal(contexts.get('ra-ellis-13-4')?.kind, 'reference');
const decode = contexts.get('ra-ellis-12-3');
assert.ok(decode?.kind === 'decode');
assert.deepEqual(highlightedWords(decode.passage, decode.selected).filter(t => t.marked).map(t => t.wordCore), ['her', 'her']);
const research = contexts.get('ra-ellis-14-3');
assert.ok(research?.kind === 'research');
assert.equal(research.notes[0].answer, 'Mia');
assert.equal(research.notes[1].answer, '');
assert.equal(contexts.get('ra-ellis-13-2')?.kind, 'dialogue');
const previous = { a: 'own answer' };
const picks = selectDialogueLine(['a', 'b'], previous, 'Why?');
assert.deepEqual(picks, { a: 'own answer', b: 'Why?' });
assert.equal(selectDialogueLine(['a', 'b'], picks, 'When?'), picks);
assert.deepEqual(selectDialogueLine(['a', 'b'], picks, 'Why?'), { a: 'own answer', b: '' });
assert.deepEqual(splitUnderlined('She <u>said quietly</u>.'), { before: 'She ', original: 'said quietly', after: '.' });
assert.equal(splitUnderlined('A <u>word</u> and <u>another</u>'), null);
assert.equal(splitUnderlined('No target.'), null);

const tf: ReadingActivityRecord = {
  id: 'tf', section_id: 's', activity_type: 'true_false', instruction: 'Correct the false statements.',
  sort_order: 1, grading_mode: 'auto', answer_key: { x: false }, payload: { items: [{ id: 'x', text: 'Mia ran.' }] },
};
assert.ok(needsCorrection(tf));
assert.ok(needsCorrection({ ...tf, instruction: 'Hãy sửa các câu sai.' }));
assert.ok(!needsCorrection({ ...tf, instruction: 'Choose the correct answer. True or false?' }));
assert.ok(needsCorrection({ ...tf, payload: { ...tf.payload, audio_url: 'audio.mp3' } }));
const response = { x: 'Mia walked.' };
assert.equal(buildReadingNavigation([tf], { tf: { x: false } })[0].rows[0].answered, false);
assert.equal(buildReadingNavigation([tf], { tf: { x: true } })[0].rows[0].answered, true);
assert.equal(buildReadingNavigation([tf], { tf: { x: false }, [getTrueFalseReasonAnswerKey(tf.id)]: response })[0].rows[0].answered, true);
assert.equal(buildAutoActivityReviewSummary(tf, { x: false }, response).rows[0].studentReason, 'Mia walked.');
assert.equal(buildAutoActivityReviewSummary(tf, { x: true }, response).rows[0].studentReason, null);

const ask: ReadingActivityRecord = {
  ...tf, id: 'ask', instruction: 'Complete these questions.', activity_type: 'fill_word_bank',
  payload: { variant: 'sentence_list', reusable: true, word_bank: ['When', 'Where'],
    items: [{ id: 'a', text: '___ did she go?' }, { id: 'b', text: '___ did he leave?' }] },
  answer_key: null,
};
const reply: ReadingActivityRecord = {
  ...tf, id: 'reply', sort_order: 2, instruction: 'Answer the questions.', grading_mode: 'teacher_review',
  activity_type: 'short_answer', payload: { questions: [
    { id: 'first', prompt: 'When did he leave?' }, { id: 'second', prompt: 'Where did she go?' },
  ] }, answer_key: null,
};
const twoPairs = [ask, reply, { ...ask, id: 'ask2' }, { ...reply, id: 'reply2' }];
const pairs = resolveQuestionPairs(twoPairs);
assert.equal(pairs.size, 2);
assert.deepEqual(pairs.get('ask')?.responseIdByChoiceId, { a: 'second', b: 'first' });
assert.equal([...pairs.values()].reduce(linkReadingNavigation, buildReadingNavigation(twoPairs, {})).length, 2);
assert.equal(resolveQuestionPairs([ask, { ...reply, section_id: 'other' }]).size, 0);
assert.equal(resolveQuestionPairs([ask, { ...reply, payload: { questions: [
  { id: 'x', prompt: 'When did he leave?' }, { id: 'y', prompt: 'Who was there?' },
] } }]).size, 0);
assert.equal(resolveQuestionPairs([ask, tf, reply]).size, 0);
assert.equal(resolveQuestionPairs(activities).size, 0);
