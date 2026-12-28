import type { MatchingPayload, ReadingActivityRecord } from '../../types/reading';
import { normalizeMatchingItems } from '../../utils/matchingBoardHelper';

const ellipsis = /(?:(?:\.\s*){2,}|…)\s*$/u;
const directions = [
  /\b(?:join|match) (?:the )?(?:two )?parts of (?:the )?sentences?\b/iu,
  /\b(?:sentence halves|halves of (?:the )?sentences?)\b/iu,
  /\b(?:match|join) (?:the )?halves to (?:complete|make) (?:each |the )?sentences?\b/iu,
  /\bsentence beginnings? (?:with|to) (?:the )?(?:correct )?endings?\b/iu,
  /(?:ghép|nối) (?:các |hai )?(?:vế|nửa) câu/iu,
];

export function sentenceMatchingTemplate(
  activity: Pick<ReadingActivityRecord, 'title' | 'instruction'>,
  payload: MatchingPayload,
) {
  const instruction = activity.instruction.trim();
  const title = activity.title?.trim() ?? '';
  const prompt = title + ' ' + instruction;
  // Existing books store the exercise directions, not a sentence subtype.
  if (!directions.some(pattern => pattern.test(prompt))) return null;

  const left = normalizeMatchingItems(payload.left_items, 'left');
  const right = normalizeMatchingItems(payload.right_items, 'right');
  if (!left.length || right.length < left.length) return null;

  const quoted = instruction.match(/(?:beginning|starting)(?: with)?\s*:?\s*[“"‘'](.+?)(?:(?:\.\s*){2,}|…)\s*[”"’']/iu);
  const titleStem = title.split(/\s+[—–-]\s+/u).at(-1) ?? '';
  const prefix = (quoted?.[1] ?? (ellipsis.test(titleStem) ? titleStem.replace(ellipsis, '') : '')).trim();
  const starts = left.map(item => {
    const text = item.text.replace(ellipsis, '').trim();
    const needsPrefix = prefix && !text.toLowerCase().startsWith(prefix.toLowerCase() + ' ');
    return { ...item, text, start: needsPrefix ? prefix + ' ' + text : text };
  });
  const endings = right.map(item => ({
    ...item,
    gap: /^_{2,}/u.test(item.text),
    text: item.text.replace(/^(?:_{2,}|(?:\.\s*){2,}|…)\s*/u, ''),
  }));
  return {
    starts, endings,
    partB: /\bpart\s+b\b|phần b\b/iu.test(instruction),
    buck: /\bbuck\b/iu.test(prompt) && /\b(?:spitz|buck learnt to)\b/iu.test(prompt),
  };
}

export type SentenceTemplate = NonNullable<ReturnType<typeof sentenceMatchingTemplate>>;
