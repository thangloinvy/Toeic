import assert from 'node:assert/strict';
import type { ReadingActivityRecord } from '../types/reading';
import { readingActivityForStudent } from './readingActivityVisibility';

const exercise: ReadingActivityRecord = {
  id: 'test', section_id: 'chapter', activity_type: 'multi_select', sort_order: 1,
  instruction: 'Choose the correct statements.', grading_mode: 'auto',
  payload: { items: [{ id: 'a', text: 'They travel by train.', correction: 'By boat.', evidence: 'A ship' }] },
  answer_key: ['a'], item_explanations: { a: 'See chapter one.' },
  teacher_reference: 'Teacher notes',
};

for (const submitted of [false, true]) {
  const masked = readingActivityForStudent(exercise, { show_answers_after_submit: false }, submitted, false);
  assert.equal(masked.answer_key, null);
  assert.equal(masked.has_answer_key, true);
  assert.deepEqual(masked.item_explanations, {});
  assert.deepEqual(masked.payload, { items: [{ id: 'a', text: 'They travel by train.' }] });
  assert.equal(masked.teacher_reference, null);
}
assert.equal(readingActivityForStudent(exercise, {}, false, false).answer_key, null);
const graded = readingActivityForStudent(exercise, {}, true, false);
assert.deepEqual(graded.answer_key, ['a']);
assert.deepEqual(graded.item_explanations, exercise.item_explanations);
assert.deepEqual(graded.payload, exercise.payload);
assert.equal(graded.teacher_reference, null);
const manual: ReadingActivityRecord = {
  ...exercise, activity_type: 'short_answer', grading_mode: 'teacher_review',
  payload: { questions: [{ id: '1', prompt: 'Why?', sample_answer: 'An example.' }] },
};
const sample = { ...manual, allow_student_reference: true };
assert.equal(readingActivityForStudent(sample, {}, false, false).teacher_reference, null);
assert.equal(readingActivityForStudent(sample, {}, true, false).teacher_reference, 'Teacher notes');
assert.equal(readingActivityForStudent(manual, {}, true, true).has_answer_key, false);
assert.equal(readingActivityForStudent(manual, {}, true, true).answer_key, null);
assert.equal(readingActivityForStudent(manual, {}, true, true).teacher_reference, 'Teacher notes');
assert.deepEqual(readingActivityForStudent(manual, { content_kind: 'worksheet' }, true, false).payload,
  { questions: [{ id: '1', prompt: 'Why?' }] });
assert.deepEqual(readingActivityForStudent(manual, { content_kind: 'worksheet' }, true, true).payload, manual.payload);
