import type { ReadingPreview } from './useReadingBookPreview';
import type { ReadingNavRow } from './readingQuestionNavModel';
import { withOpening } from './dialogueExerciseModel';
import { CheckBeforeSubmit } from './ReadingPractice';
import { ReadingContinuation } from './ReadingContinuation';
import { nextNeedsFix, readingNavKey } from './readingQuestionNavModel';
import React from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, RotateCcw, Save, Send } from 'lucide-react';
import { isManualReadingGradingMode, ReadingSectionRecord, ReadingStudentActivityAnswer } from '../../types';
import { completeSentence } from './sentenceStoryModel';
import { shouldReduceMotion } from '../../utils/studentDisplayPrefs';
import type { ReadingActivityRecord } from '../../types/reading';
import type { SentenceStory } from './sentenceStoryModel';
import type { DialogueExercise } from './dialogueExerciseModel';
import type { JourneySection } from './readingJourneyModel';

interface Options {
  selectedRow: ReadingNavRow;
  navigationRows: ReadingNavRow[];
  reviewConfirmedBySection: Record<string, boolean>;
  activeSection: ReadingSectionRecord;
  isWorksheet: boolean;
  isSubmittedView: boolean;
  activeActivities: ReadingActivityRecord[];
  sentenceStories: Map<string, SentenceStory>;
  conversations: Map<string, DialogueExercise>;
  reviewPath: { current: JourneySection; next: JourneySection; preview: JourneySection[]; remaining: number; } | undefined;
  openJourneyNext: (id: string) => void;
  goBack: () => void;
  openBookProgress: () => void;
  previewKeys: boolean;
  hasActivities: boolean;
  canJump: boolean;
  blanks: ReadingNavRow[];
  missingCorrection: { activityId: string; itemId: string; } | null;
  nextReadable: JourneySection | null;
  openReadingSection: (id: string) => void;
  submitting: boolean;
  handleSubmitSection: (opts?: { advanceToSectionId?: string | null | undefined; } | undefined) => Promise<void>;
  selectNavigationRow: (row: ReadingNavRow, feedbackKey?: string | undefined) => void;
  preview: ReadingPreview | undefined;
  savingDraft: boolean;
  handleSaveDraftManual: () => Promise<void>;
  goToCorrection: () => void;
  navWorkspace: React.RefObject<HTMLDivElement | null>;
  setReviewConfirmedBySection: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  isActiveRedoPending: boolean;
  showAnswers: boolean;
  setMobilePane: React.Dispatch<React.SetStateAction<"story" | "exercises">>;
  setRetryRequest: React.Dispatch<React.SetStateAction<{ activityId: string; itemId: string | null; nonce: number; } | null>>;
  nextUnlockedSection: ReadingSectionRecord | null;
  setActiveSectionId: React.Dispatch<React.SetStateAction<string | null>>;
  onExitBook: (() => void) | undefined;
  setNavSelection: React.Dispatch<React.SetStateAction<{ section: string; key: string; request: number; feedbackKey?: string | undefined; } | undefined>>;
  multiSelectRemediationInfo: { hasAnyRemediation: boolean; allRemediationCompleted: boolean; firstPendingActivityId: string | null; firstActivityId: string | null; };
  activeBookId: string | null;
  readReadingDraftBackup: (bookId: string, sectionId: string) => { answers: Record<string, ReadingStudentActivityAnswer>; updatedAt: number; } | null;
  retryDraftId: (sectionId: string) => string;
  setDraftAnswersBySec: React.Dispatch<React.SetStateAction<Record<string, Record<string, ReadingStudentActivityAnswer>>>>;
  acknowledgeDraft: (section: string, answers: Record<string, ReadingStudentActivityAnswer>) => void;
  setRetryingSections: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  onNotify: ((msg: string, type?: "error" | "success" | "info" | undefined) => void) | undefined;
  submittingRedo: boolean;
  handleSubmitRedoRewrites: () => Promise<void>;
}

export function buildReadingActions({ selectedRow, navigationRows, reviewConfirmedBySection, activeSection, isWorksheet, isSubmittedView,
  activeActivities, sentenceStories, conversations, reviewPath, openJourneyNext, goBack,
  openBookProgress, previewKeys, hasActivities, canJump, blanks, missingCorrection, nextReadable,
  openReadingSection, submitting, handleSubmitSection, selectNavigationRow, preview, savingDraft,
  handleSaveDraftManual, goToCorrection, navWorkspace, setReviewConfirmedBySection,
  isActiveRedoPending, showAnswers, setMobilePane, setRetryRequest, nextUnlockedSection,
  setActiveSectionId, onExitBook, setNavSelection, multiSelectRemediationInfo, activeBookId,
  readReadingDraftBackup, retryDraftId, setDraftAnswersBySec, acknowledgeDraft, setRetryingSections,
  onNotify, submittingRedo, handleSubmitRedoRewrites }: Options) {
  const currentRowIndex = selectedRow
    ? navigationRows.findIndex((r) => readingNavKey(r) === readingNavKey(selectedRow))
    : -1;
  const prevNavRow = currentRowIndex > 0 ? navigationRows[currentRowIndex - 1] : undefined;
  const nextNavRow =
    currentRowIndex >= 0 && currentRowIndex < navigationRows.length - 1
      ? navigationRows[currentRowIndex + 1]
      : undefined;
  const isSectionReviewConfirmed = Boolean(reviewConfirmedBySection[activeSection.id]);
  const notice = !isWorksheet && !isSubmittedView && activeActivities.some(a => isManualReadingGradingMode(a.grading_mode))
    ? 'Giáo viên sẽ nhận xét phần viết sau khi em nộp bài.' : undefined;
  const activeStory = !isSubmittedView && selectedRow ? sentenceStories.get(selectedRow.activityId) : undefined;
  const activeConversation = !isSubmittedView && selectedRow && !selectedRow.answered
    ? conversations.get(selectedRow.activityId) : undefined;
  const placedTurns = activeConversation ? withOpening(activeConversation, activeConversation.answer).order.length : 0;
  const remainingSentences = activeStory?.rows.filter(row => !completeSentence(row)).length;

  const continuation = reviewPath && (
    <ReadingContinuation next={reviewPath.next} onNext={openJourneyNext}
      onExit={goBack} onContents={openBookProgress} />
  );
  const actionFooterNode = previewKeys ? null : (
    <div
      className="bg-white border border-fc-divider rounded-2xl p-3 sm:px-4 flex flex-wrap items-center justify-between gap-2.5"
      data-reading-review={reviewPath ? true : undefined}
      data-paper-footer={!isWorksheet || undefined}
      data-question-actions={(!isWorksheet && hasActivities && !isSubmittedView && canJump) || undefined}
      data-cta-state={
        isSubmittedView
          ? 'submitted'
          : blanks.length === 0
            ? isSectionReviewConfirmed
              ? 'checked'
              : 'complete'
            : nextNavRow
              ? 'in_progress'
              : 'has_blank'
      }
    >
      {continuation}
      {notice && !missingCorrection && (!canJump || (!blanks.length && isSectionReviewConfirmed)) &&
        <p className="basis-full text-sm text-fc-muted" role="status">{notice}</p>}
      {!hasActivities ? (
        !isSubmittedView ? (
          <>
            <span className="text-xs text-fc-muted">
              Mục đọc tham khảo — không cần làm bài tập ở phần này.
            </span>
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              {nextReadable ? (
                <button
                  type="button"
                  onClick={() => openReadingSection(nextReadable.id)}
                  className="reading-skip-to-next inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-fc-workspace hover:bg-fc-divider text-xs sm:text-sm font-bold text-fc-text"
                >
                  <span>Bỏ qua, xem: {nextReadable.title}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : null}
              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  void handleSubmitSection({
                    advanceToSectionId: nextReadable?.id ?? null,
                  })
                }
                className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-fc-primary hover:bg-fc-hover text-xs sm:text-sm font-extrabold text-white shadow-xs disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Đang lưu...'
                    : nextReadable
                      ? 'Đánh dấu đã đọc & Tiếp tục'
                      : 'Đánh dấu đã đọc'}
                </span>
              </button>
            </div>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-fc-success-bg border border-fc-success/30 text-xs sm:text-sm font-bold text-fc-success-ink">
              <CheckCircle2 className="w-4 h-4 text-fc-success" />
              <span>Đã đọc xong mục này</span>
            </span>
            {isWorksheet && nextReadable ? (
              <button
                type="button"
                onClick={() => openReadingSection(nextReadable.id)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-fc-primary hover:bg-fc-hover text-xs sm:text-sm font-extrabold text-white ml-auto"
              >
                <span>Mục tiếp theo: {nextReadable.title}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : null}
          </>
        )
      ) : !isSubmittedView ? (
        <>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {canJump && (
              <button
                type="button"
                disabled={!prevNavRow}
                aria-label="Câu trước"
                title="Câu trước"
                onClick={() => prevNavRow && selectNavigationRow(prevNavRow)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 px-2.5 sm:px-3.5 rounded-[var(--fc-radius-button)] border border-fc-divider bg-white hover:bg-fc-workspace text-sm font-semibold text-fc-text disabled:opacity-45 shrink-0"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="reading-prev-label hidden sm:inline">Câu trước</span>
              </button>
            )}
            {!preview && <button
              type="button"
              disabled={savingDraft || submitting}
              aria-label={savingDraft ? 'Đang lưu nháp' : 'Lưu nháp'}
              title={savingDraft ? 'Đang lưu nháp' : 'Lưu nháp'}
              onClick={() => void handleSaveDraftManual()}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 px-2.5 min-[360px]:px-3 sm:px-3.5 rounded-[var(--fc-radius-button)] bg-fc-workspace hover:bg-fc-divider text-sm font-semibold text-fc-text disabled:opacity-50 shrink-0"
            >
              <Save className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="reading-draft-label hidden sm:inline">{savingDraft ? 'Đang lưu...' : 'Lưu nháp'}</span>
              <span className="hidden min-[360px]:inline sm:hidden">{savingDraft ? 'Lưu...' : 'Lưu'}</span>
            </button>}
            {canJump && !missingCorrection && blanks.length > 0 && (
              <span className="hidden sm:inline-flex">
                <CheckBeforeSubmit
                  notice={notice} missing={blanks.length}
                  disabled={submitting}
                  subtle
                  label={`Còn ${blanks.length} chưa làm`}
                  onReturn={() => selectNavigationRow(blanks[0])}
                  onSubmit={() => void handleSubmitSection()}
                />
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {missingCorrection ? (
              <button type="button" data-testid="reading-primary-cta"
                className="fc-button min-h-11 px-4 font-semibold" data-variant="primary"
                onClick={goToCorrection}>Sửa câu False</button>
            ) : activeConversation ? (
              <button type="button" data-testid="reading-primary-cta"
                className="fc-button min-h-11 px-4 font-semibold" data-variant="primary"
                onClick={() => {
                  const board = navWorkspace.current?.querySelector<HTMLElement>(
                    '[data-reading-nav-activity="' + CSS.escape(activeConversation.id) + '"] .dialogue-exercise'
                  );
                  const button = board?.querySelector<HTMLButtonElement>('[data-missing-name] button, .de-bank .de-roles button')
                    ?? board?.querySelector<HTMLButtonElement>('.de-bank .de-pick')
                    ?? board?.querySelector<HTMLButtonElement>('[data-dialogue-return]');
                  button?.focus({ preventScroll: true });
                  button?.scrollIntoView({ block: 'center' });
                }}>
                {placedTurns < activeConversation.lines.length
                  ? 'Chọn lượt ' + (placedTurns + 1) : 'Điền tên còn thiếu'}
              </button>
            ) : canJump && blanks.length > 0 ? (
              activeStory && !selectedRow.answered && !nextNavRow && blanks.length === 1 ? (
                <span className="text-sm font-semibold text-fc-muted">
                  {remainingSentences ? `Còn ${remainingSentences} câu cần ghép` : 'Xếp các câu theo thứ tự'}
                </span>
              ) : nextNavRow ? (
                <button
                  type="button"
                  data-testid="reading-primary-cta"
                  onClick={() => selectNavigationRow(nextNavRow)}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] text-sm font-semibold whitespace-nowrap ${
                    activeStory && !selectedRow.answered
                      ? 'bg-fc-workspace hover:bg-fc-divider text-fc-text'
                      : 'bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white'
                  }`}
                >
                  <span>{activeStory
                    ? selectedRow.answered ? 'Bài tiếp theo' : 'Để sau'
                    : 'Câu tiếp theo'}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="reading-primary-cta"
                  onClick={() => selectNavigationRow(blanks[0])}
                  className="inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-semibold text-white whitespace-nowrap"
                >
                  <span>Đến câu chưa làm</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              )
            ) : canJump && !isSectionReviewConfirmed ? (
              <button
                type="button"
                data-testid="reading-primary-cta"
                onClick={() => {
                  setReviewConfirmedBySection((prev) => ({
                    ...prev,
                    [activeSection.id]: true,
                  }));
                  if (navigationRows[0]) selectNavigationRow(navigationRows[0]);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-semibold text-white whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Kiểm tra bài</span>
              </button>
            ) : canJump ? (
              <CheckBeforeSubmit
                notice={notice} missing={blanks.length}
                disabled={submitting}
                label={preview ? "Nộp thử" : "Nộp bài"}
                onReturn={() => blanks[0] && selectNavigationRow(blanks[0])}
                onSubmit={() => void handleSubmitSection()}
              />
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitSection()}
                className="inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-semibold text-white whitespace-nowrap disabled:opacity-50"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? 'Đang nộp...' : preview ? 'Nộp thử' : 'Nộp bài'}</span>
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          {!isActiveRedoPending && (() => {
            const selectedAct = selectedRow
              ? activeActivities.find(item => item.id === selectedRow.activityId)
              : undefined;
            const canRetrySelected = Boolean(
              showAnswers &&
                selectedRow?.reviewStatus === 'needs_fix' &&
                selectedRow.itemId &&
                selectedAct &&
                (selectedAct.activity_type === 'true_false' ||
                  selectedAct.activity_type === 'multiple_choice' ||
                  selectedAct.activity_type === 'inline_choice')
            );
            const nextFixRow = showAnswers
              ? nextNeedsFix(navigationRows, selectedRow)
              : undefined;

            if (canRetrySelected && selectedRow?.itemId) {
              return (
                <button
                  type="button"
                  data-testid="reading-primary-cta"
                  onClick={() => {
                    setMobilePane('exercises');
                    setRetryRequest({
                      activityId: selectedRow.activityId,
                      itemId: selectedRow.itemId,
                      nonce: Date.now(),
                    });
                    window.requestAnimationFrame(() => {
                      const anchor = navWorkspace.current?.querySelector<HTMLElement>(
                        `[data-reading-nav-anchor="${selectedRow.itemId}"]`
                      );
                      (anchor ?? document.querySelector('.book-review') ?? navWorkspace.current)
                        ?.scrollIntoView({ behavior: shouldReduceMotion() ? 'instant' : 'smooth', block: 'nearest' });
                    });
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-semibold text-white whitespace-nowrap order-last ml-auto"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>Thử lại câu này</span>
                </button>
              );
            }
            if (nextFixRow) {
              return (
                <button
                  type="button"
                  data-testid="reading-primary-cta"
                  onClick={() => selectNavigationRow(nextFixRow)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-semibold text-white whitespace-nowrap order-last ml-auto"
                >
                  <span>Câu cần sửa tiếp theo</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              );
            }
            if (preview || reviewPath) return null;
            if (nextUnlockedSection) {
              return (
                <button
                  type="button"
                  data-testid="reading-primary-cta"
                  onClick={() => setActiveSectionId(nextUnlockedSection.id)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-semibold text-white whitespace-nowrap order-last ml-auto"
                >
                  <span>Mục tiếp theo: {nextUnlockedSection.title}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              );
            }
            return (
              <button
                type="button"
                data-testid="reading-primary-cta"
                onClick={onExitBook}
                className="inline-flex min-h-[44px] items-center gap-1.5 px-5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-sm font-semibold text-white whitespace-nowrap order-last ml-auto"
              >
                <span>Về Tủ sách</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            );
          })()}
          {preview ? (
            <button type="button" className="edition-answer-toggle" onClick={() => {
              preview.resume(activeSection.id);
              setNavSelection(undefined);
              setMobilePane('exercises');
            }}>Tiếp tục làm thử</button>
          ) : multiSelectRemediationInfo.hasAnyRemediation ? (
            multiSelectRemediationInfo.allRemediationCompleted ? (
              <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fc-success-bg border border-fc-success/30 text-xs font-extrabold text-fc-success-ink">
                <CheckCircle2 className="w-4 h-4" />
                <span>Đã hoàn thành sửa lỗi ✓</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const targetActId =
                    multiSelectRemediationInfo.firstPendingActivityId ??
                    multiSelectRemediationInfo.firstActivityId;
                  if (targetActId) {
                    document
                      .getElementById(`ms-remediation-${targetActId}`)
                      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-fc-pending-bg hover:bg-fc-mark border border-fc-pending/30 text-xs sm:text-sm font-extrabold text-fc-pending transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Làm lại: Sửa thông tin &amp; Tìm bằng chứng</span>
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={() => {
                const id = activeSection.id;
                const local = activeBookId && readReadingDraftBackup(activeBookId, retryDraftId(id));
                if (local) {
                  setDraftAnswersBySec(prev => ({ ...prev, [id]: local.answers }));
                  acknowledgeDraft(id, local.answers);
                }
                setRetryingSections(prev => ({ ...prev, [id]: true }));
                onNotify?.(local ? 'Đã mở bản làm lại lưu trên thiết bị.' : 'Bản làm lại được lưu trên thiết bị này đến khi em nộp.', 'info');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fc-workspace hover:bg-fc-divider text-xs font-bold text-fc-text"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Chỉnh sửa / Nộp lại mục này</span>
            </button>
          )}

          {isActiveRedoPending ? (
            <button
              type="button"
              disabled={submittingRedo}
              onClick={() => void handleSubmitRedoRewrites()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[var(--fc-study-pending)] hover:brightness-110 text-xs sm:text-sm font-extrabold text-white shadow-xs disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>
                {submittingRedo
                  ? 'Đang gửi bản sửa...'
                  : 'Gửi lại bản sửa cho Thầy/Cô'}
              </span>
            </button>
          ) : null}
        </>
      )}
    </div>
  );

  return { actionFooterNode, continuation };
}
