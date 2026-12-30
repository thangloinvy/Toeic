import type {
  FillWordBankPayload,
  InlineChoicePayload,
  MultipleChoicePayload,
  ReadingActivityRecord,
  ReadingStudentActivityAnswer,
  ShortAnswerPayload,
  ShortAnswerStudentResponse,
} from '../../types/reading';
import type { ReadingNavGroup } from './readingQuestionNavModel';
import { readingTemplateKeyKind } from '../../utils/readingTemplateKey';

/**
 * Legacy books with incomplete prompt metadata keep their explicit links.
 * The database and answer/assessment identities stay separate. Never infer a
 * relationship from adjacency or the exercise title alone.
 */
const PAIRS = [
  { choiceId: 'ae96cc6a-d8b5-4970-9114-e4176857a767', answerId: '8076fd0d-a575-4a08-8e79-037cbd73db18', type: 'inline_choice', count: 7, prefix: 'q' },
  { choiceId: '29a35086-6948-4f24-bad1-12d942a5c573', answerId: '28f65084-c108-43a6-af10-3afd06149978', type: 'fill_word_bank', count: 6, prefix: '' },
  { choiceId: '5ed2ca69-8151-4084-b252-6c95a6920eaf', answerId: '1014ce31-f94b-422a-92ad-6f62ec81f8fc', type: 'fill_word_bank', count: 8, prefix: '' },
] as const;

export interface LinkedQuestionAnswers {
  choiceId: string;
  answerId: string;
  responseIdByChoiceId: Readonly<Record<string, string>>;
}

const record = (answer: ReadingStudentActivityAnswer): ShortAnswerStudentResponse =>
  answer && typeof answer === 'object' && !Array.isArray(answer) ? answer as ShortAnswerStudentResponse : {};

function resolveLegacyPair(activities: readonly ReadingActivityRecord[]): LinkedQuestionAnswers | null {
  for (const pair of PAIRS) {
    const choice = activities.find(a => a.id === pair.choiceId);
    const answer = activities.find(a => a.id === pair.answerId);
    if (!choice || !answer || choice.section_id !== answer.section_id ||
      choice.activity_type !== pair.type || answer.activity_type !== 'short_answer' ||
      choice.grading_mode !== 'auto' || !['teacher_review','manual'].includes(answer.grading_mode)) continue;
    const choicePayload = choice.payload as InlineChoicePayload | FillWordBankPayload;
    const answerPayload = answer.payload as ShortAnswerPayload;
    if (choice.activity_type === 'fill_word_bank' && (choicePayload as FillWordBankPayload).variant !== 'sentence_list') continue;
    if (answerPayload.reading_box || answerPayload.dialogue_lines?.length || answerPayload.choice_prompt ||
      answerPayload.checklist_label || answer.payload.audio_url) continue;
    const choices = choicePayload.items ?? [];
    const questions = answerPayload.questions ?? [];
    const expected = Array.from({ length: pair.count }, (_, index) => String(index + 1));
    if (choices.length !== pair.count || questions.length !== pair.count ||
      expected.some(id => choices.filter(item => item.id === id).length !== 1 ||
        questions.filter(question => question.id === pair.prefix + id).length !== 1)) continue;
    return {
      choiceId: choice.id,
      answerId: answer.id,
      responseIdByChoiceId: Object.fromEntries(expected.map(id => [id, pair.prefix + id])),
    };
  }
  return null;
}

function normalizePrompt(text: string) {
  return text.replace(/^\s*(?:\d+[.)]|[a-z][.)])\s+/iu, '').replace(/[’‘]/gu, "'")
    .toLowerCase().replace(/\s+/gu, ' ').trim();
}

function inferPair(choice: ReadingActivityRecord, answer: ReadingActivityRecord): LinkedQuestionAnswers | null {
  if (choice.section_id !== answer.section_id || choice.grading_mode !== 'auto' ||
      !['inline_choice', 'fill_word_bank', 'multiple_choice'].includes(choice.activity_type) ||
      answer.activity_type !== 'short_answer' || !['manual', 'teacher_review'].includes(answer.grading_mode)) return null;
  const source = choice.payload as FillWordBankPayload | InlineChoicePayload | MultipleChoicePayload;
  const target = answer.payload as ShortAnswerPayload;
  if ('variant' in source && source.variant !== 'sentence_list') return null;
  if (target.reading_box || target.dialogue_lines?.length || target.choice_prompt || target.checklist_label ||
      answer.payload.audio_url || answer.payload.example_text) return null;
  const questions = target.questions ?? [];
  if (!source.items?.length || source.items.length !== questions.length ||
      new Set(questions.map(q => q.id)).size !== questions.length) return null;
  const ids = new Map<string, string>();
  for (const item of source.items) {
    const text = normalizePrompt('template' in item ? item.template : 'prompt' in item ? item.prompt : item.text);
    const pieces = text.split(/\{\{[^}]+\}\}|_{2,}|\.{3,}/u);
    if (pieces.length !== 2 || !text.endsWith('?') || !pieces[1].trim().replace('?', '')) return null;
    const words = 'options' in item ? item.options.map(o => typeof o === 'string' ? o : o.text) : (source as FillWordBankPayload).word_bank;
    if (!words?.length || !words.every(w => /^(?:who|whose|what|which|why|when|where|how|whom)\b/iu.test(w.trim()))) return null;
    const prompts = new Set(words.map(word => normalizePrompt(pieces[0] + word + pieces[1])));
    prompts.add(text);
    const matches = questions.filter(q => prompts.has(normalizePrompt(q.prompt)));
    if (matches.length !== 1 || !matches[0].id || !item.id) return null;
    ids.set(item.id, matches[0].id);
  }
  if (ids.size !== questions.length || new Set(ids.values()).size !== questions.length) return null;
  return { choiceId: choice.id, answerId: answer.id, responseIdByChoiceId: Object.fromEntries(ids) };
}

export function resolveQuestionPairs(activities: readonly ReadingActivityRecord[]) {
  const pairs = new Map<string, LinkedQuestionAnswers>();
  const used = new Set<string>();
  function add(link: LinkedQuestionAnswers | null) {
    if (!link || used.has(link.choiceId) || used.has(link.answerId)) return;
    const keyKind = readingTemplateKeyKind(activities.find(a => a.id === link.choiceId)!);
    if (keyKind === 'open_gap' || keyKind === 'incompatible') return;
    pairs.set(link.choiceId, link);
    used.add(link.choiceId);
    used.add(link.answerId);
  }
  for (const pair of PAIRS) {
    add(resolveLegacyPair(activities.filter(a => a.id === pair.choiceId || a.id === pair.answerId)));
  }
  for (let i = 1; i < activities.length; i++) add(inferPair(activities[i - 1], activities[i]));
  return pairs;
}

export function resolveLinkedQuestionAnswers(activities: readonly ReadingActivityRecord[]): LinkedQuestionAnswers | null {
  return resolveQuestionPairs(activities).values().next().value ?? null;
}

export function linkedActivityPresentation(activity: ReadingActivityRecord, link: LinkedQuestionAnswers | null): ReadingActivityRecord {
  if (activity.id !== link?.choiceId) return activity;
  return {
    ...activity,
    title: activity.title?.replace(/\bPart A\b|\bquestion words\b/iu, 'Questions and answers'),
    instruction: activity.instruction.trim().replace(/\s*then answer the questions in part b\.?$/iu, '') + '\nThen answer each question in the box below it.',
  };
}

export function linkedAnswerValues(link: LinkedQuestionAnswers, value: ReadingStudentActivityAnswer): Record<string, string> {
  const responses = record(value).responses ?? {};
  return Object.fromEntries(
    Object.entries(link.responseIdByChoiceId).map(([choiceId, responseId]) => [choiceId, responses[responseId] ?? ''])
  );
}

export function updateLinkedAnswer(link: LinkedQuestionAnswers, value: ReadingStudentActivityAnswer, itemId: string, text: string): ShortAnswerStudentResponse {
  const current = record(value);
  const responseId = Object.hasOwn(link.responseIdByChoiceId, itemId) ? link.responseIdByChoiceId[itemId] : undefined;
  if (!responseId) return current;
  return { ...current, responses: { ...current.responses, [responseId]: text } };
}

/** A combined row is complete only when both original distinct items have responses. */
export function linkReadingNavigation(groups: readonly ReadingNavGroup[], link: LinkedQuestionAnswers | null): ReadingNavGroup[] {
  if (!link) return [...groups];
  const choice = groups.find(group => group.id === link.choiceId);
  const answer = groups.find(group => group.id === link.answerId);
  if (!choice || !answer) return [...groups];
  const answerRows = new Map(answer.rows.map(row => [row.itemId, row]));
  if (choice.rows.some(row => !row.itemId || !answerRows.has(link.responseIdByChoiceId[row.itemId]))) return [...groups];
  return groups.filter(group => group.id !== link.answerId).map(group => group.id === link.choiceId
    ? { ...group, rows: group.rows.map(row => ({ ...row, answered: row.answered && !!answerRows.get(link.responseIdByChoiceId[row.itemId!])?.answered })) }
    : group);
}
