import type { ReadingBookRecord, ReadingSectionRecord } from '../../types/reading';
import { isWorksheetBook } from '../../utils/classWorksheet';
import { familyTreeFor, type FamilyTree } from './familyTreeModel';
import { referenceTimeline, type ReferenceTimeline } from './referenceTimelineModel';

export type ReadingReference =
  | { kind: 'timeline'; data: ReferenceTimeline }
  | { kind: 'family-tree'; data: FamilyTree };

// Permissions belong to the host. Both hosts use the same book, section and activity rules.
export function resolveReadingReference(
  book: Pick<ReadingBookRecord, 'title' | 'worksheet_class_id' | 'content_kind'>,
  section: Pick<ReadingSectionRecord, 'title' | 'content_markdown'>,
  activityCount: number,
): ReadingReference | null {
  if (isWorksheetBook(book) || activityCount) return null;
  const tree = familyTreeFor(book.title, section.title, section.content_markdown ?? '');
  if (tree) return { kind: 'family-tree', data: tree };
  const timeline = referenceTimeline(book.title, section, activityCount);
  return timeline ? { kind: 'timeline', data: timeline } : null;
}
