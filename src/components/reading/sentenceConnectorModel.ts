import type {
  FillWordBankPayload, MatchingPayload, ReadingActivityRecord, ReadingStudentActivityAnswer,
} from '../../types/reading';
import { normalizeMatchingAnswerMap } from '../../utils/matchingBoardHelper';
import { readingTemplateKeyKind } from '../../utils/readingTemplateKey';
import { sentenceMatchingTemplate } from './sentenceMatchModel';

type Answers = Record<string, ReadingStudentActivityAnswer>;
type ConnectorRow = {
  leftId: string;
  start: string;
  ending?: string;
  blankId: string;
};

export type SentenceLink = {
  sourceId: string;
  targetId: string;
  sourceLabel: string;
  targetLabel: string;
  rows: ConnectorRow[];
  choices: { word: string; limit: number }[];
  blankByEnding: Map<string, string>;
  template: NonNullable<ReturnType<typeof sentenceMatchingTemplate>>;
};

export function wordKey(text: string) {
  return text.trim().replace(/\s+/gu, ' ').toLowerCase();
}

function suffix(text: string) {
  return wordKey(text).replace(/[‘’]/gu, "'").replace(/[.!?]+$/u, '').trim();
}

export function wordLimits(bank: FillWordBankPayload, instruction: string, kind?: ReadingActivityRecord['template_key_kind']) {
  if (kind === 'open_gap') return [];
  const counts = new Map<string, { word: string; limit: number }>();
  for (const raw of bank.word_bank ?? []) {
    const key = wordKey(raw);
    if (!key) continue;
    const entry = counts.get(key);
    if (entry) entry.limit++;
    else counts.set(key, { word: raw.trim(), limit: 1 });
  }
  const options = [...counts.values()];
  const list = instruction.match(/use each occurrence[^:]*:\s*([^.\n]+)/iu)?.[1].split('/').map(wordKey);
  if (list && list.every(w => counts.has(w)) && options.every(o => list.includes(wordKey(o.word))) &&
      list.length === (bank.blank_ids?.length || bank.items?.length)) {
    return options.map(o => ({ ...o, limit: list.filter(w => w === wordKey(o.word)).length }));
  }
  const twice = /\beach\b[^.!?]{0,30}\btwice\b|mỗi (?:từ|cụm từ)[^.]{0,24}(?:hai|2) lần/iu.test(instruction);
  if (twice) return options.map(item => ({ ...item, limit: 2 }));
  if (kind === 'reusable' || (bank.reusable && options.every(item => item.limit === 1))) {
    return options.map(item => ({ ...item, limit: Infinity }));
  }
  return options;
}

// Keep the original bank item IDs for grading. A printed "9." need not be item "9".
function linkActivities(source: ReadingActivityRecord, target: ReadingActivityRecord, answers: Answers): SentenceLink | null {
  if (source.section_id !== target.section_id || source.activity_type !== 'matching' ||
      target.activity_type !== 'fill_word_bank') return null;
  const bank = target.payload as FillWordBankPayload;
  if (bank.variant !== 'sentence_list' || !bank.items?.length || !bank.word_bank?.length) return null;
  const template = sentenceMatchingTemplate(source, source.payload as MatchingPayload);
  if (!template || template.starts.length !== bank.items.length || template.endings.length !== bank.items.length) return null;
  const { starts, endings } = template;
  const blankByEnding = new Map<string, string>();
  for (const item of bank.items) {
    const match = item.text.match(/^\s*(?:\(?([\p{L}\d]+)[.:)]\s*)?(?:_{2,}|\.{3,}(?:[&α]\.{1,4})?|[•…]+)\s*(.+)$/u);
    if (!match || !item.id) return null;
    const candidates = endings.filter(e => suffix(e.text) === suffix(match[2]));
    const ending = candidates.length === 1 ? candidates[0] : candidates.find(e => e.id === match[1]);
    if (!ending || blankByEnding.has(ending.id)) return null;
    blankByEnding.set(ending.id, item.id);
  }
  if (new Set(blankByEnding.values()).size !== bank.items.length) return null;
  const kind = readingTemplateKeyKind(target);
  if (kind === 'incompatible') return null;
  const choices = wordLimits(bank, target.instruction, kind);
  if (!choices.length || choices.reduce((sum, c) => sum + c.limit, 0) < starts.length) return null;

  const pairs = normalizeMatchingAnswerMap(answers[source.id], starts, endings);
  const remaining = new Set(blankByEnding.values());
  const matched = starts.map(s => {
    const id = pairs[s.id];
    const blank = blankByEnding.get(id);
    return blank && remaining.delete(blank) ? endings.find(e => e.id === id) : undefined;
  });
  // Unmatched rows reserve a navigation slot only. Never guess the missing half.
  const unassigned = [...remaining];
  const rows = starts.map((s, i) => ({
    leftId: s.id, start: s.start, ending: matched[i]?.text,
    blankId: matched[i] ? blankByEnding.get(matched[i].id)! : unassigned.shift()!,
  }));
  const exerciseNumber = /(?:activity|exercise|bài)\s*(\d+)/iu;
  const number = source.title?.match(exerciseNumber)?.[1];
  const numberedPair = number && number === target.title?.match(exerciseNumber)?.[1];
  return {
    sourceId: source.id, targetId: target.id, template, blankByEnding, rows, choices,
    sourceLabel: numberedPair ? 'bài ' + number + 'A' : 'phần nối câu',
    targetLabel: numberedPair ? 'bài ' + number + 'B' : 'phần điền từ nối',
  };
}

export function buildSentenceLinks(activities: readonly ReadingActivityRecord[], answers: Answers) {
  const links = new Map<string, SentenceLink>();
  for (let i = 1; i < activities.length; i++) {
    const link = linkActivities(activities[i - 1], activities[i], answers);
    if (link) {
      links.set(link.sourceId, link);
      links.set(link.targetId, link);
    }
  }
  return links;
}

export function updateLinkedAnswers(
  answers: Answers, activityId: string, next: ReadingStudentActivityAnswer, link?: SentenceLink,
): Answers {
  const result = { ...answers, [activityId]: next };
  if (link?.sourceId !== activityId) return result;
  const previous = answers[link.targetId];
  if (!previous || Array.isArray(previous) || typeof previous !== 'object') return result;
  const connectors = { ...previous } as Record<string, string>;
  const { starts, endings } = link.template;
  const before = normalizeMatchingAnswerMap(answers[activityId], starts, endings);
  const after = normalizeMatchingAnswerMap(next, starts, endings);
  for (const { id } of starts) {
    if (before[id] === after[id]) continue;
    for (const ending of [before[id], after[id]]) {
      const blank = link.blankByEnding.get(ending);
      if (blank) delete connectors[blank];
    }
  }
  result[link.targetId] = connectors;
  return result;
}
