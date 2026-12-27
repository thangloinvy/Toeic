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
  Eye,
  Gauge,
  GitCompareArrows,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  MessageSquareQuote,
  Minimize2,
  MoreHorizontal,
  PanelRightClose,
  PanelRightOpen,
  PenLine,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  getMultiSelectRemediationAnswerKey,
  getTrueFalseReasonAnswerKey,
  isManualReadingGradingMode,
  type ReadingActivityRecord,
  type ReadingManualEvaluationEntry,
  type ReadingManualVerdict,
  type ReadingSectionRecord,
  type ReadingSourceCitation,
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
import { StudentFeedbackPreviewModal } from './StudentFeedbackPreviewModal';
import { buildStudentFeedbackPreview } from '../../../utils/studentFeedbackPreview';
import {
  addCommentTemplate,
  insertCommentTemplateText,
  loadTeacherCommentLibrary,
  removeCommentTemplate,
  saveTeacherCommentLibrary,
  type TeacherCommentTemplate,
} from '../../../utils/teacherCommentLibrary';
import { TeacherAutoReviewTable } from './TeacherAutoReviewTable';
import { TeacherChapterComparisonPane } from './TeacherChapterComparisonPane';
import { ReadingCitationLinks } from '../../reading/ReadingCitationLinks';
import { readingCitationKey, MAX_READING_CITATIONS } from '../../../utils/readingSourceCitations';
import { buildReadingErrorChipSummary } from '../../../utils/readingGradingStudioModel';
import { normalizeTrueFalseReasonsMap } from '../../../utils/listeningTrueFalseTemplate';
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
  onRequestCollapseRail?: (collapsed: boolean) => void;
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
  onRequestCollapseRail,
  onNotify,
  onClose,
}) => {
  const [fullscreen, setFullscreen] = useState(false);
  const [studioMode, setStudioMode] = useState<'fast' | 'compare' | 'deep'>('fast');
  const previousMode = useRef<'fast' | 'deep'>('fast');
  const reader = useRef<HTMLDialogElement>(null);
  const [compact, setCompact] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1024);
  const [lastQuote, setLastQuote] = useState<{ key: string; keys: Set<string> } | null>(null);
  useEffect(() => {
    if (!lastQuote) return;
    const timer = window.setTimeout(() => setLastQuote(null), 8000);
    return () => window.clearTimeout(timer);
  }, [lastQuote]);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const resize = () => setCompact(!media.matches);
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);
  useLayoutEffect(() => {
    const el = reader.current;
    if (studioMode === 'compare' && compact && el && !el.open) el.showModal();
    return () => el?.close();
  }, [studioMode, compact, submission?.id, open]);
  const [panelWidthPx, setPanelWidthPx] = useState(320);
  const [overflowMenuOpen, setOverflowMenuOpen] = useState(false);
  const [pendingSaveGuardOpen, setPendingSaveGuardOpen] = useState(false);
  const [activeQuestionKey, setActiveQuestionKey] = useState<string | null>(null);
  const [openCorrectionKeys, setOpenCorrectionKeys] = useState<Record<string, boolean>>({});
  const [openGeneralNoteKeys, setOpenGeneralNoteKeys] = useState<Record<string, boolean>>({});
  const [openMoreMenuKey, setOpenMoreMenuKey] = useState<string | null>(null);
  const [feedbackPanelOpen, setFeedbackPanelOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const [commentTemplates, setCommentTemplates] = useState<TeacherCommentTemplate[]>(() =>
    loadTeacherCommentLibrary()
  );
  const [newTemplateDraft, setNewTemplateDraft] = useState('');
  const [addingTemplateOpen, setAddingTemplateOpen] = useState(false);
  const [studentPreviewOpen, setStudentPreviewOpen] = useState(false);
  const [bonusScoreByActivity, setBonusScoreByActivity] = useState<Record<string, boolean>>({});
  const [skipGuardOpen, setSkipGuardOpen] = useState(false);
  const [pendingFocusTarget, setPendingFocusTarget] = useState<{
    kind: 'comment' | 'correction';
    compositeKey: string;
  } | null>(null);
  const [footerHeight, setFooterHeight] = useState(64);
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
  const feedbackPanelRef = useRef<HTMLElement | null>(null);
  const feedbackToggleBtnRef = useRef<HTMLButtonElement | null>(null);
  const footerRef = useRef<HTMLDivElement | null>(null);
  const guardPrimaryBtnRef = useRef<HTMLButtonElement | null>(null);
  const guardOriginRef = useRef<HTMLElement | null>(null);
  const completeBtnRef = useRef<HTMLButtonElement | null>(null);
  const mobileFooterDetailsRef = useRef<HTMLDetailsElement | null>(null);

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

  // When opening a comment (in right GÓP Ý panel) or inline correction editor, scroll & focus textarea
  useEffect(() => {
    if (!pendingFocusTarget) return;
    const { kind, compositeKey } = pendingFocusTarget;
    let cancelled = false;
    const raf1 = window.requestAnimationFrame(() => {
      if (cancelled) return;
      if (kind === 'comment') {
        const panelInput = feedbackPanelRef.current?.querySelector<HTMLTextAreaElement>(
          'textarea[data-studio-comment-input="true"]'
        );
        if (panelInput) {
          panelInput.focus({ preventScroll: true });
          panelInput.scrollIntoView({ block: 'nearest' });
          const len = panelInput.value.length;
          try {
            panelInput.setSelectionRange(len, len);
          } catch {
            // ignore
          }
        }
      } else {
        const input = scrollBodyRef.current?.querySelector<HTMLTextAreaElement>(
          `[data-reading-correction-input="${compositeKey}"]`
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
            // ignore
          }
        }
      }
      setPendingFocusTarget(null);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf1);
    };
  }, [pendingFocusTarget, feedbackPanelOpen]);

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

  const hasChapterPassage = Boolean(section.content_markdown?.trim());

  const switchStudioMode = (nextMode: 'fast' | 'compare' | 'deep') => {
    if (studioMode !== 'compare') previousMode.current = studioMode;
    setStudioMode(nextMode);
    if (nextMode === 'compare' && hasChapterPassage) {
      onRequestCollapseRail?.(true);
    }
  };

  const scrollToActivity = (activityId: string, options?: { focusFirstQuestion?: boolean }) => {
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`reading-activity-${activityId}`);
      if (el) {
        el.scrollIntoView({
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
          block: 'start',
        });
      }
      if (options?.focusFirstQuestion) {
        const act = orderedActivities.find((a) => a.id === activityId);
        const firstQKey = getFirstQuestionCompositeKey(act);
        const focusTarget = firstQKey
          ? document.querySelector<HTMLElement>(`[data-reading-q-heading="${firstQKey}"]`) ??
            document.querySelector<HTMLElement>(`[data-reading-question="${firstQKey}"]`)
          : el?.querySelector<HTMLElement>('h3, [tabindex="-1"]');
        if (focusTarget) {
          window.setTimeout(() => {
            focusTarget.focus({ preventScroll: true });
          }, 120);
        }
      }
    });
  };

  // Auto-scroll and auto-select (with synchronized keyboard focus) the first ungraded open-ended question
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
          scrollToActivity(targetActId, { focusFirstQuestion: true });
        }, 160);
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
        setFeedbackPanelOpen(true);
        setActiveQuestionKey((prev) => prev ?? merged.openedCommentKeys[0]);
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

  // Global Cmd+Enter (save draft) / Cmd+Shift+Enter (publish) & Escape close
  const effectiveShortcutsPaused = shortcutsPaused || Boolean(paraphraseEvidence) || studentPreviewOpen;
  useEffect(() => {
    if (!open || !submission || effectiveShortcutsPaused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || reader.current?.open || (e.target instanceof Element && e.target.closest('dialog[data-capture-dialog]'))) return;
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'Enter') {
        e.preventDefault();
        if (!savingReview) {
          handleTriggerCompleteSave();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        if (!savingReview && !firstInvalidScoreActId) {
          void onSaveReview({
            redoRequired: false,
            keepPendingPartial: true,
            manualEvaluations: effectiveManualEvals,
          });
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
      } else if (e.key === 'Escape' && feedbackPanelOpen && typeof window !== 'undefined' && window.innerWidth < 1024) {
        e.preventDefault();
        e.stopPropagation();
        setFeedbackPanelOpen(false);
        feedbackToggleBtnRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, submission, savingReview, overflowMenuOpen, openMoreMenuKey, pendingSaveGuardOpen, feedbackPanelOpen, liveAudit, effectiveShortcutsPaused, firstInvalidScoreActId, effectiveManualEvals]);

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
      setFeedbackPanelOpen(true);
      setPendingFocusTarget({ kind: 'comment', compositeKey });
      return;
    }

    if (action.mode === 'paraphrase') {
      const existing = getQuestionFeedback(itemNotesDraft, action.activityId, action.itemKey);
      const activity = orderedActivities.find(a => a.id === action.activityId);
      const sample = activity?.activity_type === 'short_answer'
        ? (activity.payload as ShortAnswerPayload).questions?.find(q => q.id === action.itemKey)?.sample_answer
        : '';
      const correction = existing?.corrected_sentence?.trim();
      setParaphraseEvidence({
        sourceModule: 'extensive_reading',
        studentId: student.id,
        source: originalText,
        selectedText: action.selectedText,
        target: correction && correction !== originalText.trim() ? correction : sample || '',
        examRef: bookTitle,
        privateTerms: [student.name],
      });
      return;
    }

    if (action.mode === 'toggle_redo') {
      const existing = getQuestionFeedback(itemNotesDraft, action.activityId, action.itemKey);
      const nextRedo = !existing?.redo_required;
      onChangeItemNotesDraft((prev) =>
        setQuestionFeedback(prev, action.activityId, action.itemKey, {
          redo_required: nextRedo,
        })
      );
      onNotify(
        nextRedo ? 'Đã đánh dấu câu này bắt buộc sửa lại.' : 'Đã bỏ đánh dấu bắt sửa.',
        'info'
      );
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

  const openFeedbackPanelWithLayout = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      onRequestCollapseRail?.(true);
    }
    setFeedbackPanelOpen(true);
  };

  const toggleCommentBox = (activityId: string, itemKey: string) => {
    const compositeKey = `${activityId}__${itemKey}`;
    setActiveQuestionKey(compositeKey);
    openFeedbackPanelWithLayout();
    setPendingFocusTarget({ kind: 'comment', compositeKey });
  };

  const handleQuoteChapterCitations = (citations: ReadingSourceCitation[]) => {
    if (!activePanelTarget || !submission) return false;
    const target = activePanelTarget;
    const valid = citations.filter(citation => citation.section_id === section.id);
    if (!valid.length) return false;
    const curr = getQuestionFeedback(itemNotesDraft, target.activityId, target.itemKey);
    const keys = new Set(valid.map(readingCitationKey));
    if (curr?.source_citations?.some(c => keys.has(readingCitationKey(c)))) {
      onNotify('Câu này đã có dẫn chứng đó.', 'info');
      return false;
    }
    const combined = Array.from(new Map([...(curr?.source_citations ?? []), ...valid].map(c => [readingCitationKey(c), c])).values());
    if (combined.length > MAX_READING_CITATIONS) {
      onNotify('Tối đa 12 dẫn chứng mỗi câu. Hãy xóa dẫn chứng không cần thiết.', 'info');
      return false;
    }
    onChangeItemNotesDraft(prev => {
      const current = getQuestionFeedback(prev, target.activityId, target.itemKey);
      const next = Array.from(new Map([...(current?.source_citations ?? []), ...valid].map(c => [readingCitationKey(c), c])).values());
      if (next.length > MAX_READING_CITATIONS) return prev;
      return setQuestionFeedback(prev, target.activityId, target.itemKey, { source_citations: next });
    });
    setLastQuote({ key: submission.id + target.compositeKey, keys });
    if (compact) switchStudioMode(previousMode.current);
    openFeedbackPanelWithLayout();
    setPendingFocusTarget({ kind: 'comment', compositeKey: target.compositeKey });
    return true;
  };

  const closeInlineEditorAndRestoreFocus = (
    kind: 'comment' | 'correction',
    compositeKey: string
  ) => {
    if (kind === 'comment') {
      if (typeof window !== 'undefined' && window.innerWidth < 1280) {
        setFeedbackPanelOpen(false);
      }
    } else {
      setOpenCorrectionKeys((prev) => ({ ...prev, [compositeKey]: false }));
    }
    window.requestAnimationFrame(() => {
      const btn = scrollBodyRef.current?.querySelector<HTMLButtonElement>(
        `[data-reading-question="${compositeKey}"] [data-reading-toolbar-btn="${kind}"]`
      );
      (btn ?? feedbackToggleBtnRef.current)?.focus({ preventScroll: true });
    });
  };

  const handleChipClick = (
    activityId: string,
    itemKey: string,
    chipLabel: string,
    quickComment: string
  ) => {
    const compositeKey = `${activityId}__${itemKey}`;
    setActiveQuestionKey(compositeKey);
    setFeedbackPanelOpen(true);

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

  const handleInsertCommentTemplate = (templateText: string) => {
    if (!activePanelTarget) return;
    const { activityId, itemKey, compositeKey } = activePanelTarget;
    onChangeItemNotesDraft((prev) => {
      const curr = getQuestionFeedback(prev, activityId, itemKey);
      const nextComment = insertCommentTemplateText(curr?.comment ?? '', templateText);
      return setQuestionFeedback(prev, activityId, itemKey, {
        comment: nextComment,
      });
    });
    setPendingFocusTarget({ kind: 'comment', compositeKey });
  };

  const handleSaveCommentTemplate = (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    const next = addCommentTemplate(commentTemplates, clean);
    setCommentTemplates(next);
    saveTeacherCommentLibrary(next);
    setNewTemplateDraft('');
    setAddingTemplateOpen(false);
    onNotify('Đã lưu vào thư viện nhận xét cá nhân.', 'success');
  };

  const handleRemoveCommentTemplate = (id: string) => {
    const next = removeCommentTemplate(commentTemplates, id);
    setCommentTemplates(next);
    saveTeacherCommentLibrary(next);
  };

  // Resolve active question for right 320px GÓP Ý panel
  const allOpenQuestions = useMemo(() => {
    const list: Array<{
      compositeKey: string;
      activityId: string;
      activityLabel: string;
      itemKey: string;
      itemIdx: number;
      questionLabel: string;
    }> = [];
    orderedActivities.forEach((act, actIdx) => {
      const activityLabel = act.title?.trim() || `Exercise ${actIdx + 1}`;
      if (act.activity_type === 'short_answer') {
        const qs = (act.payload as ShortAnswerPayload).questions ?? [];
        qs.forEach((q, qIdx) => {
          list.push({
            compositeKey: `${act.id}__${q.id}`,
            activityId: act.id,
            activityLabel,
            itemKey: q.id,
            itemIdx: qIdx,
            questionLabel: `Câu ${qIdx + 1}`,
          });
        });
      } else if (act.activity_type === 'writing_project') {
        list.push({
          compositeKey: `${act.id}__project`,
          activityId: act.id,
          activityLabel,
          itemKey: 'project',
          itemIdx: 0,
          questionLabel: 'Bài viết',
        });
      }
    });
    return list;
  }, [orderedActivities]);

  const activePanelTarget = useMemo(() => {
    if (allOpenQuestions.length === 0) return null;
    return (
      allOpenQuestions.find((q) => q.compositeKey === activeQuestionKey) ??
      allOpenQuestions[0]
    );
  }, [allOpenQuestions, activeQuestionKey]);

  const studentPreviewModel = useMemo(() => {
    if (!submission) return null;
    return buildStudentFeedbackPreview({
      studentName: student.name,
      bookTitle,
      sectionTitle: section.title,
      activities: orderedActivities,
      submission,
      feedbackDraft,
      itemNotesDraft,
      manualEvaluations: effectiveManualEvals,
      redoRequired: currentMetaRedo,
    });
  }, [
    submission,
    student.name,
    bookTitle,
    section.title,
    orderedActivities,
    feedbackDraft,
    itemNotesDraft,
    effectiveManualEvals,
    currentMetaRedo,
  ]);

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
    const moreOpen = openMoreMenuKey === compositeKey;
    const correctedVal = qFb?.corrected_sentence ?? '';
    const commentVal = qFb?.comment ?? '';
    const chips = qFb?.error_chips ?? [];
    const itemRedoFlag = Boolean(qFb?.redo_required);
    const hasMarginNote = Boolean(commentVal.trim() || chips.length > 0 || itemRedoFlag);
    const hasCorrectionDiff = Boolean(correctedVal.trim() && correctedVal !== originalText);
    const numLabel = String(itemIdx + 1).padStart(2, '0');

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
        className="fc-paper-question py-4 px-3 -mx-3 sm:px-4 sm:-mx-4 border-t border-[var(--fc-ui-divider)]/75 first:border-t-0 cursor-text"
      >
        {/* Clean single-column paper flow: single number badge + prompt + answer + contextual toolbar */}
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                tabIndex={-1}
                data-reading-q-heading={compositeKey}
                className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-[var(--fc-ui-workspace)] px-1.5 text-[11px] font-bold tabular-nums text-[var(--fc-ui-muted)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--fc-study-primary)]"
              >
                {numLabel}
              </span>
              {labelText ? (
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                  {labelText}
                </span>
              ) : null}
              {statusMeta.graded ? (
                <span
                  className={`fc-studio-check-pop inline-flex items-center gap-1 text-xs font-semibold ${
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
            <div className="flex flex-wrap items-center gap-1.5">
              {hasChapterPassage && studioMode !== 'compare' ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveQuestionKey(compositeKey);
                    switchStudioMode('compare');
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--fc-ui-divider)] bg-white px-2 py-0.5 text-[11px] font-semibold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
                >
                  <BookOpen className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>Mở đoạn sách</span>
                </button>
              ) : null}
              {hasMarginNote ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveQuestionKey(compositeKey);
                    openFeedbackPanelWithLayout();
                    setPendingFocusTarget({ kind: 'comment', compositeKey });
                  }}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[var(--fc-study-pending)]/30 bg-[var(--fc-study-pending-bg)]/70 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--fc-study-pending)] hover:border-[var(--fc-study-pending)]"
                >
                  {itemRedoFlag ? <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" /> : null}
                  <span className="truncate max-w-[200px]">
                    {commentVal.trim() || chips.join(', ') || 'Bắt sửa'}
                  </span>
                </button>
              ) : null}
            </div>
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

          {qFb?.source_citations?.length ? (
            <ReadingCitationLinks citations={qFb.source_citations} source={{ sectionId: section.id, sectionTitle: section.title, bookTitle, contentMarkdown: section.content_markdown ?? '' }} onRemove={citation => onChangeItemNotesDraft(prev => {
              const current = getQuestionFeedback(prev, activityId, itemKey);
              return setQuestionFeedback(prev, activityId, itemKey, { source_citations: (current?.source_citations ?? []).filter(c => readingCitationKey(c) !== readingCitationKey(citation)) });
            })} />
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
                aria-pressed={feedbackPanelOpen && activePanelTarget?.compositeKey === compositeKey}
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
                          privateTerms: [student.name],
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
                            studentId: student.id,
                            source: originalText,
                            target: hasCorrectionDiff ? correctedVal : sampleAnswer || '',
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
      </div>
    );
  };

  const errorChipSummary = useMemo(
    () =>
      buildReadingErrorChipSummary(
        itemNotesDraft,
        allOpenQuestions.map((q) => ({
          activityId: q.activityId,
          itemKey: q.itemKey,
          itemIdx: q.itemIdx,
        }))
      ),
    [itemNotesDraft, allOpenQuestions]
  );

  return (
    <div className={embedded ? 'h-full min-h-0' : `fixed inset-0 z-50 bg-fc-rail/60 backdrop-blur-[2px] flex items-center justify-center ${fullscreen ? 'p-0' : 'p-2 sm:p-5'}`}>
      <div className={embedded
        ? 'flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--fc-ui-paper)]'
        : `bg-[var(--fc-ui-paper)] flex flex-col shadow-2xl border border-[var(--fc-study-control)] overflow-hidden transition-all ${fullscreen ? 'w-full h-full max-w-none rounded-none' : 'w-full max-w-6xl h-[94vh] rounded-3xl'}`}>
        {/* Compact Header — single clean bar (no duplicate title when embedded in TeacherGradingDesk) */}
        <div className={`bg-white border-b border-[var(--fc-ui-divider)] px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0`}>
          <div className="min-w-0 space-y-0.5 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {!embedded ? (
                <h2 className="text-base sm:text-lg font-bold text-[var(--fc-study-text)] truncate">
                  {student.name} · {bookTitle} · {section.title}
                </h2>
              ) : (
                <span className="text-xs font-bold text-[var(--fc-study-text)] truncate">
                  {section.title}
                </span>
              )}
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
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] sm:text-xs text-[var(--fc-ui-muted)]">
                {lifecycleStatus.priorPublishedLabel ? (
                  <span data-testid="reading-prior-published" className="font-medium text-[var(--fc-ui-muted)]">
                    {lifecycleStatus.priorPublishedLabel}
                  </span>
                ) : null}
                {submission.auto_total > 0 ? (
                  <span>
                    TN:{' '}
                    <b className="text-[var(--fc-study-success-ink)] tabular-nums">
                      {submission.auto_score}/{submission.auto_total}
                    </b>
                  </span>
                ) : null}
                {submission.reading_wpm && submission.reading_wpm > 0 ? (
                  <span className="inline-flex items-center gap-1 tabular-nums font-semibold text-[var(--fc-study-text)]">
                    <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                    {submission.reading_wpm} WPM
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
                {allOpenQuestions.length > 0 ? (
                  <span className="hidden xl:inline text-[var(--fc-study-primary)] font-medium">
                    · Bôi đen cụm từ để sửa lỗi
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {/* 3-Mode Studio Switcher */}
            {submission && allOpenQuestions.length > 0 ? (
              <div
                role="tablist"
                aria-label="Chế độ bàn chấm đọc mở rộng"
                className="hidden md:inline-flex items-center rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)] p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={studioMode === 'fast'}
                  onClick={() => switchStudioMode('fast')}
                  className={`min-h-8 rounded-md px-2.5 text-[11px] font-bold transition-colors whitespace-nowrap ${
                    studioMode === 'fast'
                      ? 'bg-white text-[var(--fc-study-primary)] shadow-2xs'
                      : 'text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]'
                  }`}
                >
                  Chấm nhanh
                </button>
                {hasChapterPassage ? (
                  <button
                    type="button"
                    role="tab"
                    data-testid="studio-mode-compare"
                    aria-selected={studioMode === 'compare'}
                    onClick={() => switchStudioMode('compare')}
                    className={`min-h-8 rounded-md px-2.5 text-[11px] font-bold transition-colors whitespace-nowrap ${
                      studioMode === 'compare'
                        ? 'bg-white text-[var(--fc-study-primary)] shadow-2xs'
                        : 'text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]'
                    }`}
                  >
                    Đối chiếu sách
                  </button>
                ) : null}
                <button
                  type="button"
                  role="tab"
                  aria-selected={studioMode === 'deep'}
                  onClick={() => switchStudioMode('deep')}
                  className={`min-h-8 rounded-md px-2.5 text-[11px] font-bold transition-colors whitespace-nowrap ${
                    studioMode === 'deep'
                      ? 'bg-white text-[var(--fc-study-primary)] shadow-2xs'
                      : 'text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]'
                  }`}
                >
                  Chữa chuyên sâu
                </button>
              </div>
            ) : null}

            {/* Only show AI draft grading when open-ended questions exist */}
            {submission && allOpenQuestions.length > 0 ? (
              <button
                type="button"
                disabled={aiGradingLoading || savingReview}
                onClick={() => void handleRunAiDraftGrade()}
                className="fc-button inline-flex min-h-9 items-center gap-1.5 px-2.5 text-xs"
                title="Dùng AI tạo nhận xét & điểm gợi ý cho các câu tự luận (chưa lưu)"
              >
                {aiGradingLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span className="hidden lg:inline">{aiGradingLoading ? 'AI đang chấm...' : 'AI chấm nháp'}</span>
              </button>
            ) : null}

            {submission ? (
              <button
                type="button"
                data-testid="reading-student-preview-btn"
                onClick={() => setStudentPreviewOpen(true)}
                className="hidden sm:inline-flex min-h-9 items-center gap-1.5 rounded-[var(--fc-radius-button)] border border-[var(--fc-study-control)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Xem trước</span>
              </button>
            ) : null}

            {submission && allOpenQuestions.length > 0 ? (
              <button
                ref={feedbackToggleBtnRef}
                type="button"
                data-testid="studio-feedback-toggle"
                aria-expanded={feedbackPanelOpen}
                aria-label={feedbackPanelOpen ? 'Đóng bảng góp ý' : 'Mở bảng góp ý'}
                onClick={() => {
                  if (!feedbackPanelOpen) {
                    openFeedbackPanelWithLayout();
                  } else {
                    setFeedbackPanelOpen(false);
                  }
                }}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-[var(--fc-radius-button)] border px-2.5 text-xs font-semibold whitespace-nowrap ${
                  feedbackPanelOpen
                    ? 'border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                    : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]'
                }`}
              >
                {feedbackPanelOpen ? (
                  <PanelRightClose className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <PanelRightOpen className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Góp ý</span>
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

        {/* 3-Column Studio Body: Optional 45% Chapter Pane + Paper Sheet + Inline 320px GÓP Ý Panel */}
        <div className="relative flex flex-1 min-h-0 min-w-0 overflow-hidden">
          {submission && hasChapterPassage && activePanelTarget && (compact || studioMode === 'compare') && (() => {
            const pane = (
              <TeacherChapterComparisonPane
                key={`${submission.id}:${section.id}`}
                bookTitle={bookTitle}
                sectionTitle={section.title}
                contentMarkdown={section.content_markdown ?? ''}
                sectionId={section.id}
                targetKey={activePanelTarget.compositeKey}
                targetLabel={`${activePanelTarget.activityLabel} · ${activePanelTarget.questionLabel}`}
                existing={getQuestionFeedback(itemNotesDraft, activePanelTarget.activityId, activePanelTarget.itemKey)?.source_citations}
                onBack={() => switchStudioMode(previousMode.current)}
                onAddCitations={handleQuoteChapterCitations}
              />
            );
            return compact ? (
              <dialog ref={reader} aria-label="Đối chiếu sách" onCancel={() => switchStudioMode(previousMode.current)}
                onKeyDown={e => e.stopPropagation()} className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none border-0 p-0">
                <div className="flex h-full flex-col">{pane}</div>
              </dialog>
            ) : <div className="flex w-[37%] max-w-[560px] shrink-0 min-h-0 flex-col">{pane}</div>;
          })()}

          <div
            ref={scrollBodyRef}
            key={submission?.id ?? 'no-sub'}
            style={{
              paddingBottom: Math.max(footerHeight + 24, 96),
              scrollPaddingBottom: footerHeight + 16,
            }}
            className={`fc-studio-switch-fade flex-1 min-w-0 min-h-0 overflow-y-auto px-2.5 py-3 sm:px-5 sm:py-5 space-y-3 clean-scroll ${embedded ? 'lg:px-6' : ''}`}
          >
            {advanceBanner ? (
              <div
                role="status"
                data-testid="reading-advance-banner"
                className="fc-studio-publish-banner max-w-[920px] mx-auto rounded-xl border border-[var(--fc-study-success)]/30 bg-[var(--fc-study-success-bg)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fc-study-success-ink)]"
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
              {/* Fold Student Read Receipt & Zalo Notice into a quiet disclosure */}
              {feedbackReceipt ? (
                <details className="rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3.5 py-2 text-xs">
                  <summary className="cursor-pointer font-semibold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]">
                    Tình trạng đọc của học sinh &amp; thông báo Zalo
                  </summary>
                  <div className="pt-2">
                    <FeedbackReceiptBadge
                      receipt={feedbackReceipt}
                      studentName={student.name}
                      studentPin={student.pin_code}
                      mode="full"
                      onMarkFollowupSeen={onMarkFollowupSeen}
                      onNotify={onNotify}
                    />
                  </div>
                </details>
              ) : null}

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
                            scrollToActivity(actId, { focusFirstQuestion: true });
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
                    privateTerms: [student.name],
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
                        <div className="flex flex-col sm:flex-row sm:flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0 w-full sm:w-auto sm:flex-1 [overflow-wrap:anywhere]">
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
                        <div className="flex flex-col sm:flex-row sm:flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0 w-full sm:w-auto sm:flex-1 [overflow-wrap:anywhere]">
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

                  const isAutoTableType =
                    act.activity_type === 'multi_select' ||
                    act.activity_type === 'true_false' ||
                    act.activity_type === 'multiple_choice' ||
                    act.activity_type === 'inline_choice' ||
                    act.activity_type === 'fill_word_bank' ||
                    act.activity_type === 'matching';

                  return (
                    <section
                      key={act.id}
                      id={`reading-activity-${act.id}`}
                      className="px-4 py-4 sm:px-6 sm:py-5 space-y-3 scroll-mt-4"
                    >
                      {isAutoTableType && act.grading_mode !== 'manual' ? (
                        <TeacherAutoReviewTable
                          activity={act}
                          exerciseLabel={exLabel}
                          value={submission.answers?.[act.id]}
                          falseReasons={normalizeTrueFalseReasonsMap(
                            submission.answers?.[getTrueFalseReasonAnswerKey(act.id)]
                          )}
                        />
                      ) : (
                        <ReadingActivityRenderer
                          activity={act}
                          mode="review"
                          value={submission.answers?.[act.id]}
                          trueFalseReasons={normalizeTrueFalseReasonsMap(
                            submission.answers?.[getTrueFalseReasonAnswerKey(act.id)]
                          )}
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
                      )}

                      {isAutoTableType && act.grading_mode !== 'manual'
                        ? null
                        : renderTeacherReferenceAndManualEvalPanel()}

                      {act.grading_mode !== 'auto' || generalNote.trim()
                        ? renderExerciseGeneralNote()
                        : null}
                    </section>
                  );
                })}

                {/* Deep Feedback Error Breakdown Summary */}
                {studioMode === 'deep' && errorChipSummary.length > 0 ? (
                  <section className="px-5 py-4 sm:px-7 space-y-2 bg-[var(--fc-study-workspace)]/45">
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                      Tổng kết nhóm lỗi bài này
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {errorChipSummary.map((entry) => (
                        <span
                          key={entry.label}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--fc-ui-divider)] bg-white px-2.5 py-1 text-xs font-semibold text-[var(--fc-ui-text)] tabular-nums"
                        >
                          <span>{entry.label}</span>
                          <span className="rounded-full bg-[var(--fc-study-selected)] px-1.5 py-0.2 text-[10px] font-extrabold text-[var(--fc-study-primary)]">
                            {entry.count}
                          </span>
                        </span>
                      ))}
                    </div>
                  </section>
                ) : null}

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
                    placeholder="Nhập nhận xét tổng kết... (⌘+Enter lưu nháp, ⌘+Shift+Enter trả bài)"
                    onSubmitShortcut={() =>
                      void onSaveReview({
                        redoRequired: false,
                        keepPendingPartial: true,
                        manualEvaluations: effectiveManualEvals,
                      })
                    }
                  />
                </section>
              </HighlightVocabContainer>
            </div>
          )}
          </div>

          {/* Right Collapsible GÓP Ý Panel (inline non-dimming on >= 1024px, resizable, slide-over sheet only on < 1024px) */}
          {submission && feedbackPanelOpen && activePanelTarget ? (() => {
            const pActId = activePanelTarget.activityId;
            const pItemKey = activePanelTarget.itemKey;
            const pKey = activePanelTarget.compositeKey;
            const pFb = getQuestionFeedback(itemNotesDraft, pActId, pItemKey, activePanelTarget.itemIdx);
            const pComment = pFb?.comment ?? '';
            const pChips = pFb?.error_chips ?? [];
            const pRedo = Boolean(pFb?.redo_required);

            return (
              <>
                {/* Backdrop ONLY on mobile/tablet (< lg) — 1180px laptop stays bright & readable */}
                <div
                  aria-hidden="true"
                  onClick={() => closeInlineEditorAndRestoreFocus('comment', pKey)}
                  className="fixed inset-0 z-30 bg-[var(--fc-ui-text)]/35 lg:hidden"
                />
                {/* Desktop draggable resize divider */}
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Kéo đổi độ rộng bảng góp ý"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft') setPanelWidthPx((w) => Math.min(460, w + 24));
                    if (e.key === 'ArrowRight') setPanelWidthPx((w) => Math.max(260, w - 24));
                  }}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    const startX = e.clientX;
                    const startW = panelWidthPx;
                    const onMove = (ev: PointerEvent) => {
                      setPanelWidthPx(Math.max(260, Math.min(460, startW + (startX - ev.clientX))));
                    };
                    const onUp = () => {
                      window.removeEventListener('pointermove', onMove);
                      window.removeEventListener('pointerup', onUp);
                    };
                    window.addEventListener('pointermove', onMove);
                    window.addEventListener('pointerup', onUp);
                  }}
                  className="hidden lg:block w-1.5 shrink-0 cursor-col-resize bg-transparent hover:bg-[var(--fc-study-selected)] border-l border-[var(--fc-ui-divider)] transition-colors"
                />
                <aside
                  ref={feedbackPanelRef}
                  style={{ '--studio-panel-w': `${panelWidthPx}px` } as React.CSSProperties}
                  data-testid="studio-feedback-panel"
                  aria-label={`Nhận xét bên lề ${activePanelTarget.questionLabel}`}
                  className="fc-studio-panel-enter fixed inset-y-0 right-0 z-40 flex w-[min(320px,92vw)] shrink-0 flex-col border-l border-[var(--fc-ui-divider)] bg-white shadow-2xl lg:static lg:z-auto lg:w-[var(--studio-panel-w)] lg:shadow-none min-h-0"
                >
                  <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--fc-ui-divider)] px-4 py-3">
                    <div className="min-w-0">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-text)]">
                        Góp ý
                      </h3>
                      <p className="truncate text-[11px] font-medium text-[var(--fc-ui-muted)]">
                        {activePanelTarget.activityLabel} · {activePanelTarget.questionLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Đóng bảng Góp ý"
                      onClick={() => {
                        setFeedbackPanelOpen(false);
                        feedbackToggleBtnRef.current?.focus({ preventScroll: true });
                      }}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)] hover:text-[var(--fc-ui-text)]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-3.5 clean-scroll">
                    {hasChapterPassage && studioMode !== 'compare' && (
                      <button type="button" onClick={() => switchStudioMode('compare')}
                        className="flex w-full min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--fc-study-selected)] text-sm font-semibold text-[var(--fc-study-primary)]">
                        <BookOpen size={16} /> Mở đoạn sách
                      </button>
                    )}
                    {pFb?.source_citations?.length ? <ReadingCitationLinks citations={pFb.source_citations} source={{ sectionId: section.id, sectionTitle: section.title, bookTitle, contentMarkdown: section.content_markdown ?? '' }} onRemove={citation => onChangeItemNotesDraft(prev => {
                      const current = getQuestionFeedback(prev, pActId, pItemKey);
                      return setQuestionFeedback(prev, pActId, pItemKey, { source_citations: (current?.source_citations ?? []).filter(c => readingCitationKey(c) !== readingCitationKey(citation)) });
                    })} /> : null}

                    {lastQuote?.key === submission.id + pKey && pFb?.source_citations?.some(c => lastQuote.keys.has(readingCitationKey(c))) && (
                      <div role="status" className="flex items-center justify-between gap-2 text-sm text-[var(--fc-study-success-ink)]">
                        Đã thêm dẫn chứng
                        <button type="button" className="min-h-11 font-bold underline" onClick={() => {
                          onChangeItemNotesDraft(prev => {
                            const current = getQuestionFeedback(prev, pActId, pItemKey);
                            return setQuestionFeedback(prev, pActId, pItemKey, {
                              source_citations: current?.source_citations?.filter(c => !lastQuote.keys.has(readingCitationKey(c))),
                            });
                          });
                          setLastQuote(null);
                          setPendingFocusTarget({ kind: 'comment', compositeKey: pKey });
                        }}>Hoàn tác</button>
                      </div>
                    )}
                    {/* 1. Comment Box */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                        Nhận xét ({activePanelTarget.questionLabel})
                      </label>
                      <AutoGrowFeedbackBox
                        minHeightPx={96}
                        value={pComment}
                        ariaLabel={`Nhận xét ${activePanelTarget.questionLabel}`}
                        dataAttrs={{ 'data-studio-comment-input': 'true', 'data-reading-comment-input': pKey }}
                        onChange={(nextVal) =>
                          onChangeItemNotesDraft((prev) =>
                            setQuestionFeedback(prev, pActId, pItemKey, { comment: nextVal })
                          )
                        }
                        placeholder="Viết nhận xét cho học sinh…"
                        onEscape={() => closeInlineEditorAndRestoreFocus('comment', pKey)}
                        onSubmitShortcut={() =>
                          void onSaveReview({
                            redoRequired: false,
                            keepPendingPartial: true,
                            manualEvaluations: effectiveManualEvals,
                          })
                        }
                      />
                    </div>

                    {/* 2. Collapsible Personal Comment Library */}
                    <details data-testid="teacher-comment-library" className="group border-t border-[var(--fc-ui-divider)] pt-2.5">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]">
                        <span>+ Mẫu nhận xét ({commentTemplates.length})</span>
                        <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
                      </summary>
                      <div className="mt-2 space-y-2">
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              if (pComment.trim() && !addingTemplateOpen) {
                                setNewTemplateDraft(pComment.trim());
                              }
                              setAddingTemplateOpen((v) => !v);
                            }}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                            <span>Lưu mẫu mới</span>
                          </button>
                        </div>

                        {addingTemplateOpen ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleSaveCommentTemplate(newTemplateDraft);
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={newTemplateDraft}
                              onChange={(e) => setNewTemplateDraft(e.target.value)}
                              placeholder="Nhập mẫu nhận xét mới..."
                              aria-label="Nội dung mẫu nhận xét mới"
                              className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs text-[var(--fc-ui-text)] focus:border-[var(--fc-study-primary)] focus:outline-none"
                            />
                            <button
                              type="submit"
                              className="inline-flex h-9 shrink-0 items-center rounded-lg bg-[var(--fc-study-primary)] px-2.5 text-xs font-bold text-white"
                            >
                              Lưu
                            </button>
                          </form>
                        ) : null}

                        <ul className="space-y-1">
                          {commentTemplates.map((tpl) => (
                            <li key={tpl.id} className="group/item flex items-stretch gap-1">
                              <button
                                type="button"
                                onClick={() => handleInsertCommentTemplate(tpl.text)}
                                className="min-h-8 flex-1 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/60 px-2.5 py-1.5 text-left text-xs leading-snug text-[var(--fc-ui-text)] hover:border-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]/60 transition-colors"
                              >
                                {tpl.text}
                              </button>
                              {!tpl.isDefault ? (
                                <button
                                  type="button"
                                  aria-label={`Xóa mẫu: ${tpl.text}`}
                                  onClick={() => handleRemoveCommentTemplate(tpl.id)}
                                  className="inline-flex w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:border-[var(--fc-study-error)] hover:text-[var(--fc-study-error)]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </details>

                    {/* 3. Collapsible Error Chips */}
                    <details open={pChips.length > 0 || undefined} className="group border-t border-[var(--fc-ui-divider)] pt-2.5">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]">
                        <span>+ Nhãn lỗi{pChips.length > 0 ? ` (${pChips.length})` : ''}</span>
                        <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
                      </summary>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {READING_ERROR_CHIPS.map((chip) => {
                          const active = pChips.includes(chip.label);
                          return (
                            <button
                              key={chip.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() =>
                                handleChipClick(pActId, pItemKey, chip.label, chip.quickComment)
                              }
                              className={`min-h-8 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                                active
                                  ? chip.tone === 'praise'
                                    ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                                    : 'bg-[var(--fc-study-text)] text-white border-[var(--fc-study-text)]'
                                  : chip.tone === 'praise'
                                    ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/30'
                                    : 'bg-white text-[var(--fc-ui-text)] border-[var(--fc-ui-divider)] hover:border-[var(--fc-study-primary)]'
                              }`}
                            >
                              {chip.label}
                            </button>
                          );
                        })}
                      </div>
                    </details>

                    {/* 4. Mandatory Redo toggle */}
                    <label className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/50 px-3 py-2 text-xs font-semibold text-[var(--fc-ui-text)]">
                      <span>Bắt học sinh sửa lại câu này</span>
                      <input
                        type="checkbox"
                        checked={pRedo}
                        onChange={(e) =>
                          onChangeItemNotesDraft((prev) =>
                            setQuestionFeedback(prev, pActId, pItemKey, {
                              redo_required: e.target.checked,
                            })
                          )
                        }
                      />
                    </label>
                    <p className="text-[11px] text-[var(--fc-ui-muted)]">
                      Điểm và đánh giá của <strong>{activePanelTarget.activityLabel}</strong> nằm ngay cuối phần đó để tránh nhập nhầm.
                    </p>
                  </div>
                </aside>
              </>
            );
          })() : null}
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

        {/* Sticky 64px Footer Actions */}
        {submission ? (
          <div className={`bg-white border-t border-[var(--fc-ui-divider)] px-3 sm:px-5 py-2 space-y-1.5 ${embedded ? 'lg:px-6' : ''}`}>
            {embeddedSaveStatus ? (
              <div className="flex w-full min-w-0 items-center justify-between gap-2">
                <p role="status" aria-atomic="true" data-testid="reading-grade-save-status"
                  data-state={embeddedSaveStatus.tone}
                  className={`flex min-w-0 items-center gap-1.5 text-[11px] sm:text-xs leading-snug [overflow-wrap:anywhere] ${
                    embeddedSaveStatus.tone === 'caution' ? 'text-[var(--fc-study-pending)]'
                      : embeddedSaveStatus.tone === 'confirmed' ? 'text-[var(--fc-study-success)]' : 'text-[var(--fc-ui-muted)]'
                  }`}>
                  {embeddedSaveStatus.tone === 'pending'
                    ? <Loader2 className="fc-studio-draft-icon h-3.5 w-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
                    : embeddedSaveStatus.tone === 'confirmed' || embeddedSaveStatus.tone === 'local'
                      ? <CheckCircle2 className="fc-studio-draft-icon h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      : <Clock className="fc-studio-draft-icon h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  <span className="truncate sm:whitespace-normal">{embeddedSaveStatus.text}</span>
                </p>
                {onDiscardEmbeddedDraft ? (
                  <button type="button" disabled={savingReview} onClick={onDiscardEmbeddedDraft}
                    className="fc-link shrink-0 px-1 text-[11px] sm:text-xs">
                    Hủy nháp
                  </button>
                ) : null}
              </div>
            ) : null}

            {/* Mobile: 1 actionable primary button (Đến phần còn thiếu when incomplete!) + 1 Thêm menu */}
            <div data-testid="reading-mobile-action-bar" className="flex sm:hidden items-center gap-2 min-h-[48px]">
              {liveAudit && liveAudit.ungradedOpenCount > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    const firstId = liveAudit.ungradedActivityIds[0];
                    if (firstId) {
                      const act = orderedActivities.find((a) => a.id === firstId);
                      const qKey = getFirstQuestionCompositeKey(act);
                      if (qKey) setActiveQuestionKey(qKey);
                      scrollToActivity(firstId, { focusFirstQuestion: true });
                    }
                  }}
                  className="inline-flex min-h-11 flex-1 min-w-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--fc-study-pending)] px-3 text-xs font-bold text-white truncate"
                >
                  <span className="truncate">Đến phần còn thiếu ({liveAudit.ungradedOpenCount})</span>
                </button>
              ) : allowSaveNext ? (
                <button
                  type="button"
                  disabled={savingReview || Boolean(firstInvalidScoreActId)}
                  onClick={() => {
                    if (firstInvalidScoreActId) {
                      focusInvalidScore(firstInvalidScoreActId);
                      return;
                    }
                    void onSaveReview({ advance: true, manualEvaluations: effectiveManualEvals });
                  }}
                  className="inline-flex min-h-11 flex-1 min-w-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--fc-study-primary)] px-3 text-xs font-bold text-white disabled:opacity-50 truncate"
                >
                  <span className="truncate">Trả bài &amp; mở bài tiếp</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={savingReview || Boolean(firstInvalidScoreActId)}
                  onClick={handleTriggerCompleteSave}
                  className="inline-flex min-h-11 flex-1 min-w-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--fc-study-primary)] px-3 text-xs font-bold text-white disabled:opacity-50 truncate"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{savingReview ? 'Đang trả bài...' : 'Trả bài'}</span>
                </button>
              )}

              <details ref={mobileFooterDetailsRef} data-escape-disclosure className="relative shrink-0">
                <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]">
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  <span>Thêm</span>
                </summary>
                <div className="fc-popover absolute bottom-full right-0 z-30 mb-2 w-64 max-w-[calc(100vw-1.5rem)] space-y-1 p-2">
                  <button
                    type="button"
                    className="fc-button w-full px-2.5 text-left text-xs"
                    disabled={savingReview || Boolean(firstInvalidScoreActId)}
                    onClick={() => {
                      if (mobileFooterDetailsRef.current) mobileFooterDetailsRef.current.open = false;
                      void onSaveReview({
                        redoRequired: false,
                        keepPendingPartial: true,
                        manualEvaluations: effectiveManualEvals,
                      });
                    }}
                  >
                    Lưu tạm (chưa gửi HS)
                  </button>
                  <button
                    type="button"
                    className="fc-button w-full px-2.5 text-left text-xs"
                    onClick={() => {
                      if (mobileFooterDetailsRef.current) mobileFooterDetailsRef.current.open = false;
                      setStudentPreviewOpen(true);
                    }}
                  >
                    Xem trước góc nhìn HS
                  </button>
                  {allowSaveNext ? (
                    <button
                      type="button"
                      className="fc-button w-full px-2.5 text-left text-xs"
                      disabled={savingReview || Boolean(firstInvalidScoreActId)}
                      onClick={() => {
                        if (mobileFooterDetailsRef.current) mobileFooterDetailsRef.current.open = false;
                        handleTriggerCompleteSave();
                      }}
                    >
                      Hoàn tất chấm &amp; Gửi phản hồi
                    </button>
                  ) : null}
                  {hasPrevInQueue ? (
                    <button
                      type="button"
                      className="fc-button w-full px-2.5 text-left text-xs"
                      onClick={() => {
                        if (mobileFooterDetailsRef.current) mobileFooterDetailsRef.current.open = false;
                        onNavigatePrev();
                      }}
                    >
                      ← Bài trước
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="fc-button w-full px-2.5 text-left text-xs"
                    onClick={() => {
                      if (mobileFooterDetailsRef.current) mobileFooterDetailsRef.current.open = false;
                      handleCopyStructuredZalo();
                    }}
                  >
                    Copy phiếu nhận xét gửi Zalo
                  </button>
                  <button
                    type="button"
                    className="fc-button w-full px-2.5 text-left text-xs"
                    disabled={savingReview || Boolean(firstInvalidScoreActId)}
                    onClick={() => {
                      if (mobileFooterDetailsRef.current) mobileFooterDetailsRef.current.open = false;
                      void onSaveReview({
                        redoRequired: true,
                        manualEvaluations: effectiveManualEvals,
                      });
                    }}
                  >
                    Yêu cầu HS sửa lại câu sai
                  </button>
                </div>
              </details>
            </div>

            {/* Desktop single-row 56px action bar */}
            <div data-testid="reading-desktop-action-bar" className="hidden sm:flex min-h-[44px] flex-nowrap items-center justify-between gap-2 overflow-x-auto">
              <div className="flex items-center gap-1.5 min-w-0 shrink-0">
                <button
                  type="button"
                  disabled={!hasPrevInQueue || savingReview}
                  onClick={onNavigatePrev}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] disabled:opacity-40 whitespace-nowrap"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Bài trước</span>
                </button>

                {hasNextPendingInQueue ? (
                  <button
                    type="button"
                    disabled={savingReview}
                    onClick={onNavigateNextPending}
                    className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-2.5 text-xs font-semibold text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)] hover:text-[var(--fc-ui-text)] disabled:opacity-40 whitespace-nowrap"
                    title="Chuyển sang bài tiếp theo và giữ bản nháp hiện tại"
                  >
                    <span>Bỏ qua</span>
                  </button>
                ) : null}

                <details className="relative min-w-0">
                  <summary className="fc-button flex min-h-9 min-w-0 cursor-pointer list-none items-center gap-1 px-2.5 text-xs whitespace-nowrap">
                    <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
                    <span>Thêm</span>
                  </summary>
                  <div className="fc-popover absolute bottom-full left-0 z-20 mb-2 w-64 max-w-[calc(100vw-1.5rem)] space-y-1 p-2">
                    <p className="px-2 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                      Chỉ sao chép (không gửi HS)
                    </p>
                    <button type="button" className="fc-button w-full px-2 text-left text-xs" onClick={handleCopyStructuredZalo}>
                      Copy phiếu nhận xét gửi Zalo
                    </button>
                    <div className="my-1 border-t border-[var(--fc-ui-divider)]" />
                    <p className="px-2 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--fc-study-pending)]">
                      Công bố &amp; gửi cho học sinh
                    </p>
                    <button type="button" className="fc-button w-full px-2 text-left text-xs" disabled={savingReview || Boolean(firstInvalidScoreActId)}
                      onClick={() => void onSaveReview({ redoRequired: true, manualEvaluations: effectiveManualEvals })}>
                      Yêu cầu HS sửa lại câu sai
                    </button>
                    <button type="button" className="fc-button w-full px-2 text-left text-xs" disabled={savingReview || Boolean(firstInvalidScoreActId)}
                      onClick={() => void onSaveReview({ redoRequired: true, copyZalo: true, advance: Boolean(allowSaveNext), manualEvaluations: effectiveManualEvals })}>
                      {allowSaveNext ? 'Yêu cầu sửa lại + Copy Zalo → Bài tiếp' : 'Yêu cầu sửa lại + Copy Zalo'}
                    </button>
                  </div>
                </details>

                {liveAudit && liveAudit.ungradedOpenCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      const firstId = liveAudit.ungradedActivityIds[0];
                      if (firstId) {
                        const act = orderedActivities.find((a) => a.id === firstId);
                        const qKey = getFirstQuestionCompositeKey(act);
                        if (qKey) setActiveQuestionKey(qKey);
                        scrollToActivity(firstId, { focusFirstQuestion: true });
                      }
                    }}
                    className="hidden xl:inline-flex items-center rounded-full bg-[var(--fc-study-pending-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--fc-study-pending)] hover:brightness-95 whitespace-nowrap"
                  >
                    {liveAudit.ungradedOpenCount} phần chưa chấm
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="reading-save-draft-btn"
                  disabled={savingReview || Boolean(firstInvalidScoreActId)}
                  onClick={() =>
                    void onSaveReview({
                      redoRequired: false,
                      keepPendingPartial: true,
                      manualEvaluations: effectiveManualEvals,
                    })
                  }
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--fc-study-control)] bg-white px-3 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] disabled:opacity-50 whitespace-nowrap"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Lưu nháp</span>
                </button>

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
                    className={embedded ? 'fc-button min-h-9 px-3 text-xs font-bold whitespace-nowrap' : 'min-h-9 rounded-xl bg-[var(--fc-study-primary)] px-3.5 text-xs font-bold text-white disabled:opacity-50 whitespace-nowrap'}
                    onClick={() => {
                      if (firstInvalidScoreActId) {
                        focusInvalidScore(firstInvalidScoreActId);
                        return;
                      }
                      void onSaveReview({ advance: true, manualEvaluations: effectiveManualEvals });
                    }}
                  >
                    Trả bài &amp; mở bài tiếp
                  </button>
                ) : null}

                <button
                  ref={completeBtnRef}
                  type="button"
                  disabled={savingReview || Boolean(firstInvalidScoreActId)}
                  onClick={handleTriggerCompleteSave}
                  data-variant={embedded ? (allowSaveNext ? undefined : 'accent') : undefined}
                  className={embedded
                    ? 'fc-button min-h-9 inline-flex items-center gap-1.5 px-3 text-xs whitespace-nowrap'
                    : 'inline-flex min-h-9 items-center gap-1.5 px-3.5 rounded-xl bg-[var(--fc-study-success)] hover:brightness-110 text-xs font-bold text-white shadow-sm disabled:opacity-50 whitespace-nowrap'}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{savingReview ? 'Đang trả bài...' : 'Trả bài'}</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}
        </div>
      </div>

      {studentPreviewModel ? (
        <StudentFeedbackPreviewModal
          open={studentPreviewOpen}
          preview={studentPreviewModel}
          citationSource={{ sectionId: section.id, sectionTitle: section.title, bookTitle, contentMarkdown: section.content_markdown ?? '' }}
          canPublish={!firstInvalidScoreActId}
          missingPartTitles={liveAudit?.ungradedPartTitles ?? []}
          saving={savingReview}
          onClose={() => setStudentPreviewOpen(false)}
          onJumpToMissing={() => {
            setStudentPreviewOpen(false);
            const firstId = liveAudit?.ungradedActivityIds[0];
            if (firstId) {
              const act = orderedActivities.find((a) => a.id === firstId);
              const qKey = getFirstQuestionCompositeKey(act);
              if (qKey) setActiveQuestionKey(qKey);
              scrollToActivity(firstId, { focusFirstQuestion: true });
            }
          }}
          onPublish={() => {
            setStudentPreviewOpen(false);
            handleTriggerCompleteSave();
          }}
        />
      ) : null}

      {paraphraseEvidence ? (
        <QuickParaphraseExtractorDrawer
          evidence={paraphraseEvidence}
          onClose={() => setParaphraseEvidence(null)}
        />
      ) : null}
    </div>
  );
};
