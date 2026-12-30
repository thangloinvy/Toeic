import { carryOver, type Continuation } from './readingCarryOver';
import { buckOpinion, type StoryOpinion } from './storyOpinionModel';
import type {
  ReadingActivityRecord, ReadingStudentActivityAnswer, ShortAnswerPayload,
  ShortAnswerStudentResponse, TextHighlightPayload,
} from '../../types/reading';
import { tokenizeHighlightPassage } from '../../utils/readingEngine';
import { readingTemplateKeyKind } from '../../utils/readingTemplateKey';

type Dialogue = NonNullable<ShortAnswerPayload['dialogue_lines']>;
export type ReadingContext = Continuation | StoryOpinion
  | { kind: 'dialogue'; lines: Dialogue }
  | { kind: 'research'; notes: { id: string; prompt: string; answer: string }[] }
  | { kind: 'decode'; passage: string; selected: string[] };

export function splitUnderlined(text: string) {
  const match = /^([^]*?)<u>(.+?)<\/u>([^]*)$/iu.exec(text);
  if (!match || match.slice(1).some(part => /<\/?u>/iu.test(part))) return null;
  return { before: match[1], original: match[2], after: match[3] };
}

export function buildReadingContexts(
  activities: readonly ReadingActivityRecord[],
  answers: Record<string, ReadingStudentActivityAnswer>,
) {
  const contexts = new Map<string, ReadingContext>(carryOver(activities, answers));
  for (const [index, target] of activities.entries()) {
    if (contexts.has(target.id)) continue;
    const opinion = buckOpinion(target, answers[target.id]);
    if (opinion) {
      contexts.set(target.id, opinion);
      continue;
    }
    const source = activities[index - 1];
    if (!source || target.section_id !== source.section_id) continue;
    const instruction = target.instruction ?? '';
    const referenced = instruction.match(/(?:exercise|activity|bài)\s*(\d+)/iu)?.[1];
    const previousNumber = source.title?.match(/(?:exercise|activity|bài)\s*(\d+)/iu)?.[1];
    if (referenced && previousNumber && referenced !== previousNumber) continue;
    const answer = answers[source.id];
    if (source.activity_type === 'text_highlight' && target.activity_type === 'matching') {
      const kind = readingTemplateKeyKind(target);
      if (kind && kind !== 'one_to_one') continue;
      const payload = source.payload as TextHighlightPayload;
      if (payload.variant === 'word_search' || !payload.text ||
          !/underlined|highlighted|from exercise|gạch chân|đã chọn/iu.test(instruction)) continue;
      contexts.set(target.id, { kind: 'decode', passage: payload.text,
        selected: Array.isArray(answer) ? answer.map(String) : [] });
    }
    if (source.activity_type !== 'short_answer') continue;
    const previous = source.payload as ShortAnswerPayload;
    if (target.activity_type === 'short_answer' && previous.dialogue_lines?.length) {
      const p = target.payload as ShortAnswerPayload;
      const asksForLines = /conversation|discussion|dialogue|hội thoại|đoạn thoại/iu.test(instruction) &&
        /which|find|select|choose|identify|pick|chọn|tìm/iu.test(instruction);
      // Samples may confirm a vague instruction. Only show the original conversation.
      const normalize = (text: string) => text.trim().replace(/[’‘]/gu, "'").toLowerCase();
      const lines = new Set(previous.dialogue_lines.map(line => normalize(line.text)));
      const samplesMatch = p.questions?.every(q => q.sample_answer && lines.delete(normalize(q.sample_answer)));
      if (p.questions?.length && (asksForLines || samplesMatch) && !p.dialogue_lines?.length &&
          !p.choice_prompt && !p.reading_box && !p.checklist_label) {
        contexts.set(target.id, { kind: 'dialogue', lines: previous.dialogue_lines });
      }
    }
    if (target.activity_type === 'writing_project' && previous.questions?.length &&
        /(?:your|the) (?:answers|notes|research|information)|from (?:exercise|part)|câu trả lời|ghi chú|thông tin đã/iu.test(instruction)) {
      const responses = (answer as ShortAnswerStudentResponse | undefined)?.responses;
      contexts.set(target.id, { kind: 'research', notes: previous.questions.map(({ id, prompt }) =>
        ({ id, prompt, answer: responses?.[id]?.trim() ?? '' })) });
    }
  }
  return contexts;
}

export function highlightedWords(passage: string, selected: string[]) {
  const indices = new Set(selected);
  return tokenizeHighlightPassage(passage).map(t => ({ ...t, marked: indices.has(String(t.index)) }));
}

// A second click releases only the line picked. Never overwrite text the student typed.
export function selectDialogueLine(ids: string[], responses: Record<string, string>, line: string) {
  const chosen = ids.find(id => responses[id] === line);
  const empty = ids.find(id => !responses[id]?.trim());
  if (chosen) return { ...responses, [chosen]: '' };
  if (empty) return { ...responses, [empty]: line };
  return responses;
}
