import { videoPrompt } from '../../../utils/videoTrueFalse';
import { Fragment, memo, useMemo, useState, type ReactNode } from 'react';
import { parseVideoWorksheetMarkdown, safeWorksheetLink } from '../../../utils/videoWorksheetMarkdown';
import {
  isWorksheetImageAnswerMarker, splitWorksheetBlanks, stripWorksheetAnswerMarker, worksheetAnchor,
  type InlineAnswerLayout, type InlineAnswerSlot,
} from '../../../utils/videoWorksheetInlineAnswers';

function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const token = /\*\*([^*\n]+)\*\*|(?<!\*)\*([^*\n]+)\*|\x60([^\x60\n]+)\x60|\[([^\]\n]{1,500})\]\(([^\s)\n]{1,2048})\)/g;
  let last = 0;
  for (const match of text.matchAll(token)) {
    const index = match.index;
    if (index > last) parts.push(text.slice(last, index));
    if (match[1]) parts.push(<strong key={index}>{match[1]}</strong>);
    else if (match[2]) parts.push(<em key={index}>{match[2]}</em>);
    else if (match[3]) parts.push(<code key={index}>{match[3]}</code>);
    else {
      const url = safeWorksheetLink(match[5]);
      parts.push(url ? <a className="underline underline-offset-2" href={url} target="_blank" rel="noopener noreferrer" key={index}>{match[4]}</a>
        : match[4]);
    }
    last = index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

const InlineText = memo(function InlineText({ text }: { text: string }) {
  return <>{inline(text)}</>;
});

function Figure({ src, alt }: { src: string | null; alt: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  return src && failedSrc !== src ? (
    <figure className="mx-auto max-w-2xl">
      <img src={src} alt={alt} loading="lazy" decoding="async"
        className="mx-auto max-h-[26rem] max-w-full rounded-xl border border-[var(--fc-ui-divider)] object-contain"
        onError={() => setFailedSrc(src)} />
    </figure>
  ) : (
    <p className="rounded-lg border border-[var(--fc-ui-divider)] p-2 text-sm text-[var(--fc-ui-muted)]">
      Không hiển thị được ảnh: {alt}.
    </p>
  );
}

interface VideoWorksheetMarkdownProps {
  source: string;
  answers?: InlineAnswerLayout | null;
  hiddenAnswerIndexes?: readonly number[];
  renderAnswer?: (slot: InlineAnswerSlot) => ReactNode;
}

export function VideoWorksheetMarkdown({ source, answers, hiddenAnswerIndexes, renderAnswer }: VideoWorksheetMarkdownProps) {
  const blocks = useMemo(() => parseVideoWorksheetMarkdown(source), [source]);
  if (blocks.length === 0) return (
    <p className="text-sm text-[var(--fc-ui-muted)]">
      {source.trim() ? 'Phiếu này vượt kích thước hiển thị.' : 'Chưa có phiếu bài tập.'}
    </p>
  );
  const hidden = new Set(hiddenAnswerIndexes);
  const at = (anchor: string) => renderAnswer ? answers?.slots.get(anchor) : undefined;
  const omitIndependentPrompt = (anchor: string) => {
    const slots = at(anchor);
    return slots?.length === 1 && slots[0].placement === 'after' && hidden.has(slots[0].index);
  };
  const after = (anchor: string) => {
    const slots = at(anchor);
    if (!slots || slots[0]?.placement !== 'after') return null;
    return slots.filter(slot => !hidden.has(slot.index)).map(slot => <Fragment key={slot.index}>{renderAnswer?.(slot)}</Fragment>);
  };
  const textAt = (text: string, anchor: string) => {
    const slots = at(anchor);
    const shown = slots && answers?.removeMarkers ? videoPrompt(stripWorksheetAnswerMarker(text)).statement : text;
    if (!slots || slots[0]?.placement !== 'blank') return <InlineText text={shown} />;
    const fragments = splitWorksheetBlanks(shown);
    return fragments.map((part, i) => (
      <Fragment key={i}>
        <InlineText text={part} />
        {slots[i] && !hidden.has(slots[i].index) && renderAnswer?.(slots[i])}
      </Fragment>
    ));
  };

  return (
    <div data-testid="video-worksheet-markdown" className="space-y-3 leading-relaxed [overflow-wrap:anywhere]">
      {blocks.map((block, i) => {
        switch (block.kind) {
          case 'heading': {
            const anchor = worksheetAnchor.heading(i);
            const heading = block.level === 1
              ? <h2 key={i} className="fc-heading text-xl">{textAt(block.text, anchor)}</h2>
              : <h3 key={i} className="pt-2 text-base font-bold text-[var(--fc-ui-text)]">{textAt(block.text, anchor)}</h3>;
            return at(anchor) ? <div key={i}>{heading}{after(anchor)}</div> : heading;
          }
          case 'paragraph': {
            const lines = block.text.split('\n');
            const startsWithImageDirective = answers?.removeMarkers && i > 0 && blocks[i - 1]?.kind === 'image' &&
              Boolean(at(worksheetAnchor.image(i - 1))) && isWorksheetImageAnswerMarker(lines[0]);
            if (startsWithImageDirective && lines.length === 1) return null;
            if (!lines.some((_line, j) => at(worksheetAnchor.line(i, j)))) {
              return <p key={i} className="whitespace-pre-wrap"><InlineText text={startsWithImageDirective ? lines.slice(1).join('\n') : block.text} /></p>;
            }
            return (
              <div key={i}>
                {lines.map((line, j) => {
                  if (startsWithImageDirective && j === 0) return null;
                  const anchor = worksheetAnchor.line(i, j);
                  if (omitIndependentPrompt(anchor)) return null;
                  return <div key={j}><p className="whitespace-pre-wrap">{textAt(line, anchor)}</p>{after(anchor)}</div>;
                })}
              </div>
            );
          }
          case 'image': {
            const anchor = worksheetAnchor.image(i);
            return at(anchor)
              ? <div key={i}><Figure src={block.src} alt={block.alt} />{after(anchor)}</div>
              : <Figure key={i} src={block.src} alt={block.alt} />;
          }
          case 'rule':
            return <hr key={i} className="border-[var(--fc-ui-divider)]" />;
          case 'list': {
            const Tag = block.ordered ? 'ol' : 'ul';
            return (
              <Tag key={i} start={block.ordered ? block.items[0]?.number : undefined}
                className={(block.ordered ? 'list-decimal' : 'list-disc') + ' space-y-1 ps-6'}>
                {block.items.map((item, j) => {
                  const anchor = worksheetAnchor.item(i, j);
                  if (omitIndependentPrompt(anchor)) return null;
                  return <li key={j} value={item.number}>{textAt(item.text, anchor)}{after(anchor)}</li>;
                })}
              </Tag>
            );
          }
          case 'table':
            return (
              <div key={i} role="region" aria-label="Bảng trong phiếu bài tập"
                tabIndex={0} className="max-w-full overflow-x-auto rounded-xl border border-[var(--fc-ui-divider)] focus-visible:outline-2">
                <table className="w-full min-w-[26rem] border-collapse text-sm">
                  <thead className="bg-[var(--fc-ui-paper)] text-start">
                    <tr>{block.columns.map((header, j) =>
                      <th className="p-3 text-start font-semibold" key={j} scope="col"><InlineText text={header} /></th>)}</tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, j) => <tr className="border-t border-[var(--fc-ui-divider)]" key={j}>
                      {row.map((cell, k) => {
                        const anchor = worksheetAnchor.cell(i, j, k);
                        return <td className="p-3 align-top" key={k}>
                          {!omitIndependentPrompt(anchor) && <>{textAt(cell, anchor)}{after(anchor)}</>}
                        </td>;
                      })}
                    </tr>)}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </div>
  );
}
