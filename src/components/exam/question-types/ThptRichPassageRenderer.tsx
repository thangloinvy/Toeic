import React from 'react';
import { QuestionFormat } from '../../../types';

interface ThptRichPassageRendererProps {
  text: string;
  format?: QuestionFormat;
  className?: string;
}

/**
 * Renders formatted inline tokens cleanly (without dangerouslySetInnerHTML):
 * - `[I]`, `[II]`, `[III]`, `[IV]` sentence-insertion markers in distinct indigo badges
 * - `(1)`..`(40)` blank markers in bold teal pills
 * - `**bold**` / `<b>bold</b>`, `__underline__` / `<u>underline</u>`, `*italic*`
 */
function renderRichSegments(line: string, highlightBlanks: boolean): React.ReactNode[] {
  const tokenRegex =
    /(\[(?:I|II|III|IV)\]|\(\d{1,2}\)(?:\s*_{2,})?|\*\*[^*]+\*\*|<b>[^<]+<\/b>|__[^_]+__|<u>[^<]+<\/u>|\*[^*]+\*)/gi;

  const parts = line.split(tokenRegex);
  return parts.map((part, idx) => {
    if (!part) return null;

    if (/^\[(?:I|II|III|IV)\]$/i.test(part)) {
      return (
        <span
          key={idx}
          className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded bg-fc-selected text-fc-pressed border border-fc-selected-border text-xs font-extrabold align-baseline"
        >
          {part.toUpperCase()}
        </span>
      );
    }

    if (/^\(\d{1,2}\)(?:\s*_{2,})?$/.test(part)) {
      return (
        <span
          key={idx}
          className={`inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded text-xs font-extrabold ${
            highlightBlanks
              ? 'bg-fc-success-bg text-fc-success-ink border border-fc-success/30'
              : 'bg-fc-workspace text-fc-text border border-fc-control'
          }`}
        >
          {part}
        </span>
      );
    }

    if (/^\*\*[^*]+\*\*$/.test(part) || /^<b>[^<]+<\/b>$/i.test(part)) {
      const inner = part.replace(/^\*\*|\*\*$|^<b>|<\/b>$/gi, '');
      return (
        <strong key={idx} className="font-bold text-fc-text">
          {inner}
        </strong>
      );
    }

    if (/^__[^_]+__$/.test(part) || /^<u>[^<]+<\/u>$/i.test(part)) {
      const inner = part.replace(/^__|__$|^<u>|<\/u>$/gi, '');
      return (
        <span
          key={idx}
          className="underline decoration-2 decoration-fc-primary underline-offset-4 font-semibold text-fc-text"
        >
          {inner}
        </span>
      );
    }

    if (/^\*[^*]+\*$/.test(part)) {
      const inner = part.slice(1, -1);
      return (
        <em key={idx} className="italic">
          {inner}
        </em>
      );
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const ThptRichPassageRenderer: React.FC<ThptRichPassageRendererProps> = ({
  text,
  format,
  className = 'text-[15px] leading-7 text-fc-text',
}) => {
  const isLeaflet = format === 'thpt_leaflet_cloze';
  const paragraphs = text.split(/\r?\n/);

  const content = (
    <div className={`space-y-2.5 ${className}`}>
      {paragraphs.map((line, i) =>
        line.trim() ? (
          <p key={i}>{renderRichSegments(line, isLeaflet)}</p>
        ) : (
          <div key={i} className="h-1" />
        )
      )}
    </div>
  );

  if (isLeaflet) {
    return (
      <div className="rounded-2xl border-2 border-fc-success/30 bg-fc-success-bg/30 p-4 sm:p-5 shadow-2xs space-y-2">
        <div className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-fc-success-bg text-fc-success-ink text-[10px] font-extrabold uppercase tracking-wider">
          Tờ rơi / Thông báo (Đọc điền)
        </div>
        {content}
      </div>
    );
  }

  return content;
};
