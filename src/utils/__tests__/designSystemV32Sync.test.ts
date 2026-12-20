import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { examReviewBreakdown } from '../../components/student/examResultReview';
import type { StudentSubmissionResult } from '../../types';

type ReviewItem = StudentSubmissionResult['review_items'][number];

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

console.log('Running designSystemV32Sync.test.ts...');

const makeReviewItem = (overrides: Partial<ReviewItem>): ReviewItem => ({
  question_id: 'q-default',
  order_index: 1,
  part: 5,
  source_label: 'Test',
  question_text: 'Sample question',
  options: { A: 'a', B: 'b', C: 'c', D: 'd' },
  selected_option: 'A',
  correct_option: 'A',
  is_correct: true,
  is_lucky_guess: false,
  explanation: '',
  ...overrides,
});

// 1. examReviewBreakdown separates correct, needsFix, and pending manual short-answer items
{
  const items: ReviewItem[] = [
    makeReviewItem({ question_id: 'q1', is_correct: true, selected_option: 'A' }),
    makeReviewItem({ question_id: 'q2', is_correct: true, selected_option: 'B' }),
    makeReviewItem({ question_id: 'q3', is_correct: false, selected_option: 'C' }),
    makeReviewItem({ question_id: 'q4', is_correct: false, selected_option: '' }),
    makeReviewItem({
      question_id: 'q5',
      is_correct: false,
      question_format: 'short_answer',
      text_answer: 'My draft answer waiting for teacher',
      accepted_answers: [],
    }),
  ];
  const breakdown = examReviewBreakdown(items, 5);
  assert.deepEqual(breakdown, { correct: 2, needsFix: 2, pending: 1, total: 5 });
  assert.equal(examReviewBreakdown(items, 4), null);
  console.log('✓ Test 1 passed: examReviewBreakdown isolates pending manual grading items');
}

// 2. Design System v4.x CSS tokens and utility classes (superset of v3.2 roles)
{
  const atelierCss = read('src/styles/atelier.css');
  for (const token of [
    '--atelier-border-input: #788398',
    '--atelier-border-indigo-soft: #C7D2FE',
    '--atelier-bookmark-ribbon: #B52745',
    '--atelier-discovery-night: #071D26',
    '--atelier-discovery-gold: #FFDA79',
    '--fc-explore-canvas: #071D26',
    '--fc-explore-gold: #FFDA79',
    '--fc-study-primary: #4F52C8',
    '--fc-study-selected: #EEEDFF',
    '--fc-study-success: #168260',
    '--fc-study-error: #AF3047',
    '--fc-study-pending: #85520A',
    '.atelier-reading-prose',
    '.atelier-reading-quote',
    '.atelier-bookmark-ribbon',
    '.atelier-bookmark-ribbon--explore',
    '.atelier-kbd',
  ]) {
    assert.ok(atelierCss.includes(token), `Missing v4.x token/utility: ${token}`);
  }
  console.log('✓ Test 2 passed: atelier.css includes all v4.x tokens and utilities');
}

// 3. Button sizes aligned to Figma v3.2 (36 / 44 / 48) + accent/caution variants
{
  const buttonSrc = read('src/components/ui/button.tsx');
  assert.ok(buttonSrc.includes('h-9 gap-1.5'), 'Button sm must be 36px (h-9)');
  assert.ok(buttonSrc.includes('h-11 px-4'), 'Button default must be 44px (h-11)');
  assert.ok(buttonSrc.includes('h-12 rounded-xl'), 'Button lg must be 48px (h-12)');
  assert.ok(buttonSrc.includes('accent:'), 'Button must define accent variant');
  assert.ok(buttonSrc.includes('caution:'), 'Button must define caution variant');
  console.log('✓ Test 3 passed: Button primitive synced to Figma v3.2');
}

// 4. ExerciseChoice never renders checkmark icon for pre-grading Selected state
{
  const choiceSrc = read('src/components/exam/ExerciseChoice.tsx');
  assert.ok(!choiceSrc.includes('<Check '), 'Pre-grading Selected state must not render a Check icon');
  assert.ok(choiceSrc.includes('Đang chọn'), 'Selected state must show explicit label');
  console.log('✓ Test 4 passed: ExerciseChoice uses radio indicator for Selected state');
}

// 5. ReadingBookCover renders editorial typographic fallback instead of generic icon box
{
  const coverSrc = read('src/components/reading/ReadingBookCover.tsx');
  assert.ok(!coverSrc.includes('<BookOpen'), 'Fallback cover must use editorial typography, not generic BookOpen icon');
  assert.ok(coverSrc.includes('aspect-[2/3]'), 'Book cover must keep 2:3 ratio');
  assert.ok(coverSrc.includes('hasRibbon'), 'Book cover must support bookmark ribbon');
  console.log('✓ Test 5 passed: ReadingBookCover uses v3.2 editorial typographic fallback');
}

// 6. Vocab Flashcard has explicit Front/Back stages & keyboard shortcuts (Space / A / 1-4)
{
  const cardSrc = read('src/components/vocab/ProgressiveFlashcardCard.tsx');
  const portalSrc = read('src/components/student/StudentVocabPortal.tsx');
  assert.ok(cardSrc.includes('Mặt trước · Bước 1/2: Tự nhớ'));
  assert.ok(cardSrc.includes('Mặt sau · Bước 2/2: Đã lật thẻ'));
  assert.ok(cardSrc.includes('Đoạn sách / ngữ cảnh gốc'));
  assert.ok(portalSrc.includes("e.key === 'a' || e.key === 'A'"));
  assert.ok(portalSrc.includes('Buổi ôn hôm nay'));
  console.log('✓ Test 6 passed: Vocab Flashcard Front/Back states and keyboard shortcuts verified');
}

console.log('ALL designSystemV32Sync TESTS PASSED!');
