import type { ReadingSectionRecord } from '../../types/reading';

export interface ReferenceEvent {
  date: string;
  text: string;
  personal: boolean;
}

export interface ReferenceTimeline {
  years: { year: string; events: ReferenceEvent[] }[];
  total: number;
  personalLabel?: string;
  shortTitle?: string;
  glossary: { term: string; meaning: string; example: string }[];
}

const month = 'January|February|March|April|May|June|July|August|September|October|November|December';
const date = String.raw`(?:\d{1,2}['’]?\s+)?(?:${month})\b`;
// The imported text sometimes joins consecutive years or omits the first bullet.
const yearStart = new RegExp(String.raw`(?=\b\d{4}\s*(?:[•*]|${date}))`, 'i');
const eventStart = new RegExp('^(' + date + ')\\s+(.+)$', 'i');
const anneFamily = /\b(?:Anne|Margot|Otto|Edith|Fritz Pfeffer|annexe)\b/i;
const terms = [
  ['be born', 'được sinh ra', 'is born'],
  ['economy', 'nền kinh tế', 'economy'],
  ['diary', 'nhật ký', 'diary'],
];

export function referenceTimeline(
  book: string, section: Pick<ReadingSectionRecord, 'title' | 'content_markdown'>, activityCount: number
): ReferenceTimeline | null {
  if (activityCount || !/^timeline$/i.test(section.title.trim())) return null;
  const content = section.content_markdown?.trim()
    .replace(/^(?:\d{1,3}\s+)?(?:#+\s*)?timeline\s+/i, '')
    .replace(/\s+/g, ' ');
  if (!content || /[<>]|\!\[|\*\*/.test(content)) return null;
  const anne = /\banne frank\b/i.test(book);
  const years: ReferenceTimeline['years'] = [];
  const glossary: ReferenceTimeline['glossary'] = [];
  let total = 0;
  for (const block of content.split(yearStart)) {
    const match = /^(\d{4})\s*[•*]?\s*(.+)$/.exec(block.trim());
    if (!match || (years.length && match[1] <= years[years.length - 1].year)) return null;
    const year = match[1];
    const events: ReferenceEvent[] = [];
    for (const part of match[2].split(/[•*]/)) {
      const parsed = eventStart.exec(part.trim());
      // Never replace a partially understood section with just the parseable rows.
      if (!parsed) return null;
      const date = parsed[1].replace(/['’]/g, '');
      let text = parsed[2];
      // Suppress only the known truncated OCR fragment, preserving any later correction.
      if (anne && year === '1939' && date === 'September') {
        text = text.replace(/; France and Britain go to war against$/, '');
      }
      text = text.replace(/(\w)'s\b/g, '$1’s');
      if (!/[.!?]$/.test(text)) text += '.';
      events.push({ date, text, personal: anne && anneFamily.test(text) });
      if (anne) {
        for (const [term, meaning, phrase] of terms) {
          if (text.includes(phrase) && !glossary.some(item => item.term === term)) {
            glossary.push({ term, meaning, example: text });
          }
        }
      }
      total++;
    }
    years.push({ year, events });
  }
  if (years.length < 2) return null;
  return { years, total, glossary, ...(anne && { personalLabel: 'Anne và gia đình', shortTitle: 'Anne Frank' }) };
}
