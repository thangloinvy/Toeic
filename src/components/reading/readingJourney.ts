import type { ReadingSectionRecord } from '../../types/reading';

export type JourneySection = Pick<ReadingSectionRecord, 'id' | 'title' | 'sort_order' | 'is_unlocked' | 'category'>;

export function getReadingJourney(sections: readonly JourneySection[], currentId: string) {
  const ordered = [...sections].sort((a, b) => a.sort_order - b.sort_order);
  const index = ordered.findIndex(section => section.id === currentId);
  if (index < 0) return;
  return {
    current: ordered[index],
    next: ordered[index + 1],
    preview: ordered.slice(index + 2, index + 4),
    remaining: Math.max(0, ordered.length - index - 4),
  };
}
