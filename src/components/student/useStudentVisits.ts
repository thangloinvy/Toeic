import React, { useEffect, useMemo, useRef } from 'react';
import { visitService } from '../../services/modules/visitService';
import type { StudentVideoWorksheetSummary } from '../../types/videoWorksheet';
import { ErrorRedoTaskRecord, ListeningRedoWithSubmission, StudentHubPayload, StudentReadingBookSummary } from '../../types';
import { type StudentHubTabId } from './studentHubHelpers';

interface Options {
  videoAssignmentId: string | null;
  videoWorksheets: { studentId: string; items: StudentVideoWorksheetSummary[]; } | null;
  hubData: StudentHubPayload | null;
  activeErrorRedo: ErrorRedoTaskRecord | null;
  activeListeningRedo: ListeningRedoWithSubmission | null;
  activeTab: StudentHubTabId;
  readingFocusBookId: string | null;
  readingBooks: StudentReadingBookSummary[];
  activeTabRef: React.RefObject<StudentHubTabId>;
}

export function useStudentVisits({ videoAssignmentId, videoWorksheets, hubData, activeErrorRedo, activeListeningRedo, activeTab,
  readingFocusBookId, readingBooks, activeTabRef }: Options) {
  const visitDetail = useMemo(() => {
    if (videoAssignmentId && videoWorksheets?.studentId === hubData?.student.id) {
      const vw = videoWorksheets?.items.find((x) => x.assignment.id === videoAssignmentId);
      return vw ? `Video: ${vw.assignment.title}` : 'Phiếu Video';
    }
    if (activeErrorRedo) return `Làm lại: ${activeErrorRedo.title}`;
    if (activeListeningRedo) return `Nghe 2 bước: ${activeListeningRedo.task.title}`;
    if (activeTab === 'reading' && readingFocusBookId) {
      const rb = readingBooks.find((b) => b.book.id === readingFocusBookId);
      return rb ? `Sách: ${rb.book.title}` : null;
    }
    return null;
  }, [
    videoAssignmentId,
    videoWorksheets,
    hubData?.student.id,
    activeErrorRedo,
    activeListeningRedo,
    activeTab,
    readingFocusBookId,
    readingBooks,
  ]);
  const visitDetailRef = useRef(visitDetail);
  visitDetailRef.current = visitDetail;

  // Ghi nhận lượt vào web + ngữ cảnh bài đang mở; lỗi thì bỏ qua.
  const visitStudentId = hubData?.student.id;
  useEffect(() => {
    if (!visitStudentId) return;
    void visitService.recordStudentVisit({
      tab: activeTab,
      studentId: visitStudentId,
      detail: visitDetail,
    });
  }, [visitStudentId, activeTab, visitDetail]);
  useEffect(() => {
    if (!visitStudentId) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void visitService.recordStudentVisit({
          tab: activeTabRef.current,
          studentId: visitStudentId,
          detail: visitDetailRef.current,
        });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [visitStudentId]);
}
