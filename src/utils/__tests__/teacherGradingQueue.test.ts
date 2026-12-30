import assert from 'node:assert/strict';
import type { WorkspaceSnapshot } from '../../types';
import { reconcileReviewedMap } from '../../services/modules/inboxReviewService';
import {
  decodeTeacherQueue,
  isMissingOrIncompatibleQueueRpcError,
} from '../../services/modules/teacherGradingQueue';
import {
  formatCompactWaitDurationVi,
  normalizeInboxSearchText,
} from '../inboxClassifier';

// A refresh parses a fresh object from storage. Only a changed entry should
// invalidate the queue, even when key order changes or a record is deleted.
const reviewed = { 'exam:1': 'first', 'reading:2': 'second' };
assert.equal(reconcileReviewedMap(reviewed, { 'reading:2': 'second', 'exam:1': 'first' }), reviewed);
const changes: Record<string, string>[] = [
  {}, { 'exam:1': 'first' }, { ...reviewed, 'exam:1': 'new' },
  { ...reviewed, 'exam:3': 'third' }, { 'exam:1': 'first', 'writing:2': 'second' },
];
for (const changed of changes) {
  assert.equal(reconcileReviewedMap(reviewed, changed), changed);
}

const workspace = {
  assignments: [], readingSections: [{ id: 'section', book_id: 'book' }], readingActivities: [],
} as unknown as WorkspaceSnapshot;
const base = {
  studentId: 'stu', studentName: 'Lan', reviewState: 'needs_manual_grading',
  isDemoStudent: false, isTestStudent: false, classIds: [], classNames: [], submittedAt: '2026-01-10T11:00:00Z',
};
const fixture = {
  counts: { all: 34, needs_action: 16 }, receipts: [], followups: [],
  pageIds: ['writing-2'], nextIds: ['reading-1'], byStudent: { stu: 17 },
  groups: [{ studentId: 'stu', studentName: 'Lan', classLabel: '', pendingCount: 16, ids: ['reading-1', 'writing-2'] }],
  items: [
    { ...base, id: 'writing-2', rawSubmissionId: '2', skill: 'writing', track: 'ielts', words: 230, band: 7 },
    { ...base, id: 'reading-1', rawSubmissionId: '1', skill: 'reading', track: 'general', sectionId: 'section',
      readingSubmission: { id: '1', section_id: 'section', status: 'submitted', answers: { a: { text: 'Hello world' } } } },
  ],
};

const queue = decodeTeacherQueue(fixture, workspace, new Map(), {});
if (queue.page.length !== 1 || queue.page[0].id !== 'writing-2' || queue.page[0].scoreLabel !== 'Band 7.0 · 230 từ') {
  throw new Error('Render just the page returned by Supabase');
}
if (queue.next[0].readingSection?.id !== 'section' || queue.next[0].firstUngradedActivityId !== 'a') {
  throw new Error('Next candidate must open a reading exercise beyond the current page');
}
if (queue.groupsByStudent[0].items[0] !== queue.next[0] || queue.groupsByStudent[0].pendingCount !== 16 ||
    queue.pendingCountByStudentId.get('stu') !== 17 || queue.counts.all !== 34) {
  throw new Error('Preserve SQL ordering, issue counts and totals independent of the page');
}
let rejected = false;
try {
  decodeTeacherQueue({ ...fixture, pageIds: ['missing'] }, workspace, new Map(), {});
} catch {
  rejected = true;
}
if (!rejected) throw new Error('An incomplete page must trigger retry instead of an empty inbox');

// Guard malformed listeningRedoRecord (task = null) & optional badges/nextIds without throwing
const safeQueue = decodeTeacherQueue(
  {
    ...fixture,
    nextIds: undefined,
    badges: undefined,
    items: [
      ...fixture.items,
      { ...base, id: 'listening_redo-3', rawSubmissionId: '3', skill: 'listening_redo', track: 'toeic', listeningRedoRecord: { task: null, submission: null } },
    ],
    pageIds: ['writing-2', 'listening_redo-3'],
  } as unknown as Parameters<typeof decodeTeacherQueue>[0],
  workspace,
  new Map(),
  {}
);
if (safeQueue.page.length !== 2 || safeQueue.next.length !== 0) {
  throw new Error('Malformed listeningRedoRecord or omitted nextIds should decode cleanly');
}
if (!isMissingOrIncompatibleQueueRpcError({ code: 'PGRST202' }) || !isMissingOrIncompatibleQueueRpcError({ status: 404 })) {
  throw new Error('Missing RPC detection must handle PGRST202 and 404');
}

// Partial reading flag, counts.partially_graded, supportsSearch & helpers
const partialQueue = decodeTeacherQueue(
  {
    ...fixture,
    supportsSearch: true,
    counts: {
      all: 34,
      needs_action: 16,
      needs_manual_grading: 5,
      needs_homework_review: 11,
      partially_graded: 1,
      waiting_student_redo: 0,
      reviewed_completed: 18,
    },
    items: [
      fixture.items[0],
      { ...fixture.items[1], partial: true },
    ],
  } as unknown as Parameters<typeof decodeTeacherQueue>[0],
  workspace,
  new Map(),
  {}
);
if (!partialQueue.supportsSearch || partialQueue.counts.partially_graded !== 1) {
  throw new Error('Queue must expose supportsSearch and counts.partially_graded');
}
if (!partialQueue.next[0].isPartial) {
  throw new Error('Reading row flagged partial must set isPartial = true');
}
if (normalizeInboxSearchText('  Đặng Minh Khôi  ') !== 'dang minh khoi') {
  throw new Error('normalizeInboxSearchText must strip Vietnamese diacritics and đ');
}
const eighteenDaysAgo = new Date(Date.now() - 18 * 86_400_000 - 3600_000).toISOString();
const compactWait = formatCompactWaitDurationVi(eighteenDaysAgo);
if (compactWait.label !== '18 ngày' || !compactWait.isUrgent) {
  throw new Error(`Expected "18 ngày" urgent, got ${JSON.stringify(compactWait)}`);
}
console.log('Server teacher queue pages, bell groups and advance candidates passed.');
