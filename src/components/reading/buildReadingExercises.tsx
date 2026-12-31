import type { ReadingAccess } from './useReadingBookPreview';
import type { ReadingNavRow } from './readingQuestionNavModel';
import { ReadingChapterLookup } from './ReadingChapterLookup';
import { linkedActivityPresentation, linkedAnswerValues, updateLinkedAnswer } from './readingLinkedQuestionAnswers';
import { ReadingActivityResult } from './ReadingResults';
import { readingNavKey } from './readingQuestionNavModel';
import React from 'react';
import { dataService } from '../../services/dataService';
import { getMultiSelectRemediationAnswerKey, getTrueFalseReasonAnswerKey, MultiSelectRemediationState, ReadingSectionRecord, ReadingStudentActivityAnswer, ReadingSubmissionRecord, ShortAnswerPayload, StudentReadingBookDetailPayload } from '../../types';
import { isMultiSelectRemediationState } from '../../utils/multiSelectRemediationEngine';
import { normalizeTrueFalseReasonsMap } from '../../utils/listeningTrueFalseTemplate';
import { getActivityGeneralNote } from '../../utils/readingFeedbackCodec';
import { QuickAddVocabDraft } from '../vocab/QuickAddVocabModal';
import { ReadingActivityRenderer } from './ReadingActivityRenderer';
import { changeStory } from './sentenceStoryModel';
import { getBeforeReadingPassage } from './beforeReadingPassage';
import { isCharacterOrIntroSection } from '../../utils/readingStoryParser';
import { type LabeledEvidenceMark } from '../../utils/evidenceHighlightHelper';
import type { ReadingActivityRecord } from '../../types/reading';
import type { SentenceStory } from './sentenceStoryModel';
import type { DialogueExercise } from './dialogueExerciseModel';
import type { ReadingContext } from './readingContexts';
import type { LinkedQuestionAnswers } from './readingLinkedQuestionAnswers';
import type { ReadingNavGroup } from './readingQuestionNavModel';
import type { SentenceFlow } from './useSentenceLinks';

interface Options {
  bookDetail: StudentReadingBookDetailPayload;
  activeActivities: ReadingActivityRecord[];
  visibleActivities: ReadingActivityRecord[];
  isSubmittedView: boolean;
  sentenceStories: Map<string, SentenceStory>;
  conversations: Map<string, DialogueExercise>;
  readingContexts: Map<string, ReadingContext>;
  questionPairs: Map<string, LinkedQuestionAnswers>;
  previewKeys: boolean;
  currentSectionAnswers: Record<string, ReadingStudentActivityAnswer>;
  beforeReadingEnabled: boolean;
  reference: string | undefined;
  canJump: boolean;
  navigationGroups: ReadingNavGroup[];
  expandedActivityExplanations: Record<string, boolean>;
  showAllExplanations: boolean;
  selectedRow: ReadingNavRow;
  setNavSelection: React.Dispatch<React.SetStateAction<{ section: string; key: string; request: number; feedbackKey?: string | undefined; } | undefined>>;
  activeSection: ReadingSectionRecord;
  stepByQuestion: boolean;
  reviewFont: "sm" | "md" | "lg";
  selectNavigationRow: (row: ReadingNavRow, feedbackKey?: string | undefined) => void;
  isWorksheet: boolean;
  isActiveRedoPending: boolean;
  evidenceMarksBySec: Record<string, LabeledEvidenceMark[]>;
  model: { title: string; text: string; } | undefined;
  writing: ReadingActivityRecord | undefined;
  handleActivityAnswerChange: (activityId: string, nextVal: ReadingStudentActivityAnswer) => void;
  pageQuestions: boolean;
  pageStart: number;
  saveSectionAnswers: (nextSecAnswers: Record<string, ReadingStudentActivityAnswer>) => void;
  flowFor: (activityId: string, selectActivity?: ((id: string) => void) | undefined) => SentenceFlow | undefined;
  student: { id: string; name: string; } | undefined;
  isFeedbackPublished: boolean;
  activeSub: ReadingSubmissionRecord | undefined;
  savingRemediationActId: string | null;
  pickedEvidenceSignal: { activityId: string; itemId: string; text: string; nonce: number; } | null;
  setActiveEvidenceTarget: React.Dispatch<React.SetStateAction<{ activityId: string; itemId: string; } | null>>;
  activeEvidenceTarget: { activityId: string; itemId: string; } | null;
  retryRequest: { activityId: string; itemId: string | null; nonce: number; } | null;
  setRetryRequest: React.Dispatch<React.SetStateAction<{ activityId: string; itemId: string | null; nonce: number; } | null>>;
  hasStoryPanel: boolean;
  handleJumpToEvidence: (query: string) => void;
  activeSectionPlainPassage: string | undefined;
  worksheetPassage: string | undefined;
  setStudentProposeDraft: React.Dispatch<React.SetStateAction<QuickAddVocabDraft | null>>;
  handleSaveMultiSelectRemediation: (actId: string, nextState: MultiSelectRemediationState) => Promise<void>;
  redoDrafts: Record<string, string>;
  setRedoDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onNotify: ((msg: string, type?: "error" | "success" | "info" | undefined) => void) | undefined;
  setExpandedActivityExplanations: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
}

export function buildReadingExercises({ bookDetail, activeActivities, visibleActivities, isSubmittedView, sentenceStories, conversations,
  readingContexts, questionPairs, previewKeys, currentSectionAnswers, beforeReadingEnabled,
  reference, canJump, navigationGroups, expandedActivityExplanations, showAllExplanations,
  selectedRow, setNavSelection, activeSection, stepByQuestion, reviewFont, selectNavigationRow,
  isWorksheet, isActiveRedoPending, evidenceMarksBySec, model, writing, handleActivityAnswerChange,
  pageQuestions, pageStart, preview, pin, saveSectionAnswers, flowFor, student, isFeedbackPublished,
  activeSub, savingRemediationActId, pickedEvidenceSignal, setActiveEvidenceTarget,
  activeEvidenceTarget, retryRequest, setRetryRequest, hasStoryPanel, handleJumpToEvidence,
  activeSectionPlainPassage, worksheetPassage, setStudentProposeDraft,
  handleSaveMultiSelectRemediation, redoDrafts, setRedoDrafts, onNotify,
  setExpandedActivityExplanations }: Options & ReadingAccess) {
  const characterSections = bookDetail.sections.filter(
    (s) =>
      isCharacterOrIntroSection(s) && Boolean(s.content_markdown?.trim())
  );

  const exerciseSections = activeActivities.length > 0
          ? visibleActivities.map((act, idx) => {
              const story = isSubmittedView ? undefined : sentenceStories.get(act.id);
              const conversation = conversations.get(act.id);
              const context = readingContexts.get(act.id);
              const linkedQuestions = questionPairs.get(act.id) ?? null;
              const rendererMode = previewKeys ? 'preview' : isSubmittedView ? 'review' : 'taking';
              const displayVal = currentSectionAnswers[act.id];
              const movedPassage = beforeReadingEnabled ? getBeforeReadingPassage(act) : undefined;
              const sameReadingBox = act.activity_type === 'short_answer' && !!reference &&
                (act.payload as ShortAnswerPayload).reading_box?.text?.trim() === reference;
              const navGroup = canJump ? navigationGroups.find(group => group.id === act.id) : undefined;
              const navLabels = new Map(navGroup?.rows.flatMap(row =>
                row.itemId === null ? [] : [[row.itemId, row.label] as const]));
              const isActExplainOpen =
                expandedActivityExplanations[act.id] ?? showAllExplanations;

              return {
                id: act.id,
                label: conversation?.title || story?.title || (context?.kind === 'opinion' && context.title) || act.title?.trim() || `Phần ${idx + 1}`,
                content: (
                  <div
                    data-reading-nav-activity={canJump ? act.id : undefined}
                    onFocusCapture={navGroup ? event => {
                      if (event.target.closest('.reading-feedback-link, .reading-feedback-dialog')) return;
                      const id = event.target.closest<HTMLElement>('[data-reading-nav-anchor]')?.dataset.readingNavAnchor;
                      const row = navGroup.rows.find(item => item.itemId === (id ?? null));
                      if (row && row !== selectedRow) {
                        setNavSelection({ section: activeSection.id, key: readingNavKey(row), request: 0 });
                      }
                    } : undefined}
                    data-reading-nav-active={stepByQuestion && navGroup ? act.id === selectedRow?.activityId : undefined}
                    tabIndex={canJump ? -1 : undefined}
                    style={
                      isSubmittedView
                        ? {
                            fontSize:
                              reviewFont === 'sm'
                                ? '16px'
                                : reviewFont === 'lg'
                                  ? '20px'
                                  : '18px',
                          }
                        : undefined
                    }
                  >
                    {isSubmittedView && navGroup &&
                      (visibleActivities.length > 1 || navGroup.manual || navGroup.rows.every(row => row.unscored)) &&
                      <ReadingActivityResult group={navGroup} onFeedback={selectNavigationRow} />}
                    {!isWorksheet && !act.payload.chapter_scope && <ReadingChapterLookup activity={act} sections={bookDetail.sections}
                      title={bookDetail.book.title} />}
                    <ReadingActivityRenderer
                      key={act.id}
                      reviewEvidence={isSubmittedView && !isWorksheet && activeActivities.length === 1 && !isActiveRedoPending
                        ? evidenceMarksBySec[activeSection.id] ?? [] : undefined}
                      separateModel={Boolean(reference && model && act.id === writing?.id)}
                      activity={linkedActivityPresentation(movedPassage?.instruction ? { ...act, instruction: movedPassage.instruction } : act, linkedQuestions)}
                      linkedAnswers={linkedQuestions?.choiceId === act.id ? {
                        responses: linkedAnswerValues(linkedQuestions, currentSectionAnswers[linkedQuestions.answerId]),
                        onChange: (itemId, response) => handleActivityAnswerChange(
                          linkedQuestions.answerId,
                          updateLinkedAnswer(linkedQuestions, currentSectionAnswers[linkedQuestions.answerId], itemId, response)
                        ),
                      } : undefined}
                      itemNavigation={navGroup ? {
                        labels: navLabels,
                        page: pageQuestions ? pageStart / 3 : undefined,
                        activeItemId: selectedRow?.activityId === act.id ? selectedRow.itemId : null,
                        standalone: stepByQuestion && selectedRow?.activityId === act.id && Boolean(selectedRow.standalone),
                      } : undefined}
                      presentation={!isWorksheet ? 'paper' : undefined}
                      mode={rendererMode}
                      showAnswerPreview={previewKeys}
                      showTeacherSamples={previewKeys}
                      readingContext={context}
                      conversation={conversation ? {
                        exercise: conversation,
                        bookTitle: bookDetail.book.title,
                        sectionTitle: activeSection.title,
                        onCheck: answer => preview ? preview.checkDialogue(conversation.id, answer)
                          : dataService.checkReadingDialogue(pin, bookDetail.book.id, conversation.id, answer),
                        review: isSubmittedView || previewKeys,
                        preview: previewKeys,
                        onChange: answer => saveSectionAnswers({
                          ...currentSectionAnswers,
                          [conversation.id]: answer.order,
                          [conversation.speakerId]: answer.names,
                        }),
                      } : undefined}
                      sentenceStory={story ? {
                        story,
                        onChange: change => saveSectionAnswers(changeStory(currentSectionAnswers, story, change)),
                      } : undefined}
                      sentenceFlow={flowFor(act.id, id => {
                        const group = navigationGroups.find(item => item.id === id);
                        const row = group?.rows.find(item => !item.answered) ?? group?.rows[0];
                        if (row) selectNavigationRow(row);
                      })}
                      bookId={bookDetail.book.id}
                      bookTitle={bookDetail.book.title}
                      sectionTitle={activeSection.title}
                      studentId={student?.id}
                      studentName={student?.name}
                      value={displayVal}
                      onChange={previewKeys ? undefined : (next) => handleActivityAnswerChange(act.id, next)}
                      teacherItemNote={isFeedbackPublished ? getActivityGeneralNote(activeSub?.teacher_item_notes, act.id)
                        || navGroup?.evaluation?.comment : undefined}
                      teacherItemNotes={isFeedbackPublished ? activeSub?.teacher_item_notes : undefined}
                      citationSource={{ sectionId: activeSection.id, bookTitle: bookDetail.book.title, sectionTitle: activeSection.title, contentMarkdown: activeSection.content_markdown ?? '' }}
                      submissionStatus={activeSub?.status}
                      submissionGradingStatus={activeSub?.grading_status}
                      manualEvaluation={activeSub?.manual_evaluations?.[act.id]}
                      remediationState={(() => {
                        const raw =
                          activeSub?.answers?.[
                            getMultiSelectRemediationAnswerKey(act.id)
                          ];
                        return isMultiSelectRemediationState(raw) ? raw : null;
                      })()}
                      savingRemediation={savingRemediationActId === act.id}
                      externalSelectedEvidence={
                        pickedEvidenceSignal &&
                        pickedEvidenceSignal.activityId === act.id
                          ? {
                              itemId: pickedEvidenceSignal.itemId,
                              text: pickedEvidenceSignal.text,
                              nonce: pickedEvidenceSignal.nonce,
                            }
                          : null
                      }
                      onActiveEvidenceTargetChange={(itemId) =>
                        setActiveEvidenceTarget(
                          itemId ? { activityId: act.id, itemId } : null
                        )
                      }
                      activeEvidenceItemId={
                        activeEvidenceTarget?.activityId === act.id
                          ? activeEvidenceTarget.itemId
                          : null
                      }
                      retryRequestItemId={
                        retryRequest?.activityId === act.id
                          ? retryRequest.itemId
                          : null
                      }
                      onRetryConsumed={() => setRetryRequest(null)}
                      onJumpToEvidence={
                        hasStoryPanel ? handleJumpToEvidence : undefined
                      }
                      sectionPassage={activeSectionPlainPassage}
                      passageInWorksheetPane={Boolean(worksheetPassage || movedPassage || sameReadingBox)}
                      onQuickSaveVocabWord={(draft) =>
                        setStudentProposeDraft({
                          word: draft.word,
                          meaning: draft.meaning,
                          example_sentence: draft.exampleSentence ?? '',
                          source_label: `${bookDetail.book.title} • ${activeSection.title}`,
                        })
                      }
                      onSaveMultiSelectRemediation={(nextState) =>
                        handleSaveMultiSelectRemediation(act.id, nextState)
                      }
                      trueFalseReasons={normalizeTrueFalseReasonsMap(
                        currentSectionAnswers[getTrueFalseReasonAnswerKey(act.id)]
                      )}
                      onTrueFalseReasonsChange={previewKeys ? undefined : (nextReasons) =>
                        handleActivityAnswerChange(
                          getTrueFalseReasonAnswerKey(act.id),
                          nextReasons
                        )
                      }
                      isRedoRequired={isActiveRedoPending}
                      redoDrafts={redoDrafts}
                      onRedoDraftChange={(compositeKey, val) =>
                        setRedoDrafts((prev) => ({
                          ...prev,
                          [compositeKey]: val,
                        }))
                      }
                      onBlockedPaste={() =>
                        onNotify?.(
                          'Em hãy tự gõ câu bằng lời của mình để ghi nhớ cấu trúc sâu hơn nhé!',
                          'info'
                        )
                      }
                      explanationOpen={isSubmittedView ? isActExplainOpen : undefined}
                      onToggleExplanation={
                        isSubmittedView
                          ? () =>
                              setExpandedActivityExplanations((prev) => ({
                                ...prev,
                                [act.id]: !isActExplainOpen,
                              }))
                          : undefined
                      }
                    />
                  </div>
                ),
              };
            })
          : [
              {
                id: 'empty-act',
                label: 'Nội dung',
                content: (
                  <div className="text-[15.5px] text-[var(--fc-ui-muted)]">
                    Mục này chưa có câu hỏi hoạt động kèm theo.
                  </div>
                ),
              },
            ];

  return { exerciseSections, characterSections };
}
