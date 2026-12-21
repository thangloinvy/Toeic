import assert from 'node:assert/strict';
import type { AssignmentRecord } from '../../types';
import {
  DEFAULT_BANK_VIEW_STATE,
  audienceLabel,
  filterBank,
  loadBankViewState,
  matchesClass,
  saveBankViewState,
} from '../../components/teacher/assignments/assignmentBank';

const exam: AssignmentRecord = {
  id: '1', title: 'Đề thi thử', code: 'HW-460', type: 'mini_test', folder_id: 'child',
  student_id: null, time_limit_minutes: 10, show_result_immediately: false, created_at: '',
};
const rows: AssignmentRecord[] = [
  exam,
  { ...exam, id: '2', title: 'Nghe', code: 'LC', status: 'archived', folder_id: null },
  { ...exam, id: '3', title: 'Đọc', code: 'RC', status: 'draft', folder_id: 'other' },
];
const people = new Map([['2', 'Nguyễn Văn An']]);
const scope = new Set(['parent', 'child']);
assert.deepEqual(filterBank(rows, 'all', null, '', 'all', people).counts,
  { all: 3, published: 1, draft: 1, archived: 1 });
assert.deepEqual(filterBank(rows, 'parent', scope, 'de thi thu', 'published', people).results, [exam]);
assert.deepEqual(filterBank(rows, 'parent', scope, 'hw-460', 'draft', people).without,
  { folder: 0, query: 0, status: 1 });
assert.deepEqual(filterBank(rows, 'unassigned', null, 'nguyen', 'archived', people).results, [rows[1]]);
assert.equal(filterBank(rows, 'parent', scope, 'nguyen', 'archived', people).without.folder, 1);
assert.equal(filterBank(rows, 'unassigned', null, 'abc', 'all', people).without.query, 1);

const members = new Set(['a']);
assert.ok(matchesClass(exam, 'c', members));
assert.ok(matchesClass({ ...exam, target_class_ids: ['c'] }, 'c', members));
assert.ok(matchesClass({ ...exam, assigned_student_ids: ['a'] }, 'c', members));
assert.ok(!matchesClass({ ...exam, student_id: 'b' }, 'c', members));
assert.equal(audienceLabel(exam, [], []), 'Tất cả học sinh');
assert.equal(audienceLabel({ ...exam, target_class_ids: ['c'], assigned_student_ids: ['a'] },
  [{ id: 'c', name: 'Lớp 1', primary_track: 'toeic', supported_tracks: [], color: '', is_archived: false, created_at: '' }],
  [], [{ id: 'm', class_id: 'c', student_id: 'a', joined_at: '' }]), 'Lớp 1');

// View-state persistence (filters, selection & scroll positions).
const mem = new Map<string, string>();
const mockStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, v); },
};
assert.deepEqual(loadBankViewState('t1', mockStorage), DEFAULT_BANK_VIEW_STATE);
saveBankViewState('t1', {
  ...DEFAULT_BANK_VIEW_STATE,
  searchQuery: 'Ellis Island',
  statusFilter: 'published',
  selectedFolderKey: 'f-1',
  partFilter: 5,
  page: 2,
  selectedAssignmentId: 'a-9',
  listScrollTop: 184,
  previewScrollTop: 420,
}, mockStorage);
assert.deepEqual(loadBankViewState('t1', mockStorage), {
  ...DEFAULT_BANK_VIEW_STATE,
  searchQuery: 'Ellis Island',
  statusFilter: 'published',
  selectedFolderKey: 'f-1',
  partFilter: 5,
  page: 2,
  selectedAssignmentId: 'a-9',
  listScrollTop: 184,
  previewScrollTop: 420,
});
mem.set('fc:teacher-bank-state:t1', '{bad-json');
assert.deepEqual(loadBankViewState('t1', mockStorage), DEFAULT_BANK_VIEW_STATE);
