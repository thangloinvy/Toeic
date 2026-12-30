import {
  isManualReadingGradingMode, type MultiSelectPayload, type ReadingActivityRecord,
  type ReadingBookRecord, type ShortAnswerPayload,
} from '../types/reading';
import { isWorksheetBook } from './classWorksheet';
import { readingTemplateKeyKind } from './readingTemplateKey';
import { maskMultiSelectPayloadForPreSubmit } from './multiSelectRemediationEngine';

// Match the student payload in both local demo and teacher rehearsal.
// Production students still receive only what the server authorizes.
export function readingActivityForStudent(
  act: ReadingActivityRecord,
  book: Pick<ReadingBookRecord, 'content_kind' | 'worksheet_class_id' | 'show_answers_after_submit'>,
  isSecSubmitted: boolean,
  isSecReviewed: boolean,
): ReadingActivityRecord {
  const isManual = isManualReadingGradingMode(act.grading_mode);
  const hasKey =
    !isManual &&
    act.answer_key !== null &&
    act.answer_key !== undefined &&
    (Array.isArray(act.answer_key)
      ? act.answer_key.length > 0
      : Object.keys(act.answer_key).length > 0);
  const canRevealKey =
    !isManual && (book.show_answers_after_submit ?? true) && isSecSubmitted;
  const canRevealManualRef =
    isSecSubmitted &&
    (Boolean(act.allow_student_reference) || isSecReviewed);
  const maskedPayload =
    act.activity_type === 'multi_select' && !canRevealKey
      ? maskMultiSelectPayloadForPreSubmit(act.payload as MultiSelectPayload)
      : isWorksheetBook(book) && act.activity_type === 'short_answer' &&
        !(isSecSubmitted && isSecReviewed && (book.show_answers_after_submit ?? true))
        ? { ...act.payload, questions: (act.payload as ShortAnswerPayload).questions?.map(
            ({ sample_answer: _sample, ...question }) => question
          ) }
        : act.payload;

  return {
    ...act,
    payload: maskedPayload,
    has_answer_key: hasKey,
    template_key_kind: readingTemplateKeyKind(act),
    answer_key: canRevealKey ? act.answer_key : null,
    item_explanations: canRevealKey ? act.item_explanations ?? {} : {},
    possible_answers: canRevealManualRef ? act.possible_answers ?? null : null,
    teacher_reference: canRevealManualRef ? act.teacher_reference ?? null : null,
  };
}
