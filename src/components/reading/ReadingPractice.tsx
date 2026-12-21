import { useRef } from 'react';
import { ArrowRight, Check, Clock, ListChecks, Send, X } from 'lucide-react';
import type { ReadingBookRecord, ReadingSectionRecord } from '../../types/reading';
import type { ReadingNavRow, ReadingReviewBreakdown } from './readingQuestionNavModel';
import { ReadingPaperHeading } from './ReadingPaper';
import { renderRichTextWithInlineImages } from './ReadingActivityRenderer';
import harbor from './ellis-harbor.webp';
import sicily from './ellis-sicily.webp';
import cinema from './ellis-cinema.webp';
import './readingEdition.css';
import './readingPractice.css';

const categories = {
  pre_reading: 'Trước khi đọc', chapter_check: 'Trong khi đọc', vocabulary: 'Từ vựng',
  language: 'Ngôn ngữ', discussion: 'Thảo luận', project: 'Dự án viết',
};

// These are chapter illustrations, never substitutes for an uploaded cover or a page scan.
export function chapterIllustration(book: ReadingBookRecord, section: ReadingSectionRecord) {
  if (book.worksheet_class_id || !/^ellis island$/iu.test(book.title.trim()) ||
    /!\[.*?\]\(|<img\b/i.test(section.content_markdown ?? '')) return;
  if (section.category === 'project') return cinema;
  if (section.category === 'pre_reading') return harbor;
  if (section.category !== 'chapter_check') return;
  const chapter = section.title.match(/^(?:chapter|chương)\s+0*([12])\b/iu)?.[1];
  return chapter === '1' ? harbor : chapter === '2' ? sicily : undefined;
}

export function ReadingReference({ section, title, text, art, model, hideArt = false }: {
  section: ReadingSectionRecord; title: string; text: string; art?: string; model: boolean; hideArt?: boolean;
}) {
  return <article className="book-reference">
    {model ? <header className="edition-chapter"><p>Sau khi đọc · Bài mẫu</p><h2>{title}</h2></header>
      : <ReadingPaperHeading section={{ ...section, title }} />}
    {art && !hideArt && <img className="book-illustration" src={art} alt="" width={1200} height={400} />}
    {renderRichTextWithInlineImages(text, 'book-reference-text')}
  </article>;
}

export function PracticeHeading({ section, title, rows, review, score, manual, breakdown, showAnswers = true }: {
  section: ReadingSectionRecord; title: string; rows: ReadingNavRow[];
  review: boolean; score?: string; manual: boolean;
  breakdown?: ReadingReviewBreakdown;
  showAnswers?: boolean;
}) {
  const completed = rows.filter(row => row.answered).length;
  const unit = rows.some(row => row.itemId === null) ? 'mục' : 'câu';
  const hasAutoCounts = showAnswers && Boolean(breakdown && breakdown.autoTotal > 0);
  const showPendingCount = Boolean((breakdown && breakdown.pending > 0) || manual);
  return <div className="book-practice-heading">
    <div>
      <p>{review ? 'Đã nộp' : categories[section.category]}{manual && ' · Chờ giáo viên chấm'}</p>
      <h3>{review ? (title || score || 'Xem lại bài làm') : title}</h3>
    </div>
    {review ? (
      <div className="book-review-breakdown" data-testid="reading-review-breakdown" role="status">
        <span className="sr-only">Đã nộp</span>
        {hasAutoCounts && breakdown && (
          <>
            <span className="book-bd-chip is-correct"><Check size={13} aria-hidden />{breakdown.correct} đúng</span>
            <span className="book-bd-chip is-fix"><X size={13} aria-hidden />{breakdown.needsFix} cần sửa</span>
          </>
        )}
        {showPendingCount && (
          <span className="book-bd-chip is-pending"><Clock size={13} aria-hidden />{breakdown?.pending || 1} chờ chấm</span>
        )}
        {!hasAutoCounts && !showPendingCount && (
          <span className="book-bd-chip is-neutral">Đã nộp</span>
        )}
      </div>
    ) : !review && rows.length > 0 && <label aria-label={`Đã làm ${completed}/${rows.length} ${unit}`}>
      <span className="book-practice-count">{completed}/{rows.length}</span>
      <progress aria-label="Tiến độ bài tập" max={rows.length} value={completed} />
    </label>}
  </div>;
}

export function CheckBeforeSubmit({ missing, onReturn, onSubmit, disabled, label, subtle = false }: {
  missing: number; onReturn: () => void; onSubmit: () => void; disabled: boolean; label?: string; subtle?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button
      type="button"
      disabled={disabled}
      className={subtle ? 'book-submit book-submit--subtle' : 'book-submit'}
      data-incomplete={missing > 0}
      onClick={() => missing ? dialog.current?.showModal() : onSubmit()}
    >
      <span>{disabled ? 'Đang nộp...' : label ?? (missing > 0 ? 'Nộp mục này' : 'Nộp bài')}</span>
      {!subtle && <Send aria-hidden size={18} />}
    </button>
    <dialog className="book-submit-check" ref={dialog} aria-label="Kiểm tra trước khi nộp">
      <ListChecks aria-hidden size={24} />
      <h3>Còn {missing} mục chưa trả lời</h3>
      <p>Em có muốn quay lại hoàn thành trước khi nộp?</p>
      <button type="button" className="book-submit" onClick={() => { dialog.current?.close(); onReturn(); }}>
        Quay lại làm tiếp <ArrowRight size={18} aria-hidden />
      </button>
      <button type="button" disabled={disabled} onClick={() => { dialog.current?.close(); onSubmit(); }}>Vẫn nộp bài</button>
    </dialog>
  </>;
}
