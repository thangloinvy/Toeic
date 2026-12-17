import type { ReadingActivityRecord } from '../../types/reading';

export interface BeforeReadingPassage {
  title?: string;
  text: string;
  instruction?: string;
}

/** A reading pane must point at material belonging to this exact activity. */
export function getBeforeReadingPassage(activity: Pick<ReadingActivityRecord, 'activity_type' | 'payload'> & Partial<Pick<ReadingActivityRecord, 'title' | 'instruction'>>): BeforeReadingPassage | undefined {
  const { activity_type: type, payload } = activity;
  if (!payload || typeof payload !== 'object') return;
  if ((type === 'short_answer' || type === 'inline_choice') && 'reading_box' in payload) {
    const box = payload.reading_box;
    if (typeof box?.text === 'string' && box.text.trim() && !/\{\{[^}]+\}\}/u.test(box.text)) {
      return { title: box.title?.trim(), text: box.text };
    }
  }
  // multi_select has a passage inside its remediation UI and must stay self-contained.
  if ((type === 'multiple_choice' || type === 'inline_choice') && 'passage' in payload &&
      typeof payload.passage === 'string' && payload.passage.trim() && !/\{\{[^}]+\}\}/u.test(payload.passage)) {
    return { text: payload.passage };
  }
  // The existing Carol inline-choice record stores directions and reading in a
  // single field. Only the confirmed structured lead may be separated; unknown
  // variants stay inline unchanged rather than splitting guessed text.
  if (type === 'inline_choice' && /^(?:2[.)]\s*)?read the story introduction and back cover$/iu.test(activity.title?.trim() ?? '')) {
    const match = activity.instruction?.match(/^[ \t]*(Read the story introduction and back cover\. Then pick the correct word or phrase in each sentence\.)[ \t]*(?:\r?\n[ \t]*)+([\s\S]+)$/iu);
    if (match?.[2].trim()) return { instruction: match[1], text: match[2] };
  }
}
