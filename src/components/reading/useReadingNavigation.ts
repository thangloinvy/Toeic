import { buildReadingContexts } from './readingContexts';
import { dialogueExercises, dialogueNavigation } from './dialogueExerciseModel';
import { resolveQuestionPairs, linkReadingNavigation } from './readingLinkedQuestionAnswers';
import { attachReadingReviewStatuses, buildReadingNavigation, computeReadingReviewBreakdown, readingNavKey, type ReadingNavRow } from './readingQuestionNavModel';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ReadingSectionRecord, ReadingStudentActivityAnswer, ReadingSubmissionRecord, StudentReadingBookDetailPayload } from '../../types';
import { useSentenceLinks } from './useSentenceLinks';
import { storyChildren, storyNavigation, storyReviewActivities } from './sentenceStoryModel';
import { type LabeledEvidenceMark } from '../../utils/evidenceHighlightHelper';
import type { ReadingActivityRecord } from '../../types/reading';

interface Options {
  progressBookEnabled: boolean;
  isSubmittedView: boolean;
  previewKeys: boolean;
  activeSection: ReadingSectionRecord | undefined;
  activeActivities: ReadingActivityRecord[];
  activeSectionId: string | null;
  bookDetail: StudentReadingBookDetailPayload | null;
  isWorksheet: boolean;
  currentSectionAnswers: Record<string, ReadingStudentActivityAnswer>;
  activeSub: ReadingSubmissionRecord | undefined;
  isActiveRedoPending: boolean;
  setMobilePane: React.Dispatch<React.SetStateAction<"story" | "exercises">>;
  evidenceMarksBySec: Record<string, LabeledEvidenceMark[]>;
  setHighlightedEvidence: React.Dispatch<React.SetStateAction<{ query: string; nonce: number; } | null>>;
}

export function useReadingNavigation({ progressBookEnabled, isSubmittedView, previewKeys, activeSection, activeActivities,
  activeSectionId, bookDetail, isWorksheet, currentSectionAnswers, activeSub, isActiveRedoPending,
  setMobilePane, evidenceMarksBySec, setHighlightedEvidence }: Options) {
  const beforeReadingEnabled = progressBookEnabled && !isSubmittedView && !previewKeys && activeSection?.category === 'pre_reading'
    && /^before reading$/iu.test(activeSection.title.trim()) && activeActivities.length > 0;
  const [beforeStep, setBeforeStep] = useState<{ section: string; stepId: string }>();
  const chosenBeforeStep = beforeStep?.section === activeSectionId ? beforeStep?.stepId : undefined;
  const [navSelection, setNavSelection] = useState<{ section: string; key: string; request: number; feedbackKey?: string }>();
  const [readingPosition, setReadingPosition] = useState<{ section: string; value: number }>();
  const navWorkspace = useRef<HTMLDivElement>(null);
  const jumpRequest = useRef(0);
  const showAnswers = bookDetail?.book.show_answers_after_submit !== false;
  const readingContexts = useMemo(() => buildReadingContexts(isWorksheet ? [] : activeActivities, currentSectionAnswers),
    [activeActivities, currentSectionAnswers, isWorksheet]);
  const questionPairs = useMemo(
    () => resolveQuestionPairs(!isWorksheet && !isSubmittedView && !previewKeys ? activeActivities : []),
    [activeActivities, isWorksheet, isSubmittedView, previewKeys]
  );
  const { links, flowFor, sentenceStories } = useSentenceLinks(
    activeActivities, currentSectionAnswers, !isWorksheet && !previewKeys, isSubmittedView && showAnswers
  );
  const conversations = useMemo(() => dialogueExercises(isWorksheet ? [] : activeActivities,
    currentSectionAnswers, previewKeys), [activeActivities, currentSectionAnswers, isWorksheet, previewKeys]);
  const reviewActivities = useMemo(() => storyReviewActivities(activeActivities, sentenceStories),
    [activeActivities, sentenceStories]);
  const visibleActivities = useMemo(() => {
    const combined = isSubmittedView ? new Set<string>() : storyChildren(sentenceStories);
    for (const pair of questionPairs.values()) combined.add(pair.answerId);
    for (const pair of conversations.values()) combined.add(pair.speakerId);
    return (isSubmittedView ? reviewActivities : activeActivities).filter(act => !combined.has(act.id));
  }, [activeActivities, isSubmittedView, questionPairs, sentenceStories, conversations, reviewActivities]);
  const exerciseCount = visibleActivities.length - (isSubmittedView ? storyChildren(sentenceStories).size : 0);
  const beforeIndex = chosenBeforeStep === '__review__' ? visibleActivities.length
    : Math.max(0, visibleActivities.findIndex(act => act.id === chosenBeforeStep));

  const navigationGroups = useMemo(() => {
    if (isWorksheet || previewKeys || activeActivities.length === 0) return [];
    const base = buildReadingNavigation(isSubmittedView ? reviewActivities : activeActivities, currentSectionAnswers, links, readingContexts);
    if (!isSubmittedView) return dialogueNavigation(
      storyNavigation([...questionPairs.values()].reduce(linkReadingNavigation, base), sentenceStories), conversations);
    return dialogueNavigation(attachReadingReviewStatuses(base, activeActivities, currentSectionAnswers, {
      showAnswers,
      submissionStatus: activeSub?.status,
      submissionGradingStatus: activeSub?.grading_status,
      manualEvaluations: activeSub?.manual_evaluations,
      teacherNotes: activeSub?.teacher_item_notes,
      redoRequired: isActiveRedoPending,
    }), conversations);
  }, [
    isWorksheet,
    previewKeys,
    isSubmittedView,
    activeActivities,
    currentSectionAnswers,
    questionPairs,
    sentenceStories,
    conversations,
    reviewActivities,
    readingContexts,
    links,
    showAnswers,
    activeSub?.status,
    activeSub?.grading_status,
    activeSub?.manual_evaluations,
    activeSub?.teacher_item_notes,
    isActiveRedoPending,
  ]);
  const navigationRows = useMemo(() => navigationGroups.flatMap(group => group.rows), [navigationGroups]);
  const reviewBreakdown = useMemo(
    () => (isSubmittedView ? computeReadingReviewBreakdown(navigationRows) : undefined),
    [isSubmittedView, navigationRows]
  );
  const reviewPoints = isSubmittedView && showAnswers && activeSub && activeSub.auto_total > 0
    ? { score: activeSub.auto_score, total: activeSub.auto_total } : undefined;
  const canJump = navigationRows.length > 0;
  const blanks = navigationRows.filter(row => !row.answered);
  const beforeActivityId = beforeReadingEnabled ? visibleActivities[beforeIndex]?.id : undefined;
  const selectedRow = navigationRows.find(row =>
    navSelection?.section === activeSectionId && readingNavKey(row) === navSelection.key
      && (!beforeActivityId || beforeActivityId === row.activityId)
  ) ?? navigationRows.find(row => row.activityId === beforeActivityId)
    ?? (isSubmittedView ? navigationRows.find(row => row.rewrite)
      ?? navigationRows.find(row => row.reviewStatus === 'needs_fix') : undefined)
    ?? navigationRows[0];
  // Pagination changes the mobile content only. All books use the same map.
  const pageQuestions = canJump && !beforeReadingEnabled && !isSubmittedView && activeActivities.length === 1
    && activeActivities[0].activity_type === 'true_false' && navigationRows.length <= 7;
  const stepByQuestion = canJump && !beforeReadingEnabled && !pageQuestions && navigationRows.length > 1;
  const pageStart = pageQuestions ? Math.floor(navigationRows.indexOf(selectedRow) / 3) * 3 : 0;
  const selectNavigationRow = (row: ReadingNavRow, feedbackKey?: string) => {
    if (!activeSectionId) return;
    setMobilePane('exercises');
    if (beforeReadingEnabled) setBeforeStep({ section: activeSectionId, stepId: row.activityId });
    setNavSelection({ section: activeSectionId, key: readingNavKey(row), request: ++jumpRequest.current, feedbackKey });
    if (isSubmittedView && row.reviewStatus === 'needs_fix') {
      const act = activeActivities.find(item => item.id === row.activityId);
      const secMarks = evidenceMarksBySec[activeSectionId] ?? [];
      const matchingMark = secMarks.find(m => m.questionLabel === `Câu ${row.label}`);
      const quote = (matchingMark?.quote ?? (row.itemId ? act?.item_explanations?.[row.itemId] : undefined) ?? '').trim();
      if (quote) {
        setHighlightedEvidence({ query: quote, nonce: Date.now() });
      }
    }
  };
  useEffect(() => {
    if (!canJump || !navSelection?.request || navSelection.section !== activeSectionId) return;
    const frame = window.requestAnimationFrame(() => {
      const [activityId, itemId] = JSON.parse(navSelection.key) as [string, string | null];
      const activities = navWorkspace.current?.querySelectorAll<HTMLElement>('[data-reading-nav-activity]');
      const activity = Array.from(activities ?? []).find(el => el.dataset.readingNavActivity === activityId);
      if (!activity) return;
      const target = itemId === null ? activity : Array.from(
        activity.querySelectorAll<HTMLElement>('[data-reading-nav-anchor]')
      ).find(el => el.dataset.readingNavAnchor === itemId) ?? activity;
      const feedback = navSelection.feedbackKey === undefined ? undefined :
        Array.from(activity.querySelectorAll<HTMLElement>('[data-reading-feedback]'))
          .find(node => node.dataset.readingFeedback === navSelection.feedbackKey);
      const destination = feedback?.querySelector('textarea') ?? feedback ?? target;
      destination.focus({ preventScroll: true });
      destination.scrollIntoView({ block: feedback ? 'center' : 'nearest', inline: 'nearest' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeSectionId, canJump, navSelection]);

  return { links, navigationRows, selectNavigationRow, setNavSelection, canJump, visibleActivities,
    sentenceStories, conversations, readingContexts, questionPairs, beforeReadingEnabled,
    navigationGroups, selectedRow, stepByQuestion, pageQuestions, pageStart, flowFor,
    reviewBreakdown, reviewPoints, readingPosition, exerciseCount, navWorkspace, blanks, showAnswers,
    beforeIndex, setBeforeStep, setReadingPosition };
}
