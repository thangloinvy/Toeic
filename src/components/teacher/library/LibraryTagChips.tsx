import React from 'react';
import { X } from 'lucide-react';
import {
  TAG_CATEGORY_META,
  type LibraryTagCategory,
} from '../../../types/library';
import { parseStructuredTag } from '../../../utils/contentLibrary';

const CATEGORY_TONE_CLASS: Record<LibraryTagCategory, string> = {
  skill:
    'border-[var(--fc-study-primary)]/25 bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]',
  level:
    'border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]',
  format:
    'border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]',
  topic:
    'border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-text)]',
  custom:
    'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)]',
};

export interface LibraryTagChipsProps {
  tags: readonly string[];
  maxVisible?: number;
  size?: 'xs' | 'sm';
  onRemove?: (rawTag: string) => void;
  onClickTag?: (rawTag: string) => void;
}

export const LibraryTagChips: React.FC<LibraryTagChipsProps> = ({
  tags,
  maxVisible,
  size = 'xs',
  onRemove,
  onClickTag,
}) => {
  if (!tags || tags.length === 0) return null;
  const visible = typeof maxVisible === 'number' ? tags.slice(0, maxVisible) : tags;
  const hiddenCount = tags.length - visible.length;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {visible.map((raw) => {
        const parsed = parseStructuredTag(raw);
        const tone = CATEGORY_TONE_CLASS[parsed.category];
        const sizeClass =
          size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[11px]';

        if (onRemove) {
          return (
            <span
              key={parsed.raw}
              className={`inline-flex items-center gap-1 rounded-full border font-semibold ${tone} ${sizeClass}`}
              title={`${TAG_CATEGORY_META[parsed.category].label}: ${parsed.value}`}
            >
              <span>{parsed.label}</span>
              <button
                type="button"
                aria-label={`Gỡ tag ${parsed.label}`}
                onClick={() => onRemove(parsed.raw)}
                className="rounded-full p-0.5 opacity-70 hover:opacity-100"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </span>
          );
        }

        if (onClickTag) {
          return (
            <button
              key={parsed.raw}
              type="button"
              onClick={() => onClickTag(parsed.raw)}
              title={`Lọc theo ${TAG_CATEGORY_META[parsed.category].label}: ${parsed.value}`}
              className={`inline-flex items-center rounded-full border font-semibold transition-colors hover:brightness-95 ${tone} ${sizeClass}`}
            >
              {parsed.label}
            </button>
          );
        }

        return (
          <span
            key={parsed.raw}
            title={`${TAG_CATEGORY_META[parsed.category].label}: ${parsed.value}`}
            className={`inline-flex items-center rounded-full border font-semibold ${tone} ${sizeClass}`}
          >
            {parsed.label}
          </span>
        );
      })}
      {hiddenCount > 0 ? (
        <span className="inline-flex items-center rounded-full border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--fc-ui-muted)] tabular-nums">
          +{hiddenCount}
        </span>
      ) : null}
    </div>
  );
};
