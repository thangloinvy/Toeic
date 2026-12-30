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
  const [result, setResult] = useState<ReadingSubmissionRecord>();
  const pairs = useMemo(() => localDialogues(isWorksheetBook(book) ? [] : activities), [book, activities]);
  const detail = useMemo<StudentReadingBookDetailPayload>(() => ({
    book,
    sections,
    activities: showKeys ? activities : maskLocalDialogues(activities.map(activity =>
      readingActivityForStudent(activity, book, Boolean(result), false)), pairs, result?.answers ?? {}),
    submissions: result && !showKeys ? [result] : [],
  }), [activities, book, sections, showKeys, result, pairs]);
  const checkDialogue = async (id: string, answer: DialogueAnswer) => matchesDialogue(pairs.get(id), answer);

  function submit(answers: ReadingSubmissionRecord['answers']) {
    const score = evaluateReadingSection(activities, answers);
    const now = new Date().toISOString();
    setResult({
      id: 'preview', student_id: '', book_id: book.id, section_id: section.id, answers,
      auto_score: score.autoScore, auto_total: score.autoTotal, status: 'submitted',
      grading_status: score.hasManualReviewItems ? 'pending_review' : 'auto_graded',
      time_spent_seconds: 0, teacher_feedback: null, teacher_item_notes: {},
      submitted_at: now, updated_at: now, reviewed_at: null,
    });
  }
  return { detail, showKeys, setShowKeys, submit, checkDialogue, resume: () => setResult(undefined) };
}

export type ReadingPreview = ReturnType<typeof useReadingBookPreview>;
export type ReadingAccess =
  | { preview: ReadingPreview; pin?: never }
  | { preview?: never; pin: string };
