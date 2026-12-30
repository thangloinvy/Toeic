import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, MessageSquare, Send, X } from 'lucide-react';
import type { QuestionIssueCategory, SubmitQuestionIssueInput } from '../../types';
import { issueReportService } from '../../services/modules/issueReportService';
import './readingActivityFeedback.css';

// Both feedback choices use the existing inbox category. Keep the distinction in the message.
const issues: { label: string; category: QuestionIssueCategory }[] = [
  { label: 'Sai nội dung đề bài', category: 'typo_or_display' },
  { label: 'Đáp án chưa chính xác', category: 'answer_or_grading' },
  { label: 'Hình ảnh hoặc âm thanh bị lỗi', category: 'audio_or_media' },
  { label: 'Khó thao tác', category: 'unclear_or_feedback' },
  { label: 'Góp ý khác', category: 'unclear_or_feedback' },
];

type Props = {
  context: Omit<SubmitQuestionIssueInput, 'issueCategory' | 'message'>;
  questions: string[];
};

export function ReadingActivityFeedback({ context, questions }: Props) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();

  useEffect(() => {
    if (!open) return;
    const node = dialog.current!;
    node.showModal();
    return () => {
      node.close();
      trigger.current?.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!sent || !open) return;
    const timer = window.setTimeout(() => setOpen(false), 1400);
    return () => window.clearTimeout(timer);
  }, [sent, open]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (sending) return;
    const data = new FormData(event.currentTarget);
    const issue = issues[Number(data.get('issue'))];
    const question = String(data.get('question') ?? '');
    const description = String(data.get('description') ?? '').trim();
    if (!description) {
      setError('Em hãy mô tả ngắn gọn vấn đề gặp phải.');
      return;
    }
    setSending(true);
    setError('');
    try {
      await issueReportService.submitReport({
        ...context,
        issueCategory: issue.category,
        itemLabel: question ? context.itemLabel + ' · Câu ' + question : context.itemLabel,
        message: issue.label + ' — ' + description,
        contextSnapshot: { ...context.contextSnapshot, issue_label: issue.label, question_label: question || null },
      });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa gửi được. Em thử lại nhé.');
    } finally {
      setSending(false);
    }
  }

  return <div className="reading-feedback-link no-print">
    <button type="button" ref={trigger} aria-haspopup="dialog"
      aria-label={'Báo lỗi hoặc góp ý cho ' + context.itemLabel}
      onClick={() => { setSent(false); setError(''); setOpen(true); }}>
      <MessageSquare size={16} aria-hidden /> <span>Báo lỗi hoặc góp ý</span>
    </button>
    {open && createPortal(
      <dialog className="reading-feedback-dialog" ref={dialog} aria-labelledby={title}
        onCancel={e => { e.preventDefault(); if (!sending) setOpen(false); }}
        onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget && !sending) setOpen(false); }}
        onKeyDown={e => e.stopPropagation()}>
        <div>
          <header>
            <div>
              <h2 id={title}>Báo lỗi hoặc góp ý</h2>
              <p>{context.containerTitle}</p>
              <strong>{context.itemLabel}</strong>
            </div>
            <button type="button" aria-label="Đóng" disabled={sending} onClick={() => setOpen(false)}><X size={19}/></button>
          </header>
          {sent ? <p role="status"><CheckCircle2 aria-hidden size={20} />Đã gửi góp ý</p> :
            <form onSubmit={send}>
              {questions.length > 1 && <label>Câu gặp vấn đề
                <select name="question" defaultValue="">
                  <option value="">Cả hoạt động</option>
                  {questions.map(label => <option key={label} value={label}>Câu {label}</option>)}
                </select>
              </label>}
              <label>Em gặp vấn đề gì?
                <select name="issue" required defaultValue="">
                  <option value="" disabled>Chọn loại vấn đề</option>
                  {issues.map(({ label }, i) => <option key={label} value={i}>{label}</option>)}
                </select>
              </label>
              <label>Mô tả ngắn
                <textarea name="description" required rows={3} placeholder="Ví dụ, em không nghe được âm thanh." />
              </label>
              {error && <p role="alert">{error}</p>}
              <footer>
                <button type="button" disabled={sending} onClick={() => setOpen(false)}>Hủy</button>
                <button type="submit" disabled={sending}><Send size={16} aria-hidden />{sending ? 'Đang gửi…' : 'Gửi góp ý'}</button>
              </footer>
            </form>}
        </div>
      </dialog>, document.body)}
  </div>;
}
