import { buildUnifiedStudentTasks } from '../studentUnifiedTasks';
import { contentLibraryDomain } from '../../services/modules/contentLibraryService';
import { effectiveExamElapsed, examAudienceIndex, examDelivery } from '../studentDelivery';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isReadingDraftReviewOnly,
  isReadingSubmissionCompletedByStudent,
  isReadingTeacherCompleted,
  resolveExamProgressStatus,
  resolveReadingMatrixProgressStatus,
} from '../progressStatusHelpers';
import { computeAssignmentStudentProgress } from '../../services/modules/classTrackService';
import {
  computeWaveTrackingCounts,
  computeWorksheetStudentStatuses,
} from '../worksheetDeliveryModel';
import {
  demoGetStudentReadingBooks,
  demoLoginStudentHub,
  demoStartStudentExam,
  demoSubmitStudentExam,
  demoReviewReadingSubmission,
  saveDemoSnapshot,
  demoSaveStudentReadingSection,
  loadDemoSnapshot,
  resetDemoSnapshot,
} from '../../services/demoStore';
import type { ContentDistributionRecord } from '../../types/library';
import type { ReadingBookRecord, WorkspaceSnapshot } from '../../types';

// 1. Exam progress status resolution
assert.equal(resolveExamProgressStatus(null), 'not_started');
assert.equal(
  resolveExamProgressStatus({ status: 'submitted', teacher_reviewed_at: null, teacher_feedback: null }),
  'submitted_pending'
);
assert.equal(
  resolveExamProgressStatus({ status: 'reviewed', teacher_reviewed_at: null, teacher_feedback: null }),
  'completed'
);
assert.equal(
  resolveExamProgressStatus({
    status: 'submitted',
    teacher_reviewed_at: '2026-12-27T01:00:00Z',
    teacher_feedback: null,
  }),
  'completed'
);
assert.equal(
  resolveExamProgressStatus({
    status: 'submitted',
    teacher_reviewed_at: null,
    teacher_feedback: 'Làm tốt lắm!',
  }),
  'completed'
);
assert.equal(
  resolveExamProgressStatus(
    { status: 'submitted', teacher_reviewed_at: null, teacher_feedback: null },
    '2026-12-27T01:00:00Z'
  ),
  'completed'
);
assert.equal(
  resolveExamProgressStatus({
    status: 'needs_redo',
    teacher_reviewed_at: '2026-12-27T01:00:00Z',
    teacher_feedback: 'Sửa lại câu 3',
  }),
  'needs_redo'
);

// 2. Reading / worksheet matrix status resolution
assert.equal(resolveReadingMatrixProgressStatus(null, { needsTeacher: true }), 'not_started');
assert.equal(
  resolveReadingMatrixProgressStatus(
    { status: 'in_progress', grading_status: 'auto_graded' },
    { needsTeacher: false }
  ),
  'not_started'
);
assert.equal(
  resolveReadingMatrixProgressStatus(
    { status: 'in_progress', submitted_at: '2026-12-27T00:30:00Z', grading_status: 'pending_review' },
    { needsTeacher: true }
  ),
  'submitted_pending'
);
// Auto-only submitted counts as completed in matrix
assert.equal(
  resolveReadingMatrixProgressStatus(
    { status: 'submitted', grading_status: 'auto_graded' },
    { needsTeacher: false }
  ),
  'completed'
);
// Open submitted with no teacher review stays submitted_pending
assert.equal(
  resolveReadingMatrixProgressStatus(
    { status: 'submitted', grading_status: 'pending_review' },
    { needsTeacher: true }
  ),
  'submitted_pending'
);
// Draft save (migration 079) with draft feedback MUST stay submitted_pending
const draftSub = {
  status: 'submitted',
  grading_status: 'pending_review',
  teacher_feedback: 'Đang chấm dở...',
  reviewed_at: null,
  teacher_reviewed_at: null,
};
assert.equal(isReadingDraftReviewOnly(draftSub), true);
assert.equal(isReadingTeacherCompleted(draftSub, { needsTeacher: true }), false);
assert.equal(resolveReadingMatrixProgressStatus(draftSub, { needsTeacher: true }), 'submitted_pending');
// Published grade MUST be completed even if status remained 'submitted' or reverted to 'in_progress'
assert.equal(
  resolveReadingMatrixProgressStatus(
    {
      status: 'submitted',
      grading_status: 'teacher_graded',
      teacher_reviewed_at: '2026-12-27T01:00:00Z',
    },
    { needsTeacher: true }
  ),
  'completed'
);
assert.equal(
  resolveReadingMatrixProgressStatus(
    {
      status: 'in_progress',
      grading_status: 'teacher_graded',
      reviewed_at: '2026-12-27T01:00:00Z',
      teacher_reviewed_at: '2026-12-27T01:00:00Z',
    },
    { needsTeacher: true }
  ),
  'completed'
);
assert.equal(
  resolveReadingMatrixProgressStatus(
    {
      status: 'submitted',
      grading_status: 'pending_review',
      teacher_item_notes: { __section_reviewed_at: '2026-12-27T01:00:00Z' },
    },
    { needsTeacher: true }
  ),
  'completed'
);
assert.equal(
  resolveReadingMatrixProgressStatus(
    {
      status: 'submitted',
      grading_status: 'pending_review',
    },
    { needsTeacher: true, localReviewedAt: '2026-12-27T01:00:00Z' }
  ),
  'completed'
);
assert.equal(resolveReadingMatrixProgressStatus({
  status: 'submitted', grading_status: 'pending_review', submitted_at: '2026-12-27T02:00:00Z',
}, { needsTeacher: true, localReviewedAt: '2026-12-27T01:00:00Z' }), 'submitted_pending');
// Redo requested vs resubmitted
assert.equal(
  resolveReadingMatrixProgressStatus(
    {
      status: 'reviewed',
      grading_status: 'teacher_graded',
      teacher_reviewed_at: '2026-12-27T01:00:00Z',
      teacher_item_notes: { __meta_workflow: { redo_required: true } },
    },
    { needsTeacher: true }
  ),
  'needs_redo'
);
assert.equal(
  resolveReadingMatrixProgressStatus(
    {
      status: 'submitted',
      grading_status: 'pending_review',
      teacher_item_notes: { __meta_workflow: { redo_required: true } },
    },
    { needsTeacher: true }
  ),
  'submitted_pending'
);

// 3. Student completion counter helper (TeacherReadingTab & DiagnosticReport)
assert.equal(isReadingSubmissionCompletedByStudent({ status: 'in_progress' }), false);
assert.equal(
  isReadingSubmissionCompletedByStudent({
    status: 'in_progress',
    teacher_reviewed_at: '2026-12-27T01:00:00Z',
  }),
  true
);
assert.equal(
  isReadingSubmissionCompletedByStudent({
    status: 'in_progress',
    grading_status: 'teacher_graded',
  }),
  true
);
assert.equal(
  isReadingSubmissionCompletedByStudent({
    status: 'in_progress',
    submitted_at: '2026-12-27T00:30:00Z',
  }),
  true
);

// 4. classTrackService.computeAssignmentStudentProgress honors teacher_reviewed_at & teacher_feedback
const prog = computeAssignmentStudentProgress(
  { id: 'a1', due_at: '2025-01-01T00:00:00Z' },
  's1',
  [
    {
      id: 'sub1',
      assignment_id: 'a1',
      student_id: 's1',
      score_correct: 8,
      score_total: 10,
      total_seconds: 120,
      tab_switch_count: 0,
      started_at: '2026-12-26T23:58:00Z',
      time_log_by_part: {},
      submitted_at: '2026-12-27T00:00:00Z',
      status: 'submitted',
      teacher_reviewed_at: '2026-12-27T01:00:00Z',
    },
  ],
  Date.parse('2026-12-27T02:00:00Z')
);
assert.equal(prog.status, 'completed');
assert.equal(prog.isOverdue, false);

// 5. worksheetDeliveryModel treats teacher-graded rows as submitted/completed (not needs_grading/opened)
const wsBook: ReadingBookRecord = {
  id: 'ws-1',
  title: 'Worksheet 1',
  author: '',
  level: 'B1',
  description: '',
  cover_url: null,
  status: 'published',
  assigned_student_ids: ['s1'],
  created_at: '2026-12-20T00:00:00Z',
};
const wsSnap: WorkspaceSnapshot = {
  folders: [],
  students: [
    {
      id: 's1',
      name: 'An',
      pin_code: '123456',
      current_listening: 300,
      current_reading: 300,
      target_score: 650,
      created_at: '2026-12-01T00:00:00Z',
    },
  ],
  assignments: [
    {
      id: 'ex-1',
      code: 'EX1',
      title: 'Exam 1',
      type: 'mini_test',
      track: 'toeic',
      time_limit_minutes: 15,
      show_result_immediately: true,
      student_id: null,
      target_class_ids: [],
      assigned_student_ids: ['s1'],
      status: 'published',
      created_at: '2026-12-20T00:00:00Z',
    },
  ],
  questions: [],
  submissions: [
    {
      id: 'ex-sub-1',
      assignment_id: 'ex-1',
      student_id: 's1',
      score_correct: 9,
      score_total: 10,
      total_seconds: 300,
      tab_switch_count: 0,
      started_at: '2026-12-24T23:55:00Z',
      time_log_by_part: {},
      submitted_at: '2026-12-25T00:00:00Z',
      status: 'submitted',
      teacher_feedback: 'Rất tốt!',
    },
  ],
  submissionAnswers: [],
  errorBank: [],
  vocabCards: [],
  vocabLibrary: [],
  checkpoints: [],
  readingBooks: [wsBook],
  readingSections: [
    { id: 'sec-1', book_id: 'ws-1', category: 'chapter_check', title: 'Part 1', sort_order: 1, is_unlocked: true },
  ],
  readingSubmissions: [
    {
      id: 'rsub-1',
      student_id: 's1',
      book_id: 'ws-1',
      section_id: 'sec-1',
      answers: {},
      auto_score: 5,
      auto_total: 5,
      status: 'in_progress',
      grading_status: 'teacher_graded',
      time_spent_seconds: 120,
      teacher_feedback: 'Đã chấm xong',
      teacher_item_notes: {},
      submitted_at: '2026-12-25T00:00:00Z',
      reviewed_at: '2026-12-25T01:00:00Z',
      teacher_reviewed_at: '2026-12-25T01:00:00Z',
      updated_at: '2026-12-25T01:00:00Z',
    },
  ],
};
const wsStatuses = computeWorksheetStudentStatuses(wsSnap, wsBook, [], Date.parse('2026-12-27T00:00:00Z'));
assert.equal(wsStatuses.get('s1'), 'submitted');
const exWave: ContentDistributionRecord = {
  id: 'w-ex',
  teacher_id: 't1',
  source_kind: 'assignment',
  source_id: 'ex-1',
  target_class_ids: [],
  assigned_student_ids: ['s1'],
  label: 'Wave 1',
  due_at: null,
  status: 'published',
  notes: null,
  created_at: '2026-12-20T00:00:00Z',
  updated_at: '2026-12-20T00:00:00Z',
};
const exWaveCounts = computeWaveTrackingCounts(wsSnap, exWave, Date.parse('2026-12-27T00:00:00Z'));
assert.equal(exWaveCounts.submitted, 1);
assert.equal(exWaveCounts.needs_grading, 0);

// An older unreviewed attempt must not put a completed student back in the queue.
wsSnap.submissions.unshift({
  ...wsSnap.submissions[0], id: 'old', teacher_feedback: null, submitted_at: '2026-12-25T01:00:00+07:00',
});
assert.equal(computeWaveTrackingCounts(wsSnap, exWave).needs_grading, 0);
const opens = Date.parse('2026-12-27T00:00:00Z');
const due = opens + 3600000;
const wave: ContentDistributionRecord = {
  ...exWave, publish_at: new Date(opens).toISOString(), due_at: new Date(due).toISOString(),
  assigned_student_ids: ['s1','s2'], excluded_student_ids: ['s2'],
  exam_rules: { maxAttempts: 1, timeLimitMinutes: 7, allowPause: false, allowLateSubmit: false,
    answerRevealPolicy: 'after_due', autoCloseAtDue: true },
};
const source = { ...wsSnap.assignments[0], assigned_student_ids: [], wave_only: true };
const scheduled = { ...wsSnap, contentDistributions: [wave] };
assert.equal(examDelivery(scheduled, source, 's1', opens - 1).assigned, false);
assert.equal(examDelivery(scheduled, source, 's2', opens).assigned, false);
assert.equal(examDelivery(wsSnap, source, 's1', opens).openLink, false);
assert.equal(examDelivery(scheduled, { ...source, wave_only: false, assigned_student_ids: ['s3'] }, 's3', opens).assigned, true);
assert.equal(examAudienceIndex(scheduled, opens - 1).get(source.id)?.size, 0);
assert.deepEqual([...examAudienceIndex(scheduled, opens).get(source.id)!], [['s1', wave.due_at]]);
const active = examDelivery(scheduled, source, 's1', opens);
assert.equal(active.assigned, true);
assert.equal(active.assignment.time_limit_minutes, 7);
assert.equal(active.assignment.due_at, wave.due_at);
assert.equal(active.assignment.show_result_immediately, false);
assert.equal(effectiveExamElapsed(20, wave.publish_at!, active.assignment.allow_pause, opens + 30000), 30);
assert.equal(effectiveExamElapsed(20, wave.publish_at!, true, opens + 30000), 20);
active.checkAttempt();
const closed = examDelivery(scheduled, source, 's1', due);
assert.equal(closed.assignment.show_result_immediately, true);
assert.throws(closed.checkAttempt, /hết hạn/);
scheduled.submissions = [{ ...wsSnap.submissions[0], distribution_id: wave.id }];
assert.throws(examDelivery(scheduled, source, 's1', opens).checkAttempt, /hết số lượt/);
scheduled.submissions[0].status = 'needs_redo';
examDelivery(scheduled, source, 's1', opens).checkAttempt();

// 6. Only an unchanged submission can retain an existing review.
const store = new Map<string, string>();
(globalThis as unknown as { window?: unknown; localStorage?: Storage }).window = {};
(globalThis as unknown as { localStorage?: Storage }).localStorage = {
  get length() {
    return store.size;
  },
  clear: () => store.clear(),
  getItem: (k: string) => store.get(k) ?? null,
  key: (i: number) => Array.from(store.keys())[i] ?? null,
  removeItem: (k: string) => {
    store.delete(k);
  },
  setItem: (k: string, v: string) => {
    store.set(k, v);
  },
};
resetDemoSnapshot();
const snap = loadDemoSnapshot();
const stu = snap.students[0];
const book = snap.readingBooks?.[0];
const sec = snap.readingSections?.find((s) => s.book_id === book?.id);
assert.ok(stu && book && sec, 'Demo fixture must have student, book, and section');

const firstSubmit = demoSaveStudentReadingSection({
  pin: stu.pin_code,
  bookId: book.id,
  sectionId: sec.id,
  answers: {},
  status: 'submitted',
  timeSpentSeconds: 60,
});
const graded = demoReviewReadingSubmission({
  submissionId: firstSubmit.id,
  teacherFeedback: 'Xuất sắc!',
  teacherItemNotes: { __meta_workflow: { redo_required: false } },
  gradingStatus: 'teacher_graded',
  redoRequired: false,
});
assert.equal(graded.status, 'reviewed');

assert.throws(() => demoSaveStudentReadingSection({
  pin: stu.pin_code,
  bookId: book.id,
  sectionId: sec.id,
  answers: { stale: { text: 'old draft' } },
  status: 'in_progress',
  timeSpentSeconds: 90,
}), /Bài đã được nộp/);
const afterAutoSave = loadDemoSnapshot().readingSubmissions!.find(s => s.id === graded.id)!;
assert.equal(afterAutoSave.status, 'reviewed');
assert.equal(afterAutoSave.grading_status, 'teacher_graded');
assert.deepEqual(afterAutoSave.answers, graded.answers);

assert.throws(() => demoSaveStudentReadingSection({
  pin: stu.pin_code, bookId: book.id, sectionId: sec.id, status: 'submitted',
  expectedVersion: '2020-01-01T00:00:00.000Z', answers: {}, timeSpentSeconds: 100,
}), /phiên khác/);
const afterNonRedoSubmit = demoSaveStudentReadingSection({
  expectedVersion: graded.updated_at,
  pin: stu.pin_code,
  bookId: book.id,
  sectionId: sec.id,
  answers: {},
  status: 'submitted',
  timeSpentSeconds: 100,
});
assert.equal(afterNonRedoSubmit.status, 'reviewed');
assert.equal(afterNonRedoSubmit.grading_status, 'teacher_graded');

const revised = demoSaveStudentReadingSection({
  expectedVersion: afterNonRedoSubmit.updated_at,
  pin: stu.pin_code, bookId: book.id, sectionId: sec.id,
  answers: { essay: { text: 'A new answer' } }, status: 'submitted', timeSpentSeconds: 110,
});
assert.equal(revised.status, 'submitted');
assert.equal(revised.reviewed_at, null);
assert.equal(revised.teacher_feedback, null);
assert.deepEqual(revised.manual_evaluations, {});
assert.equal(loadDemoSnapshot().readingRevisions?.at(-1)?.teacher_feedback, 'Xuất sắc!');

// When teacher explicitly requested redo, student submitting rewrite moves back to 'submitted'
const redoGraded = demoReviewReadingSubmission({
  submissionId: firstSubmit.id,
  teacherFeedback: 'Sửa lại nhé!',
  teacherItemNotes: { __meta_workflow: { redo_required: true } },
  gradingStatus: 'teacher_graded',
  redoRequired: true,
});
assert.equal(redoGraded.status, 'reviewed');
const afterRedoResubmit = demoSaveStudentReadingSection({
  pin: stu.pin_code,
  bookId: book.id,
  sectionId: sec.id,
  answers: revised.answers,
  status: 'submitted',
  timeSpentSeconds: 120,
});
assert.equal(afterRedoResubmit.status, 'submitted');
assert.equal(afterRedoResubmit.grading_status, 'pending_review');

localStorage.setItem('toeic_cbt_force_demo', 'true');
const data = loadDemoSnapshot();
const [learner, other] = data.students.filter(s => !s.is_test_student && !s.is_demo_account);
const base = { ...wsSnap.assignments[0], id: 'direct', assigned_student_ids: [learner.id] };
data.assignments.push(base, { ...base, id: 'waves', code: 'WAVES', status: 'draft', assigned_student_ids: [] });
const sheet = { ...book, id: 'sheet', content_kind: 'worksheet' as const, assigned_student_ids: [learner.id] };
data.readingBooks!.push(sheet);
data.readingSections!.push({ ...sec, id: 'open', book_id: sheet.id, is_unlocked: true },
  { ...sec, id: 'closed', book_id: sheet.id, is_unlocked: false });
data.readingSubmissions!.push({ ...afterRedoResubmit, id: 'rewrite', section_id: 'open', book_id: sheet.id, student_id: learner.id });
saveDemoSnapshot(data);
const summary = demoGetStudentReadingBooks(learner.pin_code).find(row => row.book.id === sheet.id)!;
assert.equal(summary.total_sections, 1);
assert.equal(summary.redo_sections, 0);
const tasks = buildUnifiedStudentTasks({ assignments: [], writingTasks: [], structureClinics: [],
  speakingTasks: [], speedTasks: [], speedAttempts: [], readingBooks: [{ ...summary, due_at: wave.due_at,
    section_progress: summary.section_progress.map(row => ({ ...row, grading_status: undefined })) }] });
assert.equal(tasks.tasks[0].status, 'submitted_pending');
assert.equal(tasks.tasks[0].dueAt, wave.due_at);
const publish = (source_id: string, status: 'draft' | 'published') =>
  contentLibraryDomain.upsertContentDistribution('demo-teacher', {
    source_kind: 'assignment', source_id, assigned_student_ids: [other.id], target_class_ids: [],
    label: 'New wave', status,
  });
await publish(base.id, 'draft');
const sees = (pin: string, id: string) => demoLoginStudentHub(pin).assignments.some(a => a.id === id);
assert.ok(sees(learner.pin_code, base.id));
assert.ok(!sees(other.pin_code, base.id));
const additional = await publish(base.id, 'published');
assert.ok(sees(learner.pin_code, base.id) && sees(other.pin_code, base.id));
await contentLibraryDomain.deleteContentDistribution(additional);
assert.ok(sees(learner.pin_code, base.id) && !sees(other.pin_code, base.id));
const only = await publish('waves', 'published');
assert.ok(sees(other.pin_code, 'waves'));
const timed = await contentLibraryDomain.upsertContentDistribution('demo-teacher', {
  ...only, due_at: new Date(Date.now() + 60000).toISOString(), exam_rules: wave.exam_rules,
});
const submission = {
  code: 'WAVES', pin: other.pin_code, startedAt: new Date().toISOString(), totalSeconds: 2,
  tabSwitchCount: 0, timeLogByPart: {}, answers: [], clientAttemptId: 'retry-safe',
};
const accepted = demoSubmitStudentExam(submission);
assert.equal(accepted.show_result_immediately, false);
assert.equal(demoStartStudentExam('WAVES', other.pin_code).previous_result?.show_result_immediately, false);
await contentLibraryDomain.upsertContentDistribution('demo-teacher', {
  ...timed, due_at: new Date(Date.now() - 1000).toISOString(),
});
const readOnly = demoStartStudentExam('WAVES', other.pin_code);
assert.ok(readOnly.attempt_block);
assert.equal(readOnly.questions.length, 0);
assert.equal(readOnly.previous_result?.submission_id, accepted.submission_id);
assert.equal(readOnly.previous_result?.show_result_immediately, true);
assert.equal(demoSubmitStudentExam(submission).idempotent_replay, true);
assert.throws(() => demoSubmitStudentExam({ ...submission, clientAttemptId: 'new' }), /hết hạn/);
await contentLibraryDomain.deleteContentDistribution(only);
assert.ok(!sees(other.pin_code, 'waves'));
assert.equal(examAudienceIndex(loadDemoSnapshot()).get('waves')?.size, 0);

// 7. Static checks for migration 085
const sql085 = fs.readFileSync(
  path.resolve(process.cwd(), 'supabase/migrations/085_fix_teacher_progress_tracking_status.sql'),
  'utf8'
);
assert.match(sql085, /public\.save_student_reading_section\(/);
assert.match(sql085, /public\.get_teacher_student_activity_detail\(/);
assert.match(sql085, /__meta_workflow.*redo_required/);
assert.match(sql085, /notify pgrst,\s*'reload schema'/i);

console.log('✓ All progressStatusHelpers & reviewed-state protection tests passed!');
