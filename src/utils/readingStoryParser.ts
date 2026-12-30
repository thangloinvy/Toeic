import type { ReadingSectionRecord } from '../types/reading';
import { normalizeReadingImageUrl } from './readingSectionImageEditor';

export interface StoryFootnoteItem {
  marker?: string;
  text: string;
}

export type StoryBlock =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'image'; alt: string; url: string }
  | { kind: 'footnote_group'; items: StoryFootnoteItem[] }
  | { kind: 'callout'; label: string; text: string }
  | { kind: 'table'; headers: string[]; rows: string[][] }
  | { kind: 'paragraph'; text: string };

export type StoryInlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; text: string }
  | { kind: 'em'; text: string }
  | { kind: 'u'; text: string }
  | { kind: 'sup'; text: string }
  | { kind: 'sub'; text: string }
  | { kind: 'br' };

export type StoryGlossarySegment =
  | StoryInlineToken
  | {
      kind: 'glossary_term';
      displayWord: string;
      marker: string;
      headword: string;
      gloss: string;
      rawFootnoteText: string;
      styleVariant?: 'strong' | 'em' | 'u';
    };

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

const EXERCISE_OR_ACTIVITY_TITLE_RE =
  /\b(?:before\s+(?:you\s+)?read(?:ing)?|think\s+ahead|beyond\s+the\s+story|while[\s-]+reading|after[\s-]+reading|activities|exercises?|chapter\s*\d*\s*check|word\s+square|listening|reading\s+pictures|quiz|test(?:\s+yourself)?|questions?|projects?|glossary)\b/i;

const GENUINE_CHARACTER_OR_INTRO_RE =
  /^(?:people\s+in\s+the\s+story|who'?s\s+who|(?:the\s+)?(?:main\s+)?characters|character\s+list|cast|nhân\s+vật|giới\s+thiệu(?:\s+nhân\s+vật)?|book\s*brief|introduction|about\s+the\s+story|meet\s+the\s+characters|map|timeline)\b/i;

export function isCharacterOrIntroSection(
  section: Pick<ReadingSectionRecord, 'category' | 'title'>
): boolean {
  const title = String(section.title ?? '').trim();
  if (!title) return false;
  if (EXERCISE_OR_ACTIVITY_TITLE_RE.test(title)) {
    return false;
  }
  return (
    GENUINE_CHARACTER_OR_INTRO_RE.test(title) ||
    /(?:\bbook\s*brief|\bpeople\s+in\s+the\s+story)\s*$/i.test(title)
  );
}

/**
 * Làm sạch chuỗi LaTeX/OCR lỗi từ MinerU (VD: `$\begin{array}{l}\textsf{M.G.G...}\end{array}$`),
 * giữ lại nội dung chữ đọc được và chèn dấu cách ngắt dòng nếu chuỗi quá dài gây tràn khung.
 */
export function sanitizeMinerUOcrLatex(raw: string): string {
  let text = String(raw ?? '');
  if (!text) return '';

  // Remove math environments & unwrap LaTeX formatting commands repeatedly (nested braces)
  text = text
    .replace(/\\begin\{array\}\{[^}]*\}/gi, ' ')
    .replace(/\\end\{array\}/gi, ' ')
    .replace(/\\\\/g, ' ');

  for (let pass = 0; pass < 3; pass += 1) {
    const prev = text;
    text = text.replace(
      /\\(?:textsf|textbf|textit|textrm|texttt|text|mathrm|mathbf|mathit)\{([^{}]*)\}/gi,
      '$1'
    );
    if (text === prev) break;
  }

  // Strip wrapper $ around non-equation OCR blocks
  text = text.replace(/\$\s*([^$\n]{1,400})\s*\$/g, '$1');

  // Insert soft spaces into long unbroken dot/letter OCR chains (>= 18 chars without whitespace)
  text = text.replace(/([A-Za-z0-9]\.){10,}/g, (run) =>
    run.replace(/\./g, ' ')
  );

  // Giữ nguyên ký tự xuống dòng (\n) để giáo viên tách dòng trực tiếp trong Markdown
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\\\n/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

function parseTableCellsRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed
    .split('|')
    .map((cell) => sanitizeMinerUOcrLatex(decodeBasicHtmlEntities(cell.trim())));
}

function isMarkdownSeparatorRow(cells: string[]): boolean {
  return (
    cells.length >= 1 &&
    cells.some((c) => /^:?-{2,}:?$/.test(c.trim())) &&
    cells.every((c) => c === '' || /^:?-{2,}:?$/.test(c.trim()))
  );
}

function tryParseFlattenedPipeTable(
  line: string
): { headers: string[]; rows: string[][] } | null {
  if (!line.includes('||')) return null;

  const chunks = line
    .split(/\|\s*\|\s*/)
    .map((chunk) =>
      chunk
        .replace(/^\|+|\|+$/g, '')
        .split('|')
        .map((c) => sanitizeMinerUOcrLatex(decodeBasicHtmlEntities(c.trim())))
        .filter((c) => c.length > 0)
    )
    .filter((row) => row.length > 0);

  if (chunks.length < 2) return null;
  const sepIdx = chunks.findIndex((row) => isMarkdownSeparatorRow(row));
  if (sepIdx < 1) return null;

  const headers = chunks[0];
  const bodyRows = chunks.slice(1).filter((r) => !isMarkdownSeparatorRow(r));
  if (bodyRows.length === 0) return null;
  return { headers, rows: bodyRows };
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
    const url = normalizeReadingImageUrl(mdMatch[2]);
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
        url: normalizeReadingImageUrl(srcMatch[1]),
      };
    }
  }

  return null;
}

function tryParseCalloutParagraph(joined: string): StoryBlock | null {
  const match = joined.match(
    /^(?:\*\*|<(?:strong|b)\b[^>]*>)?\s*(Think|Story Notes)\b(?:\*\*|<\/(?:strong|b)>)?\s*:?\s+([\s\S]+)$/i
  );
  if (!match) return null;

  const rawLabel = match[1].trim();
  const label = /^story\s+notes$/i.test(rawLabel) ? 'Story Notes' : 'Think';
  let body = match[2].trim();

  body = body
    .replace(/^(?:\*\*|<\/?(?:strong|b)\b[^>]*>)+\s*/i, '')
    .replace(/\*\*/g, '')
    .trim();

  if (!body) return null;
  return { kind: 'callout', label, text: body };
}

export function parseReadingStoryBlocks(markdown: string): StoryBlock[] {
  const lines = String(markdown ?? '').replace(/\r\n/g, '\n').split('\n');
  const blocks: StoryBlock[] = [];
  let paraLines: string[] = [];

  const flushParagraph = () => {
    const cleanedLines = paraLines.map((l, idx) =>
      idx < paraLines.length - 1 ? l.replace(/\\+$/, '').trimEnd() : l
    );
    const joined = sanitizeMinerUOcrLatex(cleanedLines.join('\n'));
    if (joined) {
      const flatTable = tryParseFlattenedPipeTable(joined.replace(/\n+/g, ' '));
      if (flatTable) {
        blocks.push({ kind: 'table', ...flatTable });
        paraLines = [];
        return;
      }
      const callout = tryParseCalloutParagraph(joined);
      if (callout) {
        blocks.push(callout);
      } else {
        blocks.push({ kind: 'paragraph', text: joined });
      }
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

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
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
      const headingRaw = sanitizeMinerUOcrLatex(
        decodeBasicHtmlEntities(headingMatch[2].replace(/\*\*/g, '').trim())
      );
      if (headingRaw && stripAllHtmlTags(headingRaw)) {
        blocks.push({
          kind: 'heading',
          level: headingMatch[1].length,
          text: headingRaw,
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

    // Multi-line Markdown pipe table detection
    if (line.includes('|') && i + 1 < lines.length) {
      const nextTrimmed = lines[i + 1].trim();
      const firstCells = parseTableCellsRow(line);
      const secondCells = parseTableCellsRow(nextTrimmed);
      if (
        firstCells.length >= 2 &&
        nextTrimmed.includes('|') &&
        isMarkdownSeparatorRow(secondCells)
      ) {
        flushParagraph();
        const rows: string[][] = [];
        let j = i + 2;
        while (j < lines.length && lines[j].trim().includes('|')) {
          const rowCells = parseTableCellsRow(lines[j]);
          if (rowCells.some(Boolean)) {
            rows.push(rowCells);
          }
          j += 1;
        }
        blocks.push({ kind: 'table', headers: firstCells, rows });
        i = j - 1;
        continue;
      }
    }

    // Single-line flattened MinerU pipe table (e.g. `| ... || --- || ...`)
    const flatSingle = tryParseFlattenedPipeTable(line);
    if (flatSingle) {
      flushParagraph();
      blocks.push({ kind: 'table', ...flatSingle });
      continue;
    }

    paraLines.push(line);
  }

  flushParagraph();
  return blocks;
}

const INLINE_TOKEN_RE =
  /(<br\s*\/?>|\r?\n|<sup\b[^>]*>[\s\S]*?<\/sup>|<sub\b[^>]*>[\s\S]*?<\/sub>|<u\b[^>]*>[\s\S]*?<\/u>|<(?:strong|b)\b[^>]*>[\s\S]*?<\/(?:strong|b)>|<(?:em|i)\b[^>]*>[\s\S]*?<\/(?:em|i)>|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/gi;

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
    if (/^(?:<br\s*\/?>|\r?\n)$/i.test(tok)) {
      tokens.push({ kind: 'br' });
    } else if (/^<sup\b/i.test(tok)) {
      const inner = stripAllHtmlTags(tok.replace(/^<sup\b[^>]*>|<\/sup>$/gi, ''));
      if (inner) tokens.push({ kind: 'sup', text: inner });
    } else if (/^<sub\b/i.test(tok)) {
      const inner = stripAllHtmlTags(tok.replace(/^<sub\b[^>]*>|<\/sub>$/gi, ''));
      if (inner) tokens.push({ kind: 'sub', text: inner });
    } else if (/^<u\b/i.test(tok)) {
      const inner = stripAllHtmlTags(tok.replace(/^<u\b[^>]*>|<\/u>$/gi, ''));
      if (inner) tokens.push({ kind: 'u', text: inner });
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

export function splitFootnoteHeadwordAndGloss(rawText: string): {
  headword: string;
  gloss: string;
} {
  const clean = String(rawText ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return { headword: '', gloss: '' };

  const infMatch = clean.match(/^(to\s+[a-z'’-]+)\s+([\s\S]+)$/i);
  if (infMatch) {
    return {
      headword: infMatch[1].trim(),
      gloss: infMatch[2].trim(),
    };
  }

  const compoundMatch = clean.match(/^([a-z'’-]+\s+and\s+[a-z'’-]+)\s+([\s\S]+)$/i);
  if (compoundMatch) {
    return {
      headword: compoundMatch[1].trim(),
      gloss: compoundMatch[2].trim(),
    };
  }

  const parenMatch = clean.match(/^([a-z'’-]+(?:\s+[a-z'’-]+)?)\s+(\([\s\S]+)$/i);
  if (parenMatch && parenMatch[1].split(/\s+/).length <= 2) {
    return {
      headword: parenMatch[1].trim(),
      gloss: parenMatch[2].trim(),
    };
  }

  const parts = clean.split(/\s+/);
  if (parts.length === 1) {
    return { headword: parts[0], gloss: '' };
  }
  return {
    headword: parts[0],
    gloss: parts.slice(1).join(' '),
  };
}

export function buildParagraphFootnoteMaps(
  blocks: StoryBlock[]
): Array<Map<string, StoryFootnoteItem>> {
  const maps: Array<Map<string, StoryFootnoteItem>> = blocks.map(() => new Map());

  const findNextGroup = (startIdx: number): StoryFootnoteItem[] | null => {
    for (let j = startIdx + 1; j < blocks.length; j++) {
      const b = blocks[j];
      if (b.kind === 'footnote_group') {
        return b.items;
      }
    }
    return null;
  };

  const findPrevGroup = (startIdx: number): StoryFootnoteItem[] | null => {
    for (let j = startIdx - 1; j >= 0; j--) {
      const b = blocks[j];
      if (b.kind === 'footnote_group') {
        return b.items;
      }
    }
    return null;
  };

  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i];
    if (blk.kind === 'footnote_group' || blk.kind === 'image') continue;

    const nextItems = findNextGroup(i);
    const prevItems = findPrevGroup(i);

    if (prevItems) {
      for (const item of prevItems) {
        if (item.marker) maps[i].set(item.marker, item);
      }
    }
    if (nextItems) {
      for (const item of nextItems) {
        if (item.marker) maps[i].set(item.marker, item);
      }
    }
  }

  return maps;
}

export function attachGlossaryTermsToTokens(
  tokens: StoryInlineToken[],
  footnoteMap: Map<string, StoryFootnoteItem>
): StoryGlossarySegment[] {
  if (!footnoteMap || footnoteMap.size === 0) return tokens;

  const out: StoryGlossarySegment[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i];
    const next = tokens[i + 1];

    if (
      next &&
      next.kind === 'sup' &&
      footnoteMap.has(next.text) &&
      (cur.kind === 'text' || cur.kind === 'strong' || cur.kind === 'em' || cur.kind === 'u')
    ) {
      const note = footnoteMap.get(next.text)!;
      const wordMatch = cur.text.match(/^([\s\S]*?)([A-Za-zÀ-ỹ][A-Za-zÀ-ỹ'’-]*)\s*$/);
      if (wordMatch) {
        const prefix = wordMatch[1];
        const displayWord = wordMatch[2];
        if (prefix) {
          out.push({ kind: cur.kind, text: prefix } as StoryInlineToken);
        }
        const parsedNote = splitFootnoteHeadwordAndGloss(note.text);
        out.push({
          kind: 'glossary_term',
          displayWord,
          marker: next.text,
          headword: parsedNote.headword || displayWord,
          gloss: parsedNote.gloss,
          rawFootnoteText: note.text,
          styleVariant: cur.kind === 'text' ? undefined : cur.kind,
        });
        i += 1;
        continue;
      }
    }

    out.push(cur);
  }

  return out;
}

// A two-column glossary keeps multi-word headwords intact. Leave unrelated
// vocabulary exercises and malformed tables to the ordinary table renderer.
export function glossaryRows(section: Pick<ReadingSectionRecord, 'category'>, block: StoryBlock) {
  if (section.category !== 'vocabulary' || block.kind !== 'table' || block.headers.length !== 2 ||
    !/^(word|term|headword|từ vựng)$/iu.test(block.headers[0]) ||
    !/^(meaning|definition|nghĩa)$/iu.test(block.headers[1]) || !block.rows.length ||
    !block.rows.every(row => row.length === 2 && row.every(cell => cell.trim()))) return null;
  return block.rows.map(([word, meaning]) => ({ word: word.trim(), meaning: meaning.trim() }));
}
