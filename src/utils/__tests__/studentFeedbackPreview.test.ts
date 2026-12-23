import assert from 'node:assert/strict';
import type { ReadingActivityRecord, ReadingSubmissionRecord } from '../../types';
import { setQuestionFeedback } from '../readingFeedbackCodec';
import { buildStudentFeedbackPreview } from '../studentFeedbackPreview';

console.log('Running studentFeedbackPreview.test.ts...');

const activities: ReadingActivityRecord[] = [
  {
    id: 'act-auto',
    section_id: 'sec-1',
    title: 'Exercise 1 (Quiz)',
    instruction: 'Choose the best answer.',
    activity_type: 'multiple_choice',
    grading_mode: 'auto',
    sort_order: 1,
    payload: { questions: [] },
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  } as unknown as ReadingActivityRecord,
  {
    id: 'act-sa',
    section_id: 'sec-1',
    title: 'Exercise 3 (Research)',
    instruction: 'Answer in full sentences.',
    activity_type: 'short_answer',
    grading_mode: 'manual',
    sort_order: 2,
    teacher_reference: 'Internal grading rubric note — do not expose',
    payload: {
      questions: [
        { id: 'q1', prompt: 'How long has she lived there?', sample_answer: 'Five years.' },
        { id: 'q2', prompt: 'Why is it famous?' },
      ],
    },
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  } as unknown as ReadingActivityRecord,
];

const submission: ReadingSubmissionRecord = {
  id: 'sub-1',
  student_id: 'stu-1',
  book_id: 'book-1',
  section_id: 'sec-1',
  answers: {
    'act-sa': {
      responses: {
        q1: 'She have been living here for five years.',
        q2: 'Because of immigration history.',
      },
    },
  },
  auto_score: 4,
  auto_total: 4,
  status: 'submitted',
  grading_status: 'pending_review',
  manual_evaluations: {},
  time_spent_seconds: 600,
  teacher_feedback: null,
  teacher_item_notes: {},
  submitted_at: '2026-12-20T00:00:00Z',
  reviewed_at: null,
  teacher_reviewed_at: null,
  updated_at: '2026-12-20T00:00:00Z',
};

let notes = {};
notes = setQuestionFeedback(notes, 'act-sa', 'q1', {
  corrected_sentence: 'She has been living here for five years.',
  comment: 'Chú ý chia thì động từ.',
  error_chips: ['Ngữ pháp'],
  redo_required: true,
});

const preview = buildStudentFeedbackPreview({
  studentName: 'Huy',
  bookTitle: 'Ellis Island',
  sectionTitle: 'Think Ahead',
  activities,
  submission,
  feedbackDraft: 'Bài làm tốt, em chú ý sửa câu 1 nhé!',
  itemNotesDraft: notes,
  manualEvaluations: { 'act-sa': { score: 8, max_score: 10, verdict: 'partial' } },
});

assert.equal(preview.scores.autoScore, 4);
assert.equal(preview.scores.autoTotal, 4);
assert.equal(preview.scores.manualItems.length, 1);
assert.equal(preview.scores.manualItems[0].score, 8);
assert.equal(preview.scores.manualItems[0].maxScore, 10);
assert.equal(preview.overallFeedback, 'Bài làm tốt, em chú ý sửa câu 1 nhé!');
assert.equal(preview.publishedQuestions.length, 1);
assert.equal(preview.publishedQuestions[0].correctedText, 'She has been living here for five years.');
assert.equal(preview.redoQuestions.length, 1);
assert.equal(preview.redoQuestions[0].questionLabel, 'Câu 1');
assert.equal(preview.visibleAnswerKeys.length, 2);
assert.equal(preview.hasHiddenTeacherReference, true);
assert.equal(preview.notificationPreview.title, 'Ellis Island · Think Ahead');
assert.equal(preview.notificationPreview.requiresRedo, true);
assert.ok(preview.notificationPreview.summaryPreview.includes('Bài làm tốt'));
assert.ok(preview.notificationPreview.note.includes('Lưu nháp sẽ không gửi'));

console.log('ALL studentFeedbackPreview TESTS PASSED!');
