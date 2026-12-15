import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { VIDEO_WORKSHEET_LIMITS, type TeacherVideoWorksheetSubmission, type VideoWorksheet, type VideoWorksheetRevisionDetail } from '../../../types/videoWorksheet';
import { videoWorksheetService } from '../../../services/modules/videoWorksheetService';
import { TeacherVideoDialog, videoTeacherButton, videoTeacherInput, videoTeacherPrimary } from './TeacherVideoDialog';

import { buildWorksheetAuthorLayout, resolveWorksheetInlineAnswers, type InlineAnswerLayout } from '../../../utils/videoWorksheetInlineAnswers';
import { VideoWorksheetMarkdown } from '../../shared/video-worksheet/VideoWorksheetMarkdown';

function submittedAnswer(submission: TeacherVideoWorksheetSubmission, index: number) {
  return submission.answers[index] || (submission.hidden_answer_indexes?.includes(index)
    ? 'Không cần trả lời vì câu đã ẩn khi nộp.' : 'Không có câu trả lời');
}

function SubmittedVersion({ submission }: { submission: TeacherVideoWorksheetSubmission }) {
  const [detail, setDetail] = useState<{ record: VideoWorksheetRevisionDetail; layout: InlineAnswerLayout | null } | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function toggle() {
    if (open || detail) { setOpen(value => !value); return; }
    setOpen(true);
    setBusy(true);
    setError('');
    try {
      const record = await videoWorksheetService.getTeacherSubmissionRevision(submission.assignment_id, submission.id);
      const a = record.assignment;
      if (a.id !== submission.assignment_id || record.revision !== (submission.revision ?? 1)) {
        throw new Error('Không xác nhận được phiên bản gắn với bài nộp.');
      }
      const numbered = a.numbered_revision ? buildWorksheetAuthorLayout(a.instructions) : null;
      if (numbered && (numbered.kind !== 'inline' || numbered.layout.count !== a.questions.length)) {
        throw new Error('Không hiển thị được vị trí trả lời của phiên bản này.');
      }
      const layout = numbered?.kind === 'inline' ? numbered.layout : await resolveWorksheetInlineAnswers(a.instructions, a.questions);
      setDetail({ record, layout });
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Không tải được phiên bản.'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2">
    <button type="button" className={videoTeacherButton} disabled={busy} aria-expanded={open} onClick={() => void toggle()}>
      {open ? 'Ẩn nội dung phiếu' : 'Xem phiếu gắn với bài nộp'} · Phiên bản {submission.revision ?? 1}
    </button>
    {open && (busy ? <p role="status">Đang tải phiên bản…</p> : error ? <p role="alert">{error}</p>
      : detail && <section aria-label="Phiếu gắn với bài nộp" className="min-w-0 space-y-3 rounded-xl border border-[var(--atelier-rule)] p-3">
        <p className="text-sm text-[var(--atelier-muted)]">
          Đây là phiên bản được gắn với lượt làm. Phần Markdown học viên nhìn thấy có thể đã được cập nhật trong khi làm.
        </p>
        {detail.record.teacher_guidance && <VideoWorksheetMarkdown source={detail.record.teacher_guidance} />}
        <VideoWorksheetMarkdown source={detail.record.assignment.instructions} answers={detail.layout}
          renderAnswer={slot => <span className="inline-block max-w-full whitespace-pre-wrap rounded border border-[var(--atelier-rule)] px-2 text-sm [overflow-wrap:anywhere]">
            <strong>Ô trả lời {slot.index + 1}: </strong>{submittedAnswer(submission, slot.index)}
          </span>} />
      </section>)}
  </div>;
}

function VideoFeedbackForm({ submission, questions, busy, savingThis, onSave, onDirty }: {
  submission: TeacherVideoWorksheetSubmission;
  questions: readonly string[];
  busy: boolean;
  savingThis: boolean;
  onDirty: (dirty: boolean) => void;
  onSave: (text: string) => Promise<void>;
}) {
  const prefix = useId();
  const [draft, setDraft] = useState(submission.feedback ?? '');
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || busy || !draft.trim() || draft.trim() === submission.feedback) return;
    saving.current = true;
    setError('');
    setAcknowledged(false);
    try {
      await onSave(draft.trim());
      setAcknowledged(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Chưa gửi được nhận xét. Nội dung vẫn được giữ.');
    } finally {
      saving.current = false;
    }
  }

  return (
    <details className="rounded-xl border border-[var(--atelier-rule)] px-3 py-1">
      <summary className="min-h-11 cursor-pointer content-center rounded text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--atelier-focus)]">
        {submission.student_name} · {submission.reviewed_at ? 'Đã nhận xét' : 'Chờ nhận xét'}
      </summary>
      <div className="space-y-3 pb-3">
        <p className="text-xs text-[var(--atelier-muted)]">
          Nộp lúc {new Date(submission.submitted_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
        </p>
        {submission.display_revision != null && <p className="text-xs text-[var(--atelier-muted)]">
          Đề hiển thị khi nộp: phiên bản {submission.display_revision}.
        </p>}
        <SubmittedVersion submission={submission} />
        {(submission.revision ?? 1) > 1 && <p className="text-xs text-[var(--atelier-muted)]">
          Danh sách bên dưới giữ nhãn câu gốc. Mở phiếu để xem phiên bản gắn với lượt làm.
        </p>}
        <ol className="space-y-2">
          {questions.map((question, index) => (
            <li key={index} className="break-words rounded-lg bg-[var(--atelier-paper)] p-3 text-sm">
              <p className="font-semibold">{index + 1}. {question}</p>
              <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{submittedAnswer(submission, index)}</p>
            </li>
          ))}
        </ol>
        <form onSubmit={submit} className="space-y-2">
          <label htmlFor={`${prefix}-feedback`} className="text-sm font-bold">Nhận xét cho {submission.student_name}</label>
          <textarea id={`${prefix}-feedback`} rows={3} required maxLength={VIDEO_WORKSHEET_LIMITS.feedback} disabled={busy}
            className={videoTeacherInput} value={draft}
            onChange={event => {
              const text = event.target.value;
              setDraft(text);
              onDirty(text.trim() !== (submission.feedback ?? ''));
              setAcknowledged(false);
            }} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className={videoTeacherPrimary}
              disabled={busy || !draft.trim() || draft.trim() === submission.feedback}>
              {savingThis ? 'Đang lưu…' : submission.feedback ? 'Cập nhật nhận xét' : 'Gửi nhận xét'}
            </button>
            {acknowledged && <p role="status" className="text-sm text-[var(--atelier-success)]">Đã lưu nhận xét.</p>}
          </div>
          {error && <p role="alert" className="text-sm text-[var(--atelier-danger)]">{error}</p>}
        </form>
      </div>
    </details>
  );
}

export function TeacherVideoSubmissions({ assignment, onDismiss }: {
  assignment: VideoWorksheet;
  onDismiss: () => void;
}) {
  const [rows, setRows] = useState<TeacherVideoWorksheetSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const inFlight = useRef(false);
  const hasEdits = useRef(new Set<string>());
  const [discard, setDiscard] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (discard) keepRef.current?.focus(); }, [discard]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    videoWorksheetService.listTeacherSubmissions(assignment.id)
      .then(result => { if (current) setRows(result); })
      .catch(reason => { if (current) setError(reason instanceof Error ? reason.message : 'Không tải được bài nộp.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [assignment.id, reload]);

  async function saveFeedback(id: string, text: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSavingId(id);
    try {
      const saved = await videoWorksheetService.saveFeedback(id, text);
      setRows(list => list.map(item => item.id === id ? { ...item, ...saved } : item));
      hasEdits.current.delete(id);
    } finally {
      inFlight.current = false;
      setSavingId(null);
    }
  }

  function close() {
    if (inFlight.current) return;
    if (hasEdits.current.size) setDiscard(true);
    else onDismiss();
  }

  return (
    <TeacherVideoDialog title="Bài nộp và nhận xét" description={assignment.title} onDismiss={close} busy={savingId !== null}>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-6">
        {loading ? <p role="status" className="text-sm text-[var(--atelier-muted)]">Đang tải bài nộp…</p>
          : error ? (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-[var(--atelier-danger)]">{error}</p>
              <button type="button" className={videoTeacherButton} onClick={() => setReload(value => value + 1)}>Thử tải lại</button>
            </div>
          ) : rows.length === 0 ? (
            <p role="status" className="text-sm text-[var(--atelier-muted)]">Chưa có học viên nào nộp bài.</p>
          ) : (
            <fieldset disabled={discard} className="space-y-2">
              <legend className="mb-2 text-sm font-semibold">{rows.length} bài đã nộp</legend>
              {rows.map(submission => (
                <VideoFeedbackForm key={submission.id} submission={submission} questions={assignment.questions}
                  busy={savingId !== null} savingThis={savingId === submission.id} onSave={text => saveFeedback(submission.id, text)}
                  onDirty={dirty => { if (dirty) hasEdits.current.add(submission.id); else hasEdits.current.delete(submission.id); }} />
              ))}
            </fieldset>
          )}
      </div>
      <footer className="shrink-0 space-y-2 border-t border-[var(--atelier-rule)] bg-[var(--atelier-paper)] px-4 py-3 sm:px-6">
        {discard && <p role="status" className="text-sm">Có nhận xét chưa lưu. Bỏ các thay đổi này?</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {discard ? (
            <>
              <button type="button" ref={keepRef} className={videoTeacherButton} onClick={() => setDiscard(false)}>Tiếp tục nhận xét</button>
              <button type="button" className={videoTeacherPrimary} onClick={onDismiss}>Bỏ thay đổi</button>
            </>
          ) : <button type="button" className={videoTeacherButton} disabled={savingId !== null} onClick={close}>Đóng danh sách</button>}
        </div>
      </footer>
    </TeacherVideoDialog>
  );
}
