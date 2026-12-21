import React from 'react';
import {
  CheckCircle2,
  Equal,
  Languages,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { SyntaxTokenText } from './SyntaxTokenText';

export interface ParsedCoreEquation {
  leftExpression: string;
  rightExpression: string | null;
  vietnameseMeaning: string | null;
  usageTip: string | null;
}

const TIP_PREFIX_RE =
  /(?:^|\s|[.!?]\s*)(?:Lưu ý|Chú ý|Mẹo|Ghi chú)\s*:\s*(.+)$/iu;

const SHORT_ASCII_PAREN_RE = /^[a-zA-Z-]{1,10}$/;

function findTopLevelEqualsIndex(text: string): number {
  let bracketDepth = 0;
  let parenDepth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === '(') parenDepth += 1;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '=' && bracketDepth === 0 && parenDepth === 0) {
      return i;
    }
  }
  return -1;
}

function capitalizeFirst(str: string): string {
  const trimmed = str.trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * parseCoreEquation — Tự động tách chuỗi `core_meaning_vi` (dữ liệu cũ lẫn giáo viên tự gõ)
 * thành 4 thành phần: vế trái, vế phải sau `=`, nghĩa tiếng Việt và mẹo `Lưu ý:`.
 */
export function parseCoreEquation(rawMeaning: string): ParsedCoreEquation {
  const clean = (rawMeaning ?? '').trim();
  if (!clean) {
    return {
      leftExpression: '',
      rightExpression: null,
      vietnameseMeaning: null,
      usageTip: null,
    };
  }

  let mainPart = clean;
  let usageTip: string | null = null;

  const tipMatch = clean.match(TIP_PREFIX_RE);
  if (tipMatch && typeof tipMatch.index === 'number') {
    usageTip = tipMatch[1].trim();
    mainPart = clean.slice(0, tipMatch.index).trim().replace(/[.;:]+$/, '').trim();
  }

  let vietnameseMeaning: string | null = null;
  const trailingParenMatch = mainPart.match(/\(([^()]{4,})\)\s*[.]*$/);
  if (trailingParenMatch && typeof trailingParenMatch.index === 'number') {
    const candidate = trailingParenMatch[1].trim();
    if (!SHORT_ASCII_PAREN_RE.test(candidate)) {
      vietnameseMeaning = capitalizeFirst(candidate);
      mainPart = mainPart.slice(0, trailingParenMatch.index).trim();
    }
  }

  const eqIdx = findTopLevelEqualsIndex(mainPart);
  if (eqIdx !== -1) {
    const leftExpression = mainPart.slice(0, eqIdx).trim();
    const rightExpression = mainPart.slice(eqIdx + 1).trim();
    return {
      leftExpression: leftExpression || mainPart,
      rightExpression: rightExpression || null,
      vietnameseMeaning,
      usageTip,
    };
  }

  return {
    leftExpression: mainPart,
    rightExpression: null,
    vietnameseMeaning,
    usageTip,
  };
}

interface LinguisticEquationCardProps {
  coreMeaningVi: string;
  registerNoteVi?: string;
  compact?: boolean;
  footerSlot?: React.ReactNode;
}

export const LinguisticEquationCard: React.FC<LinguisticEquationCardProps> = ({
  coreMeaningVi,
  registerNoteVi,
  compact = false,
  footerSlot,
}) => {
  const parsed = parseCoreEquation(coreMeaningVi);
  const hasUsageTip = Boolean(parsed.usageTip);
  const hasRegisterNote = Boolean(registerNoteVi?.trim());
  const ruleGridCols =
    hasUsageTip && hasRegisterNote ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1';

  return (
    <div
      className={`relative rounded-3xl bg-white ring-1 ring-[var(--fc-study-control)] shadow-[0_20px_44px_-24px_var(--fc-shadow-strong)] overflow-hidden`}
    >
      {/* Top 3px Fluency Coach gradient highlight bar */}
      <div
        aria-hidden="true"
        className="h-[3px] w-full"
        style={{ background: 'var(--fc-study-primary)' }}
      />

      <div className={compact ? 'p-4 sm:p-5 space-y-4' : 'p-5 sm:p-6 space-y-5'}>
        {/* Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--fc-study-selected)] text-[var(--fc-ui-primary)] text-[11px] sm:text-xs font-extrabold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Phương trình nghĩa cốt lõi</span>
          </span>
          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] text-[11px] font-semibold text-[var(--fc-ui-muted)]">
            Đồng nghĩa học thuật
          </span>
        </div>

        {/* Two-Sided Equation Stage */}
        {parsed.rightExpression ? (
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-stretch gap-3 md:gap-4">
            {/* Left Side: Target Expression */}
            <div
              className={`rounded-2xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-primary)]/20 flex flex-col justify-center gap-2 min-w-0 ${
                compact ? 'p-3.5 sm:p-4' : 'p-4 sm:p-5'
              }`}
            >
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-study-primary)]">
                Cấu trúc cần nắm
              </div>
              <div
                className={`font-extrabold tracking-tight text-[var(--fc-study-text)] leading-snug break-words ${
                  compact ? 'text-[17px] sm:text-[18px]' : 'text-[19px] sm:text-[21px]'
                }`}
              >
                <SyntaxTokenText text={parsed.leftExpression} mode="formula" />
              </div>
            </div>

            {/* Center Equals Badge */}
            <div className="flex items-center justify-center">
              <div
                aria-hidden="true"
                className="w-[42px] h-[42px] rounded-full bg-[var(--fc-study-text)] text-white shadow-md flex items-center justify-center shrink-0 ring-4 ring-white"
              >
                <Equal className="w-5 h-5 stroke-[2.75]" />
              </div>
            </div>

            {/* Right Side: Familiar Equivalent */}
            <div
              className={`rounded-2xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/20 flex flex-col justify-center gap-2 min-w-0 ${
                compact ? 'p-3.5 sm:p-4' : 'p-4 sm:p-5'
              }`}
            >
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-study-success)]">
                Tương đương với
              </div>
              <div
                className={`font-bold tracking-tight text-fc-text leading-snug break-words ${
                  compact ? 'text-[17px] sm:text-[18px]' : 'text-[19px] sm:text-[21px]'
                }`}
              >
                <SyntaxTokenText text={parsed.rightExpression} mode="formula" />
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`rounded-2xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-primary)]/20 space-y-2 ${
              compact ? 'p-3.5 sm:p-4' : 'p-4 sm:p-5'
            }`}
          >
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-study-primary)]">
              Cấu trúc cần nắm
            </div>
            <div
              className={`font-extrabold tracking-tight text-[var(--fc-study-text)] leading-snug break-words ${
                compact ? 'text-[17px] sm:text-[18px]' : 'text-[19px] sm:text-[21px]'
              }`}
            >
              <SyntaxTokenText text={parsed.leftExpression} mode="formula" />
            </div>
          </div>
        )}

        {/* Core Vietnamese Meaning Pill */}
        {parsed.vietnameseMeaning ? (
          <div className="flex justify-center">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--fc-ui-workspace)] border border-[var(--fc-ui-divider)] text-sm sm:text-[15px] text-[var(--fc-ui-muted)] text-center">
              <Languages
                className="w-4 h-4 text-[var(--fc-ui-primary)] shrink-0"
                aria-hidden="true"
              />
              <span>
                Nghĩa cốt lõi:{' '}
                <strong className="text-[var(--fc-study-text)] font-extrabold">
                  {parsed.vietnameseMeaning}
                </strong>
              </span>
            </div>
          </div>
        ) : null}

        {/* Golden Rules 2-Card Grid */}
        {hasUsageTip || hasRegisterNote ? (
          <div className={`grid ${ruleGridCols} gap-3.5`}>
            {hasUsageTip ? (
              <div className="rounded-2xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 p-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--fc-study-success)]">
                  <CheckCircle2
                    className="w-4 h-4 text-[var(--fc-study-success)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>Mẹo dùng chuẩn</span>
                </div>
                <div className="text-sm sm:text-[15px] leading-relaxed text-fc-text">
                  <SyntaxTokenText text={parsed.usageTip ?? ''} mode="note" />
                </div>
              </div>
            ) : null}

            {hasRegisterNote ? (
              <div className="rounded-2xl bg-[#FFF8F6] border border-fc-error/80 p-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-fc-error">
                  <ShieldAlert
                    className="w-4 h-4 text-[var(--fc-ui-error)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>Quy tắc chống lặp nghĩa &amp; dư động từ</span>
                </div>
                <div className="text-sm sm:text-[15px] leading-relaxed text-fc-text">
                  <SyntaxTokenText text={registerNoteVi ?? ''} mode="note" />
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {footerSlot}
      </div>
    </div>
  );
};
