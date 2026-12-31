import { useMemo, useState } from 'react';
import type {
ReadingActivityRecord, ReadingBookRecord, ReadingSectionRecord,
ReadingSubmissionRecord, StudentReadingBookDetailPayload,
} from '../../types/reading';
import { readingActivityForStudent } from '../../utils/readingActivityVisibility';
import { isWorksheetBook } from '../../utils/classWorksheet';
import { evaluateReadingSection } from '../../utils/readingEngine';
import { localDialogues, maskLocalDialogues, matchesDialogue, type DialogueAnswer } from './dialogueExerciseModel';

export interface PreviewSource {
  book: ReadingBookRecord;
  sections: ReadingSectionRecord[];
  section: ReadingSectionRecord;
  activities: ReadingActivityRecord[];
}

// Mounted once per open section. No student identity, services, draft storage or real receipts.
export function useReadingBookPreview({ book, sections, section, activities }: PreviewSource) {
  const [showKeys, setShowKeys] = useState(false);
  const [results, setResults] = useState<Record<string, ReadingSubmissionRecord>>({});
  const pairs = useMemo(() => localDialogues(isWorksheetBook(book) ? [] : activities), [book, activities]);
  const detail = useMemo<StudentReadingBookDetailPayload>(() => ({
    book,
    sections,
    activities: showKeys ? activities : maskLocalDialogues(activities.map(activity =>
      readingActivityForStudent(activity, book, Boolean(results[activity.section_id]), false)),
      pairs, Object.assign({}, ...Object.values(results).map(r => r.answers))),
    submissions: showKeys ? [] : Object.values(results),
  }), [activities, book, sections, showKeys, results, pairs]);
  const checkDialogue = async (id: string, answer: DialogueAnswer) => matchesDialogue(pairs.get(id), answer);

  function submit(answers: ReadingSubmissionRecord['answers'], id = section.id) {
    const score = evaluateReadingSection(activities.filter(a => a.section_id === id), answers);
    const now = new Date().toISOString();
    setResults(prev => ({ ...prev, [id]: {
      id: 'preview-' + id, student_id: '', book_id: book.id, section_id: id, answers,
      auto_score: score.autoScore, auto_total: score.autoTotal, status: 'submitted',
      grading_status: score.hasManualReviewItems ? 'pending_review' : 'auto_graded',
      time_spent_seconds: 0, teacher_feedback: null, teacher_item_notes: {},
      submitted_at: now, updated_at: now, reviewed_at: null,
    } }));
  }
  function resume(id: string) {
    setResults(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }
  return { detail, showKeys, setShowKeys, submit, checkDialogue, resume };
}

export type ReadingPreview = ReturnType<typeof useReadingBookPreview>;
export type ReadingAccess =
  | { preview: ReadingPreview; pin?: never }
  | { preview?: never; pin: string };
