import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, CheckCircle2, KeyRound, Minus, Sparkles, X } from 'lucide-react';
import { aiCoachService } from '../../../services/modules/aiCoachService';
import {
  VIDEO_WORKSHEET_LIMITS,
  type TeacherVideoWorksheetSubmission,
  type VideoWorksheet,
  type VideoWorksheetAnswerKeyMap,
  type VideoWorksheetGradeMap,
  type VideoWorksheetGradeStatus,
  type VideoWorksheetRevisionDetail,
  type VideoWorksheetSavedGradingResponse,
  type VideoWorksheetSubmissionGradeRecord,
} from '../../../types/videoWorksheet';
import { videoWorksheetService } from '../../../services/modules/videoWorksheetService';
import {
  buildPersistableGradeMap,
  computeSubmissionGradingSummary,
  countAnswerKeyStats,
} from '../../../utils/videoWorksheetGrading';
import { TeacherVideoAnswerKeyModal } from './TeacherVideoAnswerKeyModal';
import { TeacherVideoDialog, videoTeacherButton, videoTeacherInput, videoTeacherPrimary } from './TeacherVideoDialog';

import { buildWorksheetAuthorLayout, resolveWorksheetInlineAnswers, type InlineAnswerLayout } from '../../../utils/videoWorksheetInlineAnswers';
import { VideoWorksheetMarkdown } from '../../shared/video-worksheet/VideoWorksheetMarkdown';

function submittedAnswer(submission: TeacherVideoWorksheetSubmission, index: number) {
  return submission.answers[index] || (submission.hidden_answer_indexes?.includes(index)
    ? 'Không cần trả lời vì câu đã ẩn khi nộp.' : 'Không có câu trả lời');
}

function gradeBadgeLabel(status: VideoWorksheetGradeStatus, source: 'auto' | 'teacher', kind: 'mcq' | 'open'): string {
  if (status === 'pending') return kind === 'mcq' ? 'Chưa chấm' : 'Chờ GV xác nhận';
  const prefix = source === 'auto' ? 'Tự chấm: ' : 'GV: ';
  if (status === 'correct') return `${prefix}Đúng`;
  if (status === 'partial') return `${prefix}Một phần`;
  return `${prefix}Chưa đạt`;
}

function gradeBadgeClass(status: VideoWorksheetGradeStatus): string {
  if (status === 'correct') return 'border-[var(--fc-study-success)]/35 bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]';
  if (status === 'partial') return 'border-[var(--fc-study-pending)]/30 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]';
  if (status === 'incorrect') return 'border-[var(--fc-study-error)]/35 bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]';
  return 'border-fc-control bg-fc-workspace text-fc-text';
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
      : detail && <section aria-label="Phiếu gắn với bài nộp" className="min-w-0 space-y-3 rounded-xl border border-[var(--fc-ui-divider)] p-3">
        <p className="text-sm text-[var(--fc-ui-muted)]">
          Đây là phiên bản được gắn với lượt làm. Phần Markdown học viên nhìn thấy có thể đã được cập nhật trong khi làm.
        </p>
        {detail.record.teacher_guidance && <VideoWorksheetMarkdown source={detail.record.teacher_guidance} />}
        <VideoWorksheetMarkdown source={detail.record.assignment.instructions} answers={detail.layout}
          renderAnswer={slot => <span className="inline-block max-w-full whitespace-pre-wrap rounded border border-[var(--fc-ui-divider)] px-2 text-sm [overflow-wrap:anywhere]">
            <strong>Ô trả lời {slot.index + 1}: </strong>{submittedAnswer(submission, slot.index)}
          </span>} />
      </section>)}
  </div>;
}

function VideoFeedbackForm({
  worksheetTitle,
  teacherGuidance,
  submission,
  questions,
  answerKeys,
  gradeRecord,
  busy,
  savingThis,
  onSaveFeedback,
  onSaveGrading,
  onDirty,
}: {
  worksheetTitle: string;
  teacherGuidance?: string | null;
  submission: TeacherVideoWorksheetSubmission;
  questions: readonly string[];
  answerKeys: VideoWorksheetAnswerKeyMap;
  gradeRecord?: VideoWorksheetSubmissionGradeRecord;
  busy: boolean;
  savingThis: boolean;
  onDirty: (dirty: boolean) => void;
  onSaveFeedback: (text: string) => Promise<void>;
  onSaveGrading: (grades: VideoWorksheetGradeMap, confirm: boolean, feedback?: string) => Promise<void>;
}) {
  const prefix = useId();
  const [draft, setDraft] = useState(submission.feedback ?? '');
  const [localGrades, setLocalGrades] = useState<VideoWorksheetGradeMap>(() => gradeRecord?.grades ?? {});
  const [gradingDirty, setGradingDirty] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [gradingSavedMsg, setGradingSavedMsg] = useState('');
  const [aiDraftBusy, setAiDraftBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);

  useEffect(() => {
    setDraft(submission.feedback ?? '');
  }, [submission.feedback]);

  useEffect(() => {
    setLocalGrades(gradeRecord?.grades ?? {});
    setGradingDirty(false);
  }, [gradeRecord]);

  const summary = useMemo(
    () =>
      computeSubmissionGradingSummary({
        questionCount: questions.length,
        answers: submission.answers,
        hiddenIndexes: submission.hidden_answer_indexes,
        answerKeys,
        savedGrades: localGrades,
        confirmedAt: gradeRecord?.confirmed_at ?? null,
      }),
    [questions.length, submission.answers, submission.hidden_answer_indexes, answerKeys, localGrades, gradeRecord?.confirmed_at]
  );

  const feedbackDirty = draft.trim() !== (submission.feedback ?? '');

  // Compare with the latest acknowledged feedback, including after a save.
  useEffect(() => {
    onDirty(feedbackDirty || gradingDirty);
  }, [feedbackDirty, gradingDirty, onDirty]);

  function setQuestionGrade(idx: number, verdict: Exclude<VideoWorksheetGradeStatus, 'pending'>) {
    const key = String(idx);
    setLocalGrades(prev => ({
      ...prev,
      [key]: {
        status: verdict,
        source: 'teacher',
        ...(prev[key]?.note ? { note: prev[key].note } : {}),
      },
    }));
    setGradingDirty(true);
    setGradingSavedMsg('');
    setError('');
  }

  function setQuestionNote(idx: number, noteText: string) {
    const key = String(idx);
    const existingItem = summary.items[idx];
    setLocalGrades(prev => {
      const current = prev[key];
      const status = current?.status ?? existingItem?.status ?? 'pending';
      const source = current?.source ?? existingItem?.source ?? 'teacher';
      return {
        ...prev,
        [key]: { status, source, note: noteText },
      };
    });
    setGradingDirty(true);
    setGradingSavedMsg('');
    setError('');
  }

  async function handleAiDraftOpenQuestions() {
    if (aiDraftBusy || busy) return;
    const openItems = summary.items
      .filter((it) => !it.hidden && it.kind === 'open')
      .map((it) => ({
        index: it.index,
        question: questions[it.index] ?? `Câu ${it.index + 1}`,
        studentAnswer: submission.answers[it.index] ?? '',
        referenceAnswer: it.correctAnswer || undefined,
      }));
    if (openItems.length === 0) return;

    setAiDraftBusy(true);
    setError('');
    setGradingSavedMsg('');
    try {
      const res = await aiCoachService.gradeVideoWorksheetDraft({
        worksheetTitle,
        teacherGuidance: teacherGuidance ?? undefined,
        studentName: submission.student_name,
        items: openItems,
      });
      setLocalGrades((prev) => {
        const next: VideoWorksheetGradeMap = { ...prev };
        for (const item of res.data.items) {
          next[String(item.index)] = {
            status: item.status,
            source: 'teacher',
            ...(item.note ? { note: item.note } : {}),
          };
        }
        return next;
      });
      if (res.data.overall_feedback && !draft.trim()) {
        setDraft(res.data.overall_feedback);
      }
      setGradingDirty(true);
      setGradingSavedMsg(
        `AI đã chấm nháp ${res.data.items.length} câu tự luận (${res.meta.model}). Thầy/cô rà soát và bấm Xác nhận hoàn tất.`
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Không gọi được AI chấm nháp phiếu video.'
      );
    } finally {
      setAiDraftBusy(false);
    }
  }

  async function handleSaveGradingAction(confirm: boolean) {
    if (saving.current || busy) return;
    if (confirm && !summary.canConfirm) {
      setError(`Còn ${summary.openPending} câu tự luận cần giáo viên chấm và xác nhận trước khi hoàn tất.`);
      return;
    }
    saving.current = true;
    setError('');
    setGradingSavedMsg('');
    try {
      const payload = buildPersistableGradeMap(summary);
      await onSaveGrading(payload, confirm, draft.trim() || undefined);
      setGradingDirty(false);
      setGradingSavedMsg(
        confirm
          ? 'Đã chấm và xác nhận hoàn tất bài làm.'
          : 'Đã lưu kết quả chấm tạm thời.'
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Chưa lưu được kết quả chấm.');
    } finally {
      saving.current = false;
    }
  }

  async function submitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || busy || !draft.trim() || draft.trim() === submission.feedback) return;
    saving.current = true;
    setError('');
    setAcknowledged(false);
    try {
      await onSaveFeedback(draft.trim());
      setAcknowledged(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Chưa gửi được nhận xét. Nội dung vẫn được giữ.');
    } finally {
      saving.current = false;
    }
  }

  const summaryStatusText = gradeRecord?.confirmed_at
    ? 'Đã xác nhận chấm'
    : summary.openPending > 0
      ? `Chờ xác nhận ${summary.openPending} tự luận`
      : submission.reviewed_at
        ? 'Đã nhận xét'
        : 'Chờ nhận xét';

  return (
    <details className="rounded-xl border border-[var(--fc-ui-divider)] px-3 py-1">
      <summary className="min-h-11 cursor-pointer content-center rounded text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fc-focus)]">
        <span>{submission.student_name}</span>
        {summary.mcqTotal > 0 && (
          <span className="ml-2 inline-block rounded-full border border-fc-selected-border bg-fc-selected px-2 py-0.5 text-xs font-semibold text-fc-pressed">
            TN: {summary.mcqCorrect}/{summary.mcqTotal}
          </span>
        )}
        <span className={`ml-2 inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${
          gradeRecord?.confirmed_at
            ? 'border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
            : summary.openPending > 0
              ? 'border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
              : 'border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] text-fc-text'
        }`}>
          {summaryStatusText}
        </span>
      </summary>
      <div className="space-y-3 pb-3">
        <p className="text-xs text-[var(--fc-ui-muted)]">
          Nộp lúc {new Date(submission.submitted_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
        </p>
        {submission.display_revision != null && <p className="text-xs text-[var(--fc-ui-muted)]">
          Đề hiển thị khi nộp: phiên bản {submission.display_revision}.
        </p>}

        {(summary.mcqTotal > 0 || summary.openTotal > 0) && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] px-3 py-2 text-xs">
            {summary.mcqTotal > 0 && (
              <span className="font-semibold text-[var(--fc-ui-text)]">
                Trắc nghiệm (tự chấm): {summary.mcqCorrect}/{summary.mcqTotal} đúng
              </span>
            )}
            {summary.openTotal > 0 && (
              <span className={`font-semibold ${summary.openPending > 0 ? 'text-[var(--fc-study-pending)]' : 'text-[var(--fc-study-success-ink)]'}`}>
                Tự luận: {summary.openGraded}/{summary.openTotal} câu đã chấm
              </span>
            )}
            {gradeRecord?.confirmed_at && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fc-study-success-bg)] px-2 py-0.5 font-semibold text-[var(--fc-study-success-ink)]">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                Đã xác nhận lúc {new Date(gradeRecord.confirmed_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
              </span>
            )}
          </div>
        )}

        <SubmittedVersion submission={submission} />
        {(submission.revision ?? 1) > 1 && <p className="text-xs text-[var(--fc-ui-muted)]">
          Danh sách bên dưới giữ nhãn câu gốc. Mở phiếu để xem phiên bản gắn với lượt làm.
        </p>}
        <ol className="space-y-2.5">
          {questions.map((question, index) => {
            const qItem = summary.items[index];
            const isHidden = qItem?.hidden ?? false;
            const isMcq = qItem?.kind === 'mcq';
            const badgeText = isHidden
              ? 'Câu đã ẩn'
              : gradeBadgeLabel(qItem.status, qItem.source, qItem.kind);

            return (
              <li key={index} className="break-words rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] p-3 text-sm space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-semibold min-w-0 flex-1">{index + 1}. {question}</p>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <span className="rounded border border-[var(--fc-ui-divider)] bg-white px-1.5 py-0.5 text-[11px] font-semibold text-[var(--fc-ui-muted)]">
                      {isMcq ? 'Trắc nghiệm' : 'Tự luận'}
                    </span>
                    <span className={`rounded border px-2 py-0.5 text-[11px] font-bold ${
                      isHidden ? 'border-[var(--fc-ui-divider)] bg-white text-fc-muted' : gradeBadgeClass(qItem.status)
                    }`}>
                      {badgeText}
                    </span>
                  </div>
                </div>

                <p className="rounded border border-[var(--fc-ui-divider)] bg-white px-2.5 py-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {submittedAnswer(submission, index)}
                </p>

                {!isHidden && qItem && (
                  <div className="space-y-1.5">
                    {qItem.correctAnswer && (
                      <p className={`rounded px-2.5 py-1.5 text-xs whitespace-pre-wrap [overflow-wrap:anywhere] ${
                        isMcq
                          ? 'bg-fc-selected text-fc-pressed border border-fc-selected-border'
                          : 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/25'
                      }`}>
                        <strong>{isMcq ? 'Đáp án chuẩn:' : 'Đáp án gợi ý cho giáo viên:'}</strong>{' '}
                        {qItem.correctAnswer}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-[var(--fc-ui-muted)] mr-1">
                        {isMcq ? 'Ghi đè:' : 'GV xác nhận:'}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        aria-pressed={qItem.status === 'correct' && qItem.source === 'teacher'}
                        onClick={() => setQuestionGrade(index, 'correct')}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold ${
                          qItem.status === 'correct' && qItem.source === 'teacher'
                            ? 'border-fc-success-ink bg-fc-success-ink text-white'
                            : 'border-[var(--fc-study-success)]/35 bg-white text-[var(--fc-study-success-ink)] hover:bg-[var(--fc-study-success-bg)]'
                        }`}>
                        <Check className="size-3.5" aria-hidden="true" /> Đúng
                      </button>
                      {!isMcq && (
                        <button
                          type="button"
                          disabled={busy}
                          aria-pressed={qItem.status === 'partial' && qItem.source === 'teacher'}
                          onClick={() => setQuestionGrade(index, 'partial')}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold ${
                            qItem.status === 'partial' && qItem.source === 'teacher'
                              ? 'border-fc-pending bg-fc-pending text-white'
                              : 'border-[var(--fc-study-pending)]/30 bg-white text-[var(--fc-study-pending)] hover:bg-[var(--fc-study-pending-bg)]'
                          }`}>
                          <Minus className="size-3.5" aria-hidden="true" /> Một phần
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        aria-pressed={qItem.status === 'incorrect' && qItem.source === 'teacher'}
                        onClick={() => setQuestionGrade(index, 'incorrect')}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold ${
                          qItem.status === 'incorrect' && qItem.source === 'teacher'
                            ? 'border-fc-error bg-fc-error text-white'
                            : 'border-[var(--fc-study-error)]/35 bg-white text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]'
                        }`}>
                        <X className="size-3.5" aria-hidden="true" /> Chưa đạt
                      </button>
                    </div>

                    <input
                      type="text"
                      disabled={busy}
                      maxLength={500}
                      value={localGrades[String(index)]?.note ?? ''}
                      aria-label={`Ghi chú câu ${index + 1}`}
                      onChange={e => setQuestionNote(index, e.target.value)}
                      placeholder="Ghi chú nhanh cho câu này (tùy chọn)"
                      className="block w-full rounded-md border border-[var(--fc-study-control)] bg-white px-2.5 py-1.5 text-xs text-[var(--fc-ui-text)]"
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        <div className="space-y-2 rounded-lg border border-[var(--fc-ui-divider)] bg-white p-3">
          <div className="flex flex-wrap items-center gap-2">
            {summary.openTotal > 0 ? (
              <button
                type="button"
                className={videoTeacherButton}
                disabled={busy || aiDraftBusy}
                onClick={() => void handleAiDraftOpenQuestions()}
              >
                <Sparkles className="size-4 text-[var(--fc-study-primary)]" aria-hidden="true" />
                {aiDraftBusy ? 'AI đang chấm nháp…' : 'AI Chấm nháp tự luận'}
              </button>
            ) : null}
            <button
              type="button"
              className={videoTeacherButton}
              disabled={busy || !gradingDirty}
              onClick={() => void handleSaveGradingAction(false)}
            >
              {savingThis ? 'Đang lưu…' : 'Lưu chấm nháp'}
            </button>
            <button
              type="button"
              className={videoTeacherPrimary}
              disabled={busy || !summary.canConfirm}
              onClick={() => void handleSaveGradingAction(true)}
            >
              <CheckCircle2 className="size-4" aria-hidden="true" />
              {gradeRecord?.confirmed_at ? 'Cập nhật xác nhận chấm bài' : 'Xác nhận hoàn tất chấm bài'}
            </button>
          </div>
          {!summary.canConfirm && summary.openPending > 0 && (
            <p className="text-xs font-medium text-[var(--fc-study-pending)]">
              Còn {summary.openPending} câu tự luận cần giáo viên chọn Đúng / Một phần / Chưa đạt để xác nhận hoàn tất.
            </p>
          )}
          {gradingSavedMsg && <p role="status" className="text-xs font-semibold text-[var(--fc-study-success)]">{gradingSavedMsg}</p>}
        </div>

        <form onSubmit={submitFeedback} className="space-y-2">
          <label htmlFor={`${prefix}-feedback`} className="text-sm font-bold">Nhận xét cho {submission.student_name}</label>
          <textarea id={`${prefix}-feedback`} rows={3} required maxLength={VIDEO_WORKSHEET_LIMITS.feedback} disabled={busy}
            className={videoTeacherInput} value={draft}
            onChange={event => {
              const text = event.target.value;
              setDraft(text);
              setAcknowledged(false);
            }} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className={videoTeacherPrimary}
              disabled={busy || !draft.trim() || !feedbackDirty}>
              {savingThis ? 'Đang lưu…' : submission.feedback ? 'Cập nhật nhận xét' : 'Gửi nhận xét'}
            </button>
            {acknowledged && <p role="status" className="text-sm text-[var(--fc-study-success)]">Đã lưu nhận xét.</p>}
          </div>
          {error && <p role="alert" className="text-sm text-[var(--fc-study-error)]">{error}</p>}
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
  const [answerKeys, setAnswerKeys] = useState<VideoWorksheetAnswerKeyMap>({});
  const [gradeRecords, setGradeRecords] = useState<Record<string, VideoWorksheetSubmissionGradeRecord>>({});
  const [editingKeys, setEditingKeys] = useState(false);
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
    Promise.all([
      videoWorksheetService.listTeacherSubmissions(assignment.id),
      videoWorksheetService.getTeacherSubmissionGrades(assignment.id),
    ])
      .then(([result, gradingBundle]) => {
        if (!current) return;
        setRows(result);
        setAnswerKeys(gradingBundle.answer_keys);
        setGradeRecords(gradingBundle.submission_grades);
      })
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
    } finally {
      inFlight.current = false;
      setSavingId(null);
    }
  }

  async function saveGrading(
    id: string,
    grades: VideoWorksheetGradeMap,
    confirm: boolean,
    feedback?: string
  ) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSavingId(id);
    try {
      const saved: VideoWorksheetSavedGradingResponse = await videoWorksheetService.saveTeacherSubmissionGrading(
        id,
        grades,
        confirm,
        feedback
      );
      setGradeRecords(prev => ({
        ...prev,
        [id]: {
          grades: saved.grades,
          confirmed_at: saved.confirmed_at,
          updated_at: saved.updated_at,
        },
      }));
      if (saved.feedback !== undefined || saved.reviewed_at !== undefined) {
        setRows(list =>
          list.map(item =>
            item.id === id
              ? {
                  ...item,
                  ...(saved.feedback !== undefined ? { feedback: saved.feedback } : {}),
                  ...(saved.reviewed_at !== undefined ? { reviewed_at: saved.reviewed_at } : {}),
                }
              : item
          )
        );
      }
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

  const keyStats = useMemo(() => countAnswerKeyStats(answerKeys), [answerKeys]);

  if (editingKeys) {
    return (
      <TeacherVideoAnswerKeyModal
        assignment={assignment}
        onDismiss={() => setEditingKeys(false)}
        onSaved={nextKeys => {
          setAnswerKeys(nextKeys);
        }}
      />
    );
  }

  return (
    <TeacherVideoDialog title="Bài nộp và nhận xét" description={assignment.title} onDismiss={close} busy={savingId !== null}>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] px-3 py-2 text-xs">
          <div className="text-[var(--fc-ui-text)]">
            <strong>Bộ đáp án chấm nhanh:</strong>{' '}
            {keyStats.mcqCount} trắc nghiệm · {assignment.questions.length - keyStats.mcqCount} tự luận
          </div>
          <button
            type="button"
            className={videoTeacherButton}
            disabled={savingId !== null}
            onClick={() => setEditingKeys(true)}
          >
            <KeyRound className="size-4" aria-hidden="true" /> Cài đặt / Sửa đáp án
          </button>
        </div>

        {loading ? <p role="status" className="text-sm text-[var(--fc-ui-muted)]">Đang tải bài nộp…</p>
          : error ? (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-[var(--fc-study-error)]">{error}</p>
              <button type="button" className={videoTeacherButton} onClick={() => setReload(value => value + 1)}>Thử tải lại</button>
            </div>
          ) : rows.length === 0 ? (
            <p role="status" className="text-sm text-[var(--fc-ui-muted)]">Chưa có học viên nào nộp bài.</p>
          ) : (
            <fieldset disabled={discard} className="space-y-2">
              <legend className="mb-2 text-sm font-semibold">{rows.length} bài đã nộp</legend>
              {rows.map(submission => (
                <VideoFeedbackForm
                  key={submission.id}
                  worksheetTitle={assignment.title}
                  teacherGuidance={assignment.teacher_guidance}
                  submission={submission}
                  questions={assignment.questions}
                  answerKeys={answerKeys}
                  gradeRecord={gradeRecords[submission.id]}
                  busy={savingId !== null}
                  savingThis={savingId === submission.id}
                  onSaveFeedback={text => saveFeedback(submission.id, text)}
                  onSaveGrading={(grades, confirm, feedback) => saveGrading(submission.id, grades, confirm, feedback)}
                  onDirty={dirty => { if (dirty) hasEdits.current.add(submission.id); else hasEdits.current.delete(submission.id); }}
                />
              ))}
            </fieldset>
          )}
      </div>
      <footer className="shrink-0 space-y-2 border-t border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] px-4 py-3 sm:px-6">
        {discard && <p role="status" className="text-sm">Có chấm bài hoặc nhận xét chưa lưu. Bỏ các thay đổi này?</p>}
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
