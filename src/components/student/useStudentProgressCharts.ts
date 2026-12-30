import { useMemo } from 'react';
import { getAttemptDateKey } from '../../utils/transferMasteryEngine';
import { buildStudentProgressCohort } from '../../utils/studentProgressPeriods';
import { resolveProgressTimeRange, type ProgressTimePreset } from '../../utils/unifiedStudentProgress';
import { SpeedReadingAttemptRecord, StudentHubAssignmentItem, StudentHubPayload, StudentTrackId } from '../../types';
import { FcBentoMiniBar } from '../ui/patterns';
import type { StudentReadingShelfModel } from '../../utils/studentReadingShelf';

interface Options {
  readingShelf: StudentReadingShelfModel;
  today: string;
  progressTimePreset: ProgressTimePreset;
  progressCustomStart: string;
  progressCustomEnd: string;
  publishedAssignments: StudentHubAssignmentItem[];
  activeTracks: StudentTrackId[];
  speedAttempts: SpeedReadingAttemptRecord[];
  hubData: StudentHubPayload | null;
}

export function useStudentProgressCharts({ readingShelf, today, progressTimePreset, progressCustomStart, progressCustomEnd,
  publishedAssignments, activeTracks, speedAttempts, hubData }: Options) {
  const readingTotalSections = useMemo(
    () => readingShelf.allBooks.reduce((sum, b) => sum + b.totalSections, 0),
    [readingShelf.allBooks]
  );

  const progressTimeRange = useMemo(
    () => resolveProgressTimeRange(today, progressTimePreset, progressCustomStart, progressCustomEnd),
    [today, progressTimePreset, progressCustomStart, progressCustomEnd]
  );

  const progressCohort = useMemo(
    () => buildStudentProgressCohort(publishedAssignments, today, Date.now(), activeTracks),
    [publishedAssignments, today, activeTracks],
  );

  const speedWpmBars: FcBentoMiniBar[] = useMemo(() => {
    const now = Date.now();
    return speedAttempts
      .filter(att => att.student_id === hubData?.student.id &&
        typeof att.wpm_score === 'number' && Number.isFinite(att.wpm_score) && att.wpm_score > 0 &&
        !att.is_suspicious_wpm && Date.parse(att.created_at) <= now)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, 6)
      .map((att, idx) => ({
        label: `Lượt ${idx + 1}`,
        value: att.wpm_score!,
        max: 350,
        display: `${att.wpm_score}`,
        tooltip: `${att.task_title || 'Bài đọc nhanh'} · ${getAttemptDateKey(att.created_at).split('-').reverse().join('/')}`,
      }));
  }, [speedAttempts, hubData?.student.id]);

  const bentoVocabChips = useMemo(() => {
    const cards = hubData?.vocab_cards ?? [];
    if (cards.length === 0) return [];
    const now = Date.now();
    const sorted = cards.toSorted((a, b) => {
      const aDue = new Date(a.next_review_at).getTime() <= now ? 0 : 1;
      const bDue = new Date(b.next_review_at).getTime() <= now ? 0 : 1;
      return aDue - bDue;
    });
    return sorted.slice(0, 10).map((c) => ({
      id: c.id,
      word: c.word,
      meaning: c.toeic_meaning,
    }));
  }, [hubData]);

  return { progressTimeRange, readingTotalSections, bentoVocabChips, progressCohort, speedWpmBars };
}
