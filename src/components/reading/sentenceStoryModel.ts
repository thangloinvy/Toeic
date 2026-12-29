import type { OrderingPayload, ReadingActivityRecord, ReadingStudentActivityAnswer, ShortAnswerStudentResponse } from '../../types/reading';
import { buckOpinion, type StoryOpinion } from './storyOpinionModel';
import { alignByText } from './readingCarryOver';
import type { ReadingNavGroup } from './readingQuestionNavModel';
import { timelineOrder, usesReadingTimeline } from './readingTimelineModel';
import { buildSentenceLinks, updateLinkedAnswers, wordKey, type SentenceLink } from './sentenceConnectorModel';

type Answers = Record<string, ReadingStudentActivityAnswer>;
export type StoryRow = {
  leftId: string;
  start: string;
  orderId: string;
  endingId?: string;
  ending?: string;
  word?: string;
};
export type SentenceStory = {
  link: SentenceLink;
  orderId: string;
  title: string;
  number?: string;
  buck: boolean;
  rows: StoryRow[];
  order?: string[];
  opinion?: StoryOpinion;
};
export type StoryChange =
  | { type: 'add'; leftId: string; endingId: string; word: string }
  | { type: 'remove'; leftId: string }
  | { type: 'order'; ids: string[] }
  | { type: 'opinion'; text: string }
  | { type: 'undo'; previous: SentenceStory };

function textMap(value: ReadingStudentActivityAnswer): Record<string, string> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, string> : {};
}

export function completeSentence(row: StoryRow) {
  return Boolean(row.endingId && row.word);
}

// A printed ending number, a bank blank ID and an ordering ID are three independent keys.
export function buildSentenceStories(
  activities: readonly ReadingActivityRecord[], answers: Answers, links = buildSentenceLinks(activities, answers),
) {
  const stories = new Map<string, SentenceStory>();
  for (let i = 2; i < activities.length; i++) {
    const source = activities[i - 2], bank = activities[i - 1], order = activities[i];
    const link = links.get(source.id);
    if (!link || link.sourceId !== source.id || link.targetId !== bank.id || order.section_id !== bank.section_id ||
        !usesReadingTimeline(order) || [source, bank, order].some(a => a.grading_mode !== 'auto') ||
        [bank, order].some(a => a.payload.audio_url || a.payload.example_text)) continue;
    const numbers = [source, bank, order].map(a => a.title?.match(/(?:activity|exercise|bài)\s*(\d+)/iu)?.[1]).filter(Boolean);
    if (new Set(numbers).size > 1) continue;
    const items = (order.payload as OrderingPayload).items;
    const aligned = alignByText(link.rows.map(row => row.start), items, item => item.text);
    if (!aligned || aligned.some(item => !item.id)) continue;
    const words = textMap(answers[bank.id]);
    const byBlank = new Map([...link.blankByEnding].map(([id, blank]) => [blank, id]));
    const rows = link.rows.map(({ leftId, start, ending, blankId }, index) => {
      const value = ending && words[blankId];
      const word = typeof value === 'string' ? link.choices.find(c => wordKey(c.word) === wordKey(value))?.word : undefined;
      return { leftId, start, orderId: aligned[index].id, ending, endingId: ending ? byBlank.get(blankId) : undefined, word };
    });
    const buck = link.template.buck && rows.some(r => /\bSpitz\b/iu.test(r.start));
    // Begin with an explicit subject rather than “After that, he ...”. Never change stored IDs.
    if (buck) {
      const first = rows.findIndex(r => /^Spitz hated Buck$/iu.test(r.start));
      if (first > 0) rows.unshift(...rows.splice(first, 1));
    }
    const opinion = buck && numbers[0] === '2' ? buckOpinion(activities[i + 1], source.section_id, answers) : undefined;
    const number = opinion ? '2–3' : numbers[0];
    const title = opinion ? 'Bài 2–3 · Theo dấu Buck' : (number ? 'Bài ' + number + ' · ' : '') + (buck ? 'Buck và Spitz' : 'Ghép câu kể chuyện');
    stories.set(source.id, { link, orderId: order.id, rows, buck, number, title, opinion,
      order: timelineOrder(items.map(item => item.id), answers[order.id]) });
  }
  return stories;
}

export function storyChildren(stories: ReadonlyMap<string, SentenceStory>) {
  return new Set([...stories.values()].flatMap(s => s.opinion
    ? [s.link.targetId, s.orderId, s.opinion.activityId] : [s.link.targetId, s.orderId]));
}

// Show the grading detail for each skill under the same exercise number.
export function storyReviewActivities(activities: ReadingActivityRecord[], stories: ReadonlyMap<string, SentenceStory>) {
  if (!stories.size) return activities;
  const labels = new Map<string, { title: string; instruction: string }>();
  for (const { number, link, orderId, opinion } of stories.values()) {
    const prefix = number ? 'Bài ' + number + ' · ' : '';
    labels.set(link.sourceId, { title: prefix + 'Ghép hai vế', instruction: 'Xem lại các cặp câu em đã ghép.' });
    labels.set(link.targetId, { title: prefix + 'Từ nối', instruction: 'Đọc lại mỗi câu với từ nối em đã chọn.' });
    if (opinion) labels.set(opinion.activityId, { title: prefix + 'Nêu cảm nghĩ', instruction: opinion.instruction });
    labels.set(orderId, { title: prefix + 'Thứ tự sự kiện', instruction: 'Xem lại thứ tự các sự kiện trong câu chuyện.' });
  }
  return activities.map(a => labels.has(a.id) ? { ...a, ...labels.get(a.id) } : a);
}

export function storyNavigation(groups: ReadingNavGroup[], stories: ReadonlyMap<string, SentenceStory>) {
  const hidden = storyChildren(stories);
  return groups.filter(group => !hidden.has(group.id)).map(group => {
    const story = stories.get(group.id);
    if (!story) return group;
    return { id: group.id, label: story.title, rows: [{
      activityId: group.id, itemId: null, label: story.number || 'Bài',
      answered: Boolean(story.order) && story.rows.every(completeSentence) && (!story.opinion || story.opinion.written),
    }] };
  });
}

export function remainingUses(story: SentenceStory, word: string) {
  const choice = story.link.choices.find(c => c.word === word);
  return Math.max(0, (choice?.limit ?? 0) - story.rows.filter(r => r.word === word).length);
}

// Commit a sentence as one section change so autosave never sees the pair without its connector.
export function changeStory(answers: Answers, story: SentenceStory, change: StoryChange): Answers {
  const { link, rows, orderId } = story;
  const { sourceId, targetId } = link;
  if (change.type === 'opinion') {
    if (!story.opinion) return answers;
    const { activityId, questionId } = story.opinion;
    const old = answers[activityId] as ShortAnswerStudentResponse | undefined;
    return { ...answers, [activityId]: { ...old, responses: { ...old?.responses, [questionId]: change.text } } };
  }
  if (change.type === 'order') {
    const order = timelineOrder(rows.map(r => r.orderId), change.ids);
    return order && rows.every(completeSentence) ? { ...answers, [orderId]: order } : answers;
  }
  if (change.type === 'undo') {
    const previous = change.previous;
    if (previous.link.sourceId !== sourceId || previous.link.targetId !== targetId || previous.orderId !== orderId) return answers;
    const pairs: Record<string, string> = {}, words: Record<string, string> = {};
    for (const row of previous.rows) {
      if (!row.endingId) continue;
      pairs[row.leftId] = row.endingId;
      const blank = link.blankByEnding.get(row.endingId);
      if (blank && row.word) words[blank] = row.word;
    }
    return { ...answers, [sourceId]: pairs, [targetId]: words, [orderId]: previous.order };
  }
  const row = rows.find(r => r.leftId === change.leftId);
  if (!row) return answers;
  const pairs = Object.fromEntries(rows.filter(r => r.endingId).map(r => [r.leftId, r.endingId!]));
  if (change.type === 'remove') {
    delete pairs[row.leftId];
    const next = updateLinkedAnswers(answers, sourceId, pairs, link);
    delete next[orderId];
    return next;
  }
  const blank = link.blankByEnding.get(change.endingId);
  if (!blank || !remainingUses(story, change.word) || completeSentence(row) ||
      rows.some(r => r.endingId === change.endingId && completeSentence(r))) return answers;
  // A legacy matching-only draft can reserve this ending. Release just that unfinished pair.
  for (const key of Object.keys(pairs)) if (pairs[key] === change.endingId) delete pairs[key];
  pairs[row.leftId] = change.endingId;
  const next = updateLinkedAnswers(answers, sourceId, pairs, link);
  next[targetId] = { ...textMap(next[targetId]), [blank]: change.word };
  return next;
}
