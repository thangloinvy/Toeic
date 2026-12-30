import { Clock, RotateCcw } from 'lucide-react';
import type { ReadingNavGroup, ReadingNavRow, ReadingReviewBreakdown, ReadingPoints } from './readingQuestionNavModel';

export function Points({ points }: { points: ReadingPoints }) {
  return <span className={'book-bd-chip ' + (points.score === points.total ? 'is-correct' : 'is-score')}
    aria-label={`Điểm tự động ${points.score} trên ${points.total}`}>
    {points.score}/{points.total} điểm
  </span>;
}

// A review target may contain several scored answers. Keep its count separate from points.
export function ReadingResults({ points, breakdown, manual }: {
  points?: ReadingPoints;
  breakdown?: ReadingReviewBreakdown;
  manual: boolean;
}) {
  const pending = breakdown?.pending || (manual ? 1 : 0);
  const fixes = breakdown?.needsFix ?? 0;
  return <span className="book-review-breakdown" data-testid="reading-review-breakdown" role="status">
    <span className="sr-only">Đã nộp</span>
    {points && <Points points={points} />}
    {fixes > 0 && <span className="book-bd-chip is-fix"><RotateCcw size={13} aria-hidden />{fixes} mục cần sửa</span>}
    {pending > 0 && <span className="book-bd-chip is-pending"><Clock size={13} aria-hidden />{pending} chờ nhận xét</span>}
    {!points && !fixes && !pending && <span className="book-bd-chip is-neutral">
      {breakdown?.correct ? 'Đã chấm' : 'Đã nộp'}
    </span>}
  </span>;
}

export function ReadingActivityResult({ group, onFeedback }: {
  group: ReadingNavGroup;
  onFeedback: (row: ReadingNavRow, feedbackKey: string) => void;
}) {
  const unscored = group.rows.filter(row => row.unscored).length;
  const pending = group.rows.filter(row => row.reviewStatus === 'pending').length;
  const rewrite = group.rows.find(row => row.rewrite);
  const feedback = rewrite ?? group.rows.find(row => row.feedbackKey) ?? (group.generalFeedback ? group.rows[0] : undefined);
  const grade = group.evaluation;
  const needsFix = group.manual && group.rows.some(row => row.reviewStatus === 'needs_fix');
  if (!group.points && !unscored && !pending && !group.manual) return null;
  return <div className="book-activity-result" data-testid="reading-activity-result">
    <strong>{group.label}</strong>
    {group.points && <Points points={group.points} />}
    {grade?.score != null && <span className="book-bd-chip is-score">
      {grade.score}{grade.max_score != null && '/' + grade.max_score} điểm
    </span>}
    {unscored > 0 && <span className="book-bd-chip is-neutral">{unscored} câu không tính điểm</span>}
    {pending > 0 && <span className="book-bd-chip is-pending">
      {pending === group.rows.length ? 'Đã nộp · Chờ giáo viên nhận xét' : pending + ' câu chờ giáo viên nhận xét'}
    </span>}
    {needsFix && <span className="book-bd-chip is-fix">Cần sửa</span>}
    {group.manual && !pending && !needsFix && !feedback && grade?.score == null &&
      <span className="book-bd-chip is-neutral">Đã chấm</span>}
    {feedback && <button type="button" onClick={() => onFeedback(feedback, feedback.feedbackKey ?? '')}>
      {rewrite ? 'Xem và sửa' : 'Xem nhận xét'}
    </button>}
  </div>;
}
