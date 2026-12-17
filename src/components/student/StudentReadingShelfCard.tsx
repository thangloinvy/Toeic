import React from 'react';
import { ArrowRight, BookOpen } from 'lucide-react';
import {
  type ReadingShelfStatus,
  type StudentReadingShelfModel,
} from '../../utils/studentReadingShelf';
import { ReadingBookCover } from '../reading/ReadingBookCover';
import { Badge } from '../ui/badge';

interface StudentReadingShelfCardProps {
  shelf: StudentReadingShelfModel;
  onOpenBook: (bookId: string) => void;
  onOpenBookshelf: () => void;
}

const STATUS_BADGE_CLASSES: Record<ReadingShelfStatus, string> = {
  needs_redo:
    'bg-[var(--atelier-danger-soft)] text-[var(--atelier-danger)] border-rose-200',
  unread_feedback:
    'bg-[var(--atelier-danger-soft)] text-[var(--atelier-danger)] border-rose-200',
  in_progress:
    'bg-[var(--atelier-action-soft)] text-[var(--atelier-accent)] border-indigo-200/70',
  new: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

/**
 * Prominent bookshelf showcase on the student "Hôm nay" tab for active/unfinished
 * Extensive Reading books so assigned books are immediately discoverable.
 */
export const StudentReadingShelfCard: React.FC<StudentReadingShelfCardProps> = ({
  shelf,
  onOpenBook,
  onOpenBookshelf,
}) => {
  if (shelf.activeBooks.length === 0) {
    return null;
  }

  const isSingle = shelf.activeBooks.length === 1;

  return (
    <section
      data-testid="student-reading-shelf"
      aria-labelledby="student-reading-shelf-title"
      className="today-reading-shelf"
    >
      <div className="today-feed-heading">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--atelier-action-soft)] text-[var(--atelier-accent)] border border-indigo-200/70"
          >
            <BookOpen className="size-4" />
          </span>
          <h2 id="student-reading-shelf-title">Sách đọc của em</h2>
          <span className="inline-flex items-center rounded-full bg-[var(--atelier-inset)] border border-[var(--atelier-rule)] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[var(--atelier-ink)]">
            {shelf.activeCount} cuốn
          </span>
        </div>

        <button
          type="button"
          data-testid="open-reading-bookshelf-btn"
          onClick={onOpenBookshelf}
          className="today-text-action"
        >
          {shelf.completedBooks.length > 0
            ? `Mở tủ sách (${shelf.totalCount})`
            : 'Mở tủ sách'}
        </button>
      </div>

      <div
        className={
          isSingle
            ? 'grid grid-cols-1 gap-3.5'
            : 'grid grid-cols-1 md:grid-cols-2 gap-3.5'
        }
      >
        {shelf.activeBooks.map((item) => {
          const isAttention =
            item.status === 'needs_redo' || item.status === 'unread_feedback';
          return (
            <article
              key={item.bookId}
              data-testid={`reading-shelf-book-${item.bookId}`}
              className={`group rounded-2xl border border-[var(--atelier-rule)] bg-[var(--atelier-sheet)] p-4 sm:p-5 shadow-[var(--atelier-shadow-panel)] transition-colors hover:bg-[#FAF9F6] ${
                isSingle
                  ? 'flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5'
                  : 'flex flex-col justify-between gap-4'
              }`}
            >
              <div className="flex items-start gap-3.5 sm:gap-4 min-w-0 flex-1">
                <ReadingBookCover
                  title={item.title}
                  coverUrl={item.coverUrl}
                  level={item.level}
                  size="card"
                  completedBadge={item.isCompleted}
                  onClick={() => onOpenBook(item.bookId)}
                />

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant="secondary"
                      data-tone={isAttention ? 'attention' : undefined}
                      className={`h-5 px-2 text-[10px] font-bold border ${STATUS_BADGE_CLASSES[item.status]}`}
                    >
                      {item.statusBadgeLabel}
                    </Badge>
                    {item.level ? (
                      <span className="inline-flex items-center rounded-md bg-[var(--atelier-inset)] px-2 py-0.5 text-[11px] font-semibold text-[var(--atelier-muted)]">
                        {item.level}
                      </span>
                    ) : null}
                  </div>

                  <h3
                    id={`reading-shelf-title-${item.bookId}`}
                    className="text-base sm:text-lg font-bold leading-snug text-[var(--atelier-ink)] break-words"
                    style={{ fontFamily: 'var(--atelier-font-display)' }}
                  >
                    {item.title}
                  </h3>

                  <p className="text-xs sm:text-[13px] leading-relaxed text-[var(--atelier-muted)] line-clamp-2">
                    {item.subtitle}
                  </p>

                  {item.teacherNote ? (
                    <p className="today-task-note text-xs text-[var(--atelier-muted)] line-clamp-2">
                      Thầy/cô: {item.teacherNote}
                    </p>
                  ) : null}

                  <div className="space-y-1 pt-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[var(--atelier-ink)]">
                      <span className="tabular-nums">
                        Đã xong {item.completedSections}/{item.totalSections} mục
                        {item.avgWpm > 0 ? ` · ${item.avgWpm} WPM` : ''}
                      </span>
                      <span className="tabular-nums text-[var(--atelier-muted)]">
                        {item.pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--atelier-inset)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--atelier-accent)] transition-all duration-300"
                        style={{ width: `${item.pct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                data-testid={`reading-shelf-open-${item.bookId}`}
                aria-describedby={`reading-shelf-title-${item.bookId}`}
                onClick={() => onOpenBook(item.bookId)}
                data-variant="accent"
                className={`atelier-button min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold shrink-0 ${
                  isSingle ? 'w-full sm:w-auto' : 'w-full'
                }`}
              >
                <span>{item.ctaLabel}</span>
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
};
