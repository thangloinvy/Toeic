import type { ShelfOpenIntent } from './StudentReadingTab';
import { isReadingSubmissionCompletedByStudent } from '../../utils/progressStatusHelpers';
import React, { useCallback, useEffect } from 'react';
import { dataService } from '../../services/dataService';
import { ReadingStudentActivityAnswer, StudentFeedbackNotificationRecord, StudentReadingBookDetailPayload } from '../../types';
import { isSubmissionRedoPendingForStudent } from '../../utils/readingFeedbackCodec';
import { isReadingFeedbackModule } from '../../types';
import { SplitLayoutChoice } from './ReadingChapterStoryPanel';

interface Options {
  pin: string | undefined;
  detailRequest: React.RefObject<number>;
  setLoadingDetail: React.Dispatch<React.SetStateAction<boolean>>;
  setRetryingSections: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setBookDetail: React.Dispatch<React.SetStateAction<StudentReadingBookDetailPayload | null>>;
  sectionElapsedRef: React.RefObject<Record<string, number>>;
  readReadingDraftBackup: (bookId: string, sectionId: string) => { answers: Record<string, ReadingStudentActivityAnswer>; updatedAt: number; } | null;
  setDraftAnswersBySec: React.Dispatch<React.SetStateAction<Record<string, Record<string, ReadingStudentActivityAnswer>>>>;
  setTimedReadingBySec: React.Dispatch<React.SetStateAction<Record<string, { durationSeconds: number; wpm: number; }>>>;
  feedbackNotificationsRef: React.RefObject<StudentFeedbackNotificationRecord[]>;
  initialSectionId: string | null;
  initialBookId: string | null;
  pendingShelfIntentRef: React.RefObject<{ bookId: string; intent: ShelfOpenIntent; } | null>;
  setPendingTocBookId: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveSectionId: React.Dispatch<React.SetStateAction<string | null>>;
  onNotify: ((msg: string, type?: "error" | "success" | "info" | undefined) => void) | undefined;
  setActiveBookId: React.Dispatch<React.SetStateAction<string | null>>;
  student: { id: string; name: string; } | undefined;
  focusFeedbackToken: number;
  activeBookId: string | null;
  bookDetail: StudentReadingBookDetailPayload | null;
  activeSectionId: string | null;
  lastAppliedFocusTokenRef: React.RefObject<number>;
  splitLayoutChoice: SplitLayoutChoice;
  setSplitLayoutChoice: React.Dispatch<React.SetStateAction<SplitLayoutChoice>>;
  setFeedbackDestination: React.Dispatch<React.SetStateAction<{ book: string; section: string; } | null>>;
  feedbackDestination: { book: string; section: string; } | null;
  loadingDetail: boolean;
  feedbackBoxRef: React.RefObject<HTMLDivElement | null>;
  setHighlightFeedbackRing: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useReadingBookDetail({ pin, detailRequest, setLoadingDetail, setRetryingSections, setBookDetail, sectionElapsedRef,
  readReadingDraftBackup, setDraftAnswersBySec, setTimedReadingBySec, feedbackNotificationsRef,
  initialSectionId, initialBookId, pendingShelfIntentRef, setPendingTocBookId, setActiveSectionId,
  onNotify, setActiveBookId, student, focusFeedbackToken, activeBookId, bookDetail, activeSectionId,
  lastAppliedFocusTokenRef, splitLayoutChoice, setSplitLayoutChoice, setFeedbackDestination,
  feedbackDestination, loadingDetail, feedbackBoxRef, setHighlightFeedbackRing }: Options) {
  const loadBookDetail = useCallback(
    async (bookId: string, preserveActiveSec = false) => {
      if (pin === undefined) return;
      const request = ++detailRequest.current;
      setLoadingDetail(true);
      try {
        const detail = await dataService.getReadingBookDetail(pin, bookId);
        if (request !== detailRequest.current) return;
        // Restoring receipts also exits the corresponding local edit sessions.
        // Reopening an edit reads only the backup tied to the new receipt.
        setRetryingSections({});
        setBookDetail(detail);

        const initialDrafts: Record<
          string,
          Record<string, ReadingStudentActivityAnswer>
        > = {};
        const initialTimed: Record<
          string,
          { durationSeconds: number; wpm: number }
        > = {};
        for (const sub of detail.submissions) {
          initialDrafts[sub.section_id] = sub.answers ?? {};
          sectionElapsedRef.current[sub.section_id] = sub.time_spent_seconds ?? 0;
          if ((sub.reading_duration_seconds ?? 0) > 0 || (sub.reading_wpm ?? 0) > 0) {
            initialTimed[sub.section_id] = {
              durationSeconds: sub.reading_duration_seconds ?? 0,
              wpm: sub.reading_wpm ?? 0,
            };
          }
          // Restore local backup if it is newer than server draft (e.g., offline / tab closed).
          if (!isReadingSubmissionCompletedByStudent(sub)) {
            const localBackup = readReadingDraftBackup(bookId, sub.section_id);
            const serverTs = sub.updated_at ? Date.parse(sub.updated_at) : 0;
            if (localBackup && localBackup.updatedAt > serverTs) {
              initialDrafts[sub.section_id] = {
                ...initialDrafts[sub.section_id],
                ...localBackup.answers,
              };
            }
          }
        }
        // Also restore local backup for sections that have no server submission yet.
        for (const sec of detail.sections) {
          if (initialDrafts[sec.id]) continue;
          const localBackup = readReadingDraftBackup(bookId, sec.id);
          if (localBackup && Object.keys(localBackup.answers).length > 0) {
            initialDrafts[sec.id] = localBackup.answers;
          }
        }
        setDraftAnswersBySec((prev) => ({ ...prev, ...initialDrafts }));
        setTimedReadingBySec((prev) => ({ ...prev, ...initialTimed }));

        if (!preserveActiveSec) {
          const sortedDetailSecs = [...detail.sections].sort(
            (a, b) => a.sort_order - b.sort_order
          );
          const subBySec = new Map(detail.submissions.map((s) => [s.section_id, s]));
          const bookNotifs = feedbackNotificationsRef.current.filter(
            (n) =>
              isReadingFeedbackModule(n.module_type) &&
              (!n.container_id || n.container_id === bookId)
          );
          const subById = new Map(detail.submissions.map((s) => [s.id, s]));
          const matchedDeepSec =
            initialSectionId && (!initialBookId || initialBookId === bookId)
              ? sortedDetailSecs.find(
                  (s) =>
                    s.id === initialSectionId ||
                    s.title.toLowerCase() === initialSectionId.toLowerCase()
                ) ??
                (() => {
                  const matchedNotif = bookNotifs.find(
                    (n) => n.section_key === initialSectionId || n.source_id === initialSectionId
                  );
                  const movedSecId = matchedNotif
                    ? subById.get(matchedNotif.source_id)?.section_id
                    : undefined;
                  return movedSecId
                    ? sortedDetailSecs.find((s) => s.id === movedSecId)
                    : undefined;
                })()
              : undefined;
          const firstUnreadFeedbackSec = sortedDetailSecs.find((s) =>
            bookNotifs.some(
              (n) =>
                !n.seen_at &&
                (n.section_key === s.id || subById.get(n.source_id)?.section_id === s.id)
            )
          );
          const firstUnlocked =
            sortedDetailSecs.find((s) => s.is_unlocked) ??
            sortedDetailSecs[0];
          // Ưu tiên hàng đầu: mở mục giáo viên yêu cầu sửa lại (Redo)
          const firstRedo = sortedDetailSecs.find(
            (s) =>
              s.is_unlocked &&
              isSubmissionRedoPendingForStudent(subBySec.get(s.id))
          );
          // Nếu không có Redo, mở mục đầu tiên chưa nộp
          const submittedIds = new Set(
            detail.submissions
              .filter(isReadingSubmissionCompletedByStudent)
              .map((s) => s.section_id)
          );
          const firstTodo = sortedDetailSecs.find(
            (s) => s.is_unlocked && !submittedIds.has(s.id)
          );
          const pendingIntent =
            pendingShelfIntentRef.current?.bookId === bookId
              ? pendingShelfIntentRef.current.intent
              : null;
          if (pendingShelfIntentRef.current?.bookId === bookId) {
            pendingShelfIntentRef.current = null;
          }
          const latestSubmittedSec =
            pendingIntent === 'review'
              ? [...sortedDetailSecs]
                  .filter((s) => submittedIds.has(s.id))
                  .sort((a, b) => {
                    const sa = subBySec.get(a.id);
                    const sb = subBySec.get(b.id);
                    const ta = sa?.reviewed_at || sa?.submitted_at || '';
                    const tb = sb?.reviewed_at || sb?.submitted_at || '';
                    return tb.localeCompare(ta) || b.sort_order - a.sort_order;
                  })[0]
              : undefined;
          if (pendingIntent === 'toc') {
            setPendingTocBookId(bookId);
          }
          setActiveSectionId(
            (
              latestSubmittedSec ??
              matchedDeepSec ??
              firstUnreadFeedbackSec ??
              firstRedo ??
              firstTodo ??
              firstUnlocked
            )?.id ?? null
          );
        }
      } catch (err) {
        if (request !== detailRequest.current) return;
        onNotify?.(
          err instanceof Error ? err.message : 'Không thể mở chi tiết sách.',
          'error'
        );
        setActiveBookId(null);
      } finally {
        if (request === detailRequest.current) setLoadingDetail(false);
      }
    },
    [pin, student?.id, initialBookId, initialSectionId, onNotify]
  );

  useEffect(() => {
    if (initialBookId) {
      setActiveBookId(initialBookId);
    }
  }, [initialBookId, focusFeedbackToken]);

  useEffect(() => {
    if (activeBookId) {
      void loadBookDetail(activeBookId, false);
    } else {
      setBookDetail(null);
      setLoadingDetail(false);
    }
    return () => { detailRequest.current++; };
  }, [activeBookId, loadBookDetail]);

  // Treat feedback links as one-time navigation requests, not a persistent section selection.
  useEffect(() => {
    if (!bookDetail || !activeSectionId || !initialSectionId || focusFeedbackToken <= 0 ||
      lastAppliedFocusTokenRef.current === focusFeedbackToken ||
      bookDetail.book.id !== activeBookId ||
      (initialBookId && bookDetail.book.id !== initialBookId)) return;
    lastAppliedFocusTokenRef.current = focusFeedbackToken;
    if (splitLayoutChoice === 'story_full') {
      setSplitLayoutChoice('balanced');
    }
    if (initialSectionId) {
      const target =
        bookDetail.sections.find(
          (s) =>
            s.id === initialSectionId ||
            s.title.toLowerCase() === initialSectionId.toLowerCase()
        ) ??
        (() => {
          const n = feedbackNotificationsRef.current.find(
            (item) =>
              isReadingFeedbackModule(item.module_type) &&
              (item.section_key === initialSectionId ||
                item.source_id === initialSectionId)
          );
          const sub = n
            ? bookDetail.submissions.find((s) => s.id === n.source_id)
            : undefined;
          return sub
            ? bookDetail.sections.find((s) => s.id === sub.section_id)
            : undefined;
        })();
      if (target && target.is_unlocked) {
        setActiveSectionId(target.id);
        setFeedbackDestination({ book: bookDetail.book.id, section: target.id });
      }
    }
  }, [activeBookId, bookDetail, focusFeedbackToken, initialBookId, initialSectionId, activeSectionId, splitLayoutChoice]);

  useEffect(() => {
    if (!feedbackDestination || feedbackDestination.book !== activeBookId ||
      feedbackDestination.section !== activeSectionId || loadingDetail) return;
    let clearHighlight = 0;
    const t = window.setTimeout(() => {
      if (feedbackBoxRef.current) {
        feedbackBoxRef.current.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
        setHighlightFeedbackRing(true);
        clearHighlight = window.setTimeout(() => setHighlightFeedbackRing(false), 2600);
      }
    }, 220);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(clearHighlight);
      if (clearHighlight) setHighlightFeedbackRing(false);
    };
  }, [feedbackDestination, activeBookId, activeSectionId, loadingDetail]);

  return { loadBookDetail };
}
