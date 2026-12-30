import type {
  OpinionSentenceFields, ReadingActivityRecord, ReadingStudentActivityAnswer,
  ShortAnswerPayload, ShortAnswerStudentResponse,
} from '../../types/reading';

type Part = string | { field: 'character' | 'comparison' | 'word'; choices: string[] };
export type OpinionDraft = NonNullable<ShortAnswerStudentResponse['opinion_draft']>;
export type StoryOpinion = {
  kind: 'opinion';
  title: string;
  questionId: string;
  instruction: string;
  prompt: string;
  patterns: Part[][];
  draft: OpinionDraft;
  text: string;
  written: boolean;
};

// Recover the original starter, including a missing ending, from a pre-workbook draft.
function matchLine(line: string, pattern: Part[]): OpinionSentenceFields | undefined {
  let rest = line.trim();
  const fields: OpinionSentenceFields = {};
  for (const part of pattern) {
    const value = typeof part === 'string' ? part.trim() : part.choices.find(option => rest.startsWith(option));
    if (value === undefined || !rest.startsWith(value)) return;
    if (typeof part !== 'string') fields[part.field] = value;
    rest = rest.slice(value.length).trimStart();
  }
  return { ...fields, ending: rest.replace(/\.$/u, '') };
}

function previousDraft(text: string, patterns: Part[][]): OpinionDraft {
  const rows: OpinionSentenceFields[] = patterns.map(() => ({}));
  const previous: string[] = [];
  for (const line of text.split(/\r?\n/u)) {
    if (!line.trim()) continue;
    const matched = patterns.some((pattern, index) => {
      if (rows[index].character) return false;
      const fields = matchLine(line, pattern);
      if (!fields) return false;
      rows[index] = fields;
      return true;
    });
    // Keep free writing and repeated answers editable without replacing any book row.
    if (!matched) previous.push(line);
  }
  return { rows, previous: previous.join('\n') || undefined };
}

export function opinionSentence(pattern: Part[], fields: OpinionSentenceFields) {
  const ending = fields.ending?.trim() ?? '';
  if (!/[\p{L}\p{N}]/u.test(ending) || fields.character === fields.comparison) return '';
  let sentence = '';
  for (const part of pattern) {
    if (typeof part === 'string') sentence += part;
    else {
      const value = fields[part.field];
      if (!value || !part.choices.includes(value)) return '';
      sentence += value;
    }
  }
  return sentence + ending + (/[.!?…]$/u.test(ending) ? '' : '.');
}

export function opinionStarted(fields: OpinionSentenceFields) {
  return Object.values(fields).some(value => value?.trim());
}

// Teachers and review screens still read a single plain-text response under the book's question ID.
export function opinionAnswer(opinion: StoryOpinion, draft: OpinionDraft) {
  const sentences = opinion.patterns.map((pattern, i) => opinionSentence(pattern, draft.rows[i]));
  return {
    opinion_draft: draft,
    responses: { [opinion.questionId]: [...sentences, draft.previous?.trim()].filter(Boolean).join('\n') },
  };
}

// Use the book's sentence frames and names, never a model answer or a teacher reference.
export function buckOpinion(activity: ReadingActivityRecord, answer: ReadingStudentActivityAnswer): StoryOpinion | undefined {
  if (activity.activity_type !== 'short_answer' || activity.grading_mode !== 'teacher_review' ||
      !/^(?:Activity|Exercise)\s+3\b.*Your opinion$/iu.test(activity.title?.trim() ?? '')) return;
  const payload = activity.payload as ShortAnswerPayload;
  if (payload.questions?.length !== 1 || payload.reading_box || payload.dialogue_lines || payload.choice_prompt ||
      payload.checklist_label || payload.reference_note || activity.payload.audio_url || activity.payload.example_text) return;
  const { id, prompt } = payload.questions[0];
  const names = activity.instruction.trim().split('\n').pop()?.split(/\s*\/\s*/u) ?? [];
  const frames = prompt?.trim().split(/\r?\n/u).slice(1) ?? [];
  if (!id || !names.includes('Buck') || !names.includes('John Thornton') || !names.includes('Manuel') ||
      frames.length !== 5 || !frames.every(line => /^\s*\d+[.)]\s+.+___\s+.+___\.$/u.test(line.trim()))) return;
  const patterns = frames.map(line => {
    const stem = line.trim().replace(/^\d+[.)]\s+/u, '').replace(/___\.$/u, '');
    let first = true;
    return stem.split(/(___|[a-z]+(?:\/[a-z]+)+)/giu).map((part): Part => {
      if (part.includes('/')) return { field: 'word', choices: part.split('/') };
      if (part !== '___') return part;
      const field = first ? 'character' : 'comparison';
      first = false;
      return { field, choices: names };
    });
  });
  const response = answer as ShortAnswerStudentResponse | undefined;
  const saved = response?.responses?.[id];
  const text = typeof saved === 'string' ? saved : '';
  const draft = response?.opinion_draft ?? previousDraft(text, patterns);
  const unfinished = patterns.some((pattern, i) =>
    opinionStarted(draft.rows[i]) && !opinionSentence(pattern, draft.rows[i]));
  const written = Boolean(text.trim()) && !unfinished;
  return { kind: 'opinion', title: 'Bài 3 · Nêu cảm nghĩ', questionId: id, instruction: activity.instruction, prompt, patterns, draft, text, written };
}
