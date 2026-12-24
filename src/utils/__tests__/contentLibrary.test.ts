import assert from 'node:assert/strict';
import {
  buildUnifiedLibraryItems,
  collectLibraryTagFacets,
  computeActiveRecipientsFromDistributions,
  filterUnifiedLibraryItems,
  formatDistributionAudience,
  formatStructuredTag,
  groupDistributionsBySource,
  normalizeTagList,
  parseStructuredTag,
  toggleStructuredTag,
} from '../contentLibrary';
import type { ContentDistributionRecord, WorkspaceSnapshot } from '../../types';
import { INITIAL_DEMO_SNAPSHOT } from '../../data/demoSeed';

console.log('Running contentLibrary.test.ts...');

// 1. Structured tag codec & deduplication
assert.equal(formatStructuredTag('skill', '  Listening  '), 'skill:Listening');
assert.equal(formatStructuredTag('custom', 'Ôn tập'), 'Ôn tập');
assert.deepEqual(parseStructuredTag('level:B1'), {
  raw: 'level:B1',
  category: 'level',
  value: 'B1',
  label: 'B1',
});
assert.deepEqual(parseStructuredTag('Bài trọng tâm'), {
  raw: 'Bài trọng tâm',
  category: 'custom',
  value: 'Bài trọng tâm',
  label: 'Bài trọng tâm',
});

assert.deepEqual(
  normalizeTagList(['skill:Listening', 'skill:listening', 'topic:Travel', '   ', 'Ôn tập']),
  ['skill:Listening', 'topic:Travel', 'Ôn tập']
);

assert.deepEqual(
  toggleStructuredTag(['skill:Listening'], 'level', 'B1'),
  ['skill:Listening', 'level:B1']
);
assert.deepEqual(
  toggleStructuredTag(['skill:Listening', 'level:B1'], 'level', 'b1'),
  ['skill:Listening']
);

// 2. Recipient union from multiple delivery waves (zero duplication)
const distributions: ContentDistributionRecord[] = [
  {
    id: 'd1',
    teacher_id: 't1',
    source_kind: 'assignment',
    source_id: 'a1',
    target_class_ids: ['cls-1'],
    assigned_student_ids: ['stu-a'],
    label: 'Đợt 1 · Lớp sáng',
    due_at: '2026-12-30T12:00:00Z',
    status: 'published',
    notes: null,
    created_at: '2026-12-20T00:00:00Z',
    updated_at: '2026-12-20T00:00:00Z',
  },
  {
    id: 'd2',
    teacher_id: 't1',
    source_kind: 'assignment',
    source_id: 'a1',
    target_class_ids: ['cls-2'],
    assigned_student_ids: ['stu-a', 'stu-b'],
    label: 'Đợt 2 · Lớp tối',
    due_at: '2027-01-05T12:00:00Z',
    status: 'published',
    notes: null,
    created_at: '2026-12-22T00:00:00Z',
    updated_at: '2026-12-22T00:00:00Z',
  },
  {
    id: 'd3',
    teacher_id: 't1',
    source_kind: 'assignment',
    source_id: 'a1',
    target_class_ids: ['cls-3'],
    assigned_student_ids: ['stu-c'],
    label: 'Đợt nháp',
    due_at: null,
    status: 'draft',
    notes: null,
    created_at: '2026-12-23T00:00:00Z',
    updated_at: '2026-12-23T00:00:00Z',
  },
];

const union = computeActiveRecipientsFromDistributions(distributions, 'assignment', 'a1');
assert.equal(union.hasPublishedWave, true);
assert.deepEqual(union.targetClassIds.sort(), ['cls-1', 'cls-2']);
assert.deepEqual(union.assignedStudentIds.sort(), ['stu-a', 'stu-b']);

// Draft waves are excluded from active union
const grouped = groupDistributionsBySource(distributions);
assert.equal(grouped.get('assignment:a1')?.length, 3);
assert.equal(grouped.get('assignment:a1')?.[0].id, 'd3');

// Reading book wave expands class members automatically
const bookDist: ContentDistributionRecord[] = [
  {
    ...distributions[0],
    id: 'bd1',
    source_kind: 'reading_book',
    source_id: 'b1',
    target_class_ids: ['cls-x'],
    assigned_student_ids: ['stu-solo'],
  },
];
const bookUnion = computeActiveRecipientsFromDistributions(bookDist, 'reading_book', 'b1', [
  { id: 'cm-1', class_id: 'cls-x', student_id: 'stu-m1', joined_at: '2026-01-01' },
  { id: 'cm-2', class_id: 'cls-x', student_id: 'stu-m2', joined_at: '2026-01-01' },
]);
assert.deepEqual(bookUnion.assignedStudentIds.sort(), ['stu-m1', 'stu-m2', 'stu-solo']);

// 3. Unified library builder, facets, and multi-token accent-insensitive search
const snap: WorkspaceSnapshot = structuredClone(INITIAL_DEMO_SNAPSHOT);
snap.folders = [
  { id: 'f-root', name: 'Nghe hiểu', parent_id: null, color: '#2563eb', sort_order: 1, created_at: '2026-01-01' },
  { id: 'f-sub', name: 'True False', parent_id: 'f-root', color: '#2563eb', sort_order: 2, created_at: '2026-01-01' },
];
snap.assignments = [
  {
    ...snap.assignments[0],
    id: 'assign-tf',
    title: 'Nghe du lịch sân bay',
    code: 'AIR-01',
    folder_id: 'f-sub',
    tags: ['skill:Listening', 'level:B1', 'format:True/False', 'topic:Travel'],
  },
];
snap.readingBooks = [
  {
    ...(snap.readingBooks?.[0] ?? {
      id: 'ws-1',
      title: 'Phiếu ngữ pháp',
      level: 'A2',
      description: null,
      cover_url: null,
      status: 'draft' as const,
      assigned_student_ids: [],
      created_at: '2026-01-01',
    }),
    id: 'ws-1',
    title: 'Phiếu nghe công sở',
    worksheet_class_id: 'cls-toeic-600',
    folder_id: 'f-sub',
    tags: ['skill:Listening', 'level:B2', 'topic:Office & Business'],
  },
];
snap.contentDistributions = [
  {
    ...distributions[0],
    id: 'd-live',
    source_kind: 'assignment',
    source_id: 'assign-tf',
    target_class_ids: ['cls-toeic-600'],
    label: 'Đợt tháng 12 · TOEIC 600',
  },
];

const items = buildUnifiedLibraryItems(snap);
assert.equal(items.length, 2);
assert.equal(items[0].folderPath, 'Nghe hiểu / True False');
assert.equal(items[0].activeDistributionCount, 1);

const facets = collectLibraryTagFacets(items);
const skillFacet = facets.find((f) => f.category === 'skill');
assert.equal(skillFacet?.options[0].value, 'Listening');
assert.equal(skillFacet?.options[0].count, 2);

// Accent-insensitive multi-word + hashtag search
const hits = filterUnifiedLibraryItems(items, { query: 'du lich #b1 travel' });
assert.equal(hits.length, 1);
assert.equal(hits[0].id, 'assign-tf');

// Filter by tag + folder subtree
const byTag = filterUnifiedLibraryItems(items, {
  selectedTags: ['skill:Listening', 'level:B2'],
  folderSubtree: new Set(['f-root', 'f-sub']),
});
assert.equal(byTag.length, 1);
assert.equal(byTag[0].kind, 'worksheet');

// Format audience helper
const aud = formatDistributionAudience(
  { target_class_ids: ['cls-toeic-600'], assigned_student_ids: [] },
  snap.classes ?? [],
  snap.students
);
assert.ok(aud.length > 0 && aud !== 'Chưa chọn người nhận');

console.log('✓ All contentLibrary tests passed!');
