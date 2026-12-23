import React, { useMemo, useState } from 'react';
import { BookOpen, Quote, Search, X } from 'lucide-react';
import { parseChapterBlocksForComparison } from '../../../utils/readingGradingStudioModel';
import { normalizeReadingImageUrl } from '../../../utils/readingSectionImageEditor';

interface TeacherChapterComparisonPaneProps {
  bookTitle: string;
  sectionTitle: string;
  contentMarkdown: string;
  onQuoteParagraph: (quoteText: string) => void;
}

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const lowerText = text.toLocaleLowerCase('vi');
  const lowerQ = q.toLocaleLowerCase('vi');
  const parts: React.ReactNode[] = [];
  let last = 0;
  let idx = lowerText.indexOf(lowerQ, last);
  let k = 0;
  while (idx !== -1) {
    if (idx > last) parts.push(text.slice(last, idx));
    parts.push(
      <mark
        key={`m-${k++}`}
        className="rounded bg-[var(--fc-study-pending-bg)] px-0.5 font-semibold text-[var(--fc-ui-text)]"
      >
        {text.slice(idx, idx + q.length)}
      </mark>
    );
    last = idx + q.length;
    idx = lowerText.indexOf(lowerQ, last);
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export const TeacherChapterComparisonPane: React.FC<TeacherChapterComparisonPaneProps> = ({
  bookTitle,
  sectionTitle,
  contentMarkdown,
  onQuoteParagraph,
}) => {
  const [search, setSearch] = useState('');

  const blocks = useMemo(
    () => parseChapterBlocksForComparison(contentMarkdown, search),
    [contentMarkdown, search]
  );
  const totalHits = useMemo(
    () => blocks.reduce((sum, b) => sum + b.matchCount, 0),
    [blocks]
  );

  return (
    <aside
      data-testid="reading-chapter-comparison-pane"
      aria-label={`Nội dung sách đối chiếu: ${bookTitle} · ${sectionTitle}`}
      className="flex min-h-0 flex-col border-b border-[var(--fc-ui-divider)] bg-[var(--fc-ui-paper)] lg:border-b-0 lg:border-r"
    >
      <div className="shrink-0 space-y-2 border-b border-[var(--fc-ui-divider)] bg-white px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="h-4 w-4 shrink-0 text-[var(--fc-study-primary)]" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-bold uppercase tracking-wider text-[var(--fc-study-primary)]">
              {bookTitle}
            </p>
            <h3 className="truncate text-xs font-bold text-[var(--fc-ui-text)]">
              {sectionTitle}
            </h3>
          </div>
        </div>

        <label className="relative block">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fc-ui-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm từ khóa trong chương..."
            aria-label="Tìm từ khóa trong chương sách"
            className="h-9 w-full rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/60 pl-8 pr-16 text-xs text-[var(--fc-ui-text)] placeholder:text-[var(--fc-ui-muted)] focus:border-[var(--fc-study-primary)] focus:bg-white focus:outline-none"
          />
          {search.trim() ? (
            <span className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-[11px] font-bold text-[var(--fc-study-pending)] tabular-nums">
              <span>{totalHits}</span>
              <button
                type="button"
                aria-label="Xóa từ khóa tìm kiếm"
                onClick={() => setSearch('')}
                className="rounded p-0.5 text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ) : null}
        </label>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3.5 clean-scroll">
        {blocks.length === 0 ? (
          <p className="text-xs italic text-[var(--fc-ui-muted)]">
            Chương này chưa có văn bản để đối chiếu.
          </p>
        ) : (
          blocks.map((block, idx) => {
            if (block.kind === 'image' && block.imageUrl) {
              return (
                <figure key={`img-${idx}`} className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-2">
                  <img
                    src={normalizeReadingImageUrl(block.imageUrl)}
                    alt={block.imageAlt || 'Minh họa chương sách'}
                    loading="lazy"
                    className="mx-auto max-h-72 w-auto max-w-full rounded-lg object-contain"
                  />
                </figure>
              );
            }
            if (block.kind === 'heading') {
              return (
                <h4
                  key={`hd-${idx}`}
                  className="font-serif text-base font-bold text-[var(--fc-study-text)] leading-snug pt-1"
                >
                  {renderHighlightedText(block.text, search)}
                </h4>
              );
            }
            return (
              <div
                key={`p-${idx}`}
                className={`group relative rounded-lg px-2.5 py-2 transition-colors ${
                  block.matchCount > 0
                    ? 'bg-[var(--fc-study-pending-bg)]/50 border border-[var(--fc-study-pending)]/30'
                    : 'hover:bg-white'
                }`}
              >
                <p className="font-serif text-[14.5px] leading-[1.75] text-[var(--fc-study-text)] whitespace-pre-line">
                  {renderHighlightedText(block.text, search)}
                </p>
                <button
                  type="button"
                  onClick={() => onQuoteParagraph(block.text)}
                  className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-[var(--fc-ui-divider)] bg-white px-2 py-0.5 text-[11px] font-semibold text-[var(--fc-study-primary)] opacity-80 hover:opacity-100 hover:bg-[var(--fc-study-selected)]"
                >
                  <Quote className="h-3 w-3" aria-hidden="true" />
                  <span>Trích dẫn vào nhận xét</span>
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
