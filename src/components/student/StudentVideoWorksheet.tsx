import { MascotSuccessCheer } from '../mascots/MascotSuccessCheer';
import { ArrowLeft, CheckCircle2, PlayCircle } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import {
  videoWorksheetService, VideoWorksheetAccessDenied, VideoWorksheetDisplayChanged, VIDEO_WORKSHEET_DEMO_STORAGE_KEY,
} from '../../services/modules/videoWorksheetService';
import {
  VIDEO_WORKSHEET_LIMITS,
  type StudentVideoWorksheetGrading,
  type StudentVideoWorksheetItem,
  type StudentVideoWorksheetQuestionResult,
  type VideoWorksheetSubmission,
} from '../../types/videoWorksheet';
import { clearVideoWorksheetDrafts, preferredVideoWorksheetRevision, readVideoWorksheetDraft, storeVideoWorksheetDraft } from '../../utils/studentVideoWorksheetDraft';
import { VideoWorksheetMarkdown } from '../shared/video-worksheet/VideoWorksheetMarkdown';
import { WordDiffComparison } from '../reading/WordDiffComparison';
import { formatVideoTimestamp } from '../../utils/videoWorksheetStudioModel';

import {
  buildWorksheetAuthorLayout, resolveWorksheetInlineAnswers, type InlineAnswerLayout, type InlineAnswerSlot,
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
  if (!Array.isArray(hidden) || hidden.length >= count || new Set(hidden).size !== hidden.length ||
      hidden.some(index => !Number.isInteger(index) || index < 0 || index >= count)) {
    throw new Error('Invalid worksheet visibility');
  }
  return hidden;
}

async function readPublication(
  studentId: string, assignment: StudentVideoWorksheetItem['assignment'], seen: number, controller: AbortController,
): Promise<WorksheetPublication | null | undefined> {
  const timeout = window.setTimeout(() => controller.abort(), 6_000);
  try {
    const update = await videoWorksheetService.getStudentCurrentMarkdown(studentId, assignment.id, seen, controller.signal);
    if (update === null) return undefined; // migration not yet visible
    if (update.assignment_id !== assignment.id || update.class_id !== assignment.class_id ||
        !Number.isSafeInteger(update.revision) || update.revision < seen) throw new Error('Unexpected worksheet display');
    if (!update.content && update.revision === seen) return null;
    if (!update.content || typeof update.content.instructions !== 'string' ||
        typeof update.content.teacher_guidance !== 'string' || typeof update.content.numbered_revision !== 'boolean') {
      throw new Error('Invalid worksheet display');
    }
    const layout = await resolveAssignmentLayout({ ...assignment, ...update.content, revision: update.revision });
    return { revision: update.revision, instructions: update.content.instructions,
      guidance: update.content.teacher_guidance, layout,
      hidden: checkedHidden(update.content.hidden_answer_indexes, assignment.questions.length) };
  } finally {
    window.clearTimeout(timeout);
  }
}

export function StudentVideoWorksheet({ studentId, assignmentId, onExit, onSubmitted }: StudentVideoWorksheetProps) {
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
    original: HTMLTextAreaElement; start: number; end: number; direction: 'forward' | 'backward' | 'none';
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
  const mounted = useRef(false);
  const exitTrigger = useRef<HTMLButtonElement>(null);
  const continueAnswering = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const receipt = useRef<HTMLHeadingElement>(null);
  const answersHeading = useRef<HTMLHeadingElement>(null);
  const inFlight = useRef(false);
  const pinnedRevision = item?.assignment.revision ?? 1;
  const latest = publication && publication.revision > pinnedRevision ? publication : null;
  const displayRevision = latest?.revision ?? pinnedRevision;
  const displayHidden = latest ? latest.hidden : item?.assignment.hidden_answer_indexes;
  const hiddenIndexes = new Set(displayHidden ?? []);
  const visibleCount = (item?.assignment.questions.length ?? 0) - hiddenIndexes.size;
  const answeredCount = answers.filter((answer, index) => !hiddenIndexes.has(index) && answer.trim()).length;
  const dirty = !item?.submission && answers.some((answer) => answer.length > 0);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    const preferred = preferredVideoWorksheetRevision(studentId, assignmentId);
    videoWorksheetService.getStudent(studentId, assignmentId, preferred)
      .then(async (record) => {
        if (!current) return;
        const revision = record.assignment.revision ?? 1;
        if (!record.submission && preferred !== undefined && preferred !== revision) throw new Error('Unexpected worksheet revision');
        if (record.assignment.id !== assignmentId || (record.submission &&
            (record.submission.assignment_id !== assignmentId || record.submission.student_id !== studentId ||
             (record.submission.revision ?? 1) !== revision))) throw new Error('Unexpected worksheet receipt');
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
          // An existing pinned attempt remains usable if display refresh is temporarily offline.
          setPublicationWarning(true);
        }
        if (!current) return;
        setInlineAnswers(layout);
        setItem(record);
        if (record.submission) clearVideoWorksheetDrafts(studentId, assignmentId);
        const draft = record.submission ? null : readVideoWorksheetDraft(studentId, assignmentId, record.assignment.questions, revision);
        setDraftInTab(draft !== null);
        setAnswers(record.assignment.questions.map((_, i) => record.submission?.answers[i] ?? draft?.[i] ?? ''));
      })
      .catch(() => { if (current) setLoadFailed(true); });
    return () => { current = false; controller.abort(); };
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
        // Offset clients from one another and don't run timers in background tabs.
        timer = window.setTimeout(() => { void refresh(); }, delay);
      }
    };

    async function refresh(force = false) {
      if (disposed || controller || document.visibilityState !== 'visible') return;
      if (!force && !navigator.onLine) { schedule(); return; }
      const untilNext = 1_500 - (Date.now() - lastStarted);
      if (!force && untilNext > 0) { schedule(untilNext); return; }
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
            original: focused, start: focused.selectionStart, end: focused.selectionEnd,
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
    refreshPublication.current = (force) => { void refresh(force); };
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
      .then(result => {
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

  const confirmReceipt = (submission: VideoWorksheetSubmission, previousAnswers = false, record?: StudentVideoWorksheetItem) => {
    if (submission.assignment_id !== assignmentId || submission.student_id !== studentId) {
      throw new Error('Unexpected worksheet receipt');
    }
    clearVideoWorksheetDrafts(studentId, assignmentId);
    setDraftInTab(false);
    setRecoveredEarlier(previousAnswers);
    setItem((previous) => previous ? { ...(record ?? previous), submission } : previous);
    onSubmitted(submission);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!item || item.submission || accessDenied || inFlight.current || answeredCount !== visibleCount) return;
    const revision = item.assignment.revision ?? 1;
    // Keep the underlying full draft editable/restorable until confirmation;
    // only the outgoing copy omits answers to questions hidden in this revision.
    const outgoing = answers.map((answer, i) => hiddenIndexes.has(i) ? '' : answer);
    inFlight.current = true;
    setSending(true);
    setSubmitFailed(false);
    setDisplayChanged(false);
    setExitPrompt(false);
    try {
      const submission = await videoWorksheetService.submitStudent(studentId, assignmentId, outgoing, revision, displayHidden === undefined ? undefined : displayRevision);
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
        // The write may have committed before a connection loss; the recovery fetch resolves the already pinned revision/receipt.
        const record = await videoWorksheetService.getStudent(studentId, assignmentId, revision);
        if (!mounted.current) return;
        if (record.submission) {
          const receivedRevision = record.assignment.revision ?? 1;
          if ((record.submission.revision ?? 1) !== receivedRevision ||
              record.submission.assignment_id !== assignmentId || record.submission.student_id !== studentId) {
            throw new Error('Unexpected worksheet receipt');
          }
          const layout = await resolveAssignmentLayout(record.assignment);
          if (!mounted.current) return;
          setInlineAnswers(layout);
          const earlier = receivedRevision !== revision || outgoing.length !== record.submission.answers.length ||
            outgoing.some((answer, i) => answer.trim() !== record.submission?.answers[i]?.trim());
          confirmReceipt(record.submission, earlier, record);
          return;
        }
      } catch {
        // The connection may still be unavailable. Keep the local answer buffer.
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
      <span className={compact ? 'inline-flex flex-wrap items-center gap-1 align-middle text-xs ml-1' : 'mt-1.5 block space-y-1 text-xs'}>
        <span className={`inline-block rounded border px-1.5 py-0.5 font-semibold ${badgeTone}`}>
          {badgeText}
        </span>
        {qResult.kind === 'mcq' && qResult.correct_answer && (
          <span className={compact ? 'text-[var(--fc-ui-muted)]' : 'block text-[var(--fc-ui-text)]'}>
            Đáp án đúng: <strong>{qResult.correct_answer}</strong>
          </span>
        )}
        {qResult.video_timestamp !== undefined && (
          <span className={compact ? 'rounded bg-[var(--fc-study-selected)] px-1.5 py-0.5 font-semibold text-[var(--fc-study-primary)] tabular-nums' : 'inline-block rounded-full bg-[var(--fc-study-selected)] px-2 py-0.5 font-semibold text-[var(--fc-study-primary)] tabular-nums'}>
            Mốc video {formatVideoTimestamp(qResult.video_timestamp)}
          </span>
        )}
        {qResult.corrected_answer?.trim() && qResult.corrected_answer.trim() !== (item.submission.answers[i] ?? '').trim() && (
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
          <span className={compact ? 'whitespace-pre-wrap [overflow-wrap:anywhere] text-[var(--fc-ui-muted)]' : 'block whitespace-pre-wrap [overflow-wrap:anywhere] rounded border border-fc-pending/30 bg-fc-pending-bg px-2 py-1 text-fc-pending'}>
            Đáp án tham khảo: {qResult.reference_answer}
          </span>
        )}
      </span>
    );
  }

  function answerField(i: number, slot?: InlineAnswerSlot) {
    const placement = slot?.placement;
    if (!item) return null;
    if (item.submission && !item.submission.answers[i]?.trim() && item.submission.hidden_answer_indexes?.includes(i)) {
      return <p className="text-sm text-[var(--fc-ui-muted)]">Câu này được ẩn khi nộp, không có câu trả lời.</p>;
    }
    if (!item.submission && hiddenIndexes.has(i)) return null;
    const field = (
      <textarea id={'worksheet-answer-' + i} rows={placement === 'blank' ? 1 : 3}
        aria-label={slot ? 'Câu trả lời ' + (i + 1) + (slot.label ? ': ' + slot.label : '') : undefined}
        maxLength={VIDEO_WORKSHEET_LIMITS.answer} required={!item.submission}
        value={item.submission ? (item.submission.answers[i] ?? '') : (answers[i] ?? '')}
        readOnly={Boolean(item.submission)} disabled={sending}
        placeholder={placement && !item.submission ? 'Nhập câu trả lời' : undefined}
        className={placement === 'blank'
          ? 'fc-field video-worksheet-inline-blank px-2 py-1 text-base'
          : 'exercise-field fc-field block w-full min-w-0 resize-y px-3 py-2 text-base' + (placement ? ' mt-2' : '')}
        onChange={(event) => {
          const value = event.target.value;
          const next = answers.map((answer, idx) => idx === i ? value : answer);
          setAnswers(next);
          setDraftInTab(storeVideoWorksheetDraft(studentId, assignmentId, item.assignment.questions, next, item.assignment.revision ?? 1));
        }} />
    );
    if (item.submission && grading) {
      if (placement === 'blank') {
        return <span className="inline-flex flex-wrap items-center align-middle">{field}{renderQuestionGradingResult(i, true)}</span>;
      }
      return <div className="min-w-0">{field}{renderQuestionGradingResult(i, false)}</div>;
    }
    return field;
  }

  const media = resolveVideoWorksheetMedia(item?.assignment.video_url);
  const displaySource = latest?.instructions ?? item?.assignment.instructions ?? '';
  const displayGuidance = latest?.guidance ?? item?.assignment.teacher_guidance ?? '';
  const displayLayout = latest ? latest.layout : inlineAnswers;
  const separateReceipt = Boolean(item?.submission && (latest || hiddenIndexes.size));
  const historicalLabels = new Map(Array.from(inlineAnswers?.slots.values() ?? []).flat()
    .map((slot) => [slot.index, slot.label] as const));

  return (
    <section data-testid="student-video-worksheet" data-layout={media ? 'media' : 'single'}
      className={`exercise-sheet mx-auto min-w-0 space-y-4 ${media ? 'video-worksheet--with-media' : 'max-w-4xl'}`}
      aria-labelledby="video-task-title">
      <button ref={exitTrigger} type="button" className="fc-button inline-flex items-center gap-2 px-3"
        disabled={sending} onClick={() => { if (dirty && !draftInTab) setExitPrompt(true); else onExit(); }}>
        <ArrowLeft size={17} aria-hidden="true" /> Quay lại bài tập
      </button>
      {exitPrompt && (
        <div className="fc-panel space-y-3 p-4" aria-label="Rời phiếu chưa nộp">
          <p role="status">Câu trả lời chưa nộp sẽ mất nếu em rời phiếu.</p>
          <div className="flex flex-wrap gap-2">
            <button ref={continueAnswering} type="button" className="fc-button px-3" onClick={() => {
              setExitPrompt(false);
              exitTrigger.current?.focus();
            }}>Tiếp tục làm</button>
            <button type="button" className="fc-button px-3" onClick={onExit}>Rời phiếu</button>
          </div>
        </div>
      )}
      <header className="exercise-mast space-y-2">
        <p className="fc-kicker inline-flex items-center gap-2"><PlayCircle size={16} aria-hidden="true" /> Xem video &amp; trả lời</p>
        <h1 id="video-task-title" ref={heading} tabIndex={-1}
          className="fc-heading [overflow-wrap:anywhere]">{item?.assignment.title ?? 'Phiếu video'}</h1>
        {item && <p data-testid="video-worksheet-display-version" role="status" className="text-sm text-[var(--fc-ui-muted)]">
          Nội dung đang xem: phiên bản {displayRevision}.
          {latest && (item.submission
            ? ' Biên nhận và câu trả lời đã nộp được giữ riêng, ở bên dưới.'
            : ' Nội dung đã cập nhật; các câu đã điền vẫn được giữ.')}
        </p>}
        {item && !media && <p className="text-sm text-[var(--fc-ui-muted)]">
          {item.assignment.video_url?.trim()
            ? 'Liên kết video không hợp lệ. Em có thể báo giáo viên.'
            : 'Giáo viên chưa thêm liên kết video.'}
        </p>}
      </header>

      {!item && (loadFailed ? (
        <div className="fc-panel space-y-2 p-4">
          <p role="alert">Không mở được phiếu. Hãy thử lại hoặc hỏi thầy/cô xem phiếu đã được giao cho lớp em chưa.</p>
          <button type="button" className="fc-button px-3" onClick={() => { setLoadFailed(false); setAttempt((value) => value + 1); }}>Thử tải lại</button>
        </div>
      ) : <p role="status" className="fc-panel p-4">Đang mở phiếu bài tập…</p>)}

      {item && (publicationWarning || accessDenied) && (
        <div className="fc-panel flex flex-wrap items-center gap-2 p-3 text-sm">
          <p role="status">{accessDenied
            ? 'Không còn quyền mở phiếu này. Hãy hỏi thầy/cô hoặc đăng nhập lại.'
            : 'Chưa kiểm tra được bản mới. Đang giữ bản gần nhất.'}</p>
          <button type="button" className="fc-button px-3" onClick={() => refreshPublication.current(true)}>Kiểm tra bản mới</button>
        </div>
      )}
      {item && !accessDenied && (
        <div className={`video-worksheet-columns ${media ? 'video-worksheet-columns--with-media' : ''}`}>
          {media && (
            <StudentVideoPlayer key={media.externalUrl} media={media}
              onJumpToAnswers={() => (item.submission ? receipt.current : answersHeading.current)?.focus()} />
          )}
          <div className="min-w-0 space-y-4" data-testid="video-worksheet-work">
            {displayGuidance.trim() && (
              <aside className="exercise-section min-w-0 space-y-2" aria-label="Hướng dẫn của giáo viên">
                <h2 className="font-bold">Hướng dẫn của giáo viên</h2>
                <VideoWorksheetMarkdown source={displayGuidance} />
              </aside>
            )}
            {separateReceipt && (
              <section data-testid="video-worksheet-current-copy" className="exercise-section min-w-0 space-y-3">
                <h2 className="fc-heading">Phiếu hiện tại · phiên bản {displayRevision}</h2>
                <VideoWorksheetMarkdown source={displaySource} answers={displayLayout} hiddenAnswerIndexes={displayHidden}
                  renderAnswer={slot => <span className="inline-block rounded border border-[var(--fc-ui-divider)] px-2 text-xs">Ô {slot.index + 1}</span>} />
              </section>
            )}
            {!separateReceipt && !displayLayout && (media ? (
              <details className="exercise-section video-worksheet-instructions min-w-0">
                <summary className="video-worksheet-instructions__summary">Tài liệu và hướng dẫn</summary>
                <div className="pb-4 sm:pb-6">
                  <VideoWorksheetMarkdown source={displaySource} />
                </div>
              </details>
            ) : (
              <div className="exercise-section min-w-0">
                <VideoWorksheetMarkdown source={displaySource} />
              </div>
            ))}
            <form ref={formRef} className="exercise-section min-w-0 space-y-4" onSubmit={(event) => { void submit(event); }}>
              {item.submission ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <h2 ref={receipt} tabIndex={-1} className="fc-heading video-worksheet-answer-heading inline-flex items-center gap-2">
                      <CheckCircle2 aria-hidden="true" size={20} /> Đã nộp cho giáo viên
                    </h2>
                    {cheerReceiptId === item.submission.id && <MascotSuccessCheer />}
                  </div>
                  {separateReceipt && <p className="text-sm text-[var(--fc-ui-muted)]">
                    Bản gắn với bài nộp: phiên bản {pinnedRevision}. Câu trả lời dưới đây là bản đã gửi, không đổi theo phiếu hiện tại.
                  </p>}
                  {item.submission.display_revision != null && item.submission.display_revision !== pinnedRevision &&
                    <p className="text-sm text-[var(--fc-ui-muted)]">Phiên bản hiển thị lúc gửi: {item.submission.display_revision}.</p>}
                  {recoveredEarlier && (
                    <p role="status">Máy chủ đã nhận bản trước đó. Các chỉnh sửa sau đó chưa được gửi.</p>
                  )}
                  {grading && (() => {
                    const values = Object.values(grading.items);
                    const mcqs = values.filter(x => x.kind === 'mcq');
                    const mcqCorrect = mcqs.filter(x => x.status === 'correct').length;
                    const opens = values.filter(x => x.kind === 'open');
                    const openPending = opens.filter(x => x.status === 'pending').length;
                    if (!mcqs.length && !opens.length) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] p-3 text-sm">
                        {mcqs.length > 0 && (
                          <span className="font-bold text-[var(--fc-ui-text)]">
                            Trắc nghiệm (chấm nhanh): {mcqCorrect}/{mcqs.length} đúng
                          </span>
                        )}
                        {opens.length > 0 && (
                          <span className={openPending > 0 ? 'text-fc-pending font-medium' : 'text-fc-success-ink font-semibold'}>
                            {openPending > 0
                              ? `· ${openPending} câu tự luận đang chờ giáo viên chấm & xác nhận`
                              : grading.confirmed_at
                                ? `· Giáo viên đã xác nhận kết quả tự luận (${new Date(grading.confirmed_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })})`
                                : '· Tự luận đã được giáo viên chấm điểm'}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                  <p className="whitespace-pre-wrap rounded-lg border border-[var(--fc-ui-divider)] p-3 [overflow-wrap:anywhere]">
                    {item.submission.feedback
                      ? <><strong className="block">Nhận xét của giáo viên</strong>{item.submission.feedback}</>
                      : 'Chưa có nhận xét của giáo viên.'}
                  </p>
                </div>
              ) : <h2 ref={answersHeading} tabIndex={-1} className="fc-heading video-worksheet-answer-heading">Câu trả lời của em</h2>}
              {!separateReceipt && displayLayout ? (
                <VideoWorksheetMarkdown source={displaySource} answers={displayLayout} hiddenAnswerIndexes={item.submission ? undefined : displayHidden}
                  renderAnswer={slot => answerField(slot.index, slot)} />
              ) : (
                <ol className="space-y-4" data-testid="video-worksheet-standalone-answers">
                  {item.assignment.questions.map((question, i) => !item.submission && hiddenIndexes.has(i) ? null : (
                    <li key={i} className="exercise-question space-y-2">
                      <label htmlFor={'worksheet-answer-' + i} className="block whitespace-pre-wrap font-semibold [overflow-wrap:anywhere]">
                        <span className="exercise-kicker block mb-2">Câu {i + 1}</span>{separateReceipt ? historicalLabels.get(i) || question : question}
                      </label>
                      {answerField(i)}
                    </li>
                  ))}
                </ol>
              )}
              {!item.submission && (
                <div className="space-y-3">
                  {submitFailed && !sending && (
                    <p role="alert" className="text-[var(--fc-study-error)]">
                      {displayChanged
                        ? 'Phiếu vừa thay đổi nên bài chưa được gửi. Xem bản mới rồi nộp lại.'
                        : 'Chưa xác nhận được bài đã nộp. Câu trả lời vẫn ở đây. Hãy kiểm tra phiếu mới rồi thử nộp lại.'}
                    </p>
                  )}
                  <p className="text-sm text-[var(--fc-ui-muted)]">
                    {answeredCount}/{visibleCount} câu đã điền.{' '}
                    {hiddenIndexes.size > 0 && 'Câu đã ẩn không được gửi trong lượt này. ' }
                    {dirty && draftInTab ? 'Đã giữ bản nháp trong tab này, chưa nộp.'
                      : 'Bài chỉ được gửi cho giáo viên khi em bấm Nộp bài.'}
                    {dirty && !draftInTab ? ' Đừng đóng trang khi chưa nộp: thiết bị không giữ được bản nháp.' : ''}
                  </p>
                  {sending && <p role="status" className="text-sm">Đang chờ xác nhận nộp bài…</p>}
                  <button type="submit" data-variant="primary" disabled={sending || answeredCount !== visibleCount}
                    className="fc-button inline-flex min-h-[44px] px-4">
                    {sending ? 'Đang nộp…' : submitFailed ? 'Thử nộp lại' : 'Nộp bài cho giáo viên'}
                  </button>
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
