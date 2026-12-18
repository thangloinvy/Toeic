import { MascotSuccessCheer } from '../mascots/MascotSuccessCheer';
import { FluencyMascot } from './FluencyMascot';
import { useId } from 'react';
import { ArrowRight, BookOpen, Check, Lock } from 'lucide-react';
import type { getReadingJourney } from './readingJourneyModel';
import './readingJourney.css';

export function ReadingJourney({ journey, hasActivities, chapterDone, bookDone, cheer = false, onNext, onContents }: {
  journey: NonNullable<ReturnType<typeof getReadingJourney>>;
  hasActivities: boolean;
  chapterDone: boolean;
  bookDone: boolean;
  cheer?: boolean;
  onNext: (sectionId: string) => void;
  onContents: () => void;
}) {
  const title = useId();
  const { current, next, preview, remaining } = journey;
  return <section className="reading-journey" data-testid="reading-journey" aria-labelledby={title}>
    <header>
      <div><p>ĐỌC MỞ RỘNG</p><h2 id={title}>Hành trình đọc</h2></div>
      <button type="button" className="reading-journey-link" onClick={onContents}>
        <BookOpen size={16} aria-hidden /> Mở Mục lục
      </button>
    </header>
    <ol>
      <li className="reading-journey-done">
        <span className="reading-journey-marker" aria-hidden><Check size={15} /></span>
        <div>
          <strong>{current.title}</strong>
          <small>{hasActivities ? 'Đã nộp' : 'Đã đánh dấu đọc'}</small>
          {bookDone ? <small>Em đã hoàn thành cả cuốn sách.</small> : chapterDone ? <small>Em đã hoàn thành chương này.</small> : null}
          <small className="fluency-mascot-hint">
            {hasActivities ? 'Em có thể xem lại bài bên dưới.' : 'Tiến độ đọc đã được lưu.'}
          </small>
        </div>
        {!bookDone && next && !next.is_unlocked
          ? <FluencyMascot variant="reading" state="waiting" />
          : cheer ? <MascotSuccessCheer />
            : <FluencyMascot variant="milestone" state={bookDone ? 'book' : chapterDone ? 'chapter' : 'receipt'} />}
      </li>
      {next ? <li className="reading-journey-next">
        <span className="reading-journey-marker" aria-hidden>{next.is_unlocked ? <ArrowRight size={15} /> : <Lock size={14} />}</span>
        <div><small>Phần kế tiếp</small><strong>{next.title}</strong>
          {!next.is_unlocked && <small>Phần này chưa mở cho em.</small>}
        </div>
        {next.is_unlocked && <button className="reading-journey-continue" type="button" onClick={() => onNext(next.id)}>
          {next.category === 'chapter_check' || next.category === 'vocabulary' ? 'Đọc tiếp' : 'Làm tiếp'} <ArrowRight size={16} aria-hidden />
        </button>}
      </li> : <li className="reading-journey-end"><span className="reading-journey-marker" aria-hidden />
        <div><strong>Đây là phần cuối của sách</strong><small>Em có thể mở Mục lục để xem lại các phần khác.</small></div>
      </li>}
      {preview.map(section => <li key={section.id}>
        <span className="reading-journey-marker" aria-hidden />
        <div><strong>{section.title}</strong><small>Sắp tới</small></div>
      </li>)}
      {remaining > 0 && <li><span className="reading-journey-marker" aria-hidden />
        <div><button type="button" className="reading-journey-link" onClick={onContents}>Xem {remaining} phần còn lại trong Mục lục</button></div>
      </li>}
    </ol>
  </section>;
}
