import { ArrowLeft, CheckCircle2, PlayCircle } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { videoWorksheetService } from '../../services/modules/videoWorksheetService';
import {
  VIDEO_WORKSHEET_LIMITS,
  type StudentVideoWorksheetItem, type VideoWorksheetSubmission,
} from '../../types/videoWorksheet';
import { clearVideoWorksheetDrafts, preferredVideoWorksheetRevision, readVideoWorksheetDraft, storeVideoWorksheetDraft } from '../../utils/studentVideoWorksheetDraft';
import { VideoWorksheetMarkdown } from '../shared/video-worksheet/VideoWorksheetMarkdown';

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

export function StudentVideoWorksheet({ studentId, assignmentId, onExit, onSubmitted }: StudentVideoWorksheetProps) {
  const [item, setItem] = useState<StudentVideoWorksheetItem | null>(null);
  const [inlineAnswers, setInlineAnswers] = useState<InlineAnswerLayout | null>(null);
  const [answers, setAnswers] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const [submitFailed, setSubmitFailed] = useState(false);
  const [exitPrompt, setExitPrompt] = useState(false);
  const [draftInTab, setDraftInTab] = useState(false);
  const [recoveredEarlier, setRecoveredEarlier] = useState(false);
  const mounted = useRef(false);
  const exitTrigger = useRef<HTMLButtonElement>(null);
  const continueAnswering = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const receipt = useRef<HTMLHeadingElement>(null);
  const answersHeading = useRef<HTMLHeadingElement>(null);
  const inFlight = useRef(false);
  const answeredCount = answers.filter((answer) => answer.trim()).length;
  const dirty = !item?.submission && answers.some((answer) => answer.length > 0);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let current = true;
    const preferred = preferredVideoWorksheetRevision(studentId, assignmentId);
    videoWorksheetService.getStudent(studentId, assignmentId, preferred)
      .then(async (record) => {
        if (!current) return;
        const revision = record.assignment.revision ?? 1;
        if (!record.submission && preferred !== undefined && preferred !== revision) throw new Error('Unexpected worksheet revision');
        if (record.assignment.id !== assignmentId || (record.submission &&
            (record.submission.assignment_id !== assignmentId || record.submission.student_id !== studentId ||
             (record.submission.revision ?? 1) !== revision))) throw new Error('Unexpected worksheet receipt');
        const layout = await resolveAssignmentLayout(record.assignment);
        if (!current) return;
        setInlineAnswers(layout);
        setItem(record);
        if (record.submission) clearVideoWorksheetDrafts(studentId, assignmentId);
        const draft = record.submission ? null : readVideoWorksheetDraft(studentId, assignmentId, record.assignment.questions, revision);
        setDraftInTab(draft !== null);
        setAnswers(record.assignment.questions.map((_, i) => record.submission?.answers[i] ?? draft?.[i] ?? ''));
      })
      .catch(() => { if (current) setLoadFailed(true); });
    return () => { current = false; };
  }, [studentId, assignmentId, attempt]);

  const hasItem = Boolean(item);
  const hasSubmission = Boolean(item?.submission);
  useEffect(() => {
    if (hasSubmission) receipt.current?.focus();
    else if (hasItem) heading.current?.focus();
  }, [hasItem, hasSubmission]);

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
    if (!item || item.submission || inFlight.current || answeredCount !== item.assignment.questions.length) return;
    const revision = item.assignment.revision ?? 1;
    inFlight.current = true;
    setSending(true);
    setSubmitFailed(false);
    setExitPrompt(false);
    try {
      const submission = await videoWorksheetService.submitStudent(studentId, assignmentId, answers, revision);
      if ((submission.revision ?? 1) !== revision) throw new Error('Unexpected receipt revision');
      if (mounted.current) confirmReceipt(submission);
    } catch {
      if (!mounted.current) return;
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
          const earlier = receivedRevision !== revision || answers.length !== record.submission.answers.length ||
            answers.some((answer, i) => answer.trim() !== record.submission?.answers[i]?.trim());
          confirmReceipt(record.submission, earlier, record);
          return;
        }
      } catch {
        // The connection may still be unavailable. Keep the local answer buffer.
      }
      if (mounted.current) setSubmitFailed(true);
    } finally {
      inFlight.current = false;
      if (mounted.current) setSending(false);
    }
  };

  function answerField(i: number, slot?: InlineAnswerSlot) {
    const placement = slot?.placement;
    if (!item) return null;
    return (
      <textarea id={'worksheet-answer-' + i} rows={placement === 'blank' ? 1 : 3}
        aria-label={slot ? 'Câu trả lời ' + (i + 1) + (slot.label ? ': ' + slot.label : '') : undefined}
        maxLength={VIDEO_WORKSHEET_LIMITS.answer} required
        value={item.submission ? (item.submission.answers[i] ?? '') : (answers[i] ?? '')}
        readOnly={Boolean(item.submission)} disabled={sending}
        placeholder={placement && !item.submission ? 'Nhập câu trả lời' : undefined}
        className={placement === 'blank'
          ? 'atelier-field video-worksheet-inline-blank px-2 py-1 text-base'
          : 'atelier-field block w-full min-w-0 resize-y px-3 py-2 text-base' + (placement ? ' mt-2' : '')}
        onChange={(event) => {
          const value = event.target.value;
          const next = answers.map((answer, idx) => idx === i ? value : answer);
          setAnswers(next);
          setDraftInTab(storeVideoWorksheetDraft(studentId, assignmentId, item.assignment.questions, next, item.assignment.revision ?? 1));
        }} />
    );
  }

  const media = resolveVideoWorksheetMedia(item?.assignment.video_url);

  return (
    <section data-testid="student-video-worksheet" data-layout={media ? 'media' : 'single'}
      className={`mx-auto min-w-0 space-y-4 ${media ? 'video-worksheet--with-media' : 'max-w-4xl'}`}
      aria-labelledby="video-task-title">
      <button ref={exitTrigger} type="button" className="atelier-button inline-flex items-center gap-2 px-3"
        disabled={sending} onClick={() => { if (dirty && !draftInTab) setExitPrompt(true); else onExit(); }}>
        <ArrowLeft size={17} aria-hidden="true" /> Quay lại bài tập
      </button>
      {exitPrompt && (
        <div className="atelier-panel space-y-3 p-4" aria-label="Rời phiếu chưa nộp">
          <p role="status">Câu trả lời chưa nộp sẽ mất nếu em rời phiếu.</p>
          <div className="flex flex-wrap gap-2">
            <button ref={continueAnswering} type="button" className="atelier-button px-3" onClick={() => {
              setExitPrompt(false);
              exitTrigger.current?.focus();
            }}>Tiếp tục làm</button>
            <button type="button" className="atelier-button px-3" onClick={onExit}>Rời phiếu</button>
          </div>
        </div>
      )}
      <header className="atelier-panel space-y-2 p-4 sm:p-6">
        <p className="atelier-kicker inline-flex items-center gap-2"><PlayCircle size={16} aria-hidden="true" /> Xem video &amp; trả lời</p>
        <h1 id="video-task-title" ref={heading} tabIndex={-1}
          className="atelier-heading [overflow-wrap:anywhere]">{item?.assignment.title ?? 'Phiếu video'}</h1>
        {item && !media && <p className="text-sm text-[var(--atelier-muted)]">
          {item.assignment.video_url?.trim()
            ? 'Liên kết video không hợp lệ. Em có thể báo giáo viên.'
            : 'Giáo viên chưa thêm liên kết video.'}
        </p>}
      </header>

      {!item && (loadFailed ? (
        <div className="atelier-panel space-y-2 p-4">
          <p role="alert">Không mở được phiếu. Hãy thử lại hoặc hỏi thầy/cô xem phiếu đã được giao cho lớp em chưa.</p>
          <button type="button" className="atelier-button px-3" onClick={() => { setLoadFailed(false); setAttempt((value) => value + 1); }}>Thử tải lại</button>
        </div>
      ) : <p role="status" className="atelier-panel p-4">Đang mở phiếu bài tập…</p>)}

      {item && (
        <div className={`video-worksheet-columns ${media ? 'video-worksheet-columns--with-media' : ''}`}>
          {media && (
            <StudentVideoPlayer key={media.externalUrl} media={media}
              onJumpToAnswers={() => (item.submission ? receipt.current : answersHeading.current)?.focus()} />
          )}
          <div className="min-w-0 space-y-4" data-testid="video-worksheet-work">
            {item.assignment.teacher_guidance?.trim() && (
              <aside className="atelier-panel min-w-0 space-y-2 p-4 sm:p-6" aria-label="Hướng dẫn của giáo viên">
                <h2 className="font-bold">Hướng dẫn của giáo viên</h2>
                <VideoWorksheetMarkdown source={item.assignment.teacher_guidance} />
              </aside>
            )}
            {!inlineAnswers && (media ? (
              <details className="atelier-panel video-worksheet-instructions min-w-0 px-4 sm:px-6">
                <summary className="video-worksheet-instructions__summary">Tài liệu và hướng dẫn</summary>
                <div className="pb-4 sm:pb-6">
                  <VideoWorksheetMarkdown source={item.assignment.instructions} />
                </div>
              </details>
            ) : (
              <div className="atelier-panel min-w-0 p-4 sm:p-6">
                <VideoWorksheetMarkdown source={item.assignment.instructions} />
              </div>
            ))}
            <form className="atelier-panel min-w-0 space-y-4 p-4 sm:p-6" onSubmit={(event) => { void submit(event); }}>
              {item.submission ? (
                <div className="space-y-2">
                  <h2 ref={receipt} tabIndex={-1} className="atelier-heading video-worksheet-answer-heading inline-flex items-center gap-2">
                    <CheckCircle2 aria-hidden="true" size={20} /> Đã nộp cho giáo viên
                  </h2>
                  {recoveredEarlier && (
                    <p role="status">Máy chủ đã nhận bản trước đó. Các chỉnh sửa sau đó chưa được gửi.</p>
                  )}
                  <p className="whitespace-pre-wrap rounded-lg border border-[var(--atelier-rule)] p-3 [overflow-wrap:anywhere]">
                    {item.submission.feedback
                      ? <><strong className="block">Nhận xét của giáo viên</strong>{item.submission.feedback}</>
                      : 'Chưa có nhận xét của giáo viên.'}
                  </p>
                </div>
              ) : <h2 ref={answersHeading} tabIndex={-1} className="atelier-heading video-worksheet-answer-heading">Câu trả lời của em</h2>}
              {inlineAnswers ? (
                <VideoWorksheetMarkdown source={item.assignment.instructions} answers={inlineAnswers}
                  renderAnswer={slot => answerField(slot.index, slot)} />
              ) : (
                <ol className="space-y-4" data-testid="video-worksheet-standalone-answers">
                  {item.assignment.questions.map((question, i) => (
                    <li key={i} className="space-y-1.5">
                      <label htmlFor={'worksheet-answer-' + i} className="block whitespace-pre-wrap font-semibold [overflow-wrap:anywhere]">
                        {i + 1}. {question}
                      </label>
                      {answerField(i)}
                    </li>
                  ))}
                </ol>
              )}
              {!item.submission && (
                <div className="space-y-3">
                  {submitFailed && !sending && (
                    <p role="alert" className="text-[var(--atelier-danger)]">
                      Chưa xác nhận được bài đã nộp. Câu trả lời vẫn ở đây; em có thể thử nộp lại.
                    </p>
                  )}
                  <p className="text-sm text-[var(--atelier-muted)]">
                    {answeredCount}/{item.assignment.questions.length} câu đã điền.{' '}
                    {dirty && draftInTab ? 'Đã giữ bản nháp trong tab này, chưa nộp.'
                      : 'Bài chỉ được gửi cho giáo viên khi em bấm Nộp bài.'}
                    {dirty && !draftInTab ? ' Đừng đóng trang khi chưa nộp: thiết bị không giữ được bản nháp.' : ''}
                  </p>
                  {sending && <p role="status" className="text-sm">Đang chờ xác nhận nộp bài…</p>}
                  <button type="submit" data-variant="primary" disabled={sending || answeredCount !== item.assignment.questions.length}
                    className="atelier-button inline-flex min-h-[44px] px-4">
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
