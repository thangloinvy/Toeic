import type { StudentSubmissionResult } from '../../types';

type ReviewItem = StudentSubmissionResult['review_items'][number];

export function reviewAnswerText(item: ReviewItem): string {
  return item.text_answer?.trim() || item.multi_selected_options?.join(', ') ||
    item.selected_option?.trim() || '';
}

// Mirrors the hand-grading predicate in the teacher inbox. The submission
// response has no final manual grade marker, so don't label these answers wrong.
export function needsManualExamReview(item: ReviewItem): boolean {
  return item.question_format === 'short_answer' && Boolean(item.text_answer?.trim()) &&
    (!Array.isArray(item.accepted_answers) || item.accepted_answers.length === 0);
}

export function reviewChoices(item: ReviewItem) {
  if (item.question_format === 'short_answer' || item.question_format === 'gap_fill') return [];
  const multi = item.question_format === 'mcq_multi';
  const keys = (value?: string | null) => value?.toUpperCase().split(/[,;\s]+/).filter(Boolean) ?? [];
  const selected = multi ? item.multi_selected_options?.flatMap(keys) ?? keys(item.selected_option) : [];
  const correct = multi
    ? item.accepted_answers?.length ? item.accepted_answers.flatMap(keys) : keys(item.correct_option)
    : [];
  return Object.entries(item.options ?? {})
    .filter(([, label]) => typeof label === 'string' && label.trim())
    .map(([key]) => ({
      key,
      isSel: multi ? selected.includes(key.toUpperCase()) : item.selected_option === key,
      isCorr: multi ? correct.includes(key.toUpperCase()) : item.correct_option === key,
    }));
}
