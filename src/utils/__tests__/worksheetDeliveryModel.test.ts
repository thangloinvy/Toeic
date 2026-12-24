import assert from 'node:assert/strict';
import {
  buildWeeklyWorkloadGrid,
  buildWorksheetPreflightCheck,
  formatQuickDuePreset,
  isPastDateWarning,
  resolveDeliveryButtonLabel,
  resolveEffectiveDeliveryRecipients,
  resolveWorksheetTitle,
} from '../worksheetDeliveryModel';
import { canAccessDemoWorksheet, isWorksheetBook } from '../classWorksheet';
import { parseReadingBulkInput } from '../readingBulkParser';
import { INITIAL_DEMO_SNAPSHOT } from '../../data/demoSeed';
import type {
  ContentDistributionRecord,
  ReadingActivityRecord,
  ReadingBookRecord,
  WorkspaceSnapshot,
} from '../../types';

console.log('Running worksheetDeliveryModel.test.ts...');

// 1. Worksheet title preservation & fallback (NEVER "Sách Đọc mở rộng mới")
assert.equal(
  resolveWorksheetTitle({
    customTitle: 'My favourite season',
    titleTouched: true,
    parsedTitle: 'Sách Đọc mở rộng mới',
    sourceText: 'Different heading\n1. Q1',
  }),
  'My favourite season'
);
assert.equal(
  resolveWorksheetTitle({
    customTitle: '',
    titleTouched: false,
    parsedTitle: 'Sách Đọc mở rộng mới',
    sourceText: '# Daily Routine\n1. Wake up',
  }),
  'Daily Routine'
);
assert.equal(
  resolveWorksheetTitle({
    customTitle: '',
    titleTouched: false,
    parsedTitle: 'Sách Đọc mở rộng mới',
    sourceText: '',
  }),
  'Phiếu bài tập mới'
);

// 2. Deduplicated effective recipients + explicit exclusions
const snap: WorkspaceSnapshot = structuredClone(INITIAL_DEMO_SNAPSHOT);
const classes = [
  { id: 'c1', name: 'Toeic 600', primary_track: 'toeic' as const, supported_tracks: ['toeic' as const], color: '#4f46e5', is_archived: false, created_at: '2026-01-01' },
  { id: 'c2', name: 'Lớp tối', primary_track: 'toeic' as const, supported_tracks: ['toeic' as const], color: '#059669', is_archived: false, created_at: '2026-01-01' },
];
const students = [
  { ...snap.students[0], id: 's1', name: 'Minh Khôi', is_test_student: false },
  { ...snap.students[0], id: 's2', name: 'Huy', is_test_student: false },
  { ...snap.students[0], id: 's3', name: 'An', is_test_student: false },
  { ...snap.students[0], id: 's-test', name: 'Test User', is_test_student: true },
];
const members = [
  { id: 'm1', class_id: 'c1', student_id: 's1', joined_at: '2026-01-01' },
  { id: 'm2', class_id: 'c1', student_id: 's2', joined_at: '2026-01-01' },
  { id: 'm3', class_id: 'c1', student_id: 's3', joined_at: '2026-01-01' },
  { id: 'm4', class_id: 'c1', student_id: 's-test', joined_at: '2026-01-01' },
  { id: 'm5', class_id: 'c2', student_id: 's1', joined_at: '2026-01-01' }, // overlaps with c1!
];

const eff = resolveEffectiveDeliveryRecipients({
  selectedClassIds: ['c1', 'c2'],
  selectedStudentIds: ['s2'], // also overlaps with c1!
  excludedStudentIds: ['s3'], // excluded!
  classes,
  classMembers: members,
  students,
});
assert.deepEqual(eff.uniqueStudentIds.sort(), ['s1', 's2']);
assert.equal(eff.duplicateCount, 2);
assert.equal(eff.selectedActiveClassesCount, 2);

// 3. Dynamic CTA button labels
assert.equal(
  resolveDeliveryButtonLabel({ studentCount: 11, classCount: 1 }),
  'Giao cho 11 học sinh'
);
assert.equal(
  resolveDeliveryButtonLabel({ studentCount: 1, classCount: 0, singleStudentName: 'Minh Khôi' }),
  'Giao cho Minh Khôi'
);
assert.equal(
  resolveDeliveryButtonLabel({ studentCount: 18, classCount: 2 }),
  'Giao cho 2 lớp · 18 học sinh'
);
assert.equal(
  resolveDeliveryButtonLabel({ studentCount: 0, classCount: 0 }),
  'Chọn người nhận'
);
const futureIso = new Date(Date.now() + 2 * 3600_000).toISOString();
assert.ok(
  resolveDeliveryButtonLabel({
    studentCount: 11,
    classCount: 1,
    publishAtIso: futureIso,
  }).startsWith('Hẹn giao cho 11 học sinh · ')
);

// 4. Due date presets & past warning
assert.equal(isPastDateWarning(new Date(Date.now() - 3600_000).toISOString()), true);
assert.equal(isPastDateWarning(new Date(Date.now() + 3600_000).toISOString()), false);
const presetTomorrow = formatQuickDuePreset(1, new Date('2026-12-24T10:00:00'));
assert.equal(presetTomorrow, '2026-12-25T21:00');

// 5. Pre-flight check: open-ended/manual questions NEVER block publishing
const masterWs: ReadingBookRecord = {
  id: 'ws-master',
  title: 'My favourite season',
  level: null,
  description: null,
  cover_url: null,
  status: 'draft',
  content_kind: 'worksheet',
  assigned_student_ids: [],
  created_at: '2026-12-24T00:00:00Z',
};
assert.equal(isWorksheetBook(masterWs), true);

const openAct: ReadingActivityRecord = {
  id: 'a-open',
  section_id: 'sec-1',
  sort_order: 1,
  instruction: 'Answer the questions.',
  activity_type: 'short_answer',
  grading_mode: 'manual',
  payload: { questions: [{ id: '1', prompt: 'What is your favourite season?' }] },
  answer_key: null,
};
const autoNoKeyAct: ReadingActivityRecord = {
  id: 'a-tf',
  section_id: 'sec-1',
  sort_order: 2,
  instruction: 'True or False',
  activity_type: 'true_false',
  grading_mode: 'auto',
  payload: { items: [{ id: '1', text: 'Summer is cold.' }] },
  answer_key: null,
};
const pf = buildWorksheetPreflightCheck({
  book: masterWs,
  sections: [{ id: 'sec-1', book_id: 'ws-master', category: 'chapter_check', title: 'Part 1', sort_order: 1, is_unlocked: true }],
  activities: [openAct, autoNoKeyAct],
  recipientCount: 11,
});
assert.equal(pf.blockingErrors, 0);
assert.equal(pf.warnings, 1); // only autoNoKeyAct warns; openAct does NOT warn or block!
assert.equal(pf.questionCount, 2);

// 6. Unified worksheet distribution access (Demo Mode matches Migration 082!)
const wave: ContentDistributionRecord = {
  id: 'w1',
  teacher_id: 't1',
  source_kind: 'worksheet',
  source_id: 'ws-master',
  target_class_ids: ['c1'],
  assigned_student_ids: [],
  excluded_student_ids: ['s3'],
  label: 'Đợt 01 · Toeic 600',
  publish_at: new Date(Date.now() - 60_000).toISOString(),
  due_at: new Date(Date.now() + 86_400_000).toISOString(),
  status: 'published',
  notes: null,
  created_at: '2026-12-24T00:00:00Z',
  updated_at: '2026-12-24T00:00:00Z',
};
const wsSnap: WorkspaceSnapshot = {
  ...snap,
  classes,
  students,
  classMembers: members,
  readingBooks: [masterWs],
  contentDistributions: [wave],
};
assert.equal(canAccessDemoWorksheet(wsSnap, masterWs, 's1'), true);
assert.equal(canAccessDemoWorksheet(wsSnap, masterWs, 's3'), false); // excluded!
assert.equal(
  canAccessDemoWorksheet(
    {
      ...wsSnap,
      contentDistributions: [{ ...wave, publish_at: new Date(Date.now() + 3600_000).toISOString() }],
    },
    masterWs,
    's1'
  ),
  false // scheduled in the future!
);

// 7. Weekly workload grid (T2..T7)
const grid = buildWeeklyWorkloadGrid(wsSnap, ['c1'], new Date('2026-12-24T10:00:00'));
assert.equal(grid.length, 6);
assert.equal(grid[0].dayLabel, 'T2');
assert.equal(grid[5].dayLabel, 'T7');

// 8. Worksheet Markdown paste without ## heading must NEVER auto-detect "Think Ahead" / pre_reading
const pastedWs = parseReadingBulkInput(
  '1. What is your favourite season?\n2. What do you do in summer?',
  { contentKind: 'worksheet' }
);
assert.equal(pastedWs.title, 'Phiếu bài tập mới');
assert.equal(pastedWs.level, '');
assert.equal(pastedWs.sections[0].title, 'Part 1');
assert.equal(pastedWs.sections[0].category, 'chapter_check');
assert.ok(!/think\s+ahead/i.test(pastedWs.sections[0].title));

console.log('✓ All worksheetDeliveryModel tests passed!');
