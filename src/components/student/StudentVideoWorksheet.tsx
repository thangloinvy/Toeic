import { useInstructionLanguage } from '../shared/ExerciseInstruction';
import { TrueFalseResponse } from '../shared/TrueFalseResponse';
import { formatVideoChoice, submittedVideoAnswer, videoAnswerComplete, videoChoice, videoPrompt } from '../../utils/videoTrueFalse';
import { MascotSuccessCheer } from '../mascots/MascotSuccessCheer';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ListChecks,
  Minus,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  videoWorksheetService,
  VideoWorksheetAccessDenied,
  VideoWorksheetDisplayChanged,
  VIDEO_WORKSHEET_DEMO_STORAGE_KEY,
} from '../../services/modules/videoWorksheetService';
import {
  VIDEO_WORKSHEET_LIMITS,
  type StudentVideoWorksheetGrading,
  type StudentVideoWorksheetItem,
  type StudentVideoWorksheetQuestionResult,
  type VideoWorksheetSubmission,
} from '../../types/videoWorksheet';
import {
  clearVideoWorksheetDrafts,
  preferredVideoWorksheetRevision,
  readVideoWorksheetDraft,
  storeVideoWorksheetDraft,
} from '../../utils/studentVideoWorksheetDraft';
import {
  buildStudentVideoTemplateModel,
  parseSelectedReasons,
  resolveSelectedChoiceOption,
  toggleReasonSelection,
  type StudentVideoTemplateBlock,
} from '../../utils/studentVideoWorksheetTemplate';
import { VideoWorksheetMarkdown } from '../shared/video-worksheet/VideoWorksheetMarkdown';
import { WordDiffComparison } from '../reading/WordDiffComparison';
import { formatVideoTimestamp } from '../../utils/videoWorksheetStudioModel';
import {
  buildWorksheetAuthorLayout,
  resolveWorksheetInlineAnswers,
  type InlineAnswerLayout,
  type InlineAnswerSlot,
} from '../../utils/videoWorksheetInlineAnswers';
import { resolveVideoWorksheetMedia } from '../../utils/videoWorksheetMedia';
import { StudentVideoPlayer } from './StudentVideoPlayer';
import './student-video-worksheet.css';

interface StudentVideoWorksheetProps {
  studentId: string;
  assignmentId: string;
  onExit: () => void;
  onSubmitted: (submission: VideoWorksheetSubmission) => void;
}

async function resolveAssignmentLayout(assignment: StudentVideoWorksheetItem['assignment']) {
  if (assignment.numbered_revision) {
    const authored = buildWorksheetAuthorLayout(assignment.instructions);
    if (authored.kind !== 'inline' || authored.layout.count !== assignment.questions.length) {
      throw new Error('Invalid worksheet revision layout');
    }
    return authored.layout;
  }
  return resolveWorksheetInlineAnswers(assignment.instructions, assignment.questions);
}

type WorksheetPublication = {
  revision: number;
  instructions: string;
  guidance: string;
  layout: InlineAnswerLayout | null;
  hidden?: number[];
};

function checkedHidden(hidden: unknown, count: number): number[] | undefined {
  if (hidden === undefined) return undefined;
  if (
    !Array.isArray(hidden) ||
    hidden.length >= count ||
    new Set(hidden).size !== hidden.length ||
    hidden.some((index) => !Number.isInteger(index) || index < 0 || index >= count)
  ) {
    throw new Error('Invalid worksheet visibility');
  }
  return hidden;
}

async function readPublication(
  studentId: string,
  assignment: StudentVideoWorksheetItem['assignment'],
  seen: number,
  controller: AbortController
): Promise<WorksheetPublication | null | undefined> {
  const timeout = window.setTimeout(() => controller.abort(), 6_000);
  try {
    const update = await videoWorksheetService.getStudentCurrentMarkdown(
      studentId,
      assignment.id,
      seen,
      controller.signal
    );
    if (update === null) return undefined;
    if (
      update.assignment_id !== assignment.id ||
      update.class_id !== assignment.class_id ||
      !Number.isSafeInteger(update.revision) ||
      update.revision < seen
    ) {
      throw new Error('Unexpected worksheet display');
    }
    if (!update.content && update.revision === seen) return null;
    if (
      !update.content ||
      typeof update.content.instructions !== 'string' ||
      typeof update.content.teacher_guidance !== 'string' ||
      typeof update.content.numbered_revision !== 'boolean'
    ) {
      throw new Error('Invalid worksheet display');
    }
    const layout = await resolveAssignmentLayout({
      ...assignment,
      ...update.content,
      revision: update.revision,
    });
    return {
      revision: update.revision,
      instructions: update.content.instructions,
      guidance: update.content.teacher_guidance,
      layout,
      hidden: checkedHidden(update.content.hidden_answer_indexes, assignment.questions.length),
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

export function StudentVideoWorksheet({
  studentId,
  assignmentId,
  onExit,
  onSubmitted,
}: StudentVideoWorksheetProps) {
  const [item, setItem] = useState<StudentVideoWorksheetItem | null>(null);
  const [inlineAnswers, setInlineAnswers] = useState<InlineAnswerLayout | null>(null);
  const [publication, setPublication] = useState<WorksheetPublication | null>(null);
  const [publicationWarning, setPublicationWarning] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const publicationRef = useRef<WorksheetPublication | null>(null);
  const itemRef = useRef<StudentVideoWorksheetItem | null>(null);
  itemRef.current = item;
  const formRef = useRef<HTMLFormElement>(null);
  const focusSnapshot = useRef<{
    original: HTMLTextAreaElement;
    start: number;
    end: number;
    direction: 'forward' | 'backward' | 'none';
  } | null>(null);
  const refreshPublication = useRef<(force?: boolean) => void>(() => undefined);
  const [answers, setAnswers] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const [cheerReceiptId, setCheerReceiptId] = useState<string | null>(null);
  const [submitFailed, setSubmitFailed] = useState(false);
  const [displayChanged, setDisplayChanged] = useState(false);
  const [exitPrompt, setExitPrompt] = useState(false);
  const [draftInTab, setDraftInTab] = useState(false);
  const [recoveredEarlier, setRecoveredEarlier] = useState(false);
  const [grading, setGrading] = useState<StudentVideoWorksheetGrading | null>(null);

  // Template UI states
  const [activeStageIdx, setActiveStageIdx] = useState(0);
  const { lang, vi, toggle } = useInstructionLanguage();
  const [listeningPass, setListeningPass] = useState<'2b' | '2c'>('2b');
  const [expanded2bSlot, setExpanded2bSlot] = useState<number | null>(null);
  const [customReasonOpen, setCustomReasonOpen] = useState<Record<number, boolean>>({});
  const [qMapOpen, setQMapOpen] = useState(false);
  const [focusedSlot, setFocusedSlot] = useState<number | null>(null);
  const [jumpRequest, setJumpRequest] = useState(0);
  const [videoFocusMode, setVideoFocusMode] = useState(false);
  const [seekRequest, setSeekRequest] = useState<{ seconds: number; nonce: number } | null>(null);

  const mounted = useRef(false);
  const exitTrigger = useRef<HTMLButtonElement>(null);
  const continueAnswering = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const receipt = useRef<HTMLHeadingElement>(null);
  const answersHeading = useRef<HTMLHeadingElement>(null);
  const qMapRef = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  const pendingFocusSlot = useRef<number | null>(null);

  const pinnedRevision = item?.assignment.revision ?? 1;
  const latest = publication && publication.revision > pinnedRevision ? publication : null;
  const displayRevision = latest?.revision ?? pinnedRevision;
  const displayHidden = latest ? latest.hidden : item?.assignment.hidden_answer_indexes;
  const hiddenIndexes = useMemo(() => new Set(displayHidden ?? []), [displayHidden]);
  const visibleCount = (item?.assignment.questions.length ?? 0) - hiddenIndexes.size;
  const complete = useMemo(() => answers.map((answer, i) =>
    videoAnswerComplete(item?.assignment.questions[i] ?? '', answer)), [item?.assignment.questions, answers]);
  const answeredCount = complete.filter((done, i) => done && !hiddenIndexes.has(i)).length;
  const dirty = !item?.submission && answers.some((answer) => answer.length > 0);

  const displaySource = latest?.instructions ?? item?.assignment.instructions ?? '';
  const displayGuidance = latest?.guidance ?? item?.assignment.teacher_guidance ?? '';
  const displayLayout = latest ? latest.layout : inlineAnswers;
  const separateReceipt = Boolean(item?.submission && (latest || hiddenIndexes.size));
  const historicalLabels = useMemo(
    () =>
      new Map(
        Array.from(inlineAnswers?.slots.values() ?? [])
          .flat()
          .map((slot) => [slot.index, slot.label] as const)
      ),
    [inlineAnswers]
  );

  const template = useMemo(
    () =>
      buildStudentVideoTemplateModel({
        instructions: displaySource,
        teacherGuidance: displayGuidance,
        layout: separateReceipt ? null : displayLayout,
        questions: item?.assignment.questions ?? [],
        hiddenIndexes: item?.submission ? undefined : displayHidden,
      }),
    [displaySource, displayGuidance, separateReceipt, displayLayout, item?.assignment.questions, item?.submission, displayHidden]
  );

  const useTemplate = Boolean(template.isStructuredTemplate && !separateReceipt && item &&
    !item.assignment.questions.some(q => videoPrompt(q).type));
  const media = useMemo(() => resolveVideoWorksheetMedia(item?.assignment.video_url), [item?.assignment.video_url]);
  const questionOrder = useMemo(() => {
    const slots = useTemplate
      ? template.orderedSlotIndexes
      : (item?.assignment.questions ?? []).map((_, i) => i);
    return Array.from(new Set(slots)).filter((i) => !hiddenIndexes.has(i));
  }, [useTemplate, template.orderedSlotIndexes, item?.assignment.questions, hiddenIndexes]);
  const currentSlot = focusedSlot !== null && questionOrder.includes(focusedSlot)
    ? focusedSlot
    : questionOrder[0];
  const currentPosition = questionOrder.indexOf(currentSlot);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Initialize default expanded 2b entity on load
  useEffect(() => {
    if (template.listening2bSlotIndexes.length > 0 && expanded2bSlot === null) {
      setExpanded2bSlot(template.listening2bSlotIndexes[0]);
    }
  }, [template.listening2bSlotIndexes, expanded2bSlot]);

  // Execute pending focus jump after stage/pass/accordion switches render
  useEffect(() => {
    const slot = pendingFocusSlot.current;
    if (slot === null) return;
    pendingFocusSlot.current = null;
    window.requestAnimationFrame(() => {
      const target =
        document.getElementById(`worksheet-answer-${slot}`) ??
        document.getElementById(`worksheet-slot-trigger-${slot}`) ??
        document.getElementById(`worksheet-choice-${slot}`);
      if (target) {
        target.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('fc-reduce-motion') ? 'auto' : 'smooth' });
        (target.querySelector<HTMLElement>('textarea, button') ?? target).focus({ preventScroll: true });
      }
    });
  }, [activeStageIdx, listeningPass, expanded2bSlot, jumpRequest]);

  // Close Question Map on Escape or outside click
  useEffect(() => {
    if (!qMapOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQMapOpen(false);
        document.querySelector<HTMLButtonElement>('[data-testid="video-question-map-trigger"]')?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (qMapRef.current && !qMapRef.current.contains(e.target as Node)) {
        const trigger = document.querySelector('[data-testid="video-question-map-trigger"]');
        if (trigger?.contains(e.target as Node)) return;
        setQMapOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [qMapOpen]);

  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    const preferred = preferredVideoWorksheetRevision(studentId, assignmentId);
    videoWorksheetService
      .getStudent(studentId, assignmentId, preferred)
      .then(async (record) => {
        if (!current) return;
        const revision = record.assignment.revision ?? 1;
        if (!record.submission && preferred !== undefined && preferred !== revision) {
          throw new Error('Unexpected worksheet revision');
        }
        if (
          record.assignment.id !== assignmentId ||
          (record.submission &&
            (record.submission.assignment_id !== assignmentId ||
              record.submission.student_id !== studentId ||
              (record.submission.revision ?? 1) !== revision))
        ) {
          throw new Error('Unexpected worksheet receipt');
        }
        checkedHidden(record.assignment.hidden_answer_indexes, record.assignment.questions.length);
        const layout = await resolveAssignmentLayout(record.assignment);
        if (!current) return;
        try {
          const currentDisplay = await readPublication(studentId, record.assignment, revision, controller);
          if (!current) return;
          publicationRef.current = currentDisplay ?? null;
          setPublication(currentDisplay ?? null);
          setPublicationWarning(false);
        } catch (error) {
          if (!current) return;
          if (error instanceof VideoWorksheetAccessDenied) throw error;
          setPublicationWarning(true);
        }
        if (!current) return;
        setInlineAnswers(layout);
        setItem(record);
        if (record.submission) clearVideoWorksheetDrafts(studentId, assignmentId);
        const draft = record.submission
          ? null
          : readVideoWorksheetDraft(studentId, assignmentId, record.assignment.questions, revision);
        setDraftInTab(draft !== null);
        setAnswers(record.assignment.questions.map((_, i) => record.submission?.answers[i] ?? draft?.[i] ?? ''));
      })
      .catch(() => {
        if (current) setLoadFailed(true);
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [studentId, assignmentId, attempt]);

  const hasItem = Boolean(item);
  const hasSubmission = Boolean(item?.submission);
  useEffect(() => {
    if (!hasItem) return;
    let disposed = false;
    let timer: number | undefined;
    let controller: AbortController | undefined;
    let lastStarted = 0;

    const schedule = (delay = 8_000 + Math.random() * 4_000) => {
      window.clearTimeout(timer);
      if (!disposed && document.visibilityState === 'visible') {
        timer = window.setTimeout(() => {
          void refresh();
        }, delay);
      }
    };

    async function refresh(force = false) {
      if (disposed || controller || document.visibilityState !== 'visible') return;
      if (!force && !navigator.onLine) {
        schedule();
        return;
      }
      const untilNext = 1_500 - (Date.now() - lastStarted);
      if (!force && untilNext > 0) {
        schedule(untilNext);
        return;
      }
      const assignment = itemRef.current?.assignment;
      if (!assignment) return;
      const baseline = assignment.revision ?? 1;
      const seen = Math.max(baseline, publicationRef.current?.revision ?? 1);
      controller = new AbortController();
      lastStarted = Date.now();
      try {
        const update = await readPublication(studentId, assignment, seen, controller);
        if (disposed || update === undefined) return;
        setPublicationWarning(false);
        setAccessDenied(false);
        if (!update || update.revision <= seen) return;
        const focused = document.activeElement;
        if (focused instanceof HTMLTextAreaElement && formRef.current?.contains(focused)) {
          focusSnapshot.current = {
            original: focused,
            start: focused.selectionStart,
            end: focused.selectionEnd,
            direction: focused.selectionDirection ?? 'none',
          };
        }
        publicationRef.current = update;
        setPublication(update);
      } catch (error) {
        if (disposed) return;
        if (error instanceof VideoWorksheetAccessDenied) setAccessDenied(true);
        else setPublicationWarning(true);
      } finally {
        controller = undefined;
        schedule();
      }
    }

    const wake = () => {
      if (document.visibilityState === 'visible') void refresh();
      else window.clearTimeout(timer);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === VIDEO_WORKSHEET_DEMO_STORAGE_KEY) void refresh(true);
    };
    refreshPublication.current = (force) => {
      void refresh(force);
    };
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('storage', onStorage);
    schedule();
    return () => {
      disposed = true;
      controller?.abort();
      window.clearTimeout(timer);
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('storage', onStorage);
      refreshPublication.current = () => undefined;
    };
  }, [studentId, assignmentId, hasItem]);

  useLayoutEffect(() => {
    const snapshot = focusSnapshot.current;
    focusSnapshot.current = null;
    if (!snapshot || snapshot.original.isConnected || document.activeElement !== document.body) return;
    const field = document.getElementById(snapshot.original.id);
    if (!(field instanceof HTMLTextAreaElement) || !formRef.current?.contains(field)) {
      answersHeading.current?.focus();
      return;
    }
    field.focus({ preventScroll: true });
    field.setSelectionRange(snapshot.start, snapshot.end, snapshot.direction);
  }, [publication]);

  useEffect(() => {
    if (hasSubmission) receipt.current?.focus();
    else if (hasItem) heading.current?.focus();
  }, [hasItem, hasSubmission]);

  useEffect(() => {
    if (!hasSubmission) {
      setGrading(null);
      return;
    }
    let active = true;
    void videoWorksheetService
      .getStudentSubmissionGrading(studentId, assignmentId)
      .then((result) => {
        if (active) setGrading(result);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [studentId, assignmentId, hasSubmission]);

  useEffect(() => {
    if (!dirty && !sending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, sending]);

  useEffect(() => {
    if (exitPrompt) continueAnswering.current?.focus();
  }, [exitPrompt]);

  const setAnswerAt = (index: number, value: string) => {
    if (!item || item.submission) return;
    setFocusedSlot(index);
    const next = answers.map((answer, idx) => (idx === index ? value : answer));
    setAnswers(next);
    setDraftInTab(
      storeVideoWorksheetDraft(
        studentId,
        assignmentId,
        item.assignment.questions,
        next,
        item.assignment.revision ?? 1
      )
    );
  };

  const confirmReceipt = (
    submission: VideoWorksheetSubmission,
    previousAnswers = false,
    record?: StudentVideoWorksheetItem
  ) => {
    if (submission.assignment_id !== assignmentId || submission.student_id !== studentId) {
      throw new Error('Unexpected worksheet receipt');
    }
    clearVideoWorksheetDrafts(studentId, assignmentId);
    setDraftInTab(false);
    setRecoveredEarlier(previousAnswers);
    setItem((previous) => (previous ? { ...(record ?? previous), submission } : previous));
    onSubmitted(submission);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!item || item.submission || accessDenied || inFlight.current || answeredCount !== visibleCount) return;
    const revision = item.assignment.revision ?? 1;
    const outgoing = answers.map((answer, i) => (hiddenIndexes.has(i) ? '' : submittedVideoAnswer(item.assignment.questions[i], answer)));
    inFlight.current = true;
    setSending(true);
    setSubmitFailed(false);
    setDisplayChanged(false);
    setExitPrompt(false);
    try {
      const submission = await videoWorksheetService.submitStudent(
        studentId,
        assignmentId,
        outgoing,
        revision,
        displayHidden === undefined ? undefined : displayRevision
      );
      if ((submission.revision ?? 1) !== revision) throw new Error('Unexpected receipt revision');
      if (mounted.current) {
        confirmReceipt(submission);
        setCheerReceiptId(submission.id);
      }
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof VideoWorksheetDisplayChanged) {
        setDisplayChanged(true);
        setSubmitFailed(true);
        refreshPublication.current(true);
        return;
      }
      try {
        const record = await videoWorksheetService.getStudent(studentId, assignmentId, revision);
        if (!mounted.current) return;
        if (record.submission) {
          const receivedRevision = record.assignment.revision ?? 1;
          if (
            (record.submission.revision ?? 1) !== receivedRevision ||
            record.submission.assignment_id !== assignmentId ||
            record.submission.student_id !== studentId
          ) {
            throw new Error('Unexpected worksheet receipt');
          }
          const layout = await resolveAssignmentLayout(record.assignment);
          if (!mounted.current) return;
          setInlineAnswers(layout);
          const earlier =
            receivedRevision !== revision ||
            outgoing.length !== record.submission.answers.length ||
            outgoing.some((answer, i) => answer.trim() !== record.submission?.answers[i]?.trim());
          confirmReceipt(record.submission, earlier, record);
          return;
        }
      } catch {
        // Keep the local answer buffer.
      }
      if (mounted.current) {
        setSubmitFailed(true);
        refreshPublication.current(true);
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setSending(false);
    }
  };

  const getValue = (i: number) =>
    item?.submission ? (item.submission.answers[i] ?? '') : (answers[i] ?? '');

  const missingSlots = useMemo(() => {
    if (!item || item.submission) return [];
    const order = useTemplate
      ? template.orderedSlotIndexes
      : item.assignment.questions.map((_, i) => i).filter((i) => !hiddenIndexes.has(i));
    return order.filter((i) => !complete[i]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, useTemplate, template.orderedSlotIndexes, complete, hiddenIndexes]);

  const jumpToSlot = (slotIndex: number) => {
    if (!questionOrder.includes(slotIndex)) return;
    setQMapOpen(false);
    setFocusedSlot(slotIndex);
    pendingFocusSlot.current = slotIndex;
    setJumpRequest((value) => value + 1);
    const meta = template.slotMeta.get(slotIndex);
    if (useTemplate && meta) {
      setActiveStageIdx(meta.stageIndex);
      if (meta.listeningPass) setListeningPass(meta.listeningPass);
      if (meta.listeningPass === '2b' && meta.entitySlotIndex !== undefined) {
        setExpanded2bSlot(meta.entitySlotIndex);
      }
    }
  };

  function renderQuestionGradingResult(i: number, compact: boolean) {
    if (!item?.submission || !grading) return null;
    const qResult: StudentVideoWorksheetQuestionResult | undefined = grading.items[String(i)];
    if (!qResult) return null;

    const badgeText =
      qResult.status === 'correct'
        ? 'Đúng'
        : qResult.status === 'partial'
          ? 'Một phần'
          : qResult.status === 'incorrect'
            ? 'Chưa đúng'
            : 'Chờ giáo viên chấm';

    const badgeTone =
      qResult.status === 'correct'
        ? 'border-fc-success/30 bg-fc-success-bg text-fc-success-ink'
        : qResult.status === 'partial'
          ? 'border-fc-pending/30 bg-fc-pending-bg text-fc-pending'
          : qResult.status === 'incorrect'
            ? 'border-fc-error/30 bg-fc-error-bg text-fc-error'
            : 'border-fc-control bg-fc-workspace text-fc-text';

    return (
      <span
        className={
          compact
            ? 'ml-1 inline-flex flex-wrap items-center gap-1 align-middle text-xs'
            : 'mt-1.5 block space-y-1 text-xs'
        }
      >
        <span className={`inline-block rounded border px-1.5 py-0.5 font-semibold ${badgeTone}`}>
          {badgeText}
        </span>
        {qResult.kind === 'mcq' && qResult.correct_answer && (
          <span className={compact ? 'text-[var(--fc-ui-muted)]' : 'block text-[var(--fc-ui-text)]'}>
            Đáp án đúng: <strong>{qResult.correct_answer}</strong>
          </span>
        )}
        {qResult.video_timestamp !== undefined && (
          <button
            type="button"
            onClick={() =>
              setSeekRequest((prev) => ({
                seconds: qResult.video_timestamp!,
                nonce: (prev?.nonce ?? 0) + 1,
              }))
            }
            className="inline-flex items-center rounded-full bg-[var(--fc-study-selected)] px-2 py-0.5 font-semibold text-[var(--fc-study-primary)] tabular-nums hover:underline"
          >
            Mốc video {formatVideoTimestamp(qResult.video_timestamp)}
          </button>
        )}
        {qResult.corrected_answer?.trim() &&
          qResult.corrected_answer.trim() !== (item.submission.answers[i] ?? '').trim() && (
            <span className="block pt-1">
              <WordDiffComparison
                variant="student-inline"
                originalText={item.submission.answers[i] ?? ''}
                correctedText={qResult.corrected_answer.trim()}
              />
            </span>
          )}
        {qResult.note && (
          <span className={compact ? 'text-[var(--fc-ui-muted)]' : 'block text-[var(--fc-ui-text)]'}>
            Ghi chú GV: {qResult.note}
          </span>
        )}
        {qResult.kind === 'open' && grading.confirmed_at && qResult.reference_answer && (
          <span
            className={
              compact
                ? 'whitespace-pre-wrap [overflow-wrap:anywhere] text-[var(--fc-ui-muted)]'
                : 'block whitespace-pre-wrap [overflow-wrap:anywhere] rounded border border-fc-pending/30 bg-fc-pending-bg px-2 py-1 text-fc-pending'
            }
          >
            Đáp án tham khảo: {qResult.reference_answer}
          </span>
        )}
      </span>
    );
  }

  function answerField(i: number, slot?: InlineAnswerSlot) {
    const placement = slot?.placement;
    if (!item) return null;
    if (
      item.submission &&
      !item.submission.answers[i]?.trim() &&
      item.submission.hidden_answer_indexes?.includes(i)
    ) {
      return (
        <p className="text-sm text-[var(--fc-ui-muted)]">
          Câu này được ẩn khi nộp, không có câu trả lời.
        </p>
      );
    }
    if (!item.submission && hiddenIndexes.has(i)) return null;
    const prompt = videoPrompt(item.assignment.questions[i]);
    const { picked, rewrite } = videoChoice(getValue(i));
    const field = prompt.type ? (
      <div id={'worksheet-answer-' + i} tabIndex={-1} className="my-2 min-w-0">
        <TrueFalseResponse label={String(i + 1)} statement={prompt.statement} picked={picked}
          correction={prompt.correction} rewrite={rewrite} review={Boolean(item.submission)} disabled={sending}
          maxLength={VIDEO_WORKSHEET_LIMITS.answer - 6}
          onPick={choice => setAnswerAt(i, formatVideoChoice(choice, rewrite))}
          onRewrite={text => setAnswerAt(i, formatVideoChoice(false, text))} />
      </div>
    ) : (
      <textarea
        id={'worksheet-answer-' + i}
        rows={placement === 'blank' ? 1 : 3}
        aria-label={
          slot ? 'Câu trả lời ' + (i + 1) + (slot.label ? ': ' + slot.label : '') : undefined
        }
        maxLength={VIDEO_WORKSHEET_LIMITS.answer}
        required={!item.submission}
        value={getValue(i)}
        readOnly={Boolean(item.submission)}
        disabled={sending}
        placeholder={placement && !item.submission ? 'Nhập câu trả lời' : undefined}
        className={
          placement === 'blank'
            ? 'fc-field video-worksheet-inline-blank px-2 py-1 text-base'
            : 'exercise-field fc-field block w-full min-w-0 resize-y px-3 py-2 text-base' +
              (placement ? ' mt-2' : '')
        }
        onChange={(event) => setAnswerAt(i, event.target.value)}
      />
    );
    if (item.submission && grading) {
      if (placement === 'blank') {
        return (
          <span className="inline-flex flex-wrap items-center align-middle">
            {field}
            {renderQuestionGradingResult(i, true)}
          </span>
        );
      }
      return (
        <div className="min-w-0">
          {field}
          {renderQuestionGradingResult(i, false)}
        </div>
      );
    }
    return field;
  }

  function renderTemplateBlock(block: StudentVideoTemplateBlock) {
    if (!item) return null;
    const isSubmitted = Boolean(item.submission);

    // 1a. Auto-growing open textareas
    if (block.kind === 'open_auto' && block.openItems) {
      return (
        <div key={block.id} className="svw-block space-y-3">
          {block.instructionText && (
            <p className="text-sm text-[var(--fc-ui-muted)]">{block.instructionText}</p>
          )}
          <div className="space-y-4">
            {block.openItems.map((q) => (
              <div key={q.slotIndex} className="svw-open-item">
                <label
                  htmlFor={`worksheet-answer-${q.slotIndex}`}
                  className="mb-1.5 flex items-start gap-2 text-sm font-semibold text-[var(--fc-ui-text)]"
                >
                  <span className="svw-num-pill">{q.numberLabel || q.slotIndex + 1}</span>
                  <span>{q.promptText}</span>
                </label>
                <textarea
                  id={`worksheet-answer-${q.slotIndex}`}
                  rows={1}
                  maxLength={VIDEO_WORKSHEET_LIMITS.answer}
                  value={getValue(q.slotIndex)}
                  readOnly={isSubmitted}
                  disabled={sending}
                  placeholder={isSubmitted ? '' : 'Viết câu trả lời của em…'}
                  className="svw-autogrow-textarea"
                  onChange={(e) => setAnswerAt(q.slotIndex, e.target.value)}
                />
                {renderQuestionGradingResult(q.slotIndex, false)}
              </div>
            ))}
          </div>
        </div>
      );
    }

    // 1b. Full intact image gallery
    if (block.kind === 'image_gallery' && block.imageItems) {
      return (
        <div key={block.id} className="svw-block space-y-3">
          {block.instructionText && (
            <p className="text-sm text-[var(--fc-ui-muted)]">{block.instructionText}</p>
          )}
          <div className="svw-image-gallery">
            {block.imageItems.map((img, idx) => (
              <article key={img.slotIndex} className="svw-image-card">
                <div className="svw-image-frame">
                  {img.imageSrc ? (
                    <img
                      src={img.imageSrc}
                      alt={img.imageAlt}
                      loading="lazy"
                      decoding="async"
                      className="svw-image-asset"
                    />
                  ) : (
                    <p className="p-3 text-xs text-[var(--fc-ui-muted)]">
                      Không hiển thị được ảnh: {img.imageAlt}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5 p-3">
                  <label
                    htmlFor={`worksheet-answer-${img.slotIndex}`}
                    className="flex items-center justify-between gap-2 text-xs font-bold text-[var(--fc-ui-text)]"
                  >
                    <span>{img.caption || `Ảnh ${idx + 1}`}</span>
                    <span className="text-[var(--fc-ui-muted)]">Câu {img.slotIndex + 1}</span>
                  </label>
                  <textarea
                    id={`worksheet-answer-${img.slotIndex}`}
                    rows={1}
                    maxLength={VIDEO_WORKSHEET_LIMITS.answer}
                    value={getValue(img.slotIndex)}
                    readOnly={isSubmitted}
                    disabled={sending}
                    placeholder={isSubmitted ? '' : 'Em đoán họ đang làm gì?'}
                    className="svw-autogrow-textarea svw-autogrow-textarea--compact"
                    onChange={(e) => setAnswerAt(img.slotIndex, e.target.value)}
                  />
                  {renderQuestionGradingResult(img.slotIndex, false)}
                </div>
              </article>
            ))}
          </div>
        </div>
      );
    }

    // 1c. Inline animated word choice chips (NO pre-submit grading leak!)
    if (block.kind === 'underline_choice' && block.choiceItems) {
      return (
        <div key={block.id} className="svw-block space-y-2">
          {block.instructionText && (
            <p className="text-sm text-[var(--fc-ui-muted)]">{block.instructionText}</p>
          )}
          <div className="svw-choice-list">
            {block.choiceItems.map((c) => {
              const current = getValue(c.slotIndex);
              const selectedOpt = resolveSelectedChoiceOption(current, c.options, c.suffix, c.prefix);
              return (
                <div
                  key={c.slotIndex}
                  id={`worksheet-choice-${c.slotIndex}`}
                  tabIndex={-1}
                  className="svw-choice-row"
                  role="group"
                  aria-label={`Câu ${c.slotIndex + 1}: ${c.rawPrompt}`}
                >
                  <span className="svw-num-pill">{c.numberLabel || c.slotIndex + 1}</span>
                  <div className="svw-choice-sentence">
                    {c.prefix && <span className="svw-choice-text">{c.prefix}</span>}
                    <span className="svw-choice-group">
                      {c.options.map((opt) => {
                        const isPicked = selectedOpt === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={isSubmitted || sending}
                            aria-pressed={isPicked}
                            className="svw-choice-chip"
                            onClick={() => setAnswerAt(c.slotIndex, opt)}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </span>
                    {c.suffix && <span className="svw-choice-text">{c.suffix}</span>}
                  </div>
                  {renderQuestionGradingResult(c.slotIndex, false)}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // 2a. Prediction recall card above Q15
    if (block.kind === 'prediction_recall' && block.openItems) {
      const q = block.openItems[0];
      const recalled = (block.recallSourceSlotIndexes ?? []).map((srcIdx, i) => ({
        slotIndex: srcIdx,
        label: `Ảnh ${i + 1}`,
        text: getValue(srcIdx).trim(),
      }));
      return (
        <div key={block.id} className="svw-block space-y-3">
          {recalled.some((r) => r.text) && (
            <div className="svw-recall-box">
              <p className="mb-2 text-xs font-extrabold uppercase tracking-wider text-[var(--fc-study-primary)]">
                Dự đoán của em ở phần 1b
              </p>
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {recalled.map((r) => (
                  <li key={r.slotIndex} className="rounded-lg bg-white/80 px-2.5 py-1.5 text-xs">
                    <strong className="text-[var(--fc-ui-muted)]">{r.label}: </strong>
                    <span className="text-[var(--fc-ui-text)]">{r.text || 'Chưa ghi'}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="svw-open-item">
            <label
              htmlFor={`worksheet-answer-${q.slotIndex}`}
              className="mb-1.5 flex items-start gap-2 text-sm font-semibold text-[var(--fc-ui-text)]"
            >
              <span className="svw-num-pill">{q.slotIndex + 1}</span>
              <span>Nhận xét sau khi xem</span>
            </label>
            <textarea
              id={`worksheet-answer-${q.slotIndex}`}
              rows={2}
              maxLength={VIDEO_WORKSHEET_LIMITS.answer}
              value={getValue(q.slotIndex)}
              readOnly={isSubmitted}
              disabled={sending}
              placeholder={isSubmitted ? '' : 'Đối chiếu với video rồi viết nhận xét ngắn…'}
              className="svw-autogrow-textarea"
              onChange={(e) => setAnswerAt(q.slotIndex, e.target.value)}
            />
            {renderQuestionGradingResult(q.slotIndex, false)}
          </div>
        </div>
      );
    }

    // 2b. Listening Pass 1 — Entity accordion with multi-select reason checkboxes
    if (block.kind === 'listening_split_2b' && block.listening2bEntities) {
      if (listeningPass !== '2b') return null;
      return (
        <div key={block.id} className="svw-pass-panel space-y-3" data-testid="listening-pass-2b">
          <div>
            <h3 className="svw-pass-title">{block.listening2bTitle || 'Why do they raise money?'}</h3>
            {block.listening2bGuide && (
              <p className="mt-1 text-sm text-[var(--fc-ui-muted)]">
                <span lang={block.listeningGuideEn ? lang : undefined}>
                  {vi || !block.listeningGuideEn ? block.listening2bGuide : block.listeningGuideEn}
                </span>
                {toggle}
              </p>
            )}
          </div>
          <div className="svw-entity-list">
            {block.listening2bEntities.map((ent) => {
              const isOpen = expanded2bSlot === ent.slotIndex;
              const rawVal = getValue(ent.slotIndex);
              const selectedReasons = parseSelectedReasons(rawVal);
              const hasAnswer = Boolean(rawVal.trim());
              const showCustom = Boolean(customReasonOpen[ent.slotIndex]) || !ent.hasOptionBank;
              return (
                <article key={ent.slotIndex} className="svw-entity-item">
                  <button
                    type="button"
                    id={`worksheet-slot-trigger-${ent.slotIndex}`}
                    className="svw-entity-trigger"
                    aria-expanded={isOpen}
                    data-done={hasAnswer ? 'true' : 'false'}
                    onClick={() =>
                      setExpanded2bSlot((prev) => (prev === ent.slotIndex ? null : ent.slotIndex))
                    }
                  >
                    <span className="svw-entity-num tabular-nums">{ent.slotIndex + 1}</span>
                    <span className="svw-entity-name">{ent.entityName}</span>
                    <span className="svw-entity-status">
                      {hasAnswer
                        ? ent.hasOptionBank
                          ? `✓ ${selectedReasons.length} lý do`
                          : '✓ Đã nhập'
                        : isOpen
                          ? ent.hasOptionBank
                            ? 'Chọn lý do'
                            : 'Đang mở'
                          : 'Chưa chọn'}
                    </span>
                    {isOpen ? (
                      <Minus size={16} aria-hidden="true" className="shrink-0 text-[var(--fc-study-primary)]" />
                    ) : (
                      <Plus size={16} aria-hidden="true" className="shrink-0 text-[var(--fc-ui-muted)]" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="svw-entity-body space-y-2.5">
                      {ent.hasOptionBank && (
                        <div
                          className="svw-reason-grid"
                          role="group"
                          aria-label={ent.entityName}
                        >
                          {ent.options.map((opt) => {
                            const checked = selectedReasons.some(
                              (r) => r.toLowerCase() === opt.toLowerCase()
                            );
                            return (
                              <label key={opt} className="svw-reason-option">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={isSubmitted || sending}
                                  onChange={() =>
                                    setAnswerAt(
                                      ent.slotIndex,
                                      toggleReasonSelection(rawVal, opt, ent.options)
                                    )
                                  }
                                />
                                <span>{opt}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                      {ent.hasOptionBank && !isSubmitted && (
                        <button
                          type="button"
                          className="text-xs font-semibold text-[var(--fc-study-primary)] hover:underline"
                          onClick={() =>
                            setCustomReasonOpen((prev) => ({
                              ...prev,
                              [ent.slotIndex]: !prev[ent.slotIndex],
                            }))
                          }
                        >
                          {showCustom ? 'Ẩn ô tự nhập' : '+ Hoặc tự nhập lý do khác'}
                        </button>
                      )}
                      {showCustom && (
                        <textarea
                          id={`worksheet-answer-${ent.slotIndex}`}
                          rows={1}
                          maxLength={VIDEO_WORKSHEET_LIMITS.answer}
                          value={rawVal}
                          readOnly={isSubmitted}
                          disabled={sending}
                          placeholder={isSubmitted ? '' : `Ghi lý do cho ${ent.entityName}…`}
                          className="svw-autogrow-textarea svw-autogrow-textarea--compact"
                          onChange={(e) => setAnswerAt(ent.slotIndex, e.target.value)}
                        />
                      )}
                      {renderQuestionGradingResult(ent.slotIndex, false)}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          <div className="svw-pass-footer">
            <span className="text-xs text-[var(--fc-ui-muted)]">
              <span lang={lang}>{vi ? 'Lượt nghe 1: tập trung nắm lý do chính.' : 'Listen for the main reason the first time.'}</span>
            </span>
            <button
              type="button"
              className="fc-button inline-flex min-h-[42px] items-center gap-1.5 px-4 text-sm font-bold"
              data-variant="primary"
              onClick={() => setListeningPass('2c')}
            >
              Sang 2c <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      );
    }

    // 2c. Listening Pass 2 — Entity cards with inline blanks (guide ON TOP!)
    if (block.kind === 'listening_split_2c' && block.listening2cEntities) {
      if (listeningPass !== '2c') return null;
      return (
        <div key={block.id} className="svw-pass-panel space-y-3" data-testid="listening-pass-2c">
          <div>
            <h3 className="svw-pass-title">{block.listening2cTitle || 'What else did you hear?'}</h3>
            {block.listening2cGuide && (
              <p className="mt-1 text-sm text-[var(--fc-ui-muted)]">
                <span lang={block.listeningGuideEn ? lang : undefined}>
                  {vi || !block.listeningGuideEn ? block.listening2cGuide : block.listeningGuideEn}
                </span>
                {toggle}
              </p>
            )}
          </div>
          <div className="svw-entity-list">
            {block.listening2cEntities.map((ent) => (
              <article key={ent.entityName} className="svw-detail-card">
                <p className="svw-detail-entity">{ent.entityName}</p>
                <p className="svw-detail-prose">
                  {ent.segments.map((seg, sIdx) =>
                    seg.slotIndex !== undefined ? (
                      <Fragment key={`${ent.entityName}-${seg.slotIndex}`}>
                        <input
                          id={`worksheet-answer-${seg.slotIndex}`}
                          type="text"
                          autoComplete="off"
                          aria-label={`Câu ${seg.slotIndex + 1} · ${ent.entityName}`}
                          placeholder={`Câu ${seg.slotIndex + 1}`}
                          maxLength={VIDEO_WORKSHEET_LIMITS.answer}
                          value={getValue(seg.slotIndex)}
                          readOnly={isSubmitted}
                          disabled={sending}
                          className="svw-inline-input"
                          onChange={(e) => setAnswerAt(seg.slotIndex!, e.target.value)}
                        />
                        {isSubmitted && renderQuestionGradingResult(seg.slotIndex, true)}
                      </Fragment>
                    ) : (
                      <span key={`${ent.entityName}-t-${sIdx}`}>{seg.text}</span>
                    )
                  )}
                </p>
              </article>
            ))}
          </div>
          <div className="svw-pass-footer">
            <button
              type="button"
              className="fc-button inline-flex min-h-[42px] items-center gap-1.5 px-3 text-sm font-semibold"
              onClick={() => setListeningPass('2b')}
            >
              <ArrowLeft size={15} aria-hidden="true" /> Trở lại 2b
            </button>
            <span className="text-xs text-[var(--fc-ui-muted)]">
              <span lang={lang}>{vi ? 'Nhấn Tab để đi lần lượt từng ô trống.' : 'Press Tab to move to the next blank.'}</span>
            </span>
          </div>
        </div>
      );
    }

    // 2d. Compact numeric blanks with units outside the input box
    if (block.kind === 'numeric_blank' && block.numericItems) {
      return (
        <div key={block.id} className="svw-block space-y-2.5">
          {block.instructionText && (
            <p className="text-sm text-[var(--fc-ui-muted)]">{block.instructionText}</p>
          )}
          <div className="space-y-2.5">
            {block.numericItems.map((nb) => (
              <div key={nb.slotIndex} className="svw-numeric-row">
                <span className="svw-num-pill">{nb.numberLabel || nb.slotIndex + 1}</span>
                <p className="svw-numeric-prose">
                  {nb.before && <span>{nb.before} </span>}
                  <input
                    id={`worksheet-answer-${nb.slotIndex}`}
                    type="text"
                    inputMode={nb.isNumeric ? 'decimal' : 'text'}
                    autoComplete="off"
                    aria-label={`Câu ${nb.slotIndex + 1}: ${nb.rawPrompt}`}
                    placeholder={nb.isNumeric ? 'Số…' : `Câu ${nb.slotIndex + 1}`}
                    maxLength={VIDEO_WORKSHEET_LIMITS.answer}
                    value={getValue(nb.slotIndex)}
                    readOnly={isSubmitted}
                    disabled={sending}
                    className="svw-numeric-input tabular-nums"
                    onChange={(e) => setAnswerAt(nb.slotIndex, e.target.value)}
                  />
                  {nb.after && <span> {nb.after}</span>}
                </p>
                {isSubmitted && renderQuestionGradingResult(nb.slotIndex, false)}
              </div>
            ))}
          </div>
        </div>
      );
    }

    // 3a. Live-updating Project Planner Canvas (My Charity Project)
    if (block.kind === 'project_planner' && block.projectItems) {
      const pName = getValue(block.projectItems[0]?.slotIndex ?? -1).trim();
      const pWhy = getValue(block.projectItems[1]?.slotIndex ?? -1).trim();
      const pHow = getValue(block.projectItems[2]?.slotIndex ?? -1).trim();
      const pGoal = getValue(block.projectItems[3]?.slotIndex ?? -1).trim();
      return (
        <div key={block.id} className="svw-planner-grid">
          <div className="space-y-3.5">
            {block.projectItems.map((q) => (
              <div key={q.slotIndex} className="svw-open-item">
                <label
                  htmlFor={`worksheet-answer-${q.slotIndex}`}
                  className="mb-1.5 flex items-start gap-2 text-sm font-semibold text-[var(--fc-ui-text)]"
                >
                  <span className="svw-num-pill">{q.numberLabel || q.slotIndex + 1}</span>
                  <span>{q.promptText}</span>
                </label>
                <textarea
                  id={`worksheet-answer-${q.slotIndex}`}
                  rows={1}
                  maxLength={VIDEO_WORKSHEET_LIMITS.answer}
                  value={getValue(q.slotIndex)}
                  readOnly={isSubmitted}
                  disabled={sending}
                  placeholder={isSubmitted ? '' : 'Viết ý tưởng của em…'}
                  className="svw-autogrow-textarea"
                  onChange={(e) => setAnswerAt(q.slotIndex, e.target.value)}
                />
                {renderQuestionGradingResult(q.slotIndex, false)}
              </div>
            ))}
          </div>
          <aside className="svw-planner-preview" aria-label={block.projectTitle || 'My Charity Project'}>
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-study-primary)]">
              <Sparkles size={13} aria-hidden="true" />
              <span>{block.projectTitle || 'My Charity Project'}</span>
            </div>
            <h4 className="svw-planner-name">
              {pName || 'Tên dự án của em sẽ hiện tại đây'}
            </h4>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div>
                <dt className="font-bold text-[var(--fc-ui-muted)]">Mục tiêu &amp; lý do</dt>
                <dd className="mt-0.5 text-[var(--fc-ui-text)] [overflow-wrap:anywhere]">
                  {pWhy || 'Chia sẻ đối tượng hoặc vấn đề em muốn hỗ trợ.'}
                </dd>
              </div>
              <div>
                <dt className="font-bold text-[var(--fc-ui-muted)]">Cách thực hiện</dt>
                <dd className="mt-0.5 text-[var(--fc-ui-text)] [overflow-wrap:anywhere]">
                  {pHow || 'Hoạt động gây quỹ hoặc hành động cụ thể.'}
                </dd>
              </div>
              {block.projectItems[3] && (
                <div className="rounded-xl bg-[var(--fc-study-selected)] px-3 py-2">
                  <dt className="font-bold text-[var(--fc-study-primary)]">Mục tiêu kinh phí</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--fc-ui-text)] [overflow-wrap:anywhere]">
                    {pGoal || 'Số tiền kèm đơn vị (VD: 50 million VND).'}
                  </dd>
                </div>
              )}
            </dl>
          </aside>
        </div>
      );
    }

    // Generic responsive stacked entity table fallback
    if (block.kind === 'generic_entity_table' && block.genericTableEntities) {
      return (
        <div key={block.id} className="svw-entity-list">
          {block.genericTableEntities.map((ent) => (
            <article key={`${ent.rowIndex}-${ent.entityName}`} className="svw-detail-card space-y-2">
              <p className="svw-detail-entity">{ent.entityName}</p>
              {ent.cells.map((cell) => (
                <div key={cell.columnHeader} className="space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                    {cell.columnHeader}
                  </p>
                  <p className="svw-detail-prose">
                    {cell.segments.map((seg, sIdx) =>
                      seg.slotIndex !== undefined ? (
                        <Fragment key={`${ent.rowIndex}-${seg.slotIndex}`}>
                          <input
                            id={`worksheet-answer-${seg.slotIndex}`}
                            type="text"
                            aria-label={`Câu ${seg.slotIndex + 1} · ${ent.entityName}`}
                            placeholder={`Câu ${seg.slotIndex + 1}`}
                            maxLength={VIDEO_WORKSHEET_LIMITS.answer}
                            value={getValue(seg.slotIndex)}
                            readOnly={isSubmitted}
                            disabled={sending}
                            className="svw-inline-input"
                            onChange={(e) => setAnswerAt(seg.slotIndex!, e.target.value)}
                          />
                          {isSubmitted && renderQuestionGradingResult(seg.slotIndex, true)}
                        </Fragment>
                      ) : (
                        <span key={`${ent.rowIndex}-t-${sIdx}`}>{seg.text}</span>
                      )
                    )}
                  </p>
                </div>
              ))}
            </article>
          ))}
        </div>
      );
    }

    return null;
  }

  // Use original slot IDs even when a stage hides questions or changes their order.
  const questionButton = (slot: number) => (
    <button key={slot} type="button" className="svw-question-number" disabled={sending}
      aria-label={`Câu ${slot + 1} · ${complete[slot] ? 'Đã trả lời' : 'Chưa trả lời'}`}
      aria-current={slot === currentSlot ? 'step' : undefined}
      data-answered={complete[slot]}
      onClick={() => jumpToSlot(slot)}>{slot + 1}</button>
  );
  const firstShortcut = Math.max(0, Math.min(currentPosition - 2, questionOrder.length - 6));
  const activeStage = template.stages[activeStageIdx] ?? template.stages[0];
  const pass2bDone = template.listening2bSlotIndexes.filter((idx) => getValue(idx).trim()).length;
  const pass2cDone = template.listening2cSlotIndexes.filter((idx) => getValue(idx).trim()).length;

  return (
    <section
      data-testid="student-video-worksheet"
      data-layout={media ? 'media' : 'single'}
      className={`exercise-sheet mx-auto min-w-0 space-y-3 ${media ? 'video-worksheet--with-media' : 'max-w-4xl'}`}
      aria-labelledby="video-task-title"
    >
      {/* Single Compact Sticky Header Bar */}
      <header className="svw-topbar">
        <div className="svw-topbar__row">
          <button
            ref={exitTrigger}
            type="button"
            className="svw-back-btn"
            aria-label="Quay lại bài tập"
            disabled={sending}
            onClick={() => {
              if (dirty && !draftInTab) setExitPrompt(true);
              else onExit();
            }}
          >
            <ArrowLeft size={17} aria-hidden="true" />
            <span className="hidden sm:inline">Quay lại bài tập</span>
          </button>

          <h1
            id="video-task-title"
            ref={heading}
            tabIndex={-1}
            className="svw-topbar__title"
          >
            {item?.assignment.title ?? 'Phiếu video'}
          </h1>

          {item && (
            <div className="svw-topbar__meta">
              {dirty && draftInTab && (
                <span className="svw-draft-pill hidden md:inline-flex">Nháp trong thẻ này</span>
              )}
              <button
                type="button"
                data-testid="video-question-map-trigger"
                className="svw-progress-btn"
                aria-expanded={qMapOpen}
                onClick={() => setQMapOpen((prev) => !prev)}
              >
                <ListChecks size={15} aria-hidden="true" />
                <span className="tabular-nums font-bold">
                  {answeredCount}/{visibleCount}
                </span>
                <span className="hidden sm:inline">Xem lại trước khi nộp</span>
              </button>
            </div>
          )}
        </div>

        {/* Stage Navigation Tabs (only for structured 2+ section worksheets) */}
        {useTemplate && template.stages.length >= 2 && (
          <div
            className="svw-stage-tabs"
            role="tablist"
            aria-label="Các phần của bài tập video"
          >
            {template.stages.map((stage, idx) => {
              const stageDone = stage.slotIndexes.filter((s) => getValue(s).trim()).length;
              const isAllDone = stageDone === stage.slotIndexes.length;
              const isActive = idx === activeStageIdx;
              return (
                <button
                  key={stage.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className="svw-stage-tab"
                  onClick={() => setActiveStageIdx(idx)}
                >
                  <span className="svw-stage-tab__num tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="svw-stage-tab__label">{stage.shortTitle}</span>
                  <span
                    className={`svw-stage-tab__count tabular-nums ${
                      isAllDone ? 'text-[var(--fc-study-success)]' : ''
                    }`}
                  >
                    {isAllDone ? '✓' : `${stageDone}/${stage.slotIndexes.length}`}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Question Map Popover / Dropdown */}
        {qMapOpen && item && (
          <div
            ref={qMapRef}
            data-testid="video-question-map"
            className="svw-qmap"
            role="dialog"
            aria-label="Bản đồ câu hỏi"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-text)]">
                Bản đồ câu hỏi
              </span>
              <button
                type="button"
                aria-label="Đóng bản đồ câu hỏi"
                className="rounded-lg p-1 text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)]"
                onClick={() => setQMapOpen(false)}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            {useTemplate && (
              <div className="space-y-1 border-b border-[var(--fc-ui-divider)] pb-2.5">
                {template.stages.map((stage, idx) => {
                  const done = stage.slotIndexes.filter((s) => getValue(s).trim()).length;
                  const complete = done === stage.slotIndexes.length;
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      className="svw-qmap-stage"
                      onClick={() => {
                        setActiveStageIdx(idx);
                        setQMapOpen(false);
                      }}
                    >
                      <span className="font-semibold text-[var(--fc-ui-text)]">
                        {stage.shortTitle}
                      </span>
                      <span className="ml-auto flex items-center gap-1.5 text-xs tabular-nums">
                        <span>
                          {done}/{stage.slotIndexes.length}
                        </span>
                        {complete ? (
                          <Check size={14} className="text-[var(--fc-study-success)]" aria-hidden="true" />
                        ) : (
                          <span className="h-2 w-2 rounded-full bg-[var(--fc-study-pending)]" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {!item.submission && (
              <div className="pt-2.5">
                <div className="svw-question-grid" aria-label="Danh sách tất cả câu hỏi">
                  {questionOrder.map(questionButton)}
                </div>
                {missingSlots.length === 0 ? (
                  <p className="text-xs font-semibold text-[var(--fc-study-success)]">
                    ✓ Em đã hoàn thành đủ {visibleCount}/{visibleCount} câu. Sẵn sàng nộp bài!
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-[var(--fc-study-pending)]">
                      Còn thiếu {missingSlots.length} câu
                    </p>
                    <ul className="max-h-52 space-y-1 overflow-y-auto">
                      {missingSlots.map((slotIdx) => {
                        const meta = template.slotMeta.get(slotIdx);
                        return (
                          <li key={slotIdx}>
                            <button
                              type="button"
                              className="svw-qmap-missing"
                              onClick={() => jumpToSlot(slotIdx)}
                            >
                              <span className="min-w-0 truncate text-left">
                                <strong>Câu {slotIdx + 1}</strong>
                                {meta?.label ? ` · ${meta.label}` : ''}
                              </span>
                              <span className="inline-flex shrink-0 items-center gap-0.5 text-[var(--fc-study-primary)] font-bold">
                                Đến câu <ChevronRight size={13} aria-hidden="true" />
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <p className="mt-2.5 border-t border-[var(--fc-ui-divider)] pt-2 text-[11px] text-[var(--fc-ui-muted)]">
              Phiên bản phiếu: {displayRevision}
              {hiddenIndexes.size > 0 ? ` · ${hiddenIndexes.size} câu đã ẩn` : ''}
            </p>
          </div>
        )}
      </header>

      {/* Quiet version metadata kept attached for live-update sync & smoke contracts */}
      {item && (
        <p
          data-testid="video-worksheet-display-version"
          role="status"
          className={
            latest
              ? 'rounded-xl border border-[var(--fc-study-primary)]/25 bg-[var(--fc-study-selected)] px-3 py-2 text-xs font-medium text-[var(--fc-ui-text)]'
              : 'sr-only'
          }
        >
          Nội dung đang xem: phiên bản {displayRevision}.
          {latest &&
            (item.submission
              ? ' Biên nhận và câu trả lời đã nộp được giữ riêng, ở bên dưới.'
              : ' Nội dung đã cập nhật; các câu đã điền vẫn được giữ.')}
        </p>
      )}

      {item && !media && (
        <p className="text-sm text-[var(--fc-ui-muted)]">
          {item.assignment.video_url?.trim()
            ? 'Liên kết video không hợp lệ. Em có thể báo giáo viên.'
            : 'Giáo viên chưa thêm liên kết video.'}
        </p>
      )}

      {exitPrompt && (
        <div className="fc-panel space-y-3 p-4" aria-label="Rời phiếu chưa nộp">
          <p role="status">Câu trả lời chưa nộp sẽ mất nếu em rời phiếu.</p>
          <div className="flex flex-wrap gap-2">
            <button
              ref={continueAnswering}
              type="button"
              className="fc-button px-3"
              onClick={() => {
                setExitPrompt(false);
                exitTrigger.current?.focus();
              }}
            >
              Tiếp tục làm
            </button>
            <button type="button" className="fc-button px-3" onClick={onExit}>
              Rời phiếu
            </button>
          </div>
        </div>
      )}

      {!item &&
        (loadFailed ? (
          <div className="fc-panel space-y-2 p-4">
            <p role="alert">
              Không mở được phiếu. Hãy thử lại hoặc hỏi thầy/cô xem phiếu đã được giao cho lớp em chưa.
            </p>
            <button
              type="button"
              className="fc-button px-3"
              onClick={() => {
                setLoadFailed(false);
                setAttempt((value) => value + 1);
              }}
            >
              Thử tải lại
            </button>
          </div>
        ) : (
          <p role="status" className="fc-panel p-4">
            Đang mở phiếu bài tập…
          </p>
        ))}

      {item && (publicationWarning || accessDenied) && (
        <div className="fc-panel flex flex-wrap items-center gap-2 p-3 text-sm">
          <p role="status">
            {accessDenied
              ? 'Không còn quyền mở phiếu này. Hãy hỏi thầy/cô hoặc đăng nhập lại.'
              : 'Chưa kiểm tra được bản mới. Đang giữ bản gần nhất.'}
          </p>
          <button
            type="button"
            className="fc-button px-3"
            onClick={() => refreshPublication.current(true)}
          >
            Kiểm tra bản mới
          </button>
        </div>
      )}

      {item && !accessDenied && (
        <div
          className={`video-worksheet-columns ${
            media
              ? videoFocusMode
                ? 'video-worksheet-columns--focus'
                : 'video-worksheet-columns--with-media'
              : ''
          }`}
        >
          {media && (
            <StudentVideoPlayer
              key={media.externalUrl}
              media={media}
              title={item.assignment.title}
              studentId={studentId}
              assignmentId={assignmentId}
              chapterTimestamps={template.chapterTimestamps}
              focusMode={videoFocusMode}
              onToggleFocusMode={() => setVideoFocusMode((prev) => !prev)}
              seekRequest={seekRequest}
              questionNav={!item.submission && !qMapOpen && !videoFocusMode && questionOrder.length > 1 && (
                <nav className="svw-video-shortcuts" aria-label="Chọn câu bên dưới video">
                  <button type="button" className="svw-show-map" onClick={() => {
                    setQMapOpen(true);
                    requestAnimationFrame(() => qMapRef.current?.querySelector<HTMLButtonElement>('[aria-current="step"]')?.focus());
                  }}>
                    Danh sách câu ({questionOrder.length})
                  </button>
                  <div>{questionOrder.slice(firstShortcut, firstShortcut + 6).map(questionButton)}</div>
                </nav>
              )}
              onJumpToAnswers={() =>
                (item.submission ? receipt.current : answersHeading.current)?.focus()
              }
            />
          )}

          <div className="min-w-0 space-y-4" data-testid="video-worksheet-work">
            {displayGuidance.trim() && (
              <aside
                className="exercise-section min-w-0 space-y-2"
                aria-label="Hướng dẫn của giáo viên"
              >
                <h2 className="font-bold">Hướng dẫn của giáo viên</h2>
                <VideoWorksheetMarkdown source={displayGuidance} />
              </aside>
            )}

            {separateReceipt && (
              <section
                data-testid="video-worksheet-current-copy"
                className="exercise-section min-w-0 space-y-3"
              >
                <h2 className="fc-heading">Phiếu hiện tại · phiên bản {displayRevision}</h2>
                <VideoWorksheetMarkdown
                  source={displaySource}
                  answers={displayLayout}
                  hiddenAnswerIndexes={displayHidden}
                  renderAnswer={(slot) => (
                    <span className="inline-block rounded border border-[var(--fc-ui-divider)] px-2 text-xs">
                      Ô {slot.index + 1}
                    </span>
                  )}
                />
              </section>
            )}

            {!separateReceipt &&
              !displayLayout &&
              (media ? (
                <details className="exercise-section video-worksheet-instructions min-w-0">
                  <summary className="video-worksheet-instructions__summary">
                    Tài liệu và hướng dẫn
                  </summary>
                  <div className="pb-4 sm:pb-6">
                    <VideoWorksheetMarkdown source={displaySource} />
                  </div>
                </details>
              ) : (
                <div className="exercise-section min-w-0">
                  <VideoWorksheetMarkdown source={displaySource} />
                </div>
              ))}

            <form
              ref={formRef}
              className="exercise-section min-w-0 space-y-4"
              onFocusCapture={(event) => {
                const target = (event.target as HTMLElement).closest('[id^="worksheet-answer-"], [id^="worksheet-slot-trigger-"], [id^="worksheet-choice-"]');
                const slot = target?.id.match(/-(\d+)$/);
                if (slot && questionOrder.includes(Number(slot[1]))) setFocusedSlot(Number(slot[1]));
              }}
              onSubmit={(event) => {
                void submit(event);
              }}
            >
              {item.submission ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <h2
                      ref={receipt}
                      tabIndex={-1}
                      className="fc-heading video-worksheet-answer-heading inline-flex items-center gap-2"
                    >
                      <CheckCircle2 aria-hidden="true" size={20} /> Đã nộp cho giáo viên
                    </h2>
                    {cheerReceiptId === item.submission.id && <MascotSuccessCheer />}
                  </div>
                  {separateReceipt && (
                    <p className="text-sm text-[var(--fc-ui-muted)]">
                      Bản gắn với bài nộp: phiên bản {pinnedRevision}. Câu trả lời dưới đây là bản
                      đã gửi, không đổi theo phiếu hiện tại.
                    </p>
                  )}
                  {item.submission.display_revision != null &&
                    item.submission.display_revision !== pinnedRevision && (
                      <p className="text-sm text-[var(--fc-ui-muted)]">
                        Phiên bản hiển thị lúc gửi: {item.submission.display_revision}.
                      </p>
                    )}
                  {recoveredEarlier && (
                    <p role="status">
                      Máy chủ đã nhận bản trước đó. Các chỉnh sửa sau đó chưa được gửi.
                    </p>
                  )}
                  {grading &&
                    (() => {
                      const values = Object.values(grading.items);
                      const mcqs = values.filter((x) => x.kind === 'mcq');
                      const mcqCorrect = mcqs.filter((x) => x.status === 'correct').length;
                      const opens = values.filter((x) => x.kind === 'open');
                      const openPending = opens.filter((x) => x.status === 'pending').length;
                      if (!mcqs.length && !opens.length) return null;
                      return (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] p-3 text-sm">
                          {mcqs.length > 0 && (
                            <span className="font-bold text-[var(--fc-ui-text)]">
                              Trắc nghiệm (chấm nhanh): {mcqCorrect}/{mcqs.length} đúng
                            </span>
                          )}
                          {opens.length > 0 && (
                            <span
                              className={
                                openPending > 0
                                  ? 'font-medium text-fc-pending'
                                  : 'font-semibold text-fc-success-ink'
                              }
                            >
                              {openPending > 0
                                ? `· ${openPending} câu tự luận đang chờ giáo viên chấm & xác nhận`
                                : grading.confirmed_at
                                  ? `· Giáo viên đã xác nhận kết quả tự luận (${new Date(
                                      grading.confirmed_at
                                    ).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })})`
                                  : '· Tự luận đã được giáo viên chấm điểm'}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  <p className="whitespace-pre-wrap rounded-lg border border-[var(--fc-ui-divider)] p-3 [overflow-wrap:anywhere]">
                    {item.submission.feedback ? (
                      <>
                        <strong className="block">Nhận xét của giáo viên</strong>
                        {item.submission.feedback}
                      </>
                    ) : (
                      'Chưa có nhận xét của giáo viên.'
                    )}
                  </p>
                </div>
              ) : (
                <h2
                  ref={answersHeading}
                  tabIndex={-1}
                  className={
                    useTemplate
                      ? 'sr-only video-worksheet-answer-heading'
                      : 'fc-heading video-worksheet-answer-heading'
                  }
                >
                  Câu trả lời của em
                </h2>
              )}

              {/* Keep the real worksheet structure and one video player mounted while moving between answer slots. */}
              {media && !item.submission && currentPosition >= 0 && (
                <nav className="svw-question-nav" aria-label="Điều hướng câu hỏi" data-testid="video-worksheet-question-navigation">
                  <div className="svw-question-nav__summary" aria-live="polite">
                    <span>Câu {currentSlot + 1} · {currentPosition + 1}/{questionOrder.length}</span>
                    <span>{answeredCount} đã trả lời</span>
                  </div>
                  <div className="svw-question-nav__actions">
                    <button type="button" className="fc-button min-h-[44px] px-3" disabled={currentPosition === 0 || sending}
                      onClick={() => jumpToSlot(questionOrder[currentPosition - 1])}>Câu trước</button>
                    <button type="button" className="fc-button min-h-[44px] px-3" data-variant="primary" disabled={currentPosition === questionOrder.length - 1 || sending}
                      onClick={() => jumpToSlot(questionOrder[currentPosition + 1])}>Câu tiếp</button>
                  </div>
                </nav>
              )}

              {/* Structured Multi-Stage Template vs Legacy Native Markdown */}
              {useTemplate && activeStage ? (
                <div className="space-y-6" data-testid="student-video-template">
                  {activeStage.subSections.map((sub) => {
                    const hasSplitListening = sub.blocks.some(
                      (b) => b.kind === 'listening_split_2b' || b.kind === 'listening_split_2c'
                    );
                    return (
                      <section key={sub.id} className="svw-subsection space-y-3">
                        {hasSplitListening ? (
                          <div className="svw-listen-tabs" role="tablist" aria-label="Lượt nghe">
                            <button
                              type="button"
                              role="tab"
                              aria-selected={listeningPass === '2b'}
                              className="svw-listen-tab"
                              onClick={() => setListeningPass('2b')}
                            >
                              <span>2b · Lý do</span>
                              <span className="svw-listen-count tabular-nums">
                                {pass2bDone}/{template.listening2bSlotIndexes.length}
                              </span>
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={listeningPass === '2c'}
                              className="svw-listen-tab"
                              onClick={() => setListeningPass('2c')}
                            >
                              <span>2c · Chi tiết</span>
                              <span className="svw-listen-count tabular-nums">
                                {pass2cDone}/{template.listening2cSlotIndexes.length}
                              </span>
                            </button>
                            {!item.submission && missingSlots.length > 0 && (
                              <button
                                type="button"
                                className="svw-skip-btn"
                                onClick={() => jumpToSlot(missingSlots[0])}
                              >
                                Câu còn thiếu ↓
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-start gap-2 border-b border-[var(--fc-ui-divider)] pb-2">
                            <span className="shrink-0 whitespace-nowrap rounded-md bg-[var(--fc-study-selected)] px-2 py-0.5 text-xs font-extrabold text-[var(--fc-study-primary)]">
                              {sub.label}
                            </span>
                            <h3 className="whitespace-pre-line text-sm font-bold text-[var(--fc-ui-text)]">
                              {sub.title}
                            </h3>
                          </div>
                        )}
                        {sub.blocks.map((block) => renderTemplateBlock(block))}
                      </section>
                    );
                  })}

                  {/* Stage Prev / Next Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--fc-ui-divider)] pt-3">
                    {activeStageIdx > 0 ? (
                      <button
                        type="button"
                        className="fc-button inline-flex min-h-[42px] items-center gap-1.5 px-3 text-sm font-semibold"
                        onClick={() => {
                          setActiveStageIdx((i) => Math.max(0, i - 1));
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                      >
                        <ArrowLeft size={15} aria-hidden="true" />
                        {template.stages[activeStageIdx - 1]?.shortTitle}
                      </button>
                    ) : (
                      <span />
                    )}
                    {activeStageIdx < template.stages.length - 1 && (
                      <button
                        type="button"
                        className="fc-button inline-flex min-h-[42px] items-center gap-1.5 px-4 text-sm font-bold"
                        data-variant="primary"
                        onClick={() => {
                          setActiveStageIdx((i) => Math.min(template.stages.length - 1, i + 1));
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                      >
                        {template.stages[activeStageIdx + 1]?.shortTitle}
                        <ArrowRight size={15} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              ) : !separateReceipt && displayLayout ? (
                <VideoWorksheetMarkdown
                  source={displaySource}
                  answers={displayLayout}
                  hiddenAnswerIndexes={item.submission ? undefined : displayHidden}
                  renderAnswer={(slot) => answerField(slot.index, slot)}
                />
              ) : (
                <ol className="space-y-4" data-testid="video-worksheet-standalone-answers">
                  {item.assignment.questions.map((question, i) =>
                    !item.submission && hiddenIndexes.has(i) ? null : (
                      <li key={i} className="exercise-question space-y-2">
                        <label
                          htmlFor={'worksheet-answer-' + i}
                          className="block whitespace-pre-wrap font-semibold [overflow-wrap:anywhere]"
                        >
                          <span className="exercise-kicker mb-2 block">Câu {i + 1}</span>
                          {videoPrompt(separateReceipt ? historicalLabels.get(i) || question : question).statement}
                        </label>
                        {answerField(i)}
                      </li>
                    )
                  )}
                </ol>
              )}

              {!item.submission && (
                <div className="svw-submit-bar space-y-2.5">
                  {submitFailed && !sending && (
                    <p role="alert" className="text-sm text-[var(--fc-study-error)]">
                      {displayChanged
                        ? 'Phiếu vừa thay đổi nên bài chưa được gửi. Xem bản mới rồi nộp lại.'
                        : 'Chưa xác nhận được bài đã nộp. Câu trả lời vẫn ở đây. Hãy kiểm tra phiếu mới rồi thử nộp lại.'}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm text-[var(--fc-ui-muted)]">
                      <strong className="tabular-nums text-[var(--fc-ui-text)]">
                        {answeredCount}/{visibleCount}
                      </strong>{' '}
                      câu đã điền.{' '}
                      {hiddenIndexes.size > 0 && 'Câu đã ẩn không được gửi trong lượt này. '}
                      {dirty && draftInTab
                        ? 'Đã giữ bản nháp trong tab này, chưa nộp.'
                        : 'Bài chỉ được gửi cho giáo viên khi em bấm Nộp bài.'}
                      {dirty && !draftInTab
                        ? ' Đừng đóng trang khi chưa nộp: thiết bị không giữ được bản nháp.'
                        : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {missingSlots.length > 0 && (
                        <button
                          type="button"
                          className="fc-button inline-flex min-h-[44px] items-center gap-1.5 px-3 text-sm font-semibold"
                          onClick={() => jumpToSlot(missingSlots[0])}
                        >
                          <ChevronDown size={15} aria-hidden="true" />
                          Tìm câu còn thiếu ({missingSlots.length})
                        </button>
                      )}
                      <button
                        type="submit"
                        data-variant="primary"
                        disabled={sending || answeredCount !== visibleCount}
                        className="fc-button inline-flex min-h-[44px] px-4"
                      >
                        {sending
                          ? 'Đang nộp…'
                          : submitFailed
                            ? 'Thử nộp lại'
                            : 'Nộp bài cho giáo viên'}
                      </button>
                    </div>
                  </div>
                  {sending && (
                    <p role="status" className="text-sm">
                      Đang chờ xác nhận nộp bài…
                    </p>
                  )}
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
