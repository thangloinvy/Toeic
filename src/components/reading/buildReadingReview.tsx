import type { ReadingNavRow } from './readingQuestionNavModel';
import { ExerciseInstruction } from '../shared/ExerciseInstruction';
import React from 'react';
import { ChevronDown, ChevronUp, MessageSquareQuote, RotateCcw, Send } from 'lucide-react';
import { ReadingSectionRecord, ReadingSubmissionRecord, StudentFeedbackNotificationRecord } from '../../types';
import { isReadingFeedbackModule } from '../../types';
import { extractReadingFeedbackPreview } from '../../services/modules/feedbackReceiptService';
import { FeedbackReadTracker } from '../student/FeedbackReadTracker';

interface Options {
  isSubmittedView: boolean;
  isActiveRedoPending: boolean;
  navigationRows: ReadingNavRow[];
  activeSection: ReadingSectionRecord;
  submittingRedo: boolean;
  handleSubmitRedoRewrites: () => Promise<void>;
  feedbackNotifications: StudentFeedbackNotificationRecord[];
  activeSub: ReadingSubmissionRecord | undefined;
  feedbackBoxRef: React.RefObject<HTMLDivElement | null>;
  highlightFeedbackRing: boolean;
  teacherFeedbackOpen: boolean;
  setTeacherFeedbackOpen: React.Dispatch<React.SetStateAction<boolean>>;
  student: { id: string; name: string; } | undefined;
  onFeedbackReceiptUpdated: ((record: StudentFeedbackNotificationRecord) => void) | undefined;
  onNotify: ((msg: string, type?: "error" | "success" | "info" | undefined) => void) | undefined;
}

export function buildReadingReview({ isSubmittedView, isActiveRedoPending, navigationRows, activeSection, submittingRedo,
  handleSubmitRedoRewrites, feedbackNotifications, activeSub, feedbackBoxRef, highlightFeedbackRing,
  teacherFeedbackOpen, setTeacherFeedbackOpen, student, onFeedbackReceiptUpdated, onNotify }: Options) {
  const redoBannerNode =
    isSubmittedView && isActiveRedoPending && !navigationRows.some(row => row.rewrite) ? (
      <div className="p-4 sm:p-5 rounded-2xl bg-fc-pending-bg/90 border-2 border-fc-pending/30 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="inline-flex items-center gap-1.5 text-sm sm:text-base font-extrabold text-fc-pending">
            <RotateCcw className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0" />
            <span>Thầy/cô yêu cầu em xem lỗi &amp; gõ lại câu đúng bên dưới</span>
          </div>
          <p className="text-sm text-fc-pending leading-relaxed">
            <ExerciseInstruction key={activeSection.id}
              en="Compare the mistakes marked in red with the corrections in green. Type each corrected sentence in full."
              vi="Đối chiếu chữ sai gạch đỏ với câu chuẩn màu xanh ngọc rồi tự gõ lại từng câu hoàn chỉnh." />
          </p>
        </div>
        <button
          type="button"
          disabled={submittingRedo}
          onClick={() => void handleSubmitRedoRewrites()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[var(--fc-study-pending)] hover:brightness-110 text-white text-sm font-bold shadow-xs shrink-0 disabled:opacity-50 transition-all"
        >
          <Send className="w-4 h-4" />
          <span>{submittingRedo ? 'Đang gửi...' : 'Gửi lại bản sửa cho Thầy/Cô'}</span>
        </button>
      </div>
    ) : null;

  const activeNotif =
    feedbackNotifications.find(
      (n) =>
        isReadingFeedbackModule(n.module_type) &&
        ((activeSub && n.source_id === activeSub.id) ||
          n.section_key === activeSection.id)
    ) ?? null;
  const extractedNoteSummary = activeSub
    ? extractReadingFeedbackPreview(
        activeSub.teacher_feedback,
        activeSub.teacher_item_notes as Record<string, unknown>
      )
    : '';
  const hasStructuredItemNotes = Boolean(
    activeSub?.teacher_item_notes &&
      Object.entries(activeSub.teacher_item_notes).some(
        ([k, v]) => (!k.startsWith('__') || k.startsWith('__q__')) && Boolean(v)
      )
  );
  const isFeedbackPublished = activeSub?.grading_status !== 'pending_review' && (
    activeSub?.status === 'reviewed' ||
    activeSub?.grading_status === 'teacher_graded' ||
    Boolean(activeNotif));
  const hasTeacherFeedbackBox =
    isFeedbackPublished &&
    (Boolean(activeSub) || Boolean(activeNotif)) &&
    (Boolean(activeSub?.teacher_feedback?.trim()) ||
      Boolean(extractedNoteSummary) ||
      hasStructuredItemNotes ||
      Boolean(activeNotif));

  const feedbackTrackerSourceId =
    activeSub?.id ?? activeNotif?.source_id ?? '';
  const feedbackDisplayText =
    activeSub?.teacher_feedback?.trim() ||
    extractedNoteSummary ||
    activeNotif?.summary_preview?.trim() ||
    (hasStructuredItemNotes
      ? 'Thầy/cô đã để lại góp ý chi tiết ở từng câu hỏi bên dưới.'
      : '');

  const teacherFeedbackNode =
    hasTeacherFeedbackBox && (activeSub || activeNotif) ? (
      <div
        ref={feedbackBoxRef}
        data-testid="reading-teacher-feedback-box"
        className={`fc-evidence-bar rounded-2xl bg-[var(--fc-study-success-bg)] border transition-all duration-300 shadow-2xs overflow-hidden ${
          highlightFeedbackRing
            ? 'border-[var(--fc-study-primary)] ring-4 ring-fc-primary/30'
            : 'border-[var(--fc-study-success)]/30'
        }`}
      >
        <button
          type="button"
          data-testid="reading-teacher-feedback-toggle"
          aria-expanded={teacherFeedbackOpen}
          onClick={() => setTeacherFeedbackOpen((prev) => !prev)}
          className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--fc-study-success)]/[0.04] transition-colors"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <MessageSquareQuote className="w-5 h-5 text-[var(--fc-study-success)] shrink-0" aria-hidden="true" />
            <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--fc-study-success-ink)] truncate">
              {activeSub?.teacher_feedback?.trim()
                ? 'Nhận xét tổng kết của Thầy/Cô'
                : 'Nhận xét từ Thầy/Cô cho bài làm này'}
            </span>
            {activeNotif && !activeNotif.seen_at ? (
              <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-primary)] text-white text-xs font-extrabold shrink-0">
                Mới
              </span>
            ) : null}
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--fc-study-success-ink)] shrink-0">
            <span>{teacherFeedbackOpen ? 'Thu gọn' : 'Xem nhận xét'}</span>
            {teacherFeedbackOpen ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </span>
        </button>
        {teacherFeedbackOpen ? (
          <div className="px-5 pb-5 space-y-2 border-t border-[var(--fc-study-success)]/15 pt-3">
            {feedbackDisplayText ? (
              <p className="text-[16px] sm:text-[17px] leading-[1.7] text-[var(--fc-ui-text)] whitespace-pre-line font-medium">
                {feedbackDisplayText}
              </p>
            ) : null}

            {feedbackTrackerSourceId && student ? (
              <FeedbackReadTracker
                studentId={student.id}
                moduleType={activeNotif?.module_type ?? 'reading'}
                sourceId={feedbackTrackerSourceId}
                notification={activeNotif}
                onUpdated={onFeedbackReceiptUpdated}
                onNotify={onNotify}
              />
            ) : null}
          </div>
        ) : null}
      </div>
    ) : null;

  return { isFeedbackPublished, redoBannerNode, teacherFeedbackNode };
}
