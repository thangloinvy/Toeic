import React, { useCallback } from 'react';
import type { StudentVideoWorksheetSummary, VideoWorksheetSubmission } from '../../types/videoWorksheet';
import { ErrorRedoTaskRecord, ListeningRedoWithSubmission, StudentFeedbackNotificationRecord, StudentHubPayload, isReadingFeedbackModule } from '../../types';
import { UnifiedStudentTask } from '../../utils/studentUnifiedTasks';
import { type StudentHubTabId } from './studentHubHelpers';

interface Options {
  setReadingFocusBookId: React.Dispatch<React.SetStateAction<string | null>>;
  setReadingFocusSectionId: React.Dispatch<React.SetStateAction<string | null>>;
  hubData: StudentHubPayload | null;
  activeTab: StudentHubTabId;
  readingBooksState: "error" | "loading" | "ready" | "idle";
  loadReadingBooks: (pinToUse: string, stuId?: string | null | undefined) => Promise<void>;
  activePin: string;
  setActiveTab: React.Dispatch<React.SetStateAction<StudentHubTabId>>;
  feedbackNotifications: StudentFeedbackNotificationRecord[];
  setReadingFocusFeedbackToken: React.Dispatch<React.SetStateAction<number>>;
  setOpenVideoWorksheet: React.Dispatch<React.SetStateAction<{ studentId: string; id: string; } | null>>;
  errorRedos: ErrorRedoTaskRecord[];
  setActiveErrorRedo: React.Dispatch<React.SetStateAction<ErrorRedoTaskRecord | null>>;
  listeningRedos: ListeningRedoWithSubmission[];
  setActiveListeningRedo: React.Dispatch<React.SetStateAction<ListeningRedoWithSubmission | null>>;
  onOpenExam: (code: string, options?: { studentId?: string | null | undefined; } | undefined) => void;
  setWritingFocusTaskId: React.Dispatch<React.SetStateAction<string | null>>;
  setWritingInitialSection: React.Dispatch<React.SetStateAction<"essays" | "clinic" | undefined>>;
  setWritingInitialClinicId: React.Dispatch<React.SetStateAction<string | null>>;
  setSpeakingFocusTaskId: React.Dispatch<React.SetStateAction<string | null>>;
  setSpeedReadingFocusTaskId: React.Dispatch<React.SetStateAction<string | null>>;
  setVideoWorksheets: React.Dispatch<React.SetStateAction<{ studentId: string; items: StudentVideoWorksheetSummary[]; } | null>>;
}

export function useStudentTaskNavigation({ setReadingFocusBookId, setReadingFocusSectionId, hubData, activeTab, readingBooksState,
  loadReadingBooks, activePin, setActiveTab, feedbackNotifications, setReadingFocusFeedbackToken,
  setOpenVideoWorksheet, errorRedos, setActiveErrorRedo, listeningRedos, setActiveListeningRedo,
  onOpenExam, setWritingFocusTaskId, setWritingInitialSection, setWritingInitialClinicId,
  setSpeakingFocusTaskId, setSpeedReadingFocusTaskId, setVideoWorksheets }: Options) {
  const handleOpenReadingBookshelf = useCallback(() => {
    setReadingFocusBookId(null);
    setReadingFocusSectionId(null);
    if (hubData && activeTab !== 'reading' && (readingBooksState === 'ready' || readingBooksState === 'error')) {
      void loadReadingBooks(activePin, hubData.student.id);
    }
    setActiveTab('reading');
  }, [activePin, activeTab, hubData?.student.id, loadReadingBooks, readingBooksState]);

  const handleOpenReadingBook = useCallback(
    (bookId: string) => {
      const unreadNotifForBook = feedbackNotifications.find(
        (n) =>
          isReadingFeedbackModule(n.module_type) &&
          !n.seen_at &&
          n.container_id === bookId
      );
      setReadingFocusBookId(bookId);
      setReadingFocusSectionId(unreadNotifForBook?.section_key ?? null);
      if (unreadNotifForBook) {
        setReadingFocusFeedbackToken((t) => t + 1);
      }
      setActiveTab('reading');
    },
    [feedbackNotifications]
  );

  const handleOpenUnifiedTask = useCallback(
    (task: UnifiedStudentTask) => {
      if (task.kind === 'video_worksheet' && task.targetId && hubData?.student.id) {
        setOpenVideoWorksheet({ studentId: hubData.student.id, id: task.targetId });
        return;
      }
      if (task.kind === 'error_redo' && task.targetId) {
        const match =
          errorRedos.find((r) => r.id === task.targetId) ?? null;
        if (match) {
          setActiveErrorRedo(match);
        }
        return;
      }
      if (task.kind === 'listening_redo' && task.targetId) {
        const match =
          listeningRedos.find((r) => r.task.id === task.targetId) ?? null;
        if (match) {
          setActiveListeningRedo(match);
        }
        return;
      }
      if (task.kind === 'exam' && task.examCode) {
        onOpenExam(task.examCode);
        return;
      }
      if (task.kind === 'writing') {
        setWritingFocusTaskId(task.targetId ?? null);
        setWritingInitialSection('essays');
        setWritingInitialClinicId(null);
        setActiveTab('writing');
        return;
      }
      if (task.kind === 'structure_clinic') {
        setWritingInitialSection('clinic');
        setWritingInitialClinicId(task.targetId ?? null);
        setActiveTab('writing');
        return;
      }
      if (task.kind === 'speaking') {
        setSpeakingFocusTaskId(task.targetId ?? null);
        setActiveTab('speaking');
        return;
      }
      if (task.kind === 'speed_reading') {
        setSpeedReadingFocusTaskId(task.targetId ?? null);
        setActiveTab('speed-reading');
        return;
      }
      if (task.kind === 'reading' || task.kind === 'worksheet') {
        if (task.targetId) {
          handleOpenReadingBook(task.targetId);
        } else {
          handleOpenReadingBookshelf();
        }
      }
    },
    [
      onOpenExam,
      listeningRedos,
      errorRedos,
      handleOpenReadingBook,
      handleOpenReadingBookshelf,
      hubData?.student.id,
    ]
  );

  const handleVideoWorksheetSubmitted = (submission: VideoWorksheetSubmission) => {
    const { id, assignment_id, student_id, submitted_at, reviewed_at } = submission;
    const summary = { id, assignment_id, student_id, submitted_at, reviewed_at };
    setVideoWorksheets((previous) => {
      if (!previous || previous.studentId !== submission.student_id) return previous;
      return {
        ...previous,
        items: previous.items.map((item) => item.assignment.id === submission.assignment_id
          ? { ...item, submission: summary } : item),
      };
    });
  };

  return { handleOpenUnifiedTask, handleOpenReadingBook, handleOpenReadingBookshelf,
    handleVideoWorksheetSubmitted };
}
