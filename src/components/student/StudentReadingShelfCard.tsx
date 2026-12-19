import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { StudentReadingShelfModel } from '../../utils/studentReadingShelf';
import { ReadingBookCover } from '../reading/ReadingBookCover';

interface StudentReadingShelfCardProps {
  shelf: StudentReadingShelfModel;
  onOpenBook: (bookId: string) => void;
  onOpenBookshelf: () => void;
}

export const StudentReadingShelfCard: React.FC<StudentReadingShelfCardProps> = ({
  shelf, onOpenBook, onOpenBookshelf,
}) => {
  if (!shelf.totalCount) return null;
  return (
    <section data-testid="student-reading-shelf" aria-labelledby="student-reading-shelf-title"
      className="today-reading-shelf">
      <div className="today-feed-heading">
        <h3 id="student-reading-shelf-title">Đọc mở rộng</h3>
        <button type="button" className="today-text-action" data-testid="open-reading-bookshelf-btn"
          onClick={onOpenBookshelf}>Mở tủ sách</button>
      </div>
      {shelf.activeBooks.map((book) => (
        <article className="today-book-row" key={book.bookId} data-testid={`reading-shelf-book-${book.bookId}`}>
          <ReadingBookCover title={book.title} coverUrl={book.coverUrl} level={book.level}
            size="card" onClick={() => onOpenBook(book.bookId)} />
          <div className="min-w-0">
            {(book.hasRedo || book.hasUnreadFeedback) && (
              <p className="mb-1 text-xs font-semibold text-[var(--atelier-danger)]">{book.statusBadgeLabel}</p>
            )}
            <h4 id={`reading-shelf-title-${book.bookId}`}>{book.title}</h4>
            <p className="mt-1 text-xs leading-relaxed text-[var(--atelier-muted)]">{book.subtitle}</p>
            {!/(?:hoàn thành|đã xong)\s+\d+\s*\//i.test(book.subtitle) && (
            <p className="mt-1 text-xs text-[var(--atelier-muted)]">
              Đã xong {book.completedSections}/{book.totalSections} mục
              {book.avgWpm > 0 ? ` · ${book.avgWpm} WPM` : ''}
            </p>)}
            {book.teacherNote && <p className="mt-1 text-xs text-[var(--atelier-muted)]">Thầy/cô: {book.teacherNote}</p>}
            <button type="button" data-testid={`reading-shelf-open-${book.bookId}`}
              aria-describedby={`reading-shelf-title-${book.bookId}`} className="today-text-action"
              onClick={() => onOpenBook(book.bookId)}>
              {book.ctaLabel}<ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        </article>
      ))}
    </section>
  );
};
