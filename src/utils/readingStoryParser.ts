import type { ReadingSectionRecord } from '../types/reading';

export interface StoryFootnoteItem {
  marker?: string;
  text: string;
}

export type StoryBlock =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'image'; alt: string; url: string }
  | { kind: 'footnote_group'; items: StoryFootnoteItem[] }
  | { kind: 'paragraph'; text: string };

export type StoryInlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; text: string }
  | { kind: 'em'; text: string }
  | { kind: 'sup'; text: string }
  | { kind: 'sub'; text: string }
  | { kind: 'br' };

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  mdash: '—',
  ndash: '–',
  hellip: '…',
};

export function decodeBasicHtmlEntities(raw: string): string {
  return String(raw ?? '').replace(
    /&([a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);/g,
    (full, entity: string) => {
      const lower = entity.toLowerCase();
      if (lower in NAMED_HTML_ENTITIES) {
        return NAMED_HTML_ENTITIES[lower];
      }
      if (lower.startsWith('#x')) {
        const code = Number.parseInt(lower.slice(2), 16);
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
      }
      if (lower.startsWith('#')) {
        const code = Number.parseInt(lower.slice(1), 10);
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
      }
      return full;
    }
  );
}

function stripAllHtmlTags(raw: string): string {
  return decodeBasicHtmlEntities(String(raw ?? '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function isCharacterOrIntroSection(
  section: Pick<ReadingSectionRecord, 'category' | 'title'>
): boolean {
  if (section.category === 'pre_reading') return true;
  const title = String(section.title ?? '').trim();
  return /nhân vật|character|people in the story|cast|giới thiệu|book brief|about the|meet the/i.test(
    title
  );
}

function isPageFootnoteLine(trimmedLine: string): boolean {
  if (!trimmedLine) return false;
  if (/docvortex-page-footnote|data-block-type\s*=\s*["']page_footnote["']/i.test(trimmedLine)) {
    return true;
  }
  return /^<small\b[^>]*>[\s\S]*<\/small>$/i.test(trimmedLine);
}

function parsePageFootnoteLine(trimmedLine: string): StoryFootnoteItem | null {
  const plain = stripAllHtmlTags(trimmedLine);
  if (!plain) return null;
  const numMatch = plain.match(/^(\d{1,2})[.)]?\s+(.+)$/);
  if (numMatch) {
    return {
      marker: numMatch[1],
      text: numMatch[2].trim(),
    };
  }
  return { text: plain };
}

function parseStandaloneImageLine(
  trimmedLine: string
): { alt: string; url: string } | null {
  const mdMatch = trimmedLine.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
  if (mdMatch) {
    const url = mdMatch[2].trim().replace(/^<|>$/g, '');
    if (url) {
      return {
        alt: decodeBasicHtmlEntities(mdMatch[1].trim()) || 'Minh họa chương truyện',
        url,
      };
    }
  }

  if (/^(?:<figure\b[^>]*>\s*)?<img\b[^>]*>(?:\s*<\/figure>)?$/i.test(trimmedLine)) {
    const srcMatch = trimmedLine.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (srcMatch?.[1]) {
      const altMatch = trimmedLine.match(/\balt\s*=\s*["']([^"']*)["']/i);
      return {
        alt: decodeBasicHtmlEntities(altMatch?.[1]?.trim() ?? '') || 'Minh họa chương truyện',
        url: srcMatch[1].trim(),
      };
    }
  }

  return null;
}

export function parseReadingStoryBlocks(markdown: string): StoryBlock[] {
  const lines = String(markdown ?? '').replace(/\r\n/g, '\n').split('\n');
  const blocks: StoryBlock[] = [];
  let paraLines: string[] = [];

  const flushParagraph = () => {
    const joined = paraLines.join(' ').replace(/\s+/g, ' ').trim();
    if (joined) {
      blocks.push({ kind: 'paragraph', text: joined });
    }
    paraLines = [];
  };

  const appendFootnote = (item: StoryFootnoteItem) => {
    const prev = blocks[blocks.length - 1];
    if (prev && prev.kind === 'footnote_group') {
      prev.items.push(item);
    } else {
      blocks.push({ kind: 'footnote_group', items: [item] });
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      continue;
    }

    const img = parseStandaloneImageLine(line);
    if (img) {
      flushParagraph();
      blocks.push({ kind: 'image', alt: img.alt, url: img.url });
      continue;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      const headingText = stripAllHtmlTags(headingMatch[2].replace(/\*\*/g, ''));
      if (headingText) {
        blocks.push({
          kind: 'heading',
          level: headingMatch[1].length,
          text: headingText,
        });
      }
      continue;
    }

    if (isPageFootnoteLine(line)) {
      flushParagraph();
      const note = parsePageFootnoteLine(line);
      if (note) {
        appendFootnote(note);
      }
      continue;
    }

    paraLines.push(line);
  }

  flushParagraph();
  return blocks;
}

const INLINE_TOKEN_RE =
  /(<br\s*\/?>|<sup\b[^>]*>[\s\S]*?<\/sup>|<sub\b[^>]*>[\s\S]*?<\/sub>|<(?:strong|b)\b[^>]*>[\s\S]*?<\/(?:strong|b)>|<(?:em|i)\b[^>]*>[\s\S]*?<\/(?:em|i)>|\*\*[^*]+\*\*|\*[^*]+\*)/gi;

export function parseStoryInlineTokens(rawText: string): StoryInlineToken[] {
  const input = String(rawText ?? '');
  if (!input) return [];

  const tokens: StoryInlineToken[] = [];
  let lastIdx = 0;

  const pushPlain = (segment: string) => {
    if (!segment) return;
    const cleaned = decodeBasicHtmlEntities(segment.replace(/<[^>]+>/g, ''));
    if (cleaned) {
      tokens.push({ kind: 'text', text: cleaned });
    }
  };

  INLINE_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = INLINE_TOKEN_RE.exec(input)) !== null) {
    if (match.index > lastIdx) {
      pushPlain(input.slice(lastIdx, match.index));
    }

    const tok = match[0];
    if (/^<br\s*\/?>$/i.test(tok)) {
      tokens.push({ kind: 'br' });
    } else if (/^<sup\b/i.test(tok)) {
      const inner = stripAllHtmlTags(tok.replace(/^<sup\b[^>]*>|<\/sup>$/gi, ''));
      if (inner) tokens.push({ kind: 'sup', text: inner });
    } else if (/^<sub\b/i.test(tok)) {
      const inner = stripAllHtmlTags(tok.replace(/^<sub\b[^>]*>|<\/sub>$/gi, ''));
      if (inner) tokens.push({ kind: 'sub', text: inner });
    } else if (/^<(?:strong|b)\b/i.test(tok)) {
      const inner = stripAllHtmlTags(
        tok.replace(/^<(?:strong|b)\b[^>]*>|<\/(?:strong|b)>$/gi, '')
      );
      if (inner) tokens.push({ kind: 'strong', text: inner });
    } else if (/^<(?:em|i)\b/i.test(tok)) {
      const inner = stripAllHtmlTags(
        tok.replace(/^<(?:em|i)\b[^>]*>|<\/(?:em|i)>$/gi, '')
      );
      if (inner) tokens.push({ kind: 'em', text: inner });
    } else if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      const inner = decodeBasicHtmlEntities(tok.slice(2, -2).replace(/<[^>]+>/g, ''));
      if (inner) tokens.push({ kind: 'strong', text: inner });
    } else if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      const inner = decodeBasicHtmlEntities(tok.slice(1, -1).replace(/<[^>]+>/g, ''));
      if (inner) tokens.push({ kind: 'em', text: inner });
    } else {
      pushPlain(tok);
    }

    lastIdx = match.index + tok.length;
  }

  if (lastIdx < input.length) {
    pushPlain(input.slice(lastIdx));
  }

  return tokens;
}
