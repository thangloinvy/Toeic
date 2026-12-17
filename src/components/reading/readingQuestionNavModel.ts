import type { ReadingActivityRecord, ReadingStudentActivityAnswer } from '../../types/reading';
import { normalizeClozePassageTokens } from '../../utils/readingEngine';

type Row = { activityId: string; itemId: string | null; label: string; answered: boolean; standalone?: boolean };
export type ReadingNavRow = Row;
export type ReadingNavGroup = { id: string; label: string; rows: Row[] };

const isText = (x: unknown) => typeof x === 'string' && x.trim().length > 0;
const record = (x: unknown): Record<string, unknown> =>
  x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {};
const ids = (x: unknown): string[] => Array.isArray(x)
  ? [...new Set(x.flatMap(item => typeof item?.id === 'string' && item.id ? [item.id] : []))]
  : [];

export function buildReadingNavigation(
  activities: readonly ReadingActivityRecord[], answers: Record<string, ReadingStudentActivityAnswer>
): ReadingNavGroup[] {
  return activities.flatMap((activity, index) => {
    const title = activity.title?.trim();
    const explicit = title?.match(/^([A-Z])([1-9]\d*)?(?:$|\s*[.:)·•–—-]|\s+(?=[A-Z]))/);
    const groupLabel = explicit?.[1] ?? (title || `Hoạt động ${index + 1}`);
    const p = record(activity.payload);
    const answer = answers[activity.id];
    const map = record(answer);
    const make = (itemId: string | null, label: string, answered: boolean, standalone?: boolean): Row =>
      ({ activityId: activity.id, itemId, label, answered, standalone });
    let rows: Row[] = [];
    const perItem = (itemIds: string[], isAnswered: (key: string) => boolean, standalone: boolean) => {
      const nums = itemIds.map(i => i.match(/^(?:[A-Z])?([1-9]\d*)$/)?.[1]);
      const numbered = nums.every(Boolean) && new Set(nums).size === nums.length;
      return itemIds.map((id, i) => {
        const printed = explicit?.[1] && id.match(new RegExp('^' + explicit[1] + '[1-9]\\d*$')) ? id : null;
        const n = numbered ? nums[i] : i + 1;
        const label = explicit
          ? (printed ?? (explicit[2] && itemIds.length === 1 ? explicit[1] + explicit[2] : explicit[1] + n))
          : String(n);
        return make(id, label, isAnswered(id), standalone);
      });
    };
    const activityRow = (done: boolean) => [make(null, explicit?.[0].match(/^[A-Z]\d*/)?.[0] || 'Bài', done)];
    switch (activity.activity_type) {
      case 'multiple_choice':
      case 'inline_choice':
        rows = perItem(ids(p.items), id => isText(map[id]), true);
        break;
      case 'true_false':
        rows = perItem(ids(p.items), id => typeof map[id] === 'boolean', true);
        break;
      case 'fill_word_bank': {
        const cloze = p.variant === 'cloze_passage';
        const blankIds = cloze && typeof p.passage === 'string' ? normalizeClozePassageTokens(p.passage).blankIds : [];
        rows = perItem(cloze ? blankIds : ids(p.items), id => isText(map[id]), !cloze);
        break;
      }
      case 'short_answer':
        if (record(p.choice_prompt).label) rows.push(make(null, 'Lựa chọn', isText(map.choice)));
        rows.push(...perItem(ids(p.questions), id => isText(record(map.responses)[id]), true));
        break;
      case 'matching': {
        const left = ids(p.left_items);
        if (left.length) rows = activityRow(left.every(id => isText(map[id])));
        break;
      }
      case 'ordering':
      case 'multi_select':
      case 'text_highlight':
        rows = activityRow(Array.isArray(answer) && answer.length > 0);
        break;
      case 'writing_project':
        rows = activityRow(isText(map.text));
        break;
    }
    return rows.length ? [{ id: activity.id, label: groupLabel, rows }] : [];
  });
}

export function readingNavKey(row: Pick<Row, 'activityId' | 'itemId'>): string {
  return JSON.stringify([row.activityId, row.itemId]);
}

export function nextUnanswered(rows: readonly Row[], current: Row | undefined): Row | undefined {
  const index = current ? rows.findIndex(row => readingNavKey(row) === readingNavKey(current)) : -1;
  return rows.slice(index + 1).find(row => !row.answered) ??
    rows.slice(0, index + 1).find(row => !row.answered);
}
