import React from 'react';
import { X } from 'lucide-react';

export interface SyntaxTokenTextProps {
  text: string;
  mode?: 'formula' | 'note';
  className?: string;
}

const OPTIONAL_PARENS_SET = new Set([
  'best',
  's',
  'es',
  'ed',
  'n',
  'the',
  'a',
  'an',
  'optional',
  'more',
  'most',
]);

const GRAMMAR_NOTE_PARENS_RE =
  /^\((chủ động|bị động|số ít|số nhiều|nguyên mẫu|v-ing|nếu có|không bắt buộc)\)$/i;

const FORBIDDEN_CLAUSE_RE =
  /(?:^|[\s,;.!?:—–(-])(?:tuyệt đối không|không|cấm|tránh|đừng|lặp|thừa|dư|nhầm|sai|never|don't|do not|avoid)(?=$|[\s,;.!?:—–)"'])/i;

function isForbiddenContext(fullText: string, quoteStartIdx: number): boolean {
  const before = fullText.slice(0, quoteStartIdx);
  const lastClauseSep = Math.max(
    before.lastIndexOf('.'),
    before.lastIndexOf('!'),
    before.lastIndexOf('?'),
    before.lastIndexOf(';'),
    before.lastIndexOf('—'),
    before.lastIndexOf('–')
  );
  const clauseBefore = before.slice(lastClauseSep + 1);
  return FORBIDDEN_CLAUSE_RE.test(clauseBefore);
}

function renderInnerTokens(raw: string, keyPrefix: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let tokenIdx = 0;

  while (cursor < raw.length) {
    const ch = raw[cursor];

    if (ch === '[') {
      const end = raw.indexOf(']', cursor + 1);
      if (end !== -1) {
        const inner = raw.slice(cursor + 1, end).trim();
        parts.push(
          <span
            key={`${keyPrefix}-slot-${tokenIdx++}`}
            className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-lg bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-primary)]/20 font-semibold text-[0.92em] leading-snug align-baseline"
          >
            {inner}
          </span>
        );
        cursor = end + 1;
        continue;
      }
    }

    if (ch === '(') {
      const end = raw.indexOf(')', cursor + 1);
      if (end !== -1) {
        const inner = raw.slice(cursor + 1, end).trim();
        const lower = inner.toLowerCase();
        if (OPTIONAL_PARENS_SET.has(lower) || /^[a-z]{1,6}$/i.test(inner)) {
          parts.push(
            <span
              key={`${keyPrefix}-opt-${tokenIdx++}`}
              className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md bg-fc-pending-bg text-fc-pending border border-dashed border-fc-pending/30 font-medium text-[0.88em] leading-snug align-baseline"
            >
              ({inner})
            </span>
          );
          cursor = end + 1;
          continue;
        }
      }
    }

    let nextSpecial = raw.length;
    const nextBr = raw.indexOf('[', cursor + 1);
    const nextPr = raw.indexOf('(', cursor + 1);
    if (nextBr !== -1) nextSpecial = Math.min(nextSpecial, nextBr);
    if (nextPr !== -1) nextSpecial = Math.min(nextSpecial, nextPr);

    parts.push(
      <React.Fragment key={`${keyPrefix}-txt-${tokenIdx++}`}>
        {raw.slice(cursor, nextSpecial)}
      </React.Fragment>
    );
    cursor = nextSpecial;
  }

  return parts.length === 1 ? parts[0] : <>{parts}</>;
}

/**
 * SyntaxTokenText — Tokenizer một lượt biến đổi `[Slot]`, `(optional)`,
 * toán tử `+`/`→` và cụm trong ngoặc kép `"..."` thành UI chips chuẩn Fluency Coach / Brilliant.
 */
export const SyntaxTokenText: React.FC<SyntaxTokenTextProps> = ({
  text,
  mode = 'formula',
  className = '',
}) => {
  if (!text) return null;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let k = 0;

  while (cursor < text.length) {
    const ch = text[cursor];

    // 1. Bracket slot: [Ai đó], [V-ing + O], [Danh từ trừu tượng...]
    if (ch === '[') {
      const closeIdx = text.indexOf(']', cursor + 1);
      if (closeIdx !== -1) {
        const slotText = text.slice(cursor + 1, closeIdx).trim();
        nodes.push(
          <span
            key={`slot-${k++}`}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 mx-0.5 rounded-lg bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-primary)]/20 font-semibold text-[0.92em] leading-snug align-baseline"
          >
            {slotText}
          </span>
        );
        cursor = closeIdx + 1;
        continue;
      }
    }

    // 2. Parenthetical marker: (best), (s), (chủ động)
    if (ch === '(') {
      const closeIdx = text.indexOf(')', cursor + 1);
      if (closeIdx !== -1) {
        const inner = text.slice(cursor + 1, closeIdx).trim();
        const lower = inner.toLowerCase();
        const fullParen = `(${inner})`;
        const isOptionalMarker =
          OPTIONAL_PARENS_SET.has(lower) || /^[a-zA-Z]{1,10}(?:-[a-zA-Z]{1,6})?$/.test(inner);

        if (isOptionalMarker) {
          nodes.push(
            <span
              key={`opt-${k++}`}
              className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md bg-fc-pending-bg text-fc-pending border border-dashed border-fc-pending/30 font-medium text-[0.88em] leading-snug align-baseline"
            >
              ({inner})
            </span>
          );
          cursor = closeIdx + 1;
          continue;
        }

        if (mode === 'formula' && (GRAMMAR_NOTE_PARENS_RE.test(fullParen) || inner.length <= 24)) {
          nodes.push(
            <span
              key={`tag-${k++}`}
              className="inline-flex items-center px-2 py-0.5 mx-0.5 rounded-md bg-fc-workspace text-fc-muted font-medium text-[0.84em] leading-snug align-baseline"
            >
              ({inner})
            </span>
          );
          cursor = closeIdx + 1;
          continue;
        }
      }
    }

    // 3. Quoted expressions: "..." or “...”
    if (ch === '"' || ch === '“') {
      const closingChar = ch === '“' ? '”' : '"';
      const closeIdx = text.indexOf(closingChar, cursor + 1);
      if (closeIdx !== -1) {
        const quoted = text.slice(cursor + 1, closeIdx).trim();
        const forbidden = isForbiddenContext(text, cursor);

        if (forbidden) {
          nodes.push(
            <span
              key={`forbid-${k++}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-md bg-fc-error-bg text-fc-error border border-fc-error/30 font-semibold text-[0.92em] leading-snug align-baseline"
            >
              <X
                className="w-3.5 h-3.5 text-fc-error shrink-0 stroke-[2.5]"
                aria-hidden="true"
              />
              <span className="line-through decoration-fc-error/80 decoration-[1.5px]">
                {quoted}
              </span>
            </span>
          );
        } else {
          const hasInnerTokens = quoted.includes('[') || quoted.includes('(');
          nodes.push(
            <span
              key={`pill-${k++}`}
              className="inline-flex flex-wrap items-center gap-0.5 px-2 py-0.5 mx-0.5 rounded-md bg-white text-fc-text shadow-2xs ring-1 ring-fc-divider font-semibold text-[0.92em] leading-snug align-baseline"
            >
              {hasInnerTokens ? renderInnerTokens(quoted, `q-${k}`) : quoted}
            </span>
          );
        }

        cursor = closeIdx + 1;
        continue;
      }
    }

    // 4. Grammar operators `+` or `→` outside brackets in formula mode
    if (mode === 'formula') {
      if (ch === '→') {
        nodes.push(
          <span
            key={`op-${k++}`}
            className="inline-flex items-center justify-center text-fc-muted font-bold mx-1.5 select-none"
            aria-hidden="true"
          >
            →
          </span>
        );
        cursor += 1;
        continue;
      }

      if (
        ch === '+' &&
        (cursor === 0 || /\s/.test(text[cursor - 1])) &&
        (cursor + 1 >= text.length || /\s/.test(text[cursor + 1]))
      ) {
        nodes.push(
          <span
            key={`op-${k++}`}
            className="inline-flex items-center justify-center text-fc-muted font-bold mx-1.5 select-none"
            aria-hidden="true"
          >
            +
          </span>
        );
        cursor += 1;
        continue;
      }
    }

    // 5. Consume plain text until next special token trigger
    let nextPos = cursor + 1;
    while (nextPos < text.length) {
      const nch = text[nextPos];
      if (nch === '[' || nch === '(' || nch === '"' || nch === '“') break;
      if (mode === 'formula') {
        if (nch === '→') break;
        if (
          nch === '+' &&
          /\s/.test(text[nextPos - 1]) &&
          (nextPos + 1 >= text.length || /\s/.test(text[nextPos + 1]))
        ) {
          break;
        }
      }
      nextPos += 1;
    }

    nodes.push(
      <React.Fragment key={`txt-${k++}`}>{text.slice(cursor, nextPos)}</React.Fragment>
    );
    cursor = nextPos;
  }

  return <span className={className}>{nodes}</span>;
};
