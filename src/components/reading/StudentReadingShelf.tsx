import type { ShelfOpenIntent } from './StudentReadingTab';
import { matchesSearch, normalizeSearchText } from '../../utils/listSearch';
import { BookshelfFirefly } from './BookshelfFirefly';
import React from 'react';
import { ArrowRight, BarChart3, BookOpen, Gauge, List, RotateCcw } from 'lucide-react';
import { StudentFeedbackNotificationRecord, StudentReadingBookSummary } from '../../types';
import { isReadingFeedbackModule } from '../../types';
import { ReadingBookCover } from './ReadingBookCover';
import { BookmarkRibbon } from '../ui/BookmarkRibbon';
import { Modal } from '../ui/Modal';
import { computeAverageReadingWpm } from '../../utils/readingWpmHelper';

const CEFR_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;

function extractBookLevels(raw?: string | null): string[] {
  const clean = String(raw ?? '').trim();
  if (!clean) return [];
  const cefrMatches = clean.match(/\b(A1|A2|B1|B2|C1|C2)\b/gi);
  if (cefrMatches && cefrMatches.length > 0) {
    return Array.from(new Set(cefrMatches.map((m) => m.toUpperCase())));
  }
  return [clean];
}

function sortShelfLevels(levels: string[]): string[] {
  return [...levels].sort((a, b) => {
    const ia = CEFR_ORDER.indexOf(a.toUpperCase() as (typeof CEFR_ORDER)[number]);
    const ib = CEFR_ORDER.indexOf(b.toUpperCase() as (typeof CEFR_ORDER)[number]);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b, 'vi');
  });
}

function getStudentShelfHeading(name?: string | null): string {
  const clean = String(name ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^học\s+sinh\s+/i, '');
  if (!clean) return 'Tủ sách Đọc mở rộng';
  const parts = clean.split(' ');
  const display = parts.length >= 3 ? parts.slice(-2).join(' ') : clean;
  return `Tủ sách của ${display}`;
}

interface StudentReadingShelfProps {
  loadingBooks: boolean;
  shelf: { books: readonly StudentReadingBookSummary[]; state: "idle" | "loading" | "ready" | "error"; refresh: () => void; };
  books: StudentReadingBookSummary[];
  shelfQuery: string;
  shelfFilter: "reading" | "new" | "all" | "done";
  shelfLevelFilter: string;
  student: { id: string; name: string; };
  feedbackNotifications: StudentFeedbackNotificationRecord[];
  openFromShelf: (id: string, intent?: ShelfOpenIntent) => void;
  setShelfAnalyticsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShelfQuery: React.Dispatch<React.SetStateAction<string>>;
  setShelfFilter: React.Dispatch<React.SetStateAction<"reading" | "new" | "all" | "done">>;
  setShelfLevelFilter: React.Dispatch<React.SetStateAction<string>>;
  shelfAnalyticsOpen: boolean;
  onOpenProgress: (() => void) | undefined;
  onOpenSpeedReading: (() => void) | undefined;
}

export function StudentReadingShelf({ loadingBooks, shelf, books, shelfQuery, shelfFilter, shelfLevelFilter, student,
  feedbackNotifications, openFromShelf, setShelfAnalyticsOpen, setShelfQuery, setShelfFilter,
  setShelfLevelFilter, shelfAnalyticsOpen, onOpenProgress, onOpenSpeedReading }: StudentReadingShelfProps) {
  if (loadingBooks) {
    return (
      <div className="reading-shelf-empty rounded-2xl p-10 text-center text-sm">
        <span className="reading-shelf-meta">Đang tải tủ sách Đọc mở rộng...</span>
      </div>
    );
  }

  if (shelf.state === 'error') {
    return (
      <div className="reading-shelf-empty rounded-2xl p-10 text-center text-sm">
        <p role="alert">Chưa tải được tủ sách.</p>
        <button type="button" className="fc-button" onClick={shelf.refresh}>Thử lại</button>
      </div>
    );
  }

  if (books.length === 0) {
    return (
      <div className="reading-shelf-empty rounded-2xl p-10 text-center space-y-2">
        <BookOpen className="w-8 h-8 mx-auto text-[var(--fc-explore-gold)]" aria-hidden="true" />
        <div className="reading-shelf-title text-sm font-bold">
          Chưa có sách Đọc mở rộng nào được mở
        </div>
        <p className="reading-shelf-meta text-xs">
          Giáo viên sẽ sớm mở sách đọc hiểu cho em trong mục này.
        </p>
      </div>
    );
  }

  const uniqueBooks = Array.from(
    new Map(books.map((item) => [item.book.id, item])).values()
  );
  const isSingleBook = uniqueBooks.length === 1;
  const availableLevels = sortShelfLevels(
    Array.from(new Set(uniqueBooks.flatMap((b) => extractBookLevels(b.book.level))))
  );
  const query = normalizeSearchText(shelfQuery);
  const filtering = !!query || shelfFilter !== 'all' || shelfLevelFilter !== 'all';
  const matches = uniqueBooks.filter(({ book, completed_sections, total_sections, in_progress_sections }) => {
    if (!matchesSearch(query, book.title, book.author, book.level)) return false;
    if (shelfLevelFilter !== 'all' && !extractBookLevels(book.level).includes(shelfLevelFilter)) return false;
    const done = total_sections > 0 && completed_sections >= total_sections;
    const started = completed_sections > 0 || in_progress_sections > 0;
    return shelfFilter === 'all' || (shelfFilter === 'done' ? done : shelfFilter === 'reading' ? started && !done : !started);
  });
  const featuredBook = !isSingleBook && !filtering
    ? uniqueBooks.find((b) => (b.completed_sections > 0 || b.in_progress_sections > 0) && b.completed_sections < b.total_sections) ?? uniqueBooks[0] ?? null
    : null;
  const shelfBooks = featuredBook
    ? uniqueBooks.filter((b) => b.book.id !== featuredBook.book.id)
    : matches;
  const shelfHeadingText = getStudentShelfHeading(student.name);
  const allSectionProgress = uniqueBooks.flatMap((b) => b.section_progress ?? []);
  const shelfAvgWpm = computeAverageReadingWpm(allSectionProgress);
  const shelfTotalSections = uniqueBooks.reduce((sum, b) => sum + b.total_sections, 0);
  const shelfCompletedSections = uniqueBooks.reduce((sum, b) => sum + b.completed_sections, 0);
  const shelfReviewedSections = uniqueBooks.reduce((sum, b) => sum + b.reviewed_sections, 0);
  const shelfAutoScore = allSectionProgress.reduce((sum, s) => sum + (s.auto_score ?? 0), 0);
  const shelfAutoTotal = allSectionProgress.reduce((sum, s) => sum + (s.auto_total ?? 0), 0);
  const shelfAccuracyPct =
    shelfAutoTotal > 0 ? Math.round((shelfAutoScore / shelfAutoTotal) * 100) : null;

  const renderBookCard = (item: StudentReadingBookSummary, featured: boolean) => {
    const pct =
      item.total_sections > 0
        ? Math.round((item.completed_sections / item.total_sections) * 100)
        : 0;
    const hasNewFeedback = feedbackNotifications.some(
      (n) =>
        isReadingFeedbackModule(n.module_type) &&
        !n.seen_at &&
        n.container_id === item.book.id
    );
    const isReadingInProgress = (item.in_progress_sections > 0 || item.completed_sections > 0) && item.completed_sections < item.total_sections;

    if (!featured) {
      return (
        <button
          key={item.book.id}
          type="button"
          onClick={() => openFromShelf(item.book.id)}
          data-shelf-book={item.book.id}
          className="reading-shelf-tile group"
        >
          <div className="reading-tile-cover relative w-full fc-book-lift">
            <ReadingBookCover
              title={item.book.title}
              author={item.book.author}
              coverUrl={item.book.cover_url}
              level={item.book.level}
              size="shelf"
              className="w-full sm:w-full"
              hasRibbon={isReadingInProgress}
              completedBadge={pct >= 100}
            />
            {hasNewFeedback ? (
              <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fc-explore-ribbon)] text-white text-xs font-semibold shadow-sm">
                Nhận xét mới
              </span>
            ) : null}
          </div>
          <div className="reading-tile-meta flex flex-1 flex-col gap-0.5 min-w-0 w-full">
            <h3
              className="reading-shelf-title text-sm sm:text-[15px] font-semibold leading-snug line-clamp-3"
              style={{ fontFamily: 'var(--fc-font-display)' }}
            >
              {item.book.title}
            </h3>
            {(item.book.author || item.book.level) ? (
              <p className="reading-shelf-meta text-xs truncate">
                {item.book.author || item.book.level}
              </p>
            ) : null}
            <div className="mt-auto pt-1 space-y-1">
              <div className="h-1 rounded-full overflow-hidden reading-shelf-track">
                <div
                  style={{ width: `${pct}%` }}
                  className="h-full rounded-full reading-shelf-fill transition-all"
                />
              </div>
              <p className="reading-shelf-meta text-xs font-medium tabular-nums">
                {item.completed_sections}/{item.total_sections} mục · {pct}%
              </p>
            </div>
          </div>
        </button>
      );
    }

    const canReviewBook = item.completed_sections > 0 || item.reviewed_sections > 0;
    const continueShortLabel =
      item.completed_sections > 0 || item.in_progress_sections > 0 ? 'Tiếp tục' : 'Bắt đầu';

    return (
      <div
        key={item.book.id}
        data-shelf-book={item.book.id}
        className="group rounded-2xl p-3 sm:p-5 reading-featured-explore fc-explore-ambient md:grid md:grid-cols-[auto_minmax(0,1fr)] md:gap-5 md:items-center transition-all flex flex-col gap-3"
      >
        <div className="flex items-start gap-3 md:justify-start">
          <ReadingBookCover
            title={item.book.title}
            author={item.book.author}
            coverUrl={item.book.cover_url}
            level={item.book.level}
            size={featured ? 'featured' : 'shelf'}
            className={featured ? 'w-20 sm:w-28 md:w-36' : undefined}
            hasRibbon={isReadingInProgress}
            completedBadge={pct >= 100}
            onClick={() => openFromShelf(item.book.id, 'continue')}
          />

          {!featured ? (
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {item.book.level ? (
                  <span className="reading-shelf-badge inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold">
                    {item.book.level}
                  </span>
                ) : null}
                {hasNewFeedback ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--fc-explore-ribbon)] text-white text-xs font-semibold">
                    Nhận xét mới
                  </span>
                ) : null}
              </div>
              <h3
                className="reading-shelf-title text-xl font-semibold"
                style={{ fontFamily: 'var(--fc-font-display)' }}
              >
                {item.book.title}
              </h3>
              {item.book.author ? (
                <p className="reading-shelf-meta text-xs font-medium">{item.book.author}</p>
              ) : null}
              {item.book.description ? (
                <p className="reading-shelf-desc text-sm leading-relaxed line-clamp-3">
                  {item.book.description}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="space-y-1.5 min-w-0 flex-1 md:hidden">
              <div className="flex flex-wrap items-center gap-1.5">
                {item.book.level ? (
                  <span className="reading-featured-level inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold">
                    {item.book.level}
                  </span>
                ) : null}
                {hasNewFeedback ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--fc-explore-ribbon)] text-white text-xs font-semibold">
                    Nhận xét mới
                  </span>
                ) : null}
              </div>
              <h3
                className="reading-featured-title text-xl font-semibold tracking-tight leading-snug"
                style={{ fontFamily: 'var(--fc-font-display)' }}
              >
                {item.book.title}
              </h3>
              {item.next_section_title ? (
                <p className="reading-featured-desc text-xs font-medium truncate">
                  {item.next_section_title}
                </p>
              ) : null}
              {item.book.description ? (
                <p className="reading-featured-desc text-xs sm:text-sm leading-relaxed line-clamp-2">
                  {item.book.description}
                </p>
              ) : null}
            </div>
          )}
        </div>

        <div className="space-y-2.5 min-w-0">
          {featured ? (
            <div className="hidden md:block space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <BookmarkRibbon
                  context="reading"
                  className="fc-bookmark-ribbon--explore"
                  label={
                    isReadingInProgress
                      ? 'Đang đọc'
                      : 'Sách nổi bật trên kệ'
                  }
                />
                {item.book.level ? (
                  <span className="reading-featured-level inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold">
                    {item.book.level}
                  </span>
                ) : null}
                {hasNewFeedback ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--fc-explore-ribbon)] text-white text-xs font-semibold">
                    Nhận xét mới từ thầy/cô
                  </span>
                ) : null}
              </div>
              <h3
                className="reading-featured-title text-2xl sm:text-[1.75rem] font-semibold tracking-tight leading-tight"
                style={{ fontFamily: 'var(--fc-font-display)' }}
              >
                {item.book.title}
              </h3>
              {item.next_section_title ? (
                <p className="reading-featured-desc text-sm font-medium truncate">
                  Phần đang đọc: {item.next_section_title}
                </p>
              ) : null}
              {item.book.description ? (
                <p className="reading-featured-desc text-sm italic leading-snug max-w-2xl line-clamp-2">
                  “{item.book.description}”
                </p>
              ) : null}
            </div>
          ) : null}

          <div className={`flex flex-col gap-3 pt-2.5 border-t ${featured ? 'reading-featured-divider' : 'reading-shelf-divider'}`}>
            <div className="space-y-1 w-full sm:w-64 lg:w-72">
              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                <span className={`font-semibold tabular-nums ${featured ? 'reading-featured-title' : 'reading-shelf-title'}`}>
                  {item.completed_sections}/{item.total_sections} mục
                </span>
                <span className={`font-bold tabular-nums ${featured ? 'reading-featured-pct' : 'reading-shelf-pct'}`}>
                  {pct}%
                </span>
              </div>
              <div className={`h-1.5 rounded-full overflow-hidden ${featured ? 'reading-featured-track' : 'reading-shelf-track'}`}>
                <div
                  style={{ width: `${pct}%` }}
                  className={`h-full rounded-full transition-all ${featured ? 'reading-featured-fill' : 'reading-shelf-fill'}`}
                />
              </div>
              {item.reviewed_sections > 0 ? (
                <p className={`text-xs font-semibold pt-0.5 ${featured ? 'reading-featured-pct' : 'reading-shelf-pct'}`}>
                  GV đã nhận xét {item.reviewed_sections} mục
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="featured-book-continue"
                onClick={() => openFromShelf(item.book.id, 'continue')}
                className={`fc-press-btn min-h-[44px] ${
                  featured ? 'reading-featured-cta px-5' : 'reading-shelf-cta px-4'
                } py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors`}
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>{continueShortLabel}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                data-testid="featured-book-review"
                disabled={!canReviewBook}
                title={canReviewBook ? 'Mở phần đã nộp gần nhất để xem lại' : 'Chưa có phần đã nộp để xem lại'}
                onClick={() => openFromShelf(item.book.id, 'review')}
                className="reading-featured-secondary min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Xem lại</span>
              </button>
              <button
                type="button"
                data-testid="featured-book-toc"
                onClick={() => openFromShelf(item.book.id, 'toc')}
                className="reading-featured-secondary min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <List className="w-4 h-4 shrink-0" />
                <span>Mục lục</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="reading-bookshelf-explore space-y-3 pb-6 md:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3" data-testid="reading-bookshelf-heading">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <BookshelfFirefly />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <p className="reading-shelf-kicker mb-0">Thư viện cá nhân</p>
              <span className="reading-shelf-count inline-flex md:hidden items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold">
                <BookOpen className="w-3 h-3" />
                <span>{uniqueBooks.length} cuốn</span>
              </span>
            </div>
            <h2
              className="reading-shelf-heading text-xl font-semibold tracking-tight sm:text-2xl leading-tight truncate"
              style={{ fontFamily: 'var(--fc-font-display)' }}
            >
              {shelfHeadingText}
            </h2>
          </div>
        </div>
        <button
          type="button"
          data-testid="reading-analytics-entry"
          onClick={() => setShelfAnalyticsOpen(true)}
          className="reading-analytics-btn min-h-[44px] shrink-0 px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors"
        >
          <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Phân tích đọc</span>
        </button>
      </div>

      {featuredBook ? renderBookCard(featuredBook, true) : null}

      {!isSingleBook && (
        <div role="search" aria-label="Tìm trong tủ sách" className="reading-library-tools-row">
          <div className="reading-library-tools">
            <input
              type="search"
              aria-label="Tìm sách"
              placeholder="Tìm tên sách hoặc tác giả..."
              value={shelfQuery}
              onChange={e => setShelfQuery(e.target.value)}
            />
            <select
              aria-label="Trạng thái đọc"
              value={shelfFilter}
              onChange={e => setShelfFilter(e.target.value as typeof shelfFilter)}
            >
              <option value="all">Tất cả ({uniqueBooks.length})</option>
              <option value="reading">Đang đọc</option>
              <option value="new">Chưa đọc</option>
              <option value="done">Đã xong</option>
            </select>
          </div>
          {availableLevels.length > 0 && (
            <div
              className="reading-level-pills"
              role="group"
              aria-label="Lọc theo cấp độ"
            >
              <button
                type="button"
                aria-pressed={shelfLevelFilter === 'all'}
                onClick={() => setShelfLevelFilter('all')}
                className="reading-level-pill"
              >
                Tất cả
              </button>
              {availableLevels.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  aria-pressed={shelfLevelFilter === lvl}
                  onClick={() => setShelfLevelFilter((prev) => (prev === lvl ? 'all' : lvl))}
                  className="reading-level-pill"
                >
                  {lvl}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {filtering && (
        <div className="flex items-center justify-between gap-3 reading-shelf-meta text-sm">
          <span role="status">{matches.length ? `Tìm thấy ${matches.length} cuốn` : 'Không tìm thấy sách phù hợp.'}</span>
          <button
            type="button"
            className="min-h-11 shrink-0 font-semibold underline underline-offset-4"
            onClick={() => {
              setShelfQuery('');
              setShelfFilter('all');
              setShelfLevelFilter('all');
            }}
          >
            Xóa bộ lọc
          </button>
        </div>
      )}

      {shelfBooks.length > 0 ? (
        <div className="space-y-2">
          {featuredBook ? (
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="reading-shelf-kicker text-xs font-bold">
                Sách khác ({shelfBooks.length})
              </h3>
            </div>
          ) : null}
          <div
            data-testid="reading-shelf-grid"
            className={
              isSingleBook
                ? 'grid grid-cols-1 gap-4'
                : 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 min-[90rem]:grid-cols-6 gap-3.5 sm:gap-4 items-stretch'
            }
          >
            {shelfBooks.map((item) => renderBookCard(item, isSingleBook))}
          </div>
        </div>
      ) : null}

      <Modal
        open={shelfAnalyticsOpen}
        onClose={() => setShelfAnalyticsOpen(false)}
        title="Phân tích đọc"
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)] p-3">
              <p className="text-xs font-medium text-[var(--fc-study-muted)]">Tốc độ trung bình</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-[var(--fc-study-text)]">
                {shelfAvgWpm > 0 ? `${shelfAvgWpm} WPM` : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)] p-3">
              <p className="text-xs font-medium text-[var(--fc-study-muted)]">Tiến độ mục</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-[var(--fc-study-text)]">
                {shelfCompletedSections}/{shelfTotalSections}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)] p-3 col-span-2 sm:col-span-1">
              <p className="text-xs font-medium text-[var(--fc-study-muted)]">Độ chính xác</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-[var(--fc-study-text)]">
                {shelfAccuracyPct !== null ? `${shelfAccuracyPct}%` : '—'}
              </p>
            </div>
          </div>

          {shelfReviewedSections > 0 && (
            <p className="text-xs font-medium text-[var(--fc-study-success-ink)]">
              Giáo viên đã nhận xét {shelfReviewedSections} mục trong tủ sách.
            </p>
          )}

          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--fc-study-muted)]">
              Theo từng cuốn sách ({uniqueBooks.length})
            </h4>
            <ul className="divide-y divide-[var(--fc-study-divider)] rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-surface)] max-h-64 overflow-y-auto">
              {uniqueBooks.map((b) => {
                const bookWpm = computeAverageReadingWpm(b.section_progress ?? []);
                const bPct = b.total_sections > 0
                  ? Math.round((b.completed_sections / b.total_sections) * 100)
                  : 0;
                return (
                  <li key={b.book.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--fc-study-text)] truncate">{b.book.title}</p>
                      <p className="text-xs text-[var(--fc-study-muted)] tabular-nums">
                        {b.book.level ? `${b.book.level} · ` : ''}
                        {b.completed_sections}/{b.total_sections} mục ({bPct}%)
                      </p>
                    </div>
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[var(--fc-study-selected)] px-2.5 py-1 text-xs font-semibold tabular-nums text-[var(--fc-study-primary)]">
                      <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                      {bookWpm > 0 ? `${bookWpm} WPM` : 'Chưa đo'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--fc-study-divider)]">
            {onOpenProgress && (
              <button
                type="button"
                onClick={() => {
                  setShelfAnalyticsOpen(false);
                  onOpenProgress();
                }}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--fc-study-primary)] bg-[var(--fc-study-surface)] text-[var(--fc-study-primary)] text-sm font-semibold hover:bg-[var(--fc-study-selected)] transition-colors"
              >
                Mở trang Tiến độ đầy đủ
              </button>
            )}
            {onOpenSpeedReading && (
              <button
                type="button"
                onClick={() => {
                  setShelfAnalyticsOpen(false);
                  onOpenSpeedReading();
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--fc-study-primary)] text-[var(--fc-study-on-primary)] text-sm font-semibold hover:bg-[var(--fc-study-hover)] transition-colors"
              >
                Mở Trạm Luyện Đọc Nhanh
              </button>
            )}
            <button
              type="button"
              onClick={() => setShelfAnalyticsOpen(false)}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-surface)] text-[var(--fc-study-text)] text-sm font-semibold hover:bg-[var(--fc-study-workspace)] transition-colors"
            >
              Đóng
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
