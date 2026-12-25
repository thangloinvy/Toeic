import type { ReadingSourceCitation } from '../types/reading';
import type { ChapterPassageBlock } from './readingGradingStudioModel';

export const MAX_READING_CITATIONS = 12;
export const MAX_CITATION_QUOTE_LENGTH = 1200;
const MAX_CONTEXT_LENGTH = 12000;

export function makeReadingSourceCitation(sectionId: string, blocks: readonly ChapterPassageBlock[], blockIndex: number, start: number, end: number): ReadingSourceCitation | null {
  const block = blocks[blockIndex];
  if (!sectionId || !block || block.kind === 'image' || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > block.text.length || end <= start || block.text.length > MAX_CONTEXT_LENGTH) return null;
  const selected = block.text.slice(start, end);
  const leading = selected.length - selected.trimStart().length;
  const quote = selected.trim();
  if (!quote || quote.length > MAX_CITATION_QUOTE_LENGTH) return null;
  const adjustedStart = start + leading;
  return { section_id: sectionId, block_index: blockIndex, start_offset: adjustedStart, end_offset: adjustedStart + quote.length, quote, context: block.text };
}

export function readingCitationKey(citation: ReadingSourceCitation): string {
  return JSON.stringify([citation.section_id, citation.block_index, citation.start_offset, citation.end_offset, citation.quote]);
}

export function parseReadingSourceCitations(raw: unknown): ReadingSourceCitation[] {
  if (!Array.isArray(raw)) return [];
  const out: ReadingSourceCitation[] = [];
  const seen = new Set<string>();
  for (const candidate of raw) {
    if (!candidate || typeof candidate !== 'object') continue;
    const c = candidate as Partial<ReadingSourceCitation>;
    if (typeof c.section_id !== 'string' || !c.section_id.trim() || typeof c.quote !== 'string' || !c.quote.trim() || c.quote.length > MAX_CITATION_QUOTE_LENGTH || typeof c.context !== 'string' || c.context.length > MAX_CONTEXT_LENGTH || typeof c.block_index !== 'number' || !Number.isInteger(c.block_index) || c.block_index < 0 || typeof c.start_offset !== 'number' || !Number.isInteger(c.start_offset) || c.start_offset < 0 || typeof c.end_offset !== 'number' || !Number.isInteger(c.end_offset) || c.end_offset <= c.start_offset || c.context.slice(c.start_offset, c.end_offset) !== c.quote) continue;
    const valid: ReadingSourceCitation = { section_id: c.section_id, block_index: c.block_index, start_offset: c.start_offset, end_offset: c.end_offset, quote: c.quote, context: c.context };
    const key = readingCitationKey(valid);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(valid);
    if (out.length >= MAX_READING_CITATIONS) break;
  }
  return out;
}

/** Resolve exact quoted text only. Never guess using an approximate match: an edited/repeated passage may be ambiguous. */
export function resolveReadingCitation(sectionId: string, blocks: readonly ChapterPassageBlock[], citation: ReadingSourceCitation): { blockIndex: number; start: number; end: number } | null {
  if (sectionId !== citation.section_id) return null;
  const original = blocks[citation.block_index];
  if (original && original.kind !== 'image' && original.text === citation.context && original.text.slice(citation.start_offset, citation.end_offset) === citation.quote) {
    return { blockIndex: citation.block_index, start: citation.start_offset, end: citation.end_offset };
  }
  const exactContextMatches = blocks.flatMap((block, index) => block.kind !== 'image' && block.text === citation.context ? [index] : []);
  if (exactContextMatches.length === 1) return { blockIndex: exactContextMatches[0], start: citation.start_offset, end: citation.end_offset };
  const hits: { blockIndex: number; start: number; end: number }[] = [];
  blocks.forEach((block, blockIndex) => {
    if (block.kind === 'image') return;
    let start = block.text.indexOf(citation.quote);
    while (start !== -1) {
      hits.push({ blockIndex, start, end: start + citation.quote.length });
      start = block.text.indexOf(citation.quote, start + 1);
    }
  });
  return hits.length === 1 ? hits[0] : null;
}
