import assert from 'node:assert/strict';
import type { ReadingActivityRecord, ReadingStudentActivityAnswer } from '../../types/reading';
import { attachReadingReviewStatuses, buildReadingNavigation, nextNeedsFix, reviewProgress } from './readingQuestionNavModel';

const mixed: ReadingActivityRecord = {
  id: 'predict', section_id: 'pre', sort_order: 1, grading_mode: 'auto',
  activity_type: 'multiple_choice', instruction: 'Predict the story.',
  payload: { items: ['known', 'guess', 'blank'].map(id => ({
    id, prompt: id, options: [{ id: 'yes', text: 'Yes' }, { id: 'no', text: 'No' }],
  })) },
  answer_key: { known: 'yes', blank: 'no' },
};

function review(activity: ReadingActivityRecord, answer: ReadingStudentActivityAnswer, showAnswers = true) {
  const answers = { [activity.id]: answer };
  return attachReadingReviewStatuses(buildReadingNavigation([activity], answers), [activity], answers, { showAnswers })[0];
}
const result = review(mixed, { known: 'yes', guess: 'no' });
assert.equal(reviewProgress(result), '1/2 điểm');
assert.deepEqual(result.rows.map(r => r.reviewStatus), ['correct', 'neutral', 'needs_fix']);
assert.equal(result.rows[1].unscored, true);
assert.equal(nextNeedsFix(result.rows, result.rows[0])?.itemId, 'blank');
const hidden = review(mixed, { known: 'yes' }, false);
assert.equal(hidden.points, undefined);
assert.ok(hidden.rows.every(r => !r.unscored && r.reviewStatus === 'neutral'));
assert.equal(reviewProgress(hidden), 'Đã nộp');
assert.equal(reviewProgress(review({ ...mixed, grading_mode: 'opinion_only' }, {})), 'Không tính điểm');

const ids = ['1','2','3','4','5','6'];
const items = ids.map(id => ({id, text: 'Line ' + id}));
const order = review({ ...mixed, activity_type: 'ordering', payload: { items }, answer_key: ids },
  ['2','1','3','4','5','6']);
assert.equal(order.rows.length, 1);
assert.equal(order.rows[0].reviewStatus, 'needs_fix');
assert.equal(reviewProgress(order), '4/6 điểm');
const match = review({ ...mixed, activity_type: 'matching', payload: { left_items: items, right_items: items },
  answer_key: { 1: '1', 2: '2', 3: '3' } }, { 1: '2', 2: '1', 3: '3' });
assert.equal(reviewProgress(match), '1/3 điểm');
for (const activity_type of ['multi_select', 'text_highlight'] as const) {
  const group = review({ ...mixed, activity_type, payload: { items }, answer_key: ['1','3','4'] }, ['1','2','3']);
  assert.equal(reviewProgress(group), '1/3 điểm');
  assert.equal(group.rows[0].reviewStatus, 'needs_fix');
}
