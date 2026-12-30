import { fetchDueParaphraseCount } from '../../services/paraphraseService';
import React, { useEffect, useRef } from 'react';
import { parseCurrentRoute, parseStudentHubUrlState, syncStudentHubUrlState, type StudentFocusedRoomKind } from '../../utils/routing';
import { parseStudentDeepLink } from '../../utils/studentAssignmentLinks';
import { ErrorBankRecord, ErrorRedoTaskRecord, ListeningRedoWithSubmission, StudentHubPayload } from '../../types';
import { type StudentHubTabId } from './studentHubHelpers';

interface Options {
  videoAssignmentId: string | null;
  activeErrorRedo: ErrorRedoTaskRecord | null;
  activeListeningRedo: ListeningRedoWithSubmission | null;
  activeSelfPractice: { title: string; subtitle?: string | undefined; items: ErrorBankRecord[]; batchEndIndex?: number | undefined; } | null;
  setDueParaphraseCount: React.Dispatch<React.SetStateAction<number>>;
  paraphraseStudentId: string | undefined;
  activeTab: StudentHubTabId;
  pendingDeepVideoIdRef: React.RefObject<string | null>;
  hubData: StudentHubPayload | null;
  readingFocusBookId: string | null;
  readingFocusSectionId: string | null;
  writingFocusTaskId: string | null;
  speakingFocusTaskId: string | null;
  speedReadingFocusTaskId: string | null;
  writingInitialClinicId: string | null;
  setOpenVideoWorksheet: React.Dispatch<React.SetStateAction<{ studentId: string; id: string; } | null>>;
  setActiveErrorRedo: React.Dispatch<React.SetStateAction<ErrorRedoTaskRecord | null>>;
  setActiveListeningRedo: React.Dispatch<React.SetStateAction<ListeningRedoWithSubmission | null>>;
  setActiveSelfPractice: React.Dispatch<React.SetStateAction<{ title: string; subtitle?: string | undefined; items: ErrorBankRecord[]; batchEndIndex?: number | undefined; } | null>>;
  setActiveTab: React.Dispatch<React.SetStateAction<StudentHubTabId>>;
  setReadingFocusBookId: React.Dispatch<React.SetStateAction<string | null>>;
  setReadingFocusSectionId: React.Dispatch<React.SetStateAction<string | null>>;
  setWritingFocusTaskId: React.Dispatch<React.SetStateAction<string | null>>;
  setWritingInitialClinicId: React.Dispatch<React.SetStateAction<string | null>>;
  setWritingInitialSection: React.Dispatch<React.SetStateAction<"essays" | "clinic" | undefined>>;
  setSpeakingFocusTaskId: React.Dispatch<React.SetStateAction<string | null>>;
  setSpeedReadingFocusTaskId: React.Dispatch<React.SetStateAction<string | null>>;
}

export function useStudentNavigation({ videoAssignmentId, activeErrorRedo, activeListeningRedo, activeSelfPractice, setDueParaphraseCount,
  paraphraseStudentId, activeTab, pendingDeepVideoIdRef, hubData, readingFocusBookId,
  readingFocusSectionId, writingFocusTaskId, speakingFocusTaskId, speedReadingFocusTaskId,
  writingInitialClinicId, setOpenVideoWorksheet, setActiveErrorRedo, setActiveListeningRedo,
  setActiveSelfPractice, setActiveTab, setReadingFocusBookId, setReadingFocusSectionId,
  setWritingFocusTaskId, setWritingInitialClinicId, setWritingInitialSection, setSpeakingFocusTaskId,
  setSpeedReadingFocusTaskId }: Options) {
  // Sync StudentHub URL (?tab, ?room, ?bookId) and handle mobile edge-swipe Back safely
  const activeFocusedRoomKind: StudentFocusedRoomKind | null = videoAssignmentId
    ? 'video'
    : activeErrorRedo
      ? 'error_redo'
      : activeListeningRedo
        ? 'listening_redo'
        : activeSelfPractice
          ? 'practice'
          : null;
  useEffect(() => {
    let current = true;
    setDueParaphraseCount(0);
    if (paraphraseStudentId && activeTab === 'assignments' && !activeFocusedRoomKind && !pendingDeepVideoIdRef.current) {
      void fetchDueParaphraseCount(paraphraseStudentId)
        .then(count => { if (current) setDueParaphraseCount(count); }).catch(() => {});
    }
    return () => { current = false; };
  }, [activeTab, activeFocusedRoomKind, paraphraseStudentId]);
  const studentUrlPrevRef = useRef<{
    tab: StudentHubTabId;
    room: StudentFocusedRoomKind | null;
  }>({ tab: activeTab, room: null });

  useEffect(() => {
    if (!hubData) return;
    if (pendingDeepVideoIdRef.current) return;
    const prev = studentUrlPrevRef.current;
    const enteringRoom = prev.room === null && activeFocusedRoomKind !== null;
    const switchingTab = prev.tab !== activeTab && activeFocusedRoomKind === null;
    if (switchingTab || enteringRoom) window.scrollTo({ top: 0, behavior: 'instant' });
    const mode: 'push' | 'replace' = enteringRoom || switchingTab ? 'push' : 'replace';
    studentUrlPrevRef.current = { tab: activeTab, room: activeFocusedRoomKind };
    syncStudentHubUrlState(
      {
        tab: activeTab,
        room: activeFocusedRoomKind,
        bookId: activeTab === 'reading' ? readingFocusBookId : null,
        sectionId: activeTab === 'reading' && readingFocusBookId ? readingFocusSectionId : null,
        videoId: activeFocusedRoomKind === 'video' ? videoAssignmentId : null,
        taskId:
          activeTab === 'writing'
            ? writingFocusTaskId
            : activeTab === 'speaking'
              ? speakingFocusTaskId
              : activeTab === 'speed-reading'
                ? speedReadingFocusTaskId
                : null,
        clinicId: activeTab === 'writing' ? writingInitialClinicId : null,
      },
      mode
    );
  }, [
    hubData,
    activeTab,
    activeFocusedRoomKind,
    readingFocusBookId,
    readingFocusSectionId,
    videoAssignmentId,
    writingFocusTaskId,
    writingInitialClinicId,
    speakingFocusTaskId,
    speedReadingFocusTaskId,
  ]);

  useEffect(() => {
    const onPopState = () => {
      if (parseCurrentRoute().portal !== 'student_hub') return;
      const next = parseStudentHubUrlState();
      const deep = parseStudentDeepLink();
      if (!next.room) {
        setOpenVideoWorksheet(null);
        setActiveErrorRedo(null);
        setActiveListeningRedo(null);
        setActiveSelfPractice(null);
      } else if (next.room === 'video' && deep.videoId && hubData?.student.id) {
        setOpenVideoWorksheet({ studentId: hubData.student.id, id: deep.videoId });
      }
      if (next.tab) {
        studentUrlPrevRef.current = { tab: next.tab, room: next.room };
        setActiveTab(next.tab);
      }
      if (next.tab === 'reading') {
        setReadingFocusBookId(deep.bookId ?? next.bookId);
        setReadingFocusSectionId(deep.sectionId);
      } else if (next.tab === 'writing') {
        setWritingFocusTaskId(deep.taskId);
        setWritingInitialClinicId(deep.clinicId);
        if (deep.clinicId) setWritingInitialSection('clinic');
      } else if (next.tab === 'speaking') {
        setSpeakingFocusTaskId(deep.taskId);
      } else if (next.tab === 'speed-reading') {
        setSpeedReadingFocusTaskId(deep.taskId);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [hubData?.student.id]);
}
