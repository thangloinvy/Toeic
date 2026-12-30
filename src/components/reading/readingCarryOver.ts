import type {
  ReadingActivityRecord as Activity, ReadingStudentActivityAnswer, MultipleChoicePayload,
  OrderingPayload, ShortAnswerStudentResponse, TrueFalsePayload, ShortAnswerPayload,
} from '../../types/reading';
import { buildSentenceLinks } from './sentenceConnectorModel';
import { asksForSpeakers, canOrderTurns, dialogueDraft, mentionsDialogue, splitTurn } from './dialogueOrderModel';

type Answers = Record<string, ReadingStudentActivityAnswer>;
export type Correction = { number: number; text: string };
export type Continuation =
  | { kind: 'sentences'; items: OrderingPayload['items']; missing: number }
  | { kind: 'anonymousDialogue' }
  | { kind: 'speakers'; items: MultipleChoicePayload['items']; ordered: boolean }
  | { kind: 'corrections'; statements: Correction[]; pending: number }
  | { kind: 'pictures'; images: { id: string; url: string; prompt: string }[] }
  | { kind: 'reference'; heading: string; lines: string[]; prompts?: string[] };

const normalize = (s: string) => s.trim().toLowerCase().replace(/[‘’]/gu, "'").replace(/\s+/gu, ' ');
const exercise = (a: Activity) => a.title?.match(/(?:exercises?|activity|bài)\s*(\d+)/iu)?.[1];

// Only a bijection of the actual prompts can carry work across activities.
// IDs remain those of the target activity even when the printed numbers differ.
export function alignByText<T>(texts: string[], rows: T[], getText: (row: T) => string) {
  const byText = new Map(rows.map(row => [normalize(getText(row)), row]));
  if (!texts.length || texts.length !== rows.length || byText.size !== rows.length ||
      new Set(texts.map(normalize)).size !== rows.length || !texts.every(t => byText.has(normalize(t)))) return;
  return texts.map(t => byText.get(normalize(t))!);
}

function linkSpeakerExercise(
  activities: readonly Activity[], index: number, value: ReadingStudentActivityAnswer, result: Map<string, Continuation>,
) {
  const source = activities[index];
  const dialogue = mentionsDialogue(source);
  const lines = (source.payload as OrderingPayload).items;
  const ids = lines.map(l => l.id);
  const picked = dialogueDraft(ids, value);
  const byId = new Map(lines.map(l => [l.id, splitTurn(l.text).text]));
  const sequence = [...picked, ...ids.filter(id => !picked.includes(id))];
  for (let i = index + 1; i < activities.length; i++) {
    const next = activities[i];
    if (next.section_id !== source.section_id || next.activity_type === 'ordering') break;
    const explicit = asksForSpeakers(next);
    if (next.activity_type !== 'multiple_choice') {
      if (explicit && dialogue) result.set(source.id, { kind: 'anonymousDialogue' });
      continue;
    }
    if (!explicit && !dialogue) continue;
    const prompts = ((next.payload as MultipleChoicePayload).items ?? []).map(row =>
      ({ ...row, prompt: splitTurn(row.prompt).text }));
    const aligned = alignByText(sequence.map(id => byId.get(id)!), prompts, row => row.prompt);
    // A typo or repeated line forbids reordering but should never unmask roles.
    if (!aligned && (!explicit || (!dialogue && i !== index + 1))) continue;
    result.set(source.id, { kind: 'anonymousDialogue' });
    result.set(next.id, {
      kind: 'speakers', items: aligned ?? prompts, ordered: !!aligned && picked.length === ids.length,
    });
    return;
  }
}

export function carryOver(activities: readonly Activity[], answers: Answers) {
  const result = new Map<string, Continuation>();
  const links = buildSentenceLinks(activities, answers);
  activities.forEach((target, index) => {
    if (canOrderTurns(target)) linkSpeakerExercise(activities, index, answers[target.id], result);
    const previous = activities[index - 1];
    if (!previous || previous.section_id !== target.section_id) return;
    const direction = target.instruction ?? '';
    const answer = answers[previous.id];
    const link = links.get(previous.id);
    if (target.activity_type === 'ordering' && link?.targetId === previous.id) {
      const items = (target.payload as OrderingPayload).items ?? [];
      const rows = alignByText(items.map(i => i.text), link.rows, r => r.start);
      if (!rows) return;
      const words = answer as Record<string, string> | undefined;
      let missing = 0;
      const sentences = rows.map((row, i) => {
        const word = row.ending && words?.[row.blankId]?.trim();
        if (!word) missing++;
        return { ...items[i], text: [row.start, word || '___', row.ending].filter(Boolean).join(' ') };
      });
      result.set(target.id, { kind: 'sentences', items: sentences, missing });
    }
    if (target.activity_type !== 'short_answer' && target.activity_type !== 'writing_project') return;
    if (previous.activity_type === 'ordering' && target.activity_type === 'short_answer' && /each picture/iu.test(direction)) {
      const lines = (previous.payload as OrderingPayload).items ?? [];
      const questions = (target.payload as ShortAnswerPayload).questions ?? [];
      const captions = alignByText(lines.map(row => row.text), questions, q => q.prompt);
      if (captions && lines.every(row => row.image_url)) {
        const images = lines.map((row,i) => ({ id: captions[i].id, url: row.image_url!, prompt: row.text }));
        const ids = lines.map(row => row.id);
        const order = Array.isArray(answer) && answer.length === ids.length &&
          new Set(answer).size === ids.length && answer.every(id => ids.includes(id)) ? answer : ids;
        result.set(target.id, { kind: 'pictures', images: order.map(id => images[ids.indexOf(id)]) });
      }
    }
    if (previous.activity_type === 'true_false' && target.activity_type === 'short_answer' &&
        /(?:rewrite|correct|sửa).*(?:false|sai)/iu.test(direction) &&
        (target.payload as ShortAnswerPayload).questions?.length === 1) {
      const values = answer as Record<string, boolean> | undefined;
      const rows = (previous.payload as TrueFalsePayload).items;
      result.set(target.id, { kind: 'corrections',
        statements: rows.flatMap((r, i) => values?.[r.id] === false ? [{ number: i + 1, text: r.text }] : []),
        pending: rows.filter(r => typeof values?.[r.id] !== 'boolean').length });
    }
    if (previous.activity_type === 'multiple_choice' && target.activity_type === 'short_answer' &&
        /(?:from exercise \d+[a-z]?|now write sentences|từ bài \d+)/iu.test(direction)) {
      const grouped = new Map<string, string[]>();
      for (const row of (previous.payload as MultipleChoicePayload).items) {
        const choice = row.options.find(o => o.id === (answer as Record<string, string>)?.[row.id]);
        if (!choice) continue;
        grouped.set(choice.text, [...(grouped.get(choice.text) ?? []), row.prompt]);
      }
      result.set(target.id, { kind: 'reference', heading: 'Lựa chọn của em ở bài trước',
        lines: [...grouped].map(([name, texts]) => name + ' · ' + texts.join('  ·  ')) });
    }
    const ref = direction.match(/(?:exercise|bài)\s*(\d+)/iu)?.[1];
    if (!ref || !/use the questions|choose one of|dùng câu hỏi/iu.test(direction)) return;
    const sources = activities.slice(0,index).filter(a => a.section_id === target.section_id &&
      a.activity_type === 'short_answer' && exercise(a) === ref);
    if (sources.length !== 1) return;
    const source = sources[0];
    const questions = (source.payload as ShortAnswerPayload).questions ?? [];
    const selected = (answers[source.id] as ShortAnswerStudentResponse)?.responses;
    const lines = questions.filter(q => !(source.payload as ShortAnswerPayload).dialogue_lines?.length ||
      /questions|câu hỏi/iu.test(q.prompt)).map(q => selected?.[q.id]?.trim()).filter((v): v is string => !!v);
    const prompts = target.activity_type === 'writing_project' && previous.activity_type === 'short_answer'
      ? (previous.payload as ShortAnswerPayload).questions?.map(q => q.prompt) : undefined;
    result.set(target.id, { kind: 'reference', heading: 'Từ bài ' + ref + ' của em', lines, prompts });
  });
  return result;
}

export function correctionLines(value: string) {
  const rows = new Map<number, string>();
  for (const line of value.split('\n')) {
    const m = /^(\d+)\.\s?(.*)$/u.exec(line);
    if (!m || rows.has(+m[1])) return null;
    rows.set(+m[1], m[2]);
  }
  return rows;
}
