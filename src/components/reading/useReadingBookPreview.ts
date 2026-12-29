import { useMemo, useState } from 'react';
import type {
  ReadingActivityRecord, ReadingBookRecord, ReadingSectionRecord,
  ReadingSubmissionRecord, StudentReadingBookDetailPayload,
} from '../../types/reading';
import { readingActivityForStudent } from '../../utils/readingActivityVisibility';
import { evaluateReadingSection } from '../../utils/readingEngine';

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
  const detail = useMemo<StudentReadingBookDetailPayload>(() => ({
    book,
    sections,
    activities: showKeys ? activities : activities.map(activity =>
      readingActivityForStudent(activity, book, Boolean(result), false)),
    submissions: result && !showKeys ? [result] : [],
  }), [activities, book, sections, showKeys, result]);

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
  return { detail, showKeys, setShowKeys, submit, resume: () => setResult(undefined) };
}
