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
  answer: DialogueAnswer; key?: DialogueAnswer;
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
export function dialogueExercises(activities: readonly Activity[], answers: Answers, reveal: boolean) {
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
    const order = reveal ? timelineOrder(ids, a.answer_key) : undefined;
    const key = order && { order, names: namesOf(b.answer_key) };
    // Use only the clue printed in the instruction, never the answer key.
    const clue = a.instruction.match(/([\p{L}’'-]+) speaks first \(number (\d+)\)/iu);
    const first = clue && roles.includes(clue[1]) && lines.some(l => l.label === clue[2])
      ? { name: clue[1], label: clue[2] } : undefined;
    pairs.set(a.id, {
      id: a.id, speakerId: b.id, number, title: 'Bài ' + number + ' · ' + roles.join(' và '),
      lines, first, prompt: a.instruction, answer, key: key && lines.every(l => nameFor(l, key)) ? key : undefined,
    });
  }
  return pairs;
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
    const speakers = groups.find(g => g.id === pair.speakerId);
    const scores = [group.points, speakers?.points].filter(p => !!p);
    const points = scores.length ? scores.reduce((sum, p) =>
      ({ score: sum.score + p.score, total: sum.total + p.total })) : undefined;
    return {
      id: pair.id, label: pair.title, points, rows: [{
        ...group.rows[0], label: pair.number,
        answered: completeTurns(pair, pair.answer) === pair.lines.length,
        reviewStatus: points ? points.score === points.total ? 'correct' : 'needs_fix' : group.rows[0].reviewStatus,
      }],
    };
  });
}
