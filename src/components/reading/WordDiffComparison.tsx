import React, { useMemo } from 'react';
import { computeWordLevelDiff } from '../../utils/writingDiffEngine';

interface WordDiffComparisonProps {
  originalText: string;
  correctedText: string;
  variant?: 'inline' | 'student-two-line';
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

  if (variant === 'student-two-line') {
    return (
      <div className="space-y-2.5">
        {/* Line 1: Original answer with struck-through errors */}
        <div className="rounded-xl bg-rose-50/70 border border-rose-200/80 px-4 py-3 space-y-1">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700">
            {originalLabel}
          </div>
          <div className="text-[16.5px] sm:text-[17.5px] leading-[1.65] text-slate-800 whitespace-pre-wrap break-words">
            {diffTokens.map((tok, idx) => {
              if (tok.type === 'insert') return null;
              if (tok.type === 'delete') {
                return (
                  <span
                    key={`del-${idx}`}
                    className="bg-rose-100 text-rose-700 line-through decoration-rose-500/85 decoration-2 px-1 rounded font-semibold"
                  >
                    {tok.value}
                  </span>
                );
              }
              return <React.Fragment key={`eq1-${idx}`}>{tok.value}</React.Fragment>;
            })}
          </div>
        </div>

        {/* Line 2: Corrected sentence with Lucian mint highlights */}
        <div className="rounded-xl bg-[#F4FBF8] border border-[#119C72]/30 px-4 py-3 space-y-1">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0E7F5D]">
            {correctedLabel}
          </div>
          <div className="text-[16.5px] sm:text-[17.5px] leading-[1.65] text-[#0B5E45] font-medium whitespace-pre-wrap break-words">
            {diffTokens.map((tok, idx) => {
              if (tok.type === 'delete') return null;
              if (tok.type === 'insert') {
                return (
                  <span
                    key={`ins-${idx}`}
                    className="bg-[#D5F5E9] text-[#08543D] font-bold px-1 rounded ring-1 ring-[#119C72]/25"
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
    <div className="rounded-xl bg-white border border-[var(--ux-line)] px-4 py-3 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-wider text-[var(--ux-ink-2)]">
        <span>Đối chiếu tự động từng từ (Word-level Diff)</span>
        <span className="flex items-center gap-2 font-semibold normal-case">
          <span className="inline-flex items-center gap-1 text-rose-700">
            <span className="w-2 h-2 rounded-full bg-rose-500" />
            Chữ sai/thừa
          </span>
          <span className="inline-flex items-center gap-1 text-[#0E7F5D]">
            <span className="w-2 h-2 rounded-full bg-[var(--ux-mint)]" />
            Thầy/cô sửa chuẩn
          </span>
        </span>
      </div>
      <div className="text-[16px] leading-[1.7] text-[#16151B] whitespace-pre-wrap break-words">
        {diffTokens.map((tok, idx) => {
          if (tok.type === 'delete') {
            return (
              <span
                key={`d-${idx}`}
                className="bg-rose-50 text-rose-700 line-through decoration-rose-500/80 decoration-2 px-1 rounded mx-0.5 font-semibold"
              >
                {tok.value}
              </span>
            );
          }
          if (tok.type === 'insert') {
            return (
              <span
                key={`i-${idx}`}
                className="bg-[#E5F8F0] text-[#0E7F5D] font-bold px-1 rounded mx-0.5 ring-1 ring-[#119C72]/25"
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
