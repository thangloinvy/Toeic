import {
  QuickParaphraseExtractorDrawer,
  type ParaphraseEvidence,
} from '../../paraphrase/QuickParaphraseExtractorDrawer';
import { MascotLoadingWait } from '../../mascots/MascotLoadingWait';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Gauge,
  GitCompareArrows,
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
import { computeWordLevelDiff } from '../../../utils/writingDiffEngine';
import { AutoGrowFeedbackBox } from '../../reading/AutoGrowFeedbackBox';
import { ReadingActivityRenderer } from '../../reading/ReadingActivityRenderer';
import { WordDiffComparison } from '../../reading/WordDiffComparison';
import {
  HighlightVocabContainer,
  type ReadingAnswerSelectionAction,
} from '../../vocab/HighlightVocabContainer';
import type { QuickAddVocabDraft } from '../../vocab/QuickAddVocabModal';
import { FeedbackReceiptBadge } from '../FeedbackReceiptBadge';
import {
  applyInlinePhraseCorrection,
  getQuestionStatusMeta,
  validateAllManualScores,
} from './readingInlineCorrection';
import { resolveReadingGradingStatus } from './readingGradingStatus';
import '../inbox/teacherInbox.css';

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
  isDirtyDraft?: boolean;
  isLocalDraftSaved?: boolean;
  saveErrorMessage?: string | null;
  advanceBanner?: {
    text: string;
    previousStudentName: string;
    onReopenPrevious: () => void;
  } | null;
  failedNotificationBanner?: {
    studentName: string;
    message: string;
    retrying?: boolean;
    onRetry: () => void;
    onDismiss: () => void;
  } | null;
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

function getFirstQuestionCompositeKey(act: ReadingActivityRecord | undefined): string | null {
  if (!act) return null;
  if (act.activity_type === 'short_answer') {
    const firstQ = (act.payload as ShortAnswerPayload).questions?.[0];
    return firstQ ? `${act.id}__${firstQ.id}` : null;
  }
  if (act.activity_type === 'writing_project') {
    return `${act.id}__project`;
  }
  return null;
}

const InlinePaperDiff: React.FC<{ originalText: string; correctedText: string }> = ({
  originalText,
  correctedText,
}) => {
  const diffTokens = useMemo(
    () => computeWordLevelDiff(originalText ?? '', correctedText ?? ''),
    [originalText, correctedText]
  );

  return (
    <span className="whitespace-pre-wrap break-words">
      {diffTokens.map((tok, idx) => {
        if (tok.type === 'delete') {
          return (
            <del
              key={`d-${idx}`}
              className="rounded bg-[var(--fc-study-error-bg)] px-0.5 text-[var(--fc-study-error)] line-through decoration-[var(--fc-study-error)]/80 decoration-2 font-medium"
            >
              {tok.value}
            </del>
          );
        }
        if (tok.type === 'insert') {
          return (
            <ins
              key={`i-${idx}`}
              className="rounded bg-[var(--fc-study-success-bg)] px-0.5 text-[var(--fc-study-success-ink)] font-semibold no-underline"
            >
              {tok.value}
            </ins>
          );
        }
        return <React.Fragment key={`e-${idx}`}>{tok.value}</React.Fragment>;
      })}
    </span>
  );
};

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
  isDirtyDraft,
  isLocalDraftSaved,
  saveErrorMessage = null,
  advanceBanner = null,
  failedNotificationBanner = null,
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
  const [activeQuestionKey, setActiveQuestionKey] = useState<string | null>(null);
  const [openCorrectionKeys, setOpenCorrectionKeys] = useState<Record<string, boolean>>({});
  const [openCommentKeys, setOpenCommentKeys] = useState<Record<string, boolean>>({});
  const [openGeneralNoteKeys, setOpenGeneralNoteKeys] = useState<Record<string, boolean>>({});
  const [openMoreMenuKey, setOpenMoreMenuKey] = useState<string | null>(null);
  const [bonusScoreByActivity, setBonusScoreByActivity] = useState<Record<string, boolean>>({});
  const [skipGuardOpen, setSkipGuardOpen] = useState(false);
  const [pendingFocusTarget, setPendingFocusTarget] = useState<{
    kind: 'comment' | 'correction';
    compositeKey: string;
  } | null>(null);
  const [footerHeight, setFooterHeight] = useState(96);
  const [paraphraseEvidence, setParaphraseEvidence] = useState<ParaphraseEvidence | null>(null);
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
  const lastInitializedSubIdRef = useRef<string | null>(null);
  const overflowRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLDivElement | null>(null);
  const guardPrimaryBtnRef = useRef<HTMLButtonElement | null>(null);
  const guardOriginRef = useRef<HTMLElement | null>(null);
  const completeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setInternalManualEvals({ ...(submission?.manual_evaluations ?? {}) });
    setAiDraftMeta(null);
    setOpenMoreMenuKey(null);
    setParaphraseEvidence(null);
    setSkipGuardOpen(false);
    setPendingSaveGuardOpen(false);
    setPendingFocusTarget(null);
    setBonusScoreByActivity({});
  }, [submission?.id, submission?.manual_evaluations]);

  // Measure real bottom bar height so scrollBody always reserves enough clearance
  useLayoutEffect(() => {
    const node = footerRef.current;
    if (!node) return;
    const measure = () => setFooterHeight(Math.max(72, Math.ceil(node.getBoundingClientRect().height)));
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [open, submission?.id, pendingSaveGuardOpen, skipGuardOpen, embeddedSaveStatus]);

  // When opening a margin comment or inline correction editor, scroll fully above footer & focus textarea
  useEffect(() => {
    if (!pendingFocusTarget) return;
    const { kind, compositeKey } = pendingFocusTarget;
    let cancelled = false;
    const raf1 = window.requestAnimationFrame(() => {
      if (cancelled) return;
      const attr =
        kind === 'comment' ? 'data-reading-comment-input' : 'data-reading-correction-input';
      const input = scrollBodyRef.current?.querySelector<HTMLTextAreaElement>(
        `[${attr}="${compositeKey}"]`
      );
      const container = scrollBodyRef.current?.querySelector<HTMLElement>(
        `[data-reading-question="${compositeKey}"]`
      );
      const scroller = scrollBodyRef.current;
      if (input && scroller) {
        const scrollerRect = scroller.getBoundingClientRect();
        const inputRect = input.getBoundingClientRect();
        const questionRect = container?.getBoundingClientRect() ?? inputRect;
        const safeBottom = scrollerRect.bottom - 24;
        const safeTop = scrollerRect.top + 16;
        if (inputRect.bottom > safeBottom) {
          scroller.scrollTop += inputRect.bottom - safeBottom + 16;
        } else if (questionRect.top < safeTop) {
          scroller.scrollTop -= safeTop - questionRect.top + 12;
        }
        input.focus({ preventScroll: true });
        const len = input.value.length;
        try {
          input.setSelectionRange(len, len);
        } catch {
          // ignore if selection unsupported
        }
      }
      setPendingFocusTarget(null);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf1);
    };
  }, [pendingFocusTarget]);

  // Auto-focus "Chấm phần còn thiếu" whenever incomplete-save guard opens
  useEffect(() => {
    if (!pendingSaveGuardOpen) return;
    const raf = window.requestAnimationFrame(() => {
      guardPrimaryBtnRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [pendingSaveGuardOpen]);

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
    setOpenGeneralNoteKeys({});
    setOpenMoreMenuKey(null);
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
    if (!overflowMenuOpen && !openMoreMenuKey) return;
    const onDown = (e: MouseEvent) => {
      if (overflowMenuOpen && !overflowRef.current?.contains(e.target as Node)) {
        setOverflowMenuOpen(false);
      }
      if (openMoreMenuKey && !moreMenuRef.current?.contains(e.target as Node)) {
        setOpenMoreMenuKey(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [overflowMenuOpen, openMoreMenuKey]);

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
        el.scrollIntoView({
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
          block: 'start',
        });
      }
    });
  };

  // Auto-scroll and auto-select the first ungraded open-ended question when opening a submission
  useEffect(() => {
    if (!open || !submission) {
      lastInitializedSubIdRef.current = null;
      return;
    }
    const initKey = `${submission.id}__${initialFocusActivityId ?? ''}`;
    if (lastInitializedSubIdRef.current === initKey) return;
    lastInitializedSubIdRef.current = initKey;

    const targetActId =
      initialFocusActivityId ??
      liveAudit?.ungradedActivityIds[0] ??
      orderedActivities.find(
        (a) => a.activity_type === 'short_answer' || a.activity_type === 'writing_project'
      )?.id ??
      null;

    if (targetActId) {
      const act = orderedActivities.find((a) => a.id === targetActId);
      const firstQKey = getFirstQuestionCompositeKey(act);
      setActiveQuestionKey(firstQKey);
      if (initialFocusActivityId || liveAudit?.ungradedActivityIds[0]) {
        const timer = window.setTimeout(() => {
          scrollToActivity(targetActId);
        }, 90);
        return () => window.clearTimeout(timer);
      }
    } else {
      setActiveQuestionKey(null);
    }
  }, [open, submission, initialFocusActivityId, orderedActivities, liveAudit]);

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

  const scoreValidations = useMemo(
    () => validateAllManualScores(effectiveManualEvals, bonusScoreByActivity),
    [effectiveManualEvals, bonusScoreByActivity]
  );

  const firstInvalidScoreActId = useMemo(
    () =>
      Object.entries(scoreValidations).find(([, res]) => !res.valid)?.[0] ?? null,
    [scoreValidations]
  );

  const focusInvalidScore = (actId: string) => {
    scrollToActivity(actId);
    window.setTimeout(() => {
      document.getElementById(`reading-score-${actId}`)?.focus();
    }, 100);
  };

  const handleTriggerCompleteSave = () => {
    if (firstInvalidScoreActId) {
      const errMsg = scoreValidations[firstInvalidScoreActId]?.error;
      if (errMsg) onNotify(errMsg, 'error');
      focusInvalidScore(firstInvalidScoreActId);
      return;
    }
    if (liveAudit && liveAudit.ungradedOpenCount > 0) {
      guardOriginRef.current =
        (document.activeElement as HTMLElement | null) ?? completeBtnRef.current;
      setSkipGuardOpen(false);
      setPendingSaveGuardOpen(true);
      return;
    }
    void onSaveReview({
      redoRequired: false,
      manualEvaluations: effectiveManualEvals,
    });
  };

  const closeIncompleteGuard = () => {
    setPendingSaveGuardOpen(false);
    setSkipGuardOpen(false);
    const restore = guardOriginRef.current ?? completeBtnRef.current;
    window.requestAnimationFrame(() => restore?.focus({ preventScroll: true }));
  };

  // Global Cmd+Enter / Ctrl+Enter quick submit & Escape menu/guard close inside modal
  const effectiveShortcutsPaused = shortcutsPaused || Boolean(paraphraseEvidence);
  useEffect(() => {
    if (!open || !submission || effectiveShortcutsPaused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        if (!savingReview) {
          handleTriggerCompleteSave();
        }
      } else if (e.key === 'Escape' && pendingSaveGuardOpen) {
        e.preventDefault();
        e.stopPropagation();
        closeIncompleteGuard();
      } else if (e.key === 'Escape' && (overflowMenuOpen || openMoreMenuKey)) {
        e.preventDefault();
        e.stopPropagation();
        const restoreBtn = moreMenuRef.current?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
        setOverflowMenuOpen(false);
        setOpenMoreMenuKey(null);
        restoreBtn?.focus({ preventScroll: true });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, submission, savingReview, overflowMenuOpen, openMoreMenuKey, pendingSaveGuardOpen, liveAudit, effectiveShortcutsPaused, firstInvalidScoreActId]);

  if (!open) return null;

  const isRedoPending = isSubmissionRedoPendingForStudent(submission);
  const isResubmitted = isSubmissionRedoResubmitted(submission);
  const currentMetaRedo = Boolean(getReadingWorkflowMeta(itemNotesDraft)?.redo_required);

  const effectiveIsDirty =
    typeof isDirtyDraft === 'boolean'
      ? isDirtyDraft
      : Boolean(
          submission &&
            (feedbackDraft !== (submission.teacher_feedback ?? '') ||
              JSON.stringify(itemNotesDraft) !==
                JSON.stringify(submission.teacher_item_notes ?? {}) ||
              JSON.stringify(effectiveManualEvals) !==
                JSON.stringify(submission.manual_evaluations ?? {}))
        );
  const effectiveIsLocalSaved =
    typeof isLocalDraftSaved === 'boolean'
      ? isLocalDraftSaved
      : autoSaveStatus === 'saved' || autoSaveStatus === 'restored';
  const effectiveErrorMessage =
    saveErrorMessage ??
    (embeddedSaveStatus?.tone === 'caution' && !effectiveIsDirty
      ? embeddedSaveStatus.text
      : null);

  const lifecycleStatus = resolveReadingGradingStatus({
    submission,
    ungradedOpenCount: liveAudit?.ungradedOpenCount ?? 0,
    gradedOpenCount: liveAudit?.gradedOpenCount ?? 0,
    isDirtyDraft: effectiveIsDirty,
    isLocalDraftSaved: effectiveIsLocalSaved,
    isRedoPending,
    isResubmitted,
    savingReview,
    saveErrorMessage: effectiveErrorMessage,
  });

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

  const getOriginalAnswerText = (activityId: string, itemKey: string): string => {
    if (!submission) return '';
    const act = orderedActivities.find((a) => a.id === activityId);
    if (!act) return '';
    if (act.activity_type === 'short_answer') {
      const saAns = (submission.answers?.[act.id] ?? {}) as ShortAnswerStudentResponse;
      return saAns.responses?.[itemKey] ?? '';
    }
    if (act.activity_type === 'writing_project') {
      const wpAns = (submission.answers?.[act.id] ?? { text: '' }) as WritingProjectStudentResponse;
      return wpAns.text ?? '';
    }
    return '';
  };

  const handleReadingAnswerSelection = (action: ReadingAnswerSelectionAction) => {
    const compositeKey = `${action.activityId}__${action.itemKey}`;
    setActiveQuestionKey(compositeKey);
    const originalText = getOriginalAnswerText(action.activityId, action.itemKey);

    if (action.mode === 'replace') {
      const existing = getQuestionFeedback(itemNotesDraft, action.activityId, action.itemKey);
      const nextCorrected = applyInlinePhraseCorrection({
        originalText,
        currentCorrected: existing?.corrected_sentence ?? '',
        selectedText: action.selectedText,
        replacement: action.replacement ?? '',
        startOffset: action.startOffset,
        endOffset: action.endOffset,
      });
      onChangeItemNotesDraft((prev) =>
        setQuestionFeedback(prev, action.activityId, action.itemKey, {
          corrected_sentence: nextCorrected,
          original_snapshot: originalText,
        })
      );
      setOpenCorrectionKeys((prev) => ({ ...prev, [compositeKey]: false }));
      onNotify('Đã sửa trực tiếp trên bài làm của học sinh.', 'success');
      return;
    }

    if (action.mode === 'open_editor') {
      const existing = getQuestionFeedback(itemNotesDraft, action.activityId, action.itemKey);
      if (!existing?.corrected_sentence?.trim() && originalText.trim()) {
        onChangeItemNotesDraft((prev) =>
          setQuestionFeedback(prev, action.activityId, action.itemKey, {
            corrected_sentence: originalText,
            original_snapshot: originalText,
          })
        );
      }
      setOpenCorrectionKeys((prev) => ({ ...prev, [compositeKey]: true }));
      setPendingFocusTarget({ kind: 'correction', compositeKey });
      return;
    }

    if (action.mode === 'comment') {
      setOpenCommentKeys((prev) => ({ ...prev, [compositeKey]: true }));
      setPendingFocusTarget({ kind: 'comment', compositeKey });
    }
  };

  const toggleDirectCorrect = (
    activityId: string,
    itemKey: string,
    originalAnswer: string
  ) => {
    const compositeKey = `${activityId}__${itemKey}`;
    const existing = getQuestionFeedback(itemNotesDraft, activityId, itemKey);
    const nextOpen = !openCorrectionKeys[compositeKey];
    setOpenCorrectionKeys((prev) => ({ ...prev, [compositeKey]: nextOpen }));

    if (nextOpen) {
      if (!existing?.corrected_sentence?.trim() && originalAnswer.trim()) {
        onChangeItemNotesDraft((prev) =>
          setQuestionFeedback(prev, activityId, itemKey, {
            corrected_sentence: originalAnswer,
            original_snapshot: originalAnswer,
          })
        );
      }
      setPendingFocusTarget({ kind: 'correction', compositeKey });
    }
  };

  const toggleCommentBox = (activityId: string, itemKey: string) => {
    const compositeKey = `${activityId}__${itemKey}`;
    const nextOpen = !openCommentKeys[compositeKey];
    setOpenCommentKeys((prev) => ({ ...prev, [compositeKey]: nextOpen }));
    if (nextOpen) {
      setPendingFocusTarget({ kind: 'comment', compositeKey });
    }
  };

  const closeInlineEditorAndRestoreFocus = (
    kind: 'comment' | 'correction',
    compositeKey: string
  ) => {
    if (kind === 'comment') {
      setOpenCommentKeys((prev) => ({ ...prev, [compositeKey]: false }));
    } else {
      setOpenCorrectionKeys((prev) => ({ ...prev, [compositeKey]: false }));
    }
    window.requestAnimationFrame(() => {
      const btn = scrollBodyRef.current?.querySelector<HTMLButtonElement>(
        `[data-reading-question="${compositeKey}"] [data-reading-toolbar-btn="${kind}"]`
      );
      btn?.focus({ preventScroll: true });
    });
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

  const handleToolbarKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    const buttons = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button, :scope > div > button')
    ).filter((b) => !b.disabled);
    const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (idx === -1) return;
    e.preventDefault();
    if (e.key === 'Home') buttons[0]?.focus();
    else if (e.key === 'End') buttons.at(-1)?.focus();
    else if (e.key === 'ArrowRight') buttons[(idx + 1) % buttons.length]?.focus();
    else if (e.key === 'ArrowLeft') buttons[(idx - 1 + buttons.length) % buttons.length]?.focus();
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpenMoreMenuKey(null);
      return;
    }
    const items = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]')
    );
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(idx + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items.at(-1)?.focus();
    }
  };

  const renderPaperQuestionRow = (params: {
    activityId: string;
    itemKey: string;
    itemIdx: number;
    labelText?: string;
    originalText: string;
    studentRewriteText?: string;
    questionPrompt?: string;
    sampleAnswer?: string;
  }) => {
    const {
      activityId,
      itemKey,
      itemIdx,
      labelText,
      originalText,
      studentRewriteText,
      questionPrompt,
      sampleAnswer,
    } = params;
    const compositeKey = `${activityId}__${itemKey}`;
    const isSelected = activeQuestionKey === compositeKey;
    const qFb = getQuestionFeedback(itemNotesDraft, activityId, itemKey, itemIdx);
    const statusMeta = getQuestionStatusMeta(qFb);
    const correctionOpen = Boolean(openCorrectionKeys[compositeKey]);
    const commentOpen = Boolean(openCommentKeys[compositeKey]);
    const moreOpen = openMoreMenuKey === compositeKey;
    const correctedVal = qFb?.corrected_sentence ?? '';
    const commentVal = qFb?.comment ?? '';
    const chips = qFb?.error_chips ?? [];
    const itemRedoFlag = Boolean(qFb?.redo_required);
    const hasMarginNote = Boolean(commentVal.trim() || chips.length > 0 || itemRedoFlag);
    const hasCorrectionDiff = Boolean(correctedVal.trim() && correctedVal !== originalText);

    return (
      <div
        key={compositeKey}
        data-reading-question={compositeKey}
        data-selected={isSelected ? 'true' : 'false'}
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.closest('button, input, textarea, [role="menu"]')) return;
          setActiveQuestionKey(compositeKey);
        }}
        onFocusCapture={() => {
          if (!isSelected) setActiveQuestionKey(compositeKey);
        }}
        className={`fc-paper-question grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_264px] gap-3 lg:gap-6 py-4 px-3 -mx-3 sm:px-4 sm:-mx-4 border-t border-[var(--fc-ui-divider)]/75 first:border-t-0 cursor-text`}
      >
        {/* Left column: Seamless Question + Answer on paper + single contextual toolbar */}
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
              {labelText ?? `Câu ${itemIdx + 1}`}
            </span>
            {statusMeta.graded ? (
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                  statusMeta.tone === 'caution'
                    ? 'text-[var(--fc-study-pending)]'
                    : 'text-[var(--fc-study-success-ink)]'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{statusMeta.label}</span>
              </span>
            ) : null}
          </div>

          {questionPrompt ? (
            <p className="text-sm font-medium text-[var(--fc-ui-muted)] leading-snug">
              {questionPrompt}
            </p>
          ) : null}

          <div
            data-reading-answer="true"
            data-activity-id={activityId}
            data-item-key={itemKey}
            className="text-[16.5px] leading-[1.7] text-[var(--fc-study-text)] break-words"
          >
            {originalText.trim() ? (
              hasCorrectionDiff && !correctionOpen ? (
                <InlinePaperDiff originalText={originalText} correctedText={correctedVal} />
              ) : (
                <span className="whitespace-pre-wrap">{originalText}</span>
              )
            ) : (
              <span className="text-sm italic text-[var(--fc-ui-muted)]">
                Học sinh bỏ trống câu này.
              </span>
            )}
          </div>

          {sampleAnswer ? (
            <p className="text-xs text-[var(--fc-study-success-ink)] leading-relaxed">
              <span className="font-semibold">Gợi ý đáp án:</span> {sampleAnswer}
            </p>
          ) : null}

          {studentRewriteText?.trim() ? (
            <div className="border-l-2 border-[var(--fc-study-primary)] pl-3 py-0.5 space-y-0.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fc-study-primary)]">
                Bản viết lại của HS
              </p>
              <p className="text-[15px] leading-relaxed text-[var(--fc-study-text)] whitespace-pre-wrap">
                {studentRewriteText}
              </p>
            </div>
          ) : null}

          {/* Contextual single toolbar — ONLY rendered for the currently selected question */}
          {isSelected ? (
            <div
              role="toolbar"
              aria-label={`Công cụ chấm ${labelText ?? `câu ${itemIdx + 1}`}`}
              data-testid="reading-question-toolbar"
              onKeyDown={handleToolbarKeyDown}
              className="fc-reading-toolbar flex flex-wrap items-center gap-1.5 pt-1"
            >
              <button
                type="button"
                aria-pressed={correctionOpen}
                data-reading-toolbar-btn="correction"
                onClick={() => toggleDirectCorrect(activityId, itemKey, originalText)}
                className="inline-flex min-h-[var(--fc-tap-min)] items-center gap-1.5 rounded-[var(--fc-radius-button)] border border-[var(--fc-study-control)] bg-white px-3.5 text-xs font-bold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] transition-colors"
              >
                <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sửa</span>
              </button>

              <button
                type="button"
                aria-pressed={commentOpen}
                data-reading-toolbar-btn="comment"
                onClick={() => toggleCommentBox(activityId, itemKey)}
                className="inline-flex min-h-[var(--fc-tap-min)] items-center gap-1.5 rounded-[var(--fc-radius-button)] border border-[var(--fc-study-control)] bg-white px-3.5 text-xs font-bold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] transition-colors"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Nhận xét{chips.length > 0 ? ` (${chips.length})` : ''}</span>
              </button>

              <div className="relative" ref={moreOpen ? moreMenuRef : undefined}>
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={moreOpen}
                  onClick={() => setOpenMoreMenuKey(moreOpen ? null : compositeKey)}
                  className="inline-flex min-h-[var(--fc-tap-min)] items-center gap-1 rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-bold text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)] hover:text-[var(--fc-ui-text)] transition-colors"
                >
                  <span>Thêm</span>
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                {moreOpen ? (
                  <div
                    role="menu"
                    aria-label="Công cụ bổ sung"
                    onKeyDown={handleMenuKeyDown}
                    className="fc-popover absolute left-0 top-full z-30 mt-1 w-56 p-1.5 space-y-0.5"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenMoreMenuKey(null);
                        onRequestQuickVocab({
                          word: '',
                          example_sentence: (correctedVal.trim() || originalText).trim(),
                          source_label: `${bookTitle} • ${section.title}`,
                        });
                      }}
                      className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                    >
                      <Plus className="w-4 h-4 text-[var(--fc-study-success)] shrink-0" aria-hidden="true" />
                      <span>Đẩy vào Từ vựng SRS</span>
                    </button>

                    {originalText.trim() ? (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMoreMenuKey(null);
                          setParaphraseEvidence({
                            sourceModule: 'extensive_reading',
                            source: originalText,
                            target: correctedVal || sampleAnswer || '',
                            examRef: bookTitle,
                            privateTerms: [student.name],
                          });
                        }}
                        className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                      >
                        <GitCompareArrows className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" aria-hidden="true" />
                        <span>Trích Paraphrase</span>
                      </button>
                    ) : null}

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={itemRedoFlag}
                      onClick={() => {
                        setOpenMoreMenuKey(null);
                        onChangeItemNotesDraft((prev) =>
                          setQuestionFeedback(prev, activityId, itemKey, {
                            redo_required: !itemRedoFlag,
                          })
                        );
                      }}
                      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                    >
                      <span className="flex items-center gap-2">
                        <RotateCcw className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0" aria-hidden="true" />
                        <span>Đánh dấu bắt sửa</span>
                      </span>
                      {itemRedoFlag ? (
                        <Check className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0" aria-hidden="true" />
                      ) : null}
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Full-sentence inline correction editor */}
          {correctionOpen ? (
            <div className="border-l-2 border-[var(--fc-study-primary)] pl-3.5 mt-2 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--fc-study-primary)]">
                  Bản sửa trực tiếp
                </span>
                <div className="flex items-center gap-2">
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
                      className="text-xs font-semibold text-[var(--fc-study-primary)] hover:underline"
                    >
                      Chép nguyên văn HS
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => closeInlineEditorAndRestoreFocus('correction', compositeKey)}
                    className="inline-flex min-h-9 items-center rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-bold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                  >
                    Xong
                  </button>
                </div>
              </div>

              <AutoGrowFeedbackBox
                minHeightPx={76}
                value={correctedVal}
                ariaLabel={`Bản sửa trực tiếp ${labelText ?? `câu ${itemIdx + 1}`}`}
                dataAttrs={{ 'data-reading-correction-input': compositeKey }}
                onChange={(nextVal) =>
                  onChangeItemNotesDraft((prev) =>
                    setQuestionFeedback(prev, activityId, itemKey, {
                      corrected_sentence: nextVal,
                      original_snapshot: originalText,
                    })
                  )
                }
                placeholder="Sửa lỗi ngữ pháp, từ vựng, viết hoa hoặc dấu câu tại đây..."
                onEscape={() => closeInlineEditorAndRestoreFocus('correction', compositeKey)}
                onSubmitShortcut={() => handleTriggerCompleteSave()}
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
        </div>

        {/* Right column: Margin Notes (clean right margin on desktop, stacks below on mobile) */}
        <aside
          aria-label={`Nhận xét bên lề ${labelText ?? `câu ${itemIdx + 1}`}`}
          className="min-w-0 lg:border-l lg:border-[var(--fc-ui-divider)]/80 lg:pl-4 space-y-2"
        >
          {commentOpen ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fc-study-pending)]">
                  Nhận xét bên lề
                </span>
                <button
                  type="button"
                  onClick={() => closeInlineEditorAndRestoreFocus('comment', compositeKey)}
                  className="text-xs font-bold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]"
                >
                  Xong
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {READING_ERROR_CHIPS.map((chip) => {
                  const active = chips.includes(chip.label);
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() =>
                        handleChipClick(activityId, itemKey, chip.label, chip.quickComment)
                      }
                      className={`px-2 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                        active
                          ? chip.tone === 'praise'
                            ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                            : 'bg-[var(--fc-study-text)] text-white border-[var(--fc-study-text)]'
                          : chip.tone === 'praise'
                            ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/30'
                            : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-primary)]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
              <AutoGrowFeedbackBox
                minHeightPx={76}
                value={commentVal}
                ariaLabel={`Nhận xét bên lề ${labelText ?? `câu ${itemIdx + 1}`}`}
                dataAttrs={{ 'data-reading-comment-input': compositeKey }}
                onChange={(nextVal) =>
                  onChangeItemNotesDraft((prev) =>
                    setQuestionFeedback(prev, activityId, itemKey, {
                      comment: nextVal,
                    })
                  )
                }
                placeholder="Ghi nhận xét ngắn bên lề... (⌘+Enter để lưu, Esc để thu gọn)"
                onEscape={() => closeInlineEditorAndRestoreFocus('comment', compositeKey)}
                onSubmitShortcut={() => handleTriggerCompleteSave()}
              />
            </div>
          ) : hasMarginNote ? (
            <button
              type="button"
              onClick={() => {
                setActiveQuestionKey(compositeKey);
                setOpenCommentKeys((prev) => ({ ...prev, [compositeKey]: true }));
                setPendingFocusTarget({ kind: 'comment', compositeKey });
              }}
              className="w-full text-left rounded-xl bg-[var(--fc-study-pending-bg)]/55 border border-[var(--fc-study-pending)]/20 px-3 py-2.5 space-y-1.5 hover:border-[var(--fc-study-pending)]/45 transition-colors"
            >
              {itemRedoFlag ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fc-study-pending-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-pending)]">
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Bắt sửa
                </span>
              ) : null}
              {chips.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {chips.map((chip) => (
                    <span
                      key={chip}
                      className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[var(--fc-study-text)] border border-[var(--fc-ui-divider)]"
                    >
                      {chip}
                    </span>
                  ))}
                </div>
              ) : null}
              {commentVal.trim() ? (
                <p className="text-xs leading-relaxed text-[var(--fc-study-text)] whitespace-pre-line break-words">
                  {commentVal}
                </p>
              ) : null}
            </button>
          ) : isSelected ? (
            <button
              type="button"
              onClick={() => {
                setOpenCommentKeys((prev) => ({ ...prev, [compositeKey]: true }));
                setPendingFocusTarget({ kind: 'comment', compositeKey });
              }}
              className="inline-flex min-h-[var(--fc-tap-min)] items-center gap-1.5 text-xs font-semibold text-[var(--fc-ui-muted)] hover:text-[var(--fc-study-primary)] transition-colors"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>+ Nhận xét bên lề</span>
            </button>
          ) : null}
        </aside>
      </div>
    );
  };

  return (
    <div className={embedded ? 'h-full min-h-0' : `fixed inset-0 z-50 bg-fc-rail/60 backdrop-blur-[2px] flex items-center justify-center ${fullscreen ? 'p-0' : 'p-2 sm:p-5'}`}>
      <div className={embedded
        ? 'flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--fc-ui-paper)]'
        : `bg-[var(--fc-ui-paper)] flex flex-col shadow-2xl border border-[var(--fc-study-control)] overflow-hidden transition-all ${fullscreen ? 'w-full h-full max-w-none rounded-none' : 'w-full max-w-6xl h-[94vh] rounded-3xl'}`}>
        {/* Compact Header — Student name FIRST, submission meta folded inline */}
        <div className={`bg-white border-b border-[var(--fc-ui-divider)] px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 ${embedded ? 'lg:px-8' : ''}`}>
          <div className="min-w-0 space-y-0.5 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-[var(--fc-study-text)] truncate">
                {student.name} · {bookTitle} · {section.title}
              </h2>
              {submission ? (
                <span
                  data-testid="reading-lifecycle-badge"
                  data-state={lifecycleStatus.state}
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${lifecycleStatus.badgeClass}`}
                >
                  {lifecycleStatus.label}
                </span>
              ) : null}
              {submission && effectiveIsDirty ? (
                <span
                  data-testid="reading-unsent-draft-label"
                  className="text-xs font-semibold text-[var(--fc-study-pending)]"
                >
                  {lifecycleStatus.detail}
                </span>
              ) : null}
            </div>

            {submission ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--fc-ui-muted)]">
                {lifecycleStatus.priorPublishedLabel ? (
                  <span data-testid="reading-prior-published" className="font-medium text-[var(--fc-ui-muted)]">
                    {lifecycleStatus.priorPublishedLabel}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  Đọc mở rộng
                </span>
                {submission.auto_total > 0 ? (
                  <span>
                    Trắc nghiệm:{' '}
                    <b className="text-[var(--fc-study-success-ink)] tabular-nums">
                      {submission.auto_score}/{submission.auto_total}
                    </b>
                  </span>
                ) : null}
                {submission.reading_wpm && submission.reading_wpm > 0 ? (
                  <span className="inline-flex items-center gap-1 tabular-nums font-semibold text-[var(--fc-study-text)]">
                    <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                    {submission.reading_wpm} WPM
                    {(submission.reading_duration_seconds ?? 0) > 0
                      ? ` · ${formatReadingDuration(submission.reading_duration_seconds ?? 0)}`
                      : ''}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {Math.max(1, Math.round(submission.time_spent_seconds / 60))} phút
                </span>
                {!embedded && autoSaveStatus === 'saved' ? (
                  <span className="font-semibold text-[var(--fc-study-success)]">
                    ✓ Đã tự lưu nháp
                  </span>
                ) : !embedded && autoSaveStatus === 'restored' ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--fc-study-pending)]">
                    <span>✓ Đã khôi phục nháp</span>
                    <button
                      type="button"
                      onClick={handleDiscardLocalDraft}
                      className="underline font-bold"
                    >
                      Hủy nháp
                    </button>
                  </span>
                ) : null}
                <span className="hidden xl:inline text-[var(--fc-study-primary)] font-medium">
                  · Bôi đen cụm từ trong bài trả lời để sửa lỗi trực tiếp
                </span>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {submission ? (
              <button
                type="button"
                disabled={aiGradingLoading || savingReview}
                onClick={() => void handleRunAiDraftGrade()}
                className="fc-button inline-flex min-h-[var(--fc-tap-min)] items-center gap-1.5 px-3 text-xs"
                title="Dùng AI tạo nhận xét & điểm gợi ý cho các câu tự luận (chưa lưu)"
              >
                {aiGradingLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{aiGradingLoading ? 'AI đang chấm...' : 'AI chấm nháp'}</span>
              </button>
            ) : null}

            <MascotLoadingWait pending={aiGradingLoading} label="Đang tạo bản chấm nháp. Điểm chưa được lưu." />

            {!embedded ? (
              <>
                <div className="inline-flex items-center rounded-xl border border-[var(--fc-study-control)] bg-[var(--fc-ui-workspace)] p-0.5">
                  <button
                    type="button"
                    disabled={!hasPrevInQueue}
                    onClick={onNavigatePrev}
                    className="inline-flex min-h-10 items-center gap-1 px-2.5 rounded-lg text-xs font-bold text-[var(--fc-ui-text)] hover:bg-white disabled:opacity-40 disabled:pointer-events-none transition-colors"
                    title="Quay lại bài/HS trước"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Trước</span>
                  </button>
                  <span className="w-px h-4 bg-[var(--fc-ui-divider)]" aria-hidden="true" />
                  <button
                    type="button"
                    disabled={!hasNextPendingInQueue}
                    onClick={onNavigateNextPending}
                    className="inline-flex min-h-10 items-center gap-1 px-2.5 rounded-lg text-xs font-bold text-[var(--fc-ui-primary)] hover:bg-white disabled:opacity-40 disabled:pointer-events-none transition-colors"
                    title="Chuyển nhanh tới bài chờ chấm tiếp theo"
                  >
                    <span>{pendingCountLabel ? `Tiếp (${pendingCountLabel})` : 'Tiếp'}</span>
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setFullscreen((v) => !v)}
                  className="w-11 h-11 inline-flex items-center justify-center rounded-xl border border-[var(--fc-study-control)] bg-white text-[var(--fc-ui-muted)] hover:text-[var(--fc-study-text)] hover:bg-[var(--fc-ui-workspace)] transition-colors"
                  title={fullscreen ? 'Thu gọn cửa sổ chấm' : 'Phóng toàn màn hình Studio'}
                  aria-label={fullscreen ? 'Thu gọn cửa sổ chấm' : 'Phóng toàn màn hình Studio'}
                >
                  {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>

                {submission ? (
                  <div className="relative" ref={overflowRef}>
                    <button
                      type="button"
                      onClick={() => setOverflowMenuOpen((v) => !v)}
                      className="w-11 h-11 inline-flex items-center justify-center rounded-xl border border-[var(--fc-study-control)] bg-white text-[var(--fc-ui-muted)] hover:text-[var(--fc-study-text)] hover:bg-[var(--fc-ui-workspace)] transition-colors"
                      title="Tùy chọn nâng cao"
                      aria-label="Tùy chọn nâng cao"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                    {overflowMenuOpen ? (
                      <div className="fc-popover absolute right-0 mt-1.5 w-60 p-1.5 z-20">
                        <button
                          type="button"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            onRequestReset();
                          }}
                          className="w-full flex min-h-11 items-center gap-2 px-3 rounded-xl text-xs font-bold text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)] transition-colors text-left"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          <span>Reset dữ liệu mục này (xóa bài nộp)</span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              className="fc-button inline-flex min-h-[var(--fc-tap-min)] min-w-11 items-center justify-center"
              title="Đóng bàn chấm"
              aria-label="Đóng bàn chấm"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Paper Sheet Body (dynamic bottom clearance matching real footer height) */}
        <div
          ref={scrollBodyRef}
          style={{
            paddingBottom: Math.max(footerHeight + 32, 120),
            scrollPaddingBottom: footerHeight + 24,
          }}
          className={`flex-1 min-h-0 overflow-y-auto px-2 py-3 sm:px-6 sm:py-5 space-y-3 clean-scroll ${embedded ? 'lg:px-8' : ''}`}
        >
          {advanceBanner ? (
            <div
              role="status"
              data-testid="reading-advance-banner"
              className="max-w-[1040px] mx-auto rounded-xl border border-[var(--fc-study-success)]/30 bg-[var(--fc-study-success-bg)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fc-study-success-ink)]"
            >
              <span className="font-semibold">{advanceBanner.text}</span>
              <button
                type="button"
                onClick={advanceBanner.onReopenPrevious}
                className="inline-flex min-h-9 items-center rounded-lg border border-[var(--fc-study-success)]/35 bg-white px-3 text-xs font-bold text-[var(--fc-study-success-ink)] hover:bg-[var(--fc-ui-workspace)]"
              >
                Mở lại bài của {advanceBanner.previousStudentName}
              </button>
            </div>
          ) : null}

          {failedNotificationBanner ? (
            <div
              role="alert"
              data-testid="failed-notification-banner"
              className="max-w-[1040px] mx-auto rounded-xl border border-[var(--fc-study-error)]/35 bg-[var(--fc-study-error-bg)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fc-study-error)]"
            >
              <span className="font-semibold">
                Đã lưu bài chấm, nhưng gửi thông báo tới {failedNotificationBanner.studentName} thất bại: {failedNotificationBanner.message}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={failedNotificationBanner.retrying}
                  onClick={failedNotificationBanner.onRetry}
                  className="inline-flex min-h-9 items-center rounded-lg bg-[var(--fc-study-error)] px-3 text-xs font-bold text-white disabled:opacity-60"
                >
                  {failedNotificationBanner.retrying ? 'Đang gửi…' : 'Thử gửi lại thông báo'}
                </button>
                <button
                  type="button"
                  onClick={failedNotificationBanner.onDismiss}
                  className="inline-flex min-h-9 items-center rounded-lg border border-[var(--fc-study-error)]/30 bg-white px-2.5 text-xs font-semibold text-[var(--fc-study-error)]"
                >
                  Ẩn
                </button>
              </div>
            </div>
          ) : null}
          {!submission ? (
            <div className="max-w-[1040px] mx-auto bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center space-y-2">
              <div className="text-base font-bold text-[var(--fc-study-text)]">
                Học sinh {student.name} chưa làm mục &ldquo;{section.title}&rdquo;.
              </div>
              <p className="text-sm text-[var(--fc-ui-muted)]">
                Thầy/cô có thể chuyển sang bài đã nộp tiếp theo ở hàng đợi.
              </p>
            </div>
          ) : (
            <div className="max-w-[1040px] mx-auto space-y-3">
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
                <div className="rounded-xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fc-ui-text)]">
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-[var(--fc-study-primary)] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <span className="font-bold">AI gợi ý — chưa lưu:</span>{' '}
                      <span>
                        Đã điền nháp cho <b>{aiDraftMeta.appliedActivityCount}</b> phần ({aiDraftMeta.appliedItemCount} mục).
                      </span>{' '}
                      <span className="text-[11px] text-[var(--fc-study-primary)] font-semibold">
                        [{aiDraftMeta.meta.provider}/{aiDraftMeta.meta.model}]
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAiDraftMeta(null)}
                    className="px-2.5 min-h-8 rounded-lg bg-white border border-[var(--fc-study-selected-border)] text-[11px] font-bold text-[var(--fc-study-primary)] shrink-0"
                  >
                    Ẩn
                  </button>
                </div>
              ) : null}

              {/* Unfinished Exercise Jump Strip */}
              {liveAudit && liveAudit.ungradedOpenCount > 0 ? (
                <div className="rounded-xl bg-[var(--fc-study-pending-bg)]/80 border border-[var(--fc-study-pending)]/25 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--fc-study-pending)]">
                    Còn {liveAudit.ungradedOpenCount} phần chưa chấm:
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {liveAudit.ungradedActivityIds.map((actId, idx) => {
                      const title = liveAudit.ungradedPartTitles[idx] ?? 'Exercise';
                      return (
                        <button
                          key={actId}
                          type="button"
                          onClick={() => {
                            const act = orderedActivities.find((a) => a.id === actId);
                            const qKey = getFirstQuestionCompositeKey(act);
                            if (qKey) setActiveQuestionKey(qKey);
                            scrollToActivity(actId);
                          }}
                          className="inline-flex min-h-8 items-center rounded-lg bg-white hover:bg-[var(--fc-ui-workspace)] border border-[var(--fc-study-pending)]/35 px-2.5 text-xs font-bold text-[var(--fc-study-pending)]"
                        >
                          {title} ↓
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Unified Paper Sheet — zero nested rounded cards inside cards */}
              <HighlightVocabContainer
                enabled
                onReadingAnswerSelection={handleReadingAnswerSelection}
                onRequestQuickAdd={(draft) =>
                  onRequestQuickVocab({
                    ...draft,
                    source_label: `${bookTitle} • ${section.title}`,
                  })
                }
                className="fc-paper-sheet sm:rounded-2xl sm:border divide-y divide-[var(--fc-ui-divider)]"
              >
                {orderedActivities.map((act, actIdx) => {
                  const exLabel = act.title?.trim() || `Exercise ${actIdx + 1}`;
                  const generalNote = getActivityGeneralNote(itemNotesDraft, act.id);
                  const generalNoteOpen =
                    openGeneralNoteKeys[act.id] ?? Boolean(generalNote.trim());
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
                        activeCls: 'bg-[var(--fc-study-pending)] text-white border-[var(--fc-study-pending)]',
                      },
                      {
                        value: 'needs_revision',
                        label: '↺ Cần sửa',
                        activeCls: 'bg-[var(--fc-study-error)] text-white border-[var(--fc-study-error)]',
                      },
                    ];

                    return (
                      <div className="space-y-3 pt-2">
                        {hasRef ? (
                          <div className="border-l-2 border-[var(--fc-study-success)] pl-3.5 py-1 text-xs sm:text-sm text-[var(--fc-study-success-ink)] space-y-1">
                            <div className="font-bold flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 shrink-0" />
                              <span>Đáp án tham khảo</span>
                            </div>
                            {act.possible_answers?.answers?.length ? (
                              <ul className="space-y-0.5 pl-1">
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
                              <p className="whitespace-pre-line">
                                {act.teacher_reference || act.possible_answers?.raw_text}
                              </p>
                            ) : null}
                            {act.possible_answers?.note ? (
                              <p className="text-xs italic">{act.possible_answers.note}</p>
                            ) : null}
                          </div>
                        ) : null}

                        {isManualAct ? (() => {
                          const scoreVal = scoreValidations[act.id] ?? {
                            valid: true,
                            error: null,
                            effectiveMax:
                              typeof manualEntry.max_score === 'number' && manualEntry.max_score > 0
                                ? manualEntry.max_score
                                : 10,
                          };
                          const allowBonus = Boolean(bonusScoreByActivity[act.id]);
                          const scoreInputId = `reading-score-${act.id}`;
                          const maxInputId = `reading-max-score-${act.id}`;
                          const scoreErrId = `reading-score-err-${act.id}`;
                          return (
                            <div className="space-y-2 pt-2 border-t border-[var(--fc-ui-divider)]/75 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-[var(--fc-ui-text)]">
                                    Đánh giá {exLabel}:
                                  </span>
                                  {verdictBtns.map((btn) => {
                                    const active = manualEntry.verdict === btn.value;
                                    return (
                                      <button
                                        key={btn.value}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() =>
                                          updateManualEval(act.id, { verdict: btn.value })
                                        }
                                        className={`inline-flex min-h-[var(--fc-tap-min)] items-center rounded-[var(--fc-radius-button)] border px-3.5 text-xs font-bold transition-colors ${
                                          active
                                            ? btn.activeCls
                                            : 'bg-white text-[var(--fc-ui-text)] border-[var(--fc-study-control)] hover:bg-[var(--fc-ui-workspace)]'
                                        }`}
                                      >
                                        {btn.label}
                                      </button>
                                    );
                                  })}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <div className="flex items-center gap-1.5">
                                    <label
                                      htmlFor={scoreInputId}
                                      className="text-[var(--fc-ui-muted)] font-semibold whitespace-nowrap"
                                    >
                                      Điểm đạt
                                    </label>
                                    <input
                                      id={scoreInputId}
                                      type="number"
                                      step="0.5"
                                      min={0}
                                      max={allowBonus ? undefined : scoreVal.effectiveMax}
                                      aria-label={`Điểm đạt ${exLabel}`}
                                      aria-invalid={!scoreVal.valid || undefined}
                                      aria-describedby={!scoreVal.valid ? scoreErrId : undefined}
                                      value={manualEntry.score ?? ''}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        updateManualEval(act.id, {
                                          score: raw === '' ? null : Number(raw),
                                        });
                                      }}
                                      placeholder="—"
                                      className={`min-h-[var(--fc-tap-min)] h-11 w-16 rounded-[var(--fc-radius-button)] border bg-white px-2 text-center font-bold text-[var(--fc-ui-text)] ${
                                        !scoreVal.valid
                                          ? 'border-[var(--fc-study-error)] ring-2 ring-[var(--fc-study-error)]/25'
                                          : 'border-[var(--fc-ui-divider)]'
                                      }`}
                                    />
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <label
                                      htmlFor={maxInputId}
                                      className="text-[var(--fc-ui-muted)] font-semibold whitespace-nowrap"
                                    >
                                      Điểm tối đa
                                    </label>
                                    <input
                                      id={maxInputId}
                                      type="number"
                                      step="0.5"
                                      min={1}
                                      aria-label={`Điểm tối đa ${exLabel}`}
                                      aria-invalid={
                                        manualEntry.max_score !== undefined &&
                                        manualEntry.max_score !== null &&
                                        manualEntry.max_score <= 0
                                          ? true
                                          : undefined
                                      }
                                      value={manualEntry.max_score ?? ''}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        updateManualEval(act.id, {
                                          max_score: raw === '' ? null : Number(raw),
                                        });
                                      }}
                                      placeholder="10"
                                      className="min-h-[var(--fc-tap-min)] h-11 w-16 rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-2 text-center font-semibold text-[var(--fc-ui-text)]"
                                    />
                                  </div>

                                  <label className="inline-flex min-h-[var(--fc-tap-min)] cursor-pointer items-center gap-1.5 px-1 text-[var(--fc-ui-muted)] font-semibold">
                                    <input
                                      type="checkbox"
                                      checked={allowBonus}
                                      onChange={(e) =>
                                        setBonusScoreByActivity((prev) => ({
                                          ...prev,
                                          [act.id]: e.target.checked,
                                        }))
                                      }
                                    />
                                    <span>Điểm thưởng</span>
                                  </label>
                                </div>
                              </div>

                              {!scoreVal.valid && scoreVal.error ? (
                                <p
                                  id={scoreErrId}
                                  role="alert"
                                  data-testid={`reading-score-error-${act.id}`}
                                  className="text-xs font-semibold text-[var(--fc-study-error)]"
                                >
                                  {scoreVal.error}
                                </p>
                              ) : null}
                            </div>
                          );
                        })() : null}
                      </div>
                    );
                  };

                  const renderExerciseStatus = () => {
                    if (partAudit?.answered && partAudit.isOpenEnded) {
                      return (
                        <div className="flex flex-wrap items-center gap-2">
                          {partAudit.isGraded ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--fc-study-success-ink)]">
                              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                              {isExplicitDone && !generalNote.trim() ? 'Đã xác nhận' : 'Đã chấm'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fc-study-error-bg)] px-2.5 py-0.5 text-xs font-bold text-[var(--fc-study-error)]">
                              Chưa chấm
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onChangeItemNotesDraft((prev) =>
                                setActivityExplicitlyGraded(prev, act.id, !isExplicitDone)
                              )
                            }
                            className={`inline-flex min-h-[var(--fc-tap-min)] items-center rounded-[var(--fc-radius-button)] border px-3 text-xs font-bold transition-colors ${
                              isExplicitDone
                                ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                                : 'bg-white text-[var(--fc-ui-text)] border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-success)] hover:text-[var(--fc-study-success-ink)]'
                            }`}
                          >
                            {isExplicitDone ? '✓ Đã hoàn tất' : 'Đánh dấu đã chấm'}
                          </button>
                        </div>
                      );
                    }
                    return null;
                  };

                  const renderExerciseGeneralNote = () => (
                    <div className="pt-2">
                      {generalNoteOpen ? (
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-[var(--fc-ui-muted)]">
                            Nhận xét chung cho {exLabel}
                          </label>
                          <AutoGrowFeedbackBox
                            minHeightPx={80}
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
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setOpenGeneralNoteKeys((prev) => ({ ...prev, [act.id]: true }))
                          }
                          className="inline-flex min-h-[var(--fc-tap-min)] items-center gap-1.5 text-xs font-semibold text-[var(--fc-ui-muted)] hover:text-[var(--fc-study-primary)] transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Thêm nhận xét chung cho {exLabel}</span>
                        </button>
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
                      <section
                        key={act.id}
                        id={`reading-activity-${act.id}`}
                        className="px-5 py-5 sm:px-7 sm:py-6 space-y-4 scroll-mt-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0 flex-1">
                            <p className="text-xs font-bold uppercase tracking-wider text-[var(--fc-study-primary)]">
                              {exLabel}
                            </p>
                            <h3 className="text-base sm:text-lg font-bold text-[var(--fc-study-text)] leading-snug whitespace-pre-line break-words">
                              {act.instruction}
                            </h3>
                          </div>
                          {renderExerciseStatus()}
                        </div>

                        {p.reading_box ? (
                          <div className="border-l-2 border-[var(--fc-study-selected-border)] pl-4 py-1 space-y-1.5">
                            {p.reading_box.title ? (
                              <div className="text-xs font-bold uppercase text-[var(--fc-study-primary)]">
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
                                        className="max-h-60 w-auto max-w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white object-contain"
                                      />
                                    );
                                  }
                                  const trimmed = part.replace(/^\n+|\n+$/g, '');
                                  if (!trimmed) return null;
                                  return (
                                    <p
                                      key={idx}
                                      className="text-sm text-[var(--fc-study-text)] leading-relaxed whitespace-pre-line break-words"
                                    >
                                      {trimmed}
                                    </p>
                                  );
                                })}
                            </div>
                          </div>
                        ) : null}

                        {p.dialogue_lines && p.dialogue_lines.length > 0 ? (
                          <div className="border-l-2 border-[var(--fc-ui-divider)] pl-4 py-1 space-y-1.5">
                            {p.dialogue_lines.map((line, i) => (
                              <div key={i} className="text-sm text-[var(--fc-study-text)] whitespace-pre-line break-words">
                                <b>{line.speaker}:</b> {line.text}
                              </div>
                            ))}
                          </div>
                        ) : null}

                        {p.choice_prompt && saAns.choice ? (
                          <p className="text-sm font-semibold text-[var(--fc-study-text)]">
                            {p.choice_prompt.label}:{' '}
                            <span className="rounded-md bg-[var(--fc-study-selected)] px-2 py-0.5 text-[var(--fc-study-primary)]">
                              {saAns.choice}
                            </span>
                          </p>
                        ) : null}

                        {p.questions && p.questions.length > 0 ? (
                          <div>
                            {p.questions.map((q, qIdx) =>
                              renderPaperQuestionRow({
                                activityId: act.id,
                                itemKey: q.id,
                                itemIdx: qIdx,
                                originalText: responses[q.id] ?? '',
                                studentRewriteText: rewrites[q.id],
                                questionPrompt: q.prompt,
                                sampleAnswer: q.sample_answer,
                              })
                            )}
                          </div>
                        ) : null}

                        {p.reference_note ? (
                          <p className="border-l-2 border-[var(--fc-study-success)] pl-3 text-xs text-[var(--fc-study-success-ink)]">
                            <b>Gợi ý đáp án chung:</b> {p.reference_note}
                          </p>
                        ) : null}

                        {renderTeacherReferenceAndManualEvalPanel()}
                        {renderExerciseGeneralNote()}
                      </section>
                    );
                  }

                  if (act.activity_type === 'writing_project') {
                    const p = act.payload as WritingProjectPayload;
                    const wpAns = (submission.answers?.[act.id] ?? {
                      text: '',
                    }) as WritingProjectStudentResponse;

                    return (
                      <section
                        key={act.id}
                        id={`reading-activity-${act.id}`}
                        className="px-5 py-5 sm:px-7 sm:py-6 space-y-4 scroll-mt-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0 flex-1">
                            <p className="text-xs font-bold uppercase tracking-wider text-[var(--fc-study-primary)]">
                              {exLabel}
                            </p>
                            <h3 className="text-base sm:text-lg font-bold text-[var(--fc-study-text)] leading-snug whitespace-pre-line break-words">
                              {act.instruction}
                            </h3>
                          </div>
                          {renderExerciseStatus()}
                        </div>

                        {p.prompt_hint ? (
                          <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)] italic whitespace-pre-line break-words">
                            {p.prompt_hint}
                          </p>
                        ) : null}

                        {renderPaperQuestionRow({
                          activityId: act.id,
                          itemKey: 'project',
                          itemIdx: 0,
                          labelText: 'Bài viết',
                          originalText: wpAns.text ?? '',
                          studentRewriteText: wpAns.redo_rewrite,
                        })}

                        {renderTeacherReferenceAndManualEvalPanel()}
                        {renderExerciseGeneralNote()}
                      </section>
                    );
                  }

                  return (
                    <section
                      key={act.id}
                      id={`reading-activity-${act.id}`}
                      className="px-4 py-4 sm:px-6 sm:py-5 space-y-3 scroll-mt-4"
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

                      {act.grading_mode !== 'auto' || generalNote.trim()
                        ? renderExerciseGeneralNote()
                        : null}
                    </section>
                  );
                })}

                {/* Overall Section Feedback right at the foot of the paper sheet */}
                <section className="px-5 py-5 sm:px-7 sm:py-6 space-y-2.5">
                  <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--fc-study-text)]">
                    <MessageSquareQuote
                      className="w-4 h-4 text-[var(--fc-study-primary)]"
                      aria-hidden="true"
                    />
                    <span>Nhận xét tổng kết cho &ldquo;{section.title}&rdquo;</span>
                  </label>
                  <AutoGrowFeedbackBox
                    minHeightPx={96}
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
                </section>
              </HighlightVocabContainer>
            </div>
          )}
        </div>

        {/* Bottom guard + Sticky Footer Actions (measured by ResizeObserver) */}
        <div ref={footerRef} className="shrink-0">
        {pendingSaveGuardOpen && liveAudit && liveAudit.ungradedOpenCount > 0 ? (
          <div
            role="alertdialog"
            aria-modal="false"
            aria-labelledby="reading-guard-title"
            data-testid="reading-incomplete-guard"
            className="bg-[var(--fc-study-pending-bg)] border-t border-[var(--fc-study-pending)]/35 px-4 sm:px-6 py-3 space-y-2.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="text-xs text-[var(--fc-study-pending)] space-y-0.5 min-w-0">
                <div id="reading-guard-title" className="font-bold">
                  Còn {liveAudit.ungradedOpenCount} phần chưa chấm: {liveAudit.ungradedPartTitles.join(', ')}
                </div>
                <div>
                  Bạn có thể tiếp tục chấm phần còn thiếu, hoặc lưu tạm bản nháp (không gửi thông báo cho học sinh).
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  ref={guardPrimaryBtnRef}
                  type="button"
                  onClick={() => {
                    const firstMissing = liveAudit.ungradedActivityIds[0];
                    setPendingSaveGuardOpen(false);
                    setSkipGuardOpen(false);
                    if (firstMissing) {
                      const act = orderedActivities.find((a) => a.id === firstMissing);
                      const qKey = getFirstQuestionCompositeKey(act);
                      if (qKey) setActiveQuestionKey(qKey);
                      scrollToActivity(firstMissing);
                    }
                  }}
                  className="min-h-11 px-3.5 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold"
                >
                  Chấm phần còn thiếu
                </button>
                <button
                  type="button"
                  disabled={savingReview || Boolean(firstInvalidScoreActId)}
                  onClick={() => {
                    setPendingSaveGuardOpen(false);
                    setSkipGuardOpen(false);
                    void onSaveReview({
                      redoRequired: false,
                      keepPendingPartial: true,
                      manualEvaluations: effectiveManualEvals,
                    });
                  }}
                  className="min-h-11 px-3.5 rounded-xl bg-white hover:bg-[var(--fc-ui-workspace)] border border-[var(--fc-study-pending)]/45 text-[var(--fc-study-pending)] text-xs font-bold disabled:opacity-50"
                >
                  Lưu tạm (chưa gửi HS)
                </button>
                <button
                  type="button"
                  onClick={closeIncompleteGuard}
                  className="min-h-11 px-3 rounded-xl text-xs font-semibold text-[var(--fc-ui-muted)] hover:bg-white/70 hover:text-[var(--fc-ui-text)]"
                >
                  Quay lại
                </button>
              </div>
            </div>

            <div className="border-t border-[var(--fc-study-pending)]/20 pt-2 flex flex-wrap items-center justify-between gap-2">
              {!skipGuardOpen ? (
                <button
                  type="button"
                  onClick={() => setSkipGuardOpen(true)}
                  className="text-xs font-semibold text-[var(--fc-study-pending)] underline underline-offset-2 hover:text-[var(--fc-study-text)]"
                >
                  Bỏ qua {liveAudit.ungradedOpenCount} phần chưa chấm &amp; trả bài…
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-[var(--fc-study-error)]">
                    Xác nhận bỏ qua {liveAudit.ungradedOpenCount} phần chưa chấm và công bố kết quả cho học sinh?
                  </span>
                  <button
                    type="button"
                    disabled={savingReview || Boolean(firstInvalidScoreActId)}
                    onClick={() => {
                      setPendingSaveGuardOpen(false);
                      setSkipGuardOpen(false);
                      void onSaveReview({
                        redoRequired: false,
                        markAllRemainingGraded: true,
                        manualEvaluations: effectiveManualEvals,
                      });
                    }}
                    className="min-h-9 px-3 rounded-lg border border-[var(--fc-study-error)]/40 bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] text-xs font-bold hover:brightness-95 disabled:opacity-50"
                  >
                    Trả bài (bỏ qua {liveAudit.ungradedOpenCount} phần)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSkipGuardOpen(false)}
                    className="min-h-9 px-2.5 rounded-lg text-xs font-semibold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]"
                  >
                    Hủy
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : null}

        {/* Sticky Footer Actions */}
        {submission ? (
          <div className={`bg-white border-t border-[var(--fc-ui-divider)] px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 ${embedded ? 'lg:px-8' : ''}`}>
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
                  <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
                  <span className="hidden sm:inline">Tùy chọn phản hồi</span>
                  <span className="sm:hidden">Tùy chọn</span>
                </summary>
                <div className="fc-popover absolute bottom-full left-0 z-20 mb-2 w-64 max-w-[calc(100vw-1.5rem)] space-y-1 p-2">
                  <button
                    type="button"
                    className="fc-button w-full px-2 text-left text-xs"
                    disabled={savingReview || Boolean(firstInvalidScoreActId)}
                    onClick={() =>
                      void onSaveReview({
                        redoRequired: false,
                        keepPendingPartial: true,
                        manualEvaluations: effectiveManualEvals,
                      })
                    }
                  >
                    Lưu tạm (chưa gửi HS)
                  </button>
                  <button type="button" className="fc-button w-full px-2 text-left text-xs" onClick={handleCopyStructuredZalo}>Copy phiếu nhận xét gửi Zalo</button>
                  <button type="button" className="fc-button w-full px-2 text-left text-xs" disabled={savingReview || Boolean(firstInvalidScoreActId)}
                    onClick={() => void onSaveReview({ redoRequired: true, copyZalo: true, advance: Boolean(allowSaveNext), manualEvaluations: effectiveManualEvals })}>
                    {allowSaveNext ? 'Yêu cầu sửa lại + Copy Zalo → Bài tiếp' : 'Yêu cầu sửa lại + Copy Zalo'}
                  </button>
                  <button type="button" className="fc-button w-full px-2 text-left text-xs" disabled={savingReview || Boolean(firstInvalidScoreActId)}
                    onClick={() => void onSaveReview({ redoRequired: true, manualEvaluations: effectiveManualEvals })}>Yêu cầu HS sửa lại câu sai</button>
                  {allowSaveNext ? <button type="button" className="fc-button w-full px-2 text-left text-xs sm:hidden"
                    disabled={savingReview || Boolean(firstInvalidScoreActId)} onClick={handleTriggerCompleteSave}>Hoàn tất chấm &amp; Gửi phản hồi</button> : null}
                </div>
              </details>
            ) : (
              <button
                type="button"
                onClick={handleCopyStructuredZalo}
                className="inline-flex min-h-[var(--fc-tap-min)] items-center gap-2 px-4 rounded-xl bg-[var(--fc-ui-workspace)] hover:bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] text-xs sm:text-sm font-bold text-[var(--fc-study-text)] transition-colors"
              >
                <Copy className="w-4 h-4 text-[var(--fc-ui-primary)]" aria-hidden="true" />
                <span>Copy phiếu nhận xét gửi Zalo</span>
              </button>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {!embedded ? (
                <button
                  type="button"
                  disabled={savingReview || Boolean(firstInvalidScoreActId)}
                  onClick={() =>
                    void onSaveReview({
                      redoRequired: true,
                      manualEvaluations: effectiveManualEvals,
                    })
                  }
                  className="inline-flex min-h-[var(--fc-tap-min)] items-center gap-2 px-4 rounded-xl bg-[var(--fc-study-pending)] hover:brightness-110 text-xs sm:text-sm font-bold text-white shadow-xs disabled:opacity-50 transition-all"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>Yêu cầu HS sửa lại câu sai</span>
                </button>
              ) : null}

              {allowSaveNext ? (
                <button
                  type="button"
                  disabled={
                    savingReview ||
                    Boolean(firstInvalidScoreActId) ||
                    !liveAudit ||
                    liveAudit.ungradedOpenCount > 0
                  }
                  data-variant={embedded ? 'accent' : undefined}
                  className={embedded ? 'fc-button px-3 text-sm' : 'min-h-[var(--fc-tap-min)] rounded-xl bg-[var(--fc-study-primary)] px-4 text-sm font-bold text-white disabled:opacity-50'}
                  onClick={() => {
                    if (firstInvalidScoreActId) {
                      focusInvalidScore(firstInvalidScoreActId);
                      return;
                    }
                    void onSaveReview({ advance: true, manualEvaluations: effectiveManualEvals });
                  }}
                >
                  Lưu &amp; chấm bài đọc tiếp theo
                </button>
              ) : null}

              <button
                ref={completeBtnRef}
                type="button"
                disabled={savingReview || Boolean(firstInvalidScoreActId)}
                onClick={handleTriggerCompleteSave}
                data-variant={embedded ? (allowSaveNext ? undefined : 'accent') : undefined}
                className={embedded
                  ? `fc-button ${allowSaveNext ? 'hidden sm:inline-flex' : 'inline-flex'} items-center gap-2 px-3 text-xs sm:text-sm`
                  : 'inline-flex min-h-[var(--fc-tap-min)] items-center gap-2 px-5 rounded-xl bg-[var(--fc-study-success)] hover:brightness-110 text-xs sm:text-sm font-bold text-white shadow-sm disabled:opacity-50 transition-all'}
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>{savingReview ? 'Đang lưu...' : 'Hoàn tất chấm & Gửi phản hồi'}</span>
              </button>
            </div>
          </div>
        ) : null}
        </div>
      </div>

      {paraphraseEvidence ? (
        <QuickParaphraseExtractorDrawer
          evidence={paraphraseEvidence}
          onClose={() => setParaphraseEvidence(null)}
        />
      ) : null}
    </div>
  );
};
