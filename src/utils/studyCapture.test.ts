import { extractContainingSentence } from './vocabSelection';
import assert from 'node:assert/strict';
import { anonymize, appendDistinct, correctedPhrases, paraphraseDraft, wordKey } from './studyCapture';

assert.deepEqual(correctedPhrases('They put off the meeting.', 'They postponed the meeting.', 'put off'),
  { source: 'put off', target: 'postponed' });
assert.deepEqual(correctedPhrases('They put off the meeting.', 'They postponed the meeting.', 'meeting.'),
  { source: 'meeting', target: '' });
assert.deepEqual(correctedPhrases('No easy match', 'Completely different text'), { source: '', target: '' });
assert.deepEqual(correctedPhrases('We cancelled.', 'We cancelled.'), { source: '', target: '' });
assert.equal(appendDistinct('air\n• Fair.', 'Air.', '\n• '), 'air\n• Fair.\n• Air.');
assert.equal(appendDistinct('trì hoãn / put off', 'PUT  OFF', ' / '), 'trì hoãn / put off');
assert.equal(wordKey('  PUT    Off  '), 'put off');
assert.equal(anonymize('Huy writes to a@example.net or 0901234567', ['Huy']),
  '[đã ẩn tên] writes to [đã ẩn email] or [đã ẩn số liên hệ]');
const draft = paraphraseDraft({
  id: 'pair', created_at: '', source_module: 'manual', track: 'all', purpose_mode: 'receptive_decode',
  transformation_type: 'synonym', topic_tag: 'Time', source_phrase: 'put off', target_phrase: 'postpone',
  source_context_sentence: 'They [1: put off] the meeting.', source_exam_ref: 'Q1',
});
assert.deepEqual(draft, {
  word: 'put off', meaning: 'postpone', example_sentence: 'They put off the meeting.', source_label: 'Paraphrase · Q1',
});

assert.equal(anonymize('An can plan a trip.', ['An']), '[đã ẩn tên] can plan a trip.');
assert.equal(appendDistinct('postpone / put off', 'postpone / put off', ' / '), 'postpone / put off');
const repeated = '  The bank is closed.  We sat on the river bank.';
assert.equal(extractContainingSentence(repeated, 'bank', repeated.lastIndexOf('bank')), 'We sat on the river bank.');
assert.equal(extractContainingSentence(repeated, 'bank'), 'The bank is closed.');
