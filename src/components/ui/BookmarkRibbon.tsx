import { Bookmark } from 'lucide-react';
import { cn } from '@/lib/utils';

export type BookmarkRibbonContext = 'reading' | 'listening' | 'writing' | 'vocab';

interface BookmarkRibbonProps {
  label: string;
  context?: BookmarkRibbonContext;
  className?: string;
}

/**
 * Shared Design System v3.2 bookmark ribbon indicating the exact saved
 * position a student can resume (chapter/question, audio timestamp, writing line, or vocab card).
 */
export function BookmarkRibbon({
  label,
  context = 'reading',
  className,
}: BookmarkRibbonProps) {
  return (
    <span
      data-bookmark-context={context}
      className={cn('atelier-bookmark-ribbon max-w-full', className)}
    >
      <Bookmark
        className="size-3.5 shrink-0 fill-[var(--atelier-bookmark-ribbon)] text-[var(--atelier-bookmark-ribbon)]"
        aria-hidden="true"
      />
      <span className="truncate">{label}</span>
    </span>
  );
}
