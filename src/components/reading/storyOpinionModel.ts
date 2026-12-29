import type { ReadingActivityRecord, ReadingStudentActivityAnswer, ShortAnswerPayload, ShortAnswerStudentResponse } from '../../types/reading';

type Part = string | { field: 'character' | 'comparison' | 'word'; choices: string[] };
export type StoryOpinion = {
  activityId: string;
  questionId: string;
  instruction: string;
  prompt: string;
  patterns: Part[][];
  text: string;
  written: boolean;
};

// Match only a complete, unfilled starter. Free writing has no minimum length or required phrasing.
function isStarter(line: string, pattern: Part[]) {
  let rest = line.trim();
  for (const part of pattern) {
    const value = typeof part === 'string' ? part.trim() : part.choices.find(option => rest.startsWith(option));
    if (value === undefined || !rest.startsWith(value)) return false;
    rest = rest.slice(value.length).trimStart();
  }
  return !rest;
}

// Use the book's sentence frames and names, never a model answer or a teacher reference.
export function buckOpinion(activity: ReadingActivityRecord | undefined, sectionId: string,
  answers: Record<string, ReadingStudentActivityAnswer>): StoryOpinion | undefined {
  if (!activity || activity.section_id !== sectionId || activity.activity_type !== 'short_answer' ||
      activity.grading_mode !== 'teacher_review' || !/^Activity\s+3\b.*Your opinion$/iu.test(activity.title?.trim() ?? '')) return;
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
  const saved = (answers[activity.id] as ShortAnswerStudentResponse | undefined)?.responses?.[id];
  const text = typeof saved === 'string' ? saved : '';
  const written = Boolean(text.trim()) && !text.split('\n').some(line => patterns.some(pattern => isStarter(line, pattern)));
  return { activityId: activity.id, questionId: id, instruction: activity.instruction, prompt, patterns, text, written };
}
