import type { ReadingSectionRecord, ReadingActivityRecord, ShortAnswerPayload } from '../../types/reading';

export const writingLabels = {
  combine: 'Ghép câu bằng từ nối', dialogue: 'Viết hội thoại', speaker: 'Ai nói?',
  letter: 'Viết thư', paragraph: 'Viết đoạn văn', opinion: 'Nêu quan điểm',
};

export function writingOptions(p: ShortAnswerPayload) {
  return [...new Set((typeof p.writing_options === 'string' ? p.writing_options : '')
    .split(/[,|\n]/u).map(x => x.trim()).filter(Boolean))];
}

export function sentencePair(prompt: string) {
  const match = prompt.trim().match(/^(.+?)\.\s+([^.?!]+)[.]?$/u);
  return match && !/[.?!]/u.test(match[1]) ? [match[1].trim(), match[2].trim()] : null;
}

export function combineSentences(pair: string[], word: string, reverse: boolean) {
  const [a, b] = reverse ? [pair[1], pair[0]] : pair;
  // Keep proper names and the pronoun I intact. The student can edit every word.
  const lower = (s: string) => s.replace(/^(They|He|She|We|It|You|The|A|An|This|That|These|Those|Their|His|Her|Our)\b/u, x => x.toLowerCase());
  if (/^(although|even though|though)$/iu.test(word))
    return word[0].toUpperCase() + word.slice(1) + ' ' + lower(a) + ', ' + lower(b) + '.';
  return a + (/^(so|but|yet)$/iu.test(word) ? ', ' : ' ') + word + ' ' + lower(b) + '.';
}

export function includesConnector(text: string, word: string) {
  const normalize = (s: string) => ' ' + s.toLowerCase().replace(/[^\p{L}’']+/gu, ' ').trim() + ' ';
  return normalize(text).includes(normalize(word));
}

export type WrittenTurn = { speaker: string; text: string };
export function dialogueText(turns: WrittenTurn[]) {
  return turns.filter(t => t.text.trim()).map(t => t.speaker + ': ' + t.text.trim()).join('\n');
}

// Never reinterpret or discard an earlier free-text answer or an edited cast.
export function writingTurns(names: string[], text: string, draft?: WrittenTurn[]) {
  if (names.length < 2) return null;
  if (Array.isArray(draft) && draft.length && draft.every(t => names.includes(t?.speaker) && typeof t.text === 'string')
      && dialogueText(draft) === text) return draft;
  if (text) return null;
  return names.slice(0, 2).map(speaker => ({ speaker, text: '' }));
}

export function referenceChapters(activity: ReadingActivityRecord, sections: ReadingSectionRecord[]) {
  const match = [activity.title, activity.instruction].join(' ')
    .match(/\b(?:chapters?|chương)\s+(\d+)\s*(–|—|-|and|và|to|đến)\s*(\d+)\b/iu);
  if (!match) return [];
  const start = Number(match[1]), end = Number(match[3]);
  const range = !/^(and|và)$/iu.test(match[2]);
  const book = sections.find(s => s.id === activity.section_id)?.book_id;
  return sections.flatMap(s => {
    const n = Number(s.title.match(/^(?:chapter|chương)\s+(\d+)\b/iu)?.[1]);
    if (!book || book !== s.book_id || !s.is_unlocked || !s.content_markdown?.trim() ||
        !(n === start || n === end || (range && n > start && n < end))) return [];
    return [{ n, section: s }];
  }).sort((a, b) => a.n - b.n);
}
