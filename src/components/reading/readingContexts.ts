import { carryOver, type Continuation } from './readingCarryOver';
import type {
  ReadingActivityRecord, ReadingStudentActivityAnswer, ShortAnswerPayload,
  ShortAnswerStudentResponse, TextHighlightPayload,
} from '../../types/reading';
import { isListeningTrueFalseActivity } from '../../utils/listeningTrueFalseTemplate';
import { tokenizeHighlightPassage } from '../../utils/readingEngine';

type Dialogue = NonNullable<ShortAnswerPayload['dialogue_lines']>;
export type ReadingContext = Continuation
  | { kind: 'dialogue'; lines: Dialogue }
  | { kind: 'research'; notes: { id: string; prompt: string; answer: string }[] }
  | { kind: 'decode'; passage: string; selected: string[] };

export function needsCorrection(activity: ReadingActivityRecord) {
  return activity.activity_type === 'true_false' && !isListeningTrueFalseActivity(activity)
    && /\b(?:correct|rewrite|change|fix)\s+(?:(?:all|the|any|each|these|those)\s+)*(?:false|wrong|incorrect|untrue)\b|\bmake (?:the )?false (?:sentences|statements) true\b|\b(?:if (?:it is |they are )?false|false statements?)[, :–-]+(?:please )?(?:correct|rewrite)\b|(?:sửa|viết lại)\s+(?:các |những )?câu (?:trả lời )?sai/iu.test(activity.instruction);
}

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
    const source = activities[index - 1];
    if (!source || target.section_id !== source.section_id) continue;
    const instruction = target.instruction ?? '';
    const referenced = instruction.match(/(?:exercise|activity|bài)\s*(\d+)/iu)?.[1];
    const previousNumber = source.title?.match(/(?:exercise|activity|bài)\s*(\d+)/iu)?.[1];
    if (referenced && previousNumber && referenced !== previousNumber) continue;
    const answer = answers[source.id];
    if (source.activity_type === 'text_highlight' && target.activity_type === 'matching') {
      const payload = source.payload as TextHighlightPayload;
      if (payload.variant === 'word_search' || !payload.text ||
          !/underlined|highlighted|from exercise|gạch chân|đã chọn/iu.test(instruction)) continue;
      contexts.set(target.id, { kind: 'decode', passage: payload.text,
        selected: Array.isArray(answer) ? answer.map(String) : [] });
    }
    if (source.activity_type !== 'short_answer') continue;
    const previous = source.payload as ShortAnswerPayload;
    if (target.activity_type === 'short_answer' && previous.dialogue_lines?.length &&
        /conversation|discussion|dialogue|hội thoại|đoạn thoại/iu.test(instruction) &&
        /which|find|select|choose|identify|pick|chọn|tìm/iu.test(instruction)) {
      const p = target.payload as ShortAnswerPayload;
      if (p.questions?.length && !p.dialogue_lines?.length && !p.choice_prompt && !p.reading_box) {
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
