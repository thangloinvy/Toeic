import type { ReadingAccess } from './useReadingBookPreview';
import React from 'react';
import { Eye, EyeOff, Gauge, HelpCircle, Plus } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { isManualReadingGradingMode, ReadingSectionRecord, ReadingStudentActivityAnswer, ReadingSubmissionRecord, StudentReadingBookDetailPayload, VocabCardRecord } from '../../types';
import { QuickAddVocabDraft } from '../vocab/QuickAddVocabModal';
import { LiveTimedReadingSnapshot, ReadingChapterStoryPanel, SplitLayoutChoice } from './ReadingChapterStoryPanel';
import { resolveEffectiveSectionAudio } from '../../utils/readingAudioSegmenter';
import { type LabeledEvidenceMark } from '../../utils/evidenceHighlightHelper';
import type { ReadingActivityRecord } from '../../types/reading';

interface Options {
  isWorksheet: boolean;
  isSubmittedView: boolean;
  activeSection: ReadingSectionRecord;
  activeSub: ReadingSubmissionRecord | undefined;
  showAnswers: boolean;
  isActiveRedoResubmitted: boolean;
  activeActivities: ReadingActivityRecord[];
  isActiveRedoPending: boolean;
  showAllExplanations: boolean;
  setShowAllExplanations: React.Dispatch<React.SetStateAction<boolean>>;
  setExpandedActivityExplanations: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  reviewFont: "sm" | "md" | "lg";
  changeReviewFont: (k: "sm" | "md" | "lg") => void;
  setStudentProposeDraft: React.Dispatch<React.SetStateAction<QuickAddVocabDraft | null>>;
  bookDetail: StudentReadingBookDetailPayload;
  vocabHintOpen: boolean;
  setVocabHintOpen: React.Dispatch<React.SetStateAction<boolean>>;
  dismissVocabHint: () => void;
  hasStoryPanel: boolean;
  storyContainerRef: React.RefObject<HTMLDivElement | null>;
  vocabCards: VocabCardRecord[];
  worksheetPassage: string | undefined;
  artwork: string | undefined;
  hideIllustrations: boolean;
  toggleHideIllustrations: () => void;
  paperTools: HTMLDivElement | null;
  mobileOutlet: HTMLDivElement | null;
  setMobileToolsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setMobilePane: React.Dispatch<React.SetStateAction<"story" | "exercises">>;
  characterSections: ReadingSectionRecord[];
  activeSectionId: string | null;
  evidenceMarksBySec: Record<string, LabeledEvidenceMark[]>;
  isSplitLayout: boolean;
  splitLayoutChoice: SplitLayoutChoice;
  handleChangeSplitLayoutChoice: (next: SplitLayoutChoice) => void;
  timedReadingBySec: Record<string, { durationSeconds: number; wpm: number; }>;
  activeEvidenceTarget: { activityId: string; itemId: string; } | null;
  highlightedEvidence: { query: string; nonce: number; } | null;
  liveStoryTimerRef: React.RefObject<LiveTimedReadingSnapshot>;
  setTimedReadingBySec: React.Dispatch<React.SetStateAction<Record<string, { durationSeconds: number; wpm: number; }>>>;
  activeBookId: string | null;
  retrying: boolean;
  submitting: boolean;
  saveSeqRef: React.RefObject<Record<string, number>>;
  currentSectionAnswers: Record<string, ReadingStudentActivityAnswer>;
  sectionElapsedRef: React.RefObject<Record<string, number>>;
  setBookDetail: React.Dispatch<React.SetStateAction<StudentReadingBookDetailPayload | null>>;
  onNotify: ((msg: string, type?: "error" | "success" | "info" | undefined) => void) | undefined;
}

export function buildReadingPanels({ isWorksheet, isSubmittedView, activeSection, activeSub, showAnswers, isActiveRedoResubmitted,
  activeActivities, isActiveRedoPending, showAllExplanations, setShowAllExplanations,
  setExpandedActivityExplanations, reviewFont, changeReviewFont, setStudentProposeDraft, bookDetail,
  preview, vocabHintOpen, setVocabHintOpen, dismissVocabHint, hasStoryPanel, storyContainerRef,
  vocabCards, worksheetPassage, artwork, hideIllustrations, toggleHideIllustrations, paperTools,
  mobileOutlet, setMobileToolsOpen, setMobilePane, characterSections, activeSectionId,
  evidenceMarksBySec, isSplitLayout, splitLayoutChoice, handleChangeSplitLayoutChoice,
  timedReadingBySec, activeEvidenceTarget, highlightedEvidence, liveStoryTimerRef,
  setTimedReadingBySec, activeBookId, retrying, submitting, saveSeqRef, pin, currentSectionAnswers,
  sectionElapsedRef, setBookDetail, onNotify }: Options & ReadingAccess) {
  const sectionControlsNode = (
      <div
        data-book-section
        className={`bg-white border border-fc-divider rounded-2xl p-4 sm:p-5 flex-wrap items-center justify-between gap-3 ${
          !isWorksheet && !isSubmittedView ? 'hidden' : 'flex'
        }`}
      >
        {isWorksheet && (
          <div>
            <div className="text-xs font-extrabold uppercase tracking-wider text-fc-primary">Phiếu bài tập</div>
            <h2 className="text-lg font-extrabold text-fc-text">{activeSection.title}</h2>
          </div>
        )}
        {isSubmittedView && activeSub ? (
          <div className="flex flex-wrap items-center gap-2">
            {(isWorksheet || showAnswers) && activeSub.auto_total > 0 ? (
              <span className="px-3 py-1 rounded-full bg-fc-success-bg border border-fc-success/30 text-xs font-extrabold text-fc-success-ink tabular-nums">
                Điểm tự động: {activeSub.auto_score}/{activeSub.auto_total}
              </span>
            ) : null}
            {activeSub.reading_wpm && activeSub.reading_wpm > 0 ? (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-fc-selected border border-fc-selected-border text-xs font-extrabold text-fc-pressed tabular-nums">
                <Gauge className="w-3.5 h-3.5" />
                <span>{activeSub.reading_wpm} WPM</span>
              </span>
            ) : null}
            {(isWorksheet || isActiveRedoResubmitted) && activeActivities.some((a) => isManualReadingGradingMode(a.grading_mode)) ? (
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold border ${
                  isActiveRedoPending
                    ? 'bg-fc-pending-bg border-fc-pending/30 text-fc-pending'
                    : isActiveRedoResubmitted
                      ? 'bg-fc-selected border-fc-selected-border text-fc-pressed'
                      : activeSub.status === 'reviewed' ||
                          activeSub.grading_status === 'teacher_graded'
                        ? 'bg-fc-success-bg border-fc-success/30 text-fc-success-ink'
                        : 'bg-fc-pending-bg border-fc-pending/30 text-fc-pending'
                }`}
              >
                {isActiveRedoPending
                  ? '↺ Thầy/Cô nhắc em gõ lại câu cần sửa'
                  : isActiveRedoResubmitted
                    ? '✓ Đã gửi câu sửa lại cho Thầy/Cô'
                    : activeSub.status === 'reviewed' ||
                        activeSub.grading_status === 'teacher_graded'
                      ? '✓ Giáo viên đã chấm & nhận xét'
                      : '⏳ Chờ giáo viên chấm tự luận'}
              </span>
            ) : null}

            <button
              type="button"
              onClick={() => {
                const next = !showAllExplanations;
                setShowAllExplanations(next);
                setExpandedActivityExplanations({});
              }}
              className={`${isWorksheet ? 'inline-flex' : 'hidden lg:inline-flex'} items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold border transition-colors ${
                showAllExplanations
                  ? 'bg-fc-selected text-fc-pressed border-fc-selected-border'
                  : 'bg-white text-fc-text border-fc-divider hover:bg-fc-workspace'
              }`}
            >
              {showAllExplanations ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Ẩn tất cả giải thích</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>Hiện tất cả giải thích</span>
                </>
              )}
            </button>

            <div className={`${isWorksheet ? 'inline-flex' : 'hidden lg:inline-flex'} items-center gap-1 bg-fc-workspace p-0.5 rounded-lg border border-fc-divider`}>
              {([['sm', 'A-'], ['md', 'Mặc định'], ['lg', 'A+']] as const).map(
                ([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={reviewFont === k}
                    onClick={() => changeReviewFont(k)}
                    className={`px-2 py-0.5 rounded text-xs font-bold ${
                      reviewFont === k
                        ? 'bg-white text-fc-hover shadow-xs'
                        : 'text-fc-muted'
                    }`}
                  >
                    {lbl}
                  </button>
                )
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                setStudentProposeDraft({
                  word: '',
                  example_sentence: '',
                  source_label: `${bookDetail.book.title} • ${activeSection.title}`,
                })
              }
              className={`${isWorksheet ? 'inline-flex' : 'hidden lg:inline-flex'} items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold bg-fc-selected text-fc-hover border border-fc-selected-border hover:bg-fc-selected transition-colors`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isWorksheet ? 'Lưu từ mới vào Kho chung' : 'Lưu từ mới'}</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <div className={`${isWorksheet ? 'inline-flex' : 'hidden lg:inline-flex'} items-center gap-1 bg-fc-workspace p-0.5 rounded-lg border border-fc-divider`}>
              {([['sm', 'A-'], ['md', 'Mặc định'], ['lg', 'A+']] as const).map(
                ([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={reviewFont === k}
                    onClick={() => changeReviewFont(k)}
                    className={`px-2 py-0.5 rounded text-xs font-bold ${
                      reviewFont === k
                        ? 'bg-white text-fc-hover shadow-xs'
                        : 'text-fc-muted'
                    }`}
                  >
                    {lbl}
                  </button>
                )
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                setStudentProposeDraft({
                  word: '',
                  example_sentence: '',
                  source_label: `${bookDetail.book.title} • ${activeSection.title}`,
                })
              }
              className={`${isWorksheet ? 'inline-flex' : 'hidden lg:inline-flex'} items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-fc-selected text-fc-hover border border-fc-selected-border hover:bg-fc-selected transition-colors`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isWorksheet ? 'Lưu từ mới vào Kho chung' : 'Lưu từ mới'}</span>
            </button>
            {!preview && <div className="relative inline-flex items-center">
              <button
                type="button"
                data-testid="reading-vocab-hint-btn"
                aria-expanded={vocabHintOpen}
                aria-label="Hướng dẫn lưu từ vựng"
                onClick={() => setVocabHintOpen((v) => !v)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-fc-divider bg-white text-fc-muted hover:bg-fc-workspace hover:text-fc-primary transition-colors"
              >
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
              </button>
              {vocabHintOpen && (
                <div
                  role="tooltip"
                  className="absolute right-0 top-full z-20 mt-1.5 w-64 rounded-xl border border-fc-divider bg-white p-3 text-xs leading-relaxed text-fc-text shadow-lg"
                >
                  <p>
                    {isWorksheet
                      ? 'Bôi đen từ bất kỳ hoặc bấm nút Lưu từ mới để thêm ngay vào Kho chung & SRS.'
                      : 'Bôi đen một từ tiếng Anh trong bài đọc để lưu nhanh vào Kho từ vựng.'}
                  </p>
                  <button
                    type="button"
                    onClick={dismissVocabHint}
                    className="mt-2 inline-flex min-h-[36px] items-center font-semibold text-fc-primary underline underline-offset-2"
                  >
                    Đã hiểu
                  </button>
                </div>
              )}
            </div>}
          </div>
        )}
      </div>
  );
  const storyPanelNode = hasStoryPanel ||
    Boolean(
      resolveEffectiveSectionAudio(
        activeSection,
        bookDetail.book.audio_url,
        bookDetail.sections
      )
    ) ? (
    <div ref={storyContainerRef}>
    <ReadingChapterStoryPanel
      rememberPreferences={!preview}
      vocabCards={vocabCards}
      section={activeSection}
      plainPassage={worksheetPassage}
      paper={!isWorksheet}
      illustration={hasStoryPanel ? artwork : undefined}
      hideIllustrations={hideIllustrations}
      onToggleHideIllustrations={!isWorksheet ? toggleHideIllustrations : undefined}
      toolOutlet={paperTools}
      mobileOutlet={mobileOutlet}
      onDismissTools={() => setMobileToolsOpen(false)}
      settingsContent={!isWorksheet ? sectionControlsNode : undefined}
      onRevealStory={!isWorksheet ? () => setMobilePane('story') : undefined}
      nonCopyableEvidenceLabels={isWorksheet}
      bookAudioUrl={bookDetail.book.audio_url}
      allBookSections={bookDetail.sections}
      characterSections={characterSections}
      evidenceMarks={
        activeSectionId ? (evidenceMarksBySec[activeSectionId] ?? []) : []
      }
      allowListeningCloze={
        Boolean(
          /\blistening\b/i.test(activeSection.title) ||
            activeActivities.some(
              (a) =>
                Boolean(a.payload?.audio_url?.trim()) ||
                /\blistening\b/i.test(a.title ?? '')
            )
        )
      }
      layoutMode={
        isSplitLayout && splitLayoutChoice !== 'story_full' ? 'split' : 'full'
      }
      splitLayoutChoice={isSplitLayout ? splitLayoutChoice : undefined}
      onChangeSplitLayoutChoice={
        isSplitLayout ? handleChangeSplitLayoutChoice : undefined
      }
      onQuickSaveGlossaryWord={preview ? undefined : (draft) => {
        setStudentProposeDraft({
          word: draft.word,
          meaning: draft.meaning,
          example_sentence: draft.exampleSentence,
          source_label: `${bookDetail.book.title} • ${activeSection.title}`,
        });
      }}
      savedDurationSeconds={
        timedReadingBySec[activeSection.id]?.durationSeconds ??
        activeSub?.reading_duration_seconds ??
        0
      }
      savedWpm={
        timedReadingBySec[activeSection.id]?.wpm ??
        activeSub?.reading_wpm ??
        0
      }
      isSubmittedView={isSubmittedView}
      fontSize={reviewFont}
      highlightForEvidenceActive={Boolean(activeEvidenceTarget)}
      highlightedEvidence={highlightedEvidence}
      liveTimerRef={liveStoryTimerRef}
      onTimedReadingUpdate={(durationSeconds, wpm, isFinalized) => {
        setTimedReadingBySec((prev) => {
          const existing = prev[activeSection.id];
          if (
            existing &&
            existing.durationSeconds === durationSeconds &&
            existing.wpm === wpm
          ) {
            return prev;
          }
          return {
            ...prev,
            [activeSection.id]: { durationSeconds, wpm },
          };
        });
        if (!preview && isFinalized && activeBookId && !retrying && !isSubmittedView && !submitting) {
          const seq = saveSeqRef.current[activeSection.id] ?? 0;
          void dataService
            .saveStudentReadingSection({
              pin,
              bookId: activeBookId,
              sectionId: activeSection.id,
              answers: currentSectionAnswers,
              status: 'in_progress',
              timeSpentSeconds:
                sectionElapsedRef.current[activeSection.id] ?? 0,
              readingDurationSeconds: durationSeconds,
              readingWpm: wpm,
            })
            .then((saved) => {
              if ((saveSeqRef.current[activeSection.id] ?? 0) !== seq) return;
              setBookDetail((prev) => {
                if (!prev || prev.book.id !== activeBookId) return prev;
                const exists = prev.submissions.some(
                  (s) => s.section_id === saved.section_id
                );
                return {
                  ...prev,
                  submissions: exists
                    ? prev.submissions.map((s) =>
                        s.section_id === saved.section_id ? saved : s
                      )
                    : [...prev.submissions, saved],
                };
              });
              onNotify?.(`Đã ghi nhận tốc độ đọc: ${wpm} WPM!`, 'success');
            })
            .catch(() => undefined);
        }
      }}
    />
    </div>
  ) : null;

  return { sectionControlsNode, storyPanelNode };
}
