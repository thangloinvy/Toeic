import React, { useMemo } from 'react';
import { computeWordLevelDiff } from '../../utils/writingDiffEngine';

interface WordDiffComparisonProps {
  originalText: string;
  correctedText: string;
  variant?: 'inline' | 'student-two-line' | 'student-inline';
  originalLabel?: string;
  correctedLabel?: string;
}

export const WordDiffComparison: React.FC<WordDiffComparisonProps> = ({
  originalText,
  correctedText,
  variant = 'inline',
  originalLabel = 'Câu em viết',
  correctedLabel = 'Câu diễn đạt chuẩn từ Thầy/Cô',
}) => {
  const diffTokens = useMemo(
    () => computeWordLevelDiff(originalText ?? '', correctedText ?? ''),
    [originalText, correctedText]
  );

  if (variant === 'student-inline') {
    return (
      <div className="rounded-xl bg-white border border-[var(--fc-ui-divider)] px-4 py-3 space-y-1">
        <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
          Chỗ Thầy/Cô đã sửa trực tiếp
        </div>
        <div className="text-[16px] sm:text-[17px] leading-[1.7] text-[var(--fc-ui-text)] whitespace-pre-wrap break-words">
          {diffTokens.map((tok, idx) => {
            if (tok.type === 'delete') {
              return (
                <del
                  key={`si-del-${idx}`}
                  className="rounded bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] line-through decoration-[var(--fc-study-error)] decoration-2 px-1 mx-0.5 font-semibold"
                >
                  {tok.value}
                </del>
              );
            }
            if (tok.type === 'insert') {
              return (
                <ins
                  key={`si-ins-${idx}`}
                  className="rounded bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] font-bold px-1 mx-0.5 no-underline"
                >
                  {tok.value}
                </ins>
              );
            }
            return <React.Fragment key={`si-eq-${idx}`}>{tok.value}</React.Fragment>;
          })}
        </div>
      </div>
    );
  }

  if (variant === 'student-two-line') {
    return (
      <div className="space-y-2.5">
        <div className="rounded-xl bg-white border border-[var(--fc-ui-divider)] px-4 py-3 space-y-1">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
            Sửa trực tiếp trên câu em viết
          </div>
          <div className="text-[16px] sm:text-[17px] leading-[1.7] text-[var(--fc-ui-text)] whitespace-pre-wrap break-words">
            {diffTokens.map((tok, idx) => {
              if (tok.type === 'delete') {
                return (
                  <del
                    key={`tl-del-${idx}`}
                    className="rounded bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] line-through decoration-[var(--fc-study-error)] decoration-2 px-1 mx-0.5 font-semibold"
                  >
                    {tok.value}
                  </del>
                );
              }
              if (tok.type === 'insert') {
                return (
                  <ins
                    key={`tl-ins-${idx}`}
                    className="rounded bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] font-bold px-1 mx-0.5 no-underline"
                  >
                    {tok.value}
                  </ins>
                );
              }
              return <React.Fragment key={`tl-eq-${idx}`}>{tok.value}</React.Fragment>;
            })}
          </div>
        </div>
        {/* Line 1: Original answer with struck-through errors */}
        <div className="rounded-xl bg-fc-error-bg/70 border border-fc-error/80 px-4 py-3 space-y-1">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-fc-error">
            {originalLabel}
          </div>
          <div className="text-[16.5px] sm:text-[17.5px] leading-[1.65] text-fc-text whitespace-pre-wrap break-words">
            {diffTokens.map((tok, idx) => {
              if (tok.type === 'insert') return null;
              if (tok.type === 'delete') {
                return (
                  <span
                    key={`del-${idx}`}
                    className="bg-fc-error-bg text-fc-error line-through decoration-fc-error/85 decoration-2 px-1 rounded font-semibold"
                  >
                    {tok.value}
                  </span>
                );
              }
              return <React.Fragment key={`eq1-${idx}`}>{tok.value}</React.Fragment>;
            })}
          </div>
        </div>

        {/* Line 2: Corrected sentence with Fluency Coach mint highlights */}
        <div className="rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/30 px-4 py-3 space-y-1">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-study-success)]">
            {correctedLabel}
          </div>
          <div className="text-[16.5px] sm:text-[17.5px] leading-[1.65] text-[#0B5E45] font-medium whitespace-pre-wrap break-words">
            {diffTokens.map((tok, idx) => {
              if (tok.type === 'delete') return null;
              if (tok.type === 'insert') {
                return (
                  <span
                    key={`ins-${idx}`}
                    className="bg-[#D5F5E9] text-[#08543D] font-bold px-1 rounded ring-1 ring-[var(--fc-study-success)]/25"
                  >
                    {tok.value}
                  </span>
                );
              }
              return <React.Fragment key={`eq2-${idx}`}>{tok.value}</React.Fragment>;
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl bg-white border border-[var(--fc-ui-divider)] px-4 py-3 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
        <span>Đối chiếu tự động từng từ (Word-level Diff)</span>
        <span className="flex items-center gap-2 font-semibold normal-case">
          <span className="inline-flex items-center gap-1 text-fc-error">
            <span className="w-2 h-2 rounded-full bg-fc-error" />
            Chữ sai/thừa
          </span>
          <span className="inline-flex items-center gap-1 text-[var(--fc-study-success)]">
            <span className="w-2 h-2 rounded-full bg-[var(--fc-study-success)]" />
            Thầy/cô sửa chuẩn
          </span>
        </span>
      </div>
      <div className="text-[16px] leading-[1.7] text-[var(--fc-study-text)] whitespace-pre-wrap break-words">
        {diffTokens.map((tok, idx) => {
          if (tok.type === 'delete') {
            return (
              <span
                key={`d-${idx}`}
                className="bg-fc-error-bg text-fc-error line-through decoration-fc-error/80 decoration-2 px-1 rounded mx-0.5 font-semibold"
              >
                {tok.value}
              </span>
            );
          }
          if (tok.type === 'insert') {
            return (
              <span
                key={`i-${idx}`}
                className="bg-[#E5F8F0] text-[var(--fc-study-success)] font-bold px-1 rounded mx-0.5 ring-1 ring-[var(--fc-study-success)]/25"
              >
                {tok.value}
              </span>
            );
          }
          return <React.Fragment key={`e-${idx}`}>{tok.value}</React.Fragment>;
        })}
      </div>
    </div>
  );
};
