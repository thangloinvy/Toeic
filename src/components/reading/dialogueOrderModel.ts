import type { OrderingPayload, ReadingActivityRecord } from '../../types/reading';
import { readingTemplateKeyKind } from '../../utils/readingTemplateKey';

type Item = OrderingPayload['items'][number];
export type DialogueTurn = { id: string; text: string; speaker?: string };

export function asksForSpeakers(activity: ReadingActivityRecord) {
  return /\bspeakers?\b|\bwho (?:says?|said|speaks?|is (?:speaking|talking))\b|người nói|ai (?:đã |đang )?nói|lời (?:thoại )?của ai/iu
    .test([activity.title, activity.instruction].join(' '));
}

export function canOrderTurns(activity: ReadingActivityRecord) {
  if (activity.activity_type !== 'ordering' || activity.grading_mode === 'opinion_only') return false;
  const { items, top_label, bottom_label } = activity.payload as OrderingPayload;
  return !top_label && !bottom_label && items?.length >= 2 &&
    !items.some(i => i.image_url || !i.text?.trim() || !i.id) &&
    new Set(items.map(item => item.id)).size === items.length &&
    readingTemplateKeyKind(activity) !== 'incompatible';
}

export function mentionsDialogue(activity: ReadingActivityRecord) {
  return /\b(?:conversations?|dialogues?|dialogs?)\b|hội thoại|lời thoại|đoạn thoại|đối thoại/iu
    .test([activity.instruction, activity.title].join(' '));
}

export function usesDialogueOrder(activity: ReadingActivityRecord, followedBySpeakers: boolean) {
  return canOrderTurns(activity) && (followedBySpeakers || mentionsDialogue(activity));
}

// Remove the attribution only. Names spoken inside the sentence are part of the text.
export function splitTurn(raw: string) {
  const text = raw.trim();
  const match = text.match(/^(?:\*\*)?(?:\[([^\]]+)\]\s*[:：]?|([\p{L}][\p{L}\p{M}\d.'’ -]{0,40}?)(?:\*\*)?\s*(?:[:：](?!\d)|\s[-–—]))(?:\*\*)?\s*(.+)$/u);
  if (!match) return { text };
  const speaker = (match[1] ?? match[2]).trim();
  // A colon or dash can also introduce a clause inside a line.
  if (!match[1] && /\s\p{Ll}/u.test(speaker) && !/^(speaker|người nói) /iu.test(speaker)) return { text };
  return { speaker, text: match[3].trim() };
}

export function dialogueTurns(items: Item[], anonymous: boolean): DialogueTurn[] {
  return items.map(item => {
    const line = splitTurn(item.text);
    if (anonymous) return { id: item.id, text: line.text };
    const speaker = item.speaker?.trim() || line.speaker;
    return { id: item.id, text: line.text, speaker };
  });
}

// A draft is an ordered subset, never a list completed with guessed answers.
export function dialogueDraft(ids: string[], value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const available = new Set(ids);
  return value.filter((id): id is string => typeof id === 'string' && available.delete(id));
}

const ignore = new Set('that this what where when will would have your with from about they them then there here thanks thank some just does were could should'.split(' '));
export function sharedWords(a: string, b: string) {
  const words = (s: string) => s.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
  const right = new Set<string>(words(b));
  return new Set(words(a).filter(w => !ignore.has(w) && right.has(w)));
}

// Hints work on visible text only, even in a teacher preview with a key.
export function dialogueHint(previous: string | undefined, vi: boolean) {
  if (!previous) return vi ? 'Tìm lời chào hoặc câu giới thiệu tình huống. Câu nào có thể đứng đầu mà không cần lời thoại trước?'
    : 'Look for a greeting or a line that introduces the situation without referring back to another line.';
  const question = previous.match(/(?:^|[.!?]\s+)(where|when|why|who|how many|how much|what time)\b[^?]*\?["”’]?$/iu);
  if (question) {
    const clues: Record<string, [string, string]> = {
      where: ['a place', 'địa điểm'], when: ['a time', 'thời gian'], why: ['a reason', 'lý do'],
      who: ['a person', 'một người'], 'how many': ['a number', 'số lượng'],
      'how much': ['a price or amount', 'giá hoặc số lượng'], 'what time': ['a time', 'giờ'],
    };
    const [en, vn] = clues[question[1].toLowerCase()];
    return vi ? '“' + question[1] + '” hỏi về ' + vn + '. Lời đáp nào cung cấp thông tin đó?'
      : '“' + question[1] + '” asks for ' + en + '. Which reply gives that information?';
  }
  if (/\?["”’]?$/u.test(previous)) return vi ? 'Đọc lại câu hỏi vừa rồi. Người nghe cần trả lời điều gì?'
    : 'Read the last question again. What information is missing?';
  return vi ? 'Tìm từ được nhắc lại hoặc đại từ như “it”, “that”, “they” chỉ điều vừa nói.'
    : 'Look for a repeated word or a word like “it”, “that” or “they” referring back to the last line.';
}
