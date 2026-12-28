import type { VocabCardRecord } from '../types';
import type { CefrLevel } from '../types/speedReading';
import type { ProgressTimeRange } from './unifiedStudentProgress';

// Table 1, X-Lex (adapted from Milton 2009), https://doi.org/10.3390/languages9070239
// These ranges describe recognition within a 5,000-lemma sample, never a card quota.
export const VOCABULARY_BANDS = [
  { level: 'A1', range: 'Dưới 1.500', tip: 'Dùng từ và cụm từ cơ bản để giới thiệu bản thân, gọi món hoặc hỏi giá.' },
  { level: 'A2', range: '1.500–2.500', tip: 'Trao đổi về sinh hoạt hằng ngày, chẳng hạn như mua sắm hoặc hỏi đường.' },
  { level: 'B1', range: '2.500–3.250', tip: 'Kể lại trải nghiệm và diễn đạt theo cách khác khi quên một từ quen thuộc.' },
  { level: 'B2', range: '3.250–3.750', tip: 'Thay đổi cách diễn đạt để tránh lặp từ và dùng đúng các cụm từ thường đi cùng nhau.' },
  { level: 'C1', range: '3.750–4.500', tip: 'Chọn từ đồng nghĩa phù hợp với ngữ cảnh và dùng thành ngữ tự nhiên khi thảo luận.' },
  { level: 'C2', range: '4.500–5.000', tip: 'Phân biệt sắc thái nghĩa tinh tế, kể cả trong thành ngữ và lời nói thân mật.' },
] as const satisfies readonly { level: CefrLevel; range: string; tip: string }[];

export function nextVocabularyBand(currentLevel?: string | null) {
  // The communication profile also accepts a transition such as "A2 / B1".
  const match = currentLevel?.trim().toUpperCase().match(/^([ABC][12])\+?(?:\s*\/\s*([ABC][12]))?$/);
  if (!match) return undefined;
  const index = VOCABULARY_BANDS.findIndex((band) => band.level === match[1]);
  const next = VOCABULARY_BANDS[index + 1];
  return match[2] && match[2] !== next?.level ? undefined : next;
}

type ProgressCard = Pick<VocabCardRecord, 'word' | 'created_at' | 'status' | 'mastery_level'>;

export function summarizeVocabulary(
  cards: readonly ProgressCard[],
  { startDate, endDate }: Pick<ProgressTimeRange, 'startDate' | 'endDate'>,
  now = Date.now()
) {
  const start = Date.parse(startDate + 'T00:00:00+07:00');
  const end = Math.min(now, Date.parse(endDate + 'T23:59:59.999+07:00'));
  const terms = new Set<string>();
  let total = 0;
  let mastered = 0;
  let added = 0;
  for (const card of cards) {
    if ((card.status ?? 'approved') !== 'approved') continue;
    total++;
    // Match the SRS threshold used in progressEngine and momentumService.
    if (card.mastery_level >= 2) mastered++;
    const word = card.word.trim().toLowerCase().replace(/\s+/g, ' ');
    if (word) terms.add(word);
    const created = Date.parse(card.created_at);
    if (created >= start && created <= end) added++;
  }
  return { total, mastered, added, distinctTerms: terms.size };
}
