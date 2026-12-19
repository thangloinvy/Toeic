import type { StudentScoreCheckpointRecord } from '../types';
import type { StudentTrackGoalItem } from './studentGoalProfile';

/** Never celebrate a display fallback, prediction, tie, or non-comparable score. */
export function hasMeasuredRoadmapImprovement(
  goal: Pick<StudentTrackGoalItem, 'track' | 'baselineNumeric' | 'currentNumeric'>,
  checkpoints: readonly StudentScoreCheckpointRecord[] = [],
): boolean {
  if (goal.track !== 'toeic') {
    if (goal.track !== 'ielts' && goal.track !== 'thptqg') return false;
    const max = goal.track === 'ielts' ? 9 : 10;
    const { baselineNumeric: baseline, currentNumeric: current } = goal;
    return baseline !== null && current !== null && baseline > 0 && current <= max && current > baseline;
  }
  const [latest, earlier] = checkpoints
    .filter(point => (point.is_official_full_test || point.checkpoint_type === 'full_test')
      && Number.isFinite(Date.parse(point.recorded_at))
      && Number.isFinite(point.total_score) && point.total_score >= 10 && point.total_score <= 990
      && (point.lucky_guess_rate == null || point.lucky_guess_rate <= 25))
    .sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at));
  return Boolean(latest && earlier && Date.parse(latest.recorded_at) > Date.parse(earlier.recorded_at)
    && latest.total_score > earlier.total_score);
}
