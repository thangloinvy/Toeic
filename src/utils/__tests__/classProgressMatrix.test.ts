import assert from 'node:assert/strict';
import { buildClassRosterZaloMessage } from '../../services/modules/classTrackService';
import type { ClassRecord, ContentDistributionRecord } from '../../types';
import { matchesProgressTrack, classDistributionIndex, indexProgress, studentWork, type MatrixTaskColumn, type ProgressCell } from '../classProgressMatrix';

const wave: ContentDistributionRecord = {
  id: 'one', notes: null, source_kind: 'worksheet', teacher_id: 't', source_id: 'w', target_class_ids: ['c'],
  assigned_student_ids: ['a'], excluded_student_ids: ['a'], status: 'published', label: 'A',
  created_at: '', updated_at: '', due_at: '2026-01-01',
};
const index = (waves: ContentDistributionRecord[]) =>
  classDistributionIndex(waves, 'c', [{ id: 'a' }, { id: 'b' }], true, Date.parse('2026-01-05')).get('reading:w')!;
assert.deepEqual([...index([wave]).keys()], ['b']);
const second = { ...wave, id: 'two', due_at: '2026-01-08', excluded_student_ids: [] };
assert.deepEqual([...index([wave, second])], [['b', wave.due_at], ['a', second.due_at]]);
assert.equal(index([{ ...wave, publish_at: '2026-02-01' }]).size, 0);
const attempts = ['2026-02', '2026-01', '2026-02'].map(time => ({ student_id: 'a', time }));
const latest = indexProgress(attempts, () => 'x', s => s.time);
assert.equal(latest('x', 'a'), attempts[0]);
assert.equal(latest('x', 'b'), undefined);

const statuses: ProgressCell['status'][] = ['completed', 'submitted_pending', 'not_assigned', 'not_started', 'needs_redo'];
const columns: MatrixTaskColumn[] = statuses.map((status, i) => ({
  title: status, key: String(i), skill: 'reading',
  getCell: id => ({ status: id === 'a' ? status : 'completed', label: '', overdue: i === 4,
    draft: i === 3, dueAt: i === 4 ? '2026-01-01' : null }),
}));
const work = studentWork(columns, 'a');
assert.equal(work.assigned, 4);
assert.equal(work.pending, 1);
assert.deepEqual(work.remaining.map(item => item.reason), ['Cần sửa', 'Đang làm dở']);
assert.equal(studentWork(columns, 'b').remaining.length, 0);

const toeic = {primary_track: 'toeic', supported_tracks: ['toeic']} as ClassRecord;
assert.equal(matchesProgressTrack(toeic, 'ielts'), false);
assert.equal(matchesProgressTrack(toeic, 'all'), true);
assert.equal(matchesProgressTrack({...toeic, supported_tracks: ['ielts']}, 'ielts'), true);
const roster = [{name: 'Khôi', pin_code: '908751'}];
const groupMessage = buildClassRosterZaloMessage({className: 'Lớp 1', students: roster});
assert.match(groupMessage, /Khôi/);
assert.doesNotMatch(groupMessage, /908751|PIN/i);
