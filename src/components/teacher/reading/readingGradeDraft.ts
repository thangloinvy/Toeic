import type { ReadingManualEvaluationEntry, ReadingSubmissionRecord, ReadingTeacherItemNotesMap } from '../../../types';

export interface ReadingGradeDraft {
  feedbackDraft: string;
  itemNotesDraft: ReadingTeacherItemNotesMap;
  manualEvaluationsDraft: Record<string, ReadingManualEvaluationEntry>;
}

export const emptyReadingGradeDraft: ReadingGradeDraft = {
  feedbackDraft: '', itemNotesDraft: {}, manualEvaluationsDraft: {},
};

export function getReadingGradeDraftKey(submissionId: string): string {
  return 'draft_reading_grade_' + submissionId;
}

export function readingGradeFromSubmission(item: ReadingSubmissionRecord): ReadingGradeDraft {
  return {
    feedbackDraft: item.teacher_feedback ?? '',
    itemNotesDraft: item.teacher_item_notes ?? {},
    manualEvaluationsDraft: item.manual_evaluations ?? {},
  };
}

// Postgres jsonb can reorder object keys. Array order, values and omitted fields still matter.
function canonical(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, data) => data && typeof data === 'object' && !Array.isArray(data)
    ? Object.fromEntries(Object.keys(data).sort().map(key => [key, data[key]])) : data);
}
export function readingGradeRevision(draft: ReadingGradeDraft): string {
  return canonical(draft)!;
}
export const sameReadingGrade = (a: ReadingGradeDraft, b: ReadingGradeDraft) =>
  readingGradeRevision(a) === readingGradeRevision(b);

export function persistReadingGradeDraft(id: string, draft: ReadingGradeDraft): boolean {
  try {
    window.localStorage.setItem(getReadingGradeDraftKey(id), JSON.stringify({ ...draft, savedAt: new Date().toISOString() }));
    return true;
  } catch {
    return false;
  }
}

function newerFields<T>(sent: Record<string, T>, latest: Record<string, T>, saved: Record<string, T>): Record<string, T> {
  const result = { ...saved };
  for (const key of new Set([...Object.keys(sent), ...Object.keys(latest)])) {
    if (canonical(sent[key]) === canonical(latest[key])) continue;
    if (Object.hasOwn(latest, key)) result[key] = latest[key];
    else delete result[key];
  }
  return result;
}

export function preserveNewReadingGrade(sent: ReadingGradeDraft, latest: ReadingGradeDraft, saved: ReadingGradeDraft): ReadingGradeDraft {
  return {
    feedbackDraft: latest.feedbackDraft === sent.feedbackDraft ? saved.feedbackDraft : latest.feedbackDraft,
    itemNotesDraft: newerFields(sent.itemNotesDraft, latest.itemNotesDraft, saved.itemNotesDraft),
    manualEvaluationsDraft: newerFields(sent.manualEvaluationsDraft, latest.manualEvaluationsDraft, saved.manualEvaluationsDraft),
  };
}
