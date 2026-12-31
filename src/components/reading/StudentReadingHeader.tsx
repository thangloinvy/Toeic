import type { ReadingPreview } from './useReadingBookPreview';
import { ReferenceReader } from './ReadingReference';
import { resolveReadingReference } from './readingReferenceModel';
import type { ReadingReference } from './readingReferenceModel';
import { describeSectionActivityProgress } from './bookActivityProgress';
import type { ChapterPlan } from './chapterScope';
import { CheckProgress } from './ChapterCheck';
import { ReadingPaperMenu, ReadingPaperTitle } from './ReadingPaper';
import { isReadingSubmissionCompletedByStudent } from '../../utils/progressStatusHelpers';
import React from 'react';
import { AlertCircle, ArrowLeft, BarChart3, BookOpen, CheckCircle2, ChevronLeft, ChevronRight, Circle, Clock, CloudCheck, Headphones, Lock, Maximize2, Minimize2, Plus } from 'lucide-react';
import { READING_CATEGORY_LABELS, ReadingSectionRecord, ReadingSubmissionRecord, StudentFeedbackNotificationRecord, StudentReadingBookDetailPayload } from '../../types';
import { isSubmissionRedoPendingForStudent, isSubmissionRedoResubmitted } from '../../utils/readingFeedbackCodec';
import { isReadingFeedbackModule } from '../../types';
import { QuickAddVocabDraft } from '../vocab/QuickAddVocabModal';
import { SplitLayoutChoice } from './ReadingChapterStoryPanel';
import { resolveEffectiveSectionAudio } from '../../utils/readingAudioSegmenter';
import type { BookSectionActivityProgress } from './bookActivityProgress';
import type { JourneySection } from './readingJourneyModel';
import type { ReadingActivityRecord } from '../../types/reading';

interface StudentReadingHeaderProps {
  bookActivityProgress: { total: number; submitted: number; bySection: Map<string, BookSectionActivityProgress>; } | undefined;
  chapterChecks?: ChapterPlan;
  isWorksheet: boolean;
  progressPercent: number;
  completedCount: number;
  totalSectionsCount: number;
  scrollTocStrip: (dir: "left" | "right") => void;
  tocStripRef: React.RefObject<HTMLDivElement | null>;
  orderedSections: ReadingSectionRecord[];
  submissionBySecId: Map<string, ReadingSubmissionRecord>;
  activeSectionId: string | null;
  bookDetail: StudentReadingBookDetailPayload;
  feedbackNotifications: StudentFeedbackNotificationRecord[];
  setActiveSectionId: React.Dispatch<React.SetStateAction<string | null>>;
  openReadingSection: (id: string) => void;
  activeSectionPillRef: React.RefObject<HTMLButtonElement | null>;
  referencePage: ReadingReference | null;
  activeSection: ReadingSectionRecord | undefined;
  reviewFont: "sm" | "md" | "lg";
  changeReviewFont: (k: "sm" | "md" | "lg") => void;
  goBack: () => void;
  isSubmittedView: boolean;
  submitting: boolean;
  handleSubmitSection: (opts?: { advanceToSectionId?: string | null | undefined; } | undefined) => Promise<void>;
  nextReadable: JourneySection | null;
  lookupSelection: (selectedText: string, contextSentence: string) => void;
  selToast: string | null;
  bookMenuRef: React.RefObject<HTMLDetailsElement | null>;
  setBookTocOpen: React.Dispatch<React.SetStateAction<boolean>>;
  bookTocId: string;
  draftSaveStateBySec: Record<string, "idle" | "error" | "saving" | "saved">;
  canJump: boolean;
  splitLayoutChoice: SplitLayoutChoice;
  handleSaveDraftManual: () => Promise<void>;
  lastAutoSavedAt: string | null;
  retrying: boolean;
  preview: ReadingPreview | undefined;
  toolsTrigger: React.RefObject<HTMLButtonElement | null>;
  mobileToolsOpen: boolean;
  setMobileToolsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPaperTools: React.Dispatch<React.SetStateAction<HTMLDivElement | null>>;
  activeActivities: ReadingActivityRecord[];
  previewKeys: boolean;
  setMobilePane: React.Dispatch<React.SetStateAction<"story" | "exercises">>;
  setInsightsModalTab: React.Dispatch<React.SetStateAction<"analytics" | "vault" | null>>;
  bookAvgWpm: number;
  bookVaultCount: number;
  setStudentProposeDraft: React.Dispatch<React.SetStateAction<QuickAddVocabDraft | null>>;
  bookTocOpen: boolean;
  openBookProgress: () => void;
  isReadingFullscreen: boolean;
  toggleReadingFullscreen: () => void;
}

export function StudentReadingHeader({ bookActivityProgress, chapterChecks, isWorksheet, progressPercent, completedCount, totalSectionsCount,
  scrollTocStrip, tocStripRef, orderedSections, submissionBySecId, activeSectionId, bookDetail,
  feedbackNotifications, setActiveSectionId, openReadingSection, activeSectionPillRef, referencePage,
  activeSection, reviewFont, changeReviewFont, goBack, isSubmittedView, submitting,
  handleSubmitSection, nextReadable, lookupSelection, selToast, bookMenuRef, setBookTocOpen,
  bookTocId, draftSaveStateBySec, canJump, splitLayoutChoice, handleSaveDraftManual, lastAutoSavedAt,
  retrying, preview, toolsTrigger, mobileToolsOpen, setMobileToolsOpen, setPaperTools,
  activeActivities, previewKeys, setMobilePane, setInsightsModalTab, bookAvgWpm, bookVaultCount,
  setStudentProposeDraft, bookTocOpen, openBookProgress, isReadingFullscreen,
  toggleReadingFullscreen }: StudentReadingHeaderProps) {
  const activitiesBySection = React.useMemo(() => {
    const groups = new Map<string, typeof bookDetail.activities>();
    for (const activity of bookDetail.activities) {
      const rows = groups.get(activity.section_id);
      if (rows) rows.push(activity);
      else groups.set(activity.section_id, [activity]);
    }
    return groups;
  }, [bookDetail.activities]);

  const bookContents = (
  <div
  data-testid="reading-horizontal-progress-strip"
  className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-3.5 space-y-2.5"
  >
  <div className="flex flex-wrap items-center justify-between gap-3">
    {bookActivityProgress ? <div className="min-w-0 flex-1">
      <p className="book-activity-contents-title">Tiến độ theo từng phần</p>
      <p className="book-activity-contents-note">Bản nháp và mục chỉ đọc không tính là đã nộp.</p>
    </div> : <div className="flex items-center gap-3 min-w-0 flex-1">
      <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)] shrink-0">
        {isWorksheet ? 'Tiến độ phiếu' : 'Tiến trình đọc sách'}
      </span>
      <div className="flex items-center gap-2 min-w-[140px] max-w-xs flex-1">
        <div className="h-2 flex-1 rounded-full bg-[var(--fc-ui-workspace)] overflow-hidden">
          <div
            style={{ width: `${progressPercent}%` }}
            className="h-full rounded-full bg-[var(--fc-study-primary)] transition-all"
          />
        </div>
        <span className="text-xs font-extrabold text-[var(--fc-study-primary)] tabular-nums shrink-0">
          {completedCount}/{totalSectionsCount} ({progressPercent}%)
        </span>
      </div>
    </div>}

    <div className="hidden sm:flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={() => scrollTocStrip('left')}
        className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-fc-divider bg-fc-workspace hover:bg-fc-divider text-fc-muted"
        aria-label="Cuộn mục lục sang trái"
        title="Cuộn sang trái"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => scrollTocStrip('right')}
        className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-fc-divider bg-fc-workspace hover:bg-fc-divider text-fc-muted"
        aria-label="Cuộn mục lục sang phải"
        title="Cuộn sang phải"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  </div>

  <div
    ref={tocStripRef}
    className="flex items-center gap-2 overflow-x-auto pb-1.5 clean-scroll"
  >
    {orderedSections.map((sec, idx) => {
      const sub = submissionBySecId.get(sec.id);
      const active = sec.id === activeSectionId;
      const locked = !sec.is_unlocked;
      const secActivities = activitiesBySection.get(sec.id) ?? [];
      const secHasActivityAudio = secActivities.some(a => Boolean(a.payload?.audio_url?.trim()));
      const secHasAudio =
        Boolean(
          resolveEffectiveSectionAudio(
            sec,
            bookDetail.book.audio_url,
            bookDetail.sections
          )
        ) || secHasActivityAudio;

      const hasUnreadFeedback = feedbackNotifications.some(n =>
        isReadingFeedbackModule(n.module_type) && !n.seen_at &&
        (n.section_key === sec.id || (sub && n.source_id === sub.id)));
      const progress = bookActivityProgress?.bySection.get(sec.id);
      const navigate = (button: HTMLButtonElement) => {
        if (locked) return;
        const menu = button.closest('details');
        if (menu?.open) {
          menu.open = false;
          menu.querySelector('summary')?.focus({ preventScroll: true });
        }
        if (isWorksheet) setActiveSectionId(sec.id);
        else openReadingSection(sec.id);
      };
      if (progress) {
        const check = chapterChecks?.byHost.get(sec.id);
        const source = chapterChecks?.bySource.has(sec.id);
        return <button key={sec.id} ref={active ? activeSectionPillRef : undefined} type="button"
          data-book-activity-toc-row aria-current={active ? 'step' : undefined} disabled={locked}
          onClick={event => navigate(event.currentTarget)}>
          <span className="book-activity-order" aria-hidden="true">{String(idx + 1).padStart(2, '0')}</span>
          <span className="book-activity-section-name">{sec.title}
            {!locked && (check || source) && <span className="chapter-toc">
              <small>{chapterChecks?.read.has(sec.id) ? '✓ Đã đọc' : 'Chưa đọc'}</small>
              {check && <small>Bài tập · {check.label} · <CheckProgress check={check} /></small>}
            </span>}
            {secHasAudio && !locked && <Headphones className="book-activity-inline-icon" aria-label="Có audio" />}
            {hasUnreadFeedback && !locked && <span className="book-activity-new">Mới</span>}
          </span>
          <span className="book-activity-state" data-state={progress.state}>
            {describeSectionActivityProgress(progress)}
            {isSubmissionRedoPendingForStudent(sub) && !locked && progress.state !== 'read_only'
              ? ' · Cần sửa lại' : ''}
          </span>
        </button>;
      }
      return (
        <button
          key={sec.id}
          ref={active ? activeSectionPillRef : undefined}
          type="button"
          disabled={locked}
          aria-current={active ? 'step' : undefined}
          onClick={event => navigate(event.currentTarget)}
          title={`${sec.title} • ${isWorksheet ? 'Bài tập' : READING_CATEGORY_LABELS[sec.category]}`}
          className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-left inline-flex items-center gap-2 text-xs sm:text-[13px] shrink-0 transition-all ${
            locked
              ? 'opacity-45 cursor-not-allowed border-fc-divider bg-fc-workspace text-fc-muted'
              : active
                ? 'bg-fc-primary border-fc-primary text-white font-bold shadow-2xs'
                : 'bg-white border-fc-divider hover:border-fc-selected-border hover:bg-fc-workspace text-fc-text font-semibold'
          }`}
        >
          <span
            className={`text-xs font-extrabold tabular-nums shrink-0 ${
              active ? 'text-fc-selected' : 'text-fc-muted'
            }`}
          >
            {idx + 1}.
          </span>
          {locked ? (
            <Lock className="w-3.5 h-3.5 shrink-0" />
          ) : sub?.status === 'reviewed' ? (
            <CheckCircle2
              className={`w-3.5 h-3.5 shrink-0 ${
                active ? 'text-fc-success' : 'text-fc-success'
              }`}
            />
          ) : isReadingSubmissionCompletedByStudent(sub) ? (
            <CheckCircle2
              className={`w-3.5 h-3.5 shrink-0 ${
                active ? 'text-fc-selected' : 'text-fc-primary'
              }`}
            />
          ) : sub?.status === 'in_progress' ? (
            <Clock
              className={`w-3.5 h-3.5 shrink-0 ${
                active ? 'text-fc-pending-bg' : 'text-fc-pending'
              }`}
            />
          ) : (
            <Circle
              className={`w-3.5 h-3.5 shrink-0 ${
                active ? 'text-fc-selected' : 'text-fc-selected-border'
              }`}
            />
          )}
          <span className="max-w-[180px] truncate">{sec.title}</span>

          {secHasAudio && !locked ? (
            <Headphones
              className={`w-3.5 h-3.5 shrink-0 ${
                active ? 'text-fc-selected' : 'text-fc-primary'
              }`}
              aria-label="Chương có Audio"
            />
          ) : null}

          {sub?.reading_wpm && sub.reading_wpm > 0 ? (
            <span
              className={`px-1.5 py-0.5 rounded text-xs font-extrabold tabular-nums shrink-0 ${
                active
                  ? 'bg-fc-success/25 text-fc-success-bg'
                  : 'bg-fc-success-bg text-fc-success-ink border border-fc-success/30'
              }`}
              title={`Tốc độ đọc: ${sub.reading_wpm} WPM`}
            >
              ⚡{sub.reading_wpm}
            </span>
          ) : null}

          {hasUnreadFeedback ? (
            <span
              className={`px-1.5 py-0.5 rounded-full text-xs font-extrabold shrink-0 ${
                active ? 'bg-fc-primary text-white' : 'bg-fc-primary text-white'
              }`}
            >
              💬 Mới
            </span>
          ) : null}

          {isSubmissionRedoPendingForStudent(sub) ? (
            <span
              className={`px-1.5 py-0.5 rounded text-xs font-bold shrink-0 ${
                active
                  ? 'bg-fc-pending/30 text-fc-pending-bg'
                  : 'bg-fc-pending-bg text-fc-pending'
              }`}
            >
              Cần sửa lại
            </span>
          ) : isSubmissionRedoResubmitted(sub) ? (
            <span
              className={`px-1.5 py-0.5 rounded text-xs font-bold shrink-0 ${
                active
                  ? 'bg-fc-error/30 text-fc-error-bg'
                  : 'bg-fc-error-bg text-fc-error'
              }`}
            >
              Đã gửi lại
            </span>
          ) : isReadingSubmissionCompletedByStudent(sub) &&
            resolveReadingReference(bookDetail.book, sec, secActivities.length) ? (
            <span className="text-xs font-semibold">Đã đọc</span>
          ) : sub?.status === 'reviewed' ? (
            <span
              className={`px-1.5 py-0.5 rounded text-xs font-bold shrink-0 ${
                active
                  ? 'bg-fc-success/25 text-fc-success-bg'
                  : 'bg-fc-success-bg text-fc-success-ink'
              }`}
            >
              GV đã chấm
            </span>
          ) : sub && isReadingSubmissionCompletedByStudent(sub) ? (
            <span
              className={`px-1.5 py-0.5 rounded text-xs font-bold shrink-0 tabular-nums ${
                active
                  ? 'bg-white/20 text-white'
                  : sub.grading_status === 'pending_review'
                    ? 'bg-fc-pending-bg text-fc-pending border border-fc-pending/30'
                    : 'bg-fc-selected text-fc-hover'
              }`}
            >
              {sub.grading_status === 'pending_review'
                ? sub.auto_total > 0
                  ? `${sub.auto_score}/${sub.auto_total} · Chờ nhận xét`
                  : 'Chờ nhận xét'
                : sub.auto_total > 0
                  ? `${sub.auto_score}/${sub.auto_total}`
                  : 'Đã nộp'}
            </span>
          ) : sub?.status === 'in_progress' ? (
            <span
              className={`px-1.5 py-0.5 rounded text-xs font-semibold shrink-0 ${
                active
                  ? 'bg-fc-pending/25 text-fc-pending-bg'
                  : 'bg-fc-pending-bg text-fc-pending'
              }`}
            >
              Đang làm
            </span>
          ) : null}
        </button>
      );
    })}
  </div>
  </div>

  );
  if (referencePage && activeSection) {
    return <ReferenceReader key={activeSection.id} reference={referencePage} book={bookDetail.book.title}
      font={reviewFont} onFont={changeReviewFont} onBack={goBack}
      read={isSubmittedView} saving={submitting} onRead={() => void handleSubmitSection()}
      onNext={nextReadable ? () => openReadingSection(nextReadable.id) : undefined}
      onLookup={lookupSelection} toast={selToast}
      contents={<ReadingPaperMenu detailsRef={bookMenuRef} onOpenChange={setBookTocOpen}>
        <div id={bookTocId} className="edition-toc-body">{bookContents}</div>
      </ReadingPaperMenu>} />;
  }
  const activeSaveState = activeSectionId ? draftSaveStateBySec[activeSectionId] ?? 'idle' : 'idle';
  const showSaveInMapBar = Boolean(canJump && splitLayoutChoice !== 'story_full');
  const renderSaveStatusNode = () => {
    if (!isSubmittedView && activeSaveState === 'error') {
      return (
        <button
          type="button"
          data-testid="reading-save-retry"
          data-save-state="error"
          onClick={() => void handleSaveDraftManual()}
          className="book-status book-status--error"
          aria-live="assertive"
        >
          <AlertCircle size={15} aria-hidden="true" />
          <span>Chưa lưu · Thử lại</span>
        </button>
      );
    }
    return (
      <div className="book-status" role="status" data-save-state={activeSaveState}>
        {(lastAutoSavedAt || isSubmittedView) && activeSaveState !== 'saving' && <CloudCheck size={16} aria-hidden />}
        <span>
          {isSubmittedView
            ? 'Đã nộp'
            : activeSaveState === 'saving'
              ? 'Đang lưu...'
              : lastAutoSavedAt
                ? (retrying ? 'Lưu trên máy · ' : 'Đã lưu · ') + lastAutoSavedAt
                : ''}
        </span>
      </div>
    );
  };
  return isWorksheet ? bookContents : (
    <div className="edition-spine">
      {!preview && <button
        type="button"
        data-testid="reading-back-to-shelf-btn"
        onClick={goBack}
        className="edition-back-btn"
        aria-label="Quay về Tủ sách Đọc mở rộng"
      >
        <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
        <span>Tủ sách</span>
      </button>}
      <ReadingPaperTitle title={bookDetail.book.title} onBack={preview ? undefined : goBack} />
      {!preview && !showSaveInMapBar && renderSaveStatusNode()}
      <button
        type="button"
        ref={toolsTrigger}
        className="edition-mobile-tools-btn"
        aria-label="Cỡ chữ và tiện ích"
        aria-haspopup="dialog"
        aria-expanded={mobileToolsOpen}
        onClick={() => setMobileToolsOpen(true)}
      >
        <span aria-hidden="true">Aa</span>
      </button>
      <div className="edition-reader-tools" ref={setPaperTools} />
      {preview && activeActivities.length > 0 && (
        <button type="button" className="edition-answer-toggle" aria-pressed={previewKeys}
          onClick={() => {
            preview.setShowKeys(!previewKeys);
            setMobilePane('exercises');
          }}>
          {previewKeys ? 'Ẩn đáp án' : 'Hiện đáp án'}
        </button>
      )}
      {!preview && <>
      <ReadingPaperMenu detailsRef={bookMenuRef} onOpenChange={setBookTocOpen}>
        <div className="edition-menu-actions">
          <button type="button" onClick={() => { if (bookMenuRef.current) bookMenuRef.current.open = false; setInsightsModalTab('analytics'); }}>
            <BarChart3 aria-hidden className="size-4" />Tiến độ WPM
            {bookAvgWpm > 0 ? ` · ${bookAvgWpm}` : ''}
          </button>
          <button type="button" onClick={() => { if (bookMenuRef.current) bookMenuRef.current.open = false; setInsightsModalTab('vault'); }}>
            <BookOpen aria-hidden className="size-4" />Kho từ sách ({bookVaultCount})
          </button>
          {activeSection ? (
            <button
              type="button"
              onClick={() => {
                if (bookMenuRef.current) bookMenuRef.current.open = false;
                setStudentProposeDraft({
                  word: '',
                  example_sentence: '',
                  source_label: `${bookDetail.book.title} • ${activeSection.title}`,
                });
              }}
            >
              <Plus aria-hidden className="size-4" />Lưu từ mới
            </button>
          ) : null}
        </div>
        {bookActivityProgress && bookActivityProgress.total > 0 && (
          <button type="button" className="book-activity-overview" data-testid="book-activity-progress"
            aria-expanded={bookTocOpen} aria-controls={bookTocId} onClick={openBookProgress}>
            <span className="book-activity-open-label">
              Đã nộp {bookActivityProgress.submitted}/{bookActivityProgress.total} hoạt động
            </span>
            <span aria-hidden="true" className="book-activity-overview-track"
              style={{ '--activity-progress': `${bookActivityProgress.submitted / bookActivityProgress.total * 100}%` } as React.CSSProperties} />
            <span className="book-activity-overview-detail">Xem từng phần <ChevronRight aria-hidden="true" /></span>
          </button>
        )}
        <div id={bookTocId} className="edition-toc-body">
          {bookContents}
        </div>
      </ReadingPaperMenu>
      <button
        type="button"
        className="edition-fullscreen-btn"
        data-testid="reading-fullscreen-toggle"
        aria-pressed={isReadingFullscreen}
        aria-label={isReadingFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
        title={isReadingFullscreen ? 'Thoát toàn màn hình (Esc)' : 'Toàn màn hình đọc bài'}
        onClick={toggleReadingFullscreen}
      >
        {isReadingFullscreen ? (
          <Minimize2 className="size-4 shrink-0" aria-hidden="true" />
        ) : (
          <Maximize2 className="size-4 shrink-0" aria-hidden="true" />
        )}
        <span className="hidden md:inline">{isReadingFullscreen ? 'Thu gọn' : 'Toàn màn hình'}</span>
      </button>
      </>}
    </div>
  );
}
