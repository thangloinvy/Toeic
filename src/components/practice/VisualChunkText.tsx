import React, { useMemo, useRef } from 'react';
import { ChunkType, VisualChunkSpan } from '../../types';
import { CHUNK_PALETTE, buildTextSegments } from '../../utils/chunking';

export type ActiveChunkTool = ChunkType | 'eraser' | null;

interface VisualChunkTextProps {
  text: string;
  target: 'question' | 'passage';
  spans: VisualChunkSpan[];
  enabled: boolean;
  activeTool: ActiveChunkTool;
  onAddSpan: (span: Omit<VisualChunkSpan, 'id'>) => void;
  onRemoveSpan: (spanId: string) => void;
  className?: string;
}

export const VisualChunkText: React.FC<VisualChunkTextProps> = ({
  text,
  target,
  spans,
  enabled,
  activeTool,
  onAddSpan,
  onRemoveSpan,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const segments = useMemo(
    () => (enabled ? buildTextSegments(text, spans, target) : []),
    [enabled, text, spans, target]
  );

  const handleMouseUp = () => {
    if (!enabled || !activeTool || activeTool === 'eraser') return;
    const container = containerRef.current;
    if (!container) return;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;

    const range = selection.getRangeAt(0);
    if (
      !container.contains(range.startContainer) ||
      !container.contains(range.endContainer)
    ) {
      return;
    }

    // Walk text nodes in container to compute exact character offsets inside `text`
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let charCount = 0;
    let startOffset: number | null = null;
    let endOffset: number | null = null;

    let currentNode = walker.nextNode();
    while (currentNode) {
      const nodeLen = currentNode.textContent?.length ?? 0;
      if (currentNode === range.startContainer) {
        startOffset = charCount + range.startOffset;
      }
      if (currentNode === range.endContainer) {
        endOffset = charCount + range.endOffset;
        break;
      }
      charCount += nodeLen;
      currentNode = walker.nextNode();
    }

    if (startOffset !== null && endOffset !== null) {
      const s = Math.min(startOffset, endOffset);
      const e = Math.max(startOffset, endOffset);
      // Trim leading/trailing whitespace from selection
      let trimmedStart = s;
      let trimmedEnd = e;
      while (trimmedStart < trimmedEnd && /\s/.test(text[trimmedStart])) {
        trimmedStart += 1;
      }
      while (trimmedEnd > trimmedStart && /\s/.test(text[trimmedEnd - 1])) {
        trimmedEnd -= 1;
      }

      if (trimmedEnd > trimmedStart) {
        onAddSpan({
          target,
          start: trimmedStart,
          end: trimmedEnd,
          type: activeTool,
        });
      }
    }

    selection.removeAllRanges();
  };

  if (!enabled) {
    return <div className={`whitespace-pre-line ${className}`}>{text}</div>;
  }

  return (
    <div
      ref={containerRef}
      onMouseUp={handleMouseUp}
      className={`whitespace-pre-line select-text ${
        activeTool && activeTool !== 'eraser' ? 'cursor-text' : ''
      } ${className}`}
    >
      {segments.map((seg) => {
        if (!seg.span) {
          return <span key={`${seg.start}-${seg.end}`}>{seg.text}</span>;
        }
        const meta = CHUNK_PALETTE[seg.span.type];
        const spanId = seg.span.id;
        return (
          <span
            key={spanId}
            title={
              activeTool === 'eraser'
                ? `${meta.label} — Nhấp để xóa tô màu`
                : meta.label
            }
            onClick={(e) => {
              if (activeTool === 'eraser') {
                e.stopPropagation();
                onRemoveSpan(spanId);
              }
            }}
            className={`${meta.highlightClass} ${
              activeTool === 'eraser' ? 'cursor-pointer hover:opacity-60 line-through' : ''
            } transition-opacity`}
          >
            {seg.text}
          </span>
        );
      })}
    </div>
  );
};
