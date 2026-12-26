import { ArrowRight, BookOpen, Library, Lock } from 'lucide-react';
import type { JourneySection } from './readingJourneyModel';

export function ReadingContinuation({ next, onNext, onContents, onExit }: {
  next?: JourneySection;
  onNext: (id: string) => void;
  onContents: () => void;
  onExit: () => void;
}) {
  const locked = next && !next.is_unlocked;
  const label = !next ? 'Về Tủ sách' : locked ? 'Mở Mục lục'
    : next.category === 'chapter_check' ? 'Chương tiếp theo' : 'Phần tiếp theo';
  const open = () => {
    if (!next) onExit();
    else if (next.is_unlocked) onNext(next.id);
    else onContents();
  };

  return (
    <button type="button" className="book-continue" data-testid="reading-continue" onClick={open}>
      <span>
        <strong>{label}</strong>
        <small>{locked && <Lock size={13} aria-hidden />}
          {locked ? 'Chưa mở · ' : ''}{next?.title || 'Đã đến cuối sách'}
        </small>
      </span>
      {!next ? <Library size={20} aria-hidden /> : locked
        ? <BookOpen size={20} aria-hidden /> : <ArrowRight size={20} aria-hidden />}
    </button>
  );
}
