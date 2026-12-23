import assert from 'node:assert/strict';
import {
  buildAutoActivityReviewSummary,
  buildReadingErrorChipSummary,
  formatPriorityReadingCta,
  parseChapterBlocksForComparison,
} from '../readingGradingStudioModel';
import { setQuestionFeedback } from '../readingFeedbackCodec';
import type { ReadingActivityRecord } from '../../types/reading';

console.log('Running readingGradingStudioModel.test.ts...');

// 1. Priority CTA shows exact continuing Exercise title when partially graded
assert.equal(
  formatPriorityReadingCta({
    isPartial: true,
    reviewState: 'needs_manual_grading',
    readingAudit: {
      state: 'partially_graded',
      isPending: true,
      answeredCount: 2,
      answeredOpenCount: 2,
      gradedOpenCount: 1,
      ungradedOpenCount: 1,
      ungradedPartTitles: ['Exercise 3'],
      ungradedActivityIds: ['a3'],
      parts: [],
    },
  }),
  'Tiếp tục Exercise 3'
);
assert.equal(
  formatPriorityReadingCta({
    isPartial: false,
    reviewState: 'needs_manual_grading',
  }),
  'Chấm bài tiếp theo'
);
assert.equal(
  formatPriorityReadingCta({
    isPartial: false,
    reviewState: 'needs_homework_review',
  }),
  'Kiểm tra bài tiếp theo'
);

// 2. Auto-graded True/False review table detects correct, incorrect, blank & perfect state
const tfAct: ReadingActivityRecord = {
  id: 'tf-1',
  section_id: 's1',
  sort_order: 1,
  title: 'Exercise 1',
  activity_type: 'true_false',
  grading_mode: 'auto',
  instruction: 'True or False?',
  payload: {
    items: [
      { id: 'q1', text: 'Ellis Island opened in 1892.' },
      { id: 'q2', text: 'It is in California.' },
      { id: 'q3', text: 'Millions passed through it.' },
    ],
  },
  answer_key: { q1: 'true', q2: 'false', q3: 'true' },
};

const partialTf = buildAutoActivityReviewSummary(tfAct, { q1: 'true', q2: 'true' });
assert.equal(partialTf.hasKey, true);
assert.equal(partialTf.correctCount, 1);
assert.equal(partialTf.incorrectCount, 1);
assert.equal(partialTf.blankCount, 1);
assert.equal(partialTf.isPerfect, false);
assert.equal(partialTf.rows[0].status, 'correct');
assert.equal(partialTf.rows[1].status, 'incorrect');
assert.equal(partialTf.rows[2].status, 'blank');

const perfectTf = buildAutoActivityReviewSummary(tfAct, { q1: 'true', q2: 'false', q3: 'true' });
assert.equal(perfectTf.isPerfect, true);
assert.equal(perfectTf.correctCount, 3);

// 3. Chapter comparison block parser splits headings, paragraphs, intact images & counts keyword hits
const chapterBlocks = parseChapterBlocksForComparison(
  '# Chapter 3\n\nEllis Island welcomed immigrants to New York.\n\n![Harbor](https://example.com/harbor.png)\n\nOver 12 million people arrived at Ellis Island.',
  'Ellis Island'
);
assert.equal(chapterBlocks.length, 4);
assert.equal(chapterBlocks[0].kind, 'heading');
assert.equal(chapterBlocks[1].matchCount, 1);
assert.equal(chapterBlocks[2].kind, 'image');
assert.equal(chapterBlocks[2].imageUrl, 'https://example.com/harbor.png');
assert.equal(chapterBlocks[3].matchCount, 1);

// 4. Error chip summary aggregates cleanly
let sampleNotes = setQuestionFeedback({}, 'a1', 'q1', { error_chips: ['Ngữ pháp', 'Từ vựng'], comment: '' });
sampleNotes = setQuestionFeedback(sampleNotes, 'a1', 'q2', { error_chips: ['Ngữ pháp'], comment: '' });
const chipSummary = buildReadingErrorChipSummary(sampleNotes, [
  { activityId: 'a1', itemKey: 'q1', itemIdx: 0 },
  { activityId: 'a1', itemKey: 'q2', itemIdx: 1 },
]);
assert.deepEqual(chipSummary, [
  { label: 'Ngữ pháp', count: 2 },
  { label: 'Từ vựng', count: 1 },
]);

console.log('ALL readingGradingStudioModel TESTS PASSED!');
