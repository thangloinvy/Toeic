import { QuickParaphraseButton } from '../../paraphrase/QuickParaphraseExtractorDrawer';
import { MascotLoadingWait } from '../../mascots/MascotLoadingWait';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Gauge,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  MessageSquareQuote,
  Minimize2,
  MoreHorizontal,
  PenLine,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getMultiSelectRemediationAnswerKey,
  isManualReadingGradingMode,
  type ReadingActivityRecord,
  type ReadingManualEvaluationEntry,
  type ReadingManualVerdict,
  type ReadingSectionRecord,
  type ReadingSubmissionRecord,
  type ReadingTeacherItemNotesMap,
  type ShortAnswerPayload,
  type ShortAnswerStudentResponse,
  type StudentFeedbackNotificationRecord,
  type StudentRecord,
  type WritingProjectPayload,
  type WritingProjectStudentResponse,
} from '../../../types';
import { isMultiSelectRemediationState } from '../../../utils/multiSelectRemediationEngine';
import { normalizeReadingImageUrl } from '../../../utils/readingSectionImageEditor';
import {
  formatReadingDuration,
  stripMarkdownForEvidenceMatching,
} from '../../../utils/readingWpmHelper';
import {
  READING_ERROR_CHIPS,
  buildStructuredZaloReport,
  getActivityGeneralNote,
  getQuestionFeedback,
  getReadingWorkflowMeta,
  isSubmissionRedoPendingForStudent,
  isSubmissionRedoResubmitted,
  setQuestionFeedback,
} from '../../../utils/readingFeedbackCodec';
import {
  auditReadingSubmissionPendingParts,
  isActivityExplicitlyGraded,
  setActivityExplicitlyGraded,
} from '../../../utils/pendingGradingAuditor';
import { aiCoachService } from '../../../services/modules/aiCoachService';
import {
  applyAiReadingDraftToGradingState,
  buildReadingGradingAiPayload,
  type AiCoachMeta,
} from '../../../utils/aiCoachHelpers';
import { AutoGrowFeedbackBox } from '../../reading/AutoGrowFeedbackBox';
import { ReadingActivityRenderer } from '../../reading/ReadingActivityRenderer';
import { WordDiffComparison } from '../../reading/WordDiffComparison';
import { HighlightVocabContainer } from '../../vocab/HighlightVocabContainer';
import type { QuickAddVocabDraft } from '../../vocab/QuickAddVocabModal';
import { FeedbackReceiptBadge } from '../FeedbackReceiptBadge';

import { getReadingGradeDraftKey } from './readingGradeDraft';
export { getReadingGradeDraftKey } from './readingGradeDraft';

interface StoredGradeDraft {
  feedbackDraft: string;
  itemNotesDraft: ReadingTeacherItemNotesMap;
  savedAt: string;
  manualEvaluationsDraft?: Record<string, ReadingManualEvaluationEntry>;
}

interface TeacherReadingGradingModalProps {
  open: boolean;
  embedded?: boolean;
  shortcutsPaused?: boolean;
  bookTitle: string;
  section: ReadingSectionRecord;
  student: StudentRecord;
  submission: ReadingSubmissionRecord | null;
  feedbackReceipt?: StudentFeedbackNotificationRecord | null;
  onMarkFollowupSeen?: (notificationId: string) => Promise<void> | void;
  activities: readonly ReadingActivityRecord[];
  initialFocusActivityId?: string | null;
  feedbackDraft: string;
  itemNotesDraft: ReadingTeacherItemNotesMap;
  manualEvaluationsDraft?: Record<string, ReadingManualEvaluationEntry>;
  savingReview: boolean;
  embeddedSaveStatus?: { tone: 'idle' | 'local' | 'caution' | 'pending' | 'confirmed'; text: string };
  onDiscardEmbeddedDraft?: () => void;
  hasPrevInQueue: boolean;
  hasNextPendingInQueue: boolean;
  allowSaveNext?: boolean;
  pendingCountLabel?: string;
  onChangeFeedbackDraft: (val: string) => void;
  onChangeItemNotesDraft: (
    updater:
      | ReadingTeacherItemNotesMap
      | ((prev: ReadingTeacherItemNotesMap) => ReadingTeacherItemNotesMap)
  ) => void;
  onChangeManualEvaluationsDraft?: (
    updater:
      | Record<string, ReadingManualEvaluationEntry>
      | ((
          prev: Record<string, ReadingManualEvaluationEntry>
        ) => Record<string, ReadingManualEvaluationEntry>)
  ) => void;
  onSaveReview: (options?: {
    advance?: boolean;
    redoRequired?: boolean;
    copyZalo?: boolean;
    markAllRemainingGraded?: boolean;
    keepPendingPartial?: boolean;
    overrideItemNotes?: ReadingTeacherItemNotesMap;
    manualEvaluations?: Record<string, ReadingManualEvaluationEntry>;
  }) => Promise<void>;
  onNavigatePrev: () => void;
  onNavigateNextPending: () => void;
  onRequestReset: () => void;
  onRequestQuickVocab: (draft: QuickAddVocabDraft) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onClose: () => void;
}

export const TeacherReadingGradingModal: React.FC<TeacherReadingGradingModalProps> = ({
  open,
  embedded = false,
  shortcutsPaused = false,
  bookTitle,
  section,
  student,
  submission,
  feedbackReceipt = null,
  onMarkFollowupSeen,
  activities,
  initialFocusActivityId = null,
  feedbackDraft,
  itemNotesDraft,
  manualEvaluationsDraft,
  savingReview,
  embeddedSaveStatus,
  onDiscardEmbeddedDraft,
  hasPrevInQueue,
  hasNextPendingInQueue,
  allowSaveNext,
  pendingCountLabel,
  onChangeFeedbackDraft,
  onChangeItemNotesDraft,
  onChangeManualEvaluationsDraft,
  onSaveReview,
  onNavigatePrev,
  onNavigateNextPending,
  onRequestReset,
  onRequestQuickVocab,
  onNotify,
  onClose,
}) => {
  const [fullscreen, setFullscreen] = useState(false);
  const [overflowMenuOpen, setOverflowMenuOpen] = useState(false);
  const [pendingSaveGuardOpen, setPendingSaveGuardOpen] = useState(false);
  const [openCorrectionKeys, setOpenCorrectionKeys] = useState<Record<string, boolean>>({});
  const [openCommentKeys, setOpenCommentKeys] = useState<Record<string, boolean>>({});
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saved' | 'restored'>('idle');
  const [aiGradingLoading, setAiGradingLoading] = useState(false);
  const [aiDraftMeta, setAiDraftMeta] = useState<{
    meta: AiCoachMeta;
    appliedActivityCount: number;
    appliedItemCount: number;
  } | null>(null);
  const [internalManualEvals, setInternalManualEvals] = useState<
    Record<string, ReadingManualEvaluationEntry>
  >(() => ({ ...(submission?.manual_evaluations ?? {}) }));
  const lastRestoredSubIdRef = useRef<string | null>(null);
  const overflowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setInternalManualEvals({ ...(submission?.manual_evaluations ?? {}) });
    setAiDraftMeta(null);
  }, [submission?.id, submission?.manual_evaluations]);

  const effectiveManualEvals = manualEvaluationsDraft ?? internalManualEvals;
  const activeAiSession = useRef(0);
  const currentDraft = useRef({ feedbackDraft, itemNotesDraft, effectiveManualEvals, savingReview });
  useLayoutEffect(() => {
    currentDraft.current = { feedbackDraft, itemNotesDraft, effectiveManualEvals, savingReview };
  }, [feedbackDraft, itemNotesDraft, effectiveManualEvals, savingReview]);
  useLayoutEffect(() => {
    setAiGradingLoading(false);
    return () => { activeAiSession.current += 1; };
  }, [open, submission?.id]);

  const updateManualEval = (
    actId: string,
    patch: Partial<ReadingManualEvaluationEntry>
  ) => {
    const updater = (prev: Record<string, ReadingManualEvaluationEntry>) => {
      const nextEntry: ReadingManualEvaluationEntry = {
        ...(prev[actId] ?? {}),
        ...patch,
        graded_at: new Date().toISOString(),
      };
      return {
        ...prev,
        [actId]: nextEntry,
      };
    };
    if (onChangeManualEvaluationsDraft) {
      onChangeManualEvaluationsDraft(updater);
    } else {
      setInternalManualEvals(updater);
    }
    if (patch.verdict) {
      onChangeItemNotesDraft((prev) =>
        setActivityExplicitlyGraded(prev, actId, true)
      );
    }
  };

  // Restore saved local draft when switching to a submission
  useEffect(() => {
    if (embedded || !open || !submission) {
      lastRestoredSubIdRef.current = null;
      return;
    }
    if (lastRestoredSubIdRef.current === submission.id) return;
    lastRestoredSubIdRef.current = submission.id;
    setOpenCorrectionKeys({});
    setOpenCommentKeys({});
    setOverflowMenuOpen(false);

    try {
      const raw = window.localStorage.getItem(getReadingGradeDraftKey(submission.id));
      if (raw) {
        const parsed = JSON.parse(raw) as StoredGradeDraft;
        if (
          parsed &&
          typeof parsed.feedbackDraft === 'string' &&
          parsed.itemNotesDraft &&
          typeof parsed.itemNotesDraft === 'object'
        ) {
          const sameFeedback = parsed.feedbackDraft === (submission.teacher_feedback ?? '');
          const sameNotes =
            JSON.stringify(parsed.itemNotesDraft) ===
            JSON.stringify(submission.teacher_item_notes ?? {});
          const sameEvaluations = !parsed.manualEvaluationsDraft ||
            JSON.stringify(parsed.manualEvaluationsDraft) === JSON.stringify(submission.manual_evaluations ?? {});
          if (!sameFeedback || !sameNotes || !sameEvaluations) {
            onChangeFeedbackDraft(parsed.feedbackDraft);
            onChangeItemNotesDraft(parsed.itemNotesDraft);
            if (parsed.manualEvaluationsDraft && onChangeManualEvaluationsDraft) {
              onChangeManualEvaluationsDraft(parsed.manualEvaluationsDraft);
            }
            setAutoSaveStatus('restored');
            return;
          }
        }
      }
    } catch {
      // ignore malformed local draft
    }
    setAutoSaveStatus('idle');
  }, [embedded, open, submission, onChangeFeedbackDraft, onChangeItemNotesDraft, onChangeManualEvaluationsDraft]);

  // Debounced auto-save to localStorage
  useEffect(() => {
    if (embedded || !open || !submission) return;
    const isInitialEqual =
      feedbackDraft === (submission.teacher_feedback ?? '') &&
      JSON.stringify(itemNotesDraft) ===
        JSON.stringify(submission.teacher_item_notes ?? {}) &&
      JSON.stringify(manualEvaluationsDraft ?? {}) === JSON.stringify(submission.manual_evaluations ?? {});
    if (isInitialEqual) return;

    const timer = window.setTimeout(() => {
      try {
        const payload: StoredGradeDraft = {
          feedbackDraft,
          itemNotesDraft,
          manualEvaluationsDraft,
          savedAt: new Date().toISOString(),
        };
        window.localStorage.setItem(
          getReadingGradeDraftKey(submission.id),
          JSON.stringify(payload)
        );
        setAutoSaveStatus('saved');
      } catch {
        // ignore quota errors
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [embedded, open, submission, feedbackDraft, itemNotesDraft, manualEvaluationsDraft]);

  // Close overflow menu on outside click
  useEffect(() => {
    if (!overflowMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!overflowRef.current?.contains(e.target as Node)) {
        setOverflowMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [overflowMenuOpen]);

  const orderedActivities = useMemo(
    () => activities.toSorted((a, b) => a.sort_order - b.sort_order),
    [activities]
  );

  const liveAudit = useMemo(() => {
    if (!submission) return null;
    return auditReadingSubmissionPendingParts(
      {
        ...submission,
        teacher_feedback: feedbackDraft,
        teacher_item_notes: itemNotesDraft,
        manual_evaluations: effectiveManualEvals,
      },
      orderedActivities
    );
  }, [submission, feedbackDraft, itemNotesDraft, effectiveManualEvals, orderedActivities]);

  const scrollToActivity = (activityId: string) => {
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`reading-activity-${activityId}`);
      if (el) {
        el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      }
    });
  };

  useEffect(() => {
    if (!open || !initialFocusActivityId) return;
    const timer = window.setTimeout(() => {
      scrollToActivity(initialFocusActivityId);
    }, 90);
    return () => window.clearTimeout(timer);
  }, [open, initialFocusActivityId]);

  const handleRunAiDraftGrade = async () => {
    if (!submission || aiGradingLoading || savingReview) return;
    const payload = buildReadingGradingAiPayload({
      bookTitle,
      section,
      student,
      activities: orderedActivities,
      submission,
    });
    if (payload.items.length === 0) {
      onNotify(
        'Bài này chỉ có câu trắc nghiệm tự động, không có mục tự luận hay sửa lỗi cần AI chấm nháp.',
        'info'
      );
      return;
    }

    const session = ++activeAiSession.current;
    const initialDraft = currentDraft.current;
    setAiGradingLoading(true);
    try {
      const validIds = new Set(orderedActivities.map((a) => a.id));
      const { data: aiDraft, meta } = await aiCoachService.gradeReadingSubmissionDraft(
        payload,
        validIds
      );

      // Another submission can be opened through the rail while an old AI request is in flight.
      if (activeAiSession.current !== session) return;
      if (currentDraft.current !== initialDraft || currentDraft.current.savingReview) {
        onNotify('Bản nháp đã thay đổi trong lúc AI xử lý; nhận xét đang gõ được giữ nguyên.', 'info');
        return;
      }
      const merged = applyAiReadingDraftToGradingState({
        aiDraft,
        activities: orderedActivities,
        submission,
        prevFeedback: feedbackDraft,
        prevItemNotes: itemNotesDraft,
        prevManualEvals: effectiveManualEvals,
      });

      onChangeFeedbackDraft(merged.nextFeedback);
      onChangeItemNotesDraft(merged.nextItemNotes);
      if (onChangeManualEvaluationsDraft) {
        onChangeManualEvaluationsDraft(merged.nextManualEvals);
      } else {
        setInternalManualEvals(merged.nextManualEvals);
      }

      if (merged.openedCommentKeys.length > 0) {
        setOpenCommentKeys((prev) => {
          const next = { ...prev };
          for (const k of merged.openedCommentKeys) next[k] = true;
          return next;
        });
      }
      if (merged.openedCorrectionKeys.length > 0) {
        setOpenCorrectionKeys((prev) => {
          const next = { ...prev };
          for (const k of merged.openedCorrectionKeys) next[k] = true;
          return next;
        });
      }

      setAiDraftMeta({
        meta,
        appliedActivityCount: merged.appliedActivityCount,
        appliedItemCount: merged.appliedItemCount,
      });
      onNotify(
        `AI đã tạo bản nháp cho ${merged.appliedActivityCount} phần (${merged.appliedItemCount} mục). Thầy/cô xem lại rồi bấm Lưu!`,
        'success'
      );
    } catch (err) {
      if (activeAiSession.current === session) {
        onNotify(err instanceof Error ? err.message : 'Không thể gọi AI chấm nháp.', 'error');
      }
    } finally {
      if (activeAiSession.current === session) setAiGradingLoading(false);
    }
  };

  const handleTriggerCompleteSave = () => {
    if (liveAudit && liveAudit.ungradedOpenCount > 0) {
      setPendingSaveGuardOpen(true);
      return;
    }
    void onSaveReview({
      redoRequired: false,
      manualEvaluations: effectiveManualEvals,
    });
  };

  // Global Cmd+Enter / Ctrl+Enter quick submit inside modal
  useEffect(() => {
    if (!open || !submission || shortcutsPaused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        if (!savingReview) {
          handleTriggerCompleteSave();
        }
      } else if (e.key === 'Escape' && overflowMenuOpen) {
        setOverflowMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submission, savingReview, overflowMenuOpen, liveAudit, shortcutsPaused]);

  if (!open) return null;

  const isRedoPending = isSubmissionRedoPendingForStudent(submission);
  const isResubmitted = isSubmissionRedoResubmitted(submission);
  const currentMetaRedo = Boolean(getReadingWorkflowMeta(itemNotesDraft)?.redo_required);

  const handleDiscardLocalDraft = () => {
    if (!submission) return;
    try {
      window.localStorage.removeItem(getReadingGradeDraftKey(submission.id));
    } catch {
      // ignore
    }
    onChangeFeedbackDraft(submission.teacher_feedback ?? '');
    onChangeItemNotesDraft(submission.teacher_item_notes ?? {});
    onChangeManualEvaluationsDraft?.({ ...(submission.manual_evaluations ?? {}) });
    setAutoSaveStatus('idle');
    onNotify('Đã khôi phục về bản đã lưu gần nhất trên hệ thống.', 'info');
  };

  const handleCopyStructuredZalo = () => {
    if (!submission) return;
    const text = buildStructuredZaloReport({
      bookTitle,
      sectionTitle: section.title,
      studentName: student.name,
      autoScore: submission.auto_score,
      autoTotal: submission.auto_total,
      activities: orderedActivities,
      answers: submission.answers ?? {},
      teacherFeedback: feedbackDraft,
      teacherItemNotes: itemNotesDraft,
      redoRequired: currentMetaRedo || isRedoPending,
    });
    navigator.clipboard
      ?.writeText(text)
      .then(() => onNotify('Đã copy phiếu nhận xét chi tiết gửi Zalo!'))
      .catch(() => onNotify(text, 'info'));
  };

  const toggleDirectCorrect = (
    activityId: string,
    itemKey: string,
    originalAnswer: string
  ) => {
    const compositeKey = `${activityId}__${itemKey}`;
    const existing = getQuestionFeedback(itemNotesDraft, activityId, itemKey);
    const nextOpen = !(
      openCorrectionKeys[compositeKey] ?? Boolean(existing?.corrected_sentence?.trim())
    );
    setOpenCorrectionKeys((prev) => ({ ...prev, [compositeKey]: nextOpen }));

    if (nextOpen && !existing?.corrected_sentence?.trim() && originalAnswer.trim()) {
      onChangeItemNotesDraft((prev) =>
        setQuestionFeedback(prev, activityId, itemKey, {
          corrected_sentence: originalAnswer,
          original_snapshot: originalAnswer,
        })
      );
    }
  };

  const toggleCommentBox = (activityId: string, itemKey: string) => {
    const compositeKey = `${activityId}__${itemKey}`;
    const existing = getQuestionFeedback(itemNotesDraft, activityId, itemKey);
    const isCurrentlyOpen =
      openCommentKeys[compositeKey] ??
      Boolean(existing?.comment?.trim() || existing?.error_chips?.length);
    setOpenCommentKeys((prev) => ({ ...prev, [compositeKey]: !isCurrentlyOpen }));
  };

  const handleChipClick = (
    activityId: string,
    itemKey: string,
    chipLabel: string,
    quickComment: string
  ) => {
    const compositeKey = `${activityId}__${itemKey}`;
    setOpenCommentKeys((prev) => ({ ...prev, [compositeKey]: true }));

    onChangeItemNotesDraft((prev) => {
      const curr = getQuestionFeedback(prev, activityId, itemKey);
      const currChips = curr?.error_chips ?? [];
      const hasChip = currChips.includes(chipLabel);
      const nextChips = hasChip
        ? currChips.filter((c) => c !== chipLabel)
        : [...currChips, chipLabel];

      let nextComment = curr?.comment ?? '';
      if (!hasChip && !nextComment.includes(quickComment)) {
        nextComment = nextComment.trim()
          ? `${nextComment.trim()}\n• ${quickComment}`
          : `• ${quickComment}`;
      }
      return setQuestionFeedback(prev, activityId, itemKey, {
        error_chips: nextChips,
        comment: nextComment,
      });
    });
  };

  const renderQuestionGradingTools = (params: {
    activityId: string;
    itemKey: string;
    itemIdx: number;
    originalText: string;
    studentRewriteText?: string;
    questionPrompt?: string;
    sampleAnswer?: string;
  }) => {
    const {
      activityId,
      itemKey,
      itemIdx,
      originalText,
      studentRewriteText,
      questionPrompt,
      sampleAnswer,
    } = params;
    const compositeKey = `${activityId}__${itemKey}`;
    const qFb = getQuestionFeedback(itemNotesDraft, activityId, itemKey, itemIdx);
    const correctionOpen =
      openCorrectionKeys[compositeKey] ?? Boolean(qFb?.corrected_sentence?.trim());
    const commentOpen =
      openCommentKeys[compositeKey] ??
      Boolean(qFb?.comment?.trim() || (qFb?.error_chips && qFb.error_chips.length > 0));
    const correctedVal = qFb?.corrected_sentence ?? '';
    const commentVal = qFb?.comment ?? '';
    const chips = qFb?.error_chips ?? [];
    const itemRedoFlag = Boolean(qFb?.redo_required);

    return (
      <div className="space-y-3">
        {/* Crisp Student Text Card (replaces disabled textarea) */}
        <div className="rounded-2xl bg-[var(--fc-ui-workspace)] p-4 sm:p-5 ring-1 ring-[var(--fc-ui-divider)] space-y-2.5">
          {questionPrompt ? (
            <div className="text-xs sm:text-sm font-bold text-[var(--fc-ui-muted)]">
              {questionPrompt}
            </div>
          ) : null}

          {originalText.trim() ? (
            <div className="text-[17px] leading-relaxed font-medium text-[var(--fc-study-text)] whitespace-pre-wrap break-words">
              {originalText}
            </div>
          ) : (
            <div className="text-sm italic text-fc-muted">
              Học sinh bỏ trống câu này.
            </div>
          )}

          {originalText.trim() && <QuickParaphraseButton evidence={{
            sourceModule: 'extensive_reading', source: originalText,
            target: correctedVal || sampleAnswer || '', examRef: bookTitle, privateTerms: [student.name],
          }} />}

          {sampleAnswer ? (
            <div className="text-xs sm:text-sm text-[var(--fc-study-success)] bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/20 rounded-xl px-3 py-2 font-medium">
              ✓ Gợi ý đáp án mẫu: <span className="font-bold">{sampleAnswer}</span>
            </div>
          ) : null}

          {studentRewriteText?.trim() ? (
            <div className="mt-2 rounded-xl bg-[var(--fc-study-selected)]/80 border border-[var(--fc-study-selected-border)] px-3.5 py-2.5 space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-study-primary)]">
                ✍️ Câu học sinh vừa viết lại (Redo):
              </div>
              <div className="text-[16px] leading-relaxed font-semibold text-[var(--fc-ui-text)] whitespace-pre-wrap">
                {studentRewriteText}
              </div>
            </div>
          ) : null}
        </div>

        {/* 1-Click Inline Direct Correction Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => toggleDirectCorrect(activityId, itemKey, originalText)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
              correctionOpen
                ? 'bg-[var(--fc-ui-primary)] text-white border-[var(--fc-ui-primary)] shadow-2xs'
                : 'bg-white text-[var(--fc-ui-text)] border-[var(--fc-study-control)] hover:border-[var(--fc-ui-primary)]/50 hover:bg-[var(--fc-study-selected)]'
            }`}
          >
            <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sửa trực tiếp câu này</span>
          </button>

          <button
            type="button"
            onClick={() => toggleCommentBox(activityId, itemKey)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
              commentOpen
                ? 'bg-[var(--fc-study-pending)] text-white border-fc-pending shadow-2xs'
                : 'bg-white text-[var(--fc-ui-text)] border-[var(--fc-study-control)] hover:border-fc-pending hover:bg-[var(--fc-study-pending-bg)]/70'
            }`}
          >
            <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              Nhận xét riêng câu này{chips.length > 0 ? ` (${chips.length})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              onRequestQuickVocab({
                word: '',
                example_sentence: (correctedVal.trim() || originalText).trim(),
                source_label: `${bookTitle} • ${section.title}`,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-[var(--fc-study-success)] border border-[var(--fc-study-success)]/30 hover:bg-[var(--fc-study-success-bg)] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Đẩy vào Từ vựng SRS</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeItemNotesDraft((prev) =>
                setQuestionFeedback(prev, activityId, itemKey, {
                  redo_required: !itemRedoFlag,
                })
              )
            }
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
              itemRedoFlag
                ? 'bg-[#FFF3E6] text-[#B45309] border-[var(--fc-study-pending)]/50'
                : 'bg-white text-[var(--fc-ui-muted)] border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-pending)]/30'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{itemRedoFlag ? 'Đang đánh dấu bắt sửa' : 'Đánh dấu bắt sửa'}</span>
          </button>
        </div>

        {/* Inline Correction Editor + Live Word-level Diff */}
        {correctionOpen ? (
          <div className="rounded-2xl bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-primary)]/25 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-primary)]">
                Bản sửa chuẩn của Thầy/Cô (Chỉnh sửa trực tiếp bên dưới)
              </span>
              {originalText.trim() && correctedVal !== originalText ? (
                <button
                  type="button"
                  onClick={() =>
                    onChangeItemNotesDraft((prev) =>
                      setQuestionFeedback(prev, activityId, itemKey, {
                        corrected_sentence: originalText,
                        original_snapshot: originalText,
                      })
                    )
                  }
                  className="text-[11px] font-bold text-[var(--fc-ui-primary)] hover:underline"
                >
                  Chép lại nguyên văn của HS
                </button>
              ) : null}
            </div>

            <AutoGrowFeedbackBox
              minHeightPx={84}
              value={correctedVal}
              onChange={(nextVal) =>
                onChangeItemNotesDraft((prev) =>
                  setQuestionFeedback(prev, activityId, itemKey, {
                    corrected_sentence: nextVal,
                    original_snapshot: originalText,
                  })
                )
              }
              placeholder="Sửa trực tiếp lỗi ngữ pháp, từ vựng, viết hoa hoặc dấu câu tại đây..."
              onSubmitShortcut={() =>
                void onSaveReview({
                  redoRequired: false,
                  manualEvaluations: effectiveManualEvals,
                })
              }
            />

            {correctedVal.trim() ? (
              <WordDiffComparison
                variant="inline"
                originalText={originalText}
                correctedText={correctedVal}
              />
            ) : null}
          </div>
        ) : null}

        {/* Per-Question Comment + 1-Click Error Chips */}
        {commentOpen ? (
          <div className="rounded-2xl bg-[var(--fc-study-pending-bg)]/55 border border-[var(--fc-study-pending)]/25 p-4 space-y-3">
            <div className="space-y-1.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-study-pending)]">
                Gắn nhãn lỗi &amp; Gợi ý 1-Click
              </div>
              <div className="flex flex-wrap gap-1.5">
                {READING_ERROR_CHIPS.map((chip) => {
                  const active = chips.includes(chip.label);
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() =>
                        handleChipClick(activityId, itemKey, chip.label, chip.quickComment)
                      }
                      className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all ${
                        active
                          ? chip.tone === 'praise'
                            ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                            : 'bg-[var(--fc-study-text)] text-white border-[var(--fc-study-text)]'
                          : chip.tone === 'praise'
                            ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success)] border-[var(--fc-study-success)]/30 hover:bg-[var(--fc-study-success-bg)]'
                            : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:border-[var(--fc-ui-primary)] hover:text-[var(--fc-ui-primary)]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <AutoGrowFeedbackBox
              minHeightPx={96}
              value={commentVal}
              onChange={(nextVal) =>
                onChangeItemNotesDraft((prev) =>
                  setQuestionFeedback(prev, activityId, itemKey, {
                    comment: nextVal,
                  })
                )
              }
              placeholder="Giải thích rõ vì sao cần sửa câu này hoặc khích lệ ý tưởng hay của học sinh..."
              onSubmitShortcut={() =>
                void onSaveReview({
                  redoRequired: false,
                  manualEvaluations: effectiveManualEvals,
                })
              }
            />
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className={embedded ? 'h-full min-h-0' : `fixed inset-0 z-50 bg-fc-rail/60 backdrop-blur-[2px] flex items-center justify-center ${fullscreen ? 'p-0' : 'p-2 sm:p-5'}`}>
      <div className={embedded
        ? 'flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-white'
        : `bg-[var(--fc-ui-paper)] flex flex-col shadow-2xl border border-[var(--fc-study-control)] overflow-hidden transition-all ${fullscreen ? 'w-full h-full max-w-none rounded-none' : 'w-full max-w-5xl h-[94vh] rounded-3xl'}`}>
        {/* Top Studio Header + Speed-Grading Bar */}
        <div className={`bg-white border-b border-[var(--fc-ui-divider)] px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-2 shrink-0 ${embedded ? 'lg:px-8' : ''}`}>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-primary)]">
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{bookTitle}</span>
              </span>
              {submission ? (
                isResubmitted ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/35 text-[var(--fc-study-error)] text-[11px] font-extrabold">
                    HS vừa sửa lại · Chờ duyệt
                  </span>
                ) : isRedoPending ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[var(--fc-study-pending)] text-[11px] font-extrabold">
                    Đang chờ HS sửa lại
                  </span>
                ) : embedded && liveAudit && liveAudit.ungradedOpenCount > 0 ? (
                  <span className="fc-badge" data-tone="caution">Còn {liveAudit.ungradedOpenCount} phần cần chấm</span>
                ) : submission.status === 'reviewed' ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 text-[var(--fc-study-success-ink)] text-[11px] font-extrabold">
                    Đã chấm &amp; gửi nhận xét
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full bg-fc-selected border border-fc-selected-border text-fc-pressed text-[11px] font-extrabold">
                    Chờ giáo viên chấm
                  </span>
                )
              ) : null}

              {!embedded && autoSaveStatus === 'saved' ? (
                <span className="text-[11px] font-semibold text-[var(--fc-study-success)]">
                  ✓ Đã tự lưu nháp
                </span>
              ) : !embedded && autoSaveStatus === 'restored' ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--fc-study-pending)]">
                  <span>✓ Đã khôi phục nháp gõ dở</span>
                  <button
                    type="button"
                    onClick={handleDiscardLocalDraft}
                    className="underline font-bold hover:text-[var(--fc-study-pending)]"
                  >
                    Hủy nháp
                  </button>
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <h2 className={embedded ? 'fc-display !text-[clamp(1.375rem,3vw,2.25rem)]' : 'text-base sm:text-lg font-extrabold text-[var(--fc-study-text)] truncate'}>
                {embedded ? `${bookTitle} · ${section.title}` : `${student.name} · ${section.title}`}
              </h2>
              {embedded ? <span className="text-sm text-[var(--fc-ui-muted)]">Bài của {student.name}</span> : null}
              {submission?.reading_wpm && submission.reading_wpm > 0 ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-fc-selected border border-[var(--fc-study-primary)]/45 text-[var(--fc-ui-text)] text-xs font-extrabold tabular-nums shrink-0">
                  <Gauge className="w-3.5 h-3.5" />
                  <span>
                    {submission.reading_wpm} WPM
                    {(submission.reading_duration_seconds ?? 0) > 0
                      ? ` · ${formatReadingDuration(submission.reading_duration_seconds ?? 0)}`
                      : ''}
                  </span>
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {submission ? (
              <button
                type="button"
                disabled={aiGradingLoading || savingReview}
                onClick={() => void handleRunAiDraftGrade()}
                className={embedded ? 'fc-button inline-flex items-center gap-1.5 px-3 text-xs' : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-55 text-white text-xs font-extrabold shadow-xs transition-all'}
                title="Dùng AI tạo nhận xét & điểm gợi ý cho các câu tự luận và bài sửa lỗi (chưa lưu)"
              >
                {aiGradingLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{aiGradingLoading ? 'AI đang chấm nháp...' : 'AI chấm nháp'}</span>
              </button>
            ) : null}

            <MascotLoadingWait pending={aiGradingLoading} label="Đang tạo bản chấm nháp. Điểm chưa được lưu." />

            {!embedded ? (<>
            {/* Speed-Grading Navigation */}
            <div className="inline-flex items-center rounded-xl border border-[var(--fc-study-control)] bg-[var(--fc-ui-workspace)] p-0.5">
              <button
                type="button"
                disabled={!hasPrevInQueue}
                onClick={onNavigatePrev}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-[var(--fc-ui-text)] hover:bg-white disabled:opacity-40 disabled:pointer-events-none transition-colors"
                title="Quay lại bài/HS trước"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Bài/HS trước</span>
              </button>
              <span className="w-px h-4 bg-[var(--fc-ui-divider)]" aria-hidden="true" />
              <button
                type="button"
                disabled={!hasNextPendingInQueue}
                onClick={onNavigateNextPending}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-[var(--fc-ui-primary)] hover:bg-white disabled:opacity-40 disabled:pointer-events-none transition-colors"
                title="Chuyển nhanh tới bài chờ chấm tiếp theo"
              >
                <span>
                  {pendingCountLabel
                    ? `Bài/HS chờ chấm tiếp (${pendingCountLabel})`
                    : 'Bài/HS chờ chấm tiếp'}
                </span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Fullscreen Studio Toggle */}
            <button
              type="button"
              onClick={() => setFullscreen((v) => !v)}
              className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-[var(--fc-study-control)] bg-white text-[var(--fc-ui-muted)] hover:text-[var(--fc-study-text)] hover:bg-[var(--fc-ui-workspace)] transition-colors"
              title={fullscreen ? 'Thu gọn cửa sổ chấm' : 'Phóng toàn màn hình Studio'}
              aria-label={fullscreen ? 'Thu gọn cửa sổ chấm' : 'Phóng toàn màn hình Studio'}
            >
              {fullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>

            {/* Secondary Overflow Menu (Hides Dangerous Reset Away From Close X) */}
            {submission ? (
              <div className="relative" ref={overflowRef}>
                <button
                  type="button"
                  onClick={() => setOverflowMenuOpen((v) => !v)}
                  className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-[var(--fc-study-control)] bg-white text-[var(--fc-ui-muted)] hover:text-[var(--fc-study-text)] hover:bg-[var(--fc-ui-workspace)] transition-colors"
                  title="Tùy chọn nâng cao"
                  aria-label="Tùy chọn nâng cao"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
                {overflowMenuOpen ? (
                  <div className="absolute right-0 mt-1.5 w-60 rounded-2xl bg-white border border-[var(--fc-study-control)] shadow-xl p-1.5 z-20">
                    <button
                      type="button"
                      onClick={() => {
                        setOverflowMenuOpen(false);
                        onRequestReset();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)] transition-colors text-left"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>Reset dữ liệu mục này (xóa bài nộp)</span>
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            </>) : null}

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              className={embedded ? 'fc-button inline-flex min-w-11 items-center justify-center' : 'w-9 h-9 inline-flex items-center justify-center rounded-xl border border-[var(--fc-study-control)] bg-white text-fc-muted hover:text-[var(--fc-ui-text)] hover:bg-fc-workspace transition-colors'}
              title="Đóng bàn chấm"
              aria-label="Đóng bàn chấm"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className={`flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-5 clean-scroll ${embedded ? 'lg:px-8' : ''}`}>
          {!submission ? (
            <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center space-y-2">
              <div className="text-base font-bold text-[var(--fc-study-text)]">
                Học sinh {student.name} chưa làm mục &ldquo;{section.title}&rdquo;.
              </div>
              <p className="text-sm text-[var(--fc-ui-muted)]">
                Thầy/cô có thể dùng thanh <b>Bài/HS chờ chấm tiếp</b> ở góc trên để chuyển sang bài đã nộp tiếp theo.
              </p>
            </div>
          ) : (
            <>
              {/* Student Read Receipt & Follow-Up Question Banner */}
              <FeedbackReceiptBadge
                receipt={feedbackReceipt}
                studentName={student.name}
                studentPin={student.pin_code}
                mode="full"
                onMarkFollowupSeen={onMarkFollowupSeen}
                onNotify={onNotify}
              />

              {aiDraftMeta ? (
                <div className="rounded-2xl bg-gradient-to-r from-indigo-50 via-violet-50 to-fuchsia-50 border border-[var(--fc-study-selected-border)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fc-ui-text)]">
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <span className="font-extrabold">AI gợi ý — chưa lưu:</span>{' '}
                      <span>
                        Đã điền nháp cho <b>{aiDraftMeta.appliedActivityCount}</b> phần ({aiDraftMeta.appliedItemCount} mục).
                        Thầy/cô rà soát/chỉnh sửa trực tiếp bên dưới rồi bấm <b>Lưu &amp; Gửi nhận xét</b>.
                      </span>{' '}
                      <span className="text-[11px] text-[var(--fc-study-primary)] font-semibold">
                        [{aiDraftMeta.meta.provider}/{aiDraftMeta.meta.model} · lượt hôm nay {aiDraftMeta.meta.usage.today_used}/{aiDraftMeta.meta.usage.daily_limit}]
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAiDraftMeta(null)}
                    className="px-2 py-1 rounded-lg bg-white border border-[var(--fc-study-selected-border)] text-[11px] font-bold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)] shrink-0"
                  >
                    Ẩn nhãn
                  </button>
                </div>
              ) : null}

              {/* Submission Meta Bar */}
              <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3 text-[var(--fc-ui-muted)]">
                  {submission.auto_total > 0 ? (
                    <span>
                      Điểm tự động:{' '}
                      <b className="text-[var(--fc-study-success)] text-sm tabular-nums">
                        {submission.auto_score}/{submission.auto_total}
                      </b>
                    </span>
                  ) : null}
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      Thời gian làm:{' '}
                      <b>{Math.max(1, Math.round(submission.time_spent_seconds / 60))} phút</b>
                    </span>
                  </span>
                  {submission.submitted_at ? (
                    <span>
                      • Nộp lúc{' '}
                      {new Date(submission.submitted_at).toLocaleString('vi-VN', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  ) : null}
                </div>

                <span className="inline-flex items-center gap-1 text-[var(--fc-ui-primary)] font-semibold">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Bôi đen từ bất kỳ trong bài để thêm nhanh vào SRS của {student.name} ·{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] text-[10px]">
                      ⌘/Ctrl+Enter
                    </kbd>{' '}
                    lưu nhanh
                  </span>
                </span>
              </div>

              {/* Unfinished Exercise Reminder & Jump Strip */}
              {liveAudit && liveAudit.ungradedOpenCount > 0 ? (
                <div className="rounded-2xl bg-[var(--fc-study-error-bg)]/90 border border-[var(--fc-study-error)]/25 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-bold text-[var(--fc-study-error)]">
                    Còn <span className="text-[var(--fc-study-error)]">{liveAudit.ungradedOpenCount} phần</span> của{' '}
                    <b>{student.name}</b> chưa có nhận xét hoặc xác nhận đã chấm:
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {liveAudit.ungradedActivityIds.map((actId, idx) => {
                      const title = liveAudit.ungradedPartTitles[idx] ?? 'Exercise';
                      return (
                        <button
                          key={actId}
                          type="button"
                          onClick={() => scrollToActivity(actId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/35 text-[var(--fc-study-error)] font-bold transition-colors"
                        >
                          <span>Nhảy tới {title} ↓</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <HighlightVocabContainer
                enabled
                onRequestQuickAdd={(draft) =>
                  onRequestQuickVocab({
                    ...draft,
                    source_label: `${bookTitle} • ${section.title}`,
                  })
                }
                className="space-y-5"
              >
                {orderedActivities.map((act, actIdx) => {
                  const exLabel = act.title?.trim() || `Exercise ${actIdx + 1}`;
                  const generalNote = getActivityGeneralNote(itemNotesDraft, act.id);
                  const partAudit = liveAudit?.parts.find((p) => p.activityId === act.id);
                  const isExplicitDone = isActivityExplicitlyGraded(itemNotesDraft, act.id);
                  const manualEntry = effectiveManualEvals[act.id] ?? {};

                  const renderTeacherReferenceAndManualEvalPanel = () => {
                    const hasRef = Boolean(
                      act.possible_answers?.answers?.length ||
                        act.possible_answers?.raw_text ||
                        act.possible_answers?.note ||
                        act.teacher_reference
                    );
                    const isManualAct =
                      isManualReadingGradingMode(act.grading_mode) ||
                      act.activity_type === 'short_answer' ||
                      act.activity_type === 'writing_project';
                    if (!hasRef && !isManualAct) return null;

                    const verdictBtns: Array<{
                      value: ReadingManualVerdict;
                      label: string;
                      activeCls: string;
                    }> = [
                      {
                        value: 'pass',
                        label: '✓ Đạt',
                        activeCls: 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]',
                      },
                      {
                        value: 'partial',
                        label: '◐ Đạt 1 phần',
                        activeCls: 'bg-[var(--fc-study-pending)] text-white border-fc-pending',
                      },
                      {
                        value: 'needs_revision',
                        label: '↺ Cần sửa',
                        activeCls: 'bg-[var(--fc-study-error)] text-white border-fc-error',
                      },
                    ];

                    return (
                      <div className="space-y-2.5">
                        {hasRef ? (
                          <div className="p-3.5 rounded-2xl bg-[var(--fc-study-success-bg)]/85 border border-[var(--fc-study-success)]/25 text-xs sm:text-sm text-[var(--fc-study-success-ink)] space-y-1.5">
                            <div className="font-extrabold text-[var(--fc-study-success-ink)] flex items-center gap-1.5">
                              <Sparkles className="w-4 h-4 shrink-0" />
                              <span>Possible answers / Ghi chú đáp án (GV đối chiếu)</span>
                            </div>
                            {act.possible_answers?.answers?.length ? (
                              <ul className="space-y-1 pl-1">
                                {act.possible_answers.answers.map((pa, paIdx) => (
                                  <li key={`${pa.number ?? paIdx}`}>
                                    {pa.number ? <b>{pa.number}. </b> : null}
                                    {pa.text}
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                            {!act.possible_answers?.answers?.length &&
                            (act.teacher_reference || act.possible_answers?.raw_text) ? (
                              <p className="whitespace-pre-line font-medium">
                                {act.teacher_reference || act.possible_answers?.raw_text}
                              </p>
                            ) : null}
                            {act.possible_answers?.note ? (
                              <p className="text-xs text-[var(--fc-study-success-ink)] italic">
                                {act.possible_answers.note}
                              </p>
                            ) : null}
                          </div>
                        ) : null}

                        {isManualAct ? (
                          <div className="p-3 rounded-2xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] flex flex-wrap items-center justify-between gap-2.5 text-xs">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-extrabold text-fc-text mr-1">
                                Đánh giá {exLabel}:
                              </span>
                              {verdictBtns.map((btn) => {
                                const active = manualEntry.verdict === btn.value;
                                return (
                                  <button
                                    key={btn.value}
                                    type="button"
                                    onClick={() =>
                                      updateManualEval(act.id, { verdict: btn.value })
                                    }
                                    className={`px-2.5 py-1 rounded-full border font-bold transition-colors ${
                                      active
                                        ? btn.activeCls
                                        : 'bg-white text-fc-text border-fc-control hover:bg-fc-workspace'
                                    }`}
                                  >
                                    {btn.label}
                                  </button>
                                );
                              })}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <label className="text-fc-muted font-semibold">
                                Điểm (tuỳ chọn):
                              </label>
                              <input
                                type="number"
                                step="0.5"
                                min={0}
                                value={manualEntry.score ?? ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  updateManualEval(act.id, {
                                    score: raw === '' ? null : Number(raw),
                                  });
                                }}
                                placeholder="—"
                                className="w-16 px-2 py-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white text-center font-bold text-[var(--fc-ui-text)]"
                              />
                              <span className="text-fc-muted">/</span>
                              <input
                                type="number"
                                step="0.5"
                                min={1}
                                value={manualEntry.max_score ?? ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  updateManualEval(act.id, {
                                    max_score: raw === '' ? null : Number(raw),
                                  });
                                }}
                                placeholder="10"
                                className="w-16 px-2 py-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white text-center font-semibold text-fc-text"
                              />
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  };

                  const renderExerciseHeaderBadges = (defaultPill: React.ReactNode) => (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {partAudit?.answered && partAudit.isOpenEnded ? (
                        partAudit.isGraded ? (
                          <span className="px-2.5 py-1 rounded-full bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)] text-xs font-extrabold">
                            ✓ {isExplicitDone && !generalNote.trim() ? 'Đã xác nhận chấm' : 'Đã nhận xét'}
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/35 text-[var(--fc-study-error)] text-xs font-extrabold">
                            🔴 Chưa chấm phần này
                          </span>
                        )
                      ) : null}

                      {partAudit?.answered && partAudit.isOpenEnded ? (
                        <button
                          type="button"
                          onClick={() =>
                            onChangeItemNotesDraft((prev) =>
                              setActivityExplicitlyGraded(prev, act.id, !isExplicitDone)
                            )
                          }
                          className={`px-2.5 py-1 rounded-full border text-xs font-bold transition-colors ${
                            isExplicitDone
                              ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                              : 'bg-white text-fc-text border-fc-control hover:border-fc-success hover:text-[var(--fc-study-success-ink)]'
                          }`}
                        >
                          {isExplicitDone
                            ? '✓ Đã đánh dấu hoàn tất'
                            : '✓ Đánh dấu Đã chấm Exercise này'}
                        </button>
                      ) : (
                        defaultPill
                      )}
                    </div>
                  );

                  if (act.activity_type === 'short_answer') {
                    const p = act.payload as ShortAnswerPayload;
                    const saAns = (submission.answers?.[act.id] ??
                      {}) as ShortAnswerStudentResponse;
                    const responses = saAns.responses ?? {};
                    const rewrites = saAns.redo_rewrites ?? {};

                    return (
                      <div
                        key={act.id}
                        id={`reading-activity-${act.id}`}
                        className={`bg-white rounded-3xl p-5 sm:p-6 ring-1 shadow-[0_6px_20px_-10px_var(--fc-shadow)] space-y-5 scroll-mt-4 ${
                          partAudit?.answered && partAudit.isOpenEnded && !partAudit.isGraded
                            ? 'ring-fc-error/30'
                            : 'ring-[var(--fc-ui-divider)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[var(--fc-ui-divider)]">
                          <div className="space-y-1">
                            <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-primary)]">
                              {exLabel}
                            </div>
                            <h3 className="text-base sm:text-lg font-extrabold text-[var(--fc-study-text)] leading-snug whitespace-pre-line break-words">
                              {act.instruction}
                            </h3>
                          </div>
                          {renderExerciseHeaderBadges(
                            <span className="px-2.5 py-1 rounded-full bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] text-xs font-bold">
                              Trả lời mở · Chấm trực tiếp
                            </span>
                          )}
                        </div>

                        {p.reading_box ? (
                          <div className="p-4 rounded-2xl bg-[var(--fc-study-selected)]/50 border border-[var(--fc-study-selected-border)] space-y-1">
                            {p.reading_box.title ? (
                              <div className="text-xs font-extrabold uppercase text-[var(--fc-study-primary)]">
                                {p.reading_box.title}
                              </div>
                            ) : null}
                            <div className="space-y-2">
                              {p.reading_box.text
                                .split(/(!\[[^\]]*\]\(\s*<?[^\s)>"]+>?(?:\s+"[^"]*")?\s*\))/g)
                                .map((part, idx) => {
                                  const m = part.match(
                                    /^!\[([^\]]*)\]\(\s*<?([^\s)>"]+)>?(?:\s+"[^"]*")?\s*\)$/
                                  );
                                  if (m?.[2]) {
                                    return (
                                      <img
                                        key={idx}
                                        src={normalizeReadingImageUrl(m[2])}
                                        alt={m[1].trim() || 'Minh họa'}
                                        className="max-h-60 w-auto max-w-full rounded-xl border border-[var(--fc-study-selected-border)] bg-white object-contain mx-auto"
                                      />
                                    );
                                  }
                                  const trimmed = part.replace(/^\n+|\n+$/g, '');
                                  if (!trimmed) return null;
                                  return (
                                    <p
                                      key={idx}
                                      className="text-sm text-fc-text leading-relaxed whitespace-pre-line break-words"
                                    >
                                      {trimmed}
                                    </p>
                                  );
                                })}
                            </div>
                          </div>
                        ) : null}

                        {p.dialogue_lines && p.dialogue_lines.length > 0 ? (
                          <div className="p-4 rounded-2xl bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] space-y-2">
                            {p.dialogue_lines.map((line, i) => (
                              <div key={i} className="text-sm text-fc-text whitespace-pre-line break-words">
                                <b>{line.speaker}:</b> {line.text}
                              </div>
                            ))}
                          </div>
                        ) : null}

                        {p.choice_prompt && saAns.choice ? (
                          <div className="text-sm font-bold text-[var(--fc-study-text)]">
                            {p.choice_prompt.label}:{' '}
                            <span className="px-2.5 py-0.5 rounded-lg bg-fc-selected text-[var(--fc-ui-text)]">
                              {saAns.choice}
                            </span>
                          </div>
                        ) : null}

                        {/* Per-question Crisp Answer Card + Direct Correction Tools */}
                        {p.questions && p.questions.length > 0 ? (
                          <div className="space-y-5">
                            {p.questions.map((q, qIdx) => (
                              <div
                                key={q.id}
                                className="pt-2 border-t border-[var(--fc-ui-divider)] first:border-t-0 first:pt-0 space-y-3"
                              >
                                <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                                  Câu {qIdx + 1}
                                </div>
                                {renderQuestionGradingTools({
                                  activityId: act.id,
                                  itemKey: q.id,
                                  itemIdx: qIdx,
                                  originalText: responses[q.id] ?? '',
                                  studentRewriteText: rewrites[q.id],
                                  questionPrompt: q.prompt,
                                  sampleAnswer: q.sample_answer,
                                })}
                              </div>
                            ))}
                          </div>
                        ) : null}

                        {p.reference_note ? (
                          <div className="p-3 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-xs text-[var(--fc-study-success-ink)]">
                            <b>Gợi ý đáp án chung:</b> {p.reference_note}
                          </div>
                        ) : null}

                        {renderTeacherReferenceAndManualEvalPanel()}

                        {/* Exercise-level AutoGrowFeedbackBox (preserves legacy string teacher_item_notes[act.id]) */}
                        <div className="pt-3 border-t border-[var(--fc-ui-divider)] space-y-2">
                          <label className="block text-sm font-extrabold text-[var(--fc-study-text)]">
                            Nhận xét chung cho {exLabel}:
                          </label>
                          <AutoGrowFeedbackBox
                            minHeightPx={96}
                            value={generalNote}
                            onChange={(val) =>
                              onChangeItemNotesDraft((prev) => ({
                                ...prev,
                                [act.id]: val,
                              }))
                            }
                            placeholder={`Nhận xét tổng quan cho ${exLabel} (tự động giãn dòng khi thầy/cô xuống hàng)...`}
                            onSubmitShortcut={() =>
                              void onSaveReview({
                                redoRequired: false,
                                manualEvaluations: effectiveManualEvals,
                              })
                            }
                          />
                        </div>
                      </div>
                    );
                  }

                  if (act.activity_type === 'writing_project') {
                    const p = act.payload as WritingProjectPayload;
                    const wpAns = (submission.answers?.[act.id] ?? {
                      text: '',
                    }) as WritingProjectStudentResponse;

                    return (
                      <div
                        key={act.id}
                        id={`reading-activity-${act.id}`}
                        className={`bg-white rounded-3xl p-5 sm:p-6 ring-1 shadow-[0_6px_20px_-10px_var(--fc-shadow)] space-y-5 scroll-mt-4 ${
                          partAudit?.answered && partAudit.isOpenEnded && !partAudit.isGraded
                            ? 'ring-fc-error/30'
                            : 'ring-[var(--fc-ui-divider)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[var(--fc-ui-divider)]">
                          <div className="space-y-1">
                            <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-primary)]">
                              {exLabel}
                            </div>
                            <h3 className="text-base sm:text-lg font-extrabold text-[var(--fc-study-text)] leading-snug whitespace-pre-line break-words">
                              {act.instruction}
                            </h3>
                          </div>
                          {renderExerciseHeaderBadges(
                            <span className="px-2.5 py-1 rounded-full bg-fc-selected text-fc-pressed text-xs font-bold">
                              Dự án viết · Chấm trực tiếp
                            </span>
                          )}
                        </div>

                        {p.prompt_hint ? (
                          <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)] italic whitespace-pre-line break-words">
                            {p.prompt_hint}
                          </p>
                        ) : null}

                        {renderQuestionGradingTools({
                          activityId: act.id,
                          itemKey: 'project',
                          itemIdx: 0,
                          originalText: wpAns.text ?? '',
                          studentRewriteText: wpAns.redo_rewrite,
                        })}

                        {renderTeacherReferenceAndManualEvalPanel()}

                        <div className="pt-3 border-t border-[var(--fc-ui-divider)] space-y-2">
                          <label className="block text-sm font-extrabold text-[var(--fc-study-text)]">
                            Nhận xét chung cho {exLabel}:
                          </label>
                          <AutoGrowFeedbackBox
                            minHeightPx={96}
                            value={generalNote}
                            onChange={(val) =>
                              onChangeItemNotesDraft((prev) => ({
                                ...prev,
                                [act.id]: val,
                              }))
                            }
                            placeholder={`Nhận xét tổng quan cho ${exLabel}...`}
                            onSubmitShortcut={() =>
                              void onSaveReview({
                                redoRequired: false,
                                manualEvaluations: effectiveManualEvals,
                              })
                            }
                          />
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={act.id}
                      id={`reading-activity-${act.id}`}
                      className="space-y-2.5 scroll-mt-4"
                    >
                      <ReadingActivityRenderer
                        activity={act}
                        mode="review"
                        value={submission.answers?.[act.id]}
                        showTeacherSamples
                        submissionStatus={submission.status}
                        submissionGradingStatus={submission.grading_status}
                        manualEvaluation={effectiveManualEvals[act.id]}
                        sectionPassage={
                          section.content_markdown?.trim()
                            ? stripMarkdownForEvidenceMatching(section.content_markdown)
                            : undefined
                        }
                        remediationState={(() => {
                          const raw =
                            submission.answers?.[
                              getMultiSelectRemediationAnswerKey(act.id)
                            ];
                          return isMultiSelectRemediationState(raw) ? raw : null;
                        })()}
                      />

                      {renderTeacherReferenceAndManualEvalPanel()}

                      {act.grading_mode !== 'auto' || generalNote.trim() ? (
                        <div className="bg-white rounded-2xl p-4 ring-1 ring-[var(--fc-ui-divider)] space-y-2">
                          <label className="block text-sm font-extrabold text-[var(--fc-study-text)]">
                            Nhận xét riêng cho {exLabel}:
                          </label>
                          <AutoGrowFeedbackBox
                            minHeightPx={96}
                            value={generalNote}
                            onChange={(val) =>
                              onChangeItemNotesDraft((prev) => ({
                                ...prev,
                                [act.id]: val,
                              }))
                            }
                            placeholder={`Ghi nhận xét cho ${exLabel}...`}
                            onSubmitShortcut={() =>
                              void onSaveReview({
                                redoRequired: false,
                                manualEvaluations: effectiveManualEvals,
                              })
                            }
                          />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </HighlightVocabContainer>

              {/* Overall Section Feedback */}
              <div className="bg-white rounded-3xl p-5 sm:p-6 ring-1 ring-[var(--fc-ui-divider)] shadow-[0_6px_20px_-10px_var(--fc-shadow)] space-y-3">
                <label className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-[var(--fc-study-text)]">
                  <MessageSquareQuote
                    className="w-4 h-4 text-[var(--fc-ui-primary)]"
                    aria-hidden="true"
                  />
                  <span>Nhận xét tổng kết gửi học sinh cho mục &ldquo;{section.title}&rdquo;</span>
                </label>
                <AutoGrowFeedbackBox
                  minHeightPx={108}
                  value={feedbackDraft}
                  onChange={onChangeFeedbackDraft}
                  placeholder="Nhập nhận xét tổng kết khích lệ hoặc định hướng cải thiện cho học sinh..."
                  onSubmitShortcut={() =>
                    void onSaveReview({
                      redoRequired: false,
                      manualEvaluations: effectiveManualEvals,
                    })
                  }
                />
              </div>
            </>
          )}
        </div>

        {/* Pending Ungraded Parts Guard Banner */}
        {pendingSaveGuardOpen && liveAudit && liveAudit.ungradedOpenCount > 0 ? (
          <div className="bg-[var(--fc-study-pending-bg)] border-t border-[var(--fc-study-pending)]/30 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="text-xs text-[var(--fc-study-pending)] space-y-0.5 min-w-0">
              <div className="font-extrabold">
                ⚠️ Phần {liveAudit.ungradedPartTitles.join(', ')} chưa có nhận xét — Thầy/cô muốn xử lý thế nào?
              </div>
              <div className="text-[var(--fc-study-pending)]">
                Chọn Cuộn tới chấm nốt, Lưu tạm (vẫn giữ thông báo chưa chấm), hoặc Xác nhận Đã chấm toàn bộ.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingSaveGuardOpen(false);
                  if (liveAudit.ungradedActivityIds[0]) {
                    scrollToActivity(liveAudit.ungradedActivityIds[0]);
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[var(--fc-study-pending)] text-xs font-bold"
              >
                ↓ Cuộn tới chấm nốt
              </button>
              <button
                type="button"
                disabled={savingReview}
                onClick={() => {
                  setPendingSaveGuardOpen(false);
                  void onSaveReview({
                    redoRequired: false,
                    keepPendingPartial: true,
                    manualEvaluations: effectiveManualEvals,
                  });
                }}
                className="px-3 py-1.5 rounded-xl bg-[var(--fc-study-pending)] hover:opacity-90 text-white text-xs font-bold"
              >
                Lưu tạm (giữ nhắc)
              </button>
              <button
                type="button"
                disabled={savingReview}
                onClick={() => {
                  setPendingSaveGuardOpen(false);
                  void onSaveReview({
                    redoRequired: false,
                    markAllRemainingGraded: true,
                    manualEvaluations: effectiveManualEvals,
                  });
                }}
                className="px-3 py-1.5 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs font-extrabold"
              >
                ✓ Xác nhận Đã chấm toàn bộ
              </button>
            </div>
          </div>
        ) : null}

        {/* Modal Footer (3 Clear Actions) */}
        {submission ? (
          <div className={`bg-white border-t border-[var(--fc-ui-divider)] px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 ${embedded ? 'lg:px-8' : ''}`}>
            {embeddedSaveStatus ? (
              <div className="flex w-full min-w-0 items-start justify-between gap-2 border-b border-[var(--fc-ui-divider)] pb-1.5">
                <p role="status" aria-atomic="true" data-testid="reading-grade-save-status"
                  data-state={embeddedSaveStatus.tone}
                  className={`flex min-w-0 items-start gap-1.5 text-xs leading-snug [overflow-wrap:anywhere] ${
                    embeddedSaveStatus.tone === 'caution' ? 'text-[var(--fc-study-pending)]'
                      : embeddedSaveStatus.tone === 'confirmed' ? 'text-[var(--fc-study-success)]' : 'text-[var(--fc-ui-muted)]'
                  }`}>
                  {embeddedSaveStatus.tone === 'pending'
                    ? <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
                    : embeddedSaveStatus.tone === 'confirmed' || embeddedSaveStatus.tone === 'local'
                      ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      : <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  <span>{embeddedSaveStatus.text}</span>
                </p>
                {onDiscardEmbeddedDraft ? (
                  <button type="button" disabled={savingReview} onClick={onDiscardEmbeddedDraft}
                    className="fc-link -my-2 px-1 text-xs">
                    Hủy nháp
                  </button>
                ) : null}
              </div>
            ) : null}
            {embedded ? (
              <details className="relative min-w-0">
                <summary className="fc-button flex min-w-0 cursor-pointer list-none items-center gap-2 px-2.5 text-xs">
                  <MoreHorizontal aria-hidden="true" className="h-4 w-4" /> <span className="hidden sm:inline">Tùy chọn phản hồi</span><span className="sm:hidden">Tùy chọn</span>
                </summary>
                <div className="fc-popover absolute bottom-full left-0 z-20 mb-2 w-64 max-w-[calc(100vw-1.5rem)] space-y-1 p-2">
                  <button type="button" className="fc-button w-full px-2 text-left text-xs" onClick={handleCopyStructuredZalo}>Copy phiếu nhận xét gửi Zalo</button>
                  <button type="button" className="fc-button w-full px-2 text-left text-xs" disabled={savingReview}
                    onClick={() => void onSaveReview({ redoRequired: true, copyZalo: true, advance: Boolean(allowSaveNext), manualEvaluations: effectiveManualEvals })}>
                    {allowSaveNext ? 'Yêu cầu sửa lại + Copy Zalo → Bài tiếp' : 'Yêu cầu sửa lại + Copy Zalo'}
                  </button>
                  <button type="button" className="fc-button w-full px-2 text-left text-xs" disabled={savingReview}
                    onClick={() => void onSaveReview({ redoRequired: true, manualEvaluations: effectiveManualEvals })}>Yêu cầu HS sửa lại câu sai</button>
                  {allowSaveNext ? <button type="button" className="fc-button w-full px-2 text-left text-xs sm:hidden"
                    disabled={savingReview} onClick={handleTriggerCompleteSave}>Hoàn tất chấm &amp; Gửi phản hồi</button> : null}
                </div>
              </details>
            ) : (
            <button
              type="button"
              onClick={handleCopyStructuredZalo}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--fc-ui-workspace)] hover:bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] text-xs sm:text-sm font-bold text-[var(--fc-study-text)] transition-colors"
            >
              <Copy className="w-4 h-4 text-[var(--fc-ui-primary)]" aria-hidden="true" />
              <span>Copy phiếu nhận xét gửi Zalo</span>
            </button>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {!embedded ? <button
                type="button"
                disabled={savingReview}
                onClick={() =>
                  void onSaveReview({
                    redoRequired: true,
                    manualEvaluations: effectiveManualEvals,
                  })
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--fc-study-pending)] hover:brightness-110 text-xs sm:text-sm font-bold text-white shadow-xs disabled:opacity-50 transition-all"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Yêu cầu HS sửa lại câu sai</span>
              </button> : null}

              {allowSaveNext && (
                <button type="button" disabled={savingReview || !liveAudit || liveAudit.ungradedOpenCount > 0}
                  data-variant={embedded ? 'accent' : undefined}
                  className={embedded ? 'fc-button px-3 text-sm' : 'rounded-xl bg-[var(--fc-study-primary)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50'}
                  onClick={() => void onSaveReview({ advance: true, manualEvaluations: effectiveManualEvals })}>
                  Lưu & chấm bài đọc tiếp theo
                </button>
              )}
              <button
                type="button"
                disabled={savingReview}
                onClick={handleTriggerCompleteSave}
                data-variant={embedded ? (allowSaveNext ? undefined : 'accent') : undefined}
                className={embedded ? `fc-button ${allowSaveNext ? 'hidden sm:inline-flex' : 'inline-flex'} items-center gap-2 px-3 text-xs sm:text-sm` : 'inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--fc-study-success)] hover:brightness-110 text-xs sm:text-sm font-extrabold text-white shadow-sm disabled:opacity-50 transition-all'}
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>
                  {savingReview
                    ? 'Đang lưu...'
                    : 'Hoàn tất chấm & Gửi phản hồi'}
                </span>
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
