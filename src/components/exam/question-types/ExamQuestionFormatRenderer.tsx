import { ExerciseInstruction } from '../../shared/ExerciseInstruction';
import React from 'react';
import { ExerciseChoice } from '../ExerciseChoice';
import { AlertTriangle, Check } from 'lucide-react';
import { StudentQuestionPayload } from '../../../types';
import { validateWordLimitRule } from '../../../utils/examScoringEngine';

interface ExamQuestionFormatRendererProps {
  question: StudentQuestionPayload;
  selectedOption?: string;
  textAnswer?: string;
  multiSelectedOptions?: string[];
  compact?: boolean;
  onSelectSingle: (val: string) => void;
  onChangeText: (val: string) => void;
  onToggleMulti: (val: string) => void;
}

export const ExamQuestionFormatRenderer: React.FC<
  ExamQuestionFormatRendererProps
> = ({
  question,
  selectedOption,
  textAnswer = '',
  multiSelectedOptions = [],
  compact = false,
  onSelectSingle,
  onChangeText,
  onToggleMulti,
}) => {
  const format = question.question_format ?? 'mcq_single';

  // 1. IELTS Gap-fill & Short Answer (tắt autocomplete/spellcheck + check word limit realtime)
  if (format === 'gap_fill' || format === 'short_answer') {
    const check = validateWordLimitRule(textAnswer, question.word_limit_rule);
    return (
      <div className="space-y-2.5">
        {question.word_limit_rule ? (
          <div className="exercise-hint">
            <ExerciseInstruction en={<>Word limit: {question.word_limit_rule}</>} vi={<>Giới hạn: {question.word_limit_rule}</>} />
          </div>
        ) : null}

        <div className="space-y-1.5">
          <input
            type="text"
            value={textAnswer}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onChangeText(e.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label="Câu trả lời"
            aria-invalid={check.isExceeded}
            placeholder={format === 'gap_fill' ? 'Nhập từ còn thiếu' : 'Nhập câu trả lời'}
            className={`exercise-field w-full px-3.5 py-2.5 text-base font-medium rounded-xl border transition-all focus:outline-none ${
              check.isExceeded
                ? 'border-fc-pending bg-fc-pending-bg/40 ring-2 ring-fc-pending/30 text-fc-pending'
                : 'border-fc-control bg-white focus:border-fc-primary focus:ring-2 focus:ring-fc-selected-border text-fc-text'
            }`}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm" aria-live="polite">
            <span
              className={`font-medium ${
                check.isExceeded ? 'text-fc-pending font-bold' : 'text-fc-muted'
              }`}
            >
              Đang nhập: {check.wordCount} từ
              {check.numberCount > 0 ? ` + ${check.numberCount} số` : ''}
            </span>
            {check.isExceeded && check.message ? (
              <span className="inline-flex items-center gap-1 text-fc-pending font-bold">
                <AlertTriangle className="w-3.5 h-3.5 text-fc-pending shrink-0" />
                <span>{check.message}</span>
              </span>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  // 2. IELTS TRUE / FALSE / NOT GIVEN or YES / NO / NOT GIVEN
  if (format === 'tfng_ynng') {
    const keys = Object.keys(question.options ?? {});
    const isYnng =
      keys.some((k) => k.toUpperCase() === 'YES') ||
      /yes\s*\/\s*no/i.test(question.question_text);
    const choices = isYnng
      ? ['YES', 'NO', 'NOT GIVEN']
      : ['TRUE', 'FALSE', 'NOT GIVEN'];

    return (
      <div className="exercise-judgment">
        {choices.map((choice) => {
          const active = selectedOption?.toUpperCase() === choice;
          return (
            <button
              key={choice}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectSingle(choice);
              }}
              aria-pressed={active}
            >
              {active && <Check size={18} aria-hidden="true" />}
              {choice}
            </button>
          );
        })}
      </div>
    );
  }

  // 3. IELTS Choose TWO / THREE letters (A-G)
  if (format === 'mcq_multi') {
    const entries = Object.entries(question.options ?? {}).filter(([, txt]) =>
      Boolean(String(txt ?? '').trim())
    );

    return (
      <div className="space-y-2">
        <p className="exercise-hint" aria-live="polite">Đã chọn {multiSelectedOptions.length} đáp án</p>
        <div className="grid grid-cols-1 gap-2">
          {entries.map(([key, text]) => {
            const checked = multiSelectedOptions.includes(key);
            return (
              <ExerciseChoice key={key} label={key} multiple selected={checked} onSelect={() => onToggleMulti(key)}>
                {text}
              </ExerciseChoice>
            );
          })}
        </div>
      </div>
    );
  }

  // 4. IELTS Matching Headings / Features / Sentence Endings
  if (format === 'matching') {
    const pool =
      question.shared_options_pool && question.shared_options_pool.length > 0
        ? question.shared_options_pool
        : Object.entries(question.options ?? {})
            .filter(([, text]) => Boolean(String(text ?? '').trim()))
            .map(([key, text]) => ({ key, text }));

    return (
      <div className="exercise-options">
        {pool.map(({ key, text }) => (
          <ExerciseChoice key={key} label={key}
            selected={selectedOption?.toLowerCase() === key.toLowerCase()}
            onSelect={() => onSelectSingle(key)}>
            {text}
          </ExerciseChoice>
        ))}
      </div>
    );
  }

  // THPT prompts, including ordered dialogue lines, are rendered once by the parent.
  const keys = ['A', 'B', 'C', 'D'] as const;
  const choices = keys.filter(k => question.options?.[k]?.trim());
  return (
    <div className="exercise-options" data-columns={compact || format === 'thpt_clause_cloze' ? 1 : 2}>
      {(choices.length ? choices : keys).map(opt => (
        <ExerciseChoice key={opt} label={opt} selected={selectedOption === opt} onSelect={() => onSelectSingle(opt)}>
          {question.options?.[opt]}
        </ExerciseChoice>
      ))}
    </div>
  );
};
