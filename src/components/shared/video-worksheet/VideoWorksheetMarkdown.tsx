import { useMemo, useState, type ReactNode } from 'react';
import { parseVideoWorksheetMarkdown, safeWorksheetLink } from '../../../utils/videoWorksheetMarkdown';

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

function Figure({ src, alt }: { src: string | null; alt: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  return src && failedSrc !== src ? (
    <figure className="mx-auto max-w-2xl">
      <img src={src} alt={alt} loading="lazy" decoding="async"
        className="mx-auto max-h-[26rem] max-w-full rounded-xl border border-[var(--atelier-rule)] object-contain"
        onError={() => setFailedSrc(src)} />
    </figure>
  ) : (
    <p className="rounded-lg border border-[var(--atelier-rule)] p-2 text-sm text-[var(--atelier-muted)]">
      Không hiển thị được ảnh: {alt}.
    </p>
  );
}

export function VideoWorksheetMarkdown({ source }: { source: string }) {
  const blocks = useMemo(() => parseVideoWorksheetMarkdown(source), [source]);
  if (blocks.length === 0) return (
    <p className="text-sm text-[var(--atelier-muted)]">
      {source.trim() ? 'Phiếu này vượt kích thước hiển thị.' : 'Chưa có phiếu bài tập.'}
    </p>
  );
  return (
    <div data-testid="video-worksheet-markdown" className="space-y-3 leading-relaxed [overflow-wrap:anywhere]">
      {blocks.map((block, i) => {
        switch (block.kind) {
          case 'heading': {
            if (block.level === 1) return <h2 key={i} className="atelier-heading text-xl">{inline(block.text)}</h2>;
            return <h3 key={i} className="pt-2 text-base font-bold text-[var(--atelier-ink)]">{inline(block.text)}</h3>;
          }
          case 'paragraph':
            return <p key={i} className="whitespace-pre-wrap">{inline(block.text)}</p>;
          case 'image':
            return <Figure key={i} src={block.src} alt={block.alt} />;
          case 'rule':
            return <hr key={i} className="border-[var(--atelier-rule)]" />;
          case 'list': {
            const Tag = block.ordered ? 'ol' : 'ul';
            return (
              <Tag key={i} start={block.ordered ? block.items[0]?.number : undefined}
                className={`${block.ordered ? 'list-decimal' : 'list-disc'} space-y-1 ps-6`}>
                {block.items.map((item, j) => <li key={j} value={item.number}>{inline(item.text)}</li>)}
              </Tag>
            );
          }
          case 'table':
            return (
              <div key={i} role="region" aria-label="Bảng trong phiếu bài tập"
                tabIndex={0} className="max-w-full overflow-x-auto rounded-xl border border-[var(--atelier-rule)] focus-visible:outline-2">
                <table className="w-full min-w-[26rem] border-collapse text-sm">
                  <thead className="bg-[var(--atelier-paper)] text-start">
                    <tr>{block.columns.map((header, j) =>
                      <th className="p-3 text-start font-semibold" key={j} scope="col">{inline(header)}</th>)}</tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, j) => <tr className="border-t border-[var(--atelier-rule)]" key={j}>
                      {row.map((cell, k) => <td className="p-3 align-top" key={k}>{inline(cell)}</td>)}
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
