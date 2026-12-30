import type {
  MultipleChoicePayload, MultipleChoiceOption, OrderingPayload, ReadingActivityRecord as Activity,
  ReadingStudentActivityAnswer,
} from '../../types/reading';
import type { ReadingNavGroup } from './readingQuestionNavModel';
import { alignByText } from './readingCarryOver';
import { asksForSpeakers, dialogueDraft, splitTurn, usesDialogueOrder } from './dialogueOrderModel';
import { timelineOrder } from './readingTimelineModel';

export type DialogueLine = {
  id: string; label: string; text: string; question: string; options: MultipleChoiceOption[];
};
export type DialogueAnswer = { order: string[]; names: Record<string, string> };
export type DialogueExercise = {
  id: string; speakerId: string; number: string; title: string; lines: DialogueLine[];
  prompt: string; first?: { name: string; label: string };
  answer: DialogueAnswer; key?: DialogueAnswer; solved?: boolean | null;
};

type Answers = Record<string, ReadingStudentActivityAnswer>;
const numberOf = (a: Activity) => a.title?.match(/(?:activity|exercise|bài)\s*(\d+)/iu)?.[1];
const namesOf = (value: unknown): Record<string, string> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, string> : {};

export function nameFor(line: DialogueLine, answer: DialogueAnswer) {
  const id = String(answer.names[line.question] ?? '').trim().toLowerCase();
  return line.options.find(option => option.id.toLowerCase() === id)?.text;
}

export function completeTurns(exercise: DialogueExercise, answer: DialogueAnswer) {
  return exercise.lines.filter(line => answer.order.includes(line.id) && nameFor(line, answer)).length;
}

// Both activities must belong to the same numbered exercise. The order IDs and
// speaker question IDs may be unrelated, so match the actual utterances once.
export function dialogueExercises(activities: readonly Activity[], answers: Answers, teacherKeys: boolean) {
  const pairs = new Map<string, DialogueExercise>();
  for (let i = 1; i < activities.length; i++) {
    const a = activities[i - 1], b = activities[i];
    const number = numberOf(a);
    if (!number || number !== numberOf(b) || a.section_id !== b.section_id ||
        !usesDialogueOrder(a, false) || b.activity_type !== 'multiple_choice' || !asksForSpeakers(b) ||
        a.grading_mode !== 'auto' || b.grading_mode !== 'auto' || b.payload.audio_url ||
        b.payload.example_text || (b.payload as MultipleChoicePayload).passage) continue;
    const items = (a.payload as OrderingPayload).items;
    const questions = alignByText(items.map(t => splitTurn(t.text).text),
      (b.payload as MultipleChoicePayload).items, q => splitTurn(q.prompt).text);
    if (!questions || new Set(questions.map(q => q.id)).size !== items.length) continue;
    const roles = questions[0].options.map(o => o.text);
    if (roles.length !== 2 || new Set(roles).size !== 2 ||
        questions.some(q => !q.id || q.options.length !== 2 || q.options[0].id === q.options[1].id ||
          q.options.some(o => !o.id || !o.text.trim() || o.image_url) ||
          !roles.every(name => q.options.some(o => o.text === name)))) continue;
    const lines = items.map((item, index) => {
      const question = questions[index];
      return {
        id: item.id, label: item.label?.match(/^(?:\d+|[a-z])$/iu)?.[0] ?? String(index + 1),
        text: splitTurn(item.text).text, question: question.id,
        options: roles.map(name => question.options.find(o => o.text === name)!),
      };
    });
    const ids = lines.map(l => l.id);
    const answer = { order: dialogueDraft(ids, answers[a.id]), names: namesOf(answers[b.id]) };
    const order = teacherKeys ? timelineOrder(ids, a.answer_key) : undefined;
    const key = order && { order, names: namesOf(b.answer_key) };
    // Use only the clue printed in the instruction, never the answer key.
    const clue = a.instruction.match(/([\p{L}’'-]+) speaks first \(number (\d+)\)/iu);
    const first = clue && roles.includes(clue[1]) && lines.some(l => l.label === clue[2])
      ? { name: clue[1], label: clue[2] } : undefined;
    pairs.set(a.id, {
      id: a.id, speakerId: b.id, number, title: 'Bài ' + number + ' · ' + roles.join(' và '),
      lines, first, prompt: a.instruction, answer, solved: a.dialogue_solved,
      key: key && lines.every(l => nameFor(l, key)) ? key : undefined,
    });
  }
  return pairs;
}

// Apply only the explicit printed clue to a draft. Never alter an earlier submission.
export function withOpening(exercise: DialogueExercise, answer: DialogueAnswer): DialogueAnswer {
  const line = exercise.lines.find(l => l.label === exercise.first?.label);
  const option = line?.options.find(o => o.text === exercise.first?.name);
  if (!line || !option) return answer;
  return {
    order: [line.id, ...answer.order.filter(id => id !== line.id)],
    names: { ...answer.names, [line.question]: option.id },
  };
}

// For the local teacher preview and offline demo only. Live checks run in Postgres.
export function matchesDialogue(exercise: DialogueExercise | undefined, answer: DialogueAnswer) {
  const key = exercise?.key;
  if (!key) throw new Error('Không thể kiểm tra hội thoại này.');
  return key.order.length === answer.order.length && key.order.every((id,i) => answer.order[i] === id)
    && Object.keys(answer.names).length === Object.keys(key.names).length
    && Object.entries(key.names).every(([q,id]) => answer.names[q] === id);
}

export function localDialogues(activities: Activity[]) {
  const pairs = new Map<string, DialogueExercise>();
  for (const section of new Set(activities.map(a => a.section_id))) {
    const rows = activities.filter(a => a.section_id === section).sort((a,b) => a.sort_order - b.sort_order);
    for (const [id,pair] of dialogueExercises(rows, {}, true)) pairs.set(id,pair);
  }
  return pairs;
}

export function maskLocalDialogues(rows: Activity[], pairs: Map<string, DialogueExercise>, answers: Answers) {
  const bySpeaker = new Map([...pairs.values()].map(p => [p.speakerId,p]));
  return rows.map(row => {
    const pair = pairs.get(row.id) ?? bySpeaker.get(row.id);
    if (!pair) return row;
    const order = row.id === pair.id;
    const solved = order && row.answer_key && pair.key ? matchesDialogue(pair, {
      order: dialogueDraft(pair.lines.map(l => l.id), answers[pair.id]), names: namesOf(answers[pair.speakerId]),
    }) : null;
    const payload = order
      ? { items: pair.lines.map(({id,label,text}) => ({id,label,text})) }
      : { items: pair.lines.map(({question,text,options}) => ({
          id:question, prompt:text, options:options.map(({id,text}) => ({id,text})),
        })) };
    return { ...row, payload, answer_key: null, item_explanations: {}, teacher_reference: null,
      possible_answers: null, dialogue_solved: solved };
  });
}

export function chooseSpeaker(answer: DialogueAnswer, line: DialogueLine, option: string): DialogueAnswer {
  return {
    order: answer.order.includes(line.id) ? answer.order : [...answer.order, line.id],
    names: { ...answer.names, [line.question]: option },
  };
}

export function removeTurn(answer: DialogueAnswer, line: DialogueLine): DialogueAnswer {
  const names = { ...answer.names };
  delete names[line.question];
  return { order: answer.order.filter(id => id !== line.id), names };
}

export function dialogueNavigation(groups: ReadingNavGroup[], pairs: Map<string, DialogueExercise>) {
  const hidden = new Set([...pairs.values()].map(p => p.speakerId));
  return groups.filter(g => !hidden.has(g.id)).map((group): ReadingNavGroup => {
    const pair = pairs.get(group.id);
    if (!pair) return group;
    const reviewing = group.rows[0].reviewStatus !== undefined;
    return {
      id: pair.id, label: pair.title, rows: [{
        ...group.rows[0], label: pair.number,
        answered: completeTurns(pair, pair.answer) === pair.lines.length,
        unscored: false,
        reviewStatus: !reviewing ? undefined : pair.solved == null ? 'neutral' : pair.solved ? 'correct' : 'needs_fix',
      }],
    };
  });
}
