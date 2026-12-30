import assert from 'node:assert/strict';
import type { ReadingActivityRecord, ReadingSubmissionRecord } from '../../types';
import { buildReadingGradingIndex } from '../../components/teacher/reading/readingGradingIndex';

const rows = [
  { id: 'other', book_id: 'b2', student_id: 's', section_id: 'a' },
  { id: 'first', book_id: 'b1', student_id: 's', section_id: 'a' },
  { id: 'peer', book_id: 'b1', student_id: 't', section_id: 'a' },
  { id: 'duplicate', book_id: 'b1', student_id: 's', section_id: 'a' },
] as ReadingSubmissionRecord[];
const activities = [
  { id: '2', section_id: 'a' },
  { id: '3', section_id: 'b' },
  { id: '1', section_id: 'a' },
] as ReadingActivityRecord[];
const index = buildReadingGradingIndex('b1', rows, activities);
assert.deepEqual(index.forStudent('s'), [rows[1], rows[3]]);
assert.equal(index.forQueue('s', 'a'), rows[1]);
assert.equal(index.forQueue('t', 'a'), rows[2]);
assert.equal(index.forQueue('s', 'b'), undefined);
assert.deepEqual(index.forSection('a'), [activities[0], activities[2]]);
assert.deepEqual(index.forSection('unknown'), []);
assert.deepEqual(buildReadingGradingIndex(undefined, rows, activities).forStudent('s'), []);
