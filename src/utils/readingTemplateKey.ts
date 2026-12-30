import type {
  FillWordBankPayload, MatchingPayload, OrderingPayload, ReadingActivityRecord, ReadingTemplateKeyKind,
} from '../types/reading';
import { normalizeMatchingToken } from './matchingBoardHelper';
import { normalizeGapAnswer, splitAcceptedGapVariants } from './readingEngine';

type Source = Pick<ReadingActivityRecord, 'activity_type' | 'payload'> &
  Partial<Pick<ReadingActivityRecord, 'answer_key' | 'template_key_kind' | 'grading_mode'>>;

// Same projection as delivery_internal.reading_template_key_kind. Only the teacher's
// key is inspected, before masking. A missing key keeps older books on prompt rules.
export function readingTemplateKeyKind(activity: Source): ReadingTemplateKeyKind | null {
  const { activity_type: type, payload, answer_key: key } = activity;
  if (activity.grading_mode && activity.grading_mode !== 'auto') return null;
  if (key == null) return activity.template_key_kind ?? null;
  if (!Object.keys(key).length) return null;

  if (type === 'ordering') {
    const ids = (payload as OrderingPayload).items?.map(item => item.id) ?? [];
    const remaining = new Set(ids);
    return Array.isArray(key) && key.length === ids.length && key.every(id => remaining.delete(String(id)))
      ? 'permutation' : 'incompatible';
  }
  if (type !== 'matching' && type !== 'fill_word_bank') return null;
  if (Array.isArray(key)) return 'incompatible';
  if (type === 'matching') {
    const { left_items, right_items } = payload as MatchingPayload;
    if (!Array.isArray(left_items) || !Array.isArray(right_items)) return 'incompatible';
    const left = new Set(left_items.map(item => normalizeMatchingToken(item.id)));
    const right = new Set(right_items.map(item => normalizeMatchingToken(item.id)));
    const used = new Set<string>();
    if (left.has('') || right.has('') || left.size !== left_items.length || right.size !== right_items.length) return 'incompatible';
    for (const [id, value] of Object.entries(key)) {
      if (typeof value !== 'string' || !left.delete(normalizeMatchingToken(id))) return 'incompatible';
      const target = normalizeMatchingToken(value);
      if (!right.has(target)) return 'incompatible';
      used.add(target);
    }
    if (left.size) return 'incompatible';
    return used.size === left_items.length ? 'one_to_one' : 'reusable';
  }

  const bank = payload as FillWordBankPayload;
  if (!Array.isArray(bank.word_bank) || !bank.word_bank.length) return null;
  const ids = bank.variant === 'cloze_passage' ? bank.blank_ids : bank.items?.map(item => item.id);
  if (!ids?.length || new Set(ids).size !== ids.length || ids.length !== Object.keys(key).length) return 'incompatible';
  const remaining = new Map<string, number>();
  for (const option of bank.word_bank.map(normalizeGapAnswer)) remaining.set(option, (remaining.get(option) ?? 0) + 1);
  let outsideBank = false;
  for (const id of ids) {
    const value = key[id];
    if (typeof value !== 'string' || !value.trim()) return 'incompatible';
    const choices = new Set(splitAcceptedGapVariants(value).map(normalizeGapAnswer).filter(w => w && remaining.has(w)));
    if (!choices.size) outsideBank = true;
    // Multiple acceptable words do not prove that a specific word must be reused.
    if (choices.size === 1) {
      const [only] = choices;
      remaining.set(only, remaining.get(only)! - 1);
    }
  }
  if (outsideBank) return 'open_gap';
  return [...remaining.values()].some(count => count < 0) ? 'reusable' : 'bank';
}
