import { useRef } from 'react';
import { ArrowRight, ListChecks, Send } from 'lucide-react';
import type { ReadingBookRecord, ReadingSectionRecord } from '../../types/reading';
import { readingNavKey, type ReadingNavRow } from './readingQuestionNavModel';
import { ReadingPaperHeading } from './ReadingPaper';
import { renderRichTextWithInlineImages } from './ReadingActivityRenderer';
import harbor from './ellis-harbor.jpg';
import sicily from './ellis-sicily.jpg';
import cinema from './ellis-cinema.jpg';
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

export function ReadingReference({ section, title, text, art, model }: {
  section: ReadingSectionRecord; title: string; text: string; art?: string; model: boolean;
}) {
  return <article className="book-reference">
    {model ? <header className="edition-chapter"><p>Sau khi đọc · Bài mẫu</p><h2>{title}</h2></header>
      : <ReadingPaperHeading section={{ ...section, title }} />}
    {art && <img className="book-illustration" src={art} alt="" width={1920} height={640} />}
    {renderRichTextWithInlineImages(text, 'book-reference-text')}
  </article>;
}

export function PracticeHeading({ section, title, rows, review, score, manual }: {
  section: ReadingSectionRecord; title: string; rows: ReadingNavRow[];
  review: boolean; score?: string; manual: boolean;
}) {
  const completed = rows.filter(row => row.answered).length;
  const unit = rows.some(row => row.itemId === null) ? 'mục' : 'câu';
  return <div className="book-practice-heading">
    <div>
      <p>{review ? 'Đã nộp' : categories[section.category]}{manual && ' · Chờ giáo viên chấm'}</p>
      <h3>{review ? score || 'Xem lại bài làm' : title}</h3>
    </div>
    {!review && rows.length > 0 && <label>Đã làm {completed}/{rows.length} {unit}
      <progress aria-label="Tiến độ bài tập" max={rows.length} value={completed} />
    </label>}
  </div>;
}

export function ShortQuestionMap({ rows, current, onSelect }: {
  rows: ReadingNavRow[]; current?: ReadingNavRow; onSelect: (row: ReadingNavRow) => void;
}) {
  return <nav className="book-short-map" aria-label="Chọn câu">
    {rows.map(row => <button type="button" key={readingNavKey(row)} data-answered={row.answered}
      aria-current={row === current ? 'step' : undefined}
      aria-label={`Câu ${row.label}, ${row.answered ? 'đã làm' : 'chưa làm'}`}
      onClick={() => onSelect(row)}>{row.label}</button>)}
  </nav>;
}

export function CheckBeforeSubmit({ missing, onReturn, onSubmit, disabled }: {
  missing: number; onReturn: () => void; onSubmit: () => void; disabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" disabled={disabled} className="book-submit"
      onClick={() => missing ? dialog.current?.showModal() : onSubmit()}>
      <span>{disabled ? 'Đang nộp...' : 'Nộp mục này'}</span><Send aria-hidden size={18} />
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
