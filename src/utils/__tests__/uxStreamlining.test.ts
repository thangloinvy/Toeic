import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildQuickRedoZaloMessage,
  buildReadingRedoZaloMessage,
  buildTargetedRedoItemsFromErrors,
} from '../targetedRedoQuickBuilder';
import type { AssignmentRecord, ErrorBankRecord, QuestionRecord } from '../../types';

const makeError = (overrides: Partial<ErrorBankRecord> = {}): ErrorBankRecord => ({
  id: 'eb-1',
  student_id: 'stu-1',
  question_id: 'q-1',
  assignment_id: 'asg-1',
  part: 5,
  source_label: 'ETS Test 1 · Q101',
  question_text: 'The manager _____ the proposal yesterday.',
  options: { A: 'review', B: 'reviewed', C: 'reviewing', D: 'reviews' },
  selected_option: 'A',
  correct_option: 'B',
  explanation: 'Past simple is required for "yesterday".',
  error_tags: ['Tense'],
  teacher_note: '',
  status: 'new',
  consecutive_correct_count: 0,
  wrong_count: 1,
  visual_chunks: [],
  created_at: '2026-12-20T00:00:00Z',
  updated_at: '2026-12-20T00:00:00Z',
  ...overrides,
});

const makeAssignment = (overrides: Partial<AssignmentRecord> = {}): AssignmentRecord =>
  ({
    id: 'asg-1',
    title: 'Đề luyện tập Part 5 & 7',
    code: 'DEMO01',
    part: 5,
    created_at: '2026-12-01T00:00:00Z',
    ...overrides,
  }) as AssignmentRecord;

const makeQuestion = (overrides: Partial<QuestionRecord> = {}): QuestionRecord =>
  ({
    id: 'q-1',
    assignment_id: 'asg-1',
    order_index: 1,
    part: 5,
    question_text: 'The manager _____ the proposal yesterday.',
    options: { A: 'review', B: 'reviewed', C: 'reviewing', D: 'reviews' },
    correct_option: 'B',
    explanation: 'Past simple is required for "yesterday".',
    ...overrides,
  }) as QuestionRecord;

// 1. buildTargetedRedoItemsFromErrors maps error_bank_id, question_id, options & passage fallback
{
  const errWithEmptyOptions = makeError({
    id: 'eb-p7',
    question_id: 'q-p7',
    part: 7,
    source_label: 'Reading Set · Q147',
    options: { A: '', B: '', C: '', D: '' },
    passage_text: null,
    question_text: '',
    explanation: '',
  });
  const linkedQ = makeQuestion({
    id: 'q-p7',
    assignment_id: 'asg-1',
    part: 7,
    passage_text: 'Notice: Office hours will change next Monday.',
    question_text: 'When will office hours change?',
    options: { A: 'Today', B: 'Next Monday', C: 'Friday', D: 'Next month' },
    correct_option: 'B',
    explanation: 'Stated in the first sentence.',
  });

  const items = buildTargetedRedoItemsFromErrors({
    selectedErrors: [makeError(), errWithEmptyOptions],
    allAssignments: [makeAssignment()],
    allQuestions: [makeQuestion(), linkedQ],
  });

  assert.equal(items.length, 2);
  assert.equal(items[0].error_bank_id, 'eb-1');
  assert.equal(items[0].question_id, 'q-1');
  assert.equal(items[0].can_shuffle, true);
  assert.equal(items[0].correct_option, 'B');
  assert.equal(items[0].original_wrong_option, 'A');

  assert.equal(items[1].error_bank_id, 'eb-p7');
  assert.equal(items[1].question_id, 'q-p7');
  assert.equal(items[1].passage_text, 'Notice: Office hours will change next Monday.');
  assert.equal(items[1].question_text, 'When will office hours change?');
  assert.equal(items[1].options.B, 'Next Monday');
  assert.equal(items[1].explanation, 'Stated in the first sentence.');
}

// 2. buildTargetedRedoItemsFromErrors locks shuffle when option references another option
{
  const lockedErr = makeError({
    id: 'eb-lock',
    question_id: 'q-lock',
    options: { A: 'Option 1', B: 'Option 2', C: 'Both A and B', D: 'None of the above' },
  });
  const items = buildTargetedRedoItemsFromErrors({
    selectedErrors: [lockedErr],
    allAssignments: [makeAssignment()],
    allQuestions: [],
  });
  assert.equal(items[0].can_shuffle, false);
  assert.ok(items[0].shuffle_lock_reason);
}

// 3. buildQuickRedoZaloMessage includes student name, score, redo title, count, dueAt, PIN, hubUrl
{
  const msg = buildQuickRedoZaloMessage({
    studentName: 'Ngọc',
    studentPin: '6517',
    assignmentTitle: 'ETS Test 1 - Part 5',
    redoTaskTitle: 'Làm lại 4 câu sai — Ngọc',
    itemCount: 4,
    scoreCorrect: 6,
    scoreTotal: 10,
    dueAt: '2026-12-22T15:00:00Z',
    hubUrl: 'https://fluencycoach.vercel.app/student',
    shuffleOptions: true,
  });
  assert.ok(msg.includes('Ngọc'));
  assert.ok(msg.includes('ETS Test 1 - Part 5'));
  assert.ok(msg.includes('6/10 câu đúng (60%)'));
  assert.ok(msg.includes('Làm lại 4 câu sai — Ngọc'));
  assert.ok(msg.includes('4 câu, đã đảo thứ tự A-D'));
  assert.ok(msg.includes('Hạn hoàn thành:'));
  assert.ok(msg.includes('PIN: 6517'));
  assert.ok(msg.includes('https://fluencycoach.vercel.app/student'));
}

// 4. buildQuickRedoZaloMessage omits optional score/dueAt/PIN cleanly
{
  const msg = buildQuickRedoZaloMessage({
    studentName: 'Phúc',
    assignmentTitle: 'Reading Set A',
    redoTaskTitle: 'Sửa lỗi Part 7',
    itemCount: 2,
    hubUrl: 'https://fluencycoach.vercel.app/student',
  });
  assert.ok(!msg.includes('Kết quả:'));
  assert.ok(!msg.includes('Hạn hoàn thành:'));
  assert.ok(!msg.includes('PIN:'));
}

// 5. buildReadingRedoZaloMessage truncates long feedback > 220 chars and includes metadata
{
  const longNote = 'A'.repeat(250);
  const msg = buildReadingRedoZaloMessage({
    studentName: 'Huy',
    studentPin: '1234',
    bookTitle: 'Robin Hood',
    sectionTitle: 'Chapter 1',
    feedback: longNote,
    hubUrl: 'https://fluencycoach.vercel.app/student',
  });
  assert.ok(msg.includes('Huy'));
  assert.ok(msg.includes('Robin Hood · Chapter 1'));
  assert.ok(msg.includes(`${'A'.repeat(217)}...`));
  assert.ok(!msg.includes('A'.repeat(221)));
  assert.ok(msg.includes('PIN: 1234'));
  assert.ok(msg.includes('https://fluencycoach.vercel.app/student'));
}

// 6. Source/contract guards across all 3 UX streamlining waves
{
  const studentHubSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/student/StudentTodayView.tsx'),
    'utf8'
  );
  assert.ok(studentHubSrc.includes('today-feedback-strip'));
  const perfIdx = studentHubSrc.indexOf('id="student-today-performance"');
  assert.ok(perfIdx > -1, 'Missing student-today-performance collapsible section');
  const perfSection = studentHubSrc.slice(perfIdx);
  const perfCloseIdx = perfSection.indexOf('</details>');
  assert.ok(perfCloseIdx > -1);
  const insidePerf = perfSection.slice(0, perfCloseIdx);
  assert.ok(insidePerf.includes('<StudyCoach'), 'StudyCoach should live inside collapsed performance details');
  assert.ok(insidePerf.includes('<CompactJourneyBar'), 'CompactJourneyBar should live inside collapsed performance details');

  const reportSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/teacher/SubmissionReportView.tsx'),
    'utf8'
  );
  assert.ok(reportSrc.includes('handleQuickAssignRedo'));
  assert.ok(reportSrc.includes('handleCopyPendingRedoZalo'));

  const inboxSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/teacher/inbox/UnifiedGradingInbox.tsx'),
    'utf8'
  );
  assert.ok(inboxSrc.includes('onQuickAssignRedoAndAdvance'));
  assert.ok(inboxSrc.includes('copyZalo'));

  const errorBankSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/teacher/TeacherErrorBankTab.tsx'),
    'utf8'
  );
  assert.ok(errorBankSrc.includes("setIndividualSubView('questions')"));
  assert.ok(errorBankSrc.includes('advancedFiltersOpen'));
}

console.log('✓ uxStreamlining.test.ts: All quick-redo builder, Zalo copy & 3-wave UX contract checks passed!');
