/** Small, bounded worksheet Markdown subset; no HTML parser or resource fetch. */
const MAX_SOURCE_CHARS = 700_000;
const MAX_IMAGE_CHARS = 700_000;
const MAX_IMAGES = 5;

export type VideoMarkdownBlock =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'image'; alt: string; src: string | null }
  | { kind: 'table'; columns: string[]; rows: string[][] }
  | { kind: 'list'; ordered: boolean; items: { number?: number; text: string }[] }
  | { kind: 'rule' };

export function parseEmbeddedWorksheetImage(input: string): string | null {
  if (input.length > MAX_IMAGE_CHARS) return null;
  const match = /^data:image\/(webp|png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(input);
  if (!match || match[2].length < 16 || match[2].length % 4 !== 0) return null;
  const signature = atob(match[2].slice(0, 16));
  const valid = match[1] === 'webp'
    ? signature.startsWith('RIFF') && signature.slice(8) === 'WEBP'
    : match[1] === 'png'
      ? signature.startsWith('\x89PNG\r\n\x1a\n')
      : signature.startsWith('\xff\xd8\xff');
  return valid ? input : null;
}

export function safeWorksheetLink(input: string): string | null {
  if (!/^https:\/\//i.test(input) || input.length > 2048 || /[\n\r\t ]/.test(input)) return null;
  try {
    const url = new URL(input);
    return url.hostname && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function cells(line: string) {
  const value = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  return value.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
}

function listItem(line: string) {
  const ordered = /^(\d{1,6})[.)]\s+(.+)$/.exec(line);
  if (ordered) return { ordered: true, number: Number(ordered[1]), text: ordered[2] };
  const unordered = /^[-+*]\s+(.+)$/.exec(line);
  return unordered ? { ordered: false, number: undefined, text: unordered[1] } : null;
}

export function parseVideoWorksheetMarkdown(source: string): VideoMarkdownBlock[] {
  if (source.length > MAX_SOURCE_CHARS) return [];
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: VideoMarkdownBlock[] = [];
  let paragraph: string[] = [];
  let imageCount = 0;
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join('\n') });
    paragraph = [];
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) {
      flush();
      continue;
    }
    // Match block images by delimiters so a large data URL never enters inline parsing.
    if (line.startsWith('![')) {
      const cut = line.indexOf('](');
      if (cut >= 2 && line.endsWith(')')) {
        flush();
        const alt = line.slice(2, cut).slice(0, 240) || 'Ảnh minh họa';
        const src = imageCount < MAX_IMAGES ? parseEmbeddedWorksheetImage(line.slice(cut + 2, -1)) : null;
        imageCount += 1;
        blocks.push({ kind: 'image', alt, src });
        continue;
      }
    }
    const heading = /^(#{1,6})[ \t]+(.+)$/.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2] });
      continue;
    }
    if (/^(?:-{3,}|\*{3,})$/.test(line)) {
      flush();
      blocks.push({ kind: 'rule' });
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && lines[i + 1].includes('|')) {
      const columns = cells(line);
      const separator = cells(lines[i + 1]);
      if (columns.length > 1 && columns.length === separator.length &&
          separator.every((token) => /^:?-{3,}:?$/.test(token))) {
        flush();
        const rows: string[][] = [];
        i += 1;
        while (i + 1 < lines.length && lines[i + 1].includes('|')) {
          const row = cells(lines[i + 1]);
          if (row.length !== columns.length) break;
          rows.push(row);
          i += 1;
        }
        blocks.push({ kind: 'table', columns, rows });
        continue;
      }
    }
    const item = listItem(line);
    if (item) {
      flush();
      const items: { number?: number; text: string }[] = [{ number: item.number, text: item.text }];
      while (i + 1 < lines.length) {
        const next = listItem(lines[i + 1].trim());
        if (!next || next.ordered !== item.ordered) break;
        items.push({ number: next.number, text: next.text });
        i += 1;
      }
      blocks.push({ kind: 'list', ordered: item.ordered, items });
      continue;
    }
    paragraph.push(line);
  }
  flush();
  return blocks;
}
