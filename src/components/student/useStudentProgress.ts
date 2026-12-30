import React, { useCallback, useMemo } from 'react';
import { practiceLevel, type StudyBudget } from '../../utils/coaching';
import { hasReleasedExamScore } from '../../utils/studentProgressPeriods';
import { formatStudentGoalsHeadline } from '../../utils/studentGoalProfile';
import { computeJourneyRailViews } from '../../utils/journeyRailsEngine';
import { ErrorRedoTaskRecord, ListeningRedoWithSubmission, ProgressCalculationResult, SpeedReadingAttemptRecord, SpeedReadingTaskRecord, StudentHubAssignmentItem, StudentHubPayload, StudentJourneyRailRecord, StudentSpeakingHubTaskItem, StudentTrackId, StudentWeaknessProfilePayload, StudentWritingHubTaskItem } from '../../types';
import { computePartHealthScores, rankStudentWeaknesses } from '../../utils/recommendationEngine';
import { buildDailyGuidedSessionPlan } from '../../utils/dailySessionPlanner';
import { type StudentHubTabId } from './studentHubHelpers';
import type { StructureClinicSubmissionRecord, StructureClinicTrack, StructureClinicStatus, ClinicTheoryGuide, ClinicPracticeSteps, ClinicTrapRules } from '../../types/structureClinic';
import type { StudentClassSummary } from '../../types/classTrack';
import type { StudentReadingShelfModel } from '../../utils/studentReadingShelf';
import type { StudentTrackGoalItem } from '../../utils/studentGoalProfile';

interface Options {
  weaknessProfile: StudentWeaknessProfilePayload | null;
  hubData: StudentHubPayload | null;
  insightsTrackFilter: "all" | StudentTrackId;
  progressResult: ProgressCalculationResult | null;
  budget: StudyBudget;
  errorRedos: ErrorRedoTaskRecord[];
  listeningRedos: ListeningRedoWithSubmission[];
  scopedStructureClinics: { teacher_personal_note: string | null; submission: StructureClinicSubmissionRecord | null; id: string; teacher_id?: string | undefined; title: string; target_structure: string; track: StructureClinicTrack; cefr_or_band: string; status: StructureClinicStatus; theory_guide: ClinicTheoryGuide; practice_steps: ClinicPracticeSteps; trap_rules: ClinicTrapRules; target_class_ids: string[]; assigned_student_ids: string[]; student_personal_notes?: Record<string, string> | undefined; due_at?: string | null | undefined; created_at: string; updated_at?: string | undefined; }[];
  scopedSpeedTasks: SpeedReadingTaskRecord[];
  speedAttempts: SpeedReadingAttemptRecord[];
  dailySessionNonce: number;
  today: string;
  setSrsFocusWords: React.Dispatch<React.SetStateAction<string[] | null>>;
  setActiveTab: React.Dispatch<React.SetStateAction<StudentHubTabId>>;
  publishedAssignments: StudentHubAssignmentItem[];
  enrolledClasses: StudentClassSummary[];
  scopedWritingTasks: StudentWritingHubTaskItem[];
  scopedSpeakingTasks: StudentSpeakingHubTaskItem[];
  readingShelf: StudentReadingShelfModel;
  studentTrackGoals: StudentTrackGoalItem[];
  journeyRails: StudentJourneyRailRecord[];
}

export function useStudentProgress({ weaknessProfile, hubData, insightsTrackFilter, progressResult, budget, errorRedos, listeningRedos,
  scopedStructureClinics, scopedSpeedTasks, speedAttempts, dailySessionNonce, today,
  setSrsFocusWords, setActiveTab, publishedAssignments, enrolledClasses, scopedWritingTasks,
  scopedSpeakingTasks, readingShelf, studentTrackGoals, journeyRails }: Options) {
  // Strict frontend defense-in-depth: only expose error items belonging to current student & unmastered
  const ownErrorItems = useMemo(() => {
    const items = weaknessProfile?.error_items ?? [];
    const curStuId = hubData?.student?.id;
    return items.filter(
      (it) => (!curStuId || it.student_id === curStuId) && it.status !== 'mastered'
    );
  }, [weaknessProfile, hubData?.student?.id]);

  const filteredOwnErrorItems = useMemo(() => {
    if (insightsTrackFilter === 'all') return ownErrorItems;
    return ownErrorItems.filter(
      (it) => !it.track || it.track === insightsTrackFilter
    );
  }, [ownErrorItems, insightsTrackFilter]);

  const partHealthScores = useMemo(() => {
    if (!weaknessProfile) return [];
    return computePartHealthScores(
      weaknessProfile.part_stats,
      filteredOwnErrorItems
    );
  }, [weaknessProfile, filteredOwnErrorItems]);

  const rankedWeaknesses = useMemo(() => {
    if (!weaknessProfile) return [];
    const tagMasteryList =
      progressResult?.summary?.error_bank_summary?.tag_mastery_list;
    return rankStudentWeaknesses(filteredOwnErrorItems, 12, tagMasteryList);
  }, [weaknessProfile, filteredOwnErrorItems, progressResult]);

  const topWeakness = rankedWeaknesses[0] ?? null;

  const dailySessionPlan = useMemo(
    () =>
      buildDailyGuidedSessionPlan({
        budget, level: practiceLevel(weaknessProfile?.part_stats ?? []),
        studentId: hubData?.student.id ?? '',
        vocabCards: hubData?.vocab_cards ?? [],
        errorItems: ownErrorItems,
        errorRedos,
        listeningRedos,
        structureClinics: scopedStructureClinics,
        speedTasks: scopedSpeedTasks,
        speedAttempts,
        preferredVocabDirection: hubData?.student.vocab_study_direction,
      }),
    [
      hubData?.student.id,
      hubData?.student.vocab_study_direction,
      hubData?.vocab_cards,
      ownErrorItems,
      errorRedos,
      listeningRedos,
      scopedStructureClinics,
      scopedSpeedTasks,
      speedAttempts,
      dailySessionNonce, budget, today, weaknessProfile,
    ]
  );

  const handleReviewMissedInFlashcard = useCallback((words: string[]) => {
    setSrsFocusWords(words);
    setActiveTab('srs');
  }, []);

  const currentTotalScore =
    (typeof hubData?.student?.current_scores?.toeic === 'number'
      ? hubData.student.current_scores.toeic
      : null) ??
    (hubData?.student?.current_listening ?? 0) + (hubData?.student?.current_reading ?? 0);

  const cumulativeAccuracyPct = useMemo(() => {
    let correct = 0;
    let total = 0;
    for (const a of publishedAssignments) {
      const s = a.latest_submission;
      if (!s || !hasReleasedExamScore(a)) continue;
      correct += s.score_correct;
      total += s.score_total;
    }
    return total > 0 ? Math.round((correct / total) * 100) : null;
  }, [publishedAssignments]);

  const primaryGoalTargetLabel = useMemo(
    () =>
      hubData
        ? formatStudentGoalsHeadline(hubData.student, enrolledClasses)
        : 'TOEIC 600+',
    [hubData, enrolledClasses]
  );

  const writingCompletedCount = useMemo(
    () => scopedWritingTasks.filter((w) => w.submission?.workflow_status === 'completed').length,
    [scopedWritingTasks]
  );
  const speakingCompletedCount = useMemo(
    () => scopedSpeakingTasks.filter((s) => s.submission?.workflow_status === 'completed').length,
    [scopedSpeakingTasks]
  );
  const clinicCompletedCount = useMemo(
    () => scopedStructureClinics.filter((c) => c.submission?.workflow_status === 'completed').length,
    [scopedStructureClinics]
  );
  const readingCompletedCount = useMemo(
    () => readingShelf.allBooks.reduce((sum, b) => sum + b.completedSections, 0),
    [readingShelf.allBooks]
  );

  const primaryJourneyView = useMemo(() => {
    const primaryGoal = studentTrackGoals[0];
    if (!hubData?.student || !primaryGoal) return null;
    return computeJourneyRailViews({
      track: primaryGoal.track,
      goal: primaryGoal,
      student: hubData.student,
      records: journeyRails,
      signals: {
        errorBank: ownErrorItems,
        speedReadingAttempts: speedAttempts,
        writingCompletedCount,
        speakingCompletedCount,
        clinicCompletedCount,
        readingCompletedCount,
      },
    });
  }, [
    studentTrackGoals,
    hubData?.student,
    journeyRails,
    ownErrorItems,
    speedAttempts,
    writingCompletedCount,
    speakingCompletedCount,
    clinicCompletedCount,
    readingCompletedCount,
  ]);

  return { topWeakness, ownErrorItems, filteredOwnErrorItems, readingCompletedCount, cumulativeAccuracyPct,
    rankedWeaknesses, partHealthScores, writingCompletedCount, speakingCompletedCount,
    clinicCompletedCount, dailySessionPlan, primaryJourneyView, currentTotalScore,
    primaryGoalTargetLabel, handleReviewMissedInFlashcard };
}
