import React, { useMemo } from 'react';
import { QuestionChunkHighlight, VisualChunkSpan } from '../../types';
import { CHUNK_PALETTE, buildTextSegments } from '../../utils/chunking';

interface ChunkedTextRendererProps {
  text: string;
  questionId: string;
  targetField: 'question_text' | 'passage_text';
  highlights?: QuestionChunkHighlight[];
  canEdit?: boolean;
  onRemoveHighlight?: (highlightId: string) => void;
  className?: string;
}

export const ChunkedTextRenderer: React.FC<ChunkedTextRendererProps> = ({
  text,
  questionId,
  targetField,
  highlights = [],
  canEdit = false,
  onRemoveHighlight,
  className = '',
}) => {
  const spans: VisualChunkSpan[] = useMemo(
    () =>
      highlights
        .filter((h) => h.targetField === targetField)
        .map((h) => ({
          id: h.id,
          target: targetField === 'passage_text' ? 'passage' : 'question',
          start: h.startOffset,
          end: h.endOffset,
          type: h.colorType,
        })),
    [highlights, targetField]
  );

  const segments = useMemo(
    () =>
      buildTextSegments(
        text,
        spans,
        targetField === 'passage_text' ? 'passage' : 'question'
      ),
    [text, spans, targetField]
  );

  return (
    <div
      data-chunk-question-id={questionId}
      data-chunk-field={targetField}
      className={`whitespace-pre-line select-text ${className}`}
    >
      {segments.map((seg, i) => {
        if (!seg.span) {
          return <React.Fragment key={i}>{seg.text}</React.Fragment>;
        }
        const meta = CHUNK_PALETTE[seg.span.type];
        return (
          <mark
            key={`${seg.span.id}-${i}`}
            onClick={(e) => {
              if (!canEdit || !onRemoveHighlight) return;
              const sel = window.getSelection();
              if (sel && !sel.isCollapsed) return;
              e.stopPropagation();
              onRemoveHighlight(seg.span!.id);
            }}
            title={
              canEdit
                ? `${meta.label} — Bấm để xóa màu cụm này`
                : meta.label
            }
            className={`${meta.highlightClass} ${
              canEdit ? 'cursor-pointer hover:opacity-80' : ''
            }`}
          >
            {seg.text}
          </mark>
        );
      })}
    </div>
  );
};
