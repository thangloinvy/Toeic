import type { MatchingPayload, ReadingActivityRecord } from '../../types/reading';
import { normalizeMatchingItems } from '../../utils/matchingBoardHelper';
import { readingTemplateKeyKind } from '../../utils/readingTemplateKey';

const ellipsis = /(?:(?:\.\s*){2,}|…)\s*$/u;
const directions = [
  /\b(?:join|match) (?:the )?(?:two )?parts of (?:the )?sentences?\b/iu,
  /\b(?:sentence halves|halves of (?:the )?sentences?)\b/iu,
  /\b(?:match|join) (?:the )?halves to (?:complete|make) (?:each |the )?sentences?\b/iu,
  /\bsentence beginnings? (?:with|to) (?:the )?(?:correct )?endings?\b/iu,
  /(?:ghép|nối) (?:các |hai )?(?:vế|nửa) câu/iu,
];

export function sentenceMatchingTemplate(
  activity: Pick<ReadingActivityRecord, 'title' | 'instruction'> &
    Partial<Pick<ReadingActivityRecord, 'answer_key' | 'template_key_kind' | 'grading_mode'>>,
  payload: MatchingPayload,
) {
  const instruction = activity.instruction.trim();
  const title = activity.title?.trim() ?? '';
  const prompt = title + ' ' + instruction;
  const left = normalizeMatchingItems(payload.left_items, 'left');
  const right = normalizeMatchingItems(payload.right_items, 'right');
  if (!left.length || right.length < left.length) return null;
  const kind = readingTemplateKeyKind({ ...activity, activity_type: 'matching', payload });
  if (kind && kind !== 'one_to_one') return null;
  if (!directions.some(pattern => pattern.test(prompt))) {
    // A one-to-one key alone could also describe vocabulary or pictures.
    const fragments = left.every(item => /\s/u.test(item.text) && !/[!?]$/u.test(item.text)) &&
      (left.every(item => ellipsis.test(item.text)) ||
        right.every(item => /^(?:_{2,}|\.{2,}|…)/u.test(item.text)));
    if (kind !== 'one_to_one' || !fragments ||
        /definitions?|meanings?|characters?|pictures?|speakers?|nghĩa|nhân vật|hình ảnh/iu.test(prompt)) return null;
  }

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
