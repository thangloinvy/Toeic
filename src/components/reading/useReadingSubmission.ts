import type { ReadingAccess } from './useReadingBookPreview';
import type { ReadingNavRow } from './readingQuestionNavModel';
import { firstMissingCorrection } from '../../utils/trueFalse';
import type { ReadingReference } from './readingReferenceModel';
import React, { useMemo } from 'react';
import { dataService } from '../../services/dataService';
import { ReadingSectionRecord, ReadingStudentActivityAnswer, StudentReadingBookSummary } from '../../types';
import type { ReadingActivityRecord } from '../../types/reading';

interface Options {
  activeActivities: ReadingActivityRecord[];
  currentSectionAnswers: Record<string, ReadingStudentActivityAnswer>;
  navigationRows: ReadingNavRow[];
  selectNavigationRow: (row: ReadingNavRow, feedbackKey?: string | undefined) => void;
  setMobilePane: React.Dispatch<React.SetStateAction<"story" | "exercises">>;
  activeBookId: string | null;
  activeSectionId: string | null;
  activeSection: ReadingSectionRecord | undefined;
  onNotify: ((msg: string, type?: "error" | "success" | "info" | undefined) => void) | undefined;
  autoSaveTimerRef: React.RefObject<number | null>;
  submitting: boolean;
  setNavSelection: React.Dispatch<React.SetStateAction<{ section: string; key: string; request: number; feedbackKey?: string | undefined; } | undefined>>;
  saveSeqRef: React.RefObject<Record<string, number>>;
  setSubmitting: React.Dispatch<React.SetStateAction<boolean>>;
  referencePage: ReadingReference | null;
  resolveTimedReadingPayload: (secId: string, secObj?: ReadingSectionRecord | undefined) => { readingDurationSeconds: number; readingWpm: number; } | { readingDurationSeconds?: undefined; readingWpm?: undefined; };
  setTimedReadingBySec: React.Dispatch<React.SetStateAction<Record<string, { durationSeconds: number; wpm: number; }>>>;
  submittedVersion: string | null;
  sectionElapsedRef: React.RefObject<Record<string, number>>;
  setRetryingSections: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  clearReadingDraftBackup: (bookId: string, sectionId: string) => void;
  retrying: boolean;
  retryDraftId: (sectionId: string) => string;
  pendingDraftRef: React.RefObject<{ bookId: string; sectionId: string; answers: Record<string, ReadingStudentActivityAnswer>; } | null>;
  setDraftSaveStateBySec: React.Dispatch<React.SetStateAction<Record<string, "idle" | "error" | "saving" | "saved">>>;
  setShowAllExplanations: React.Dispatch<React.SetStateAction<boolean>>;
  setExpandedActivityExplanations: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setRetryRequest: React.Dispatch<React.SetStateAction<{ activityId: string; itemId: string | null; nonce: number; } | null>>;
  setActiveEvidenceTarget: React.Dispatch<React.SetStateAction<{ activityId: string; itemId: string; } | null>>;
  loadBookDetail: (bookId: string, preserveActiveSec?: boolean) => Promise<void>;
  shelf: { books: readonly StudentReadingBookSummary[]; state: "idle" | "loading" | "ready" | "error"; refresh: () => void; } | undefined;
  isWorksheet: boolean;
  onWorksheetSubmitted: (() => void) | undefined;
  setCheerSection: React.Dispatch<React.SetStateAction<{ book: string; section: string; } | null>>;
  openReadingSection: (id: string) => void;
}

export function useReadingSubmission({ activeActivities, currentSectionAnswers, navigationRows, selectNavigationRow, setMobilePane,
  activeBookId, activeSectionId, activeSection, onNotify, autoSaveTimerRef, submitting, preview,
  setNavSelection, saveSeqRef, setSubmitting, referencePage, resolveTimedReadingPayload,
  setTimedReadingBySec, pin, submittedVersion, sectionElapsedRef, setRetryingSections,
  clearReadingDraftBackup, retrying, retryDraftId, pendingDraftRef, setDraftSaveStateBySec,
  setShowAllExplanations, setExpandedActivityExplanations, setRetryRequest, setActiveEvidenceTarget,
  loadBookDetail, shelf, isWorksheet, onWorksheetSubmitted, setCheerSection, openReadingSection }: Options & ReadingAccess) {
  const missingCorrection = useMemo(() => firstMissingCorrection(activeActivities, currentSectionAnswers),
    [activeActivities, currentSectionAnswers]);
  const goToCorrection = () => {
    if (!missingCorrection) return;
    const { activityId, itemId } = missingCorrection;
    const row = navigationRows.find(r => r.activityId === activityId && r.itemId === itemId);
    if (row) selectNavigationRow(row);
    else setMobilePane('exercises');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const field = document.getElementById(`tf-${activityId}-${itemId}`);
      field?.scrollIntoView({ block: 'center' });
      field?.focus({ preventScroll: true });
    }));
  };

  const handleSubmitSection = async (opts?: { advanceToSectionId?: string | null }) => {
    if (!activeBookId || !activeSectionId || !activeSection) return;
    if (missingCorrection) {
      goToCorrection();
      onNotify?.('Em cần viết lại các câu đã chọn False trước khi nộp bài.', 'info');
      return;
    }
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }

    if (submitting) return;
    if (preview) {
      preview.submit(currentSectionAnswers, activeSectionId);
      setNavSelection(undefined);
      if (opts?.advanceToSectionId) openReadingSection(opts.advanceToSectionId);
      return;
    }
    saveSeqRef.current[activeSectionId] = (saveSeqRef.current[activeSectionId] ?? 0) + 1;
    const submittingSecTitle = activeSection.title;
    setSubmitting(true);
    try {
      const wpmPayload = referencePage ? {} : resolveTimedReadingPayload(activeSectionId, activeSection);
      if (wpmPayload.readingWpm && wpmPayload.readingDurationSeconds) {
        setTimedReadingBySec((prev) => ({
          ...prev,
          [activeSectionId]: {
            durationSeconds: wpmPayload.readingDurationSeconds,
            wpm: wpmPayload.readingWpm,
          },
        }));
      }
      const savedSubmission = await dataService.saveStudentReadingSection({
        pin,
        bookId: activeBookId,
        sectionId: activeSectionId,
        answers: currentSectionAnswers,
        status: 'submitted',
        expectedVersion: submittedVersion,
        timeSpentSeconds: sectionElapsedRef.current[activeSectionId] ?? 0,
        ...wpmPayload,
      });
      setRetryingSections((prev) => ({ ...prev, [activeSectionId]: false }));
      clearReadingDraftBackup(activeBookId, activeSectionId);
      if (retrying) clearReadingDraftBackup(activeBookId, retryDraftId(activeSectionId));
      pendingDraftRef.current = null;
      setDraftSaveStateBySec((prev) => ({ ...prev, [activeSectionId]: 'saved' }));
      setShowAllExplanations(true);
      setExpandedActivityExplanations({});
      setNavSelection(undefined);
      setRetryRequest(null);
      setActiveEvidenceTarget(null);
      // Tải lại chi tiết sách để nhận answer_key đối chiếu cho section vừa nộp
      await loadBookDetail(activeBookId, true);
      shelf?.refresh();
      if (isWorksheet) onWorksheetSubmitted?.();
      if (!referencePage && !opts?.advanceToSectionId && (savedSubmission.status === 'submitted' || savedSubmission.status === 'reviewed')) {
        setCheerSection({ book: activeBookId, section: activeSectionId });
      }
      if (referencePage) {
        onNotify?.('Đã lưu tiến độ đọc.');
      } else if (opts?.advanceToSectionId) {
        openReadingSection(opts.advanceToSectionId);
        onNotify?.(`Đã hoàn tất "${submittingSecTitle}" và chuyển sang mục tiếp theo!`);
      } else {
        onNotify?.(`Đã nộp mục "${submittingSecTitle}" thành công!`);
      }
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : (referencePage ? 'Chưa lưu được tiến độ đọc.' : 'Không thể nộp mục này.'),
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return { handleSubmitSection, missingCorrection, goToCorrection };
}
