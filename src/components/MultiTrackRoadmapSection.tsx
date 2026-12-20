import React, { useEffect, useMemo, useState } from 'react';
import type {
  AssignmentRecord,
  ErrorBankRecord,
  JourneyActionType,
  ProgressCalculationResult,
  SpeakingSubmissionRecord,
  SpeedReadingAttemptRecord,
  StudentJourneyRailRecord,
  StudentTrackId,
  SubmissionRecord,
  WritingSubmissionRecord,
} from '../types';
import {
  computeJourneyRailViews,
  evaluateJourneySuggestions,
} from '../utils/journeyRailsEngine';
import {
  buildStudentTrackGoals,
  resolveStudentActiveTracks,
  type StudentGoalClassHint,
  type StudentGoalInput,
} from '../utils/studentGoalProfile';
import { hasMeasuredRoadmapImprovement } from '../utils/roadmapMascotProgress';
import { StudyMascotHeading } from './mascots/StudyMascotHeading';
import { StudentJourneyRailMap } from './student/StudentJourneyRailMap';
import { TeacherJourneyControlPanel } from './teacher/TeacherJourneyControlPanel';

export interface MultiTrackRoadmapSectionProps {
  student:
    | (StudentGoalInput & {
        id?: string;
        name?: string;
        completed_sessions?: number;
        total_sessions?: number;
      })
    | null
    | undefined;
  enrolledClasses?: readonly StudentGoalClassHint[];
  progressResult: ProgressCalculationResult | null;
  viewerRole: 'student' | 'teacher';
  journeyRails?: readonly StudentJourneyRailRecord[];
  onJourneyRailsChange?: (rails: StudentJourneyRailRecord[]) => void;
  errorBank?: readonly ErrorBankRecord[];
  submissions?: readonly SubmissionRecord[];
  assignments?: readonly AssignmentRecord[];
  speedReadingAttempts?: readonly SpeedReadingAttemptRecord[];
  writingSubmissions?: readonly WritingSubmissionRecord[];
  speakingSubmissions?: readonly SpeakingSubmissionRecord[];
  completedTasksCount?: number;
  writingCompletedCount?: number;
  speakingCompletedCount?: number;
  clinicCompletedCount?: number;
  readingCompletedCount?: number;
  recentExamAccuracyPct?: number | null;
  teacherId?: string;
  onOpenUpdateModal?: (tab: 'session' | 'config') => void;
  onOpenTrackProfileModal?: () => void;
  onCopyZalo?: () => void;
  onDeleteCheckpoint?: (checkpointId: string) => Promise<void> | void;
  onNavigateAction?: (target: string) => void;
  onOpenPinnedAction?: (action: { type: JourneyActionType; id?: string | null }) => void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const MultiTrackRoadmapSection: React.FC<MultiTrackRoadmapSectionProps> = ({
  student,
  enrolledClasses,
  progressResult,
  viewerRole,
  journeyRails = [],
  onJourneyRailsChange,
  errorBank = [],
  submissions = [],
  assignments = [],
  speedReadingAttempts = [],
  writingSubmissions = [],
  speakingSubmissions = [],
  writingCompletedCount = 0,
  speakingCompletedCount = 0,
  clinicCompletedCount = 0,
  readingCompletedCount = 0,
  teacherId,
  onOpenUpdateModal,
  onOpenTrackProfileModal,
  onDeleteCheckpoint,
  onOpenPinnedAction,
  onNotify,
}) => {
  const activeTracks = useMemo(
    () => resolveStudentActiveTracks(student, enrolledClasses),
    [student, enrolledClasses]
  );

  const trackGoals = useMemo(
    () => buildStudentTrackGoals(student, enrolledClasses),
    [student, enrolledClasses]
  );

  const activeTracksKey = activeTracks.join(',');
  const studentKey = student?.id ?? '';

  const [selectedTrack, setSelectedTrack] = useState<StudentTrackId>(
    () => activeTracks[0] ?? 'toeic'
  );

  useEffect(() => {
    setSelectedTrack(activeTracks[0] ?? 'toeic');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentKey, activeTracksKey]);

  const activeGoal =
    trackGoals.find((g) => g.track === selectedTrack) ?? trackGoals[0] ?? null;

  const signals = useMemo(
    () => ({
      submissions,
      assignments,
      errorBank,
      speedReadingAttempts,
      writingSubmissions,
      speakingSubmissions,
      writingCompletedCount,
      speakingCompletedCount,
      clinicCompletedCount,
      readingCompletedCount,
    }),
    [
      submissions,
      assignments,
      errorBank,
      speedReadingAttempts,
      writingSubmissions,
      speakingSubmissions,
      writingCompletedCount,
      speakingCompletedCount,
      clinicCompletedCount,
      readingCompletedCount,
    ]
  );

  const computed = useMemo(() => {
    if (!activeGoal) return null;
    return computeJourneyRailViews({
      track: activeGoal.track,
      goal: activeGoal,
      student,
      records: journeyRails,
      signals,
    });
  }, [activeGoal, student, journeyRails, signals]);

  const suggestions = useMemo(() => {
    if (viewerRole !== 'teacher' || !activeGoal || !computed) return [];
    return evaluateJourneySuggestions({
      track: activeGoal.track,
      rails: computed.rails,
      records: journeyRails,
      signals,
    });
  }, [viewerRole, activeGoal, computed, journeyRails, signals]);

  if (!activeGoal || !computed) return null;

  if (viewerRole === 'student') {
    return (
      <div className="space-y-4">
        <StudyMascotHeading
          surface="roadmap"
          roadmapImproved={hasMeasuredRoadmapImprovement(
            activeGoal,
            progressResult?.summary.checkpoints
          )}
        />
        <StudentJourneyRailMap
          activeGoal={activeGoal}
          trackGoals={trackGoals}
          onSelectTrack={setSelectedTrack}
          rails={computed.rails}
          pinnedGoal={computed.pinnedGoal}
          latestTeacherUpdateAt={computed.latestTeacherUpdateAt}
          onOpenPinnedAction={onOpenPinnedAction}
        />
      </div>
    );
  }

  return (
    <TeacherJourneyControlPanel
      studentId={student?.id ?? ''}
      studentName={student?.name?.trim() || 'Học viên'}
      activeGoal={activeGoal}
      trackGoals={trackGoals}
      onSelectTrack={setSelectedTrack}
      rails={computed.rails}
      pinnedGoal={computed.pinnedGoal}
      suggestions={suggestions}
      assignments={assignments}
      progressResult={progressResult}
      teacherId={teacherId}
      onJourneyRailsChange={onJourneyRailsChange}
      onOpenUpdateModal={onOpenUpdateModal}
      onOpenTrackProfileModal={onOpenTrackProfileModal}
      onDeleteCheckpoint={onDeleteCheckpoint}
      onNotify={onNotify}
    />
  );
};
