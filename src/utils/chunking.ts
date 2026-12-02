import { ChunkType, VisualChunkSpan } from '../types';

export const CHUNK_PALETTE: Record<
  ChunkType,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    highlightClass: string;
    dotColor: string;
  }
> = {
  subject: {
    label: 'Chủ ngữ (S)',
    shortLabel: 'S',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-300',
    highlightClass: 'bg-sky-100 text-sky-950 border-b-2 border-sky-500 rounded-xs px-0.5',
    dotColor: 'bg-sky-500',
  },
  verb: {
    label: 'Động từ chính (V)',
    shortLabel: 'V',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    highlightClass: 'bg-emerald-100 text-emerald-950 border-b-2 border-emerald-500 rounded-xs px-0.5',
    dotColor: 'bg-emerald-500',
  },
  distractor: {
    label: 'Cụm giới từ nhiễu',
    shortLabel: 'Nhiễu',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
    highlightClass:
      'bg-amber-100/80 text-amber-900 border-b-2 border-dashed border-amber-500 rounded-xs px-0.5',
    dotColor: 'bg-amber-500',
  },
  evidence: {
    label: 'Bằng chứng Part 7',
    shortLabel: 'Evidence',
    badgeClass: 'bg-yellow-50 text-yellow-900 border-yellow-400',
    highlightClass: 'bg-yellow-200/90 text-slate-950 border-b-2 border-yellow-600 rounded-xs px-0.5',
    dotColor: 'bg-yellow-500',
  },
};

export function upsertChunkSpan(
  existing: VisualChunkSpan[],
  newSpan: VisualChunkSpan
): VisualChunkSpan[] {
  if (newSpan.end <= newSpan.start) return existing;
  // Remove overlapping spans on the same target to maintain clean non-overlapping ranges
  const filtered = existing.filter((s) => {
    if (s.target !== newSpan.target) return true;
    return s.end <= newSpan.start || s.start >= newSpan.end;
  });
  return [...filtered, newSpan].sort((a, b) => a.start - b.start);
}

export interface TextSegment {
  text: string;
  start: number;
  end: number;
  span: VisualChunkSpan | null;
}

export function buildTextSegments(
  fullText: string,
  spans: VisualChunkSpan[],
  target: 'question' | 'passage'
): TextSegment[] {
  const relevant = spans
    .filter((s) => s.target === target && s.start >= 0 && s.end <= fullText.length && s.end > s.start)
    .sort((a, b) => a.start - b.start);

  const segments: TextSegment[] = [];
  let cursor = 0;

  for (const span of relevant) {
    if (span.start < cursor) continue; // skip overlap if any
    if (span.start > cursor) {
      segments.push({
        text: fullText.slice(cursor, span.start),
        start: cursor,
        end: span.start,
        span: null,
      });
    }
    segments.push({
      text: fullText.slice(span.start, span.end),
      start: span.start,
      end: span.end,
      span,
    });
    cursor = span.end;
  }

  if (cursor < fullText.length) {
    segments.push({
      text: fullText.slice(cursor),
      start: cursor,
      end: fullText.length,
      span: null,
    });
  }

  return segments;
}
