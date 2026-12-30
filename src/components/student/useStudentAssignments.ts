import React, { useCallback, useEffect, useMemo } from 'react';
import { buildStudentTrackGoals, resolveStudentActiveTracks } from '../../utils/studentGoalProfile';
import type { StudentVideoWorksheetSummary } from '../../types/videoWorksheet';
import { AssignmentTrack, ErrorRedoTaskRecord, ListeningRedoWithSubmission, SpeedReadingAttemptRecord, SpeedReadingTaskRecord, StudentFeedbackNotificationRecord, StudentHubAssignmentItem, StudentHubPayload, StudentReadingBookSummary, StudentSpeakingHubTaskItem, StudentStructureClinicItem, StudentTrackId, StudentWritingHubTaskItem } from '../../types';
import { buildUnifiedStudentTasks, UnifiedStudentTask } from '../../utils/studentUnifiedTasks';
import { selectStudentReadingShelf } from '../../utils/studentReadingShelf';
import { pickTodayScenePreloadEntries, preloadTodaySceneImages, readTodaySceneCache, toCachedShelfBookPreview } from '../../utils/studentTodaySceneCache';
import { type AssignmentFilter } from './studentHubHelpers';
import type { StoredStudentSession } from '../../utils/studentSessionStorage';

interface Options {
  hubData: StudentHubPayload | null;
  writingTasks: StudentWritingHubTaskItem[];
  structureClinics: StudentStructureClinicItem[];
  speakingTasks: StudentSpeakingHubTaskItem[];
  speedTasks: SpeedReadingTaskRecord[];
  readingBooks: StudentReadingBookSummary[];
  publishedAssignments: StudentHubAssignmentItem[];
  speedAttempts: SpeedReadingAttemptRecord[];
  listeningRedos: ListeningRedoWithSubmission[];
  errorRedos: ErrorRedoTaskRecord[];
  videoWorksheets: { studentId: string; items: StudentVideoWorksheetSummary[]; } | null;
  trackFilter: "all" | AssignmentTrack;
  setTrackFilter: React.Dispatch<React.SetStateAction<"all" | AssignmentTrack>>;
  feedbackNotifications: StudentFeedbackNotificationRecord[];
  savedSession: StoredStudentSession | null;
}

export function useStudentAssignments({ hubData, writingTasks, structureClinics, speakingTasks, speedTasks, readingBooks,
  publishedAssignments, speedAttempts, listeningRedos, errorRedos, videoWorksheets, trackFilter,
  setTrackFilter, feedbackNotifications, savedSession }: Options) {
  const enrolledClassIdSet = useMemo(
    () => new Set((hubData?.classes ?? []).map((c) => c.id)),
    [hubData?.classes]
  );

  const isScopedToCurrentStudent = useCallback(
    (item: {
      status?: string | null;
      target_class_ids?: string[] | null;
      assigned_student_ids?: string[] | null;
    }) => {
      const sid = hubData?.student?.id;
      if (!sid) return false;
      if (item.status && item.status !== 'published') {
        return false;
      }
      if (hubData?.student?.is_test_student || hubData?.student?.is_demo_account) {
        return true;
      }
      const targets = item.target_class_ids ?? [];
      const assigned = item.assigned_student_ids ?? [];
      if (targets.length === 0 && assigned.length === 0) {
        return false;
      }
      return (
        assigned.includes(sid) || targets.some((cid) => enrolledClassIdSet.has(cid))
      );
    },
    [
      hubData?.student?.id,
      hubData?.student?.is_test_student,
      hubData?.student?.is_demo_account,
      enrolledClassIdSet,
    ]
  );

  const scopedWritingTasks = useMemo(
    () => writingTasks.filter((w) => isScopedToCurrentStudent(w)),
    [writingTasks, isScopedToCurrentStudent]
  );

  const scopedStructureClinics = useMemo(() => {
    const sid = hubData?.student?.id;
    if (!sid) return [];
    return structureClinics
      .filter((sc) => isScopedToCurrentStudent(sc))
      .map((sc) => ({
        ...sc,
        teacher_personal_note:
          sc.student_personal_notes?.[sid]?.trim() ||
          sc.teacher_personal_note ||
          null,
      }));
  }, [structureClinics, hubData?.student?.id, isScopedToCurrentStudent]);

  const scopedSpeakingTasks = useMemo(
    () => speakingTasks.filter((sp) => isScopedToCurrentStudent(sp)),
    [speakingTasks, isScopedToCurrentStudent]
  );

  const scopedSpeedTasks = useMemo(
    () => speedTasks.filter((st) => isScopedToCurrentStudent(st)),
    [speedTasks, isScopedToCurrentStudent]
  );

  const scopedReadingBooks = useMemo(
    () =>
      readingBooks.filter((rb) =>
        isScopedToCurrentStudent({
          status: rb.book.status,
          target_class_ids:
            (rb.book as { target_class_ids?: string[] }).target_class_ids ?? [],
          assigned_student_ids: rb.book.assigned_student_ids ?? [],
        })
      ),
    [readingBooks, isScopedToCurrentStudent]
  );

  const unifiedSummary = useMemo(
    () =>
      buildUnifiedStudentTasks({
        assignments: publishedAssignments,
        writingTasks: scopedWritingTasks,
        structureClinics: scopedStructureClinics,
        speakingTasks: scopedSpeakingTasks,
        speedTasks: scopedSpeedTasks,
        speedAttempts,
        readingBooks: scopedReadingBooks,
        listeningRedos,
        errorRedos,
        videoWorksheets: videoWorksheets?.studentId === hubData?.student.id ? videoWorksheets?.items : [],
      }),
    [
      publishedAssignments,
      scopedWritingTasks,
      scopedStructureClinics,
      scopedSpeakingTasks,
      scopedSpeedTasks,
      speedAttempts,
      scopedReadingBooks,
      listeningRedos,
      errorRedos,
      videoWorksheets,
      hubData?.student.id,
    ]
  );

  const enrolledClasses = hubData?.classes ?? [];
  const activeTracks: StudentTrackId[] = useMemo(
    () => resolveStudentActiveTracks(hubData?.student, enrolledClasses),
    [hubData?.student, enrolledClasses]
  );

  const studentTrackGoals = useMemo(
    () => buildStudentTrackGoals(hubData?.student, enrolledClasses),
    [hubData?.student, enrolledClasses]
  );

  useEffect(() => {
    if (activeTracks.length <= 1 && trackFilter !== 'all') {
      setTrackFilter('all');
    }
  }, [activeTracks.length, trackFilter]);

  const availableTaskTracks = useMemo(() => {
    const set = new Set<AssignmentTrack>();
    for (const t of unifiedSummary.tasks) {
      if (
        t.kind !== 'video_worksheet' &&
        t.kind !== 'reading' &&
        t.kind !== 'worksheet'
      ) {
        set.add(t.track);
      }
    }
    return Array.from(set);
  }, [unifiedSummary.tasks]);

  const readingShelf = useMemo(
    () => selectStudentReadingShelf(scopedReadingBooks, feedbackNotifications),
    [scopedReadingBooks, feedbackNotifications]
  );

  const todoTasksCount = unifiedSummary.tasks.filter(t =>
    (t.status === 'not_started' || t.status === 'needs_redo') &&
    !(t.kind === 'reading' && t.targetId && readingShelf.shelfBookIds.has(t.targetId))
  ).length;

  // Preload returning/authenticated student's priority StoryScene image immediately in parallel to data fetches.
  const preloadStudentId = hubData?.student.id ?? savedSession?.studentId;
  useEffect(() => {
    if (!preloadStudentId) return;
    preloadTodaySceneImages(pickTodayScenePreloadEntries(readTodaySceneCache(preloadStudentId)));
  }, [preloadStudentId]);

  // Display saved StoryScene preview strictly scoped to the authenticated student while reading books load.
  const cachedShelfBookPreview = useMemo(() => {
    const stuId = hubData?.student.id;
    if (!stuId) return null;
    return toCachedShelfBookPreview(readTodaySceneCache(stuId));
  }, [hubData?.student.id]);

  const todayTaskGroups = useMemo(() => {
    const groups: Record<AssignmentFilter, UnifiedStudentTask[]> = { todo: [], redo: [], completed: [] };
    for (const task of unifiedSummary.tasks) {
      // Books live in the bookshelf. Reading worksheets still belong in the assignment list.
      if (task.kind === 'reading' && task.targetId && readingShelf.shelfBookIds.has(task.targetId)) continue;
      if (trackFilter !== 'all' && task.track !== trackFilter &&
          task.kind !== 'video_worksheet' && task.kind !== 'reading' && task.kind !== 'worksheet') continue;
      if (task.status === 'not_started') groups.todo.push(task);
      else if (task.status === 'needs_redo') groups.redo.push(task);
      else if (task.status === 'completed' || task.status === 'submitted_pending') groups.completed.push(task);
    }
    return groups;
  }, [unifiedSummary.tasks, trackFilter, readingShelf.shelfBookIds]);

  return { scopedStructureClinics, scopedSpeedTasks, enrolledClasses, scopedWritingTasks, scopedSpeakingTasks,
    readingShelf, studentTrackGoals, unifiedSummary, activeTracks, availableTaskTracks,
    todayTaskGroups, scopedReadingBooks, todoTasksCount, cachedShelfBookPreview };
}
