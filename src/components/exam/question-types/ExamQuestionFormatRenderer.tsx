import React from 'react';
import { AlertTriangle, CheckSquare, Square } from 'lucide-react';
import { StudentQuestionPayload } from '../../../types';
import { validateWordLimitRule } from '../../../utils/examScoringEngine';

interface ExamQuestionFormatRendererProps {
  question: StudentQuestionPayload;
  selectedOption?: string;
  textAnswer?: string;
  multiSelectedOptions?: string[];
  isPreviewMode?: boolean;
  showPreviewAnswers?: boolean;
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
  isPreviewMode = false,
  showPreviewAnswers = false,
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
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-900">
            <span>Giới hạn: {question.word_limit_rule}</span>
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
            placeholder="Nhập đáp án trực tiếp (tắt tự động sửa chính tả)..."
            className={`w-full px-3.5 py-2.5 text-sm font-medium rounded-xl border transition-all focus:outline-none ${
              check.isExceeded
                ? 'border-amber-500 bg-amber-50/40 ring-2 ring-amber-300 text-amber-950'
                : 'border-slate-300 bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 text-slate-900'
            }`}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span
              className={`font-medium ${
                check.isExceeded ? 'text-amber-700 font-bold' : 'text-slate-500'
              }`}
            >
              Đang nhập: {check.wordCount} từ
              {check.numberCount > 0 ? ` + ${check.numberCount} số` : ''}
            </span>
            {check.isExceeded && check.message ? (
              <span className="inline-flex items-center gap-1 text-amber-800 font-bold">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>{check.message}</span>
              </span>
            ) : null}
          </div>
        </div>

        {isPreviewMode && showPreviewAnswers ? (
          <div className="text-xs font-semibold text-emerald-700">
            Đáp án chấp nhận:{' '}
            {question.accepted_answers && question.accepted_answers.length > 0
              ? question.accepted_answers.join(' / ')
              : question.correct_option}
          </div>
        ) : null}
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
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {choices.map((choice) => {
          const active = selectedOption?.toUpperCase() === choice;
          const isPreviewCorrect =
            isPreviewMode &&
            showPreviewAnswers &&
            question.correct_option?.toUpperCase() === choice;
          return (
            <button
              key={choice}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectSingle(choice);
              }}
              className={`px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold text-center transition-all ${
                isPreviewCorrect
                  ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-400/50 text-emerald-900'
                  : active
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40'
              }`}
            >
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
    const previewSet = new Set(
      (question.accepted_answers && question.accepted_answers.length > 0
        ? question.accepted_answers
        : String(question.correct_option ?? '').split(/[,;\s]+/)
      ).map((x) => x.trim().toUpperCase())
    );

    return (
      <div className="space-y-2">
        <div className="text-[11px] font-semibold text-indigo-700">
          Đã chọn {multiSelectedOptions.length} lựa chọn:{' '}
          {multiSelectedOptions.length > 0 ? multiSelectedOptions.join(', ') : 'Chưa chọn'}
        </div>
        <div className="grid grid-cols-1 gap-2">
          {entries.map(([key, text]) => {
            const checked = multiSelectedOptions.includes(key);
            const isPreviewCorrect =
              isPreviewMode && showPreviewAnswers && previewSet.has(key.toUpperCase());
            return (
              <button
                key={key}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleMulti(key);
                }}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-all flex items-center gap-2.5 ${
                  isPreviewCorrect
                    ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-400 text-emerald-950 font-semibold'
                    : checked
                    ? 'bg-indigo-50 border-indigo-500 text-indigo-950 font-medium'
                    : 'bg-white border-slate-200 text-slate-800 hover:border-indigo-300'
                }`}
              >
                {checked ? (
                  <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <span className="font-bold text-xs">{key}.</span>
                <span className="text-xs sm:text-sm">{text}</span>
              </button>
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
      <div className="space-y-3">
        {pool.length > 0 ? (
          <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 space-y-1.5 text-xs">
            <div className="font-bold text-amber-900">
              Danh sách lựa chọn dùng chung (Matching Pool):
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-slate-800">
              {pool.map((p) => (
                <div key={p.key}>
                  <b className="text-amber-950 mr-1">{p.key}.</b>
                  <span>{p.text}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {pool.map((p) => {
            const active = selectedOption?.toLowerCase() === p.key.toLowerCase();
            const isPreviewCorrect =
              isPreviewMode &&
              showPreviewAnswers &&
              question.correct_option?.toLowerCase() === p.key.toLowerCase();
            return (
              <button
                key={p.key}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectSingle(p.key);
                }}
                className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-all ${
                  isPreviewCorrect
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : active
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-400'
                }`}
                title={p.text}
              >
                {p.key}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // 5. THPT QG Arrangement (a, b, c, d, e) + 4 options
  const lines = question.question_text.split(/\r?\n/).filter(Boolean);
  const utteranceLines =
    format === 'thpt_arrangement'
      ? lines.filter((l) => /^[a-e][.)]\s+/i.test(l.trim()))
      : [];
  const promptLines =
    format === 'thpt_arrangement' && utteranceLines.length > 0
      ? lines.filter((l) => !/^[a-e][.)]\s+/i.test(l.trim()))
      : lines;

  const stdKeys = (['A', 'B', 'C', 'D'] as const).filter((k) =>
    Boolean(question.options?.[k]?.trim())
  );
  const choices = stdKeys.length > 0 ? stdKeys : (['A', 'B', 'C', 'D'] as const);

  return (
    <div className="space-y-3">
      {utteranceLines.length > 0 ? (
        <div className="space-y-2">
          {promptLines.length > 0 ? (
            <div className="text-xs sm:text-sm font-medium text-slate-700">
              {promptLines.join(' ')}
            </div>
          ) : null}
          <div className="p-3.5 rounded-xl bg-cyan-50/50 border border-cyan-200 space-y-1.5 text-xs sm:text-sm text-slate-900">
            {utteranceLines.map((ul, i) => (
              <div key={i} className="leading-relaxed">
                {ul}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-2' : ''} gap-2`}>
        {choices.map((opt) => {
          const active = selectedOption === opt;
          const isPreviewCorrect =
            isPreviewMode && showPreviewAnswers && question.correct_option === opt;
          return (
            <button
              key={opt}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectSingle(opt);
              }}
              className={`w-full text-left px-3.5 ${
                compact ? 'py-2.5' : 'py-3'
              } rounded-xl border transition-all flex items-center justify-between gap-2.5 ${
                isPreviewCorrect
                  ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-400/50 text-emerald-950 font-semibold'
                  : active
                  ? 'bg-blue-50 border-blue-500 text-blue-950 font-medium'
                  : 'bg-white border-slate-200 text-slate-800 hover:border-blue-300 hover:bg-slate-50'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-6 h-6 rounded-lg border flex items-center justify-center text-xs font-bold shrink-0 ${
                    isPreviewCorrect
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : active
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {opt}
                </span>
                <span className="text-xs sm:text-sm">{question.options?.[opt]}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
