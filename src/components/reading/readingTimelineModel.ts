import type { OrderingPayload, ReadingActivityRecord } from '../../types/reading';
import { readingTemplateKeyKind } from '../../utils/readingTemplateKey';
import { mentionsDialogue } from './dialogueOrderModel';

export function usesReadingTimeline(activity: ReadingActivityRecord) {
  if (activity.activity_type !== 'ordering' || activity.grading_mode === 'opinion_only') return false;
  if (readingTemplateKeyKind(activity) === 'incompatible') return false;
  const { items, top_label, bottom_label } = activity.payload as OrderingPayload;
  return !top_label && !bottom_label && items.length > 1 &&
    !items.some(item => item.image_url) && new Set(items.map(item => item.id)).size === items.length &&
    !mentionsDialogue(activity) && !/\bletter\b/iu.test(activity.instruction);
}

// Only a complete permutation represents an answer. Never grade the initial display order by default.
export function timelineOrder(ids: string[], value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length !== ids.length) return;
  const order = value.map(String);
  const remaining = new Set(ids);
  if (order.every(id => remaining.delete(id))) return order;
}

export function moveEvent(order: string[], from: number, to: number) {
  if (from === to || from < 0 || to < 0 || from >= order.length || to >= order.length) return order;
  const next = order.slice();
  const [event] = next.splice(from, 1);
  next.splice(to, 0, event);
  return next;
}

export function timelineFeedback(answer: string[], key: string[]) {
  const wrong = answer.flatMap((id, i) => id === key[i] ? [] : [i + 1]);
  if (!wrong.length) return 'Em đã xếp đúng cả ' + key.length + ' sự kiện.';
  const summary = 'Em đã xếp đúng ' + (key.length - wrong.length) + '/' + key.length + ' sự kiện. ';
  return summary + (wrong.length === 2
    ? 'Hãy đổi chỗ hai sự kiện ở vị trí ' + wrong[0] + ' và ' + wrong[1] + '.'
    : 'Xem vị trí gợi ý dưới mỗi sự kiện cần sửa.');
}
