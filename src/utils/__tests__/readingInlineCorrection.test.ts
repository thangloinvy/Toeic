import assert from 'node:assert/strict';
import {
  applyInlinePhraseCorrection,
  getQuestionStatusMeta,
  hasQuestionFeedbackContent,
} from '../../components/teacher/reading/readingInlineCorrection';

console.log('Running readingInlineCorrection.test.ts...');

// 1. First inline replacement using exact offsets
{
  const result = applyInlinePhraseCorrection({
    originalText: 'She go to school every day.',
    currentCorrected: '',
    selectedText: 'go',
    replacement: 'goes',
    startOffset: 4,
    endOffset: 6,
  });
  assert.equal(result, 'She goes to school every day.');
}

// 2. Subsequent replacement preserves earlier correction
{
  const result = applyInlinePhraseCorrection({
    originalText: 'She go to the park and he go home.',
    currentCorrected: 'She goes to the park and he go home.',
    selectedText: 'go',
    replacement: 'goes',
    startOffset: 28,
    endOffset: 30,
  });
  assert.equal(result, 'She goes to the park and he goes home.');
}

// 3. Repeated word disambiguation prefers nearest occurrence to startOffset
{
  const result = applyInlinePhraseCorrection({
    originalText: 'I like red apples and red cherries.',
    currentCorrected: '',
    selectedText: 'red',
    replacement: 'green',
    startOffset: 22,
    endOffset: 25,
  });
  assert.equal(result, 'I like red apples and green cherries.');
}

// 4. Empty selectedText leaves base untouched
{
  const result = applyInlinePhraseCorrection({
    originalText: 'Hello world.',
    currentCorrected: 'Hello world!',
    selectedText: '',
    replacement: 'ignored',
  });
  assert.equal(result, 'Hello world!');
}

// 5. Trimmed fallback handles leading/trailing selection whitespace
{
  const result = applyInlinePhraseCorrection({
    originalText: 'They was happy yesterday.',
    currentCorrected: '',
    selectedText: ' was ',
    replacement: ' were ',
  });
  assert.equal(result, 'They were happy yesterday.');
}

// 6. Status metadata helpers
{
  assert.equal(hasQuestionFeedbackContent(null), false);
  assert.deepEqual(getQuestionStatusMeta(null), { graded: false, label: '', tone: 'none' });
  assert.deepEqual(getQuestionStatusMeta({ corrected_sentence: 'Fixed.' }), {
    graded: true,
    label: 'Đã sửa',
    tone: 'success',
  });
  assert.deepEqual(getQuestionStatusMeta({ comment: 'Good idea!' }), {
    graded: true,
    label: 'Đã nhận xét',
    tone: 'success',
  });
  assert.deepEqual(
    getQuestionStatusMeta({ corrected_sentence: 'Fixed.', comment: 'Good.' }),
    { graded: true, label: 'Đã sửa & nhận xét', tone: 'success' }
  );
  assert.deepEqual(getQuestionStatusMeta({ redo_required: true }), {
    graded: true,
    label: 'Cần sửa lại',
    tone: 'caution',
  });
}

console.log('ALL readingInlineCorrection TESTS PASSED!');
