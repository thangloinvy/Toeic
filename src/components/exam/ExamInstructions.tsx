import type { ReactNode } from 'react';
import type { StudentQuestionPayload } from '../../types';
import type { QuestionDisplayUnit } from '../../utils/questionGrouping';
import { InstructionLanguage, useInstructionLanguage } from '../shared/ExerciseInstruction';

interface Props {
  unit: QuestionDisplayUnit<StudentQuestionPayload>;
  list: boolean;
  children: ReactNode;
}

function directions({ kind, startNumber, endNumber, part, questions }: Props['unit'], list: boolean) {
  if (list) return {
    en: 'Answer each question below.',
    vi: 'Trả lời từng câu hỏi bên dưới.',
  };
  if (kind === 'group') {
    const range = startNumber === endNumber ? String(startNumber) : `${startNumber}–${endNumber}`;
    const read = part === 6 || part === 7;
    return {
      en: `${read ? 'Read the passage' : 'Listen to the recording'} and answer ${startNumber === endNumber ? 'question' : 'questions'} ${range}.`,
      vi: `${read ? 'Đọc văn bản' : 'Nghe đoạn ghi âm'} và trả lời câu ${range}.`,
    };
  }
  switch (questions[0].question_format) {
    case 'gap_fill': return { en: 'Fill in the blank.', vi: 'Điền vào chỗ trống.' };
    case 'short_answer': return { en: 'Write a short answer.', vi: 'Viết câu trả lời ngắn.' };
    case 'matching': return { en: 'Choose the matching option.', vi: 'Chọn phương án phù hợp.' };
    case 'mcq_multi': return { en: 'Select all the correct answers.', vi: 'Chọn tất cả các đáp án đúng.' };
    case 'tfng_ynng': return { en: 'Choose the option that fits the passage.', vi: 'Chọn phương án phù hợp với bài đọc.' };
    case 'thpt_arrangement': return { en: 'Choose the correct order.', vi: 'Chọn thứ tự đúng.' };
    default: return { en: 'Choose the best answer.', vi: 'Chọn đáp án phù hợp nhất.' };
  }
}

export function ExamInstructions({ unit, list, children }: Props) {
  const { lang, toggle } = useInstructionLanguage();
  return (
    <InstructionLanguage.Provider value={lang}>
      <p className="exercise-hint flex flex-wrap items-center justify-between gap-x-2" lang={lang}>
        {directions(unit, list)[lang]}
        {toggle}
      </p>
      {children}
    </InstructionLanguage.Provider>
  );
}
