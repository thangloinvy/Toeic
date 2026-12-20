import type { StudentSubmissionResult, StudentExamStartPayload } from '../../types';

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


export function examReviewCounts(items: readonly ReviewItem[], total: number) {
  if (!Number.isInteger(total) || total <= 0 || items.length !== total ||
      new Set(items.map(item => item.question_id)).size !== total ||
      items.some(needsManualExamReview)) return null;
  let correct = 0, wrong = 0, blank = 0;
  for (const item of items) {
    if (!reviewAnswerText(item)) blank++;
    else if (item.is_correct) correct++;
    else wrong++;
  }
  return { correct, wrong, blank };
}

/**
 * Separates auto-graded correct/needsFix items from manual short-answer items
 * waiting on teacher review, so pending questions are never miscounted as wrong.
 */
export function examReviewBreakdown(items: readonly ReviewItem[], total: number) {
  if (!Number.isInteger(total) || total <= 0 || items.length !== total ||
      new Set(items.map(item => item.question_id)).size !== total) return null;
  let correct = 0, needsFix = 0, pending = 0;
  for (const item of items) {
    if (needsManualExamReview(item)) pending++;
    else if (item.is_correct) correct++;
    else needsFix++;
  }
  return { correct, needsFix, pending, total };
}

export function formatExamReviewTime(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  const timeZone = 'Asia/Ho_Chi_Minh';
  const day = new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short', timeZone,
  });
  const time = new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone,
  }).format(date);
  if (day.format(date) === day.format(now)) return time + ' hôm nay';
  return time + ' · ' + new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone,
  }).format(date);
}

export interface RecentExamReceipt {
  studentId: string;
  assignmentId: string;
  label: string;
  submittedAt: string;
  canSeeResult: boolean;
}

export interface RecentExamReview {
  payload: StudentExamStartPayload;
  result: StudentSubmissionResult;
}
