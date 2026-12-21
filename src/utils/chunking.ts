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
    badgeClass: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
    highlightClass: 'bg-fc-selected text-fc-pressed border-b-2 border-fc-primary rounded-xs px-0.5',
    dotColor: 'bg-fc-primary',
  },
  verb: {
    label: 'Động từ chính (V)',
    shortLabel: 'V',
    badgeClass: 'bg-fc-success-bg text-fc-success-ink border-fc-success/30',
    highlightClass: 'bg-fc-success-bg text-fc-success-ink border-b-2 border-fc-success rounded-xs px-0.5',
    dotColor: 'bg-fc-success',
  },
  distractor: {
    label: 'Cụm giới từ nhiễu',
    shortLabel: 'Nhiễu',
    badgeClass: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    highlightClass:
      'bg-fc-pending-bg/80 text-fc-pending border-b-2 border-dashed border-fc-pending rounded-xs px-0.5',
    dotColor: 'bg-fc-pending',
  },
  evidence: {
    label: 'Bằng chứng Part 7',
    shortLabel: 'Evidence',
    badgeClass: 'bg-fc-pending-bg text-fc-pending border-fc-pending',
    highlightClass: 'bg-fc-mark/90 text-fc-text border-b-2 border-fc-pending rounded-xs px-0.5',
    dotColor: 'bg-fc-pending',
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
