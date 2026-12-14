import type { WorkspaceSnapshot } from '../../types';
import { decodeTeacherQueue } from '../../services/modules/teacherGradingQueue';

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
console.log('Server teacher queue pages, bell groups and advance candidates passed.');
