import type { ReadingAccess } from './useReadingBookPreview';
import React, { useMemo, useState } from 'react';
import { dataService } from '../../services/dataService';
import { getMultiSelectRemediationAnswerKey, MultiSelectRemediationState, ReadingSectionRecord, ReadingStudentActivityAnswer, ReadingSubmissionRecord, ShortAnswerPayload, ShortAnswerStudentResponse, StudentReadingBookSummary, WritingProjectStudentResponse } from '../../types';
import { computeMultiSelectRemediationProgress, getMultiSelectRemediationTasks, isMultiSelectRemediationState } from '../../utils/multiSelectRemediationEngine';
import { questionRequiresReadingRedo } from '../../utils/readingFeedbackCodec';
import type { ReadingActivityRecord } from '../../types/reading';

interface Options {
  isSubmittedView: boolean;
  activeSub: ReadingSubmissionRecord | undefined;
  activeActivities: ReadingActivityRecord[];
  activeBookId: string | null;
  activeSectionId: string | null;
  setDraftAnswersBySec: React.Dispatch<React.SetStateAction<Record<string, Record<string, ReadingStudentActivityAnswer>>>>;
  submittedVersion: string | null;
  sectionElapsedRef: React.RefObject<Record<string, number>>;
  resolveTimedReadingPayload: (secId: string, secObj?: ReadingSectionRecord | undefined) => { readingDurationSeconds: number; readingWpm: number; } | { readingDurationSeconds?: undefined; readingWpm?: undefined; };
  activeSection: ReadingSectionRecord | undefined;
  loadBookDetail: (bookId: string, preserveActiveSec?: boolean) => Promise<void>;
  shelf: { books: readonly StudentReadingBookSummary[]; state: "idle" | "loading" | "ready" | "error"; refresh: () => void; } | undefined;
  onNotify: ((msg: string, type?: "error" | "success" | "info" | undefined) => void) | undefined;
  redoDrafts: Record<string, string>;
  setSubmittingRedo: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useReadingRemediation({ isSubmittedView, activeSub, activeActivities, activeBookId, activeSectionId, preview,
  setDraftAnswersBySec, pin, submittedVersion, sectionElapsedRef, resolveTimedReadingPayload,
  activeSection, loadBookDetail, shelf, onNotify, redoDrafts, setSubmittingRedo }: Options & ReadingAccess) {
  const [savingRemediationActId, setSavingRemediationActId] = useState<string | null>(null);
  const [activeEvidenceTarget, setActiveEvidenceTarget] = useState<{
    activityId: string;
    itemId: string;
  } | null>(null);
  const [pickedEvidenceSignal, setPickedEvidenceSignal] = useState<{
    activityId: string;
    itemId: string;
    text: string;
    nonce: number;
  } | null>(null);

  const multiSelectRemediationInfo = useMemo(() => {
    if (!isSubmittedView || !activeSub) {
      return {
        hasAnyRemediation: false,
        allRemediationCompleted: true,
        firstPendingActivityId: null as string | null,
        firstActivityId: null as string | null,
      };
    }
    let hasAny = false;
    let allDone = true;
    let firstPendingId: string | null = null;
    let firstId: string | null = null;

    for (const act of activeActivities) {
      const rem = getMultiSelectRemediationTasks(act, activeSub.answers?.[act.id]);
      if (!rem.needsRemediation) continue;
      hasAny = true;
      if (!firstId) firstId = act.id;
      const savedRaw = activeSub.answers?.[getMultiSelectRemediationAnswerKey(act.id)];
      const savedState = isMultiSelectRemediationState(savedRaw) ? savedRaw : null;
      const prog = computeMultiSelectRemediationProgress(rem.tasks, savedState);
      if (!prog.allPassed) {
        allDone = false;
        if (!firstPendingId) firstPendingId = act.id;
      }
    }

    return {
      hasAnyRemediation: hasAny,
      allRemediationCompleted: allDone,
      firstPendingActivityId: firstPendingId,
      firstActivityId: firstId,
    };
  }, [isSubmittedView, activeSub, activeActivities]);

  const handleSaveMultiSelectRemediation = async (
    actId: string,
    nextState: MultiSelectRemediationState
  ) => {
    if (!activeBookId || !activeSectionId || !activeSub) return;
    if (preview) {
      const answers = { ...activeSub.answers, [getMultiSelectRemediationAnswerKey(actId)]: nextState };
      setDraftAnswersBySec(prev => ({ ...prev, [activeSectionId]: answers }));
      preview.submit(answers, activeSectionId);
      return;
    }
    setSavingRemediationActId(actId);
    try {
      const nextAnswers: Record<string, ReadingStudentActivityAnswer> = {
        ...(activeSub.answers ?? {}),
        [getMultiSelectRemediationAnswerKey(actId)]: nextState,
      };
      await dataService.saveStudentReadingSection({
        pin,
        bookId: activeBookId,
        sectionId: activeSectionId,
        answers: nextAnswers,
        status: 'submitted',
        expectedVersion: submittedVersion,
        timeSpentSeconds: sectionElapsedRef.current[activeSectionId] ?? 0,
        ...resolveTimedReadingPayload(activeSectionId, activeSection),
      });
      await loadBookDetail(activeBookId, true);
      shelf?.refresh();
      if (nextState.completed) {
        onNotify?.('Tuyệt vời! Em đã hoàn thành sửa lỗi & tìm bằng chứng ✓', 'success');
      }
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể lưu bài sửa lỗi.',
        'error'
      );
    } finally {
      setSavingRemediationActId(null);
    }
  };

  const handleSubmitRedoRewrites = async () => {
    if (preview || !activeBookId || !activeSectionId || !activeSection || !activeSub) return;
    const missingItems: string[] = [];
    const nextAnswers: Record<string, ReadingStudentActivityAnswer> = {
      ...(activeSub.answers ?? {}),
    };

    for (const act of activeActivities) {
      if (act.activity_type === 'short_answer') {
        const p = act.payload as ShortAnswerPayload;
        const currAns = (nextAnswers[act.id] ?? {}) as ShortAnswerStudentResponse;
        const nextRewrites: Record<string, string> = { ...(currAns.redo_rewrites ?? {}) };
        (p.questions ?? []).forEach((q, qIdx) => {
          const compositeKey = `${act.id}__${q.id}`;
          const typed = (redoDrafts[compositeKey] ?? nextRewrites[q.id] ?? '').trim();
          const requires = questionRequiresReadingRedo(activeSub.teacher_item_notes, act.id, q.id, qIdx);
          if (requires) {
            if (!typed) {
              missingItems.push(`${act.title || 'Exercise'} · Câu ${qIdx + 1}`);
            } else {
              nextRewrites[q.id] = typed;
            }
          } else if (typed) {
            nextRewrites[q.id] = typed;
          }
        });
        nextAnswers[act.id] = {
          ...currAns,
          redo_rewrites: nextRewrites,
        };
      } else if (act.activity_type === 'writing_project') {
        const currAns = (nextAnswers[act.id] ?? {
          text: '',
        }) as WritingProjectStudentResponse;
        const compositeKey = `${act.id}__project`;
        const typed = (redoDrafts[compositeKey] ?? currAns.redo_rewrite ?? '').trim();
        const requires = questionRequiresReadingRedo(activeSub.teacher_item_notes, act.id, 'project', 0);
        if (requires && !typed) {
          missingItems.push(act.title || 'Writing Project');
        } else if (typed) {
          nextAnswers[act.id] = {
            ...currAns,
            redo_rewrite: typed,
          };
        }
      }
    }

    if (missingItems.length > 0) {
      onNotify?.(
        `Em hãy gõ lại câu chuẩn ở: ${missingItems[0]} trước khi gửi lại thầy/cô nhé!`,
        'error'
      );
      return;
    }

    setSubmittingRedo(true);
    try {
      await dataService.saveStudentReadingSection({
        pin,
        bookId: activeBookId,
        sectionId: activeSectionId,
        answers: nextAnswers,
        status: 'submitted',
        expectedVersion: submittedVersion,
        timeSpentSeconds: sectionElapsedRef.current[activeSectionId] ?? 0,
      });
      await loadBookDetail(activeBookId, true);
      shelf?.refresh();
      onNotify?.('Tuyệt vời! Đã gửi các câu em vừa viết lại cho Thầy/Cô duyệt.');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể gửi bản viết lại.',
        'error'
      );
    } finally {
      setSubmittingRedo(false);
    }
  };

  return { setActiveEvidenceTarget, multiSelectRemediationInfo, handleSubmitRedoRewrites,
    savingRemediationActId, pickedEvidenceSignal, activeEvidenceTarget,
    handleSaveMultiSelectRemediation, setPickedEvidenceSignal };
}
