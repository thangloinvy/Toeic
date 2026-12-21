import type { AssignmentType, StudentHubAssignmentItem, StudentTrackId } from '../types';
import { getAttemptDateKey } from './transferMasteryEngine';

export type StudentProgressPeriod = 7 | 30;
const DAY_MS = 86_400_000;

export const PROGRESS_ASSIGNMENT_LABELS: Record<AssignmentType, string> = {
  full_test: 'Đề thi thử',
  mini_test: 'Bài kiểm tra ngắn',
  micro_homework: 'Bài tập ngắn',
  weakness_drill: 'Bài luyện điểm yếu',
};

export interface StudentProgressAttempt {
  id: string;
  title: string;
  dateKey: string;
  timestamp: number;
  correct: number;
  total: number;
  accuracy: number;
}

export interface StudentProgressCohort {
  type: AssignmentType;
  total: number;
  attempts: StudentProgressAttempt[];
  allAttempts?: StudentProgressAttempt[];
}

export function hasReleasedExamScore(assignment: StudentHubAssignmentItem | undefined): boolean {
  const sub = assignment?.latest_submission;
  return assignment?.show_result_immediately === true && Boolean(sub &&
    Number.isInteger(sub.score_correct) && Number.isInteger(sub.score_total) &&
    sub.score_total > 0 && sub.score_correct >= 0 && sub.score_correct <= sub.score_total);
}

function firstDateKey(today: string, period: StudentProgressPeriod): string {
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  return new Date(todayMs - ((period - 1) * DAY_MS)).toISOString().slice(0, 10);
}

// The hub provides only the latest submission for each assignment, not attempt history.
// Select one comparable group once for both intervals. A 7-day toggle must not switch groups.
export function buildStudentProgressCohort(
  assignments: readonly StudentHubAssignmentItem[],
  today: string,
  now: number,
  activeTracks?: readonly StudentTrackId[],
): StudentProgressCohort | null {
  const allowedTracks =
    activeTracks && activeTracks.length > 0 ? new Set<string>(activeTracks) : null;
  const first = firstDateKey(today, 30);
  const allHistory: (StudentProgressAttempt & { type: AssignmentType })[] = [];
  for (const assignment of assignments) {
    const sub = assignment.latest_submission;
    const matchesTrack = allowedTracks
      ? typeof assignment.track === 'string' && allowedTracks.has(assignment.track)
      : assignment.track === 'toeic';
    if (assignment.status !== 'published' || !matchesTrack ||
        assignment.module_type !== 'standard_exam' ||
        !Object.hasOwn(PROGRESS_ASSIGNMENT_LABELS, assignment.type) ||
        !sub?.id || sub.status !== 'reviewed' || !hasReleasedExamScore(assignment) ||
        sub.score_total !== assignment.question_count ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(sub.submitted_at)) continue;
    // Date.parse normalizes some invalid days (e.g. February 30).
    const isoDay = sub.submitted_at.slice(0, 10);
    const dayMs = Date.parse(`${isoDay}T00:00:00Z`);
    if (!Number.isFinite(dayMs) || new Date(dayMs).toISOString().slice(0, 10) !== isoDay) continue;
    const timestamp = Date.parse(sub.submitted_at);
    if (!Number.isFinite(timestamp) || timestamp > now) continue;
    const dateKey = getAttemptDateKey(sub.submitted_at);
    if (dateKey > today) continue;
    allHistory.push({
      id: sub.id,
      title: assignment.title,
      type: assignment.type,
      total: sub.score_total,
      correct: sub.score_correct,
      dateKey,
      timestamp,
      accuracy: (sub.score_correct / sub.score_total) * 100,
    });
  }

  allHistory.sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));
  const recentCandidates = allHistory.filter((point) => point.dateKey >= first);
  const newest = recentCandidates.at(-1);
  if (!newest) return null;
  const seen = new Set<string>();
  const attempts = recentCandidates.filter((point) => {
    if (point.type !== newest.type || point.total !== newest.total || seen.has(point.id)) return false;
    seen.add(point.id);
    return true;
  });
  const seenAll = new Set<string>();
  const allAttempts = allHistory.filter((point) => {
    if (point.type !== newest.type || point.total !== newest.total || seenAll.has(point.id)) return false;
    seenAll.add(point.id);
    return true;
  });
  return { type: newest.type, total: newest.total, attempts, allAttempts };
}

export function selectStudentProgressPeriod(
  cohort: StudentProgressCohort | null,
  today: string,
  period: StudentProgressPeriod,
): StudentProgressAttempt[] {
  const first = firstDateKey(today, period);
  return cohort?.attempts.filter(point => point.dateKey >= first && point.dateKey <= today) ?? [];
}

export function selectStudentProgressCustomRange(
  cohort: StudentProgressCohort | null,
  startDate: string,
  endDate: string,
): StudentProgressAttempt[] {
  if (!cohort) return [];
  const start = startDate && endDate && startDate > endDate ? endDate : startDate;
  const end = startDate && endDate && startDate > endDate ? startDate : endDate;
  const source = cohort.allAttempts ?? cohort.attempts;
  return source.filter((point) => (!start || point.dateKey >= start) && (!end || point.dateKey <= end));
}
