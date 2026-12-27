import assert from 'node:assert/strict';
import type { ReadingActivityRecord, ReadingSectionRecord, ReadingSubmissionRecord } from '../../types/reading';
import { buildBookActivityProgress, describeSectionActivityProgress, hasActivityResponse } from './bookActivityProgress';

const section = (id: string, is_unlocked = true) => ({ id, is_unlocked } as ReadingSectionRecord);
const activity = (id: string, section_id: string, activity_type = 'multiple_choice') =>
  ({ id, section_id, activity_type } as ReadingActivityRecord);
const chapters = [section('before'), section('one'), section('locked', false), section('glossary')];
const acts = [
  activity('b1', 'before'), activity('b2', 'before', 'short_answer'), activity('b3', 'before', 'true_false'),
  activity('q1', 'one', 'matching'), activity('q2', 'one', 'writing_project'),
  activity('l1', 'locked'), activity('foreign', 'outside'), activity('l1', 'locked'),
];
const submittedSections = new Map<string, Pick<ReadingSubmissionRecord, 'status' | 'answers'>>([
  ['before', { status: 'submitted', answers: {
    b1: { '1': 'c' }, b2: { responses: { '1': ' \n ' } }, b3: { '1': false },
  } }],
  ['locked', { status: 'reviewed', answers: { l1: { '1': 'a' } } }],
]);
const progress = buildBookActivityProgress(chapters, acts, submittedSections, {
  one: { q1: { first: 'pair' }, q2: { text: '' } },
});
assert.equal(progress.total, 6, 'Count distinct actual exercise records; exclude read-only and foreign sections');
assert.equal(progress.submitted, 2, 'Skip blank / locked responses, count true-false false.');
assert.equal(describeSectionActivityProgress(progress.bySection.get('before')!), '2/3 · Đã nộp');
assert.equal(describeSectionActivityProgress(progress.bySection.get('one')!), '1/2 · Bản nháp');
assert.equal(describeSectionActivityProgress(progress.bySection.get('locked')!), 'Chưa mở');
assert.equal(describeSectionActivityProgress(progress.bySection.get('glossary')!), 'Chỉ đọc');
assert.equal(hasActivityResponse(acts[1], { redo_rewrites: { '1': 'not original' } }), false);
assert.equal(hasActivityResponse(acts[4], { text: '  ' }), false);
const noDraft = buildBookActivityProgress(chapters, acts, submittedSections, {});
assert.equal(describeSectionActivityProgress(noDraft.bySection.get('one')!), '0/2 · Chưa làm');
const legacy = buildBookActivityProgress(chapters, acts, new Map([['one', {
  status: 'in_progress' as const, submitted_at: '2026-01-01', answers: { q1: { first: 'pair' } },
}]]), { one: { q2: { text: 'stale local draft' } } });
assert.equal(describeSectionActivityProgress(legacy.bySection.get('one')!), '1/2 · Đã nộp');
console.log('Correct progress for submitted, partial, draft, locked, read-only and unknown sections.');
