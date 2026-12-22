/** Safe, bounded inline links for teacher-authored worksheet text. */
export type WorksheetLinkPart = { kind: 'text'; text: string } | { kind: 'link'; text: string; href: string };

function safeHref(value: string): string | null {
  if (!/^https?:\/\//i.test(value) || value.length > 2048 || /[\s\\\x00-\x1f\x7f]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.hostname && !url.username && !url.password && ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

function trimBareUrl(value: string): string {
  let end = value.replace(/[.,;:!?]+$/, '');
  // Preserve balanced parentheses in real URLs, but not punctuation around one.
  while (/[)\]\}]$/.test(end)) {
    const close = end.at(-1)!;
    const open = close === ')' ? '(' : close === ']' ? '[' : '{';
    if (end.split(close).length <= end.split(open).length) break;
    end = end.slice(0, -1);
  }
  return end;
}

export function splitWorksheetLinks(source: string): WorksheetLinkPart[] {
  const parts: WorksheetLinkPart[] = [];
  // Consume Markdown images and unsupported Markdown links whole, never turn their
  // destination into a second bare link. React escapes all returned text.
  const pattern = /(!?)\[([^\]\n]{1,500})\]\(([^\s)\n]{1,2048})\)|https?:\/\/[^\s<>"'`]+/gi;
  let last = 0;
  const text = (value: string) => { if (value) parts.push({ kind: 'text', text: value }); };
  for (const match of source.matchAll(pattern)) {
    const raw = match[0];
    const index = match.index;
    text(source.slice(last, index));
    if (match[2] !== undefined) {
      const href = match[1] ? null : safeHref(match[3]);
      if (href) parts.push({ kind: 'link', text: match[2], href });
      else text(raw);
    } else {
      const url = trimBareUrl(raw);
      const href = safeHref(url);
      if (href) { parts.push({ kind: 'link', text: url, href }); text(raw.slice(url.length)); }
      else text(raw);
    }
    last = index + raw.length;
  }
  text(source.slice(last));
  return parts;
}
